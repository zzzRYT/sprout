import AppKit
import SproutTown

/// `Sprout --screenshots <dir>`: made-up towns in throwaway stores, drawn offscreen by the app's own views. No activity is
/// counted and neither the screen nor the real town is read.
@MainActor
enum Screenshots {
    static func write(to dir: URL) throws {
        _ = NSApplication.shared
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let store = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
        defer { try? FileManager.default.removeItem(at: store) }
        let noon = Calendar.current.startOfDay(for: Date()).addingTimeInterval(12 * 3600)

        func town(days: Int) -> TownModel {
            TownModel(url: store.appendingPathComponent("\(UUID()).json")) {
                let town = Village(key: Village.exampleKey)
                town.gift()
                for _ in 0..<days { town.example() }
                // This morning, so that the journal has something to say.
                if days > 0 { _ = town.record([.working: 9000, .typing: 1900, .clicking: 1080, .scrolling: 840, .switching: 41, .copying: 19, .pasting: 17, .capturing: 3], at: noon) }
                return town
            }
        }

        func shoot(_ name: String, _ model: TownModel, open: Bool = false, dusk: Bool = false, choosing: Bool = false, shelf: String? = nil, putting: Bool = false, scenery: Scenery = Scenery(season: .off),
                   camera: Camera = Camera(), place: TownView.Place = .desktop, size: CGSize = CGSize(width: 1512, height: 982)) throws {
            model.journalOpen = open
            model.scenery = scenery
            model.tracked = true
            model.tracksHands = true
            model.openHistory = {}
            let now = dusk ? noon + 8 * 3600 : noon
            let view = TownView(model, place: place, recordingClock: { now })
            view.screen.look { $0 = camera }
            let window = NSWindow(contentRect: NSRect(origin: .zero, size: size), styleMask: [.borderless], backing: .buffered, defer: false)
            window.contentView = view
            if choosing {
                view.setEditing {}
                // Something large near the middle of the picture.
                let middle = CGPoint(x: size.width / 2, y: size.height / 2)
                window.layoutIfNeeded()
                let hits = stride(from: 0.0, to: 260, by: 20).lazy.compactMap { view.building(at: CGPoint(x: middle.x - $0, y: middle.y + $0 / 2)) }
                view.screen.select(hits.first { !$0.fixed }?.id)
            }
            if let shelf {
                view.setEditing {}
                view.screen.shop(true, shelf: shelf)
            }
            if putting, let ware = model.village.shop().last(where: \.stored) {
                view.setEditing {}
                view.screen.place(ware)
            }
            window.layoutIfNeeded()
            // SwiftUI lays its panels out on the next turn of the run loop.
            RunLoop.main.run(until: Date().addingTimeInterval(0.1))
            view.renderFrame()
            window.displayIfNeeded()
            CATransaction.flush()
            guard let pixels = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { throw CocoaError(.fileWriteUnknown) }
            view.cacheDisplay(in: view.bounds, to: pixels)
            guard let png = pixels.representation(using: .png, properties: [:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to: dir.appendingPathComponent(name + ".png"))
        }

        for days in [0, 1, 3, 30, 100] { try shoot("day-\(days)", town(days: days), open: days == 1) }
        let grown = town(days: 10)
        for turn in 0..<4 { try shoot("turn-\(turn)", grown, camera: Camera(turn: turn)) }
        try shoot("near", grown, camera: Camera(near: 4))
        try shoot("dusk", grown, dusk: true)
        for (season, weather) in [(Scenery.Season.spring, Scenery.Weather.clear), (.summer, .rain), (.autumn, .clear), (.winter, .snow)] {
            try shoot("season-\(season.rawValue)", grown, scenery: Scenery(season: season, weather: weather))
            try shoot("season-\(season.rawValue)-dusk", grown, dusk: true, scenery: Scenery(season: season, weather: weather))
        }
        try shoot("editing", grown, choosing: true, camera: Camera(near: 2))
        try shoot("shop", grown, shelf: "이야기")
        try shoot("shop-europe", grown, shelf: "유럽")
        try shoot("window-shop", grown, shelf: "동아시아", place: .window, size: CGSize(width: 668, height: 431))
        _ = grown.collect(nil)
        let bought = TownView(grown, place: .window).screen
        for ware in grown.village.shop().prefix(3) { bought.buy(ware) }
        try shoot("shop-store", grown, shelf: TownScreen.store)
        try shoot("placing", grown, putting: true, camera: Camera(x: -40, y: 40, near: 1))
        for (ware, x) in zip(grown.village.shop().prefix(3), [-90.0, -40, 10]) {
            bought.place(ware)
            bought.aim(x: x, y: 50)
            bought.put()
        }
        try shoot("bought", grown, camera: Camera(x: -40, y: 50, near: 1))
        try shoot("window", grown, open: true, place: .window, size: CGSize(width: 1220, height: 800))
        try shoot("window-editing", grown, choosing: true, place: .window, size: CGSize(width: 1220, height: 800))
    }
}
