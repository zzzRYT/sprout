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
            window.contentView = view
            window.layoutIfNeeded()
            RunLoop.main.run(until: Date().addingTimeInterval(0.5))
            window.displayIfNeeded()
            CATransaction.flush()
            // The layer tree, not cacheDisplay: SwiftUI text lives in layers that drawing the view skips.
            guard let layer = view.layer, let bitmap = view.bitmapImageRepForCachingDisplay(in: view.bounds),
                  let context = NSGraphicsContext(bitmapImageRep: bitmap) else { throw CocoaError(.fileWriteUnknown) }
            context.cgContext.setFillColor(NSColor.windowBackgroundColor.cgColor)
            context.cgContext.fill(view.bounds)
            if view.isFlipped {
                context.cgContext.translateBy(x: 0, y: view.bounds.height)
                context.cgContext.scaleBy(x: 1, y: -1)
            }
            layer.render(in: context.cgContext)
            guard let png = bitmap.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent("\(name).png"))
        }
    }
}
