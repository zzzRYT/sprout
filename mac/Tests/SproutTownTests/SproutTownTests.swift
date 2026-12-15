import UniformTypeIdentifiers
import XCTest
@testable import SproutTown

final class GrammarTests: XCTestCase {
    func testCandidateCountsMatchSpec() {
        XCTAssertEqual(Grammar.roofs.count, 146)
        XCTAssertEqual(Grammar.wings.count, 11)
        XCTAssertEqual(Grammar.candidateCount(.photoStudio), 17_666)
        XCTAssertEqual(Grammar.candidateCount(.cottage), 35_332)
    }

    func testEveryOutlineMaskIsUnique() {
        var seen = Set<[UInt64]>()
        for tier in Tier.allCases {
            for i in 0..<Grammar.candidateCount(.bookstore) { seen.insert(Grammar.outline(kind: .bookstore, tier: tier, index: i).mask) }
        }
        for i in 0..<Grammar.candidateCount(.cottage) { seen.insert(Grammar.outline(kind: .cottage, tier: .s, index: i).mask) }
        XCTAssertEqual(seen.count, 88_330)
    }

    func testMaskMatchesRegionsAndBounds() {
        let o = Grammar.outline(kind: .cottage, tier: .s, index: 20_000)
        let rows = o.mask
        for y in 0..<64 { for x in 0..<64 {
            XCTAssertEqual(rows[y] >> UInt64(x) & 1 == 1, o.region(x: x, y: y) != .empty, "(\(x),\(y))")
        } }
        XCTAssertTrue(rows[..<8].allSatisfy { $0 == 0 }, "nothing above y=8")
    }

    func testStepVisitsEveryCandidateOnce() {
        for n in [17_666, 35_332] {
            XCTAssertEqual(Set((0..<n).map { (17 + Generator.step * $0) % n }).count, n)
        }
    }

    func testDesignIsDeterministicAndDependsOnKey() {
        let key = Data(repeating: 7, count: 16)
        let a = Generator.design(key: key, serial: 3, kind: .photoStudio, tier: .m, used: [], neighbors: [])
        let b = Generator.design(key: key, serial: 3, kind: .photoStudio, tier: .m, used: [], neighbors: [])
        let other = Generator.design(key: Data(repeating: 8, count: 16), serial: 3, kind: .photoStudio, tier: .m, used: [], neighbors: [])
        XCTAssertEqual(a, b)
        XCTAssertNotEqual(a, other)
        XCTAssertEqual(Sprite(design: a!, size: 64).image.pixels, Sprite(design: b!, size: 64).image.pixels)
    }

    func testDesignSkipsUsedMasksAndPrefersDistinctNeighbours() {
        let key = Data(repeating: 1, count: 16)
        let first = Generator.design(key: key, serial: 1, kind: .photoStudio, tier: .m, used: [], neighbors: [])!
        let second = Generator.design(key: key, serial: 1, kind: .photoStudio, tier: .m, used: [first.outline.mask], neighbors: [first])!
        XCTAssertNotEqual(first.outline.mask, second.outline.mask)
        XCTAssertGreaterThanOrEqual(zip(first.outline.roof, second.outline.roof).filter { $0 != $1 }.count, 4)
        XCTAssertNotEqual(first.doorX, second.doorX)
    }

    func testTownNeverRepeatsAnOutline() {
        let town = TownState.demo(now: Date(timeIntervalSince1970: 1_797_300_000))
        let masks = town.buildings.map(\.design.outline.mask)
        XCTAssertEqual(Set(masks).count, masks.count)
        XCTAssertEqual(Set(town.buildings.compactMap(\.lot)).count, town.buildings.count)
    }

    func testDepthSpritesAreNativeSizesWithSameSilhouette() {
        let d = Generator.design(key: Data(count: 16), serial: 1, kind: .cottage, tier: .s, used: [], neighbors: [])!
        for size in [64, 32, 16] {
            let s = Sprite(design: d, size: size)
            XCTAssertEqual(s.image.pixels.count, size * size)
            let k = 64 / size
            for y in 0..<size { for x in 0..<size {
                XCTAssertEqual(s.image[x, y] != 0, d.outline.region(x: x * k, y: y * k) != .empty)
            } }
        }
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

    func testTiersAndGauge() {
        XCTAssertEqual(Tier(bytes: 9_999_999), .s)
        XCTAssertEqual(Tier(bytes: 10_000_000), .m)
        XCTAssertEqual(Tier(bytes: 1_000_000_000), .l)
        XCTAssertEqual(Rules.gaugeFill(0.5), 19)
        XCTAssertEqual(Rules.gaugeFill(2), 38)
    }

    func testCapsAndDoubleTally() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Seoul")!
        let t0 = Date(timeIntervalSince1970: 1_797_300_000)
        var town = TownState(key: Data(count: 16), now: t0)
        let photos = Array(repeating: TownState.Item(.photoStudio, .m), count: 100)
        XCTAssertEqual([100, 18, 40, 5].enumerated().map { i, n in
            town.accept(job: "j\(i)", items: Array(photos.prefix(n)), at: t0, calendar: cal)
        }, [30, 18, 12, 0])
        XCTAssertEqual(town.accept(job: "j0", items: photos, at: t0, calendar: cal), 30, "replayed job returns stored result")
        XCTAssertEqual(town.accepted, 60)
        XCTAssertEqual(town.buildings.filter { $0.design.kind == .cottage }.count, 20)
        XCTAssertEqual(town.buildings.filter { $0.design.kind == .photoStudio }.count, 6)
        XCTAssertEqual(town.accept(job: "next-day", items: photos, at: t0.addingTimeInterval(86400), calendar: cal), 30)
    }

    func testMacExampleInstallersAndZips() {
        var town = TownState(key: Data(count: 16), now: .distantPast)
        let t = Date(timeIntervalSince1970: 1_797_300_000)
        town.accept(job: "a", items: Array(repeating: .init(.workshop, .l), count: 6) + Array(repeating: .init(.warehouse, .m), count: 4), at: t)
        XCTAssertEqual(town.buildings.map(\.design.kind), Array(repeating: .cottage, count: 3))
        town.accept(job: "b", items: Array(repeating: .init(.workshop, .s), count: 4) + Array(repeating: .init(.warehouse, .s), count: 6), at: t)
        let kinds = town.buildings.map(\.design.kind)
        XCTAssertEqual(kinds.filter { $0 == .cottage }.count, 6)
        XCTAssertEqual(kinds.filter { $0 == .workshop }.count, 1)
        XCTAssertEqual(kinds.filter { $0 == .warehouse }.count, 1)
        // lower median: workshop bucket is 6×L + 4×S → sorted 5th is L
        XCTAssertEqual(town.buildings.first { $0.design.kind == .workshop }?.design.tier, .l)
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
        XCTAssertEqual(shop.stage(at: t0 + 180), .walls)
        reloaded.advance(to: t0.addingTimeInterval(360))
        XCTAssertEqual(reloaded.built, 3)
        XCTAssertEqual(reloaded.buildings.map(\.start), [t0, t0 + 60, t0 + 300])
        reloaded.advance(to: t0)  // clock going backwards changes nothing
        XCTAssertEqual(reloaded.built, 3)
        XCTAssertEqual(reloaded.clock, t0 + 360)
    }

    func testStages() {
        let d = 60.0
        XCTAssertEqual([0, 6, 12, 24, 39, 51, 60].map { Rules.stage(elapsed: $0, duration: d) },
                       [.walking, .stakes, .scaffold, .walls, .roof, .finishing, .done])
    }
}

final class ClassifierTests: XCTestCase {
    func kind(_ name: String) -> BuildingKind {
        Classifier.kind(contentType: UTType(filenameExtension: (name as NSString).pathExtension), fileName: name)
    }

    func testRegisteredTypes() {
        XCTAssertEqual(kind("setup.dmg"), .workshop)
        XCTAssertEqual(kind("tool.pkg"), .workshop)
        XCTAssertEqual(kind("trip.zip"), .warehouse)
        XCTAssertEqual(kind("main.swift"), .designOffice)
        XCTAssertEqual(kind("data.json"), .designOffice)
        XCTAssertEqual(kind("rows.csv"), .designOffice)
        XCTAssertEqual(kind("clip.mov"), .cinema)
        XCTAssertEqual(kind("song.mp3"), .recordShop)
        XCTAssertEqual(kind("paper.pdf"), .bookstore)
        XCTAssertEqual(kind("letter.docx"), .bookstore)
        XCTAssertEqual(kind("book.epub"), .bookstore)
        XCTAssertEqual(kind("sheet.xlsx"), .postOffice)
        XCTAssertEqual(kind("deck.pptx"), .postOffice)
        XCTAssertEqual(kind("IMG_0001.HEIC"), .photoStudio)
        XCTAssertEqual(kind("shot.png"), .photoStudio)
    }

    func testExtensionFallback() {
        XCTAssertEqual(Classifier.kind(contentType: nil, fileName: "backup.tar.gz"), .warehouse)
        XCTAssertEqual(Classifier.kind(contentType: .data, fileName: "movie.MKV"), .cinema)
        XCTAssertEqual(kind("archive.7z"), .warehouse)
        XCTAssertEqual(kind("mystery.qqq"), .generalStore)
        XCTAssertEqual(Classifier.kind(contentType: nil, fileName: "README"), .generalStore)
    }
}

final class TrashObserverTests: XCTestCase {
    func testOnlyNewRegularFilesCount() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("trash-\(UUID())")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        try Data(count: 10).write(to: dir.appendingPathComponent("old.zip"))

        var reported: [[TownState.Item]] = []
        let observer = TrashObserver(directories: [dir]) { reported.append($0) }
        XCTAssertTrue(observer.start())
        defer { observer.stop() }

        try Data(count: 10).write(to: dir.appendingPathComponent("new.pdf"))
        try FileManager.default.createDirectory(at: dir.appendingPathComponent("folder"), withIntermediateDirectories: false)
        observer.rescan()
        XCTAssertEqual(reported.map { $0.map(\.kind) }, [[.bookstore]], "pre-existing file and folder don't count")

        try FileManager.default.removeItem(at: dir.appendingPathComponent("new.pdf"))
        observer.rescan()
        XCTAssertEqual(reported.count, 1, "putting an item back changes nothing")
    }

    func testUnreadableTrashReportsNoAccess() {
        let missing = FileManager.default.temporaryDirectory.appendingPathComponent("no-such-\(UUID())")
        XCTAssertFalse(TrashObserver(directories: [missing]) { _ in }.start())
    }
}
