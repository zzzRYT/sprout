import AppKit
import SwiftUI
import XCTest
@testable import SproutMac
@testable import SproutTown

private let epoch = Date(timeIntervalSince1970: 1_800_000_000)

private func town(_ houses: Int) -> TownState {
    var town = TownState(key: TownState.demoKey, now: epoch)
    for _ in 0..<houses { town.order(.cottage, .s) }
    town.advance(to: epoch + 86400)
    return town
}

final class LaneTests: XCTestCase {
    func testLegacyLogsSurviveMidnightAndAreSpentOnlyOnce() throws {
        var state = town(0)
        state.record(.material, at: epoch)
        state.stock = nil
        let data = try JSONEncoder().encode(state)
        state = try JSONDecoder().decode(TownState.self, from: data)
        state.record(nil, at: epoch + 86400)
        XCTAssertEqual(state.materials, 1)
        state.capture(shots(1), at: state.clock)
        let restored = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(state))
        XCTAssertEqual(restored.materials, 0)
        XCTAssertEqual(restored.buildings.count, 1)
    }

    func testCaptureSpendsOnlyAvailableLogs() throws {
        var state = town(0)
        let engine = PixelEngine()
        XCTAssertNil(state.capture(shots(1)[0], at: state.clock, arrivingAfter: 0, timedBy: engine).target)
        XCTAssertTrue(state.buildings.isEmpty)
        state.record(.material, at: epoch)
        state.capture(shots(2), at: state.clock)
        XCTAssertEqual(state.buildings.count, 1)
        XCTAssertEqual(state.accepted, 3)
        XCTAssertEqual(state.journal?.materials, 1)
        XCTAssertEqual(state.materials, 0)
        state.record(.material, at: epoch)
        state.record(nil, at: epoch + 86400)
        let restored = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(state))
        XCTAssertEqual(restored.materials, 1)
        XCTAssertEqual(restored.journal?.materials, 0)
    }

    func testAddressesNeverOverlapAndNoRouteCrossesOne() throws {
        let context = try XCTUnwrap(PixelEngine().engine.context)
        let result = context.evaluateScript("""
        (() => {
          const { lines, lots, landscape } = Lanes, bad = [];
          const all = lots.map(lot => {
            const l = lines[lot.line], a = [lot.x, lot.x + lot.width], b = [l.S - 16, l.S];
            return l.front === 'px' ? [...b, ...a] : [...a, ...b];
          });
          all.forEach((a, n) => all.forEach((b, m) => {
            if (n < m && a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]) bad.push(`lots ${n} and ${m}`);
          }));
          const check = (sc, boxes, name) => sc.routes.forEach((route, r) => route.forEach(([x, y], k) => {
            const [X, Y] = route[(k + 1) % route.length];
            for (let u = 0; u <= 1; u += .02) {
              const p = x + u * (X - x), q = y + u * (Y - y);
              if (boxes.some(b => p > b[0] && p < b[1] && q > b[2] && q < b[3])) bad.push(`${name}: route ${r}`);
            }
          }));
          const open = new Set(lines.map(l => l.id)), W = \(PixelEngine.width), H = \(PixelEngine.height);
          const size = { W, H, canvas: [W, H], time: 'day', townSeed: 1 };
          // The whole town fits the least canvas, and nearly fills it across.
          const across = all.map(([x0, x1, y0, y1]) => 2 * Math.max(x1 - y0, y1 - x0));
          const low = landscape(size, [], open).oy + Math.max(...all.map(b => b[1] + b[3]));
          if (Math.max(...across) > W / 2 || Math.max(...across) < W * .45 || low > H || low < H * .9) bad.push('canvas');
          check(landscape(size, [], open), all, 'houses');
          for (const [type, { w, d }] of Object.entries(PixelGen.LANDMARKS)) lines.forEach((l, n) => {
            const large = d > 30;
            if (!l.wide || l.row || l.full !== large) return;
            const x = l.start + (48 - w) / 2, S = large ? lines[n + 1].S : l.S;
            const box = l.front === 'px' ? [S - d, S, x, x + w] : [x, x + w, S - d, S];
            check(landscape(size, [{ type, lines: large ? [n, n + 1] : [n] }], open), [box], type + ' on ' + n);
          });
          return JSON.stringify([lots.length, bad]);
        })()
        """)
        XCTAssertEqual(result?.toString(), "[\(LanePlan.lots),[]]")
    }

    /// As the town opens, no tree, brook or track gets in the way of a street or of an address yet to come, and the woods stay put.
    func testTheCountryKeepsClearOfTheTown() throws {
        let context = try XCTUnwrap(PixelEngine().engine.context)
        let result = context.evaluateScript("""
        (() => {
          const { lines, landscape } = Lanes, bad = [];
          // Which blocks have a house once the town has this many, at the sizes a town of that many is drawn in.
          const opened = houses => new Set(lines.filter(l => l.first < houses).map(l => l.id));
          for (const [W, H, canvas, stages] of [[605, 393, [500, 385], [1, 12, 21]], [756, 491, [748, 484], [42, 70, 999]], [1290, 540, [600, 440], [22, 41]]]) {
            const ids = [...opened(stages[stages.length - 1])];
            let before;
            for (const n of stages) {
              const open = opened(n), sc = landscape({ W, H, canvas, time: 'day', townSeed: 7 }, [], open), { mask, reach } = sc.brook;
              const on = (x, y) => { const px = Math.round(2 * (x - y) + sc.ox); return px < 0 || px >= W ? 0 : mask[Math.round(x + y + sc.oy) * W + px] || 0; };
              if (reach.length < 100) bad.push(['no brook', W]);
              for (const id of ids) for (let u = 0; u <= 48; u += 2) for (let v = 0; v <= 48; v += 2) if (on(id % 5 * 48 + u, Math.floor(id / 5) * 48 + v) === 1) bad.push(['water in block', id, W]);
              const trees = sc.staticSprites.filter(s => s.type === 'tree');
              for (const t of trees) {
                if ([...open].some(id => Math.abs(t.x - id % 5 * 48 - 24) < 24 && Math.abs(t.y - Math.floor(id / 5) * 48 - 24) < 24)) bad.push(['tree in block', n, W]);
                if (on(t.x, t.y) % 5) bad.push(['tree in the way', t.x, t.y, W]);
              }
              const now = new Set(trees.map(t => t.x + ',' + t.y));
              if (before && [...now].filter(k => before.has(k)).length < now.size * .9) bad.push(['woods moved', n, W]);
              before = now;
            }
          }
          return JSON.stringify(bad.slice(0, 6));
        })()
        """)
        XCTAssertEqual(result?.toString(), "[]")
    }

    /// Trees, flowers and lamps are painted from a list made once; it must match drawing each of them, also after a building rises.
    func testFixedPixelsMatchDrawingEverySprite() throws {
        let context = try XCTUnwrap(PixelEngine().engine.context)
        let result = context.evaluateScript("""
        (() => {
          const P = PixelGen, open = new Set([12, 11, 7]), W = 300, H = 240, out = [];
          for (const time of ['day', 'dusk']) {
            const sc = Lanes.landscape({ W, H, canvas: [W, H], time, townSeed: 1 }, [], open);
            const rr = P.render(sc);
            P.post(sc, rr, { sprites: false });
            const fixed = P.fixedPixels(sc, rr, sc.staticSprites);
            sc.sprites = sc.staticSprites;
            for (const raised of [false, true]) {
              if (raised) for (let i = 0; i < W * H; i += 3) { rr.cls[i] = 2; rr.depth[i] = i % 200; }
              const drawn = rr.final.slice(), painted = rr.final.slice();
              P.overlay(sc, rr, drawn);
              P.paintFixed(fixed, rr, painted);
              out.push(drawn.some((c, i) => c !== rr.final[i]), drawn.every((c, i) => c === painted[i]));
            }
          }
          return out.join();
        })()
        """)
        XCTAssertEqual(result?.toString(), Array(repeating: "true", count: 8).joined(separator: ","))
    }

    func testATownHoldsAHundredBuildingsAndCapturesStillCount() throws {
        var full = town(0)
        full.simulateCaptures(shots(TownState.limit + 5), at: full.clock)
        XCTAssertEqual(full.buildings.count, TownState.limit)
        XCTAssertEqual(full.accepted, TownState.limit + 5)
        XCTAssertEqual(full.vacancies, 0)

        full = town(TownState.limit)
        while full.vacancies == 0 {
            let standing = try XCTUnwrap(full.buildings.last { $0.canDemolish })
            XCTAssertTrue(full.demolish(serial: standing.serial, at: full.clock))
            full.advance(to: full.clock + Rules.collapseDuration + 1)
        }
        let free = full.vacancies, before = full.buildings.count
        full.simulateCaptures(shots(free + 1), at: full.clock)
        XCTAssertEqual(full.buildings.count, before + free)
        XCTAssertEqual(full.vacancies, 0)
        XCTAssertNotNil(full.lanePlan(.valley), "rebuilding never pushes the town off the lanes")
    }

    @MainActor
    func testAFullTownStillAnswersACapture() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { town(TownState.limit) }
        while model.state.vacancies > 0 {
            model.record([.material], at: Date())
            XCTAssertNotNil(model.capture(shots(1)[0], arrivingAfter: 0))
        }
        model.record([.material], at: Date())
        let accepted = model.state.accepted
        XCTAssertNil(model.capture(shots(1)[0], arrivingAfter: 0))
        XCTAssertEqual(model.state.accepted, accepted + 1)
        XCTAssertEqual(model.state.materials, 1)
    }

    /// A town saved by 0.4 with three lands, landmarks and a landmark rebuilt after a demolition, all made up.
    func testATownFrom04KeepsEverythingItHad() throws {
        let fixture = try XCTUnwrap(Bundle.module.url(forResource: "town-0.4", withExtension: "json", subdirectory: "Fixtures"))
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: fixture)) as? [String: Any])
        var loaded = try XCTUnwrap(TownState.load(from: fixture))
        XCTAssertEqual(loaded.openLands, [.valley, .river, .hill])
        XCTAssertEqual(loaded.population, raw["population"] as? Int)
        let plan = try XCTUnwrap(loaded.lanePlan(.valley))
        XCTAssertEqual(Set(plan.slots).count, plan.slots.count, "one address each")
        XCTAssertTrue(plan.slots.allSatisfy { (0..<LanePlan.lots).contains($0) })
        XCTAssertEqual(Set(plan.moved.keys), Set(loaded.monuments.map(\.serial)))

        let buildings = loaded.buildings, monuments = loaded.monuments
        _ = PixelEngine().frame(loaded, at: loaded.clock, width: PixelEngine.width, height: PixelEngine.height, dusk: false, reduceMotion: true)
        loaded.record(.arrivals(1), at: loaded.clock)
        let copy = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: copy) }
        try loaded.save(to: copy)
        let again = try XCTUnwrap(TownState.load(from: copy))
        XCTAssertEqual(again.buildings, buildings)
        XCTAssertEqual(Array(again.monuments.prefix(monuments.count)), monuments)
        XCTAssertEqual(again.openLands, [.valley, .river, .hill])
        XCTAssertTrue(loaded.select(.river))
    }

    /// A landmark from 0.4 leaves empty addresses before the lots it moved to the far end.
    func testAnUpgradedSmallTownStillFindsItsNextLandmark() throws {
        var t = town(0)
        for _ in 0..<20 { t.order(.workshop, .s) }
        t.advance(to: t.clock + 86400)
        var save = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(t)) as? [String: Any])
        var buildings = try XCTUnwrap(save["buildings"] as? [[String: Any]])
        for n in buildings.indices { buildings[n]["mergedInto"] = (7...9).contains(n) ? -1 : nil }
        save["buildings"] = buildings
        save["landmarks"] = [["serial": -1, "type": "great", "artVersion": "landmarks-1", "land": "valley", "generation": 0, "seed": 1,
                              "x": 53.75, "lines": [2], "consumed": [8, 9, 10], "ordered": 0, "start": 1, "end": 2] as [String: Any]]
        t = try JSONDecoder().decode(TownState.self, from: JSONSerialization.data(withJSONObject: save))
        XCTAssertEqual(t.lanePlan(.valley)?.far.isEmpty, false)
        let site = try XCTUnwrap(PixelEngine.mergeSite(in: t, region: .valley, kinds: [.manor]))
        XCTAssertEqual(site.consumed.count, 2)
        XCTAssertTrue(site.consumed.allSatisfy { t.buildings[$0 - 1].mergedInto == nil })
    }

    @MainActor
    func testTheJournalTakesTheFirstClickOnTheWallpaper() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { town(1) }
        let view = TownView(desktop: true, town: { model })
        XCTAssertTrue(try XCTUnwrap(view.journal).acceptsFirstMouse(for: nil))
    }

    @MainActor
    func testTheStillPictureShowsEveryoneAndTheirRest() throws {
        var t = town(4)
        t.advance(to: t.clock + 86400)
        t.record(.arrivals(70), at: t.clock)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        func still(everyone: Bool = false, resting: Bool = false) throws -> Data {
            try WallpaperController.writePNG(t, everyone: everyone, resting: resting, width: 512, height: 400, to: url)
            return try Data(contentsOf: url)
        }
        let plain = try still()
        XCTAssertEqual(try still(), plain)
        XCTAssertNotEqual(try still(everyone: true), plain)
        XCTAssertNotEqual(try still(resting: true), plain)
    }

    func testMoreLotsThanTheLanesHoldKeepTheOldStreets() {
        XCTAssertNotNil(PixelEngine.lanePlan(lots: LanePlan.lots, monuments: []))
        XCTAssertNil(PixelEngine.lanePlan(lots: LanePlan.lots + 1, monuments: []))
    }
    /// Houses rebuilt on old lots push the numbers of later ones past the last lane, which has room for them all the same.
    func testRebuiltLotsNeverPushALaterHouseOffTheLanes() throws {
        var town = TownState(key: TownState.demoKey, now: Date(timeIntervalSince1970: 1_800_000_000))
        func build(_ count: Int) {
            for _ in 0..<count { town.order(.cottage, .s) }
            town.advance(to: town.clock + 1_000_000)
        }
        build(40)
        for serial in 1...30 { town.demolish(serial: serial, at: town.clock) }
        town.advance(to: town.clock + 100)
        let before = try XCTUnwrap(town.lanePlan(.valley)).slots
        build(90)
        let slots = try XCTUnwrap(town.lanePlan(.valley)).slots
        XCTAssertGreaterThan(town.buildings.last!.serial, LanePlan.lots)
        XCTAssertEqual(Array(slots.prefix(before.count)), before, "no house moves")
        XCTAssertEqual(Set(slots).count, slots.count)
        XCTAssertTrue(slots.allSatisfy { 0..<LanePlan.lots ~= $0 })
        _ = PixelEngine().frame(town, at: town.clock, width: 748, height: 484, dusk: false, reduceMotion: true)
    }
}

final class JournalTests: XCTestCase {
    private var seoul: Calendar = {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier: "Asia/Seoul")!
        return calendar
    }()
    private var morning: Date { seoul.date(from: DateComponents(year: 2026, month: 3, day: 2, hour: 9))! }

    func testEightHoursRipenTheFieldsAndMidnightResetsOnlyTheDay() throws {
        var t = town(6)
        t.record(.work(4 * 3600), at: morning, calendar: seoul)
        XCTAssertEqual(t.journal?.ripeness, 0.5)
        t.record(.work(5 * 3600), at: morning + 5 * 3600, calendar: seoul)
        XCTAssertEqual(t.journal?.ripeness, 1)
        for event in [TownState.Activity.arrivals(3), .material, .switched, .capture, .rest(60)] {
            t.record(event, at: morning + 6 * 3600, calendar: seoul)
        }
        // A restart keeps the day.
        t = try JSONDecoder().decode(TownState.self, from: JSONEncoder().encode(t))
        let day = try XCTUnwrap(t.journal)
        XCTAssertEqual([day.trash, day.materials, day.switches, day.captures], [3, 1, 1, 1])
        XCTAssertEqual(day.rest, 60)
        XCTAssertFalse(t.record(nil, at: morning + 14.9 * 3600, calendar: seoul))

        let residents = t.population, buildings = t.buildings
        XCTAssertTrue(t.record(nil, at: morning + 15 * 3600, calendar: seoul))
        XCTAssertEqual(t.journal, Journal(day: day.day + 1))
        XCTAssertEqual(t.population, residents)
        XCTAssertEqual(t.buildings, buildings)
        // Only the part of an interval after midnight belongs to the new day.
        t.record(.work(3600), at: morning + 15 * 3600 + 60, calendar: seoul)
        XCTAssertEqual(t.journal?.seconds, 60)
    }

    func testOnlyFinishedCottagesHouseResidents() {
        var t = town(2)
        t.order(.workshop, .m)
        t.advance(to: t.clock + 3600)
        XCTAssertEqual(t.homes, 2)
        XCTAssertEqual(t.shortage, max(0, t.population - 2))
        // Two residents: a third would start merging the cottages.
        t.record(.arrivals(1), at: t.clock)
        XCTAssertEqual(t.population, 2)
        XCTAssertEqual(t.shortage, 0)
        t.order(.cottage, .s)
        XCTAssertEqual(t.homes, 2, "not before it is finished")
        t.advance(to: t.clock + 3600)
        XCTAssertEqual(t.homes, 3)
        t.record(.arrivals(10), at: t.clock)
        XCTAssertEqual(t.shortage, 12 - t.homes)
    }

    func testSamplesCountOnlyDifferencesAndSkipSleep() {
        func sample(_ at: TimeInterval, idle: TimeInterval = 0, trash: Int? = 5, board: Int = 1, hands: Hands? = nil) -> ActivitySample {
            ActivitySample(time: epoch + at, idle: idle, trash: trash, board: board, hands: hands)
        }
        func text(_ next: ActivitySample, _ previous: ActivitySample) -> String { "\(next.changes(since: previous))" }
        let start = sample(0)
        XCTAssertEqual(start.changes(since: start).count, 0)
        XCTAssertEqual(text(sample(2), start), "\([TownState.Activity.work(2)])")
        XCTAssertEqual(text(sample(2, idle: ActivitySample.pause), start), "\([TownState.Activity.rest(2)])")
        XCTAssertEqual(text(sample(2, trash: 8, board: 4), start), "\([TownState.Activity.work(2), .arrivals(3), .material])")
        // Emptying the Trash, or losing or gaining the permission, moves no one.
        for (old, new) in [(5, 0), (nil, 9), (5, nil)] as [(Int?, Int?)] {
            XCTAssertEqual(text(sample(2, trash: new), sample(0, trash: old)), "\([TownState.Activity.work(2)])")
        }
        // How often a key went down between two looks makes no difference, and nothing is told of it.
        let still = sample(0, hands: Hands())
        for (hands, habits) in [(Hands(), [.watching]), (Hands(keys: 1), [.typing]), (Hands(keys: 60), [.typing]),
                                (Hands(keys: 1, buttons: 2, wheel: 3), [.typing, .pressing, .reading])] as [(Hands, [Habit])] {
            XCTAssertEqual(text(sample(2, hands: hands), still), "\([TownState.Activity.work(2)] + habits.map { .hands($0, 2) })")
        }
        XCTAssertEqual(text(sample(2, idle: ActivitySample.pause, hands: Hands(keys: 1)), still), "\([TownState.Activity.rest(2)])")
        XCTAssertEqual(text(sample(2, hands: Hands(keys: 9)), start), "\([TownState.Activity.work(2)])", "just agreed to")
        XCTAssertTrue(sample(3600, trash: 50, board: 9).changes(since: start).isEmpty, "slept in between")
        XCTAssertTrue(sample(-5).changes(since: start).isEmpty, "the clock was set back")
    }

    @MainActor
    func testTheMonitorSavesInBatchesAndDropsYesterday() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { town(1) }, monitor = ActivityMonitor(town: model)
        let midnight = Calendar.current.startOfDay(for: Date())
        func look(_ at: TimeInterval, idle: TimeInterval = 0, trash: Int? = nil) {
            monitor.take(ActivitySample(time: midnight + at, idle: idle, trash: trash, board: 0))
        }
        for at in stride(from: -40.0, through: -2, by: 2) { look(at) }
        XCTAssertTrue(model.trashUnavailable)
        XCTAssertEqual(model.state.journal?.seconds, 30)
        look(0)
        XCTAssertEqual(model.state.journal, Journal(day: Rules.daySerial(midnight, calendar: .current)))
        for at in stride(from: 2.0, through: 30, by: 2) { look(at, idle: 400, trash: 1) }
        XCTAssertFalse(model.trashUnavailable)
        XCTAssertTrue(model.resting)
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(TownState.load(from: url)?.journal?.rest), 28)
    }

    /// The first five minutes away count as work, but five minutes away are a break all the same, welcomed on the return.
    @MainActor
    func testAFiveMinuteBreakIsNoticed() {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: url) }
        let model = TownModel(url: url) { town(1) }, monitor = ActivityMonitor(town: model)
        var at = Calendar.current.startOfDay(for: Date())
        func spend(_ minutes: Double, away: Bool = false, asleep: Bool = false) -> Int {
            for second in stride(from: 2.0, through: minutes * 60, by: 2) {
                at += 2
                monitor.take(ActivitySample(time: at, idle: asleep ? .infinity : away ? second : 0, trash: nil, board: 0))
            }
            return model.state.journal?.breaks ?? 0
        }
        XCTAssertEqual(spend(26), 0)
        XCTAssertEqual(spend(4.8, away: true), 0)
        XCTAssertEqual(spend(1), 0, "hardly away")
        XCTAssertEqual(spend(0.2, asleep: true), 0)
        XCTAssertEqual(spend(1), 0, "the display was off for a moment")
        XCTAssertEqual(spend(5.8, away: true), 0, "not back yet")
        XCTAssertEqual(spend(1), 1)
        XCTAssertEqual(spend(6, away: true), 1)
        XCTAssertEqual(spend(1), 1, "hardly at work since")
    }

    /// Someone who agreed before typing was counted sees the switch already on: the menu bar must bring the question itself,
    /// even in a window opened that moment, and only the answer turns it on.
    @MainActor
    func testTheMenuAsksBeforeCountingTheHands() throws {
        let support = FileManager.default.temporaryDirectory.appendingPathComponent("sprout-\(UUID())")
        let keys = ["trackTownActivity", "trackTownHands", "tutorialCompleted"], defaults = UserDefaults.standard
        defer { keys.forEach(defaults.removeObject); try? FileManager.default.removeItem(at: support) }
        defaults.set(true, forKey: "trackTownActivity")
        defaults.set(true, forKey: "tutorialCompleted")
        var town = TownState(key: TownState.demoKey, now: Date())
        town.order(.cottage, .s, starter: true)
        try town.save(to: support.appendingPathComponent("town.json"))
        let model = AppModel(support: support)
        XCTAssertFalse(model.needsTutorial)

        _ = NSApplication.shared
        let window = NSWindow(contentRect: NSRect(x: -4000, y: -4000, width: 980, height: 740), styleMask: [.titled], backing: .buffered, defer: false)
        window.isReleasedWhenClosed = false
        window.alphaValue = 0
        model.openTown = {
            window.contentView = NSHostingView(rootView: ContentView().environmentObject(model))
            window.orderBack(nil)
        }
        model.askToCount()
        let deadline = Date() + 5
        while window.attachedSheet == nil, Date() < deadline { RunLoop.main.run(until: Date() + 0.05) }
        let sheet = try XCTUnwrap(window.attachedSheet, "the question never came")
        XCTAssertTrue(model.tracking)
        XCTAssertFalse(model.trackingHands, "not before the answer")
        window.endSheet(sheet)
        window.close()
    }

    func testCountsAFolderWithoutListingIt() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        XCTAssertNil(ActivityMonitor.entryCount(folder))
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        XCTAssertEqual(ActivityMonitor.entryCount(folder), 0)
        for name in ["a", "b", ".DS_Store"] { try Data().write(to: folder.appendingPathComponent(name)) }
        XCTAssertEqual(ActivityMonitor.entryCount(folder), 2)
    }

    @MainActor
    func testAPasteIntoAnAnnotationIsReportedOnce() {
        // A pasteboard of its own: the user's clipboard is never touched.
        let board = NSPasteboard(name: .init("sprout-tests-\(UUID().uuidString)"))
        defer { board.releaseGlobally() }
        let editor = AnnotationEditor(frame: NSRect(x: 0, y: 0, width: 100, height: 40))
        var pastes = 0
        let token = NotificationCenter.default.addObserver(forName: .annotationPasted, object: nil, queue: nil) { note in
            XCTAssertNil(note.userInfo)
            pastes += 1
        }
        defer { NotificationCenter.default.removeObserver(token) }
        board.clearContents()
        editor.paste(from: board)
        XCTAssertEqual(pastes, 0)
        board.setString("메모", forType: .string)
        editor.paste(from: board)
        XCTAssertEqual(editor.string, "메모")
        XCTAssertEqual(pastes, 1)
    }
}
