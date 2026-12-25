import AppKit
import ImageIO
import SproutTown
import UniformTypeIdentifiers

/// `Sprout --screenshots <dir>`: draws the wallpaper frame offscreen with the app's own renderer, so no
/// Screen Recording permission is needed. Uses a throwaway store, never the real town.
@MainActor
enum Screenshots {
    static func write(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let model = AppModel(support: FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())"))

        let screen = NSScreen.main.map { (Int($0.frame.width * $0.backingScaleFactor), Int($0.frame.height * $0.backingScaleFactor)) }
        try WallpaperController.writePNG(model.demo.state, width: screen?.0 ?? 3024, height: screen?.1 ?? 1964,
                                         to: dir.appendingPathComponent("wallpaper.png"))
    }

    /// The same offscreen renderer as the wallpaper, with a synthetic clock and made-up captures.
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
        let clips: [(String, [CaptureFeatures], Bool, Bool)] = [
            ("one-capture-day", [TownState.demoShots[7]], false, false),
            ("bulk10-day", TownState.demoShots, false, false),
            ("bulk10-dusk", TownState.demoShots, true, false),
            ("bulk10-timelapse30x", TownState.demoShots, false, true),
            ("idle-dusk", [], true, false),
        ]
        for (name, shots, dusk, fast) in clips {
            var town = TownState.demo(now: t0.addingTimeInterval(-86400))
            let captured = t0.addingTimeInterval(0.5), before = town.buildings.count
            for _ in shots { town.record(.material, at: captured) }
            let deliveries = shots.map { town.capture($0, at: captured, arrivingAfter: SuckEffect.direct.duration, timedBy: engine) }
            let start = town.buildings.dropFirst(before).first?.start ?? captured
            let speed = 30.0
            try clip(name, frames: fast ? 280 : 240) { seconds in
                // Leave delivery in real time. The renderer keeps walking, pop and particle
                // durations in wall seconds while time between building stages contracts.
                let wall = t0.addingTimeInterval(seconds)
                let t = fast ? wall.addingTimeInterval(max(0, wall.timeIntervalSince(start)) * (speed - 1)) : wall
                var state = town
                state.advance(to: t)
                return engine.frame(state, deliveries: deliveries, at: wall, width: width, height: height, dusk: dusk, reduceMotion: false,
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
            town.simulateCaptures(TownState.demoShots, at: start - 86400)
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

        // Show the same lot after the next made-up capture. No real
        // screen or desktop changes are involved in this recording.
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
        restored.simulateCaptures(Array(TownState.demoShots.prefix(1)), at: now + 1)
        restored.advance(to: now + 90)
        try still(restored, "rebuilt")
    }

    /// The lanes with their journal, drawn offscreen by the wallpaper's own view. Made-up towns in throwaway stores:
    /// no activity is monitored and no screen, clipboard or folder is read.
    static func growth(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let store = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
        defer { try? FileManager.default.removeItem(at: store) }
        let noon = Calendar.current.startOfDay(for: Date()).addingTimeInterval(12 * 3600)

        /// `houses` cottages with a shop after every fourth, all finished, and `newcomers` residents who moved in today.
        func town(_ buildings: Int, newcomers: Int, hours: Double) -> TownState {
            var town = TownState(key: TownState.demoKey, now: noon - 40 * 86400)
            let trades: [ContentCategory] = [.document, .code, .table, .chat]
            town.simulateCaptures((0..<buildings).map { n in
                let look = TownState.demoShots[n % 10]
                return CaptureFeatures(colors: look.colors, x: look.x, y: look.y, area: [0.05, 0.2, 0.6][n % 3],
                                       shares: [n % 5 == 4 ? trades[n / 5 % 4] : .other: 1])
            }, at: town.clock)
            town.tick(at: noon - 60)
            town.record(.arrivals(newcomers), at: noon - 60)
            town.record(.work(hours * 3600), at: noon - 60)
            town.record(.rest(25 * 60), at: noon - 60)
            for _ in 0..<12 { town.record(.capture, at: noon - 60) }
            for _ in 0..<48 { town.record(.material, at: noon - 60) }
            for _ in 0..<86 { town.record(.switched, at: noon - 60) }
            town.tick(at: noon)
            return town
        }

        func shoot(_ name: String, _ state: TownState, open: Bool = false, dusk: Bool = false, editing: Bool = false,
                   everyone: Bool = false, resting: Bool = false, scenery: Scenery = Scenery(season: .off),
                   game: Bool = false, size: CGSize = CGSize(width: 1512, height: 982)) throws {
            let model = TownModel(url: store.appendingPathComponent(name + ".json")) { state }
            model.journalOpen = open
            model.showEveryone = everyone
            model.resting = resting
            model.scenery = scenery
            model.tracked = true
            let now = dusk ? noon + 8 * 3600 : noon
            let view = TownView(desktop: !game, game: true, recordingClock: { now }, town: { model })
            let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
            window.contentView = view
            if editing { view.setEditing(true) {} }
            window.layoutIfNeeded()
            view.renderFrame()
            window.displayIfNeeded()
            CATransaction.flush()
            guard let pixels = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { throw CocoaError(.fileWriteUnknown) }
            view.cacheDisplay(in: view.bounds, to: pixels)
            guard let png = pixels.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent(name + ".png"))
        }

        for count in [1, 6, 14, 40] { try shoot("town-\(count)", town(count, newcomers: 0, hours: 1), open: count == 6) }
        for hours in [0, 4, 8] { try shoot("hours-\(hours)", town(100, newcomers: 0, hours: Double(hours))) }
        let grown = town(100, newcomers: 70, hours: 5)
        try shoot("landmarks-open", grown, open: true)
        try shoot("landmarks-folded-warning", grown)
        try shoot("landmarks-dusk", grown, dusk: true)
        try shoot("resting", grown, resting: true)
        try shoot("everyone", grown, everyone: true)
        for (season, weather) in [(Scenery.Season.spring, Scenery.Weather.clear), (.summer, .rain), (.autumn, .clear), (.winter, .snow)] {
            try shoot("season-\(season.rawValue)", grown, scenery: Scenery(season: season, weather: weather))
            try shoot("season-\(season.rawValue)-dusk", grown, dusk: true, scenery: Scenery(season: season, weather: weather))
        }
        var building = town(30, newcomers: 0, hours: 5)
        building.capture(TownState.demoShots, at: noon - 40)
        building.tick(at: noon)
        try shoot("season-building", building, scenery: Scenery(season: .winter, weather: .snow))
        try shoot("classic", grown, scenery: Scenery(art: .classic, season: .off))
        try shoot("editing", grown, open: true, editing: true, size: CGSize(width: 1280, height: 800))
        // The game: a few days of help, then the same town mid-feast, by day and by night.
        var helped = town(9, newcomers: 5, hours: 3)
        for (n, chore) in ["보고서 초안 쓰기", "장보기", "책 20쪽 읽기", "운동 30분", "메일 답장", "방 정리"].enumerated() {
            helped.help(.add(chore), at: noon)
            if n < 4, let id = helped.board.chores.first(where: { $0.title == chore })?.id { helped.help(.finish(id), at: noon) }
        }
        while let wish = helped.board.wishes.first(where: { $0.missing == nil }), helped.materials > 40 { helped.help(.grant(wish.id), at: noon) }
        try shoot("game", helped, scenery: Scenery(season: .spring, weather: .clear), game: true, size: CGSize(width: 1220, height: 800))
        var fair = grown
        for n in 0..<110 { fair.help(.add("\(n)"), at: noon); fair.help(.finish(fair.board.chores[0].id), at: noon) }
        for _ in 0..<400 where !fair.feasting { // turn wishes down until someone asks for a feast
            for wish in fair.board.wishes { fair.help(wish.text.contains("잔치") ? .grant(wish.id) : .pass(wish.id), at: noon) }
        }
        try shoot("feast", fair, scenery: Scenery(season: .summer, weather: .clear))
        fair.tick(at: noon + 8 * 3600 - 60)
        for _ in 0..<400 where !fair.feasting {
            for wish in fair.board.wishes { fair.help(wish.text.contains("잔치") ? .grant(wish.id) : .pass(wish.id), at: noon) }
        }
        try shoot("feast-dusk", fair, dusk: true, scenery: Scenery(season: .autumn, weather: .clear))
        try shoot("window", grown, size: CGSize(width: 940, height: 595))
        try shoot("wide", grown, size: CGSize(width: 1920, height: 720))
    }
}
