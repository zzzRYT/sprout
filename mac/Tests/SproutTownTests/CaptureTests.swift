import AppKit
import Carbon.HIToolbox
import XCTest
@testable import SproutMac
@testable import SproutTown

private let noon = Date(timeIntervalSince1970: 1_800_000_000)

private func shot(_ colors: [RGB] = [RGB(1, 1, 1)], x: Double = 0.5, area: Double = 0.2, _ shares: [ContentCategory: Double] = [.code: 1],
                  shape: TextShape? = nil) -> CaptureFeatures {
    CaptureFeatures(colors: colors, x: x, y: 0.5, area: area, shares: shares, shape: shape)
}

private func shot(_ shares: [ContentCategory: Double], shape: TextShape? = nil) -> CaptureFeatures {
    shot([RGB(1, 1, 1)], shares, shape: shape)
}

/// `count` made-up small captures of one kind of content. One of an unlisted app makes a one-minute cottage.
func shots(_ count: Int, _ category: ContentCategory = .other) -> [CaptureFeatures] {
    Array(repeating: CaptureFeatures(colors: [RGB(1, 1, 1)], x: 0.5, y: 0.5, area: 0.03, shares: [category: 1]), count: count)
}

final class CaptureMappingTests: XCTestCase {
    func testEachAppShowsAKindOfContentAndEachContentHasItsBuilding() {
        let expected: [(String?, ContentCategory, BuildingKind)] = [
            ("com.microsoft.VSCode", .code, .workshop), ("com.jetbrains.intellij", .code, .workshop),
            ("notion.id", .document, .bookstore), ("com.apple.iWork.Pages", .document, .bookstore),
            ("com.apple.iWork.Numbers", .table, .warehouse), ("com.microsoft.Excel", .table, .warehouse),
            ("com.kakao.KakaoTalkMac", .chat, .postOffice), ("com.figma.Desktop", .design, .designOffice),
            ("com.spotify.client", .media, .cinema),
            // A browser can show anything: its content is read from the text instead.
            ("com.google.Chrome", .other, .cottage), ("com.apple.Safari", .other, .cottage),
            ("com.example.unknown", .other, .cottage), (nil, .other, .cottage),
        ]
        for (bundle, category, kind) in expected {
            XCTAssertEqual(ContentCategory(bundleID: bundle), category, bundle ?? "nil")
            XCTAssertEqual(category.kind, kind)
        }
        // Every content has its own building, drawn with art the generator already has.
        XCTAssertEqual(Set(ContentCategory.allCases.map(\.kind)).count, ContentCategory.allCases.count)
        XCTAssertEqual(ContentCategory.allCases.map(\.kind.art), ["smithy", "book", "store", "book", "clock", "photo", "cottage"])
    }

    func testColoursChooseWallAndRoofFromTheGeneratorsOwnMaterials() {
        let cases: [(RGB, wall: String, roof: String)] = [
            (RGB(0.97, 0.97, 0.96), "cream", "slate"), // white page
            (RGB(0.12, 0.13, 0.15), "pale", "slate"), // dark editor
            (RGB(0.90, 0.25, 0.20), "rose", "tile"),
            (RGB(0.95, 0.80, 0.45), "ochre", "tile2"),
            (RGB(0.25, 0.65, 0.35), "sage", "moss"),
            (RGB(0.25, 0.45, 0.80), "pale", "slate"),
        ]
        for (color, wall, roof) in cases {
            XCTAssertEqual(color.wall, wall)
            XCTAssertEqual(color.roof, roof)
        }
    }

    func testDominantColoursOfAThumbnail() {
        // 80% white, 15% red, 5% slightly darker white: the darker shade is not an accent.
        var pixels = [UInt8]()
        for i in 0..<400 {
            pixels += i < 320 ? [250, 250, 250, 255] : i < 380 ? [230, 60, 50, 255] : [200, 200, 200, 255]
        }
        let colors = CaptureFeatures.colors(rgba: pixels)
        XCTAssertEqual(colors.count, 2)
        XCTAssertEqual(colors[0].wall, "cream")
        XCTAssertEqual(colors[1].roof, "tile")
        XCTAssertEqual(CaptureFeatures.colors(rgba: pixels), colors)
        XCTAssertTrue(CaptureFeatures.colors(rgba: []).isEmpty)
        // One flat colour still yields a building.
        XCTAssertEqual(CaptureFeatures.colors(rgba: [10, 20, 30, 255, 10, 20, 30, 255]).count, 1)
    }

    func testSizeFollowsTheShareOfTheScreen() {
        XCTAssertEqual(shot(area: 0.02).tier, .s)
        XCTAssertEqual(shot(area: 0.2).tier, .m)
        XCTAssertEqual(shot(area: 1).tier, .l)
        XCTAssertEqual(shot(area: 7).area, 1)
    }

    func testOneCaptureBlendsIntoOneBlueprintByHowMuchEachContentFills() {
        let white = RGB(0.97, 0.97, 0.96), red = RGB(0.9, 0.25, 0.2), green = RGB(0.25, 0.65, 0.35)
        // One content: its kind, the main colour on every floor, the accent on the roof, the door where it was taken.
        XCTAssertEqual(CaptureFeatures.blend(shot([white, red], x: 0.3, area: 0.2)),
                       .init(kind: .workshop, tier: .m, look: Look(wall: "cream", wall2: "cream", roof: "tile", door: 0.3), position: 0.3))
        // A runner-up filling 20% paints the upper floors in the accent and adds its detail; a third filling 10% adds its own.
        let mixed = CaptureFeatures.blend(shot([white, green], [.document: 0.65, .chat: 0.25, .code: 0.1]))
        XCTAssertEqual(mixed.kind, .bookstore)
        XCTAssertEqual(mixed.look, Look(wall: "cream", wall2: "sage", roof: "moss", door: 0.5, ornaments: [.chat, .code]))
        // Less than that leaves no mark, and a third never does without a second.
        XCTAssertEqual(CaptureFeatures.blend(shot([white, green], [.code: 0.7, .chat: 0.15, .table: 0.15])).look,
                       Look(wall: "cream", wall2: "cream", roof: "moss", door: 0.5))
        // Browsers and unlisted apps are no content of their own.
        XCTAssertNil(CaptureFeatures.blend(shot([white, green], [.code: 0.6, .other: 0.4])).look.ornaments)
        // One flat colour roofs the building too.
        XCTAssertEqual(CaptureFeatures.blend(shot([green], x: 1, area: 1, [.other: 1])),
                       .init(kind: .cottage, tier: .l, look: Look(wall: "sage", wall2: "sage", roof: "moss", door: 0.999), position: 1))
    }

    func testWindowsUnderTheSelectionShareIt() {
        // Front to back: a messenger at the top right, an editor on the left, a browser behind both.
        let windows: [(owner: ContentCategory, bounds: CGRect)] = [
            (.chat, CGRect(x: 1100, y: 0, width: 412, height: 400)), (.code, CGRect(x: 0, y: 0, width: 800, height: 982)),
            (.other, CGRect(x: 300, y: 100, width: 1212, height: 800)),
        ]
        let share = { WindowShare.shares(of: $0, in: windows) }
        XCTAssertEqual(share(CGRect(x: 100, y: 100, width: 600, height: 300)), [.code: 1])
        // The editor covers the browser where they overlap.
        XCTAssertEqual(share(CGRect(x: 400, y: 200, width: 300, height: 300)), [.code: 1])
        XCTAssertEqual(share(CGRect(x: 900, y: 500, width: 250, height: 300)), [.other: 1])
        XCTAssertEqual(share(CGRect(x: 500, y: 300, width: 600, height: 300)), [.code: 0.5, .other: 0.5])
        XCTAssertEqual(share(CGRect(x: 1150, y: 50, width: 300, height: 200)), [.chat: 1])
        // Two thirds of this one is bare desktop, which nobody owns.
        XCTAssertEqual(share(CGRect(x: 1000, y: 800, width: 500, height: 300))[.other] ?? 0, 1.0 / 3, accuracy: 0.001)
        XCTAssertTrue(share(CGRect(x: 1000, y: 920, width: 500, height: 60)).isEmpty)
    }

    func testWindowsSettleTheCategoryAndTextDecidesWhereTheyCannot() {
        func settle(_ shares: [ContentCategory: Double], _ shape: TextShape?) -> String {
            let verdict = ContentCategory.settle(shares: shares, shape: shape)
            return "\(verdict.category.rawValue) \(verdict.firm)"
        }
        // 60% of one listed app is enough, whatever the text looks like.
        XCTAssertEqual(settle([.code: 0.6, .other: 0.4], .prose), "code true")
        XCTAssertEqual(settle([.design: 1], nil), "design true")
        // A browser or an unlisted app says nothing about the content: the text does.
        XCTAssertEqual(settle([.other: 1], .code), "code true")
        XCTAssertEqual(settle([.other: 1], .prose), "document true")
        XCTAssertEqual(settle([.other: 1], .table), "table true")
        XCTAssertEqual(settle([.other: 0.7], .chat), "chat true")
        XCTAssertEqual(settle([:], .visual), "media true")
        // So it does where windows mix.
        XCTAssertEqual(settle([.code: 0.46, .other: 0.43, .chat: 0.11], .chat), "chat true")
        // No telling text: the largest share stays, and counts only if it was clear and names a content.
        XCTAssertEqual(settle([.code: 0.46, .other: 0.43], .other), "code false")
        XCTAssertEqual(settle([.code: 0.3, .document: 0.3], nil), "code false")
        XCTAssertEqual(settle([:], .blank), "other false")
        XCTAssertFalse(shot([.other: 1], shape: .other).countsForIdentity)

        // Only a capture the windows left open has its text read.
        XCTAssertFalse(shot([.code: 1]).awaitsText)
        XCTAssertFalse(shot([.chat: 0.6, .code: 0.4]).awaitsText)
        XCTAssertTrue(shot([.other: 1]).awaitsText)
        XCTAssertTrue(shot([.code: 0.5, .chat: 0.5]).awaitsText)
        XCTAssertTrue(shot([:]).awaitsText)
        XCTAssertFalse(shot([.other: 1]).reading(.other).awaitsText)
        XCTAssertEqual(shot([.other: 1]).reading(.table).category, .table)
    }

    func testTheShapeOfTextIsReadFromItsLinesAlone() {
        /// One box per string, top to bottom; `columns` puts that many side by side in each row.
        func lines(_ texts: [String], columns: Int = 1) -> [TextLine] {
            texts.enumerated().map { i, text in
                TextLine(text, x: 0.1 + Double(i % columns) * 0.2, y: 0.05 + Double(i / columns) * 0.05,
                         width: columns == 1 ? 0.6 : 0.1, height: 0.03)
            }
        }
        let screen = TextShape.Pixels(flat: 0.95, bins90: 3), photo = TextShape.Pixels(flat: 0.5, bins90: 60)
        let code = lines(["import Foundation", "func settle(_ shares: [String: Double]) -> String? {", "    let top = shares.max { $0.value < $1.value }",
                          "    guard let top, top.value >= 0.6 else { return nil }", "    return top.key", "}"])
        XCTAssertEqual(TextShape.classify(code, pixels: screen), .code)
        let prose = lines(["마을은 캡처를 할 때마다 조금씩 자라요.", "세 번 캡처하면 자재가 모두 모이고, 목수가 새 건물을 짓기 시작해요.",
                           "Every third capture orders one building for the street."])
        XCTAssertEqual(TextShape.classify(prose, pixels: screen), .prose)
        let table = lines(["품목", "수량", "단가", "합계", "목재", "12", "3,500", "42,000", "벽돌", "240", "150", "36,000", "기와", "96", "420", "40,320",
                           "유리", "8", "6,200", "49,600", "석회", "30", "900", "27,000"], columns: 4)
        XCTAssertEqual(TextShape.classify(table, pixels: screen), .table)
        let chat = lines(["회의 자료 올렸어요", "오후 2:11", "확인했어요, 고마워요", "오후 2:12", "3쪽 표만 다시 봐 주세요", "오후 2:14", "저도 볼게요", "11:02 PM"])
        XCTAssertEqual(TextShape.classify(chat, pixels: screen), .chat)
        let menu = lines(["새 폴더", "이름 바꾸기", "정보 가져오기", "복사", "붙여넣기", "보기 옵션", "정렬 기준", "Open", "Rename", "Duplicate"])
        XCTAssertEqual(TextShape.classify(menu, pixels: screen), .other)
        // Hardly any text: a picture unless the surface is flat.
        XCTAssertEqual(TextShape.classify(lines(["IMG"]), pixels: photo), .visual)
        XCTAssertEqual(TextShape.classify([], pixels: TextShape.Pixels(flat: 1, bins90: 1)), .blank)
        // The same lines always give the same shape.
        XCTAssertEqual(TextShape.classify(code, pixels: screen), .code)

        // Flatness: one colour is flat; a checkerboard of two far colours is not.
        let plain = TextShape.Pixels(rgba: [UInt8](repeating: 200, count: 8 * 8 * 4), width: 8)
        XCTAssertEqual(plain.flat, 1)
        XCTAssertEqual(plain.bins90, 1)
        let checks = TextShape.Pixels(rgba: (0..<64).flatMap { i -> [UInt8] in (i / 8 + i % 8) % 2 == 0 ? [0, 0, 0, 255] : [255, 255, 255, 255] }, width: 8)
        XCTAssertEqual(checks.flat, 0)
        XCTAssertEqual(checks.bins90, 2)
    }

    func testOnlySettledCapturesCountTowardsWhatTheTownIsKnownFor() throws {
        var town = TownState(key: TownState.demoKey, now: noon)
        // Unlisted apps and captures nothing settled build, but do not count.
        town.simulateCaptures(shots(3) + Array(repeating: shot(area: 0.03, [.code: 0.5], shape: .other), count: 3), at: noon)
        XCTAssertEqual(town.buildings.map(\.design.kind), [.cottage, .cottage, .cottage, .workshop, .workshop, .workshop])
        XCTAssertTrue(town.perKind.isEmpty)
        XCTAssertNil(town.leadingKind)
        // Three of nine is under 40%: no one content leads.
        town.simulateCaptures(shots(3, .code) + shots(3, .table) + shots(3, .document), at: noon)
        XCTAssertEqual(town.perKind, [.workshop: 3, .warehouse: 3, .bookstore: 3])
        XCTAssertNil(town.leadingKind)
        // Four of ten is enough, and survives a relaunch.
        town.simulateCaptures(shots(1, .document), at: noon)
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.leadingKind, .bookstore)
    }

    func testEveryCaptureOrdersItsBuildingAtOnceAndWorkStartsWhenItsPictureArrives() throws {
        let engine = PixelEngine()
        var town = TownState(key: TownState.demoKey, now: noon)
        town.record(.material, at: noon)
        let run = town.capture(shot([RGB(0.12, 0.13, 0.15), RGB(0.9, 0.25, 0.2)], x: 0.9, area: 0.6), at: noon, arrivingAfter: 0.42, timedBy: engine)
        // The picture is carried to the lot above the desktop: the engine draws no flight, only the pile on arrival.
        XCTAssertEqual(run.target, 0)
        XCTAssertTrue(run.quiet)
        XCTAssertEqual(run.start.timeIntervalSince(noon), 0.42 - engine.handoff(.workshop, count: run.count), accuracy: 1e-6)
        let first = try XCTUnwrap(town.buildings.first)
        XCTAssertEqual(first.design.kind, .workshop)
        XCTAssertEqual(first.design.size, "L")
        XCTAssertEqual(first.design.look, Look(wall: "pale", wall2: "pale", roof: "tile", door: 0.9))
        XCTAssertEqual(first.start, noon + 0.42)
        XCTAssertNil(first.pending)
        XCTAssertEqual(town.accepted, 1)
        XCTAssertEqual(town.perKind, [.workshop: 1])
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(town.buildings, [first])
        // Nothing of it is in the air before it arrives; the pile is on the lot afterwards.
        let flying = engine.frame(town, deliveries: [run], at: noon + 0.2, width: 512, height: 320, dusk: false, reduceMotion: false)
        XCTAssertTrue(flying.pixels == engine.frame(town, at: noon + 0.2, width: 512, height: 320, dusk: false, reduceMotion: false).pixels)
        let landed = engine.frame(town, deliveries: [run], at: noon + 0.42, width: 512, height: 320, dusk: false, reduceMotion: false)
        XCTAssertFalse(landed.pixels == engine.frame(town, at: noon + 0.42, width: 512, height: 320, dusk: false, reduceMotion: false).pixels)
        let site = try XCTUnwrap(engine.landing(lot: first.lot))
        XCTAssertTrue((0..<512).contains(site.x) && (0..<320).contains(site.y))
        XCTAssertNil(engine.landing(lot: 99))

        // Unlisted apps build cottages, sized by the capture rather than by the seed.
        town.simulateCaptures(shots(3), at: noon + 30)
        XCTAssertEqual(town.buildings.dropFirst().map(\.design.kind), [.cottage, .cottage, .cottage])
        XCTAssertEqual(town.buildings[1].design.size, "S")
        town.simulateCaptures(shots(100, .media), at: noon + 40)
        // The town takes 100 buildings; captures beyond that are counted and build nothing.
        XCTAssertEqual(town.accepted, 104)
        XCTAssertEqual(town.buildings.count, 100)
        town.advance(to: noon + 86400)
        XCTAssertEqual(town.built, 100)
    }

    func testTextReadDuringConstructionCorrectsTheBuildingButNeverAFinishedOne() throws {
        let engine = PixelEngine()
        func sprite(_ town: TownState, _ serial: Int) -> [UInt32] {
            _ = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return engine.isolatedSprite(serial: serial).pixels
        }
        var town = TownState(key: TownState.demoKey, now: noon)
        // A cottage, then a browser capture: with one worker the second starts when the first is finished.
        let browser = shot([RGB(0.97, 0.97, 0.96), RGB(0.9, 0.25, 0.2)], x: 0.4, area: 0.2, [.other: 1])
        town.simulateCaptures(shots(1) + [browser], at: noon)
        XCTAssertEqual(town.buildings[1].design.kind, .cottage)
        XCTAssertEqual(town.buildings[1].pending, true)
        XCTAssertTrue(town.perKind.isEmpty)
        town.advance(to: noon + 70)
        XCTAssertTrue(town.buildings[0].done)
        let lines = engine.lines(town).map(\.line), neighbour = sprite(town, 1), draft = town.buildings[1].design
        var unread = town

        // Its text turns out to be code: the building going up becomes a workshop and now counts.
        town.settle(serial: 2, as: browser.reading(.code), at: noon + 70)
        XCTAssertEqual(town.buildings[1].design.kind, .workshop)
        XCTAssertEqual(town.buildings[1].design.size, "M")
        XCTAssertEqual(town.buildings[1].design.look, draft.look)
        XCTAssertEqual(town.buildings[1].draft, .init(design: draft, until: noon + 70))
        XCTAssertEqual(town.buildings[1].end, noon + 60 + 240)
        XCTAssertEqual(town.perKind, [.workshop: 1])
        town = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        // The street keeps its lots, and the neighbour finished beside the draft looks as it did.
        XCTAssertEqual(engine.lines(town).map(\.line), lines)
        XCTAssertEqual(sprite(town, 1), neighbour)
        town.advance(to: noon + 400)
        XCTAssertTrue(town.buildings[1].done)
        XCTAssertEqual(sprite(town, 1), neighbour)
        let finished = town.buildings[1], picture = sprite(town, 2)
        // It stands as the workshop it became, not as the cottage it was started as.
        unread.advance(to: noon + 400)
        XCTAssertTrue(picture != sprite(unread, 2))

        // Settled once: a second reading changes nothing.
        town.settle(serial: 2, as: browser.reading(.chat), at: noon + 401)
        XCTAssertEqual(town.buildings[1], finished)
        XCTAssertEqual(town.perKind, [.workshop: 1])
        // Text that arrives after the building is finished counts, and leaves the building alone.
        town.simulateCaptures([browser], at: noon + 410)
        town.advance(to: noon + 500)
        let cottage = town.buildings[2]
        XCTAssertTrue(cottage.done)
        town.settle(serial: 3, as: browser.reading(.prose), at: noon + 500)
        XCTAssertEqual(town.buildings[2].design, cottage.design)
        XCTAssertNil(town.buildings[2].draft)
        XCTAssertEqual(town.perKind, [.workshop: 1, .bookstore: 1])
        XCTAssertEqual(sprite(town, 2), picture)
        // A reading that confirms the guess leaves no draft behind.
        let mixed: [ContentCategory: Double] = [.code: 0.5, .chat: 0.1]
        town.simulateCaptures([shot(mixed)], at: noon + 510)
        town.settle(serial: 4, as: shot(mixed, shape: .other), at: noon + 511)
        XCTAssertNil(town.buildings[3].draft)
        XCTAssertNil(town.buildings[3].pending)
    }

    func testTownsSavedBeforeCapturesKeepTheirBuildings() throws {
        // 0.3 format: cleanup tallies, a material left on the tray, a building without a look.
        let old = """
        {"key":"c3Byb3V0LWRlbW8ta2V5IQ==","accepted":7,"clock":800,"perKind":["bookstore",4],"tierBuckets":["bookstore",[0,0,0,0]],
         "retiredByKind":["bookstore",4],"parcels":[{"number":7,"kind":"bookstore","arrival":700}],"population":1,"built":2,
         "buildings":[{"serial":1,"design":{"kind":"cottage","tier":0,"seed":123456},"lot":0,"ordered":530,"start":530,"end":590,"worker":0,"done":true},
                      {"serial":2,"design":{"kind":"cottage","tier":0,"seed":654321},"lot":1,"ordered":730,"start":730,"end":790,"worker":0,"done":true}]}
        """
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("town-\(UUID()).json")
        try Data(old.utf8).write(to: url)
        var town = try XCTUnwrap(TownState.load(from: url))
        try FileManager.default.removeItem(at: url)
        let before = town.buildings
        XCTAssertNil(before[0].design.look)
        // Trash-era tallies counted trashed files, so captures start counting from zero.
        XCTAssertEqual(town.accepted, 0)
        XCTAssertEqual(town.perKind, [:])
        XCTAssertNil(town.leadingKind)
        // The next capture builds on the next lot. The material left on the tray is not carried over.
        town.simulateCaptures([shot([RGB(0.25, 0.65, 0.35)], x: 0.7, [.design: 1])], at: town.clock + 10)
        let restored = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(town))
        XCTAssertEqual(restored.buildings, town.buildings)
        XCTAssertEqual(restored.buildings.prefix(2).map(\.design), before.map(\.design))
        XCTAssertEqual(restored.buildings.map(\.lot), [0, 1, 2])
        XCTAssertEqual(restored.buildings[2].design.kind, .designOffice)
        XCTAssertEqual(restored.buildings[2].design.look, Look(wall: "sage", wall2: "sage", roof: "moss", door: 0.7))
        XCTAssertEqual(restored.accepted, 1)
        XCTAssertEqual(restored.perKind, [.designOffice: 1])
        XCTAssertFalse(String(decoding: try JSONEncoder().encode(town), as: UTF8.self).contains("parcels"))
        // Looks saved by earlier builds still read.
        let look = try JSONDecoder().decode(Look.self, from: Data(#"{"wall":"sage","roof":"moss","door":0.7,"ornament":"code"}"#.utf8))
        XCTAssertEqual(look, Look(wall: "sage", roof: "moss", door: 0.7))
    }

    func testCapturePositionChoosesAmongClearedLots() {
        var town = TownState(key: TownState.demoKey, now: noon)
        for _ in 0..<3 { town.order(.cottage, .s) }
        var now = noon + 600
        town.advance(to: now)
        XCTAssertTrue(town.demolish(serial: 1, at: now))
        XCTAssertTrue(town.demolish(serial: 3, at: now))
        now += 10
        // Right side of the screen: the later of the two cleared lots. Then only the first is left.
        town.simulateCaptures([shot(x: 0.9)], at: now)
        XCTAssertEqual(town.buildings.last?.lot, 2)
        town.simulateCaptures([shot(x: 0.9)], at: now)
        XCTAssertEqual(town.buildings.last?.lot, 0)
        // No cleared lot: the next one on the street, wherever the capture was.
        town.simulateCaptures([shot(x: 0.1)], at: now)
        XCTAssertEqual(town.buildings.last?.lot, 3)
    }

    func testLookRepaintsTheBuildingWithoutMovingTheStreet() {
        let engine = PixelEngine()
        func town(_ colors: [RGB], also other: ContentCategory? = nil) -> TownState {
            var town = TownState(key: TownState.demoKey, now: noon)
            var shares: [ContentCategory: Double] = [.table: 0.65]
            if let other { shares[other] = 0.3 }
            town.simulateCaptures([shot(colors, area: 0.6, shares), shot(colors, area: 0.3, [.document: 1])], at: noon)
            town.advance(to: noon + 3600)
            return town
        }
        let red = town([RGB(0.9, 0.25, 0.2)]), green = town([RGB(0.25, 0.65, 0.35)])
        XCTAssertEqual(red.buildings.map(\.design.seed), green.buildings.map(\.design.seed))
        XCTAssertEqual(engine.lines(red).map(\.line), engine.lines(green).map(\.line))
        func sprite(_ town: TownState) -> [UInt32] {
            _ = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true)
            return engine.isolatedSprite(serial: 1).pixels
        }
        let a = sprite(red), b = sprite(green)
        XCTAssertNotEqual(a, b)
        // Same silhouette: the look changes colours only.
        let sky = a[0]
        XCTAssertEqual(a.map { $0 == sky }, b.map { $0 == sky })
        XCTAssertEqual(sprite(red), a)
        // The details of other contents are drawn too. One the seed had already drawn changes nothing, so not all differ.
        let drawn = [ContentCategory.code, .document, .chat, .design, .media].map { sprite(town([RGB(0.9, 0.25, 0.2)], also: $0)) }
        XCTAssertGreaterThan(Set(drawn + [a]).count, 2)
    }
}

final class HotkeyStoreTests: XCTestCase {
    private let suite = "sprout-tests-\(UUID().uuidString)"
    private lazy var defaults = UserDefaults(suiteName: suite)!

    override func tearDown() { defaults.removePersistentDomain(forName: suite) }

    func testDefaultsAreDistinctAndShownWithModifierSymbols() {
        let store = HotkeyStore(defaults: defaults)
        let all = CaptureAction.allCases.compactMap { store.shortcut(for: $0) }
        XCTAssertEqual(all.count, CaptureAction.allCases.count)
        XCTAssertEqual(Set(all.map(\.display)).count, all.count)
        XCTAssertEqual(store.shortcut(for: .area)?.display, "⌃⌥⌘4")
        XCTAssertEqual(Shortcut(carbonKeyCode: kVK_ANSI_1, carbonModifiers: cmdKey | shiftKey).display, "⇧⌘1")
    }

    func testRecordedClearedAndDuplicateShortcuts() {
        let store = HotkeyStore(defaults: defaults)
        let custom = Shortcut(carbonKeyCode: kVK_ANSI_4, carbonModifiers: cmdKey | shiftKey)
        XCTAssertTrue(store.set(custom, for: .area))
        XCTAssertEqual(HotkeyStore(defaults: defaults).shortcut(for: .area), custom)
        // Another action can't take the same combination, and keeps what it had.
        XCTAssertFalse(store.set(custom, for: .window))
        XCTAssertEqual(store.shortcut(for: .window), CaptureAction.window.defaultShortcut)
        // Re-recording the same combination on its own action is fine.
        XCTAssertTrue(store.set(custom, for: .area))
        // Cleared stays cleared after a relaunch instead of falling back to the default.
        XCTAssertTrue(store.set(nil, for: .area))
        XCTAssertNil(HotkeyStore(defaults: defaults).shortcut(for: .area))
        XCTAssertTrue(store.set(custom, for: .window))
        XCTAssertEqual(store.shortcut(for: .window)?.display, "⇧⌘4")
        // Stored the way the study found it: Carbon key code and modifier mask.
        let saved = try? JSONSerialization.jsonObject(with: Data((defaults.string(forKey: "hotkey.window") ?? "").utf8)) as? [String: Int]
        XCTAssertEqual(saved, ["carbonKeyCode": kVK_ANSI_4, "carbonModifiers": cmdKey | shiftKey])
    }

    func testRecorderNeedsAModifierUnlessItIsAFunctionKey() {
        func event(_ code: Int, _ flags: NSEvent.ModifierFlags) -> NSEvent {
            NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: flags, timestamp: 0, windowNumber: 0, context: nil,
                             characters: "", charactersIgnoringModifiers: "", isARepeat: false, keyCode: UInt16(code))!
        }
        XCTAssertNil(Shortcut(event: event(kVK_ANSI_A, [])))
        XCTAssertNil(Shortcut(event: event(kVK_ANSI_A, .shift)))
        XCTAssertEqual(Shortcut(event: event(kVK_ANSI_O, [.control, .option, .command]))?.display, "⌃⌥⌘O")
        XCTAssertEqual(Shortcut(event: event(kVK_F6, []))?.display, "F6")
    }
}

@MainActor
final class CaptureToolTests: XCTestCase {
    private func image(_ width: Int, _ height: Int, paint: (CGContext) -> Void = { _ in }) -> CGImage {
        let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.setFillColor(.white)
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        paint(ctx)
        return ctx.makeImage()!
    }

    /// RGB at (x, y) measured from the top-left.
    private func pixel(_ image: CGImage, _ x: Int, _ y: Int) -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: image.width * image.height * 4)
        bytes.withUnsafeMutableBytes { buffer in
            CGContext(data: buffer.baseAddress, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: image.width * 4,
                      space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
                .draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        }
        return Array(bytes[(y * image.width + x) * 4..<(y * image.width + x) * 4 + 3])
    }

    func testMarksAreBurntInWhereTheyWereDrawn() throws {
        let red = CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1)
        var sketch = Sketch(image: image(200, 120), scale: 2)
        XCTAssertTrue(sketch.flattened() === sketch.image)
        sketch.marks = [
            Mark(shape: .rectangle, start: CGPoint(x: 20, y: 10), end: CGPoint(x: 80, y: 50), color: red),
            Mark(shape: .arrow, start: CGPoint(x: 100, y: 100), end: CGPoint(x: 180, y: 100), color: red),
            Mark(shape: .highlight, start: CGPoint(x: 120, y: 10), end: CGPoint(x: 180, y: 40), color: CGColor(srgbRed: 1, green: 1, blue: 0, alpha: 1)),
            Mark(shape: .text("가"), start: CGPoint(x: 20, y: 70), end: CGPoint(x: 20, y: 70), color: red),
        ]
        let flat = try XCTUnwrap(sketch.flattened())
        XCTAssertEqual([flat.width, flat.height], [200, 120])
        XCTAssertEqual(pixel(flat, 20, 30), [255, 0, 0]) // left edge of the rectangle, 30 px from the top
        XCTAssertEqual(pixel(flat, 50, 30), [255, 255, 255]) // its inside stays clear
        XCTAssertEqual(pixel(flat, 140, 100), [255, 0, 0]) // arrow shaft
        XCTAssertEqual(pixel(flat, 150, 25)[0], 255) // highlight tints yellow: red stays, blue drops
        XCTAssertLessThan(pixel(flat, 150, 25)[2], 200)
        XCTAssertEqual(pixel(flat, 195, 115), [255, 255, 255])
        // Text leaves ink near where it was placed.
        XCTAssertTrue((20..<40).contains { x in (70..<90).contains { y in pixel(flat, x, y) != [255, 255, 255] } })
    }

    func testMosaicHidesDetailAndCropKeepsTheMarks() throws {
        // One-pixel black and white stripes: unreadable once pixelated.
        let striped = image(200, 120) { ctx in
            ctx.setFillColor(.black)
            for x in stride(from: 0, to: 200, by: 2) { ctx.fill(CGRect(x: x, y: 0, width: 1, height: 120)) }
        }
        var sketch = Sketch(image: striped, scale: 1)
        sketch.marks = [Mark(shape: .pixelate, start: CGPoint(x: 40, y: 20), end: CGPoint(x: 160, y: 100), color: .black)]
        let flat = try XCTUnwrap(sketch.flattened())
        let inside = pixel(flat, 100, 60)
        XCTAssertTrue(inside[0] > 60 && inside[0] < 200, "\(inside)")
        XCTAssertEqual(pixel(flat, 100, 61), inside)
        XCTAssertEqual(pixel(flat, 10, 60), pixel(striped, 10, 60))
        XCTAssertNotEqual(pixel(flat, 10, 60), pixel(flat, 11, 60))

        let cut = try XCTUnwrap(sketch.cropped(to: CGRect(x: 30, y: 10, width: 100, height: 50)))
        XCTAssertEqual([cut.image.width, cut.image.height], [100, 50])
        XCTAssertTrue(cut.marks.isEmpty)
        XCTAssertEqual(pixel(cut.image, 70, 50 - 1), pixel(flat, 100, 59))
        XCTAssertNil(sketch.cropped(to: CGRect(x: 500, y: 500, width: 20, height: 20)))
    }

    func testEditorUndoesMarksAndCrops() {
        let model = EditorModel(Sketch(image: image(200, 120), scale: 2), save: { _ in "" }, pin: { _ in })
        XCTAssertFalse(model.canUndo)
        model.add(Mark(shape: .rectangle, start: .zero, end: CGPoint(x: 50, y: 50), color: .black))
        model.crop(to: CGRect(x: 0, y: 0, width: 100, height: 60))
        XCTAssertEqual(model.sketch.image.width, 100)
        model.crop(to: CGRect(x: 900, y: 900, width: 10, height: 10))
        model.undo()
        XCTAssertEqual([model.sketch.image.width, model.sketch.marks.count], [200, 1])
        model.undo()
        XCTAssertTrue(model.sketch.marks.isEmpty)
        XCTAssertFalse(model.canUndo)
    }

    func testFrozenCaptureSurvivesTemporaryFileRemoval() throws {
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(UUID().uuidString).png")
        defer { try? FileManager.default.removeItem(at: file) }
        try XCTUnwrap(image(400, 200).png).write(to: file)
        let frozen = try XCTUnwrap(CGImage.load(file))
        try FileManager.default.removeItem(at: file)

        let view = OverlayView(image: frozen, mode: .area, candidates: []) { _ in }
        view.frame = CGRect(x: 0, y: 0, width: 200, height: 100)
        let cut = try XCTUnwrap(view.crop(CGRect(x: 50, y: 60, width: 100, height: 30)))
        XCTAssertEqual(pixel(cut, 10, 10), [255, 255, 255])
    }

    func testOverlaySelectionMapsToPixelsAndScreenShare() throws {
        let view = OverlayView(image: image(400, 200), mode: .area, candidates: []) { _ in }
        view.frame = CGRect(x: 0, y: 0, width: 200, height: 100)
        // AppKit rectangle 60 pt above the bottom edge: 10 pt below the top.
        let rect = CGRect(x: 50, y: 60, width: 100, height: 30)
        XCTAssertEqual(view.normalized(rect), CGRect(x: 0.25, y: 0.1, width: 0.5, height: 0.3))
        let cut = try XCTUnwrap(view.crop(rect))
        XCTAssertEqual([cut.width, cut.height], [200, 60])
        XCTAssertEqual(OverlayView.rect(from: CGPoint(x: 50, y: 50), to: CGPoint(x: 20, y: 90), square: false),
                       CGRect(x: 20, y: 50, width: 30, height: 40))
        XCTAssertEqual(OverlayView.rect(from: CGPoint(x: 50, y: 50), to: CGPoint(x: 20, y: 90), square: true),
                       CGRect(x: 10, y: 50, width: 40, height: 40))
    }

    func testHistoryKeepsOnlyTheNewestCaptures() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID().uuidString)")
        let suite = "sprout-tests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defer {
            try? FileManager.default.removeItem(at: dir)
            defaults.removePersistentDomain(forName: suite)
        }
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        for stamp in [5, 30, 100, 7] { try Data().write(to: dir.appendingPathComponent("capture-\(stamp).png")) }
        try Data().write(to: dir.appendingPathComponent("notes.txt"))
        try CaptureHistory.prune(dir, keep: 2)
        XCTAssertEqual(CaptureHistory.captures(in: dir).map(\.lastPathComponent), ["capture-100.png", "capture-30.png"])
        XCTAssertTrue(FileManager.default.fileExists(atPath: dir.appendingPathComponent("notes.txt").path))

        let history = CaptureHistory(directory: dir, defaults: defaults)
        XCTAssertEqual(history.cap, 10)
        history.cap = 1
        XCTAssertEqual(history.items.map(\.lastPathComponent), ["capture-100.png"])
        history.add(image(8, 8))
        XCTAssertEqual(history.items.count, 1)
        XCTAssertNotEqual(history.items.first?.lastPathComponent, "capture-100.png")
        XCTAssertNotNil(history.items.first.flatMap(CGImage.load))
        // Zero keeps nothing at all.
        history.cap = 0
        history.add(image(8, 8))
        XCTAssertTrue(history.items.isEmpty)
    }

    func testSavingWritesIntoTheChosenFolderWithoutReplacing() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID().uuidString)")
        let suite = "sprout-tests-\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suite)!
        defer {
            try? FileManager.default.removeItem(at: dir)
            defaults.removePersistentDomain(forName: suite)
        }
        let capture = CaptureController(support: dir.appendingPathComponent("support"), defaults: defaults, permission: { false })
        XCTAssertFalse(capture.permitted)
        XCTAssertTrue(capture.showEditor)
        XCTAssertFalse(capture.autoCopy || capture.autoSave)
        // Every capture becomes a building unless automatic adding is switched off.
        XCTAssertTrue(capture.autoAdd)
        XCTAssertEqual(capture.effect, .direct)
        capture.autoAdd = false
        capture.effect = .vortex
        XCTAssertFalse(capture.autoAdd)
        XCTAssertEqual(SuckEffect(rawValue: defaults.string(forKey: "captureSuckEffect") ?? ""), .vortex)
        // Automatic saving never opens a panel: without a folder it only says so.
        XCTAssertEqual(capture.save(image(8, 8), askingForFolder: false), "저장할 폴더를 캡처 탭에서 골라 주세요")
        let folder = dir.appendingPathComponent("shots")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        capture.folder = folder
        XCTAssertTrue(capture.save(image(8, 8), askingForFolder: false).hasSuffix("저장"))
        XCTAssertTrue(capture.save(image(8, 8), askingForFolder: false).hasSuffix("저장"))
        let files = try FileManager.default.contentsOfDirectory(atPath: folder.path)
        XCTAssertEqual(files.count, 2)
        XCTAssertTrue(files.allSatisfy { $0.hasPrefix("Sprout ") && $0.hasSuffix(".png") })
    }

    func testEveryEffectCarriesThePictureFromWhereItWasToTheSite() {
        let from = CGRect(x: 300, y: 400, width: 480, height: 300), to = CGPoint(x: 120, y: 90)
        func isPicture(_ sprite: SuckSprite) -> Bool {
            if case .picture = sprite.shape { return true }
            return false
        }
        for effect in SuckEffect.allCases {
            // At the start the picture is where it was, whole and opaque, and nothing else shows.
            let start = effect.sprites(at: 0, from: from, to: to)
            let cover = start.filter { isPicture($0) && $0.opacity == 1 }.reduce(CGRect.null) {
                $0.union(CGRect(x: $1.center.x - $1.size.width / 2, y: $1.center.y - $1.size.height / 2, width: $1.size.width, height: $1.size.height))
            }
            XCTAssertEqual(cover.midX, from.midX, accuracy: 1, effect.rawValue)
            XCTAssertEqual(cover.midY, from.midY, accuracy: 1, effect.rawValue)
            XCTAssertEqual(cover.width, from.width, accuracy: 2, effect.rawValue)
            XCTAssertEqual(cover.height, from.height, accuracy: 2, effect.rawValue)
            XCTAssertTrue(start.allSatisfy { isPicture($0) || $0.opacity < 0.001 }, effect.rawValue)
            // The overlay keeps one layer per sprite, so their number never changes.
            XCTAssertEqual(effect.sprites(at: effect.duration / 2, from: from, to: to).count, start.count, effect.rawValue)
            // On arrival whatever is left of the picture is at the site, and a star marks it for a moment.
            for sprite in effect.sprites(at: effect.duration, from: from, to: to) where isPicture(sprite) && sprite.opacity > 0.05 {
                XCTAssertLessThan(hypot(sprite.center.x - to.x, sprite.center.y - to.y), 2, effect.rawValue)
            }
            let star = effect.sprites(at: effect.duration + 0.1, from: from, to: to).first { $0.shape == .star }
            XCTAssertEqual(star?.center, to)
            XCTAssertGreaterThan(star?.opacity ?? 0, 0.3)
            XCTAssertTrue(effect.sprites(at: effect.duration + SuckEffect.sparkle + 0.01, from: from, to: to).allSatisfy { $0.opacity < 0.001 }, effect.rawValue)
        }
        // Only the straight pull stays within half a second.
        XCTAssertEqual(SuckEffect.allCases.filter { $0.duration <= 0.5 }, [.direct])
        // With Reduce Motion the picture fades where it is.
        XCTAssertEqual(SuckEffect.fading(at: 0, from: from), [SuckSprite(shape: .picture(SuckEffect.whole, coarse: false), center: CGPoint(x: 540, y: 550), size: from.size)])
        XCTAssertEqual(SuckEffect.fading(at: SuckEffect.fade, from: from)[0].opacity, 0)
        XCTAssertEqual(SuckEffect.fading(at: SuckEffect.fade, from: from)[0].center, CGPoint(x: 540, y: 550))
    }

    func testTheOverlayAnimatesOneLayerPerSprite() throws {
        let picture = image(160, 100), from = CGRect(x: 300, y: 400, width: 480, height: 300), to = CGPoint(x: 120, y: 90)
        let mosaic = try XCTUnwrap(picture.mosaic(columns: 16))
        XCTAssertEqual([mosaic.width, mosaic.height], [16, 10])
        let columns = ProcessInfo.processInfo.isLowPowerModeEnabled ? 10 : 16
        for effect in SuckEffect.allCases {
            let stage = try XCTUnwrap(SuckOverlay.stage(picture, from: from, to: to, effect: effect, reduceMotion: false))
            XCTAssertEqual(stage.seconds, effect.duration + SuckEffect.sparkle, accuracy: 1e-9)
            let layers = stage.layer.sublayers ?? []
            XCTAssertEqual(layers.count, effect.sprites(at: 0, from: from, to: to, columns: columns).count, effect.rawValue)
            XCTAssertTrue(layers.allSatisfy { $0.animation(forKey: "position") != nil && $0.animation(forKey: "transform") != nil
                && $0.animation(forKey: "opacity") != nil }, effect.rawValue)
            // When the animation is over nothing is left on screen.
            XCTAssertTrue(layers.allSatisfy { $0.opacity < 0.001 }, effect.rawValue)
        }
        let still = try XCTUnwrap(SuckOverlay.stage(picture, from: from, to: to, effect: .vortex, reduceMotion: true))
        XCTAssertEqual(still.seconds, SuckEffect.fade)
        XCTAssertEqual(still.layer.sublayers?.count, 1)
        XCTAssertEqual(still.layer.sublayers?.first?.position, CGPoint(x: 540, y: 550))
    }

    func testSharingHandsOverThePictureAsEditedAndLeavesTheEditorOpen() throws {
        _ = NSApplication.shared
        var added = 0
        let window = EditorWindow(Sketch(image: image(200, 120), scale: 2), adding: .always, save: { _ in "" }, pin: { _ in }) { _, _ in added += 1 }
        window.model.add(Mark(shape: .rectangle, start: CGPoint(x: 20, y: 10), end: CGPoint(x: 80, y: 50), color: CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 1)))
        let shared = try XCTUnwrap(window.model.shared)
        // In points, so it arrives at the size it had on screen; the marks are burnt in.
        XCTAssertEqual(shared.size, CGSize(width: 100, height: 60))
        let picture = try XCTUnwrap(shared.cgImage(forProposedRect: nil, context: nil, hints: nil))
        XCTAssertEqual([picture.width, picture.height], [200, 120])
        XCTAssertEqual(pixel(picture, 20, 30), [255, 0, 0])
        // Not on screen there is nothing to anchor the sheet to, and nothing happens. The capture is not added.
        window.model.canvas = nil
        window.model.share()
        XCTAssertEqual(added, 0)
    }

    func testClosingTheEditorDecidesWhetherTheCaptureBecomesABuilding() {
        _ = NSApplication.shared
        var added = 0
        func window(_ adding: EditorModel.Adding) -> EditorWindow {
            EditorWindow(Sketch(image: image(200, 120), scale: 2), adding: adding, save: { _ in "" }, pin: { _ in }) { picture, _ in
                added += 1
                XCTAssertEqual(picture.width, 200)
            }
        }
        // The close button and Esc leave without adding; the button adds, once.
        let closed = window(.button)
        XCTAssertFalse(closed.windowShouldClose(closed))
        XCTAssertEqual(added, 0)
        let asked = window(.button)
        asked.model.leave(true)
        asked.model.leave(true)
        XCTAssertEqual(added, 1)
        // With automatic adding every way out adds.
        let automatic = window(.always)
        XCTAssertFalse(automatic.windowShouldClose(automatic))
        XCTAssertEqual(added, 2)
        // A capture reopened from the history was offered to the town once already.
        let reopened = window(.never)
        reopened.model.leave(true)
        XCTAssertFalse(reopened.windowShouldClose(reopened))
        XCTAssertEqual(added, 2)
    }
}
