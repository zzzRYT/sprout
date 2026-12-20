import Foundation
import XCTest
@testable import SproutTown

final class TerritoryTests: XCTestCase {
    private let epoch = Date(timeIntervalSince1970: 1_800_000_000)

    /// `houses` cottages, then one building from a capture of `identity`: the only content the town is known for.
    private func town(_ houses: Int, identity: ContentCategory = .document) -> TownState {
        var town = TownState(key: TownState.demoKey, now: epoch)
        town.capture(shots(houses) + shots(1, identity), at: epoch)
        return town
    }

    func testOldTownJSONWithoutTerritoriesOrGameClock() throws {
        // Captures the pre-speed, pre-merge schema, including the two obsolete cap fields.
        let legacy = """
        {"key":"c3Byb3V0LWRlbW8ta2V5IQ==","accepted":3,"day":20500,"dayAccepted":3,
         "clock":800,"perKind":[],"tierBuckets":[],"population":1,"built":1,
         "buildings":[{"serial":1,"design":{"kind":"cottage","tier":0,"seed":123456},
                       "lot":0,"ordered":730,"start":730,"end":790,"worker":0,"done":true}]}
        """
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        try Data(legacy.utf8).write(to: url)
        var loaded = try XCTUnwrap(TownState.load(from: url))
        XCTAssertEqual(loaded.land, .valley)
        XCTAssertEqual(loaded.speed, .normal)
        XCTAssertNil(loaded.landmarks)
        XCTAssertNil(loaded.buildings[0].mergedInto)
        loaded.tick(at: Date(timeIntervalSinceReferenceDate: 820))
        XCTAssertEqual(loaded.clock.timeIntervalSinceReferenceDate, 820)
        XCTAssertEqual(loaded.buildings[0].design.seed, 123456)
        XCTAssertTrue(loaded.buildings[0].canDemolish)
        XCTAssertEqual(loaded.accepted, 3)
    }

    func testAutomaticMergeUsesAdjacentCottagesAndPreservesNeighbours() throws {
        let engine = PixelEngine()
        var t = town(12)
        t.advance(to: epoch + 719)
        XCTAssertTrue(t.monuments.isEmpty)
        let before = t
        t.advance(to: epoch + 720)
        let great = try XCTUnwrap(t.monuments.first)
        XCTAssertEqual(great.type, .great)
        XCTAssertEqual(great.identity, .bookstore)
        XCTAssertEqual(great.artVersion, "landmarks-1")
        XCTAssertEqual(great.consumed, Array(great.consumed.first!...great.consumed.last!))
        XCTAssertTrue(great.consumed.allSatisfy { t.buildings[$0-1].mergedInto == great.serial })
        XCTAssertFalse(t.demolish(serial: great.consumed[0], at: t.clock))
        XCTAssertFalse(t.demolish(serial: great.serial, at: t.clock))
        XCTAssertGreaterThan(great.start, great.ordered + Rules.collapseDuration)
        t = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(t))
        t.advance(to: great.end + 1)
        XCTAssertEqual(t.built, 12)
        XCTAssertEqual(t.population, 3)
        XCTAssertEqual(t.accepted, 13)
        XCTAssertEqual(t.monuments, [great])
        let neighbour = try XCTUnwrap(before.buildings.first { $0.done && !great.consumed.contains($0.serial) })
        func sprite(_ state: TownState) -> [UInt32] {
            _ = engine.frame(state, at: state.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return engine.isolatedSprite(serial: neighbour.serial).pixels
        }
        XCTAssertTrue(sprite(before) == sprite(t))
        XCTAssertGreaterThan(Set(engine.isolatedSprite(serial: great.serial).pixels).count, 10)
        let exposed = stride(from: 0, to: 512 * 320, by: 5).contains {
            engine.buildingSerial(x: $0 % 512, y: $0 / 512) == great.serial
        }
        XCTAssertTrue(exposed)
        XCTAssertTrue(t.demolish(serial: great.serial, at: t.clock))
        t.advance(to: t.clock + 2)
        let reused = t.lots.count
        t.capture(shots(great.consumed.count), at: t.clock)
        XCTAssertEqual(t.lots.count, reused)
        t.advance(to: t.clock + 400)
        XCTAssertEqual(t.monuments.last?.generation, 1)
        XCTAssertNotEqual(t.monuments.last?.seed, great.seed)
        XCTAssertTrue(great.consumed.allSatisfy { t.buildings[$0-1].mergedInto == great.serial })
    }

    func testClearingUnlocksDepthThenTravelAndPreservesAddresses() throws {
        var t = town(24)
        t.advance(to: epoch + 359)
        XCTAssertTrue(t.projects.isEmpty)
        t.advance(to: epoch + 360)
        XCTAssertEqual(t.projects.map(\.project), [.forest])
        XCTAssertFalse(t.select(.hill))
        t.advance(to: epoch + 720)
        XCTAssertEqual(t.projects.map(\.project), [.forest, .bridge])
        XCTAssertFalse(t.select(.river))
        t.advance(to: epoch + 1455)
        XCTAssertEqual(t.monuments.map(\.type), [.great, .manor])
        XCTAssertEqual(t.openLands, Land.allCases)
        let original = t.buildings
        XCTAssertTrue(t.select(.river))
        t.capture(shots(1), at: t.clock)
        XCTAssertEqual(t.buildings.last?.land, .river)
        XCTAssertTrue(t.select(.hill))
        t.advance(to: t.clock + 65)
        XCTAssertTrue(t.buildings.last!.done)
        t = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(t))
        XCTAssertEqual(t.land, .hill)
        XCTAssertEqual(Array(t.buildings.prefix(original.count)), original)
        let engine = PixelEngine()
        func render(_ land: Land) -> [UInt32] {
            XCTAssertTrue(t.select(land))
            return engine.frame(t, at: t.clock, width: 512, height: 320, dusk: true, reduceMotion: true).pixels
        }
        let valley = render(.valley)
        XCTAssertTrue(render(.river) != render(.hill))
        XCTAssertTrue(render(.valley) == valley)
    }

    func testTradeChoosesAmongUnlockedLandmarksAndLargeSitesUseWholeBlocks() throws {
        XCTAssertEqual(LandmarkKind.allCases.map(\.threshold), [3,5,7,10,14,19,25,32,44])
        var books = town(120)
        var tools = town(120, identity: .code)
        books.advance(to: epoch + 10000)
        tools.advance(to: epoch + 10000)
        XCTAssertTrue(books.monuments.contains { $0.type == .chapel })
        XCTAssertFalse(tools.monuments.contains { $0.type == .chapel })
        XCTAssertEqual(books.population, 7)
        var shops = TownState(key: TownState.demoKey, now: epoch)
        for _ in 0..<50 { shops.order(.workshop,.m) }
        shops.advance(to: epoch + 20000)
        // A town of captures has few cottages, so finished neighbours of any kind merge when no cottages stand together.
        let small = try XCTUnwrap(PixelEngine.mergeSite(in: shops, region: .valley, kinds: [.great,.manor,.keep]))
        XCTAssertEqual(small.type, .great)
        XCTAssertEqual(small.lines.count, 1)
        XCTAssertGreaterThanOrEqual(small.consumed.count, 2)
        let site = try XCTUnwrap(PixelEngine.mergeSite(in: shops, region: .valley, kinds: [.castle]))
        XCTAssertEqual(site.lines.count, 2)
        let lines = PixelEngine().lines(shops)
        XCTAssertEqual(Set(site.consumed.map { lines[$0-1].block }).count, 1)
        XCTAssertTrue(site.lines.allSatisfy { $0 < 14 })
        XCTAssertEqual(site.consumed.sorted(), shops.buildings.filter { site.lines.contains(lines[$0.lot].line) }.map(\.serial))
    }

    func testLateGameSpecialisationAndOfflineReplay() throws {
        let groups: [(ContentCategory, LandmarkKind)] = [(.document, .cathedral), (.code, .castle)]
        for (category, goal) in groups {
            var instant = town(744, identity: category)
            var interrupted = instant
            instant.advance(to: epoch + 86400)
            interrupted.advance(to: epoch + 1600)
            interrupted = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(interrupted))
            interrupted.advance(to: epoch + 86400)
            XCTAssertEqual(instant.built, 745)
            XCTAssertEqual(instant.population, 44)
            XCTAssertEqual(instant.monuments, interrupted.monuments)
            XCTAssertEqual(instant.buildings, interrupted.buildings)
            let landmark = try XCTUnwrap(instant.monuments.first { $0.type.size == .l })
            XCTAssertEqual(landmark.type, goal)
            XCTAssertEqual(landmark.identity, category.kind)
            XCTAssertEqual(landmark.lines.count, 2)
            let sources = instant.monuments.flatMap(\.consumed)
            XCTAssertEqual(Set(sources).count, sources.count)
            for lm in instant.monuments {
                let needed = lm.type.threshold
                let completed = instant.buildings.filter { $0.end! <= lm.ordered }.count
                let population = (1...completed).reduce(1) { $0 + Rules.arrivals(built: $1) }
                XCTAssertGreaterThanOrEqual(population, needed)
            }
        }
    }
}
