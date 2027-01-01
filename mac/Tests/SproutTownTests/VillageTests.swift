import AppKit
import XCTest
@testable import SproutMac
@testable import SproutTown

private let morning = Calendar.current.date(from: DateComponents(year: 2027, month: 3, day: 2, hour: 9))!

private func shot(_ shares: [ContentCategory: Double] = [.code: 1], shape: TextShape? = nil) -> CaptureFeatures {
    CaptureFeatures(colors: [RGB(0.97, 0.97, 0.96), RGB(0.9, 0.25, 0.2)], x: 0.4, y: 0.5, area: 0.2, shares: shares, shape: shape)
}

/// A folder of its own, gone after the test.
private func folder(_ test: XCTestCase) throws -> URL {
    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
    test.addTeardownBlock { try? FileManager.default.removeItem(at: dir) }
    return dir
}

private func example(days: Int) -> Village {
    let town = Village(key: Village.exampleKey)
    for _ in 0..<days { town.example() }
    return town
}

/// The rules themselves are tested where they run fastest, in web/test.mjs. These are about what the app hands over and keeps.
final class VillageTests: XCTestCase {
    func testEveryHabitBuildsAndTheDayRemembersIt() {
        for habit in Habit.allCases where habit != .resting {
            let town = Village(key: Village.exampleKey), amount: Double = habit.isTime ? 300 : 2
            _ = town.record([habit: amount], at: morning)
            let status = town.status(at: morning)
            XCTAssertEqual(status.today.amount(of: habit), amount, habit.rawValue)
            XCTAssertGreaterThan(Double(status.done) + status.sites.reduce(0) { $0 + $1.part }, 0, habit.rawValue)
            XCTAssertFalse(town.leads(habit).isEmpty)
            // The rules call it by the same name, as the reason for the house that comes next or stands already.
            XCTAssertTrue(([status.next] + town.history().map(\.story) + status.sites.compactMap { town.building($0.id)?.story }).contains { $0.contains(habit.title) }, habit.rawValue)
        }
    }

    func testABuildingTellsWhyItWasBuiltAlsoAfterARelaunch() throws {
        let town = Village(key: Village.exampleKey)
        town.gift()
        var news = [Village.News]()
        while news.isEmpty { news = town.record([.typing: 60], at: morning) }
        let copying = town.status(at: morning).progress(of: .copying)
        XCTAssertTrue(copying.now == 0 && copying.need > 0)
        let id = try XCTUnwrap(news[0].id), story = try XCTUnwrap(town.building(id)?.story)
        XCTAssertTrue(story.hasPrefix(try XCTUnwrap(news[0].why)) && story.contains("타자"), story)
        // The page of what was built begins with it; the present came before the days were counted.
        let history = town.history()
        XCTAssertEqual(history.map(\.day), [Village.day(morning), nil])
        XCTAssertEqual([history[0].id, history[0].story == story ? id : 0], [id, id])
        XCTAssertEqual(try XCTUnwrap(Village(save: town.save)).history(), history)
    }

    func testMidnightResetsOnlyTheDayAndABreakIsNoticed() {
        let town = Village(key: Village.exampleKey)
        var now = morning, news = [Village.News]()
        func spend(_ minutes: Int) { for _ in 0..<minutes { now += 60; news += town.record([.working: 60, .typing: 20, .copying: 1], at: now) } }
        spend(30)
        now += 360
        spend(1)
        XCTAssertEqual(town.status(at: now).today.amount(of: .resting), 1)
        now += 360
        spend(1)
        XCTAssertEqual(town.status(at: now).today.amount(of: .resting), 1, "hardly at work since")
        let before = town.status(at: now)
        XCTAssertGreaterThan(before.done, 1)
        XCTAssertEqual(before.today.built, before.done)
        XCTAssertEqual(news.filter { $0.id != nil }.count, before.done)
        XCTAssertEqual(before.today.ripe, 32 * 60 / 28800, accuracy: 0.001)

        let tomorrow = town.status(at: now + 86400)
        XCTAssertEqual([tomorrow.today.built, tomorrow.done], [0, before.done])
        XCTAssertEqual(tomorrow.today.amount(of: .working), 0)
    }

    func testTheFirstHouseIsAPresentGivenOnce() {
        for _ in 0..<3 {
            let town = Village(key: Village.randomKey())
            XCTAssertEqual(town.gift().map(\.text), ["굴뚝집 완성!"])
            XCTAssertTrue(town.gift().isEmpty)
            let status = town.status(at: morning)
            XCTAssertEqual([status.done, status.homes, status.people], [1, 1, 2])
        }
    }

    func testASavedTownGoesOnAsItWas() throws {
        let url = try folder(self).appendingPathComponent("village.json"), town = example(days: 3)
        _ = town.capture(CaptureFeatures.blend(shot()))
        try town.save(to: url)
        let again = try XCTUnwrap(Village.load(from: url))
        XCTAssertEqual(again.save, town.save)
        XCTAssertEqual(again.skySeed, town.skySeed)
        XCTAssertEqual(again.example(), town.example())
        XCTAssertEqual(again.save, town.save)
        func picture(_ town: Village) -> [UInt32] { town.picture().frame(Camera(turn: 1), width: 320, height: 220, at: morning, dusk: true, reduceMotion: true).pixels }
        XCTAssertEqual(picture(again), picture(town))
    }

    func testATownThatCannotBeReadIsMovedAsideNotOverwritten() throws {
        for unreadable in [false, true] {
            let dir = try folder(self), url = dir.appendingPathComponent("village.json")
            let old = unreadable ? example(days: 1).save : Data("{\"v\": \"from another version\"}".utf8)
            try old.write(to: url)
            if unreadable {
                try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: url.path)
                try XCTSkipIf((try? Data(contentsOf: url)) != nil, "running with permission to read any file")
            }
            XCTAssertNil(Village.load(from: url))
            try Village(key: Village.randomKey()).save(to: url)
            let names = try FileManager.default.contentsOfDirectory(atPath: dir.path).sorted()
            XCTAssertEqual(names.count, 2)
            XCTAssertTrue(names[1].hasPrefix("village.json.unreadable-"))
            let aside = dir.appendingPathComponent(names[1])
            try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: aside.path)
            XCTAssertEqual(try Data(contentsOf: aside), old)
            XCTAssertNotNil(Village.load(from: url))
        }
    }

    /// A town from before the quarters keeps its houses and its key, once, and its own file is left alone.
    @MainActor
    func testAnOlderTownMovesOver() throws {
        // 0.3: no looks, tallies of trashed files. The second house was torn down.
        let early = """
        {"key":"c3Byb3V0LWRlbW8ta2V5IQ==","accepted":7,"clock":800,"perKind":["bookstore",4],"parcels":[{"number":7,"kind":"bookstore","arrival":700}],
         "buildings":[{"serial":1,"design":{"kind":"cottage","tier":0,"seed":123456},"lot":0,"ordered":530,"start":530,"end":590,"worker":0,"done":true},
                      {"serial":2,"design":{"kind":"cottage","tier":0,"seed":654321},"lot":1,"ordered":730,"start":730,"end":790,"worker":0,"done":true,"demolition":800}]}
        """
        let fixture = try XCTUnwrap(Bundle.module.url(forResource: "town-0.4", withExtension: "json", subdirectory: "Fixtures"))
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fixture)) as? [String: Any])
        let standing = try XCTUnwrap(raw["buildings"] as? [[String: Any]]).filter { $0["demolition"] == nil }.count
        for (data, houses) in [(Data(early.utf8), 1), (try Data(contentsOf: fixture), standing)] {
            let support = try folder(self), old = support.appendingPathComponent("town.json")
            try data.write(to: old)
            let app = AppModel(support: support)
            XCTAssertEqual(app.mine.status.homes, houses)
            XCTAssertEqual(app.mine.status.done, houses + app.mine.status.big)
            XCTAssertEqual(try Data(contentsOf: old), data)
            app.mine.record([.working: 3600, .typing: 1200, .copying: 12], at: morning)
            let grown = app.mine.village.save
            XCTAssertEqual(AppModel(support: support).mine.village.save, grown, "moved over once")
        }
        XCTAssertNil(OldTown(at: fixture.deletingLastPathComponent().appendingPathComponent("none.json")))
    }

    func testACaptureGivesAHouseItsLooksUntilThatIsFinished() throws {
        let town = Village(key: Village.exampleKey), browser = shot([.other: 1])
        let first = try XCTUnwrap(town.capture(CaptureFeatures.blend(browser)))
        XCTAssertTrue(first.now)
        XCTAssertEqual(town.building(first.id)?.name, "굴뚝집")
        // Its text turns out to be code.
        XCTAssertTrue(town.settle(shot: first.shot, as: CaptureFeatures.blend(browser.reading(.code))))
        XCTAssertEqual(town.building(first.id)?.name, "공방")
        // That house is taken, so the next capture waits for another, also after a relaunch.
        let second = try XCTUnwrap(town.capture(CaptureFeatures.blend(shot([.table: 1]))))
        XCTAssertFalse(second.now)
        XCTAssertEqual([second.id, second.shot], [first.id, first.shot + 1])
        XCTAssertEqual(second.name, "창고")
        let again = try XCTUnwrap(Village(save: town.save))
        while again.status(at: morning).sites.contains(where: { $0.id == first.id }) { _ = again.record([.copying: 1], at: morning) }
        XCTAssertFalse(again.settle(shot: first.shot, as: CaptureFeatures.blend(shot([.design: 1]))), "it is finished")
        XCTAssertEqual(again.building(first.id)?.name, "공방")
        for _ in 0..<2 { again.example() }
        XCTAssertTrue((1...60).contains { again.building($0)?.name == "창고" })
    }

    // MARK: the picture

    func testThePictureCoversTheDisplayAtAWholeScale() {
        let small = example(days: 1), grown = example(days: 40)
        for (width, height) in [(3024, 1964), (1920, 1080), (640, 400)] {
            var scales = [Int]()
            for (town, near) in [(small, 0), (grown, 0), (grown, 3)] {
                let fit = town.fit(Camera(near: near), width: width, height: height)
                XCTAssertTrue((width..<width + fit.scale * 2).contains(fit.width * fit.scale) && (height..<height + fit.scale * 2).contains(fit.height * fit.scale))
                scales.append(fit.scale)
            }
            XCTAssertGreaterThanOrEqual(scales[0], scales[1])
            XCTAssertGreaterThanOrEqual(scales[2], scales[1])
        }
        XCTAssertLessThan(grown.fit(Camera(near: 99), width: 3024, height: 1964).near, 99)
    }

    /// A picture that fills in over many frames ends as the one drawn at once.
    func testAPictureWithoutHurryIsTheSamePicture() {
        let town = example(days: 2), view = town.picture()
        func frame(_ view: TownPicture, budget: TimeInterval?) -> [UInt32] {
            view.frame(Camera(turn: 2, x: 10, y: -6), width: 320, height: 240, at: morning, dusk: false, reduceMotion: true, budget: budget).pixels
        }
        var last = frame(view, budget: 0.001), frames = 1
        XCTAssertTrue(view.baking)
        while view.baking, frames < 2000 { last = frame(view, budget: 0.001); frames += 1 }
        XCTAssertGreaterThan(frames, 2)
        XCTAssertEqual(last, frame(town.picture(), budget: nil))
    }

    /// Only what changed is written over an older frame, and what is there then is the new one.
    func testAFrameWrittenOverAnOlderOneIsTheWholeFrame() {
        let town = example(days: 2), view = town.picture(), width = 333, height = 200, stride = 340
        var memory = [[UInt32]](repeating: [UInt32](repeating: 7, count: stride * height), count: 2), shown: [[UInt8]] = [[], []]
        var last: [UInt32] = [], changes = 0
        for i in 0..<12 {
            let camera = i == 9 ? Camera(turn: 1) : Camera()
            let frame = view.frame(camera, width: width, height: height, at: morning.addingTimeInterval(Double(i)), dusk: false), whole = frame.pixels
            memory[i % 2].withUnsafeMutableBufferPointer { frame.write(into: $0.baseAddress!, stride: stride, over: &shown[i % 2]) }
            for y in 0..<height {
                let row = memory[i % 2][y * stride..<(y + 1) * stride]
                XCTAssertTrue(row.prefix(width).elementsEqual(whole[y * width..<(y + 1) * width]), "frame \(i), row \(y)")
                XCTAssertTrue(row.dropFirst(width).allSatisfy { $0 == 7 }, "past the edge in row \(y)")
            }
            if whole != last { changes += 1 }
            last = whole
        }
        XCTAssertGreaterThan(changes, 6)
    }

    /// Swift turns the hand's way over the screen into ground; the picture must agree from every corner.
    func testTheGroundUnderTheHandIsTheGroundInThePicture() throws {
        let town = example(days: 2), view = town.picture()
        for turn in 0..<4 {
            let from = Camera(turn: turn), step = from.ground(right: 48, down: -30)
            _ = view.frame(from, width: 360, height: 260, at: morning, dusk: false, reduceMotion: true)
            let ahead = stride(from: 60, to: 300, by: 12).flatMap { x in stride(from: 60, to: 200, by: 10).map { view.building(x: x + 48, y: $0 - 30) } }
            _ = view.frame(Camera(turn: turn, x: step.x, y: step.y), width: 360, height: 260, at: morning, dusk: false, reduceMotion: true)
            let here = stride(from: 60, to: 300, by: 12).flatMap { x in stride(from: 60, to: 200, by: 10).map { view.building(x: x, y: $0) } }
            XCTAssertEqual(here, ahead, "corner \(turn)")
            XCTAssertGreaterThan(Set(here).count, 5)
        }
    }

    func testWhatIsStillToBeDoneIsWrittenOverEveryBuildingGoingUp() throws {
        let town = Village(key: Village.exampleKey), view = town.picture()
        town.gift()
        for _ in 0..<200 { _ = town.record([.working: 60, .typing: 20, .switching: 1], at: morning) }
        _ = view.frame(Camera(), width: 900, height: 700, at: morning, dusk: false, reduceMotion: true)
        XCTAssertEqual(view.signs, [])
        _ = view.frame(Camera(), width: 900, height: 700, at: morning, dusk: false, reduceMotion: true, signs: 1)
        let sites = town.status(at: morning).sites
        XCTAssertEqual(sites.count, 3)
        XCTAssertEqual(view.signs.map(\.text).sorted(), sites.map(\.left).sorted())
        XCTAssertTrue(sites.allSatisfy { $0.left.hasSuffix(" 더") })
    }

    @MainActor
    func testTheStillPictureFillsItsDisplay() throws {
        let url = try folder(self).appendingPathComponent("still.png")
        try WallpaperController.writePNG(example(days: 1), width: 641, height: 403, to: url)
        let image = try XCTUnwrap(CGImage.load(url)), rgba = try XCTUnwrap(NSBitmapImageRep(cgImage: image))
        XCTAssertEqual([image.width, image.height], [641, 403])
        for (x, y) in [(0, 0), (640, 0), (0, 402), (640, 402)] {
            XCTAssertGreaterThan(try XCTUnwrap(rgba.colorAt(x: x, y: y)).brightnessComponent, 0.05, "no black edge")
        }
    }
}

/// What the mouse does to a town, in a window nobody sees.
@MainActor
final class EditingTests: XCTestCase {
    private var model: TownModel!
    private var view: TownView!
    private var window: NSWindow!
    private var saved: URL?

    private func open() throws {
        let url = try folder(self).appendingPathComponent("village.json")
        saved = url
        model = TownModel(url: url) { example(days: 3) }
        view = TownView(model, recordingClock: { morning })
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 800, height: 560), styleMask: [.borderless], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.contentView = view
        window.layoutIfNeeded()
        view.renderFrame()
    }

    /// Points where one of the houses can be clicked.
    private func houses() -> [(at: CGPoint, id: Int)] {
        var seen = Set<Int>()
        return stride(from: 200.0, to: 520, by: 8).flatMap { y in stride(from: 100.0, to: 700, by: 8).map { CGPoint(x: $0, y: y) } }.compactMap { point in
            guard let hit = view.building(at: point), !hit.fixed, !hit.building, hit.sort.isEmpty, seen.insert(hit.id).inserted else { return nil }
            return (point, hit.id)
        }
    }

    func testDraggingTheGroundLooksAroundAndAClickOutsideEditingDoesNothing() throws {
        try open()
        let house = try XCTUnwrap(houses().first)
        view.press(at: house.at)
        view.release()
        XCTAssertNil(view.screen.selected)
        view.press(at: house.at)
        view.pull(to: CGPoint(x: house.at.x + 40, y: house.at.y - 24))
        view.release()
        view.renderFrame()
        XCTAssertNotEqual(view.screen.camera, Camera())
        XCTAssertEqual(view.building(at: CGPoint(x: house.at.x + 40, y: house.at.y - 24))?.id, house.id, "the ground stays under the hand")
        for steps in [2, -1] {
            view.zoom(by: steps, around: CGPoint(x: house.at.x + 40, y: house.at.y - 24))
            view.renderFrame()
        }
        XCTAssertGreaterThan(view.screen.camera.near, 0)
        view.screen.wholeTown()
        XCTAssertEqual(view.screen.camera, Camera())
    }

    func testCoinsArePickedUpWhileEditingAndWhatTheyBuyGoesUpWhereTheHandIs() throws {
        try open()
        let lying = model.status.coins, marked = try XCTUnwrap(stride(from: 60.0, to: 540, by: 4).lazy.flatMap { y in stride(from: 40.0, to: 760, by: 4).map { CGPoint(x: $0, y: y) } }.first { (self.view.building(at: $0)?.coins ?? 0) > 0 })
        XCTAssertGreaterThan(lying, 0)
        view.press(at: marked)
        view.release()
        XCTAssertEqual(model.status.purse, 0, "only while editing")
        view.setEditing {}
        let own = try XCTUnwrap(view.building(at: marked)?.coins)
        view.press(at: marked)
        view.release()
        XCTAssertNil(view.screen.selected)
        XCTAssertEqual([model.status.purse, model.status.coins], [own, lying - own])
        view.screen.collect()
        XCTAssertEqual([model.status.purse, model.status.coins], [lying, 0])

        view.screen.shop(true)
        let wares = model.village.shop(), first = wares[0]
        XCTAssertEqual([wares.count, view.screen.pictures.count], [59, 9])
        view.screen.shop(true, shelf: wares[58].shelf)
        XCTAssertNotNil(view.screen.pictures[wares[58].form])
        XCTAssertEqual(first.short, 0)
        view.screen.buy(first)
        XCTAssertTrue(view.screen.shopping, "there may be more to buy")
        XCTAssertTrue(model.village.shop()[0].stored)
        XCTAssertEqual(model.status.purse, lying - first.price)
        XCTAssertEqual(Village.load(from: try XCTUnwrap(saved))?.status(at: morning).purse, lying - first.price, "it is on disk")
        view.screen.buy(first)
        XCTAssertEqual(model.status.purse, lying - first.price, "one is enough")

        view.screen.shop(true, shelf: TownScreen.store)
        XCTAssertEqual(view.screen.wares().map(\.form), [first.form])
        view.screen.place(first)
        XCTAssertFalse(view.screen.shopping)
        let there = model.status.homes + model.status.big, before = try XCTUnwrap(view.screen.plan)
        view.screen.turnBuilding()
        XCTAssertEqual(view.screen.plan?.k, (before.k + 1) & 3)
        // Dragging looks around and builds nothing.
        view.press(at: marked)
        view.pull(to: CGPoint(x: marked.x + 40, y: marked.y))
        view.pull(to: marked)
        view.release()
        XCTAssertNotNil(view.screen.placing)
        view.aim(at: marked)
        let falls = try XCTUnwrap(view.screen.plan?.falls)
        XCTAssertFalse(falls.isEmpty)
        view.press(at: marked)
        view.release()
        XCTAssertEqual(view.screen.selected?.name, first.name)
        XCTAssertNil(view.screen.placing)
        XCTAssertTrue(view.screen.offers.isEmpty)
        XCTAssertEqual(model.status.homes + model.status.big, there - falls.count + 1)
        view.screen.remove()
        XCTAssertTrue(model.village.shop()[0].stored)
        view.screen.undo()
        view.screen.undo()
        XCTAssertEqual(model.status.homes + model.status.big, there)
        XCTAssertTrue(model.village.shop()[0].stored)
    }

    func testAHouseIsMovedChangedTurnedAndTornDownAndAllOfItTakenBack() throws {
        try open()
        view.setEditing {}
        func drawn(_ town: Village) -> [UInt32] { town.picture().frame(Camera(), width: 400, height: 280, at: morning, dusk: false, reduceMotion: true).pixels }
        let before = drawn(model.village)
        var moved = false
        for house in houses() where !moved {
            view.press(at: house.at)
            view.release()
            let chosen = try XCTUnwrap(view.screen.selected)
            XCTAssertEqual(chosen.id, house.id)
            XCTAssertEqual(view.screen.offers.count, 4)
            for way in [CGPoint(x: 90, y: 40), CGPoint(x: -90, y: -50), CGPoint(x: 140, y: -60), CGPoint(x: -150, y: 60)] {
                view.press(at: house.at)
                view.pull(to: CGPoint(x: house.at.x + way.x, y: house.at.y + way.y))
                let plan = try XCTUnwrap(view.screen.plan)
                view.release()
                XCTAssertNil(view.screen.plan)
                let now = try XCTUnwrap(model.village.building(house.id))
                XCTAssertEqual([now.x, now.y] != [chosen.x, chosen.y], plan.free)
                XCTAssertEqual(view.screen.message == nil, plan.free)
                if plan.free { moved = true; break }
            }
        }
        XCTAssertTrue(moved, "nowhere to put any house")
        let id = try XCTUnwrap(view.screen.selected?.id)
        XCTAssertEqual(model.status.undo, 1)
        let picture = try XCTUnwrap(model.village.sample(id)).pixels
        view.screen.reshape(view.screen.offers[0])
        XCTAssertNil(view.screen.message)
        XCTAssertNotEqual(try XCTUnwrap(model.village.sample(id)).pixels, picture)
        view.screen.turnBuilding()
        view.screen.remove()
        XCTAssertNil(model.village.building(id))
        XCTAssertNil(view.screen.selected)
        for _ in 0..<4 where model.status.undo > 0 { view.screen.undo() }
        XCTAssertEqual(model.status.undo, 0)
        view.setEditing(nil)
        XCTAssertEqual(drawn(model.village), before, "as it was")
        view.screen.undo()
        XCTAssertNotNil(view.screen.message)
    }

    func testTheSquareAndTheBuildingSiteStay() throws {
        try open()
        view.setEditing {}
        view.screen.select(1)
        XCTAssertEqual(view.screen.selected?.fixed, true)
        XCTAssertTrue(view.screen.offers.isEmpty)
        view.screen.remove()
        XCTAssertNotNil(model.village.building(1))
        let site = try XCTUnwrap(model.status.sites.first?.id)
        view.screen.select(site)
        view.screen.remove()
        XCTAssertNotNil(view.screen.message)
        XCTAssertNotNil(model.village.building(site))
    }

    func testAPlaceIsRememberedUnderItsOwnName() throws {
        try open()
        let name = "test-\(UUID())"
        defer { UserDefaults.standard.removeObject(forKey: "camera." + name) }
        let screen = TownScreen(town: model, memory: name)
        screen.turn(by: -1)
        screen.pan(right: 10, down: 4)
        XCTAssertEqual(screen.camera.turn, 3)
        XCTAssertEqual(TownScreen(town: model, memory: name).camera, screen.camera)
        XCTAssertEqual(TownScreen(town: model).camera, Camera())
    }

    func testStartingTheExampleOverShowsTheNewTown() throws {
        try open()
        let old = view.building(at: try XCTUnwrap(houses().last).at)
        for _ in 0..<3 { model.example() }
        XCTAssertNotNil(model.latestNews)
        model.reset()
        view.renderFrame()
        XCTAssertNil(model.latestNews)
        XCTAssertNotNil(old)
        XCTAssertEqual(model.status, model.village.status(at: Date()))
        XCTAssertFalse(houses().isEmpty)
    }
}

final class WallpaperExportTests: XCTestCase {
    @MainActor
    func testPruneKeepsTheFiveNewestPerDisplay() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("wallpapers-\(UUID())")
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: dir) }
        for stamp in 1...7 { try Data().write(to: dir.appendingPathComponent("town-0-\(1_797_300_000 + stamp).png")) }
        try Data().write(to: dir.appendingPathComponent("town-1-1797300001.png"))

        try WallpaperController.prune(dir)

        XCTAssertEqual(try fm.contentsOfDirectory(atPath: dir.path).sorted(),
                       (3...7).map { "town-0-\(1_797_300_000 + $0).png" } + ["town-1-1797300001.png"])
    }
}
