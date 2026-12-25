import XCTest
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
}
