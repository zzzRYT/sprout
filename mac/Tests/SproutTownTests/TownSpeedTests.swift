import Foundation
import XCTest
@testable import SproutMac
@testable import SproutTown

final class TownSpeedTests: XCTestCase {
    let start = Date(timeIntervalSince1970: 1_800_000_000)

    func testLargeBackToBackRunsOrderEveryCaptureOnceAcrossRelaunch() throws {
        var town = TownState(key: TownState.demoKey, now: start)
        for _ in 0..<2 { town.capture(shots(500, .document), at: start) }
        XCTAssertEqual(town.accepted, 1000)
        XCTAssertEqual(town.perKind[.bookstore], 1000)
        XCTAssertEqual(town.buildings.count, 1000)
        XCTAssertEqual(town.scheduled.count, 1)
        town.setSpeed(.quadruple, at: start)
        town.tick(at: start + 50)
        XCTAssertEqual(town.built, 1)
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.speed, .quadruple)
        town.tick(at: start + 300)
        XCTAssertEqual(town.built, 6)
        XCTAssertEqual(town.buildings.count, 1000)
        XCTAssertEqual(town.buildings.map(\.lot), Array(0..<1000))
    }

    func testFastForwardProgressMigrationSlotsAndClockRollback() throws {
        var town = TownState(key: TownState.demoKey, now: start)
        town.capture(shots(30), at: start)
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
