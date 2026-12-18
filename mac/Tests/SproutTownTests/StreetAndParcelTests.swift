import Foundation
import XCTest
@testable import SproutTown

final class StreetAndParcelTests: XCTestCase {
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    func testAllCompletedSpritesSurviveNewAndDemolishedNeighbours() throws {
        var town = TownState(key: TownState.demoKey, now: start)
        let engine = PixelEngine()
        func sprites(_ state: TownState, _ serials: [Int]) -> [[UInt32]] {
            _ = engine.frame(state, at: state.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return serials.map { engine.isolatedSprite(serial: $0).pixels }
        }
        for _ in 0..<5 { town.order(.cottage, .s) }
        town.advance(to: start + 400)
        let originals = town.lots.map(\.serial)
        let before = sprites(town, originals)
        XCTAssertTrue(before.allSatisfy { Set($0).count > 5 })
        town.order(.bookstore, .m)
        town.advance(to: start + 800)
        XCTAssertTrue(before == sprites(town, originals))
        XCTAssertTrue(town.demolish(serial: 6, at: start + 800))
        town.advance(to: start + 802)
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertTrue(before == sprites(town, originals))
        let rest = Array(originals.dropFirst())
        XCTAssertTrue(town.demolish(serial: 1, at: start + 803))
        town.advance(to: start + 805)
        XCTAssertTrue(Array(before.dropFirst()) == sprites(town, rest))
        town.order(.workshop, .l)
        town.advance(to: start + 1200)
        XCTAssertTrue(Array(before.dropFirst()) == sprites(town, rest))
    }

    func testHouseKeepsTheShapeItStartedWithWhenNeighboursArriveDuringConstruction() throws {
        let engine = PixelEngine()
        func sprite(_ state: TownState) -> [UInt32] {
            _ = engine.frame(state, at: state.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return engine.isolatedSprite(serial: 1).pixels
        }
        var alone = TownState(key: TownState.demoKey, now: start)
        alone.order(.cottage, .s)
        alone.advance(to: start + 30)
        var joined = alone
        alone.advance(to: start + 200)
        let expected = sprite(alone)
        XCTAssertGreaterThan(Set(expected).count, 5)

        joined.order(.cottage, .s)
        joined = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(joined))
        joined.advance(to: start + 200)
        XCTAssertTrue(joined.buildings[1].done)
        XCTAssertTrue(expected == sprite(joined))

        // A town saved mid-construction by a version without starting snapshots still completes and then stays put.
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(joined.self)) as? [String: Any])
        var saved = try XCTUnwrap(json["buildings"] as? [[String: Any]])
        saved[1]["street"] = nil
        saved[1]["done"] = false
        json["buildings"] = saved
        json["built"] = 1
        var old = try JSONDecoder().decode(TownState.self, from: JSONSerialization.data(withJSONObject: json))
        old.advance(to: start + 201)
        XCTAssertTrue(old.buildings[1].done)
        func second(_ state: TownState) -> [UInt32] {
            _ = engine.frame(state, at: state.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return engine.isolatedSprite(serial: 2).pixels
        }
        let finished = second(old)
        XCTAssertGreaterThan(Set(finished).count, 5)
        old.order(.bookstore, .m)
        old.advance(to: start + 800)
        XCTAssertTrue(finished == second(old))
    }

    func testSinglesStackAcrossLaunchesAndBulkOrdersWaitForTheirLastParcel() throws {
        var town = TownState(key: TownState.demoKey, now: start)
        let engine = PixelEngine()
        let item = TownState.Item(.bookstore, .s)
        for i in 1...3 {
            let time = start + Double(i) * 5
            XCTAssertEqual(town.accept([item], at: time, flyingWith: engine), 1)
            XCTAssertEqual(town.parcels?.count, 1)
            town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
            XCTAssertEqual(town.accepted, i)
            XCTAssertEqual(town.perKind[.bookstore], i)
            XCTAssertEqual(town.buildings.count, i / 3)
        }
        let arrival = try XCTUnwrap(town.parcels?.last?.arrival)
        XCTAssertGreaterThan(try XCTUnwrap(town.buildings[0].start), arrival)
        XCTAssertEqual(town.accept(Array(repeating: item, count: 7), at: start + 30, flyingWith: engine), 7)
        XCTAssertEqual(town.parcels?.map(\.number), Array(4...10))
        XCTAssertEqual(town.buildings.last?.design.kind, .bookstore)
        XCTAssertGreaterThan(try XCTUnwrap(town.buildings.last?.ordered), try XCTUnwrap(town.parcels?.last?.arrival))
        _ = engine.frame(town, at: start + 32, width: 512, height: 320, dusk: false, reduceMotion: false)
    }
}
