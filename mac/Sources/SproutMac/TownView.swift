import AppKit
import SwiftUI
import SproutTown

/// Holds one persisted town and advances its construction clock.
@MainActor
final class TownModel: ObservableObject {
    private(set) var state: TownState
    private var cachedSummary: String?
    /// The starter cottage's materials while flying or lying on its lot; dropped once it is done.
    private(set) var deliveries: [Delivery] = []
    private(set) var holding = false
    var effectiveSpeed: TownSpeed { holding ? .quadruple : state.speed }

    func gameTime(at wall: Date) -> Date { state.gameTime(at: wall, holding: holding) }

    func setSpeed(_ rate: TownSpeed, at wall: Date = Date()) {
        guard rate != state.speed else { return }
        objectWillChange.send()
        tick(wall)
        state.setSpeed(rate, at: wall, holding: holding)
        save()
    }

    // Settle the elapsed interval at the previous rate on each edge.
    // Only the selected speed should survive a relaunch during a press.
    func hold(_ pressed: Bool, at wall: Date = Date()) {
        guard holding != pressed else { return }
        tick(wall)
        objectWillChange.send()
        holding = pressed
        if !pressed { save() }
    }

    var notify: ((String) -> Void)?
    private(set) var latestNews: String?
    private struct Milestones: Equatable {
        let built, scheduled, mergers, completed: Int
        let asked: [Int], feasting: Bool
    }

    private var milestones: Milestones {
        Milestones(built: state.built, scheduled: state.scheduled.count, mergers: state.monuments.count,
                   completed: state.monuments.filter { $0.end <= state.clock }.count,
                   asked: state.helper.map { $0.wishes.map(\.id) + $0.favors.map(\.id) } ?? [], feasting: state.feasting)
    }

    func visit(_ land: Land) {
        guard state.land != land, state.openLands.contains(land) else { return }
        tick()
        objectWillChange.send()
        state.select(land)
        latestNews = "새 발주는 \(land.title)에 배정돼요."
        save()
    }

    var landNews: String {
        if let latestNews { return latestNews }
        if state.vacancies == 0 { return "마을이 가득 찼어요. 철거하면 다시 지을 수 있어요." }
        return "건물 \(state.occupied)/\(TownState.limit)채 · 완공된 굴뚝집 한 채에 한 명이 살아요."
    }

    @Published var resting = false
    @Published var showEveryone = false
    @Published var scenery = Scenery(season: .off)
    /// Whether the wallpaper shows the residents' requests and their board. The game window always does.
    @Published var askingOnDesktop = true
    @Published var journalOpen = false { didSet { journalToggled?(journalOpen) } }
    var journalToggled: ((Bool) -> Void)?
    /// Whether today's activity reaches this town, what the hands do included, and whether the Trash can be counted.
    @Published var tracked = false
    @Published var tracksHands = false
    @Published var trashUnavailable = false

    /// Without events it only opens a new day's journal.
    func record(_ events: [TownState.Activity], at date: Date) {
        tick(date)
        var changed = state.record(nil, at: date)
        for event in events where state.record(event, at: date) { changed = true }
        guard changed else { return }
        save()
        objectWillChange.send()
    }

    private let url: URL
    private let make: () -> TownState

    init(url: URL, make: @escaping () -> TownState) {
        self.url = url
        self.make = make
        state = TownState.load(from: url) ?? make()
        save()
    }

    /// Publishes only when a building started or finished, not on every animation frame.
    func tick(_ now: Date = Date()) {
        let before = milestones
        let newDay = state.journal.map { $0.day != Rules.daySerial(now, calendar: .current) } ?? false
        if newDay { state.record(nil, at: now) }
        state.tick(at: now, holding: holding)
        while let reply = state.grow(delivery: { Self.timing.handoff($0, count: 3) }) { show(reply) }
        deliveries.removeAll { d in state.clock.timeIntervalSince(d.start) > 10 && d.target.map { state.buildings[$0].done } ?? true }
        let after = milestones
        guard newDay || before != after else { return }
        if let lm = state.monuments.last, before.mergers != after.mergers || before.completed != after.completed {
            latestNews = lm.end <= state.clock ? "\(lm.name) 완공!" : "이웃 \(lm.consumed.count)채를 합쳐 \(lm.name)을 지어요."
        } else {
            latestNews = nil
        }
        if let latestNews { notify?(latestNews) }
        save()
        objectWillChange.send()
    }

    /// One capture, one building, started when its picture reaches the lot `seconds` from now.
    /// Only the derived features arrive here.
    func capture(_ shot: CaptureFeatures, arrivingAfter seconds: TimeInterval) -> Building? {
        objectWillChange.send()
        tick()
        // The picture travels on the wall clock, the town counts in its own.
        let delivery = state.capture(shot, at: state.clock, arrivingAfter: seconds * Double(effectiveSpeed.rawValue), timedBy: Self.timing)
        save()
        guard let target = delivery.target else { return nil }
        deliveries.append(delivery)
        return state.buildings[target]
    }

    /// The capture behind building `serial` has had its text read. Returns the building if that changed it.
    func settle(serial: Int, as shot: CaptureFeatures) -> Building? {
        objectWillChange.send()
        tick()
        let before = state.buildings.first { $0.serial == serial }?.design
        state.settle(serial: serial, as: shot, at: state.clock)
        save()
        return state.buildings.first { $0.serial == serial && $0.design != before }
    }

    /// Made-up captures for the example town, without flights.
    func capture(_ shots: [CaptureFeatures]) {
        objectWillChange.send()
        tick()
        state.simulateCaptures(shots, at: state.clock)
        save()
    }

    /// The user's own hand in it, from whatever screen it came. The town's rules decide what comes of it.
    @discardableResult
    func help(_ help: Help, at wall: Date = Date()) -> Reply? {
        tick(wall)
        guard let reply = state.help(help, at: wall) else { return nil }
        show(reply)
        save()
        objectWillChange.send()
        return reply
    }

    private func show(_ reply: Reply) {
        if let building = reply.building { deliveries.append(Delivery(start: state.clock, count: 3, target: building)) }
        latestReply = reply
        notify?(reply.text + (reply.materials == 0 ? "" : "  자재 \(reply.materials > 0 ? "+" : "–")\(abs(reply.materials))"))
    }
    /// What the residents last said, for the board.
    private(set) var latestReply: Reply?
    @Published var boardOpen = true
    /// The wallpaper's own board starts folded, out of the way of what lies on the desktop.
    @Published var deskBoardOpen = false { didSet { boardToggled?(deskBoardOpen) } }
    var boardToggled: ((Bool) -> Void)?

    func startFirstCottage() throws {
        var next = state
        next.tick(at: Date(), holding: holding)
        guard let delivery = next.startFirstCottage(at: next.clock, flyingWith: Self.timing) else { return }
        try next.save(to: url)
        objectWillChange.send()
        cachedSummary = nil
        state = next
        deliveries.append(delivery)
    }

    func demolish(_ selection: EditSelection, at now: Date) throws -> Bool {
        let serial = selection.serial
        // A second display may have retired the selection, or the demo may
        // have been reset (reusing a serial) while confirmation was open.
        guard EditSelection(serial, in: state) == selection else { return false }
        var next = state
        next.tick(at: now, holding: holding)
        guard next.demolish(serial: serial, at: next.clock) else { return false }
        try next.save(to: url)
        objectWillChange.send()
        cachedSummary = nil
        state = next
        deliveries.removeAll { run in run.target.map { state.buildings[$0].serial == serial } ?? false }
        return true
    }

    private static let timing = PixelEngine.planner

    func reset() {
        objectWillChange.send()
        deliveries = []
        latestNews = nil
        latestReply = nil
        let rate = state.speed
        state = make()
        state.setSpeed(rate, at: state.clock)
        save()
    }

    private func save() {
        cachedSummary = nil
        do { try state.save(to: url) } catch { NSLog("Sprout: could not save town: \(error)") }
    }

    var summary: String {
        if let cachedSummary { return cachedSummary }
        let scheduled = state.scheduled
        let b = scheduled.filter { $0.demolition == nil && $0.mergedInto == nil && $0.land == state.land }
        let cottages = b.filter { $0.done && $0.design.kind == .cottage }.count
        let shops = b.filter { $0.done && $0.design.kind != .cottage }.count
        let active = b.filter { $0.start != nil && !$0.done }.count
        let queued = state.buildings.count - scheduled.count
        let text = "굴뚝집 \(cottages)채 · 가게 \(shops)채 · 공사 중 \(active)곳 · 대기 \(queued)채 · 주민 \(state.population)명"
        cachedSummary = text
        return text
    }
}

/// Draws a town at an integer multiple of its logical pixels with nearest-neighbour sampling.
/// The display clock presents absolute-time motion. Only final pixel positions are rounded.
final class TownView: NSView {
    private let town: @MainActor () -> TownModel
    private let engine = PixelEngine()
    private let content = CALayer()
    private let frames = FrameClock()
    private var pace = Pace()
    private var coverageTimer: Timer?
    private let desktop: Bool
    private var tracking: NSTrackingArea?
    private(set) var editor: WallpaperEditor?
    private(set) var journal: FirstClickHost<WorkJournal>?
    private(set) var board: FirstClickHost<HelperBoard>?
    private var boardFloor: NSLayoutConstraint?
    /// Opens the game window; the small preview has no board of its own.
    private let openGame: (() -> Void)?
    private var canvasSize = CGSize.zero
    private let tutorial: Bool
    private let recordingClock: (() -> Date)?
    private func clock() -> Date { recordingClock?() ?? Date() }

    func setEditing(_ enabled: Bool, exit: @escaping () -> Void) {
        setAccessibilityElement(!enabled && journal == nil)
        editor?.removeFromSuperview()
        editor = nil
        if let tracking { removeTrackingArea(tracking) }
        tracking = nil
        if enabled {
            let model = town()
            let bar = WallpaperEditor(town: model, exit: exit) { [weak self, weak model] selection in
                guard let self, let model, self.town() === model else { return false }
                let changed = try model.demolish(selection, at: self.clock())
                self.renderFrame()
                return changed
            }
            editor = bar
            addSubview(bar)
            bar.translatesAutoresizingMaskIntoConstraints = false
            let centred = bar.centerXAnchor.constraint(equalTo: centerXAnchor)
            centred.priority = .defaultHigh
            NSLayoutConstraint.activate([
                centred, bar.topAnchor.constraint(equalTo: topAnchor, constant: 44)
            ] + (journal.map { [bar.trailingAnchor.constraint(lessThanOrEqualTo: $0.leadingAnchor, constant: -8)] } ?? []))
            let area = NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .inVisibleRect, .activeAlways],
                                      owner: self, userInfo: nil)
            addTrackingArea(area)
            tracking = area
        }
        renderFrame()
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { editor != nil }
    override func mouseEntered(with event: NSEvent) { mouseMoved(with: event) }
    override func mouseExited(with event: NSEvent) { editor?.hover(nil); NSCursor.arrow.set() }
    override func mouseMoved(with event: NSEvent) {
        let location = convert(event.locationInWindow, from: nil)
        let open = !tutorial && !covered(location)
        (open && call(at: location) != nil ? NSCursor.pointingHand : .arrow).set()
        // In a window the town tells whose wish a building was.
        if editor == nil { toolTip = open ? building(at: location)?.name : nil }
        point(at: location)
    }
    override func mouseDown(with event: NSEvent) {
        let location = convert(event.locationInWindow, from: nil)
        if !lend(at: location) { point(at: location, click: true) }
    }

    private func covered(_ location: CGPoint) -> Bool {
        [journal, board, editor].contains { $0?.frame.contains(location) == true }
    }

    /// Lends a hand to whoever calls at this point of the picture. Returns whether anyone did.
    func lend(at location: CGPoint) -> Bool {
        guard !tutorial, !covered(location), let call = call(at: location) else { return false }
        switch call {
        case .favor(let id): town().help(.tend(id), at: clock())
        case .wish:
            if board == nil { openGame?() } else if desktop { town().deskBoardOpen = true } else { town().boardOpen = true }
        }
        renderFrame()
        return true
    }

    func call(at location: CGPoint) -> PixelEngine.Call? {
        pixel(at: location).flatMap { engine.call(x: $0.x, y: $0.y) }
    }

    // Invert the exact displayed layer rectangle, including integer fit,
    // backing scale, cropped edge pixels and AppKit's bottom-left origin.
    func point(at location: CGPoint, click: Bool = false) {
        guard let editor, !covered(location), content.frame.contains(location) else { return }
        let hit = building(at: location)
        let before = editor.highlight
        editor.hover(hit)
        if click, let hit { editor.select(hit) }
        if before != editor.highlight { renderFrame() }
    }

    func building(at location: CGPoint) -> EditSelection? {
        pixel(at: location).flatMap { engine.buildingSerial(x: $0.x, y: $0.y) }.flatMap { EditSelection($0, in: town().state) }
    }

    private func pixel(at location: CGPoint) -> (x: Int, y: Int)? {
        guard content.frame.contains(location) else { return nil }
        return (Int((location.x - content.frame.minX) * canvasSize.width / content.frame.width),
                Int(canvasSize.height) - 1 - Int((location.y - content.frame.minY) * canvasSize.height / content.frame.height))
    }

    /// Screen point where the materials for the building on `lot` land; nil when that lot is not in the picture.
    func landing(lot: Int) -> CGPoint? {
        renderFrame()
        guard let window, canvasSize.width > 0, let pixel = engine.landing(lot: lot) else { return nil }
        let x = content.frame.minX + (CGFloat(pixel.x) + 0.5) * content.frame.width / canvasSize.width
        let y = content.frame.maxY - (CGFloat(pixel.y) + 0.5) * content.frame.height / canvasSize.height
        return window.convertPoint(toScreen: convert(CGPoint(x: x, y: y), to: nil))
    }

    /// `game` puts the residents' board over the town too.
    init(desktop: Bool = false, tutorial: Bool = false, game: Bool = false, openGame: (() -> Void)? = nil,
         recordingClock: (() -> Date)? = nil, town: @escaping @MainActor () -> TownModel) {
        self.openGame = openGame
        self.desktop = desktop
        self.tutorial = tutorial
        self.recordingClock = recordingClock
        self.town = town
        super.init(frame: .zero)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        content.magnificationFilter = .nearest
        content.minificationFilter = .nearest
        layer?.addSublayer(content)
        if !tutorial {
            let panel = FirstClickHost(rootView: WorkJournal(town: town()))
            journal = panel
            panel.translatesAutoresizingMaskIntoConstraints = false
            addSubview(panel)
            NSLayoutConstraint.activate([
                panel.topAnchor.constraint(equalTo: topAnchor, constant: desktop ? 42 : 8),
                panel.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8)
            ])
        }
        if game {
            let panel = FirstClickHost(rootView: HelperBoard(town: town(), desktop: desktop))
            board = panel
            panel.translatesAutoresizingMaskIntoConstraints = false
            addSubview(panel)
            let floor = panel.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8)
            boardFloor = floor
            NSLayoutConstraint.activate([floor, panel.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 8)])
        }
        if !desktop && !tutorial {
            addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .inVisibleRect, .activeInKeyWindow],
                                           owner: self, userInfo: nil))
        }
        setAccessibilityElement(tutorial)
        setAccessibilityRole(.image)
        NotificationCenter.default.addObserver(self, selector: #selector(reschedule), name: .NSProcessInfoPowerStateDidChange, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(reschedule),
                                                          name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    deinit { coverageTimer?.invalidate() }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        for name in [NSWindow.didChangeOcclusionStateNotification, NSWindow.didChangeScreenNotification] {
            NotificationCenter.default.removeObserver(self, name: name, object: nil)
            if let window {
                NotificationCenter.default.addObserver(self, selector: #selector(reschedule), name: name, object: window)
            }
        }
        reschedule()
    }

    override func layout() {
        // On the desktop the board stands above the Dock.
        if desktop, let boardFloor, let screen = window?.screen { boardFloor.constant = -8 - max(0, screen.visibleFrame.minY - screen.frame.minY) }
        super.layout()
        renderFrame()
    }

    private var playingLesson: Bool {
        guard tutorial, let first = town().state.buildings.first, first.isStarter == true, let end = first.end else { return false }
        return town().gameTime(at: clock()).timeIntervalSince(end) < 1
    }

    private var reduceMotion: Bool {
        recordingClock == nil && NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
    }

    @objc func reschedule() {
        guard recordingClock == nil else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            frames.stop()
            coverageTimer?.invalidate()
            coverageTimer = nil
            guard let window, window.isVisible else { return }
            if !window.occlusionState.contains(.visible) {
                guard desktop || playingLesson else { return }
                if desktop {
                    // When the OS reports occlusion, check actual coverage
                    // occasionally, never query the Window Server per frame.
                    coverageTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
                        MainActor.assumeIsolated {
                            guard let self, let window = self.window else { return }
                            if (self.frames.rate == 0) != WallpaperController.covered(window) { self.reschedule() }
                        }
                    }
                    guard !WallpaperController.covered(window) else { return }
                }
            }
            frames.start(view: self, screen: desktop || playingLesson ? window.screen : nil, rate: frameRate)
            renderFrame()
        }
    }

    private var frameRate: Int {
        if reduceMotion { return 1 }
        let model = town(), now = model.gameTime(at: clock())
        let developing = model.state.monuments.contains { now < ($0.demolition ?? $0.end) + Rules.collapseDuration }
        let busy = developing || model.deliveries.contains(where: { now.timeIntervalSince($0.start) < 4 }) || model.state.scheduled.contains { building in
            if let date = building.demolition { return now.timeIntervalSince(date) < Rules.collapseDuration }
            if let end = building.end { return now.timeIntervalSince(end) < 1 }
            return false
        }
        let wanted = ProcessInfo.processInfo.isLowPowerModeEnabled ? (busy ? 30 : 20) : busy ? 60 : 30
        return min(wanted, pace.limit)
    }

    func renderFrame(at presentation: Date? = nil) {
        guard let window, bounds.width >= 1, bounds.height >= 1 else { return }
        let began = CACurrentMediaTime()
        let backing = window.backingScaleFactor
        let pw = Int(bounds.width * backing), ph = Int(bounds.height * backing)
        let model = town()
        let wall = clock()
        model.tick(wall)
        let fit = PixelEngine.fit(model.state, physicalWidth: pw, physicalHeight: ph)
        let now = model.gameTime(at: presentation ?? wall)
        let frame = engine.frame(model.state, deliveries: model.deliveries, at: now, width: fit.width, height: fit.height,
                                 dusk: PixelEngine.isDusk(wall), reduceMotion: reduceMotion, highlight: editor?.highlight,
                                 speed: model.effectiveSpeed, everyone: model.showEveryone, resting: model.resting,
                                 art: model.scenery.art, climate: model.scenery.climate(at: wall, over: model.state),
                                 game: tutorial || desktop && !model.askingOnDesktop ? .hidden : .full)
        canvasSize = CGSize(width: fit.width, height: fit.height)
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        content.contents = Self.cgImage(frame)
        content.frame = CGRect(x: CGFloat((pw - w) / 2) / backing, y: CGFloat((ph - h) / 2) / backing,
                               width: CGFloat(w) / backing, height: CGFloat(h) / backing)
        CATransaction.commit()
        board?.isHidden = desktop && !model.askingOnDesktop
        setAccessibilityLabel(model.state.land.title + " · " + model.summary)
        pace.add(CACurrentMediaTime() - began)
        if frames.rate != 0 && frames.rate != frameRate { reschedule() }
    }

    static func cgImage(_ img: PixelImage) -> CGImage? {
        let data = img.pixels.withUnsafeBufferPointer { Data(buffer: $0) } as CFData
        guard let provider = CGDataProvider(data: data) else { return nil }
        return CGImage(width: img.width, height: img.height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: img.width * 4,
                       space: CGColorSpace(name: CGColorSpace.sRGB)!,
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue),
                       provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}
