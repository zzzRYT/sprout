import Foundation
import XCTest
@testable import SproutTown

final class DemolitionTests: XCTestCase {
    let t0 = Date(timeIntervalSince1970: 1_797_300_000)

    func testOnlyCompletedBuildingsCanBeRetiredAndStartsAreStaggered() throws {
        var town = TownState(key: TownState.demoKey, now: t0)
        town.order(.cottage, .s)
        town.order(.photoStudio, .m)
        town.advance(to: t0 + 5)
        XCTAssertFalse(town.demolish(serial: 1, at: t0 + 5))
        XCTAssertFalse(town.demolish(serial: 2, at: t0 + 5))
        town.advance(to: t0 + 400)
        XCTAssertTrue(town.demolish(serial: 1, at: town.clock))
        XCTAssertFalse(town.demolish(serial: 1, at: town.clock))
        XCTAssertTrue(town.demolish(serial: 2, at: town.clock))
        let first = try XCTUnwrap(town.buildings[0].demolition)
        let second = try XCTUnwrap(town.buildings[1].demolition)
        XCTAssertEqual(second.timeIntervalSince(first), Rules.collapseSpacing, accuracy: 0.0001)
        XCTAssertEqual(town.built, 2)
        XCTAssertEqual(town.lots.filter(\.canDemolish).count, 0)
    }

    func testRubblePersistsAndNewOrdersReuseTheSameLotWithFreshSeeds() throws {
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: t0)
        town.order(.cottage, .s)
        town.order(.bookstore, .s)
        town.advance(to: t0 + 300)
        let neighbour = town.lots[1].design
        let placement = engine.lines(town).map { $0.line }
        var seeds = Set([town.lots[0].design.seed])
        for generation in 1...6 {
            let current = town.lots[0]
            let now = town.clock
            XCTAssertTrue(town.demolish(serial: current.serial, at: now))
            town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
            XCTAssertNotNil(town.lots[0].demolition)
            let input = Array(repeating: TownState.Item(nil, .s), count: 3)
            let run = town.accept(input, at: now + 3, flyingWith: engine)
            XCTAssertEqual(run.delivery?.target, town.buildings.count - 1)
            town.advance(to: now + 90)
            XCTAssertEqual(town.lots.count, 2)
            XCTAssertEqual(town.lots[0].generation, generation)
            XCTAssertTrue(seeds.insert(town.lots[0].design.seed).inserted)
            XCTAssertEqual(town.lots[1].design, neighbour)
            XCTAssertEqual(engine.lines(town).map { $0.line }, placement)
        }
        XCTAssertEqual(town.accepted, 18)
    }
}
