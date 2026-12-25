import XCTest
@testable import SproutMac
@testable import SproutTown

final class GeneratorTests: XCTestCase {
    static let t0 = Date(timeIntervalSince1970: 1_797_300_000)

    /// A town holding one finished building of this kind, so a frame shows only that building's art.
    func finished(_ kind: BuildingKind, _ tier: Tier, key: Data) -> TownState {
        var town = TownState(key: key, now: Self.t0)
        town.order(kind, tier)
        town.advance(to: Self.t0.addingTimeInterval(3600))
        return town
    }

    func frame(_ engine: PixelEngine, _ town: TownState) -> [UInt32] {
        engine.frame(town, at: town.clock, width: PixelEngine.width, height: PixelEngine.height, dusk: false, reduceMotion: true).pixels
    }

    func testDesignIsDeterministicAndDependsOnKey() {
        let key = Data(repeating: 7, count: 16)
        let a = Design(key: key, serial: 3, kind: .photoStudio, tier: .m)
        XCTAssertEqual(a, Design(key: key, serial: 3, kind: .photoStudio, tier: .m))
        XCTAssertNotEqual(a.seed, Design(key: Data(repeating: 8, count: 16), serial: 3, kind: .photoStudio, tier: .m).seed)
        XCTAssertNotEqual(a.seed, Design(key: key, serial: 4, kind: .photoStudio, tier: .m).seed)
    }

    func testSameSeedDrawsTheSamePixelsAndSeedsDrawDifferentBuildings() {
        let engine = PixelEngine()
        let towns = (0..<8).map { finished(.photoStudio, .m, key: Data(repeating: UInt8($0), count: 16)) }
        let frames = towns.map { frame(engine, $0) }
        XCTAssertEqual(frame(PixelEngine(), towns[0]), frames[0], "a fresh engine draws the same town")
        XCTAssertEqual(Set(frames).count, 8, "every seed is a different building")
    }

    func testDemoTownSeedsAndLotsAreUnique() {
        let town = TownState.demo(now: Self.t0)
        XCTAssertEqual(Set(town.buildings.map(\.design.seed)).count, town.buildings.count)
        XCTAssertEqual(town.buildings.map(\.lot), Array(town.buildings.indices))
    }

    /// Lots fill the nearest street first and later ones never move earlier ones; past the first town square
    /// the streets keep going further back, within the width the canvas shows.
    func testLotsFillStreetsInOrderAndKeepGrowingBack() {
        let engine = PixelEngine()
        var town = TownState(key: Data(count: 16), now: Self.t0)
        for i in 0..<300 { town.order(i % 4 == 0 ? .bookstore : .cottage, .m) }
        let placed = engine.lines(town), lines = placed.map(\.line)
        XCTAssertEqual(lines.first, 0)
        XCTAssertEqual(lines, lines.sorted(), "never back to an earlier street")
        XCTAssertGreaterThan(lines.last!, 16, "beyond the 16 streets of the first square")
        let streets = Dictionary(placed.map { ($0.line, "\($0.block)|\($0.street)") }, uniquingKeysWith: { a, _ in a })
        XCTAssertEqual(Set(streets.values).count, streets.count, "every street line is a different place")
        XCTAssertTrue(placed.dropFirst(100).allSatisfy { $0.block.min()! < 0 }, "later lots lie behind the first square")
        XCTAssertTrue(placed.allSatisfy { abs($0.block[0] - $0.block[1]) <= 2 }, "never off the sides of the canvas")
        var smaller = TownState(key: Data(count: 16), now: Self.t0)
        for i in 0..<120 { smaller.order(i % 4 == 0 ? .bookstore : .cottage, .m) }
        XCTAssertEqual(engine.lines(smaller).map(\.line), Array(lines.prefix(120)))
        town.advance(to: Self.t0.addingTimeInterval(300 * 300))
        XCTAssertEqual(town.built, 300)
    }

    /// A direct variant A flight uses exactly one bundle per file, staggered by 0.14 s.
    func testDeliveryHandoff() {
        let engine = PixelEngine()
        XCTAssertEqual(engine.handoff(.photoStudio, count: 1), 2.04, accuracy: 1e-9)
        XCTAssertEqual(engine.handoff(.photoStudio, count: 30), 6.10, accuracy: 1e-9)
        XCTAssertEqual(engine.handoff(.cottage, count: 1), 2.04, accuracy: 1e-9)
    }

    /// A small town is shown from closer by, a full one always fits the display.
    func testFitCoversTheDisplayAtAnIntegerScaleAndBacksAwayAsTheTownGrows() {
        var town = TownState(key: Data(count: 16), now: Self.t0), scales = [Int]()
        for count in [1, 22, 23, 42, 43, 100] {
            while town.buildings.count < count { town.order(.cottage, .s) }
            let f = PixelEngine.fit(town, physicalWidth: 3024, physicalHeight: 1964), canvas = PixelEngine.canvas(for: town)
            scales.append(f.scale)
            XCTAssertTrue((3024..<3024 + f.scale).contains(f.width * f.scale) && (1964..<1964 + f.scale).contains(f.height * f.scale))
            XCTAssertTrue(f.width >= canvas.width && f.height >= canvas.height)
        }
        XCTAssertEqual(scales, [5, 5, 4, 4, 4, 4])
        XCTAssertEqual(PixelEngine.fit(town, physicalWidth: 640, physicalHeight: 400).scale, 1)
    }
}

final class RulesTests: XCTestCase {
    func testSlotFormula() {
        XCTAssertEqual((1...12).map { Rules.slots(population: $0) }, [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3])
        XCTAssertEqual(Rules.slots(population: 44), 11)
    }

    func testMigrationThresholds() {
        let arrivals = (1...800).filter { Rules.arrivals(built: $0) > 0 }
        XCTAssertEqual(Array(arrivals.prefix(6)), [6, 12, 18, 24, 72, 120])
        XCTAssertEqual(Rules.arrivals(built: 168), 1)
        XCTAssertEqual(Rules.arrivals(built: 216), 2)
        XCTAssertEqual(1 + (1...780).map { Rules.arrivals(built: $0) }.reduce(0, +), 44)
    }

    func testEveryCaptureCountsAndBuilds() {
        var town = TownState(key: Data(count: 16), now: .distantPast)
        let t0 = Date(timeIntervalSince1970: 1_797_300_000)
        for count in [100, 18, 40, 5] { town.simulateCaptures(shots(count, .design), at: t0) }
        XCTAssertEqual(town.accepted, 163)
        XCTAssertEqual(town.perKind, [.designOffice: 163])
        XCTAssertEqual(town.buildings.map(\.design.kind), Array(repeating: .designOffice, count: 100))
        XCTAssertEqual(town.buildings.map(\.start).first, t0)
    }

    /// §5.3: one slot with cottage, M shop, cottage queued starts them at 0, 1 and 5 minutes.
    func testConstructionTimelineAndRelaunch() throws {
        let t0 = Date(timeIntervalSince1970: 1_797_300_000)
        var town = TownState(key: Data(count: 16), now: t0)
        town.order(.cottage, .s)
        town.order(.photoStudio, .m)
        town.order(.cottage, .s)
        town.startQueued(at: t0)

        let url = FileManager.default.temporaryDirectory.appendingPathComponent("town-\(UUID()).json")
        try town.save(to: url)
        var reloaded = try XCTUnwrap(TownState.load(from: url))
        try FileManager.default.removeItem(at: url)

        reloaded.advance(to: t0.addingTimeInterval(180))
        let shop = reloaded.buildings[1]
        XCTAssertEqual(shop.progress(at: t0 + 180), 0.5)
        reloaded.advance(to: t0.addingTimeInterval(360))
        XCTAssertEqual(reloaded.built, 3)
        XCTAssertEqual(reloaded.buildings.map(\.start), [t0, t0 + 60, t0 + 300])
        reloaded.advance(to: t0)  // clock going backwards changes nothing
        XCTAssertEqual(reloaded.built, 3)
        XCTAssertEqual(reloaded.clock, t0 + 360)
    }

    func testUndecodableTownIsMovedAsideNotOverwritten() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("town-\(UUID())")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let url = dir.appendingPathComponent("town.json")
        let old = Data("{\"buildings\": \"from another version\"}".utf8)
        try old.write(to: url)

        XCTAssertNil(TownState.load(from: url))
        try TownState(key: Data(count: 16), now: Date()).save(to: url)

        let names = try FileManager.default.contentsOfDirectory(atPath: dir.path).sorted()
        XCTAssertEqual(names.count, 2)
        XCTAssertEqual(names[0], "town.json")
        XCTAssertTrue(names[1].hasPrefix("town.json.unreadable-"))
        XCTAssertEqual(try Data(contentsOf: dir.appendingPathComponent(names[1])), old)
        XCTAssertNotNil(TownState.load(from: url))
    }

    func testUnreadableTownIsMovedAsideNotOverwritten() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("town-\(UUID())")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let url = dir.appendingPathComponent("town.json")
        try TownState(key: Data(count: 16), now: Date()).save(to: url)
        let old = try Data(contentsOf: url)
        try FileManager.default.setAttributes([.posixPermissions: 0], ofItemAtPath: url.path)
        try XCTSkipIf((try? Data(contentsOf: url)) != nil, "running with permission to read any file")

        XCTAssertNil(TownState.load(from: url))
        try TownState(key: Data(count: 16), now: Date()).save(to: url)

        let names = try FileManager.default.contentsOfDirectory(atPath: dir.path).sorted()
        XCTAssertEqual(names.count, 2)
        XCTAssertTrue(names[1].hasPrefix("town.json.unreadable-"))
        let aside = dir.appendingPathComponent(names[1])
        try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: aside.path)
        XCTAssertEqual(try Data(contentsOf: aside), old)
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
