import AppKit
import XCTest
@testable import SproutMac
@testable import SproutTown

final class ClassificationTests: XCTestCase {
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
        let plan = CaptureFeatures.blend(read)
        XCTAssertEqual(plan.kind, .cottage)
        XCTAssertNil(plan.look.ornaments)
    }

    /// What the text says gives a house its own name and art, in the town and in its save.
    func testEachTagHasItsOwnBuilding() throws {
        let cases: [(ContentCategory, String, CaptureTag, String)] = [
            (.code, "빌드 실패", .buildError, "수리 공방"),
            (.table, "SKU Stock", .inventory, "하역장"),
            (.table, "예산 지출", .expenses, "회계소"),
            (.code, "code example", .tutorial, "기술 서고"),
            (.chat, "캘린더 초대", .schedule, "약속 우체국"),
            (.design, "#ac09FE", .palette, "색유리 공방")
        ]
        for (index, (category, text, tag, name)) in cases.enumerated() {
            let image = shot.classified(as: category), read = image.reading(lines(text), pixels: pixels)
            XCTAssertEqual(image.awaitsText, category == .code || category == .table)
            XCTAssertEqual(CaptureTag.recognize(text, in: category), tag)
            XCTAssertEqual(read.tag, image.awaitsText ? tag : nil)
            XCTAssertFalse(read.awaitsText)
            guard index < 3 else { continue }
            let town = Village(key: Village.exampleKey), landing = try XCTUnwrap(town.capture(CaptureFeatures.blend(image)))
            let plain = try XCTUnwrap(town.sample(landing.id)).pixels
            XCTAssertTrue(town.settle(shot: landing.shot, as: CaptureFeatures.blend(read)))
            XCTAssertNotEqual(try XCTUnwrap(town.sample(landing.id)).pixels, plain)
            XCTAssertEqual(town.building(landing.id)?.name, name)
            XCTAssertEqual(Village(save: town.save)?.building(landing.id)?.name, name)
        }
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
