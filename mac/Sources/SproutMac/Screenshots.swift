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
            let view = NSHostingView(rootView: ContentView(tab: tab, showTutorial: false).environmentObject(model))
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

    /// A short, scripted edit of a throwaway town, drawn offscreen. Use the
    /// same view, hit testing, confirmation controls and saved-state path.
    static func recordEdit(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let store = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
        defer { try? FileManager.default.removeItem(at: store) }
        let start = Calendar.current.startOfDay(for: Date()).addingTimeInterval(12 * 3600)
        var now = start
        let url = store.appendingPathComponent("town.json")
        let model = TownModel(url: url) {
            var town = TownState(key: TownState.demoKey, now: start - 86400)
            town.accept(TownState.demoBatch, at: start - 86400)
            town.advance(to: start)
            return town
        }
        let view = TownView(recordingClock: { now }, town: { model })
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1024, height: 640), styleMask: [.borderless],
                              backing: .buffered, defer: false)
        window.contentView = view
        window.layoutIfNeeded()
        view.renderFrame()

        // Choose an exposed facade from the depth buffer, independent of
        // screen scale and the order in which the demo buildings arrived.
        var points: [Int: [CGPoint]] = [:]
        for y in stride(from: 60, through: 360, by: 8) {
            for x in stride(from: 130, through: 900, by: 8) {
                let point = CGPoint(x: x, y: y)
                if let hit = view.building(at: point) { points[hit.serial, default: []].append(point) }
            }
        }
        guard let facade = points.values.max(by: { $0.count < $1.count }) else { throw CocoaError(.fileReadCorruptFile) }
        let original = model.state
        let target = facade[facade.count / 2]
        var pointer = CGPoint(x: 514, y: 416)
        var confirm = pointer
        for i in 0..<144 {
            now = start + Double(i) / 20
            if i == 10 { view.setEditing(true) { [weak view] in view?.setEditing(false, exit: {}) } }
            if (12...34).contains(i) {
                let u = CGFloat(i - 12) / 22
                pointer = CGPoint(x: 514 + u * (target.x - 514), y: 416 + u * (target.y - 416))
                view.point(at: pointer)
            }
            if i == 49 { view.point(at: target, click: true) }
            if i == 53, let bar = view.editor,
               let button = bar.arrangedSubviews.compactMap({ $0 as? NSButton }).first(where: { $0.title == "철거" }) {
                confirm = button.convert(CGPoint(x: button.bounds.midX, y: button.bounds.midY), to: view)
            }
            if (54...72).contains(i) {
                let u = CGFloat(i - 54) / 18
                pointer = CGPoint(x: target.x + u * (confirm.x - target.x), y: target.y + u * (confirm.y - target.y))
                view.point(at: pointer)
            }
            if i == 80 {
                let button = view.editor?.arrangedSubviews.compactMap { $0 as? NSButton }.first { $0.title == "철거" }
                button?.performClick(nil)
            }
            if i == 121 {
                let finish = view.editor?.arrangedSubviews.compactMap { $0 as? NSButton }.first { $0.title == "편집 종료" }
                finish?.performClick(nil)
            }
            view.renderFrame()
            window.layoutIfNeeded()
            window.displayIfNeeded()
            CATransaction.flush()
            guard let pixels = view.bitmapImageRepForCachingDisplay(in: view.bounds),
                  let context = NSGraphicsContext(bitmapImageRep: pixels) else { throw CocoaError(.fileWriteUnknown) }
            view.cacheDisplay(in: view.bounds, to: pixels)
            if (10..<84).contains(i) {
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current = context
                let cursor = NSCursor.arrow
                cursor.image.draw(at: CGPoint(x: pointer.x - cursor.hotSpot.x,
                                              y: pointer.y - cursor.image.size.height + cursor.hotSpot.y),
                                  from: .zero, operation: .sourceOver, fraction: 1)
                NSGraphicsContext.restoreGraphicsState()
            }
            guard let png = pixels.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent(String(format: "f%04d.png", i)))
        }

        // Show the same lot after the next synthetic order. No real Trash
        // access or desktop changes are involved in this recording.
        guard var restored = TownState.load(from: url) else { throw CocoaError(.fileReadCorruptFile) }
        let engine = PixelEngine()
        func still(_ town: TownState, _ name: String) throws {
            let picture = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            guard let image = TownView.cgImage(picture),
                  let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
                throw CocoaError(.fileWriteUnknown)
            }
            try png.write(to: dir.appendingPathComponent(name + ".png"))
        }
        restored.advance(to: now)
        try still(original, "original")
        try still(restored, "rubble")
        restored.accept(Array(repeating: .init(nil, .s), count: 3), at: now + 1)
        restored.advance(to: now + 90)
        try still(restored, "rebuilt")
    }

    /// Fixed synthetic cleanups. No NSApplication, windows, file watches or live stores.
    static func growth(to dir: URL) throws {
        let engine = PixelEngine()
        let start = Date(timeIntervalSince1970: 1_800_000_000)
        var town = TownState(key: TownState.demoKey, now: start)
        // Folders also contribute one material. Keep each trade below its shop
        // threshold for a reproducible timeline of 24 one-minute houses.
        town.accept(Array(repeating: .init(.bookstore, .s), count: 8)
                    + Array(repeating: .init(nil, .s), count: 64), at: start)
        func render(_ name: String, _ state: TownState, dusk: Bool = false) throws {
            let url = dir.appendingPathComponent(name + ".png")
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            let image = engine.frame(state, at: state.clock, width: 512, height: 320, dusk: dusk,
                                     reduceMotion: false, speed: state.speed)
            guard let cg = TownView.cgImage(image),
                  let target = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil)
            else { throw CocoaError(.fileWriteUnknown) }
            CGImageDestinationAddImage(target, cg, nil)
            guard CGImageDestinationFinalize(target) else { throw CocoaError(.fileWriteUnknown) }
        }
        for (name, offset) in [("clearing", 359.3), ("merge", 719.3), ("manor", 1439.3)] {
            for i in 0..<150 {
                town.advance(to: start + offset + Double(i) / 15)
                try render(String(format: "%@/f%03d", name, i), town)
            }
        }
        town.advance(to: start + 1460)
        for land in [Land.river, .hill] {
            guard town.select(land) else { throw CocoaError(.fileReadCorruptFile) }
            town.accept(Array(repeating: .init(land == .river ? .warehouse : .workshop, .s),
                              count: land == .river ? 30 : 21), at: town.clock)
            town.advance(to: town.clock + 2400)
        }
        for land in Land.allCases {
            town.select(land)
            try render(land.rawValue, town)
            try render(land.rawValue + "-dusk", town, dusk: true)
        }
        town.setSpeed(.quadruple, at: town.clock)
        _ = town.accept(Array(repeating: .init(.cinema, .l), count: 300), at: town.clock, flyingWith: engine)
        town.tick(at: town.clock + 0.30)
        try render("queue", town)
    }
}
