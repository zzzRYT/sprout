import AppKit
import SproutTown

/// How many events of a sort came from the keyboard and the mouse since the Mac started. The system tells these numbers to
/// any app without a permission, and never which key it was or where the pointer went.
struct Hands: Equatable {
    var keys: UInt32 = 0, buttons: UInt32 = 0, wheel: UInt32 = 0

    /// Real devices only: what other programs type and click is not the user's doing.
    static func now() -> Hands {
        func count(_ types: CGEventType...) -> UInt32 {
            types.reduce(0) { $0 &+ CGEventSource.counterForEventType(.hidSystemState, eventType: $1) }
        }
        return Hands(keys: count(.keyDown), buttons: count(.leftMouseDown, .rightMouseDown, .otherMouseDown, .leftMouseDragged), wheel: count(.scrollWheel))
    }

    /// Whether a sort of event came at all, not how many: a slow typist, a held key and another language's input
    /// method all count the same.
    func habits(since old: Hands) -> [Habit] {
        let busy: [Habit] = (keys != old.keys ? [.typing] : []) + (buttons != old.buttons ? [.pressing] : []) + (wheel != old.wheel ? [.reading] : [])
        return busy.isEmpty ? [.watching] : busy
    }
}

/// One look at counters the system keeps anyway: never contents, names or keys. Only the difference between two
/// looks is used. A failed read, sleep or a long scheduling gap breaks the interval.
struct ActivitySample {
    /// Idle for this long counts as being away.
    static let pause: TimeInterval = 300

    var time: Date
    var idle: TimeInterval
    /// nil when the Trash cannot be read.
    var trash: Int?
    /// The clipboard's change counter.
    var board: Int
    /// nil until the user agreed to it.
    var hands: Hands?

    func changes(since previous: Self) -> [TownState.Activity] {
        let elapsed = time.timeIntervalSince(previous.time)
        guard elapsed > 0, elapsed <= 10 else { return [] }
        let present = max(idle, previous.idle) < Self.pause
        var result: [TownState.Activity] = [present ? .work(elapsed) : .rest(elapsed)]
        if present, let hands, let old = previous.hands { result += hands.habits(since: old).map { .hands($0, elapsed) } }
        if let trash, let old = previous.trash, trash > old { result.append(.arrivals(trash - old)) }
        if board != previous.board { result.append(.material) }
        return result
    }
}

/// Feeds the day's activity to a town, only while the user has switched it on.
@MainActor
final class ActivityMonitor: NSObject {
    private let town: TownModel
    private var timer: Timer?
    /// Behind other windows the app would nap, and looks more than ten seconds apart count for nothing.
    private var awake: NSObjectProtocol?
    private var previous: ActivitySample?
    /// Time not yet saved: the town is written every half minute, not at every look.
    private var work: TimeInterval = 0, rest: TimeInterval = 0, spent: [Habit: TimeInterval] = [:]
    private var countsHands = false
    /// Displays asleep or another user's session: away, whatever the idle timer says.
    private var absences = Set<Notification.Name>()

    init(town: TownModel) { self.town = town }

    func enable(_ enabled: Bool, hands: Bool) {
        countsHands = hands
        let center = NSWorkspace.shared.notificationCenter
        center.removeObserver(self)
        NotificationCenter.default.removeObserver(self)
        timer?.invalidate()
        timer = nil
        if let awake { ProcessInfo.processInfo.endActivity(awake) }
        awake = nil
        flush()
        previous = nil
        absences.removeAll()
        town.resting = false
        town.trashUnavailable = false
        town.tracked = enabled
        town.tracksHands = enabled && hands
        guard enabled else { return }
        for name in [NSWorkspace.screensDidSleepNotification, NSWorkspace.sessionDidResignActiveNotification,
                     NSWorkspace.screensDidWakeNotification, NSWorkspace.sessionDidBecomeActiveNotification] {
            center.addObserver(self, selector: #selector(presence(_:)), name: name, object: nil)
        }
        center.addObserver(self, selector: #selector(switched), name: NSWorkspace.didActivateApplicationNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(pasted), name: .annotationPasted, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(quitting), name: NSApplication.willTerminateNotification, object: nil)
        look()
        awake = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Counting today's activity")
        let timer = Timer(timeInterval: 2, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated { self?.look() }
        }
        // Common modes: an open menu or a held button must not stop the count.
        RunLoop.main.add(timer, forMode: .common)
        self.timer = timer
    }

    @objc private func presence(_ note: Notification) {
        switch note.name {
        case NSWorkspace.screensDidWakeNotification: absences.remove(NSWorkspace.screensDidSleepNotification)
        case NSWorkspace.sessionDidBecomeActiveNotification: absences.remove(NSWorkspace.sessionDidResignActiveNotification)
        default: absences.insert(note.name)
        }
        look()
    }

    @objc private func switched() { event(.switched) }
    @objc private func pasted() { event(.material) }

    func event(_ activity: TownState.Activity) {
        guard timer != nil else { return }
        town.record([activity], at: Date())
    }

    private func look() {
        let idle = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .init(rawValue: ~0)!)
        take(ActivitySample(time: Date(), idle: absences.isEmpty ? idle : .infinity,
                            trash: Self.entryCount(FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".Trash")),
                            board: NSPasteboard.general.changeCount, hands: countsHands ? .now() : nil))
    }

    func take(_ next: ActivitySample) {
        if town.trashUnavailable != (next.trash == nil) { town.trashUnavailable = next.trash == nil }
        let resting = next.idle >= ActivitySample.pause
        if town.resting != resting { town.resting = resting }
        defer { previous = next }
        guard let previous else { return }
        if !Calendar.current.isDate(previous.time, inSameDayAs: next.time) {
            // What is still unsaved belongs to yesterday, whose tally ends here.
            work = 0
            rest = 0
            spent = [:]
            town.record([], at: next.time)
        }
        for change in next.changes(since: previous) {
            switch change {
            case .work(let elapsed, _, _): work += elapsed
            case .hands(let habit, let elapsed): spent[habit, default: 0] += elapsed
            case .rest(let elapsed): rest += elapsed
            default: town.record([change], at: next.time)
            }
        }
        if work + rest >= 30 { flush(next) }
    }

    @objc private func quitting() { flush() }
    private func flush() { if let previous { flush(previous) } }

    private func flush(_ now: ActivitySample) {
        town.record((work > 0 ? [.work(work, idle: now.idle.isFinite ? now.idle : 0)] : []) + (rest > 0 ? [.rest(rest)] : [])
                    + Habit.allCases.compactMap { habit in spent[habit].map { .hands(habit, $0) } }, at: now.time)
        work = 0
        rest = 0
        spent = [:]
    }

    /// How many items a folder holds, as a number from the file system: item names are never listed. nil without
    /// permission. Opening the folder is what Full Disk Access guards for the Trash.
    nonisolated static func entryCount(_ directory: URL) -> Int? {
        let folder = open(directory.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
        guard folder >= 0 else { return nil }
        defer { close(folder) }
        var attributes = attrlist()
        attributes.bitmapcount = UInt16(ATTR_BIT_MAP_COUNT)
        attributes.dirattr = attrgroup_t(ATTR_DIR_ENTRYCOUNT)
        var buffer = (length: UInt32(0), count: UInt32(0))
        let size = MemoryLayout.size(ofValue: buffer)
        guard fgetattrlist(folder, &attributes, &buffer, size, 0) == 0, buffer.length == size else { return nil }
        // Finder keeps its own view settings beside the items.
        return Int(buffer.count) - (faccessat(folder, ".DS_Store", F_OK, AT_SYMLINK_NOFOLLOW) == 0 ? 1 : 0)
    }
}
