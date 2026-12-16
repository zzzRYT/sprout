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
        let (n, delivery) = state.accept(items, at: Date(), flyingWith: Self.timing)
        if let delivery { deliveries.append(delivery) }
        save()
        return n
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
        let b = state.buildings
        let cottages = b.filter { $0.done && $0.design.kind == .cottage }.count
        let shops = b.filter { $0.done && $0.design.kind != .cottage }.count
        let active = b.filter { $0.start != nil && !$0.done }.count
        let queued = b.filter { $0.start == nil }.count
        return "굴뚝집 \(cottages)채 · 가게 \(shops)채 · 공사 중 \(active)곳 · 대기 \(queued)채 · 주민 \(state.population)명"
    }
}

/// Draws a town at an integer multiple of its logical pixels with nearest-neighbour sampling.
/// Active construction uses the study's 20 fps. Walking and smoke use half that rate.
/// The view pauses while the view is fully covered, slows to a status refresh in Low Power Mode, and drops to one still
/// frame per second under Reduce Motion.
final class TownView: NSView {
    private let town: @MainActor () -> TownModel
    private let engine = PixelEngine()
    private let content = CALayer()
    private var timer: Timer?
    private var previewStart: Date?

    func showConstructionPreview(_ show: Bool) {
        guard show != (previewStart != nil) else { return }
        previewStart = show ? Date() : nil
        reschedule()
    }

    init(town: @escaping @MainActor () -> TownModel) {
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

    deinit { timer?.invalidate() }

    override func viewDidMoveToWindow() {
        super.viewDidMoveToWindow()
        NotificationCenter.default.removeObserver(self, name: NSWindow.didChangeOcclusionStateNotification, object: nil)
        if let window {
            NotificationCenter.default.addObserver(self, selector: #selector(reschedule), name: NSWindow.didChangeOcclusionStateNotification, object: window)
        }
        reschedule()
    }

    override func layout() {
        super.layout()
        renderFrame()
    }

    private var reduceMotion: Bool {
        NSWorkspace.shared.accessibilityDisplayShouldReduceMotion || ProcessInfo.processInfo.isLowPowerModeEnabled
    }

    @objc private func reschedule() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            timer?.invalidate()
            timer = nil
            guard let window, window.occlusionState.contains(.visible) else { return }
            timer = Timer.scheduledTimer(withTimeInterval: interval, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.renderFrame() }
            }
            renderFrame()
        }
    }

    private var interval: TimeInterval {
        if ProcessInfo.processInfo.isLowPowerModeEnabled { return 30 }
        if reduceMotion { return 1 }
        if previewStart != nil { return 1.0 / 20 }
        let model = town(), now = Date()
        let busy = !model.deliveries.isEmpty || model.state.buildings.contains { $0.start != nil && !$0.done }
            || model.state.buildings.contains { $0.end.map { now.timeIntervalSince($0) < 1 } ?? false }
        return busy ? 1.0 / 20 : 1.0 / 10
    }

    func renderFrame() {
        guard let window, bounds.width >= 1, bounds.height >= 1 else { return }
        let backing = window.backingScaleFactor
        let pw = Int(bounds.width * backing), ph = Int(bounds.height * backing)
        let fit = PixelEngine.fit(physicalWidth: pw, physicalHeight: ph)
        let model = town()
        model.tick()
        let now = Date()
        let frame: PixelImage
        if let previewStart {
            frame = engine.constructionPreview(seconds: reduceMotion ? 12 : max(0, now.timeIntervalSince(previewStart)),
                                               width: fit.width, height: fit.height)
        } else {
            frame = engine.frame(model.state, deliveries: model.deliveries, at: now, width: fit.width, height: fit.height,
                                 dusk: PixelEngine.isDusk(now), reduceMotion: reduceMotion)
        }
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        content.contents = Self.cgImage(frame)
        content.frame = CGRect(x: CGFloat((pw - w) / 2) / backing, y: CGFloat((ph - h) / 2) / backing,
                               width: CGFloat(w) / backing, height: CGFloat(h) / backing)
        CATransaction.commit()
        setAccessibilityLabel(previewStart == nil ? model.summary : "황혼의 광장에서 사진관을 짓는 모습")
        if let timer, timer.timeInterval != interval { reschedule() }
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
