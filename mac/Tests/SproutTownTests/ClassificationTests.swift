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
        town.capture([read], at: now)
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
            town.capture([image], at: now)
            let initial = town.buildings[index]
            XCTAssertEqual(initial.design.kind, category.kind)
            let read = image.reading(lines(text), pixels: pixels)
            XCTAssertEqual(read.tag, tag)
            XCTAssertEqual(tag.displayName, name)
            XCTAssertTrue(tag.routesToBuilding(includeUnverified: true))
            XCTAssertFalse(read.awaitsText)
            town.settle(serial: initial.serial, as: read, at: now)
            town.settle(serial: initial.serial, as: read, at: now)
            let placed = town.buildings[index]
            XCTAssertNil(placed.pending)
            XCTAssertEqual(placed.lot, initial.lot)
            XCTAssertEqual(placed.design.seed, initial.design.seed)
            XCTAssertEqual(placed.design.displayName(), index < 3 ? name : category.kind.displayName)
            XCTAssertEqual(placed.design.displayName(in: .other), category.kind.displayName)
            XCTAssertEqual(placed.design.look?.tag, index < 3 ? tag : nil)
        }
        XCTAssertEqual(town.perKind, [.workshop: 2, .warehouse: 2, .postOffice: 1, .designOffice: 1])
        XCTAssertEqual(town.accepted, cases.count)
        let restored = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.buildings, restored.buildings)
    }

    func testAllSixDesignsRenderOnCategoryLotsOnlyInMedievalTheme() {
        let categories: [ContentCategory] = [.code, .code, .chat, .table, .table, .design]
        var plain = TownState(key: TownState.demoKey, now: now)
        plain.capture(categories.map { shot.classified(as: $0) }, at: now)
        plain.advance(to: now + 5000)
        // Preview even the gated art without enabling its capture route.
        var tagged = plain
        for (index, tag) in CaptureTag.allCases.enumerated() {
            let b = plain.buildings[index], look = b.design.look!
            tagged.buildings[index].design = Design(key: plain.key, serial: b.serial, kind: b.design.kind, tier: b.design.tier,
                look: Look(wall: look.wall, wall2: look.wall2, roof: look.roof, door: look.door, ornaments: look.ornaments, tag: tag))
        }
        func render(_ engine: PixelEngine, _ town: TownState) -> [[UInt32]] {
            _ = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return town.buildings.map { engine.isolatedSprite(serial: $0.serial).pixels }
        }
        let engine = PixelEngine()
        let base = render(engine, plain)
        let positions = plain.buildings.map { engine.landing(lot: $0.lot) }
        let sprites = render(engine, tagged)
        for i in categories.indices {
            XCTAssertNotNil(positions[i])
            XCTAssertEqual(engine.landing(lot: i)?.x, positions[i]?.x)
            XCTAssertEqual(engine.landing(lot: i)?.y, positions[i]?.y)
            XCTAssertTrue(sprites[i] != base[i])
        }
        XCTAssertEqual(Set(sprites).count, 6)
        XCTAssertTrue(render(PixelEngine(theme: .other), tagged) == base)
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
