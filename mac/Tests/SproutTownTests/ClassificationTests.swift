import AppKit
import XCTest
@testable import SproutMac
@testable import SproutTown

final class ClassificationTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_800_000_000)
    private let shot = CaptureFeatures(colors: [], x: 0.5, y: 0.5, area: 0.2, shares: [.code: 1])
    private let pixels = TextShape.Pixels(flat: 1, bins90: 1)

    private func lines(_ text: String) -> [TextLine] {
        [TextLine(text, x: 0.1, y: 0.1, width: 0.8, height: 0.1)]
    }

    func testNearestExamplePerCategoryAndNormalizedGap() {
        var distances = Dictionary(uniqueKeysWithValues: ContentCategory.allCases.map { ($0, [1.0, 1.1]) })
        // The two closest examples agree. A third, from a different class, competes with them.
        distances[.table] = [0.51, 0.50]
        distances[.code] = [0.55, 0.99]
        XCTAssertEqual(CaptureClassifier.category(distances: distances), .table)
        // Same nearest pair but more probability mass in the other categories.
        distances[.media] = [0.55, 0.9]
        distances[.chat] = [0.55, 0.8]
        XCTAssertNil(CaptureClassifier.category(distances: distances))
        distances[.code] = [0.50, 0.99]
        XCTAssertNil(CaptureClassifier.category(distances: distances))
        XCTAssertNil(CaptureClassifier.decide(.chat, first: 0.299, second: 0.20))
        XCTAssertEqual(CaptureClassifier.decide(.chat, first: 0.20, second: 0.10), .chat)
    }

    func testUndecidedDoesNotUseWindowsOrText() {
        let undecided = shot.classified(as: nil)
        XCTAssertFalse(undecided.firm)
        XCTAssertFalse(undecided.awaitsText)
        XCTAssertTrue(shot.classified(as: .other).firm)
        let read = undecided.reading(lines("빌드 실패"), pixels: pixels)
        XCTAssertEqual(undecided, read)
        XCTAssertNil(read.tag)
        var town = TownState(key: TownState.demoKey, now: now)
        town.simulateCaptures([read], at: now)
        town.settle(serial: 1, as: shot, at: now + 1)
        XCTAssertEqual(town.buildings.map(\.design.kind), [.cottage])
        XCTAssertNil(town.buildings.first?.design.look?.ornaments)
        XCTAssertTrue(town.perKind.isEmpty)
        XCTAssertNil(town.leadingKind)
    }

    func testWeakConflictingAndUnrelatedEvidence() {
        for text in ["", "quantity", "Inventory Tax", "재고 지출", "SKU Stock Invoice Tax", "Views Active Tax"] {
            XCTAssertNil(CaptureTag.recognize(text, in: .table), text)
        }
        XCTAssertNil(CaptureTag.recognize("Compiling module, exit code 0", in: .code))
        for source in ["catch (error: unknown) {", "return { error: message }", "func f(error: Error) {}",
                       "catch (error: unknown) { return { error: message } }"] {
            XCTAssertNil(CaptureTag.recognize(source, in: .code), source)
        }
        for log in ["Sources/Town.swift:12:8: error: cannot find 'lot' in scope", "main.c:3: fatal error: missing header"] {
            XCTAssertEqual(CaptureTag.recognize(log, in: .code), .buildError, log)
        }
        XCTAssertNil(CaptureTag.recognize("Build failed", in: .document))
        XCTAssertEqual(CaptureTag.recognize("SKU Stock Tax", in: .table), .inventory)
    }

    func testOneCaptureOneVoteWithTagRoutingAndPersistence() throws {
        let cases: [(ContentCategory, String, CaptureTag, String)] = [
            (.code, "빌드 실패", .buildError, "수리 공방"),
            (.table, "SKU Stock", .inventory, "하역장"),
            (.table, "예산 지출", .expenses, "회계소"),
            (.code, "code example", .tutorial, "기술 서고"),
            (.chat, "캘린더 초대", .schedule, "약속 우체국"),
            (.design, "#ac09FE", .palette, "색유리 공방")
        ]
        var town = TownState(key: TownState.demoKey, now: now)
        for (index, item) in cases.enumerated() {
            let (category, text, tag, name) = item
            let image = shot.classified(as: category)
            XCTAssertEqual(image.awaitsText, category == .code || category == .table)
            town.simulateCaptures([image], at: now)
            let initial = town.buildings[index]
            XCTAssertEqual(initial.design.kind, category.kind)
            let read = image.reading(lines(text), pixels: pixels)
            XCTAssertEqual(CaptureTag.recognize(text, in: category), tag)
            XCTAssertEqual(read.tag, image.awaitsText ? tag : nil)
            XCTAssertEqual(tag.displayName, name)
            XCTAssertTrue(tag.routesToBuilding(includeUnverified: true))
            XCTAssertFalse(read.awaitsText)
            town.settle(serial: initial.serial, as: read, at: now)
            town.settle(serial: initial.serial, as: read, at: now)
            let placed = town.buildings[index]
            XCTAssertNil(placed.pending)
            XCTAssertEqual(placed.lot, initial.lot)
            XCTAssertEqual(placed.design.seed, initial.design.seed)
            XCTAssertEqual(placed.design.displayName, index < 3 ? name : category.kind.displayName)
            XCTAssertEqual(placed.design.look?.tag, index < 3 ? tag : nil)
        }
        XCTAssertEqual(town.perKind, [.workshop: 2, .warehouse: 2, .postOffice: 1, .designOffice: 1])
        XCTAssertEqual(town.accepted, cases.count)
        let restored = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.buildings, restored.buildings)
    }

    func testAllSixDesignsRenderOnCategoryLots() {
        let categories: [ContentCategory] = [.code, .code, .chat, .table, .table, .design]
        var plain = TownState(key: TownState.demoKey, now: now)
        plain.simulateCaptures(categories.map { shot.classified(as: $0) }, at: now)
        plain.advance(to: now + 5000)
        // Preview even the gated art without enabling its capture route.
        var tagged = plain
        for (index, tag) in CaptureTag.allCases.enumerated() {
            let b = plain.buildings[index], look = b.design.look!
            tagged.buildings[index].design = Design(key: plain.key, serial: b.serial, kind: b.design.kind, tier: b.design.tier,
                look: Look(wall: look.wall, wall2: look.wall2, roof: look.roof, door: look.door, ornaments: look.ornaments, tag: tag))
        }
        for art in Scenery.Art.allCases {
            let engine = PixelEngine()
            func render(_ town: TownState) -> [[UInt32]] {
                _ = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true, art: art)
                return town.buildings.map { engine.isolatedSprite(serial: $0.serial).pixels }
            }
            func door(_ lot: Int) -> String {
                engine.engine.context.evaluateScript("SproutEngine.door(\(lot)).join()").toString()
            }
            let base = render(plain), doors = categories.indices.map(door)
            let sprites = render(tagged)
            // The tag arrives while materials are on the way: they still go to the same door.
            XCTAssertEqual(categories.indices.map(door), doors)
            for i in categories.indices {
                XCTAssertNotNil(engine.landing(lot: i))
                XCTAssertTrue(sprites[i] != base[i])
            }
            XCTAssertEqual(Set(sprites).count, 6)
        }
    }

    /// Nothing at street level reaches the middle of the lane, where residents walk, or into the next house.
    func testDedicatedBuildingsStayOnEveryLaneLot() throws {
        let context = try XCTUnwrap(PixelEngine().engine.context)
        let result = context.evaluateScript("""
        (() => {
          const P = PixelGen, bad = [];
          for (const [kind, tag] of [['smithy', 'buildError'], ['store', 'inventory'], ['store', 'expenses']])
            for (const size of ['S', 'M', 'L']) Lanes.lots.forEach((lot, n) => {
              const b = P.genBuilding(kind, size, n + 1, { wall: 'cream', roof: 'tile', door: .5, tag });
              Lanes.adapt(b, lot);
              const pieces = P.buildPieces(b, 0, 0, { front: 'py', lod: 0 });
              for (const p of pieces) {
                const [x0, y0, z0, x1, y1] = P.pieceBBox(p);
                if (z0 * Lanes.scale(b) > 16) continue;
                if (x0 < -1.5 || x1 > lot.width + 1.5 || y0 < -1.5 || y1 > b.d + 2.5) bad.push([tag, size, n, x0, y0, x1, y1]);
              }
              for (const e of b.extras)
                if (e.z * Lanes.scale(b) <= 16 && e.y > b.d + 2.5) bad.push([tag, size, n, e.x, e.y]);
            });
          return JSON.stringify(bad.slice(0, 5));
        })()
        """)
        XCTAssertEqual(result?.toString(), "[]")
    }

    func testAFullTownCountsClassifiedCapturesWithoutBuilding() {
        var town = TownState(key: TownState.demoKey, now: now)
        let image = shot.classified(as: .code), read = image.reading(lines("빌드 실패"), pixels: pixels)
        town.simulateCaptures(Array(repeating: image, count: TownState.limit), at: now)
        XCTAssertEqual(town.vacancies, 0)
        let buildings = town.buildings
        let delivery = town.capture(image, at: now, arrivingAfter: 0, timedBy: PixelEngine())
        XCTAssertNil(delivery.target)
        town.simulateCaptures([shot.classified(as: nil)], at: now)
        town.settle(serial: 0, as: read, at: now)
        town.settle(serial: TownState.limit + 1, as: read, at: now)
        XCTAssertEqual(town.buildings, buildings)
        XCTAssertEqual(town.accepted, TownState.limit + 2)
        XCTAssertEqual(town.perKind, [.workshop: TownState.limit + 1])
    }

    func testAnOlderTownTakesADedicatedBuildingAndReopens() throws {
        let fixture = try XCTUnwrap(Bundle.module.url(forResource: "town-0.4", withExtension: "json", subdirectory: "Fixtures"))
        var town = try XCTUnwrap(TownState.load(from: fixture))
        let old = town.buildings.count
        let image = shot.classified(as: .table)
        town.simulateCaptures([image], at: town.clock)
        let ordered = try XCTUnwrap(town.buildings.last)
        town.settle(serial: ordered.serial, as: image.reading(lines("SKU Stock"), pixels: pixels), at: town.clock)
        let copy = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: copy) }
        try town.save(to: copy)
        let again = try XCTUnwrap(TownState.load(from: copy))
        XCTAssertEqual(again.buildings, town.buildings)
        XCTAssertEqual(again.buildings.count, old + 1)
        XCTAssertEqual(again.buildings.last?.lot, ordered.lot)
        XCTAssertEqual(again.buildings.last?.design.displayName, "하역장")
    }

    private func syntheticTable() throws -> CGImage {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "SyntheticExpenses", withExtension: "png"))
        return try XCTUnwrap(CGImage.load(url))
    }

    func testMacOS13KeepsWindowAndTextShapeRules() throws {
        let image = try syntheticTable()
        let material = Material(shot: shot, image: image, scale: 1)
        var initial: CaptureFeatures?
        material.classify(using: .rules) { initial = $0 }
        XCTAssertEqual(initial, shot)
        XCTAssertFalse(try XCTUnwrap(initial).awaitsText)
        let browser = CaptureFeatures(colors: [], x: 0, y: 0, area: 1, shares: [.other: 1])
        Material(shot: browser, image: image, scale: 1).classify(using: .rules) { initial = $0 }
        XCTAssertTrue(try XCTUnwrap(initial).awaitsText)
        XCTAssertEqual(initial?.reading(.chat).category, .chat)
        XCTAssertNil(initial?.reading(.chat).tag)
    }

    @available(macOS 14, *)
    func testSyntheticSheetOverridesWindowAndReadsExpenses() throws {
        let image = try syntheticTable()
        let classified = expectation(description: "Image decision on main queue")
        Material(shot: shot, image: image, scale: 1).classify { result in
            XCTAssertTrue(Thread.isMainThread)
            XCTAssertEqual(result.category, .table)
            ScreenGrab.read(image, scale: 1) { lines, pixels in
                XCTAssertEqual(result.reading(lines, pixels: pixels).tag, .expenses)
                classified.fulfill()
            }
        }
        wait(for: [classified], timeout: 30)
    }
}
