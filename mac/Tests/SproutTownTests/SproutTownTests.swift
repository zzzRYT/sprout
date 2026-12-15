import UniformTypeIdentifiers
import XCTest
@testable import SproutMac
@testable import SproutTown

final class GrammarTests: XCTestCase {
    func testFillClipsToTheCanvasAndIgnoresRectsOutsideIt() {
        var image = PixelImage(width: 4, height: 4)
        for (x, y) in [(0, -20), (0, 9), (-9, 0), (9, 0)] { image.fill(x, y, 3, 3, 0xFFFF_FFFF) }
        XCTAssertTrue(image.pixels.allSatisfy { $0 == 0 })
        image.fill(-1, -1, 3, 3, 0xFFFF_FFFF)
        XCTAssertEqual(image.pixels.filter { $0 != 0 }.count, 4)
    }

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
        XCTAssertEqual(Set(town.buildings.map(\.lot)).count, town.buildings.count)
    }

    /// The fixed rows hold about 177 lots; a bigger town keeps getting lots in further-back rows and builds on them.
    func testTownKeepsGrowingBackwardPastTheFirstRows() {
        let t0 = Date(timeIntervalSince1970: 1_797_300_000)
        var town = TownState(key: Data(count: 16), now: t0)
        for _ in 0..<300 { town.order(.cottage, .s) }
        XCTAssertEqual(Set(town.buildings.map(\.lot)).count, 300)
        XCTAssertGreaterThan(town.buildings.map(\.lot.row).max()!, 6)
        town.advance(to: t0.addingTimeInterval(300 * 60))
        XCTAssertEqual(town.built, 300)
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
            town.accept(Array(photos.prefix(n)), at: t0, calendar: cal)
        }, [30, 18, 12, 0])
        XCTAssertEqual(town.accepted, 60)
        XCTAssertEqual(town.buildings.filter { $0.design.kind == .cottage }.count, 20)
        XCTAssertEqual(town.buildings.filter { $0.design.kind == .photoStudio }.count, 6)
        XCTAssertEqual(town.accept(photos, at: t0.addingTimeInterval(86400), calendar: cal), 30)
    }

    func testPlainFoldersOnlyCountTowardCottages() {
        var town = TownState(key: Data(count: 16), now: .distantPast)
        let n = town.accept(Array(repeating: .init(nil, .s), count: 40), at: Date(timeIntervalSince1970: 1_797_300_000))
        XCTAssertEqual(n, 30, "the per-cleanup cap applies to folders too")
        XCTAssertEqual(town.accepted, 30)
        XCTAssertTrue(town.perKind.isEmpty)
        XCTAssertEqual(town.buildings.map(\.design.kind), Array(repeating: .cottage, count: 10))
    }

    func testMacExampleInstallersAndZips() {
        var town = TownState(key: Data(count: 16), now: .distantPast)
        let t = Date(timeIntervalSince1970: 1_797_300_000)
        town.accept(Array(repeating: .init(.workshop, .l), count: 6) + Array(repeating: .init(.warehouse, .m), count: 4), at: t)
        XCTAssertEqual(town.buildings.map(\.design.kind), Array(repeating: .cottage, count: 3))
        town.accept(Array(repeating: .init(.workshop, .s), count: 4) + Array(repeating: .init(.warehouse, .s), count: 6), at: t)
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

    /// Their registered types say otherwise: `.ts` is an MPEG transport stream (movie) and `.css` is plain text.
    func testListedExtensionsWinOverRegisteredTypes() {
        XCTAssertEqual(kind("main.ts"), .designOffice)
        XCTAssertEqual(kind("style.css"), .designOffice)
        XCTAssertEqual(Classifier.kind(contentType: .mpeg2TransportStream, fileName: "main.ts"), .designOffice)
        XCTAssertEqual(Classifier.kind(contentType: .mpeg2TransportStream, fileName: "capture.m2ts"), .cinema)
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
        observer.rescan()
        XCTAssertEqual(reported.map { $0.map(\.kind) }, [[.bookstore]], "pre-existing file doesn't count")

        try FileManager.default.removeItem(at: dir.appendingPathComponent("new.pdf"))
        observer.rescan()
        XCTAssertEqual(reported.count, 1, "putting an item back changes nothing")
    }

    func testFolderAndPackageAreOneItemEachWithoutLookingInside() throws {
        let fm = FileManager.default
        let dir = fm.temporaryDirectory.appendingPathComponent("trash-\(UUID())")
        try fm.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: dir) }

        var reported: [[TownState.Item]] = []
        let observer = TrashObserver(directories: [dir]) { reported.append($0) }
        XCTAssertTrue(observer.start())
        defer { observer.stop() }

        let folder = dir.appendingPathComponent("old project")
        try fm.createDirectory(at: folder.appendingPathComponent("nested"), withIntermediateDirectories: true)
        try Data(count: 20_000_000).write(to: folder.appendingPathComponent("nested/big.mov"))
        try fm.createDirectory(at: dir.appendingPathComponent("Tool.app/Contents"), withIntermediateDirectories: true)
        try fm.createSymbolicLink(at: dir.appendingPathComponent("link"), withDestinationURL: folder)
        observer.rescan()

        XCTAssertEqual(reported.count, 1)
        XCTAssertEqual(reported[0].count, 2, "the folder's contents and the link don't count")
        XCTAssertEqual(Set(reported[0].map(\.kind)), [nil, .workshop])
        XCTAssertEqual(reported[0].map(\.tier), [.s, .s])
    }

    func testDirectoryThatBecomesReadableOnlySetsItsBaseline() throws {
        let fm = FileManager.default
        let home = fm.temporaryDirectory.appendingPathComponent("trash-\(UUID())")
        let volume = fm.temporaryDirectory.appendingPathComponent("volume-trash-\(UUID())")
        for dir in [home, volume] { try fm.createDirectory(at: dir, withIntermediateDirectories: true) }
        defer {
            try? fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: volume.path)
            for dir in [home, volume] { try? fm.removeItem(at: dir) }
        }
        try Data(count: 10).write(to: volume.appendingPathComponent("old.zip"))

        var reported: [[TownState.Item]] = []
        let observer = TrashObserver(directories: [home, volume]) { reported.append($0) }
        XCTAssertTrue(observer.start())
        defer { observer.stop() }

        try fm.setAttributes([.posixPermissions: 0o000], ofItemAtPath: volume.path)
        observer.rescan()
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: volume.path)
        try Data(count: 10).write(to: volume.appendingPathComponent("arrived-while-away.pdf"))
        observer.rescan()
        XCTAssertTrue(reported.isEmpty, "items already there when the folder becomes readable don't count")

        try Data(count: 10).write(to: volume.appendingPathComponent("new.png"))
        observer.rescan()
        XCTAssertEqual(reported.map { $0.map(\.kind) }, [[.photoStudio]])
    }

    func testVolumeTrashFolderCreatedLaterCountsItsFirstItems() throws {
        let fm = FileManager.default
        let home = fm.temporaryDirectory.appendingPathComponent("home-\(UUID())")
        let volume = fm.temporaryDirectory.appendingPathComponent("volume-\(UUID())")
        try fm.createDirectory(at: home.appendingPathComponent(".Trash"), withIntermediateDirectories: true)
        try fm.createDirectory(at: volume, withIntermediateDirectories: true)
        defer { for dir in [home, volume] { try? fm.removeItem(at: dir) } }

        var reported: [[TownState.Item]] = []
        let observer = TrashObserver(directories: TrashObserver.directories(home: home, volumes: [volume])) { reported.append($0) }
        XCTAssertTrue(observer.start())
        defer { observer.stop() }

        let trash = volume.appendingPathComponent(".Trashes/\(getuid())")
        try fm.createDirectory(at: trash, withIntermediateDirectories: true)
        try Data(count: 10).write(to: trash.appendingPathComponent("song.mp3"))
        observer.rescan()
        XCTAssertEqual(reported.map { $0.map(\.kind) }, [[.recordShop]])
    }

    /// A move that keeps producing Trash events is one cleanup: nothing is reported until the events go quiet.
    func testChangesWithinTheQuietPeriodAreOneCleanup() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("trash-\(UUID())")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }

        var reported: [[TownState.Item]] = []
        let quiet = expectation(description: "cleanup confirmed")
        let observer = TrashObserver(directories: [dir], quiet: 0.3) {
            reported.append($0)
            quiet.fulfill()
        }
        XCTAssertTrue(observer.start())
        defer { observer.stop() }

        try Data(count: 10).write(to: dir.appendingPathComponent("first.pdf"))
        observer.changed()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
            try? Data(count: 10).write(to: dir.appendingPathComponent("second.pdf"))
            observer.changed()
        }
        wait(for: [quiet], timeout: 5)
        XCTAssertEqual(reported.map(\.count), [2])
    }

    func testUnreadableTrashReportsNoAccess() {
        let missing = FileManager.default.temporaryDirectory.appendingPathComponent("no-such-\(UUID())")
        XCTAssertFalse(TrashObserver(directories: [missing]) { _ in }.start())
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
