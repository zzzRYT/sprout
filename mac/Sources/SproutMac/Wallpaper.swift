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
    private var badges: [NSView] = []
    private var dismissal: DispatchWorkItem?

    func refresh() {
        for window in windows { (window.contentView as? TownView)?.renderFrame() }
    }

    /// Where on `screen` the materials for the building on `lot` land, when the town is showing there.
    func landing(lot: Int, on screen: NSScreen) -> CGPoint? {
        (windows.first { $0.screen == screen }?.contentView as? TownView)?.landing(lot: lot)
    }

    // Show each receipt even on a static, low-power desktop. It never
    // takes focus or stores file names, and is absent from PNG exports.
    func showFeedback(_ message: String) {
        clearFeedback()
        guard enabled else { return }
        for window in windows {
            guard let view = window.contentView else { continue }
            let text = NSTextField(labelWithString: message)
            text.font = .systemFont(ofSize: 15, weight: .semibold)
            text.textColor = NSColor(srgbRed: 1, green: 0.93, blue: 0.68, alpha: 1)
            let badge = NSStackView(views: [text])
            badge.edgeInsets = NSEdgeInsets(top: 10, left: 16, bottom: 10, right: 16)
            badge.wantsLayer = true
            badge.layer?.backgroundColor = NSColor(srgbRed: 0.10, green: 0.12, blue: 0.21, alpha: 0.96).cgColor
            badge.layer?.cornerRadius = 6
            view.addSubview(badge)
            badge.translatesAutoresizingMaskIntoConstraints = false
            NSLayoutConstraint.activate([
                badge.centerXAnchor.constraint(equalTo: view.centerXAnchor),
                badge.topAnchor.constraint(equalTo: view.topAnchor, constant: 104)
            ])
            badges.append(badge)
        }
        let work = DispatchWorkItem { [weak self] in self?.clearFeedback() }
        dismissal = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 9, execute: work)
    }

    private func clearFeedback() {
        dismissal?.cancel()
        dismissal = nil
        badges.forEach { $0.removeFromSuperview() }
        badges = []
    }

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

    private let openGame: () -> Void

    init(openGame: @escaping () -> Void = {}, town: @escaping @MainActor () -> TownModel) {
        self.openGame = openGame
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
        clearFeedback()
        windows.forEach { $0.orderOut(nil) }
        windows = []
        guard enabled else { return }
        for screen in NSScreen.screens {
            let window = NSWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false)
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle, .fullScreenNone]
            window.isReleasedWhenClosed = false
            window.hasShadow = false
            window.backgroundColor = .black
            window.contentView = TownView(desktop: true, game: true, openGame: openGame, town: town)
            window.setFrame(screen.frame, display: false)
            configure(window)
            window.orderFrontRegardless()
            windows.append(window)
        }
    }

    /// Confirm a negative AppKit visibility report using only layer,
    /// opacity and geometry. A full-screen transparent desktop icon layer
    /// or menu bar cannot hide a wallpaper. No pixels or titles are read.
    static func covered(_ window: NSWindow) -> Bool {
        guard let windowID = CGWindowID(exactly: window.windowNumber),
              let list = CGWindowListCopyWindowInfo([.optionOnScreenAboveWindow, .excludeDesktopElements],
                                                    windowID) as? [[String: Any]] else { return false }
        let origin = NSScreen.screens.first?.frame.maxY ?? 0
        var remaining = [CGRect(x: window.frame.minX, y: origin - window.frame.maxY,
                                width: window.frame.width, height: window.frame.height)]
        for info in list {
            guard let level = info[kCGWindowLayer as String] as? Int, level >= 0,
                  let opacity = info[kCGWindowAlpha as String] as? Double, opacity >= 0.99,
                  let bounds = info[kCGWindowBounds as String] as? [String: Any],
                  let rect = CGRect(dictionaryRepresentation: bounds as CFDictionary) else { continue }
            remaining = remaining.flatMap { area -> [CGRect] in
                let cut = area.intersection(rect)
                if cut.isEmpty { return [area] }
                return [CGRect(x: area.minX, y: area.minY, width: area.width, height: cut.minY - area.minY),
                        CGRect(x: area.minX, y: cut.maxY, width: area.width, height: area.maxY - cut.maxY),
                        CGRect(x: area.minX, y: cut.minY, width: cut.minX - area.minX, height: cut.height),
                        CGRect(x: cut.maxX, y: cut.minY, width: area.maxX - cut.maxX, height: cut.height)]
                    .filter { !$0.isEmpty }
            }
            if remaining.isEmpty { return true }
        }
        return false
    }

    /// Renders the current town once per display at native pixels and sets it as the static desktop picture.
    /// Keeps the 5 newest PNGs per display, since other Spaces and unplugged displays still point at earlier ones.
    static func exportStill(_ town: TownModel) throws {
        let dir = AppModel.supportDirectory.appendingPathComponent("Wallpapers", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let stamp = Int(Date().timeIntervalSince1970)
        for (i, screen) in NSScreen.screens.enumerated() {
            // macOS caches the desktop picture by URL, so the replacement needs a new file name to show up.
            let url = dir.appendingPathComponent("town-\(i)-\(stamp).png")
            try writePNG(town.state, everyone: town.showEveryone, resting: town.resting, scenery: town.scenery,
                         width: Int(screen.frame.width * screen.backingScaleFactor),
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

    static func writePNG(_ state: TownState, everyone: Bool = false, resting: Bool = false, scenery: Scenery = Scenery(season: .off),
                         width pw: Int, height ph: Int, to url: URL) throws {
        let fit = PixelEngine.fit(state, physicalWidth: pw, physicalHeight: ph)
        let now = Date()
        let frame = PixelEngine().frame(state, at: state.gameTime(at: now), width: fit.width, height: fit.height, dusk: PixelEngine.isDusk(now), reduceMotion: true,
                                        everyone: everyone, resting: resting, art: scenery.art, climate: scenery.climate(at: now, over: state), game: .thanks)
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
