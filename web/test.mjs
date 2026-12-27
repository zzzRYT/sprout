// node --test web/test.mjs: the rules both versions share, the sky of the Mac, and the worker of the browser version.
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scripts } from './build.mjs';

const world = {};
new Function(scripts()).call(world);
const { Village, Sprout, Sky, Places, Quarters, Weather, PixelGen: P } = world;
const key = n => (n * 104729).toString(16).padStart(8, '0') + '0'.repeat(24);
const old = readFileSync(new URL('../mac/Tests/SproutTownTests/Fixtures/town-0.4.json', import.meta.url), 'utf8');

/// How far a new town gets with these habits, in buildings. They come little by little, as they do at a desk.
function reached(habits) {
  const v = Village.open(null, { key: key(5) });
  for (let i = 0; i < 400; i++) v.record({ habits: Object.fromEntries(Object.entries(habits).map(([h, n]) => [h, n / 400])), now: 1e6 + i, day: 11 });
  const { done, site } = v.state(11);
  return done + site.part;
}

test('a mixture of habits builds more than as much of any one', () => {
  const worth = 300, names = Village.NAMES.filter(h => h !== 'resting'), of = (h, share) => share / Village.HABITS[h].worth;
  const mixed = reached(Object.fromEntries(names.map(h => [h, of(h, worth / names.length)])));
  for (const h of names) assert.ok(reached({ [h]: of(h, worth) }) < mixed - 1, h);
  // Whoever can only be seen to be there gets an ordinary day's mixture.
  assert.ok(reached(Village.usual(3600)) > reached({ working: 3600 }) + 1);
  assert.equal(Village.usual(1).resting, undefined);
});

test('hills and flower beds change with the ground around them', () => {
  const calm = { mix: 0, rain: 0, snow: 0, cover: 0, wet: 0 };
  const seen = (season, colour, turf, cover = 0) => {
    const paint = Weather.dress({ time: 'day', w: 1, h: 1, ox: 0, oy: 0 }, Weather.steps({ ...calm, from: season, to: season, cover }));
    const rr = { cls: [turf ? 2 : 1], emit: [turf ? 8 : 0], up: [0], dim: [0], bid: [1], out: [colour] }, all = new Set();
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) all.add(paint(0, x, y, colour, false, rr));
    return [...all];
  };
  const hill = P.C('grass', 2);
  for (const season of ['spring', 'summer', 'autumn', 'winter']) assert.deepEqual(seen(season, hill, true).sort(), seen(season, hill, false).sort(), season);
  assert.ok(seen('autumn', hill, true).includes(P.C('straw', 2)));
  for (const bed of ['blossom', 'red', 'gold', 'spring']) for (const c of seen('winter', P.C(bed, 3), false, 1)) assert.ok(P.RAMP.snow.includes(c), bed);
});

test('a town gets some of everything, no two alike, and most of it is houses', () => {
  const all = {}, seen = new Set();
  for (let n = 1; n <= 8; n++) {
    const v = Village.open(null, { key: key(n) }), sorts = new Set();
    for (let i = 0; v.done < 100; i++) v.record({ habits: Village.usual(600), now: i * 600, day: i / 33 | 0 });
    for (const it of v.town.items.values()) if (!it.fixed) { sorts.add(it.design.sort); all[it.design.sort] = (all[it.design.sort] || 0) + 1; }
    assert.ok(sorts.size >= 6, `town ${n}: ${[...sorts]}`);
    seen.add([...v.town.items.values()].map(it => [it.X, it.Y, it.design.sort, it.design.form]).join());
  }
  assert.equal(seen.size, 8);
  assert.deepEqual(Object.keys(all).sort(), ['house', ...Object.keys(Quarters.SIZE)].sort());
  assert.ok(all.house / Object.values(all).reduce((a, b) => a + b) > .6, JSON.stringify(all));
});

test('a town that is full gets more land, up to its end, and nothing ever stands on anything else', () => {
  const v = Village.open(null, { key: key(7) }), said = [];
  let days = 0;
  const day = () => said.push(...v.record({ habits: Village.usual(39600), now: days * 86400 + 40000, day: days++ }));
  for (let before = -1; v.done !== before; assert.ok(days < 400)) { before = v.done; day(); }
  assert.equal(said.filter(n => n.grown).length, 4);
  assert.ok(v.done > 5000, `${v.done} buildings`);
  const taken = new Set();
  for (const it of v.town.items.values()) for (let x = it.X; x < it.X + it.W; x++) for (let y = it.Y; y < it.Y + it.D; y++) {
    const at = x * 5000 + y;
    assert.ok(!taken.has(at), `building ${it.id}`);
    taken.add(at);
  }
  // Even the largest town opens again, however long it waits for more land.
  const { items } = JSON.parse(v.save());
  day();
  const text = v.save();
  assert.deepEqual(JSON.parse(text).items, items);
  assert.equal(JSON.parse(text).ids, Math.max(...items.map(it => it.id)));
  assert.equal(Village.open(text).save(), text);
});

test('what is built where a house was torn down is another house', () => {
  const v = Village.open(null, { key: key(4) }), looks = d => [d.seed, d.kind].join();
  let i = 0;
  const until = done => { while (v.done < done) v.record({ habits: Village.usual(600), now: ++i * 600, day: 0 }); };
  until(25);
  const gone = [...v.town.items.values()].filter(it => it.design.sort === 'house').slice(2, 7);
  for (const it of gone) assert.ok(v.remove(it.id));
  until(v.done + 8);
  const again = gone.map(it => v.town.under(it.X + it.W / 2, it.Y + it.D / 2)).map((it, k) => [it, gone[k]]).filter(([it]) => it);
  assert.ok(again.length >= 3);
  for (const [now, was] of again) assert.notEqual(looks(now.design), looks(was.design));
});

test('every place stays inside the part of the picture that is redrawn with it', () => {
  let forms = 0;
  for (const [sort, { forms: named }] of Object.entries(Places.MAKE)) for (const form of Object.keys(named)) {
    forms++;
    for (const seed of [3, 77, 4021]) {
      const d = { sort, form, seed }, { pieces } = Quarters.make(d), [w, deep] = Quarters.plot(d);
      for (let q = 0; q < 4; q++) {
        const c = [[0, 0], [w, 0], [0, deep], [w, deep]].map(([x, y]) => P.quarter(x, y, q)), X = c.map(([a, b]) => 2 * (a - b)), Y = c.map(([a, b]) => a + b);
        // SIDE and TALL in view.js.
        for (const p of pieces) {
          const turned = P.turn(Object.assign(Object.create(Object.getPrototypeOf(p)), p, { P: p.P.slice() }), q), [x0, y0, x1, y1] = P.projectBox(P.pieceBBox(turned), 0, 0);
          assert.ok(x0 >= Math.min(...X) - 26 && x1 <= Math.max(...X) + 26 && y0 >= Math.min(...Y) - 124 && y1 <= Math.max(...Y) + 12, `${sort} ${form} ${seed} from corner ${q}: ${[x0, y0, x1, y1].map(Math.round)}`);
        }
      }
    }
  }
  assert.equal(forms, 46);
});

test('a picture that was moved, zoomed and built on is the picture drawn anew', () => {
  const v = Village.open(null, { key: key(3) });
  for (let i = 0; i < 2; i++) v.example();
  const still = { now: 1e6, dusk: false, reduce: true, resting: false, busy: true, climate: null, ripe: 0, select: 0, plan: null, budget: 0 };
  const view = Sprout.View(v), frame = (w, h, cam, seen = view) => Buffer.from(seen.frame({ ...still, w, h, cam }));
  // The outermost pixels may have an outline against what is just out of sight.
  const inner = (b, w, h) => Array.from({ length: h - 2 }, (_, y) => b.toString('latin1', (y + 1) * w + 1, (y + 2) * w - 1)).join('');
  const same = (w, h, cam) => assert.ok(inner(frame(w, h, cam), w, h) === inner(frame(w, h, cam, Sprout.View(v)), w, h), JSON.stringify([w, h, cam]));
  frame(420, 260, { q: 0, x: 0, y: 0 });
  for (const [w, h, cam] of [[420, 260, { q: 0, x: 21, y: -13 }], [300, 200, { q: 0, x: 21, y: -13 }], [420, 260, { q: 0, x: -40, y: 6 }], [420, 260, { q: 3, x: -40, y: 6 }]]) same(w, h, cam);
  v.example();
  same(420, 260, { q: 3, x: -40, y: 6 });
});

test('a file the rules could stumble over is refused', () => {
  const v = Village.open(null, { key: key(9), was: old }), good = v.save();
  const broken = change => { const t = JSON.parse(good); change(t); return () => Village.open(JSON.stringify(t)); };
  Village.open(good);
  for (const text of ['null', '[]', '{}', '"town"', '{"v":1,"key":"AAAA"}']) assert.throws(() => Village.open(text), undefined, text);
  const houses = t => t.items.filter(it => it.d.look);
  assert.ok(houses(JSON.parse(good)).length);
  for (const change of [t => { t.rings = 9; }, t => { t.items[4].X = 1e9; }, t => { t.items[5].id = t.items[4].id; }, t => { t.items[4].d.seed = -1; }, t => { delete t.taste; },
    t => { t.done = null; }, t => { t.taste.typing = '3'; }, t => { t.orders = [{ seed: 1, kind: 'castle' }]; }, t => { houses(t)[0].d.kind = 'constructor'; }, t => { houses(t)[0].d.look.wall = 'nothing'; },
    t => { houses(t)[0].d.look.ornaments = 'media'; }, t => { houses(t)[0].d.look.door = 7; }, t => { t.items.find(it => it.d.form).d.form = '__proto__'; }]) assert.throws(broken(change), undefined, change.toString());
});

test('the houses of an older town all move over, except what cannot be read', () => {
  const was = JSON.parse(old), standing = was.buildings.filter(b => b.demolition == null).length;
  assert.equal(Village.open(null, { key: key(1), was: old }).state().homes, standing);
  was.buildings[0] = null;
  was.buildings[1].design.kind = 'toString';
  was.buildings[2].design.look = { wall: 'constructor' };
  assert.equal(Village.open(null, { key: key(1), was }).state().homes, standing - 3);
  assert.equal(Village.open(null, { key: key(1), was: { buildings: 'none' } }).done, 0);
});

// ClimateTests.testTheBrowserVersionHasTheSameSky holds the Mac to the same numbers.
test('the sky is the sky of the Mac', () => {
  const town = Buffer.from('sprout-demo-key!').toString('hex');
  for (const [wall, from, to, ...values] of SKIES) {
    const c = Sky.climate(town, wall);
    assert.deepEqual([c.from, c.to], [from, to]);
    [c.mix, c.rain, c.snow, c.cover, c.wet].forEach((v, i) => assert.ok(Math.abs(v - values[i]) < 1e-6, `${wall}: ${v} is not ${values[i]}`));
  }
  assert.equal(Sky.climate(town, 1.8e9, { season: 'off' }), null);
  assert.ok(Sky.climate(town, 1.8e9, { season: 'summer', weather: 'snow' }).cover > .5);
});
const SKIES = [
  [1799638945, 'winter', 'winter', 0, 0, 0.70141871, 0.85181141, 0],
  [1803634180, 'winter', 'spring', 0.34075728, 0, 0, 0.34538626, 0.44928351],
  [1819615120, 'summer', 'autumn', 0.40965608, 0.63439044, 0, 0, 0.75380103],
  [1859567470, 'autumn', 'winter', 0.79618882, 0, 0, 0.3600949, 0],
];

/// The worker as the page knows it: `tell` gives it a word and answers with everything it says.
function start() {
  let live;
  const said = [], self = Object.assign({ postMessage: message => said.push(message), setInterval: action => { live = action; } }, world);
  new Function(readFileSync(new URL('worker.js', import.meta.url), 'utf8')).call(self);
  const tell = data => { said.length = 0; self.onmessage({ data }); return said; };
  return {
    said, tell, live: () => { said.length = 0; live(); }, of: type => said.find(m => m.type === type), save: () => said.filter(m => m.name === 'village').at(-1), notes: () => said.filter(m => m.type === 'notes').at(-1)?.notes,
    draw: () => tell({ type: 'frame', pw: 1366, ph: 768, reduce: true, spent: 0, buffer: null }),
  };
}

test('it grows while someone is there, and not out of sight or while the computer slept', () => {
  const page = start(), now = Date.now;
  let ahead = 0;
  Date.now = () => now() + ahead * 1000;
  const passed = s => { ahead += s; page.live(); return page.save() && JSON.parse(page.save().text); };
  try {
    page.tell({ type: 'open', text: null });
    assert.equal(page.notes().first, 'none');
    assert.equal(passed(30), undefined, 'nothing happens before the first house');
    page.tell({ type: 'first', reduce: false });
    assert.equal(page.notes().first, 'building');
    const before = passed(30).day.habits.working;
    assert.ok(Math.abs(passed(60).day.habits.working - before - 60) < 1);
    assert.equal(passed(3600), undefined);
    page.tell({ type: 'seen', on: false });
    assert.equal(passed(60), undefined);
    page.tell({ type: 'seen', on: true });
    let last;
    for (let i = 0; i < 120; i++) last = passed(60);
    assert.ok(last.done > 5, `${last.done} buildings in two hours`);
  } finally { Date.now = now; }
});

test('the page looks around, changes a building and takes it back', () => {
  const page = start(), { tell } = page;
  tell({ type: 'open', text: old });
  assert.equal(page.of('opened').moved, true);
  const village = JSON.parse(page.save().text);
  page.draw();
  const { w, h, scale, pixels } = page.of('frame');
  assert.ok(w * scale >= 1366 && h * scale >= 768 && (w - 1) * scale < 1366 && pixels.byteLength === w * h * 4);
  // From nearer by, the place under the hand stays there.
  tell({ type: 'zoom', by: 1, x: 200, y: 100 });
  page.draw();
  assert.equal(page.of('frame').scale, scale + 1);
  tell({ type: 'whole' });
  for (let i = 0; i < 400; i++) { page.draw(); if (page.of('frame').rate < 60) break; }

  tell({ type: 'edit', on: true });
  const houses = village.items.filter(it => it.d.sort === 'house');
  let name = '', at;
  for (let y = 20; !at && y < h - 20; y += 17) for (let x = 20; !at && x < w - 20; x += 17) {
    tell({ type: 'down', x, y }); tell({ type: 'up', x, y });
    const { chosen } = page.notes() || {};
    if (chosen && houses.some(it => it.id === chosen.id)) { at = [x, y]; name = chosen.name; }
  }
  assert.ok(name && page.of('offers').offers.length === 4);
  tell({ type: 'reshape', which: 0 });
  assert.notDeepEqual(JSON.parse(page.save().text).items, village.items);
  tell({ type: 'undo' });
  const back = JSON.parse(page.save().text).items;
  assert.deepEqual(back.map(it => [it.id, it.X, it.Y, it.k, it.d.seed]), village.items.map(it => [it.id, it.X, it.Y, it.k, it.d.seed]));

  // A house let go in the middle of the square goes back to where it was.
  tell({ type: 'down', x: at[0], y: at[1] }); tell({ type: 'up', x: at[0], y: at[1] });
  tell({ type: 'down', x: at[0], y: at[1] }); tell({ type: 'drag', x: w >> 1, y: (h >> 1) + 8 }); tell({ type: 'up', x: w >> 1, y: (h >> 1) + 8 });
  assert.match(page.notes().message, /놓을 수 없어요/);
  assert.equal(page.save(), undefined);
  tell({ type: 'remove' });
  assert.equal(JSON.parse(page.save().text).items.length, village.items.length - 1);

  // A file that is no town changes nothing.
  for (const text of ['{}', 'null', '"town"', 'nonsense', '{"key":"oops","buildings":[]}']) {
    tell({ type: 'open', text, imported: true });
    assert.deepEqual(page.said.map(m => m.type), ['unreadable'], text);
  }
});
