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
        (keys != old.keys ? [.typing] : []) + (buttons != old.buttons ? [.clicking] : []) + (wheel != old.wheel ? [.scrolling] : [])
    }
}

/// One look at counters the system keeps anyway: never contents, names or keys. Only the difference between two
/// looks is used. Sleep or a long scheduling gap breaks the interval.
struct ActivitySample {
    /// Idle for this long counts as being away.
    static let pause: TimeInterval = 300

    var time: Date
    var idle: TimeInterval
    /// The clipboard's change counter.
    var board: Int
    /// nil until the user agreed to it.
    var hands: Hands?
    /// Something was copied that has not been pasted yet, as far as anyone can tell.
    var copied = false

    /// What was done since `previous`, and the time nobody was there. No app is told when another one pastes, so the first
    /// key pressed after something was copied counts as that.
    mutating func habits(since previous: Self) -> (done: [Habit: Double], away: TimeInterval) {
        copied = previous.copied
        let elapsed = time.timeIntervalSince(previous.time)
        guard elapsed > 0, elapsed <= 10 else { return ([:], 0) }
        guard max(idle, previous.idle) < Self.pause else { return ([:], elapsed) }
        var done: [Habit: Double] = [.working: elapsed]
        if let hands, let old = previous.hands {
            for habit in hands.habits(since: old) { done[habit] = elapsed }
            if copied, board == previous.board, done[.typing] != nil {
                done[.pasting] = 1
                copied = false
            }
        }
        if board != previous.board {
            done[.copying] = 1
            copied = true
        }
        return (done, 0)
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
    /// Not yet told to the town, which is saved every half minute and not at every look.
    private var done: [Habit: Double] = [:], away: TimeInterval = 0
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

    @objc private func switched() { done[.switching, default: 0] += 1 }
    @objc private func pasted() { done[.pasting, default: 0] += 1 }

    private func look() {
        let idle = CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .init(rawValue: ~0)!)
        take(ActivitySample(time: Date(), idle: absences.isEmpty ? idle : .infinity,
                            board: NSPasteboard.general.changeCount, hands: countsHands ? .now() : nil))
    }

    func take(_ next: ActivitySample) {
        var next = next
        let resting = next.idle >= ActivitySample.pause
        if town.resting != resting { town.resting = resting }
        defer { previous = next }
        guard let previous else { return }
        // What was done until now belongs to the day it was done on.
        if !Calendar.current.isDate(previous.time, inSameDayAs: next.time) { flush(previous) }
        let new = next.habits(since: previous)
        done.merge(new.done, uniquingKeysWith: +)
        away += new.away
        if done[.working, default: 0] + away >= 30 { flush(next) }
    }

    @objc private func quitting() { flush() }
    private func flush() { if let previous { flush(previous) } }

    private func flush(_ now: ActivitySample) {
        guard !done.isEmpty || away > 0 else { return }
        town.record(done, away: away, idle: now.idle.isFinite ? now.idle : 0, at: now.time)
        done = [:]
        away = 0
    }
}
