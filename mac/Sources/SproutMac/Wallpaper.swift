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
    private var exitEdit: (() -> Void)?

    func setEditing(_ exit: (() -> Void)?) {
        exitEdit = exit
        windows.forEach(configure)
    }

    private func configure(_ window: NSWindow) {
        let editing = exitEdit != nil
        let level = editing ? CGWindowLevelForKey(.desktopIconWindow) + 1 : CGWindowLevelForKey(.desktopWindow)
        window.level = NSWindow.Level(rawValue: Int(level))
        window.ignoresMouseEvents = !editing
        window.acceptsMouseMovedEvents = editing
        (window.contentView as? TownView)?.setEditing(editing, exit: exitEdit ?? {})
    }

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
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
            window.isReleasedWhenClosed = false
            window.hasShadow = false
            window.backgroundColor = .black
            window.contentView = TownView(town: town)
            window.setFrame(screen.frame, display: false)
            configure(window)
            window.orderFrontRegardless()
            windows.append(window)
        }
    }

    /// Renders the current town once per display at native pixels and sets it as the static desktop picture.
    /// Keeps the 5 newest PNGs per display, since other Spaces and unplugged displays still point at earlier ones.
    static func exportStill(_ state: TownState) throws {
        let dir = AppModel.supportDirectory.appendingPathComponent("Wallpapers", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let stamp = Int(Date().timeIntervalSince1970)
        for (i, screen) in NSScreen.screens.enumerated() {
            // macOS caches the desktop picture by URL, so the replacement needs a new file name to show up.
            let url = dir.appendingPathComponent("town-\(i)-\(stamp).png")
            try writePNG(state, width: Int(screen.frame.width * screen.backingScaleFactor),
                         height: Int(screen.frame.height * screen.backingScaleFactor), to: url)
            try NSWorkspace.shared.setDesktopImageURL(url, for: screen, options: [:])
        }
        try prune(dir)
    }

    /// Removes all but the 5 newest `town-<display>-<stamp>.png` of each display.
    static func prune(_ dir: URL) throws {
        let pngs = try FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
        let stamp = { (url: URL) in Int(url.deletingPathExtension().lastPathComponent.split(separator: "-").last ?? "") ?? 0 }
        for (_, exports) in Dictionary(grouping: pngs, by: { $0.lastPathComponent.split(separator: "-").dropLast() }) {
            for old in exports.sorted(by: { stamp($0) > stamp($1) }).dropFirst(5) {
                try FileManager.default.removeItem(at: old)
            }
        }
    }

    static func writePNG(_ state: TownState, width pw: Int, height ph: Int, to url: URL) throws {
        let fit = PixelEngine.fit(physicalWidth: pw, physicalHeight: ph)
        let now = Date()
        let frame = PixelEngine().frame(state, at: now, width: fit.width, height: fit.height, dusk: PixelEngine.isDusk(now), reduceMotion: true)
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
