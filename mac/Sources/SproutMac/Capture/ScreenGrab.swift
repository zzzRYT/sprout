import AppKit
import SproutTown
import Vision

/// Takes pictures with the system's own `screencapture`, so the one code path works from macOS 13 on.
/// The PNG it writes is read and removed at once.
// shortcut: one process launch per picture (about 0.2 s), move to ScreenCaptureKit when macOS 14 is the minimum.
enum ScreenGrab {
    static var permitted: Bool { CGPreflightScreenCaptureAccess() }

    /// Shows the system prompt the first time and lists Sprout under Screen Recording.
    static func request() { CGRequestScreenCaptureAccess() }

    static func openSettings() {
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")!)
    }

    /// `rect` in global display points with the origin at the top-left of the main display.
    static func rect(_ rect: CGRect, done: @escaping (CGImage?) -> Void) {
        let r = rect.integral
        run(["-R\(Int(r.minX)),\(Int(r.minY)),\(Int(r.width)),\(Int(r.height))"], done: done)
    }

    /// The whole window without its shadow, even where other windows cover it.
    static func window(_ id: CGWindowID, done: @escaping (CGImage?) -> Void) {
        run(["-o", "-l\(id)"], done: done)
    }

    private static func run(_ arguments: [String], done: @escaping (CGImage?) -> Void) {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID().uuidString).png")
        let process = Process()
        process.executableURL = URL(fileURLWithPath: "/usr/sbin/screencapture")
        process.arguments = ["-x", "-t", "png"] + arguments + [file.path]
        process.terminationHandler = { _ in
            let image = CGImage.load(file)
            try? FileManager.default.removeItem(at: file)
            DispatchQueue.main.async { done(image) }
        }
        do { try process.run() } catch { done(nil) }
    }

    /// Global top-left rectangle of a screen, the coordinate space of `rect(_:)` and of window bounds.
    static func globalFrame(of screen: NSScreen) -> CGRect {
        let top = NSScreen.screens.first?.frame.maxY ?? screen.frame.maxY
        return CGRect(x: screen.frame.minX, y: top - screen.frame.maxY, width: screen.frame.width, height: screen.frame.height)
    }

    /// On-device text recognition off the main thread: the lines top to bottom with their boxes, and how flat
    /// the picture is. `scale` is the picture's pixels per point.
    static func read(_ image: CGImage, scale: CGFloat, done: @escaping ([TextLine], TextShape.Pixels) -> Void) {
        DispatchQueue.global(qos: .userInitiated).async {
            let (lines, pixels) = recognize(image, scale: scale)
            DispatchQueue.main.async { done(lines, pixels) }
        }
    }

    /// Synchronous so consumers can also reduce the text on their background queue.
    static func recognize(_ image: CGImage, scale: CGFloat) -> ([TextLine], TextShape.Pixels) {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = [Language.current.script, "en-US"]
        request.usesLanguageCorrection = true
        // Text from a 1x display is misread at its own size and reads well at twice that.
        try? VNImageRequestHandler(cgImage: scale < 2 ? image.doubled ?? image : image).perform([request])
        let lines = (request.results ?? []).compactMap { found in
            found.topCandidates(1).first.map {
                TextLine($0.string, x: found.boundingBox.minX, y: 1 - found.boundingBox.maxY,
                         width: found.boundingBox.width, height: found.boundingBox.height)
            }
        }
        let width = min(640, image.width)
        let pixels = TextShape.Pixels(rgba: image.rgba(width: width, height: max(1, image.height * width / max(1, image.width))), width: width)
        return (lines, pixels)
    }
}

/// The newest captures, kept as PNG files for reopening. Separate from the town, which never stores pictures.
final class CaptureHistory: ObservableObject {
    let directory: URL
    private let defaults: UserDefaults
    @Published private(set) var items: [URL] = []

    init(directory: URL, defaults: UserDefaults = .standard) {
        self.directory = directory
        self.defaults = defaults
        reload()
    }

    /// How many captures to keep; 0 keeps none.
    var cap: Int {
        get { defaults.object(forKey: "captureHistoryCap") as? Int ?? 10 }
        set {
            defaults.set(max(0, newValue), forKey: "captureHistoryCap")
            try? Self.prune(directory, keep: cap)
            reload()
        }
    }

    func add(_ image: CGImage) {
        guard cap > 0, let png = image.png else { return }
        do {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            // Milliseconds keep names unique and sortable.
            try png.write(to: directory.appendingPathComponent("capture-\(Int(Date().timeIntervalSince1970 * 1000)).png"), options: .atomic)
            try Self.prune(directory, keep: cap)
        } catch { NSLog("Sprout: could not save capture history: \(error)") }
        reload()
    }

    func clear() {
        try? Self.prune(directory, keep: 0)
        reload()
    }

    private func reload() { items = Self.captures(in: directory) }

    /// Newest first.
    static func captures(in directory: URL) -> [URL] {
        let stamp = { (url: URL) in Int(url.deletingPathExtension().lastPathComponent.dropFirst("capture-".count)) ?? 0 }
        return ((try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? [])
            .filter { $0.lastPathComponent.hasPrefix("capture-") && $0.pathExtension == "png" }
            .sorted { stamp($0) > stamp($1) }
    }

    static func prune(_ directory: URL, keep: Int) throws {
        for old in captures(in: directory).dropFirst(keep) { try FileManager.default.removeItem(at: old) }
    }
}

/// A capture that floats above everything: drag to move, scroll to resize, double-click to close.
final class PinWindow: NSPanel {
    private let image: CGImage
    private var onClose: (PinWindow) -> Void

    init(_ sketch: Sketch, onClose: @escaping (PinWindow) -> Void) {
        image = sketch.image
        self.onClose = onClose
        let size = sketch.pointSize
        super.init(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless, .nonactivatingPanel],
                   backing: .buffered, defer: false)
        level = .floating
        isReleasedWhenClosed = false
        isMovableByWindowBackground = true
        hasShadow = true
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let view = PinImageView(image: NSImage(cgImage: image, size: size))
        view.imageScaling = .scaleAxesIndependently
        view.setAccessibilityLabel(say("고정한 캡처"))
        let menu = NSMenu()
        menu.addItem(withTitle: say("복사하기"), action: #selector(copyImage), keyEquivalent: "")
        menu.addItem(withTitle: say("닫기"), action: #selector(closePin), keyEquivalent: "")
        menu.items.forEach { $0.target = self }
        view.menu = menu
        contentView = view
        contentAspectRatio = size
        center()
    }

    override var canBecomeKey: Bool { true }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown && event.clickCount == 2 { return closePin() }
        super.sendEvent(event)
    }

    override func scrollWheel(with event: NSEvent) {
        let factor = 1 + max(-0.2, min(0.2, event.scrollingDeltaY / 200))
        let width = max(80, min(frame.width * factor, CGFloat(image.width)))
        let height = width * frame.height / frame.width
        setFrame(NSRect(x: frame.midX - width / 2, y: frame.midY - height / 2, width: width, height: height), display: true)
    }

    @objc private func copyImage() { Clipboard.copy(image, pointSize: frame.size) }

    @objc private func closePin() {
        orderOut(nil)
        onClose(self)
    }
}

private final class PinImageView: NSImageView {
    override var mouseDownCanMoveWindow: Bool { true }
}

enum Clipboard {
    static func copy(_ image: CGImage, pointSize: CGSize) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.writeObjects([NSImage(cgImage: image, size: pointSize)])
    }

    static func copy(_ text: String) {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
    }
}
