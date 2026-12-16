import AppKit
import ImageIO
import SproutTown
import SwiftUI
import UniformTypeIdentifiers

/// `Sprout --screenshots <dir>`: draws the wallpaper frame and the app window offscreen with the app's own
/// renderer and views, so no Screen Recording permission is needed. Uses a throwaway store, never the real town.
@MainActor
enum Screenshots {
    static func write(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let model = AppModel(support: FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())"))

        let screen = NSScreen.main.map { (Int($0.frame.width * $0.backingScaleFactor), Int($0.frame.height * $0.backingScaleFactor)) }
        try WallpaperController.writePNG(model.demo.state, width: screen?.0 ?? 3024, height: screen?.1 ?? 1964,
                                         to: dir.appendingPathComponent("wallpaper.png"))

        for (tab, name) in ["window-access-guide", "window-example-town"].enumerated() {
            let view = NSHostingView(rootView: ContentView(tab: tab).environmentObject(model))
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 980, height: 700), styleMask: [.titled], backing: .buffered, defer: false)
            // The tab bar's backing draws white offscreen whatever the system appearance, so its labels need light mode.
            window.appearance = NSAppearance(named: .aqua)
            window.contentView = view
            window.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(2))
            window.displayIfNeeded()
            CATransaction.flush()
            guard let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds),
                  let context = NSGraphicsContext(bitmapImageRep: bitmap) else { throw CocoaError(.fileWriteUnknown) }
            // cacheDisplay draws on a clear bitmap, which hides light text; give it the window's own background.
            view.effectiveAppearance.performAsCurrentDrawingAppearance {
                context.cgContext.setFillColor(NSColor.windowBackgroundColor.cgColor)
                context.cgContext.fill(CGRect(x: 0, y: 0, width: bitmap.pixelsWide, height: bitmap.pixelsHigh))
            }
            view.cacheDisplay(in: view.bounds, to: bitmap)
            guard let png = bitmap.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent("\(name).png"))
        }
    }

    /// The same offscreen renderer as the wallpaper, with a synthetic clock and no file observation.
    static func record(to dir: URL) throws {
        let engine = PixelEngine()
        let width = PixelEngine.width, height = PixelEngine.height
        let t0 = Date()
        func clip(_ name: String, frames: Int, draw: (Double) -> PixelImage) throws {
            let out = dir.appendingPathComponent(name)
            try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
            for i in 0..<frames {
                let frame = draw(Double(i) / 20)
                let url = out.appendingPathComponent(String(format: "f%04d.png", i))
                guard let image = TownView.cgImage(frame),
                      let dest = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
                else { throw CocoaError(.fileWriteUnknown) }
                CGImageDestinationAddImage(dest, image, nil)
                guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
            }
        }

        try clip("photo-square-30x", frames: 250) { seconds in
            engine.constructionPreview(seconds: seconds, width: width, height: height)
        }
        let clips: [(String, [TownState.Item], Bool, Bool)] = [
            ("three-files-day", Array(repeating: .init(.photoStudio, .m), count: 3), false, false),
            ("bulk30-day", TownState.demoBatch, false, false),
            ("bulk30-dusk", TownState.demoBatch, true, false),
            ("bulk30-timelapse30x", TownState.demoBatch, false, true),
            ("idle-dusk", [], true, false),
        ]
        for (name, items, dusk, fast) in clips {
            var town = TownState.demo(now: t0.addingTimeInterval(-86400))
            let cleanup = t0.addingTimeInterval(0.5)
            let delivery = town.accept(items, at: cleanup, flyingWith: engine).delivery
            let start = delivery?.target.flatMap { town.buildings[$0].start } ?? cleanup
            let speed = 30.0
            try clip(name, frames: fast ? 280 : 240) { seconds in
                // Leave delivery in real time. The renderer keeps walking, pop and particle
                // durations in wall seconds while time between building stages contracts.
                let wall = t0.addingTimeInterval(seconds)
                let t = fast ? wall.addingTimeInterval(max(0, wall.timeIntervalSince(start)) * (speed - 1)) : wall
                var state = town
                state.advance(to: t)
                return engine.frame(state, deliveries: t >= cleanup ? delivery.map { [$0] } ?? [] : [], at: wall,
                                    width: width, height: height, dusk: dusk, reduceMotion: false,
                                    replay: fast ? (start, speed) : nil)
            }
        }
    }
}
