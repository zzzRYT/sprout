import AppKit
import XCTest
@testable import SproutMac
@testable import SproutTown

private let epoch = Date(timeIntervalSince1970: 1_800_000_000)
private let utc: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }()

final class HelperTests: XCTestCase {
    private func town(materials: Int = 0) -> TownState {
        var town = TownState(key: TownState.demoKey, now: epoch)
        town.order(.cottage, .s, starter: true)
        town.advance(to: epoch + 60)
        town.stock = materials
        return town
    }

    /// The whole round without any screen or a single click: work brings materials, and once there are enough the
    /// residents see to the first wish by themselves.
    func testWorkingAwayBuildsWhatSomeoneWishedFor() throws {
        var town = town()
        XCTAssertEqual(town.board.wishes.count, 3)
        let wish = town.helper!.wishes[0]
        XCTAssertEqual(town.board.current, wish.id)
        var at = epoch
        while town.materials < wish.cost {
            XCTAssertNil(town.grow(), "not before there is enough")
            at += 60
            town.record(.work(60), at: at, calendar: utc)
            town.record(.hands(.typing, 60), at: at, calendar: utc)
        }
        let before = town.materials, thanks = town.board.thanks, reply = try XCTUnwrap(town.grow())
        XCTAssertEqual(town.materials, before - wish.cost)
        XCTAssertEqual(town.board.thanks, thanks + Rules.wishThanks)
        let building = town.buildings[reply.building!]
        XCTAssertEqual(building.design.kind, wish.kind)
        XCTAssertEqual(building.patron, wish.resident)
        XCTAssertEqual(town.board.wishes.count, 3)
        XCTAssertFalse(town.helper!.wishes.contains(wish), "a wish comes true once")
        XCTAssertNil(town.grow())
        town.advance(to: town.clock + 600)
        XCTAssertTrue(town.buildings[reply.building!].done)
    }

    /// Fifteen minutes at the computer or five at the keys make a material, a copy makes one at once, and parts add up.
    func testWhatEachHabitIsWorth() {
        func earned(_ events: [TownState.Activity]) -> Int {
            var town = town()
            for event in events { town.record(event, at: epoch, calendar: utc) }
            XCTAssertEqual(town.journal?.gathered, town.materials)
            return town.materials
        }
        XCTAssertEqual(earned([.work(899)]), 0)
        XCTAssertEqual(earned([.work(450), .work(450)]), 1)
        XCTAssertEqual(earned([.work(900, alone: true)]), 3)
        for habit in [Habit.typing, .pressing, .reading] { XCTAssertEqual(earned([.hands(habit, 300)]), 1) }
        XCTAssertEqual(earned([.hands(.typing, 150), .hands(.reading, 150)]), 1)
        XCTAssertEqual(earned([.hands(.watching, 9000)]), 0, "only the time at the computer counts")
        XCTAssertEqual(earned([.material, .material]), 2)
        XCTAssertEqual(earned(.init(repeating: .switched, count: 40)), 2)
        XCTAssertEqual(earned([.rest(9000), .capture, .work(.infinity), .hands(.typing, .nan)]), 0)
    }

    /// Residents are glad to see the user back from a break, once per stretch of work, however long it was.
    func testABreakAfterAStretchOfWorkIsWelcomed() {
        var town = town(), at = epoch
        func work(_ minutes: Double, after pause: Double) -> Int {
            let before = town.journal?.breaks ?? 0
            at += (pause + minutes) * 60
            town.record(.work(minutes * 60), at: at, calendar: utc)
            return (town.journal?.breaks ?? 0) - before
        }
        XCTAssertEqual(work(20, after: 0), 0)
        XCTAssertEqual(work(1, after: 6), 0, "hardly at work yet")
        XCTAssertEqual(work(10, after: 4), 0, "hardly away")
        XCTAssertEqual(work(1, after: 5), 1)
        XCTAssertEqual(work(1, after: 60), 0, "no reward for staying away")
        XCTAssertEqual(town.materials, 2 + Rules.breakReward)
    }

    /// The trades share the town the way the user's day is shared.
    func testTheTownTakesAfterWhatTheUserDoesMost() {
        func shops(_ habits: [Habit: Double]) -> [BuildingKind: Int] {
            var town = town(), at = epoch
            for _ in 0..<40 {
                at += 86400
                for (habit, days) in habits { town.record(.hands(habit, habit.ordinary * days), at: at, calendar: utc) }
                town.stock = 40
                while town.vacancies > 0, town.grow() != nil {}
                town.advance(to: town.clock + 86400)
            }
            XCTAssertEqual(town.board.habit, habits.max { $0.value < $1.value }?.key)
            return town.perKind
        }
        let writer = shops([.typing: 0.3, .reading: 0.1, .watching: 0.1]), designer = shops([.pressing: 0.3, .carrying: 0.1])
        XCTAssertEqual(writer.max { $0.value < $1.value }?.key, .workshop)
        XCTAssertEqual(designer.max { $0.value < $1.value }?.key, .designOffice)
        XCTAssertEqual(Set(writer.keys).union(designer.keys).count, 6, "and still something of everything")
    }

    /// The user may say whose turn it is, and no more than that.
    func testTheUserMayChooseWhoIsNext() throws {
        var town = town()
        let last = town.helper!.wishes[2]
        XCTAssertNotNil(town.help(.prefer(last.id), at: epoch, calendar: utc))
        XCTAssertEqual([town.board.current, town.board.wishes[0].id], [last.id, last.id])
        XCTAssertNotNil(town.help(.pass(last.id), at: epoch, calendar: utc))
        XCTAssertFalse(town.helper!.wishes.contains(last))
        XCTAssertNil(town.help(.prefer(last.id), at: epoch, calendar: utc))
        XCTAssertNil(town.help(.pass(last.id), at: epoch, calendar: utc))
        XCTAssertEqual([town.board.wishes.count, town.materials, town.board.thanks], [3, 0, 0])
    }

    /// Without the Trash to count, this is how a town finds the residents its landmarks wait for.
    func testEnoughThanksBringANewNeighbour() {
        var town = town()
        for n in 1...2 * Rules.newcomerThanks {
            town.advance(to: town.clock + 86400)
            let text = town.help(.tend(town.board.favors[0].id), at: epoch, calendar: utc)!.text
            XCTAssertEqual(text.contains("이사"), n % Rules.newcomerThanks == 0)
            XCTAssertEqual(town.population, 1 + n / Rules.newcomerThanks)
        }
    }

    /// Nothing the user leaves undone costs anything.
    func testNothingIsEverTakenForStayingAway() {
        var town = town()
        town.record(.work(3600), at: epoch, calendar: utc)
        let wishes = town.board.wishes
        town.advance(to: epoch + 40 * 86400)
        town.record(nil, at: town.clock, calendar: utc)
        XCTAssertEqual([town.materials, town.board.thanks, town.board.favors.count], [4, 0, 2])
        XCTAssertEqual(town.board.wishes, wishes)
    }

    func testFavorsWaitTwoAtATimeAndTakeTheirTimeToReturn() throws {
        var town = town()
        town.advance(to: epoch + 86400)
        XCTAssertEqual(town.board.favors.count, 2)
        XCTAssertNotEqual(town.helper!.favors[0].kind, town.helper!.favors[1].kind)
        for favor in town.board.favors { XCTAssertEqual(town.help(.tend(favor.id), at: epoch, calendar: utc)?.materials, Rules.favorReward) }
        XCTAssertEqual(town.materials, 2 * Rules.favorReward)
        XCTAssertNil(town.help(.tend(town.helper!.favors[0].id), at: epoch, calendar: utc))
        town.advance(to: town.clock + 500)
        XCTAssertTrue(town.helper!.favors.isEmpty)
        town.advance(to: town.clock + 101)
        XCTAssertFalse(town.board.favors.isEmpty)
    }

    /// A full town has no lot to give, but it can still celebrate.
    func testAFullTownFeasts() throws {
        var town = town(materials: 100)
        // Grown houses merge and leave lots, so it takes a few rounds to fill up for good.
        for _ in 0..<40 where town.vacancies > 0 {
            while town.vacancies > 0 { town.order(.cottage, .s) }
            town.advance(to: town.clock + 86400)
        }
        XCTAssertEqual(town.vacancies, 0)
        for wish in town.helper!.wishes where wish.kind != nil { XCTAssertNil(town.help(.prefer(wish.id), at: epoch, calendar: utc)) }
        XCTAssertNil(try XCTUnwrap(town.grow()).building)
        XCTAssertEqual(town.materials, 100 - Rules.feastCost)
        XCTAssertTrue(town.feasting)
        town.advance(to: town.clock + Rules.feastDuration)
        XCTAssertFalse(town.feasting)
    }

    /// Saves from before the game open as they were, and a game survives a save.
    func testOldSavesGainTheGameAndNewOnesKeepIt() throws {
        var town = town(materials: 3)
        town.record(.hands(.typing, 100), at: epoch, calendar: utc)
        let data = try JSONEncoder().encode(town)
        let again = try JSONDecoder().decode(TownState.self, from: data)
        XCTAssertEqual([again.helper], [town.helper])
        XCTAssertEqual(again.journal, town.journal)
        var old = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        old["helper"] = nil
        var opened = try JSONDecoder().decode(TownState.self, from: JSONSerialization.data(withJSONObject: old))
        XCTAssertNil(opened.helper)
        opened.advance(to: opened.clock + 1)
        XCTAssertEqual(opened.board.wishes.count, 3)
        XCTAssertEqual(opened.materials, 3)
    }

    /// Whole days as the monitor would report them, nobody touching the town. Something new every day for everyone, and
    /// weeks before even a busy town is full. The numbers printed are the ones in docs/game.md.
    func testOrdinaryDaysGrowATownByThemselves() {
        typealias Day = (hours: Double, typing: Double, pressing: Double, reading: Double, copies: Int, switches: Int, breaks: Int, alone: Bool)
        func pace(_ day: Day) -> [Int] {
            var town = town(), built: [Int] = []
            for n in 1...30 {
                let morning = epoch + Double(n) * 86400, half = Int(day.hours * 12)
                for i in 1...half {
                    // Told every five minutes, with a break of ten now and then.
                    let now = morning + Double(i) * 300 + Double(i * (day.breaks + 1) / half) * 600
                    town.advance(to: now)
                    town.record(.work(300, alone: day.alone), at: now, calendar: utc)
                    let share = 60 / Double(half)
                    for (habit, minutes) in [(Habit.typing, day.typing), (.pressing, day.pressing), (.reading, day.reading)] where minutes > 0 {
                        town.record(.hands(habit, minutes * share), at: now, calendar: utc)
                    }
                    for _ in 0..<(i * day.copies / half - (i - 1) * day.copies / half) { town.record(.material, at: now, calendar: utc) }
                    for _ in 0..<(i * day.switches / half - (i - 1) * day.switches / half) { town.record(.switched, at: now, calendar: utc) }
                    while town.grow() != nil {}
                }
                built.append(town.buildings.count)
            }
            return built
        }
        let days: [(String, Day)] = [
            ("office", (6, 40, 40, 30, 30, 200, 4, false)), ("developer", (7, 90, 30, 30, 40, 400, 3, false)),
            ("designer", (7, 15, 110, 20, 25, 150, 3, false)), ("short day", (2, 12, 12, 12, 10, 60, 1, false)), ("browser only", (4, 0, 0, 0, 0, 0, 2, true)),
        ]
        for (name, day) in days {
            let built = pace(day)
            print("pace \(name): day 1 \(built[0]), week \(built[6]), two weeks \(built[13]), month \(built[29])")
            XCTAssertGreaterThan(built[0], 2, name)
            XCTAssertGreaterThan(built[6], 14, name)
            XCTAssertLessThan(built[6], 90, name)
        }
    }

    /// Whatever the size of the town, the canvas and the art, every favor stands somewhere it can be clicked.
    func testEveryFavorCanBeReachedInThePicture() {
        let engine = PixelEngine()
        for (count, width, height) in [(1, 500, 385), (14, 605, 393), (40, 756, 491), (90, 1100, 484)] {
            var town = town()
            for _ in 1..<count { town.order(.cottage, .s) }
            town.advance(to: town.clock + 40 * 86400)
            town.helper!.wishes = []
            town.helper!.favors = Helper.Favor.Kind.allCases.enumerated().map { .init(id: 100 + $0, kind: $1) }
            for art in [Scenery.Art.village, .classic] {
                _ = engine.frame(town, at: town.clock, width: width, height: height, dusk: false, reduceMotion: true, art: art)
                var found = Set<Int>()
                for y in stride(from: 1, to: height, by: 11) {
                    for x in stride(from: 1, to: width, by: 9) {
                        if case .favor(let id)? = engine.call(x: x, y: y) { found.insert(id) }
                    }
                }
                XCTAssertEqual(found, [100, 101, 102, 103], "\(count) \(art)")
            }
            _ = engine.frame(town, at: town.clock, width: width, height: height, dusk: false, reduceMotion: true, game: .hidden)
            for y in stride(from: 1, to: height, by: 11) { XCTAssertNil(engine.call(x: width - 40, y: y)) }
        }
    }

    /// Hiding the game gives back the exact picture of a town that never had one, whatever it has put up since.
    func testHidingTheGameLeavesThePlainTown() {
        var town = town()
        for _ in 0..<7 { town.order(.cottage, .s) }
        town.advance(to: town.clock + 86400)
        town.helper!.thanks = 500
        var plain = town
        plain.helper = nil
        for art in [Scenery.Art.village, .classic] {
            func frame(_ town: TownState, _ game: PixelEngine.Game) -> [UInt32] {
                PixelEngine().frame(town, at: town.clock, width: 500, height: 385, dusk: true, reduceMotion: true, art: art, game: game).pixels
            }
            let before = frame(plain, .full)
            XCTAssertEqual(before, frame(town, .hidden))
            XCTAssertNotEqual(before, frame(town, .thanks))
        }
    }

    /// The same help from the picture, the board and the menu bar lands in the same saved town.
    @MainActor
    func testAClickInThePictureHelpsAndIsSaved() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())/town.json")
        defer { try? FileManager.default.removeItem(at: url.deletingLastPathComponent()) }
        let now = Date()
        var start = TownState(key: TownState.demoKey, now: now - 86400)
        start.order(.cottage, .s, starter: true)
        start.advance(to: now - 43200)
        start.advance(to: now)
        XCTAssertEqual(start.board.favors.count, 2)
        let model = TownModel(url: url) { start }
        let view = TownView(game: true, recordingClock: { now }, town: { model })
        let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1220, height: 800), styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = view
        window.layoutIfNeeded()
        model.boardOpen = false
        view.renderFrame()
        var spots: [Int: CGPoint] = [:]
        for y in stride(from: 100, to: 800, by: 16) {
            for x in stride(from: 0, to: 1220, by: 12) {
                if case .favor(let id)? = view.call(at: CGPoint(x: x, y: y)) { spots[id] = CGPoint(x: x, y: y) }
            }
        }
        let favor = try XCTUnwrap(model.state.board.favors.first { spots[$0.id] != nil })
        XCTAssertTrue(view.lend(at: spots[favor.id]!))
        XCTAssertEqual(model.state.materials, Rules.favorReward)
        XCTAssertEqual(model.latestReply?.materials, Rules.favorReward)
        XCTAssertEqual(TownState.load(from: url)?.board, model.state.board)
        XCTAssertFalse(view.lend(at: CGPoint(x: 610, y: 795)))

        let before = model.state.buildings.count
        model.record(.init(repeating: .material, count: 20), at: now)
        XCTAssertEqual(model.state.buildings.count, before, "the residents set off on the next look at the town")
        view.renderFrame()
        XCTAssertGreaterThan(model.state.buildings.count, before)
        XCTAssertEqual(model.deliveries.count, model.state.buildings.count - before, "the materials fly to the lots")
        XCTAssertEqual(TownState.load(from: url)?.buildings.count, model.state.buildings.count)
    }
}
