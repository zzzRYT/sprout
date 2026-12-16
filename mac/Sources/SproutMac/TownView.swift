import AppKit
import SproutTown

/// Holds one persisted town and advances its construction clock.
@MainActor
final class TownModel: ObservableObject {
    private(set) var state: TownState
    /// Material runs still flying or lying on their lot; dropped once that building is done.
    private(set) var deliveries: [Delivery] = []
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
        let before = (state.built, state.buildings.filter { $0.start != nil }.count)
        state.advance(to: now)
        deliveries.removeAll { d in now.timeIntervalSince(d.start) > 10 && d.target.map { state.buildings[$0].done } ?? true }
        if before != (state.built, state.buildings.filter { $0.start != nil }.count) {
            save()
            objectWillChange.send()
        }
    }

    func accept(_ items: [TownState.Item]) -> Int {
        objectWillChange.send()
        let n = state.accept(items, at: Date(), flyingWith: Self.timing).credited
        save()
        return n
    }

    func startFirstCottage() throws {
        var next = state
        guard let delivery = next.startFirstCottage(at: Date(), flyingWith: Self.timing) else { return }
        try next.save(to: url)
        objectWillChange.send()
        state = next
        deliveries.append(delivery)
    }

    func demolish(_ selection: Building, at now: Date) throws -> Bool {
        let serial = selection.serial
        // A second display may have retired the selection, or the demo may
        // have been reset (reusing a serial) while confirmation was open.
        guard state.buildings.contains(where: { $0.serial == serial && $0.ordered == selection.ordered }) else { return false }
        var next = state
        guard next.demolish(serial: serial, at: now) else { return false }
        try next.save(to: url)
        objectWillChange.send()
        state = next
        deliveries.removeAll { run in run.target.map { state.buildings[$0].serial == serial } ?? false }
        return true
    }

    private static let timing = PixelEngine()

    func reset() {
        objectWillChange.send()
        deliveries = []
        state = make()
        save()
    }

    private func save() {
        do { try state.save(to: url) } catch { NSLog("Sprout: could not save town: \(error)") }
    }

    var summary: String {
        let b = state.lots.filter { $0.demolition == nil }
        let cottages = b.filter { $0.done && $0.design.kind == .cottage }.count
        let shops = b.filter { $0.done && $0.design.kind != .cottage }.count
        let active = b.filter { $0.start != nil && !$0.done }.count
        let queued = b.filter { $0.start == nil }.count
        return "굴뚝집 \(cottages)채 · 가게 \(shops)채 · 공사 중 \(active)곳 · 대기 \(queued)채 · 주민 \(state.population)명"
    }
}

/// Draws a town at an integer multiple of its logical pixels with nearest-neighbour sampling.
/// The display clock presents absolute-time motion. Only final pixel positions are rounded.
final class TownView: NSView {
    private let town: @MainActor () -> TownModel
    private let engine = PixelEngine()
    private let content = CALayer()
    private let frames = FrameClock()
    private var coverageTimer: Timer?
    private let desktop: Bool
    private var previewStart: Date?
    private var tracking: NSTrackingArea?
    private(set) var editor: WallpaperEditor?
    private var canvasSize = CGSize.zero
    private let tutorial: Bool
    private let recordingClock: (() -> Date)?
    private func clock() -> Date { recordingClock?() ?? Date() }

    func setEditing(_ enabled: Bool, exit: @escaping () -> Void) {
        setAccessibilityElement(!enabled)
        editor?.removeFromSuperview()
        editor = nil
        if let tracking { removeTrackingArea(tracking) }
        tracking = nil
        if enabled {
            let model = town()
            let bar = WallpaperEditor(exit: exit) { [weak self, weak model] selection in
                guard let self, let model, self.town() === model else { return false }
                let changed = try model.demolish(selection, at: self.clock())
                self.renderFrame()
                return changed
            }
            editor = bar
            addSubview(bar)
            bar.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                bar.centerXAnchor.constraint(equalTo: centerXAnchor),
                bar.topAnchor.constraint(equalTo: topAnchor, constant: 44)
            ])
            let area = NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .inVisibleRect, .activeAlways],
                                      owner: self, userInfo: nil)
            addTrackingArea(area)
            tracking = area
        }
        renderFrame()
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { editor != nil }
    override func mouseEntered(with event: NSEvent) { mouseMoved(with: event) }
    override func mouseExited(with event: NSEvent) { editor?.hover(nil) }
    override func mouseMoved(with event: NSEvent) { point(at: convert(event.locationInWindow, from: nil)) }
    override func mouseDown(with event: NSEvent) { point(at: convert(event.locationInWindow, from: nil), click: true) }

    // Invert the exact displayed layer rectangle, including integer fit,
    // backing scale, cropped edge pixels and AppKit's bottom-left origin.
    func point(at location: CGPoint, click: Bool = false) {
        guard let editor, !editor.frame.contains(location), content.frame.contains(location) else { return }
        let hit = building(at: location)
        let before = editor.highlight
        editor.hover(hit)
        if click, let hit { editor.select(hit) }
        if before != editor.highlight { renderFrame() }
    }

    func building(at location: CGPoint) -> Building? {
        guard content.frame.contains(location) else { return nil }
        let x = Int((location.x - content.frame.minX) * canvasSize.width / content.frame.width)
        let y = Int(canvasSize.height) - 1 - Int((location.y - content.frame.minY) * canvasSize.height / content.frame.height)
        return engine.buildingSerial(x: x, y: y).flatMap { serial in
            town().state.buildings.first { $0.serial == serial && $0.canDemolish }
        }
    }

    func showConstructionPreview(_ show: Bool) {
        guard show != (previewStart != nil) else { return }
        previewStart = show ? Date() : nil
        reschedule()
    }

    init(desktop: Bool = false, tutorial: Bool = false, recordingClock: (() -> Date)? = nil, town: @escaping @MainActor () -> TownModel) {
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
        setAccessibilityElement(true)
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
        super.layout()
        renderFrame()
    }

    private var playingLesson: Bool {
        guard tutorial, let first = town().state.buildings.first, first.isStarter == true, let end = first.end else { return false }
        return clock().timeIntervalSince(end) < 1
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
        let model = town(), now = clock()
        let busy = previewStart != nil || model.state.isDelivering(at: now) || model.state.buildings.contains { building in
            if let date = building.demolition { return now.timeIntervalSince(date) < Rules.collapseDuration }
            if let end = building.end { return now.timeIntervalSince(end) < 1 }
            return false
        }
        if ProcessInfo.processInfo.isLowPowerModeEnabled { return busy ? 30 : 20 }
        return busy ? 60 : 30
    }

    func renderFrame(at presentation: Date? = nil) {
        guard let window, bounds.width >= 1, bounds.height >= 1 else { return }
        let backing = window.backingScaleFactor
        let pw = Int(bounds.width * backing), ph = Int(bounds.height * backing)
        let fit = PixelEngine.fit(physicalWidth: pw, physicalHeight: ph)
        let model = town()
        let now = presentation ?? clock()
        model.tick(clock())
        let frame: PixelImage
        if let previewStart {
            frame = engine.constructionPreview(seconds: reduceMotion ? 12 : max(0, now.timeIntervalSince(previewStart)),
                                               width: fit.width, height: fit.height)
        } else {
            frame = engine.frame(model.state, deliveries: model.deliveries, at: now, width: fit.width, height: fit.height,
                                 dusk: PixelEngine.isDusk(now), reduceMotion: reduceMotion, highlight: editor?.highlight)
        }
        canvasSize = CGSize(width: fit.width, height: fit.height)
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        content.contents = Self.cgImage(frame)
        content.frame = CGRect(x: CGFloat((pw - w) / 2) / backing, y: CGFloat((ph - h) / 2) / backing,
                               width: CGFloat(w) / backing, height: CGFloat(h) / backing)
        CATransaction.commit()
        setAccessibilityLabel(previewStart == nil ? model.summary : "황혼의 광장에서 사진관을 짓는 모습")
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
