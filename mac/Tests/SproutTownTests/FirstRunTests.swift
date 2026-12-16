import Foundation
import XCTest
@testable import SproutTown

final class FirstRunTests: XCTestCase {
    func testFirstCottageIsFreeAndSurvivesRelaunchWithoutGrantingAnother() throws {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: now)
        let flight = try XCTUnwrap(town.startFirstCottage(at: now, flyingWith: engine))
        let first = try XCTUnwrap(town.buildings.first)
        XCTAssertEqual(flight.target, 0)
        XCTAssertEqual(first.design.kind, .cottage)
        XCTAssertEqual(first.start, now + engine.handoff(.cottage, count: flight.count))
        XCTAssertTrue(first.isStarter == true)
        XCTAssertEqual(town.accepted, 0)
        XCTAssertEqual(town.dayAccepted, 0)
        XCTAssertTrue(town.perKind.isEmpty)

        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertNil(town.startFirstCottage(at: now, flyingWith: engine))
        town.advance(to: try XCTUnwrap(first.end))
        XCTAssertEqual(town.built, 1)
        let batch = Array(repeating: TownState.Item(nil, .s), count: Rules.perJob)
        for _ in 0..<2 {
            XCTAssertEqual(town.accept(batch, at: now + 20), Rules.perJob)
        }
        XCTAssertEqual(town.accepted, Rules.perDay)
        XCTAssertEqual(town.buildings.count, 1 + Rules.perDay / 3)
        XCTAssertEqual(town.buildings[1].duration, 60)
    }

    func testAccessRetryDoesNotAbsorbNewTrash() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        var counts = [Int]()
        let watch = TrashObserver(directories: [dir]) { counts.append($0.count) }
        defer {
            watch.stop()
            try? fm.removeItem(at: dir)
        }
        XCTAssertFalse(watch.refreshAccess())
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        try Data().write(to: dir.appendingPathComponent("before.txt"))
        XCTAssertTrue(watch.refreshAccess())
        try Data().write(to: dir.appendingPathComponent("after.txt"))
        XCTAssertTrue(watch.refreshAccess())
        watch.rescan()
        watch.rescan()
        XCTAssertEqual(counts, [1])
    }
}
