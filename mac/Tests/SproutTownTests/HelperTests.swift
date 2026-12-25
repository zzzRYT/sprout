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

    /// The whole round without any screen: a chore pays for a resident's wish, which stands as a building in the end.
    func testAChoreBecomesTheHouseSomeoneWishedFor() throws {
        var town = town()
        XCTAssertEqual(town.board.wishes.count, 3)
        XCTAssertNotNil(town.board.wishes[0].missing)
        XCTAssertNil(town.help(.grant(town.board.wishes[0].id), at: epoch, calendar: utc))

        XCTAssertNil(town.help(.add("  \n"), at: epoch, calendar: utc))
        while town.materials < town.board.wishes[0].cost {
            town.help(.add("보고서 쓰기"), at: epoch, calendar: utc)
            XCTAssertEqual(town.help(.finish(town.board.chores[0].id), at: epoch, calendar: utc)?.materials, Rules.choreReward)
        }
        let wish = town.helper!.wishes[0], before = town.materials, thanks = town.board.thanks
        let reply = try XCTUnwrap(town.help(.grant(wish.id), at: epoch, calendar: utc))
        XCTAssertEqual(town.materials, before - wish.cost)
        XCTAssertEqual(town.board.thanks, thanks + Rules.wishThanks)
        let building = town.buildings[reply.building!]
        XCTAssertEqual(building.design.kind, wish.kind)
        XCTAssertEqual(building.patron, wish.resident)
        XCTAssertEqual(town.board.wishes.count, 3)
        XCTAssertNil(town.help(.grant(wish.id), at: epoch, calendar: utc), "a wish comes true once")
        town.advance(to: town.clock + 600)
        XCTAssertTrue(town.buildings[reply.building!].done)
    }

    /// Without the Trash to count, this is how a town finds the residents its landmarks wait for.
    func testEnoughThanksBringANewNeighbourOnce() {
        var town = town()
        func finish() -> Reply? {
            town.help(.add("일"), at: epoch, calendar: utc)
            return town.help(.finish(town.board.chores[0].id), at: epoch, calendar: utc)
        }
        for _ in 1..<Rules.newcomerThanks { _ = finish() }
        XCTAssertEqual(town.population, 1)
        XCTAssertTrue(finish()!.text.contains("이사"))
        XCTAssertEqual(town.population, 2)
        let chore = town.board.chores.last!.id
        town.help(.reopen(chore), at: epoch, calendar: utc)
        XCTAssertFalse(town.help(.finish(chore), at: epoch, calendar: utc)!.text.contains("이사"))
        XCTAssertEqual(town.population, 2)
    }

    /// Nothing the user leaves undone costs anything, and a slip can be taken back unless its materials are gone.
    func testNothingIsEverTakenForNotHelping() {
        var town = town()
        town.help(.add("언젠가"), at: epoch, calendar: utc)
        let chore = town.board.chores[0].id
        town.advance(to: epoch + 40 * 86400)
        XCTAssertEqual([town.materials, town.board.thanks, town.board.chores.count, town.board.favors.count], [0, 0, 1, 2])
        town.help(.finish(chore), at: town.clock, calendar: utc)
        XCTAssertNil(town.help(.finish(chore), at: town.clock, calendar: utc))
        XCTAssertNotNil(town.help(.reopen(chore), at: town.clock, calendar: utc))
        XCTAssertEqual([town.materials, town.board.thanks, town.journal?.helped], [0, 0, 0])
        town.help(.finish(chore), at: town.clock, calendar: utc)
        town.stock = 0
        XCTAssertNil(town.help(.reopen(chore), at: town.clock, calendar: utc))
        // Finished chores stay for the day.
        town.record(nil, at: town.clock + 86400, calendar: utc)
        XCTAssertTrue(town.board.chores.isEmpty)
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
        let feast = try XCTUnwrap(town.helper!.wishes.first { $0.kind == nil })
        for wish in town.helper!.wishes where wish.kind != nil { XCTAssertNil(town.help(.grant(wish.id), at: epoch, calendar: utc)) }
        XCTAssertNil(town.help(.grant(feast.id), at: epoch, calendar: utc)?.building)
        XCTAssertEqual(town.materials, 100 - Rules.feastCost)
        XCTAssertTrue(town.feasting)
        town.advance(to: town.clock + Rules.feastDuration)
        XCTAssertFalse(town.feasting)
    }

    /// Saves from before the game open as they were, and a game survives a save.
    func testOldSavesGainTheGameAndNewOnesKeepIt() throws {
        var town = town(materials: 3)
        town.help(.add("장보기"), at: epoch, calendar: utc)
        let data = try JSONEncoder().encode(town)
        XCTAssertEqual(try JSONDecoder().decode(TownState.self, from: data).board, town.board)
        var old = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        old["helper"] = nil
        var opened = try JSONDecoder().decode(TownState.self, from: JSONSerialization.data(withJSONObject: old))
        XCTAssertNil(opened.helper)
        opened.advance(to: opened.clock + 1)
        XCTAssertEqual(opened.board.wishes.count, 3)
        XCTAssertEqual(opened.materials, 3)
    }

    /// Five chores and two favors a day, everything spent on wishes: something new every day, and weeks before the town is full.
    func testAFewChoresADayGrowATownForWeeks() {
        var town = town(), built: [Int] = [], stages: [Int] = []
        for day in 1...30 {
            let now = epoch + Double(day) * 86400
            town.advance(to: now)
            for _ in 0..<5 {
                town.help(.add("할 일"), at: now, calendar: utc)
                town.help(.finish(town.board.chores[0].id), at: now, calendar: utc)
            }
            for favor in town.board.favors { town.help(.tend(favor.id), at: now, calendar: utc) }
            while let wish = town.board.wishes.first(where: { $0.missing == nil }) { town.help(.grant(wish.id), at: now, calendar: utc) }
            built.append(town.buildings.count)
            stages.append(town.helper!.stage)
        }
        print("helper pace: buildings", built, "stages", stages)
        XCTAssertGreaterThan(built[0], 1)
        XCTAssertGreaterThan(built[6], 10)
        XCTAssertLessThan(built[13], 60)
        XCTAssertGreaterThanOrEqual(stages[2], 1)
        XCTAssertEqual(stages[13], 4)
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

        for chore in ["산책", "설거지", "독서"] {
            model.help(.add(chore), at: now)
            model.help(.finish(model.state.board.chores[0].id), at: now)
        }
        let wish = try XCTUnwrap(model.state.board.wishes.first { $0.missing == nil })
        XCTAssertNotNil(model.help(.grant(wish.id), at: now)?.building)
        XCTAssertEqual(model.deliveries.count, 1, "the materials fly to the lot")
        view.renderFrame()
        XCTAssertNil(model.help(.grant(wish.id), at: now))
    }
}
