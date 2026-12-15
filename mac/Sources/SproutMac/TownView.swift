import AppKit
import SproutTown

/// Holds one persisted town and advances its construction clock.
@MainActor
final class TownModel: ObservableObject {
    private(set) var state: TownState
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
        if before != (state.built, state.buildings.filter { $0.start != nil }.count) {
            save()
            objectWillChange.send()
        }
    }

    func accept(job: String, items: [TownState.Item]) -> Int {
        objectWillChange.send()
        let n = state.accept(job: job, items: items, at: Date())
        save()
        return n
    }

    func reset() {
        objectWillChange.send()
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
/// Animation pauses while the view is fully covered, slows to a status refresh in Low Power Mode,
/// and drops to one still frame per second under Reduce Motion.
final class TownView: NSView {
    private let town: @MainActor () -> TownModel
    private let renderer = SceneRenderer()
    private let content = CALayer()
    private var timer: Timer?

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

    private var reduceMotion: Bool { NSWorkspace.shared.accessibilityDisplayShouldReduceMotion }

    @objc private func reschedule() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            timer?.invalidate()
            timer = nil
            guard let window, window.occlusionState.contains(.visible) else { return }
            let interval = ProcessInfo.processInfo.isLowPowerModeEnabled ? 30 : reduceMotion ? 1 : 1.0 / 8
            timer = Timer.scheduledTimer(withTimeInterval: interval, repeats: true) { [weak self] _ in
                MainActor.assumeIsolated { self?.renderFrame() }
            }
            renderFrame()
        }
    }

    func renderFrame() {
        guard let window, bounds.width > 0 else { return }
        let backing = window.backingScaleFactor
        let pw = Int(bounds.width * backing), ph = Int(bounds.height * backing)
        let fit = SceneRenderer.fit(physicalWidth: pw, physicalHeight: ph)
        let model = town()
        model.tick()
        let frame = renderer.render(model.state, at: Date(), width: fit.width, height: fit.height, reduceMotion: reduceMotion)
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        content.contents = Self.cgImage(frame)
        content.frame = CGRect(x: CGFloat((pw - w) / 2) / backing, y: CGFloat((ph - h) / 2) / backing,
                               width: CGFloat(w) / backing, height: CGFloat(h) / backing)
        CATransaction.commit()
        setAccessibilityLabel(model.summary)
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
