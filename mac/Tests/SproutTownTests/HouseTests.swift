import JavaScriptCore
import XCTest
@testable import SproutTown

final class HouseTests: XCTestCase {
    private func run(_ script: String) throws -> String {
        let context = try XCTUnwrap(PixelEngine().engine.context)
        let result = try XCTUnwrap(context.evaluateScript("(() => { \(script) })()")?.toString())
        XCTAssertNil(context.exception)
        return result
    }

    /// Every form on every lot width: solid parts only, nothing in the middle of the lane or in the next house.
    func testEveryFormStaysOnItsLot() throws {
        XCTAssertEqual(try run("""
          const P = PixelGen, bad = [], seen = new Set();
          const tags = { smithy: 'buildError', book: 'tutorial', clock: 'schedule', store: 'inventory', photo: 'palette', cottage: 'expenses' };
          for (const kind of Object.keys(House.FORMS)) for (const size of ['S', 'M', 'L']) for (const w of [9, 13, 14, 19]) for (let n = 0; n < 24; n++) {
            const front = n % 2 ? 'px' : 'py';
            const b = P.genBuilding(kind, size, n * 7919 + w, n % 8 === 7 ? { wall: 'cream', roof: 'tile', door: .5, tag: tags[kind] } : undefined);
            b.w = w;
            House.plan(b, { low: n % 5 === 4, corner: n % 3 === 0 });
            seen.add(b.house.form);
            for (const p of House.build(b, 0, 0, front)) {
              let [x0, y0, z0, x1, y1, z1] = p.bb || P.pieceBBox(p);
              if (front === 'px') [x0, y0, x1, y1] = [y0, x0, y1, x1];
              if (!(x1 > x0 && y1 > y0 && z1 > z0 && z1 < 100)) bad.push([b.house.form, w, n, 'shape']);
              if (z0 <= 16 && (x0 < -1.5 || x1 > w + 1.5 || y0 < -1.5 || y1 > b.d + 2.5)) bad.push([b.house.form, w, n, x0, y0, x1, y1]);
            }
            for (const e of b.extras) if (e.z <= 16 && (front === 'px' ? e.x : e.y) > b.d + 2.5) bad.push([b.house.form, w, n, 'prop']);
          }
          const all = new Set(Object.values(House.FORMS).flatMap(k => Object.values(k)).flat().map(f => f[0]).concat(Object.values(tags)));
          return JSON.stringify([bad.slice(0, 5), [...all].filter(f => !seen.has(f))]);
        """), "[[],[]]")
    }

    /// Every new form of every landmark, on both kinds of street: solid parts, and nobody walks into a wall.
    func testEveryLandmarkFormStaysOnItsBlock() throws {
        XCTAssertEqual(try run("""
          const P = PixelGen, M = Monuments, bad = [], seen = new Set();
          for (const type of Object.keys(P.LANDMARKS)) for (let n = 1; n < 30; n++) {
            const { w, d } = P.LANDMARKS[type], look = { type, ...M.plan(type, n * 7919, n) }, art = P.genLandmark(type, n * 7919, 0, 0, look, M);
            seen.add(type + look.form);
            if (JSON.stringify(M.plan(type, n * 7919, n)) !== JSON.stringify(M.plan(type, n * 7919, n))) bad.push([type, 'changes']);
            if (look.form) for (const p of art.pieces) {
              const [x0, y0, z0, x1, y1, z1] = P.pieceBBox(p);
              if (!(x1 > x0 && y1 > y0 && z1 > z0 && z1 < 160)) bad.push([type, look.form, n, 'shape']);
              if (z0 <= 16 && (x0 < -1.6 || x1 > w + 1.6 || y0 < -1.6 || y1 > d + 1.6)) bad.push([type, look.form, n, x0, y0, x1, y1]);
            }
          }
          const all = Object.entries(M.FORMS).flatMap(([type, forms]) => [null, ...Object.keys(forms)].map(f => type + f));
          return JSON.stringify([bad.slice(0, 5), all.filter(f => !seen.has(f))]);
        """), "[[],[]]")
    }

    /// A cottage and a tower share one door and one storey, whatever their height.
    func testHousesAreNeverSqueezed() throws {
        var town = TownState(key: TownState.demoKey, now: Date(timeIntervalSince1970: 1_800_000_000))
        for (kind, tier) in [(BuildingKind.cottage, Tier.s), (.bookstore, .l), (.designOffice, .l), (.warehouse, .m)] { town.order(kind, tier) }
        town.advance(to: town.clock + 5000)
        let engine = PixelEngine()
        func scales(_ art: Scenery.Art) -> String {
            _ = engine.frame(town, at: town.clock, width: 512, height: 320, dusk: false, reduceMotion: true, art: art)
            return engine.engine.context.evaluateScript("SproutEngine.scales().join()").toString()
        }
        XCTAssertEqual(scales(.village), "1,1,1,1")
        XCTAssertNotEqual(scales(.classic), "1,1,1,1")
        XCTAssertEqual(scales(.village), "1,1,1,1")
    }

    /// Rebuilding on one lot never repeats the form that stood there.
    func testARebuiltLotTakesAnotherForm() throws {
        XCTAssertEqual(try run("""
          const P = PixelGen; let same = 0;
          for (const kind of Object.keys(House.FORMS)) for (const size of ['S', 'M', 'L']) for (const w of [9, 13, 14, 19]) for (let n = 1; n < 30; n++) {
            const b = P.genBuilding(kind, size, n); b.w = w; House.plan(b);
            const c = P.genBuilding(kind, size, n + 500); c.w = w; House.plan(c, { before: b.house.form });
            const choice = new Set(House.FORMS[kind][size].map(f => f[0])).size;
            if (choice > 2 && w === 14 && c.house.form === b.house.form) same++;
          }
          return same;
        """), "0")
    }

    /// Walking, hammering or resting, a resident keeps their hat, coat and face.
    func testAResidentLooksTheSameAtWorkAndOnAWalk() throws {
        XCTAssertEqual(try run("""
          const bad = [];
          for (let id = 0; id < 100; id++) {
            const walk = Folk.person(id, 0, 0, { pose: 1 });
            for (const pose of [0, 'up', 'down', 'rest']) {
              const other = Folk.person(id, 0, 0, { pose });
              if (JSON.stringify(other.map) !== JSON.stringify(walk.map)) bad.push([id, pose, 'colours']);
              for (let y = 0; y < 9; y++) if (other.rows[y].slice(0, 11) !== walk.rows[y]) bad.push([id, pose, y]);
            }
          }
          return bad.slice(0, 5).join('|');
        """), "")
    }
}
