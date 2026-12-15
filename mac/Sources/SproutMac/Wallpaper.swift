import AppKit
import ImageIO
import SproutTown
import UniformTypeIdentifiers

/// Live town behind the desktop icons: one borderless, click-through window per display at desktop level,
/// on every Space, kept out of Cmd-Tab window cycling and Mission Control.
@MainActor
final class WallpaperController {
    private var windows: [NSWindow] = []
    private let town: @MainActor () -> TownModel
    private var enabled = false

    init(town: @escaping @MainActor () -> TownModel) {
        self.town = town
        NotificationCenter.default.addObserver(forName: NSApplication.didChangeScreenParametersNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.rebuild() }
        }
    }

    func setEnabled(_ on: Bool) {
        enabled = on
        rebuild()
    }

    private func rebuild() {
        windows.forEach { $0.orderOut(nil) }
        windows = []
        guard enabled else { return }
        for screen in NSScreen.screens {
            let window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
            window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)))
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
            window.ignoresMouseEvents = true
            window.isReleasedWhenClosed = false
            window.hasShadow = false
            window.backgroundColor = .black
            window.contentView = TownView(town: town)
            window.setFrame(screen.frame, display: false)
            window.orderFrontRegardless()
            windows.append(window)
        }
    }

    /// Renders the current town once per display at native pixels and sets it as the static desktop picture.
    /// Keeps one PNG per display: each export replaces the previous one.
    static func exportStill(_ state: TownState) throws {
        let dir = AppModel.supportDirectory.appendingPathComponent("Wallpapers", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let stamp = Int(Date().timeIntervalSince1970)
        var current: Set<String> = []
        for (i, screen) in NSScreen.screens.enumerated() {
            // macOS caches the desktop picture by URL, so the replacement needs a new file name to show up.
            let url = dir.appendingPathComponent("town-\(i)-\(stamp).png")
            try writePNG(state, width: Int(screen.frame.width * screen.backingScaleFactor),
                         height: Int(screen.frame.height * screen.backingScaleFactor), to: url)
            try NSWorkspace.shared.setDesktopImageURL(url, for: screen, options: [:])
            current.insert(url.lastPathComponent)
        }
        for old in try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
        where !current.contains(old.lastPathComponent) {
            try FileManager.default.removeItem(at: old)
        }
    }

    static func writePNG(_ state: TownState, width pw: Int, height ph: Int, to url: URL) throws {
        let fit = SceneRenderer.fit(physicalWidth: pw, physicalHeight: ph)
        let frame = SceneRenderer().render(state, at: Date(), width: fit.width, height: fit.height, reduceMotion: true)
        guard let small = TownView.cgImage(frame),
              let ctx = CGContext(data: nil, width: pw, height: ph, bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
        else { throw CocoaError(.fileWriteUnknown) }
        ctx.interpolationQuality = .none
        let w = fit.width * fit.scale, h = fit.height * fit.scale
        ctx.draw(small, in: CGRect(x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h))
        guard let image = ctx.makeImage(),
              let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
        else { throw CocoaError(.fileWriteUnknown) }
        CGImageDestinationAddImage(dest, image, nil)
        guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
    }
}
