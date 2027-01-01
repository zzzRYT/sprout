import AppKit
import Combine
import IOSurface
import SproutTown
import SwiftUI

/// Draws a town at an integer multiple of its logical pixels with nearest-neighbour sampling.
/// The display clock presents absolute-time motion. Only final pixel positions are rounded.
final class TownView: NSView {
    enum Place {
        /// Behind the desktop icons, where only editing makes it answer the mouse.
        case desktop
        case window
        /// The first lesson: nothing but the picture.
        case lesson
    }

    let screen: TownScreen
    private let place: Place
    private var picture: TownPicture
    private let content = CALayer()
    private var labels: [CATextLayer] = []
    private static let letters = NSFont.systemFont(ofSize: 11, weight: .semibold)
    /// Memory for frames, each with the frame it shows.
    private var surfaces: [(memory: IOSurface, shown: [UInt8])] = []
    private var rest: AnyCancellable?
    private let frames = FrameClock()
    private var pace = Pace()
    private var coverageTimer: Timer?
    private var canvas = (scale: 1, width: 0, height: 0)
    private let recordingClock: (() -> Date)?
    private(set) var journal: FirstClickHost<WorkJournal>?
    private var tools: FirstClickHost<TownTools>?
    private(set) var panel: FirstClickHost<EditPanel>?
    private var town: TownModel { screen.town }
    private func clock() -> Date { recordingClock?() ?? Date() }

    /// `memory` is the name this place's view is remembered by.
    init(_ town: TownModel, place: Place = .window, memory: String? = nil, recordingClock: (() -> Date)? = nil) {
        screen = TownScreen(town: town, memory: memory)
        picture = town.village.picture()
        self.place = place
        self.recordingClock = recordingClock
        super.init(frame: .zero)
        wantsLayer = true
        layer?.backgroundColor = NSColor.black.cgColor
        content.magnificationFilter = .nearest
        content.minificationFilter = .nearest
        layer?.addSublayer(content)
        if place != .lesson {
            let paper = FirstClickHost(rootView: WorkJournal(town: town, onDesktop: place == .desktop))
            journal = paper
            pin(paper, [paper.topAnchor.constraint(equalTo: topAnchor, constant: place == .desktop ? 42 : 8),
                        paper.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8)])
            let bar = FirstClickHost(rootView: TownTools(screen: screen, town: town, edit: place == .desktop ? nil : { [weak self] in
                self?.setEditing { [weak self] in self?.setEditing(nil) }
            }) { [weak self] in self?.zoom(by: $0) })
            tools = bar
            bar.isHidden = place == .desktop
            pin(bar, [bar.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -8)])
            bottom = bar.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -8)
            bottom?.isActive = true
        }
        // A display that sleeps draws nothing, yet its town rests as well.
        rest = town.$resting.sink { [weak self] in if let self { picture.rest($0, at: clock()) } }
        setAccessibilityElement(place == .lesson)
        setAccessibilityRole(.image)
        NotificationCenter.default.addObserver(self, selector: #selector(reschedule), name: .NSProcessInfoPowerStateDidChange, object: nil)
        NSWorkspace.shared.notificationCenter.addObserver(self, selector: #selector(reschedule),
                                                          name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil)
    }

    required init?(coder: NSCoder) { fatalError() }

    deinit { coverageTimer?.invalidate() }

    private var bottom: NSLayoutConstraint?

    private func pin(_ view: NSView, _ constraints: [NSLayoutConstraint]) {
        view.translatesAutoresizingMaskIntoConstraints = false
        addSubview(view)
        NSLayoutConstraint.activate(constraints)
    }

    /// Buildings can be moved and changed until `exit` is called; nil ends it.
    func setEditing(_ exit: (() -> Void)?) {
        screen.edit(until: exit)
        panel?.removeFromSuperview()
        panel = nil
        if place == .desktop { tools?.isHidden = exit == nil }
        if exit != nil {
            let panel = FirstClickHost(rootView: EditPanel(screen: screen, town: town, tall: place == .desktop))
            self.panel = panel
            let centred = panel.centerXAnchor.constraint(equalTo: centerXAnchor)
            centred.priority = .defaultHigh
            pin(panel, [centred, panel.leadingAnchor.constraint(greaterThanOrEqualTo: leadingAnchor, constant: 8),
                        panel.trailingAnchor.constraint(lessThanOrEqualTo: trailingAnchor, constant: -8),
                        panel.bottomAnchor.constraint(equalTo: tools!.topAnchor, constant: -8)])
        }
        window?.makeFirstResponder(self)
        renderFrame()
    }

    // MARK: hands on the picture

    override var acceptsFirstResponder: Bool { place != .lesson }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { place == .desktop }

    private enum Drag { case ground, building(dx: Double, dy: Double) }
    private var drag: (from: CGPoint, last: CGPoint, what: Drag, moved: Bool)?

    override func mouseDown(with event: NSEvent) {
        guard place != .lesson else { return }
        window?.makeFirstResponder(self)
        press(at: convert(event.locationInWindow, from: nil))
    }
    override func mouseDragged(with event: NSEvent) { pull(to: convert(event.locationInWindow, from: nil)) }
    override func mouseUp(with event: NSEvent) { release() }

    func press(at point: CGPoint) {
        var what = Drag.ground
        if screen.placing == nil, let chosen = screen.selected, !chosen.fixed, building(at: point)?.id == chosen.id {
            let hand = ground(at: point)
            what = .building(dx: chosen.x - hand.x, dy: chosen.y - hand.y)
        }
        drag = (point, point, what, false)
    }

    func pull(to point: CGPoint) {
        guard var held = drag else { return }
        // A click is seldom perfectly still.
        guard held.moved || hypot(point.x - held.from.x, point.y - held.from.y) > 3 else { return }
        switch held.what {
        case .ground: screen.pan(right: pixels(point.x - held.last.x), down: -pixels(point.y - held.last.y))
        case .building(let dx, let dy):
            let hand = ground(at: point)
            screen.carry(x: hand.x + dx, y: hand.y + dy)
        }
        held.moved = true
        held.last = point
        drag = held
        awaken()
    }

    /// What is being put up follows the hand.
    func aim(at point: CGPoint) {
        let hand = ground(at: point)
        screen.aim(x: hand.x, y: hand.y)
        awaken()
    }

    func release() {
        guard let held = drag else { return }
        drag = nil
        if !held.moved {
            if screen.placing != nil { aim(at: held.from); screen.put() } else if screen.editing { screen.tap(building(at: held.from)) }
        } else if case .building = held.what { screen.drop() }
        awaken()
    }

    /// Two fingers move the picture, a wheel or ⌘ brings it closer.
    override func scrollWheel(with event: NSEvent) {
        guard place != .lesson else { return }
        if event.hasPreciseScrollingDeltas && !event.modifierFlags.contains(.command) {
            screen.pan(right: pixels(event.scrollingDeltaX), down: pixels(event.scrollingDeltaY))
            awaken()
        } else {
            wheel += event.scrollingDeltaY / (event.hasPreciseScrollingDeltas ? 40 : 1)
            step(at: event)
        }
    }

    override func magnify(with event: NSEvent) {
        guard place != .lesson else { return }
        wheel += event.magnification * 4
        step(at: event)
    }

    override func rotate(with event: NSEvent) {
        guard place != .lesson else { return }
        twist = event.phase == .began ? 0 : twist + event.rotation
        guard abs(twist) > 28 else { return }
        screen.turn(by: twist > 0 ? -1 : 1)
        twist = 0
        awaken()
    }

    private var wheel: CGFloat = 0
    private var twist: Float = 0

    private func step(at event: NSEvent) {
        guard abs(wheel) >= 1 else { return }
        zoom(by: wheel > 0 ? 1 : -1, around: convert(event.locationInWindow, from: nil))
        wheel = 0
    }

    /// The ground under `point` stays where it is, or the middle of the picture.
    func zoom(by steps: Int, around point: CGPoint? = nil) {
        let before = canvas.scale
        screen.look { $0.near += steps }
        renderFrame()
        guard let point, canvas.scale != before else { return }
        let right = (point.x - bounds.midX) * backing, down = (bounds.midY - point.y) * backing
        screen.pan(right: right / Double(canvas.scale) - right / Double(before), down: down / Double(canvas.scale) - down / Double(before))
        awaken()
    }

    override func keyDown(with event: NSEvent) {
        guard place != .lesson else { return super.keyDown(with: event) }
        switch event.specialKey {
        case .leftArrow: step(right: 24, down: 0)
        case .rightArrow: step(right: -24, down: 0)
        case .upArrow: step(right: 0, down: 24)
        case .downArrow: step(right: 0, down: -24)
        case .carriageReturn where screen.placing != nil, .enter where screen.placing != nil: screen.put()
        default:
            switch event.charactersIgnoringModifiers {
            case "+", "=": zoom(by: 1)
            case "-": zoom(by: -1)
            case "[": screen.turn(by: -1)
            case "]": screen.turn(by: 1)
            case "0": screen.wholeTown()
            default: return super.keyDown(with: event)
            }
        }
        awaken()
    }

    /// By the keys: what is being put up keeps to the middle.
    private func step(right: Double, down: Double) {
        screen.pan(right: right, down: down)
        screen.aim(x: screen.camera.x, y: screen.camera.y)
    }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.filter { $0.owner === self }.forEach(removeTrackingArea)
        guard place != .lesson else { return }
        addTrackingArea(NSTrackingArea(rect: .zero, options: [.mouseMoved, .mouseEnteredAndExited, .inVisibleRect, place == .desktop ? .activeAlways : .activeInKeyWindow],
                                       owner: self, userInfo: nil))
    }

    override func mouseMoved(with event: NSEvent) {
        let point = convert(event.locationInWindow, from: nil)
        guard screen.placing == nil else { NSCursor.crosshair.set(); return aim(at: point) }
        let hit = building(at: point)
        (screen.editing && hit != nil ? hit?.id == screen.selected?.id ? NSCursor.openHand : .pointingHand : .arrow).set()
        toolTip = screen.editing ? nil : hit.map { $0.story.isEmpty ? $0.name : $0.name + "\n" + $0.story }
    }

    override func mouseExited(with event: NSEvent) { NSCursor.arrow.set() }

    // MARK: from the screen to the town

    private var backing: CGFloat { window?.backingScaleFactor ?? 1 }
    /// Points of the screen as pixels of the picture.
    private func pixels(_ points: CGFloat) -> Double { points * backing / Double(canvas.scale) }

    private func pixel(at point: CGPoint) -> (x: Int, y: Int)? {
        guard content.frame.contains(point), canvas.width > 0 else { return nil }
        return (Int((point.x - content.frame.minX) * CGFloat(canvas.width) / content.frame.width),
                canvas.height - 1 - Int((point.y - content.frame.minY) * CGFloat(canvas.height) / content.frame.height))
    }

    func building(at point: CGPoint) -> Village.Building? {
        pixel(at: point).flatMap { picture.building(x: $0.x, y: $0.y) }.flatMap(town.village.building)
    }

    private func ground(at point: CGPoint) -> (x: Double, y: Double) {
        let step = screen.camera.ground(right: pixels(point.x - bounds.midX), down: pixels(bounds.midY - point.y))
        return (screen.camera.x + step.x, screen.camera.y + step.y)
    }

    /// Screen point in front of a building's door; nil when that is not in the picture.
    func landing(_ id: Int) -> CGPoint? {
        renderFrame()
        guard let window, canvas.width > 0, let pixel = picture.landing(id) else { return nil }
        let x = content.frame.minX + (CGFloat(pixel.x) + 0.5) * content.frame.width / CGFloat(canvas.width)
        let y = content.frame.maxY - (CGFloat(pixel.y) + 0.5) * content.frame.height / CGFloat(canvas.height)
        return window.convertPoint(toScreen: convert(CGPoint(x: x, y: y), to: nil))
    }

    // MARK: drawing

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
        // On the desktop the tools stand above the Dock.
        if place == .desktop, let screen = window?.screen { bottom?.constant = -8 - max(0, screen.visibleFrame.minY - screen.frame.minY) }
        super.layout()
        renderFrame()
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
                guard place == .desktop else { return }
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
            frames.start(view: self, screen: place == .desktop ? window.screen : nil, rate: frameRate)
            renderFrame()
        }
    }

    private var frameRate: Int {
        let saving = ProcessInfo.processInfo.isLowPowerModeEnabled
        // A picture that is being moved or drawn, or a building going up, runs smoothly. Nobody in the town at rest is
        // faster than about fifteen of its pixels a second.
        if picture.baking || Date().timeIntervalSince(screen.touched) < 0.5 { return saving ? 30 : 60 }
        if reduceMotion { return 1 }
        // With everybody in, only smoke, sails, water and the weather move, and nobody is there to watch them.
        return min(picture.rising ? (saving ? 30 : 60) : picture.asleep ? 10 : (saving ? 15 : 20), pace.limit)
    }

    /// Shows a change made by hand at once.
    private func awaken() { if frames.rate != frameRate { reschedule() } else if frames.rate <= 1 { renderFrame() } }

    func renderFrame(at presentation: Date? = nil) {
        guard let window, bounds.width >= 1, bounds.height >= 1 else { return }
        let began = CACurrentMediaTime()
        let backing = window.backingScaleFactor
        let pw = Int(bounds.width * backing), ph = Int(bounds.height * backing)
        let wall = clock()
        town.tick(wall)
        // The example town can start over.
        if picture.town !== town.village { picture = town.village.picture() }
        let fit = town.village.fit(screen.camera, width: pw, height: ph)
        if fit.near != screen.camera.near { screen.look { $0.near = fit.near } }
        let wasBaking = picture.baking
        let frame = picture.frame(screen.camera, width: fit.width, height: fit.height, at: presentation ?? wall, dusk: TownPicture.isDusk(wall),
                                  reduceMotion: reduceMotion, resting: town.resting, climate: town.scenery.climate(at: wall, over: town.village),
                                  selected: screen.selected?.id, plan: screen.plan, signs: backing / Double(fit.scale), budget: recordingClock == nil ? 0.012 : nil)
        canvas = (fit.scale, fit.width, fit.height)
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        CATransaction.begin()
        CATransaction.setDisableActions(true)
        content.contents = shared(frame) ?? Self.cgImage(frame.image)
        content.frame = CGRect(x: CGFloat((pw - w) / 2) / backing, y: CGFloat((ph - h) / 2) / backing,
                               width: CGFloat(w) / backing, height: CGFloat(h) / backing)
        write(picture.signs, unit: CGFloat(fit.scale) / backing, backing: backing)
        CATransaction.commit()
        let summary = say("마을") + " · " + town.summary
        if accessibilityLabel() != summary { setAccessibilityLabel(summary) }
        if !wasBaking { pace.add(CACurrentMediaTime() - began) }
        if frames.rate != 0 && frames.rate != frameRate { reschedule() }
    }

    /// What is still to be done, over the gauges in the picture. `unit` is the size of one of its pixels.
    private func write(_ signs: [TownPicture.Sign], unit: CGFloat, backing: CGFloat) {
        while labels.count < signs.count {
            let label = CATextLayer()
            label.font = Self.letters
            label.fontSize = Self.letters.pointSize
            label.alignmentMode = .center
            label.foregroundColor = NSColor(red: 1, green: 0.95, blue: 0.8, alpha: 1).cgColor
            label.backgroundColor = NSColor(red: 0.1, green: 0.08, blue: 0.14, alpha: 0.8).cgColor
            label.cornerRadius = 3
            content.addSublayer(label)
            labels.append(label)
        }
        for (i, label) in labels.enumerated() {
            label.isHidden = i >= signs.count
            guard i < signs.count else { continue }
            let sign = signs[i]
            if label.string as? String != sign.text || label.contentsScale != backing {
                label.string = sign.text
                label.contentsScale = backing
                label.bounds.size = CGSize(width: ceil((sign.text as NSString).size(withAttributes: [.font: Self.letters]).width) + 10, height: 15)
            }
            label.frame.origin = CGPoint(x: (((CGFloat(sign.x) + 0.5) * unit - label.bounds.width / 2) * backing).rounded() / backing,
                                         y: content.bounds.height - CGFloat(sign.y) * unit)
        }
    }

    /// The frame in memory shared with the graphics chip, which also turns its colours into the screen's own. Core Animation
    /// would convert every pixel of a CGImage here, which took more time than drawing the town.
    private func shared(_ frame: TownPicture.Frame) -> IOSurface? {
        surfaces.removeAll { $0.memory.width != frame.width || $0.memory.height != frame.height }
        let shown = content.contents as AnyObject?
        guard let i = surfaces.firstIndex(where: { !$0.memory.isInUse && $0.memory !== shown }) ?? {
            guard let new = IOSurface(properties: [.width: frame.width, .height: frame.height, .bytesPerElement: 4, .pixelFormat: kCVPixelFormatType_32BGRA]),
                  let colors = CGColorSpace(name: CGColorSpace.sRGB)?.copyPropertyList() else { return nil }
            IOSurfaceSetValue(new, kIOSurfaceColorSpace, colors)
            if surfaces.count > 3 { surfaces.removeFirst() }
            surfaces.append((new, []))
            return surfaces.count - 1
        }() else { return nil }
        let memory = surfaces[i].memory
        guard memory.lock(options: [], seed: nil) == KERN_SUCCESS else { return nil }
        frame.write(into: memory.baseAddress.assumingMemoryBound(to: UInt32.self), stride: memory.bytesPerRow / 4, over: &surfaces[i].shown)
        memory.unlock(options: [], seed: nil)
        return memory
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
