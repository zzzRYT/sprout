import Foundation
import XCTest
@testable import SproutMac
@testable import SproutTown

final class TownSpeedTests: XCTestCase {
    let start = Date(timeIntervalSince1970: 1_800_000_000)

    func testLargeBackToBackCleanupsQueueEveryParcelOnceAcrossRelaunch() throws {
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: start)
        let batch = Array(repeating: TownState.Item(.bookstore, .s), count: 500)
        for _ in 0..<2 {
            let receipt = town.accept(batch, at: start, flyingWith: engine)
            XCTAssertEqual(receipt.credited, 500)
            XCTAssertEqual(receipt.delivery?.count, 500)
        }
        XCTAssertEqual(town.accepted, 1000)
        XCTAssertEqual(town.perKind[.bookstore], 1000)
        XCTAssertEqual(town.buildings.count, 333 + 100)
        XCTAssertEqual(town.scheduled.count, 1)
        let parcels = try XCTUnwrap(town.parcels)
        XCTAssertEqual(parcels.map(\.number), Array(1...1000))
        for (a, b) in zip(parcels, parcels.dropFirst(Rules.simultaneousFlights)) {
            XCTAssertGreaterThanOrEqual(b.arrival.timeIntervalSince(a.arrival), engine.arrival - 0.00001)
        }
        let first = try XCTUnwrap(town.materialWindow(at: start + 1, flight: engine.arrival))
        XCTAssertEqual(first.queued, 996)
        XCTAssertEqual(first.items.count, 4)
        XCTAssertEqual(first.byKind[.bookstore], 4)
        town.setSpeed(.quadruple, at: start)
        town.tick(at: start + 10)
        let partial = try XCTUnwrap(town.materialWindow(at: town.clock, flight: engine.arrival))
        XCTAssertLessThan(partial.queued, first.queued)
        XCTAssertLessThan(partial.items.count, 10)
        XCTAssertEqual(partial.byKind[.bookstore], 1000 - partial.queued)
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.speed, .quadruple)
        XCTAssertEqual(town.materialWindow(at: town.clock, flight: engine.arrival)?.queued, partial.queued)
        town.tick(at: start + 180)
        XCTAssertTrue(town.parcels?.isEmpty == true)
        XCTAssertEqual(town.materialWindow(at: town.clock, flight: engine.arrival)?.byKind, town.perKind)
        XCTAssertFalse(town.isDelivering(at: town.clock))
        XCTAssertEqual(town.buildings.last?.ordered, try XCTUnwrap(parcels.last).arrival + (TownState.hold + TownState.transfer))
    }

    func testFastForwardProgressMigrationSlotsAndClockRollback() throws {
        var town = TownState(key: TownState.demoKey, now: start)
        town.accept(Array(repeating: .init(nil, .s), count: 90), at: start)
        town.setSpeed(.quadruple, at: start)
        town.tick(at: start + 15)
        XCTAssertEqual(town.built, 1)
        town.tick(at: start + 360)
        XCTAssertEqual(town.built, 24)
        XCTAssertEqual(town.population, 5)
        XCTAssertEqual(town.scheduled.count, 26)
        town.tick(at: start + 359)
        town.setSpeed(.normal, at: start + 360)
        XCTAssertEqual(town.clock, start + 1440)
        town.tick(at: start + 420)
        XCTAssertEqual(town.built, 26)
    }

    @MainActor
    func testHoldReturnsToSelectedRateWithoutJumpsOrDuplicateDisplayTicks() async throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let town = TownModel(url: url) { TownState(key: TownState.demoKey, now: self.start) }
        XCTAssertEqual(town.effectiveSpeed, .normal)
        town.setSpeed(.double, at: start + 10)
        town.hold(true, at: start + 15)
        XCTAssertEqual(town.state.clock, start + 20)
        XCTAssertEqual(town.effectiveSpeed, .quadruple)
        town.tick(start + 17)
        town.tick(start + 17)
        XCTAssertEqual(town.state.clock, start + 28)
        town.hold(false, at: start + 18)
        XCTAssertEqual(town.effectiveSpeed, .double)
        let restored = TownModel(url: url) { fatalError("Expected a saved town") }
        restored.tick(start + 20)
        XCTAssertEqual(restored.effectiveSpeed, .double)
        XCTAssertEqual(restored.state.clock, start + 36)
    }
}
