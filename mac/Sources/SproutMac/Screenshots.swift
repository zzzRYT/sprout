import AppKit
import SproutTown
import SwiftUI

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
            RunLoop.main.run(until: Date().addingTimeInterval(0.5))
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
}
