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

    /// `Sprout --record <dir>`: offscreen 20 fps frames of the example town, a day after its last cleanup so every lot
    /// is finished, around one more Trash cleanup (3 files, 30 files, 30 files at 30× speed), one PNG folder per clip.
    static func record(to dir: URL) throws {
        let engine = PixelEngine()
        let fit = PixelEngine.fit(physicalWidth: 2560, physicalHeight: 1600)
        let t0 = Date()
        let clips: [(String, [TownState.Item], Double, Int, Bool)] = [
            ("three-files-day", Array(repeating: .init(.photoStudio, .m), count: 3), 1, 240, false), ("bulk30-day", TownState.demoBatch, 1, 240, false),
            ("bulk30-dusk", TownState.demoBatch, 1, 240, true), ("bulk30-timelapse30x", TownState.demoBatch, 30, 280, false),
        ]
        for (name, items, speed, frames, dusk) in clips {
            let out = dir.appendingPathComponent(name)
            try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
            var town = TownState.demo(now: t0.addingTimeInterval(-86400))
            let cleanup = t0.addingTimeInterval(0.5)
            let delivery = town.accept(items, at: cleanup, flyingWith: engine).delivery
            for i in 0..<frames {
                let t = t0.addingTimeInterval(Double(i) / 20 * speed)
                var state = town
                state.advance(to: t)
                let frame = engine.frame(state, deliveries: t >= cleanup ? delivery.map { [$0] } ?? [] : [], at: t,
                                         width: fit.width, height: fit.height, dusk: dusk, reduceMotion: false)
                guard let image = TownView.cgImage(frame),
                      let dest = CGImageDestinationCreateWithURL(out.appendingPathComponent(String(format: "f%04d.png", i)) as CFURL,
                                                                 UTType.png.identifier as CFString, 1, nil)
                else { throw CocoaError(.fileWriteUnknown) }
                CGImageDestinationAddImage(dest, image, nil)
                guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
            }
        }
    }
}
