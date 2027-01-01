// node --test web/test.mjs: the rules both versions share, the sky of the Mac, and the worker of the browser version.
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scripts } from './build.mjs';

const world = {};
new Function(scripts()).call(world);
const { Village, Sprout, Sky, Places, Quarters, Weather, Words, PixelGen: P } = world;
const key = n => (n * 104729).toString(16).padStart(8, '0') + '0'.repeat(24);
const old = readFileSync(new URL('../mac/Tests/SproutTownTests/Fixtures/town-0.4.json', import.meta.url), 'utf8');

/// How far a new town gets with these habits, in buildings. They come little by little, as they do at a desk.
function reached(habits) {
  const v = Village.open(null, { key: key(5) });
  for (let i = 0; i < 400; i++) v.record({ habits: Object.fromEntries(Object.entries(habits).map(([h, n]) => [h, n / 400])), now: 1e6 + i, day: 11 });
  const { done, sites } = v.state(11);
  return sites.reduce((sum, o) => sum + o.part, done);
}

/// Buys something and puts it up as near to there as it goes.
const put = (v, form, x, y, k = 0) => { assert.ok(v.buy(form), form); return v.place(form, v.spot(form, x, y, k)); };
/// What stands where in a town.
const standing = v => JSON.parse(v.save()).items.map(({ id, d, X, Y, k }) => [id, d.seed, d.form, X, Y, k]).sort((a, b) => a[0] - b[0]);

test('a mixture of habits builds more than as much of any one', () => {
  const worth = 300, names = Village.NAMES.filter(h => h !== 'resting'), of = (h, share) => share / Village.HABITS[h].worth;
  const mixed = reached(Object.fromEntries(names.map(h => [h, of(h, worth / names.length)])));
  for (const h of names) assert.ok(reached({ [h]: of(h, worth) }) < mixed - 1, h);
  // Whoever can only be seen to be there gets an ordinary day's mixture.
  assert.ok(reached(Village.usual(3600)) > reached({ working: 3600 }) + 1);
  assert.equal(Village.usual(1).resting, undefined);
});

test('the habit that came together most decides the next house, and every building keeps why it was built', () => {
  const v = Village.open(null, { key: key(5) }), said = [...v.gift()];
  const work = (habits, times, guess) => { for (let i = 0; i < times; i++) said.push(...v.record({ habits, guess, now: 1e6 + i, day: 11 })); };
  // Half an ordinary day of copying is more than a quarter of one of typing, though typing took longer.
  work({ typing: 90, copying: 2 }, 10);
  while (!said.some(n => n.why?.startsWith('복사'))) { const { next, progress: { copying, typing } } = v.state(11); assert.ok(copying.now / copying.need > typing.now / typing.need); assert.equal(next, '창고 · 복사 차례'); work({ copying: 1 }, 1); if (v.sites.some(it => it.design.kind === 'store')) work({ typing: 600 }, 8); }
  const { id, text, why } = said.find(n => n.why?.startsWith('복사'));
  assert.equal(text, '창고 완성!');
  assert.match(why, /^복사 \d+번이 쌓여서 들어섰어요$/);
  const { story } = v.select(id);
  assert.match(story, /들어섰어요\.\n짓는 데 .*타자 \d+분.*이 들었어요\.$/);

  // It stays through a new look, a move, both taken back, and a relaunch.
  assert.ok(v.reshape(id, v.offers(id)[0].design)); assert.equal(v.select(id).story, story);
  assert.ok(v.remove(id)); v.undo(); assert.equal(v.select(id).story, story);
  const again = Village.open(v.save()); assert.equal(again.select(id).story, story); assert.deepEqual(again.state(11), { ...v.state(11), undo: 0 });
  assert.match(v.select(said[0].id).story, /첫 집/);

  // Nothing is said of copies nobody saw.
  work(Village.usual(600), 40, true);
  assert.doesNotMatch(v.history()[0].story + v.sites.map(it => v.select(it.id).story) + v.state(11).next, /복사|붙여|타자|클릭|차례/);

  // A town from before the reasons goes on without them, and the one building that went up then is finished first.
  const { sites: [site], ...old } = JSON.parse(v.save()); delete old.why; delete site.by;
  const later = Village.open(JSON.stringify({ ...old, site })); assert.match(later.select(id).story, /적어 두기 전/); assert.ok(later.history().every((b, i, all) => b.day === undefined && (!i || b.id < all[i - 1].id)));
  assert.deepEqual(later.state(11).sites.map(o => o.id), [site.id]); assert.equal(JSON.parse(later.save()).site, undefined);
  // A version that built one at a time leaves the three alone and goes on with its own.
  assert.deepEqual(Village.open(JSON.stringify({ ...old, sites: [{ ...site, id: 1 }], site })).state(11).sites.map(o => o.id), [site.id]);
});

test('what a habit still needs is told before it decides on a building', () => {
  const v = Village.open(null, { key: key(7) }), { usual, HABITS, NAMES } = Village, told = []; v.gift();
  for (let i = 1; i < 3000; i++) {
    const before = v.state(0).progress, sites = new Set(v.sites.map(it => it.id));
    for (const h of NAMES) assert.ok(before[h].now >= 0 && before[h].now <= before[h].need + 1e-6, h);
    v.record({ habits: usual(60), now: i * 60 + Math.floor(i / 90) * 600, day: 0 });
    const after = v.state(0).progress;
    // A place for something large may go to any of them.
    for (const it of v.sites) if (!sites.has(it.id) && it.design.sort === 'house' && i > 600) { const h = NAMES.find(h => after[h].now < before[h].now); told.push((before[h].now + (usual(60)[h] || 1)) / before[h].need); }
  }
  assert.ok(told.length > 20 && told.filter(part => part > .85).length > told.length * .85, told.map(x => x.toFixed(2)).join());
});

test('three buildings go up side by side, and whatever is done most, one of them is a cottage', () => {
  const v = Village.open(null, { key: key(6) }), built = {}; v.gift();
  const cottage = it => it.design.sort === 'house' && it.design.kind === 'cottage';
  // Somebody who changes windows all the time.
  for (let i = 1; i < 2000; i++) {
    const done = v.record({ habits: { working: 60, clicking: 11, typing: 14, scrolling: 9, switching: 1.6, copying: .14 }, now: i * 60, day: 0 }).filter(n => n.id);
    if (done.length) assert.deepEqual([v.history()[0].id, v.history()[0].day, v.history().length], [done.at(-1).id, 0, v.done]);
    assert.equal(v.sites.length, 3); assert.equal(v.sites.filter(cottage).length > 0, true, `minute ${i}`);
    for (const { id, part } of v.state(0).sites) { assert.ok(part >= 0 && part < 1); assert.match(v.select(id).story, /지금처럼 일하면 \d+(분|시간.*)쯤 뒤에 완성돼요\.$/); }
  }
  for (const it of v.town.items.values()) if (it.design.sort === 'house') built[it.design.kind] = (built[it.design.kind] || 0) + 1;
  const { cottage: most, ...rest } = built; assert.ok(most > Math.max(...Object.values(rest)), JSON.stringify(built));
  // None of them can be torn down.
  for (const it of v.sites) assert.equal(v.remove(it.id), false);
  assert.throws(() => Village.open(JSON.stringify({ ...JSON.parse(v.save()), sites: Array(4).fill({ id: 2, got: 1, need: 9, mix: {} }) })), /sites/);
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
  assert.deepEqual(Object.keys(all).sort(), ['house', ...Object.keys(Quarters.SIZE).filter(sort => !Quarters.SOLD.includes(sort))].sort(), 'what the shop has is never built by itself');
  assert.ok(all.house / Object.values(all).reduce((a, b) => a + b) > .6, JSON.stringify(all));
});

test('a town that is full gets more land, up to its end, and nothing ever stands on anything else', () => {
  const v = Village.open(null, { key: key(7) }), said = [];
  let days = 0;
  const day = () => said.push(...v.record({ habits: Village.usual(39600), now: days * 86400 + 40000, day: days++ }));
  for (let before = -1; v.done !== before; assert.ok(days < 700)) { before = v.done; day(); }
  assert.equal(said.filter(n => n.grown).length, 6);
  assert.ok(v.done > 8000, `${v.done} buildings`);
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
        const tall = Math.max(w, deep) > 45 ? 280 : 124, c = [[0, 0], [w, 0], [0, deep], [w, deep]].map(([x, y]) => P.quarter(x, y, q)), X = c.map(([a, b]) => 2 * (a - b)), Y = c.map(([a, b]) => a + b);
        // cover() in view.js.
        for (const p of pieces) {
          const turned = P.turn(Object.assign(Object.create(Object.getPrototypeOf(p)), p, { P: p.P.slice() }), q), [x0, y0, x1, y1] = P.projectBox(P.pieceBBox(turned), 0, 0);
          assert.ok(x0 >= Math.min(...X) - 26 && x1 <= Math.max(...X) + 26 && y0 >= Math.min(...Y) - tall && y1 <= Math.max(...Y) + 12, `${sort} ${form} ${seed} from corner ${q}: ${[x0, y0, x1, y1].map(Math.round)}`);
        }
      }
    }
  }
  assert.equal(forms, 105);
});

test('people go home little by little when nobody is there, then the lights go out, and all of it comes back', () => {
  const v = Village.open(null, { key: key(3) }), real = world.Folk.person, lamps = [P.C('glow', 2), P.C('glow', 3)]; for (let i = 0; i < 4; i++) v.example();
  let about, now = 1e6; world.Folk.person = (id, x, y, o) => { (about[id] ||= []).push([x, y]); return real(id, x, y, o); };
  try {
    const view = Sprout.View(v), look = (resting, reduce = false) => { about = {}; const b = view.frame({ w: 700, h: 460, cam: { q: 0, x: 0, y: 0 }, now, dusk: true, reduce, resting, busy: !resting, climate: null, ripe: 0, select: 0, plan: null, budget: 0 }); return { people: Object.values(about).flat().length, lit: b.reduce((n, c) => n + lamps.includes(c), 0) }; };
    const pass = (seconds, resting) => {
      let seen, was = {}; for (const end = now + seconds; now < end;) { now += .1; seen = look(resting); for (const id in about) if (about[id].length === 1 && was[id]?.length === 1) assert.ok(Math.hypot(about[id][0][0] - was[id][0][0], about[id][0][1] - was[id][0][1]) < 1.5, 'nobody jumps'); was = about; }
      return seen;
    };
    const busy = pass(5, false), soon = pass(40, true); assert.equal(view.asleep, false); const gone = pass(80, true); assert.equal(view.asleep, true); const early = pass(12, false), back = pass(80, false); assert.equal(view.asleep, false);
    assert.ok(busy.people > 25 && soon.people < busy.people && soon.people > 0, 'one after the other'); assert.equal(gone.people, 0);
    assert.ok(soon.lit > busy.lit * .7 && gone.lit < busy.lit / 3, 'the lights go out last'); assert.ok(early.lit > gone.lit && early.people === 0, 'and come on first'); assert.ok(back.people > busy.people * .7 && back.lit > busy.lit * .9);
    // The display slept meanwhile, and nothing was drawn.
    view.rest(true, now); now += 3600; view.rest(false, now); assert.equal(look(false).people, 0); assert.ok(pass(90, false).people > busy.people * .7);
    // Without motion they are simply here or there.
    assert.equal(look(true, true).people, 0); assert.ok(look(false, true).people > 0);
  } finally { world.Folk.person = real; }
});

test('the sails of a mill lie along its wall from every corner', () => {
  const { turned } = world.House.sails(8);
  for (let q = 0; q < 4; q++) {
    // One step along the wall, on the screen.
    const [a, b] = P.quarter(1, 0, q), slope = (a + b) / (2 * (a - b)), { frames, ax, ay, slant } = turned(q);
    for (const px of [-12, 12]) assert.equal(frames[0][ay + Math.round(px * slope)][ax + px], 'k', `corner ${q}`);
    assert.equal(Math.sign(slant), Math.sign(slope));
  }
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
  // The shop's tallest reach far over what stands behind them.
  const rich = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse: 999 })), tower = Sprout.View(rich), before = frame(420, 260, { q: 0, x: 0, y: 0 }, tower), at = rich.select(put(rich, 'mage', 60, -60));
  for (const [x, y] of [[0, 0], [-60, -60], [at.x - 50, at.y - 50]]) { const cam = { q: 0, x, y }; assert.ok(inner(frame(420, 260, cam, tower), 420, 260) === inner(frame(420, 260, cam, Sprout.View(rich)), 420, 260), `the tower from ${[x, y]}`); }
  assert.notDeepEqual(frame(420, 260, { q: 0, x: at.x - 50, y: at.y - 50 }, tower), before);
  // Walls that go up a little, and fields that ripen in strips.
  const cam = { q: 3, x: 0, y: 0 }, near = () => same(700, 460, cam), going = () => v.state(11).sites.map(o => o.id).join(), ids = going();
  still.now++; frame(700, 460, cam); still.now--; // no more sparkle over what was just finished
  for (let i = 0; i < 12; i++) { v.record({ habits: { working: 60, typing: 30 }, now: 1e6 + i * 60, day: 11 }); near(); }
  assert.equal(going(), ids);
  cam.x = -40; cam.y = 6; near();
  Object.assign(still, { reduce: false, budget: 1, ripe: .9, now: 1e6 + 1 }); let strips = 0; do { frame(700, 460, cam); strips++; } while (view.baking);
  assert.ok(strips > 4); Object.assign(still, { reduce: true, budget: 0, now: 1e6 }); near();
});

test('a gauge fills over every building going up, and says what is still to be done', () => {
  const v = Village.open(null, { key: key(6) }); v.gift();
  for (let i = 1; i < 700; i++) v.record({ habits: { working: 60, switching: 1.6, typing: 14 }, now: i * 60, day: 0 });
  const view = Sprout.View(v), frame = signs => { view.frame({ w: 700, h: 460, cam: { q: 1, x: 0, y: 0 }, now: 1e6, dusk: false, reduce: true, busy: true, climate: null, ripe: 0, budget: 0, signs }); return view.signs; };
  assert.deepEqual(frame(0), []);
  for (const signs of [.5, 1]) {
    const all = frame(signs); assert.deepEqual(all.map(s => s.text).sort(), v.state(0).sites.map(o => o.left).sort());
    for (const { text } of all) assert.match(text, /^(업무 시간|화면 전환|타자) (\d+번|\d+분|\d+시간( \d+분)?) 더$/);
    for (const a of all) for (const b of all) assert.ok(a === b || Math.abs(a.x - b.x) >= 100 * signs || Math.abs(a.y - b.y) >= 16 * signs + 4, 'the words are clear of one another');
  }
  // It counts down with the work, and what is done has none.
  const minutes = text => { const [, h, m] = /(?:(\d+)시간)? ?(?:(\d+)분)? 더$/.exec(text); return (h || 0) * 60 + +(m || 0); };
  const of = () => v.state(0).sites.find(o => o.left.startsWith('업무 시간')), { id, left } = of(); let now = 700 * 60, last = minutes(left);
  while (v.state(0).sites.some(o => o.id === id)) { const at = minutes(v.left(id)); assert.ok(at <= last + 1, `${at} after ${last}`); last = at; v.record({ habits: { working: 60, switching: 1.6, typing: 14 }, now: now += 60, day: 0 }); }
  assert.ok(last <= 2, `done with ${last} minutes to go`); assert.equal(v.left(id), '');
});

test('a finished building leaves coins, and none is lost however long they lie there', () => {
  const v = Village.open(null, { key: key(5) }), gift = v.gift()[0].id, lying = () => v.state().coins, worth = it => it.design.sort === 'house' ? 1 : 3;
  assert.deepEqual([v.select(gift).coins, lying(), v.state().purse], [1, 1, 0]);
  assert.equal(v.collect(gift), 1); assert.equal(v.collect(gift), 0); assert.deepEqual([v.select(gift).coins, lying(), v.state().purse], [0, 0, 1]);
  for (let i = 0; i < 4; i++) v.example();
  const due = [...v.town.items.values()].filter(it => !it.fixed && it.part === 1 && it.id !== gift).reduce((sum, it) => sum + worth(it), 0);
  assert.equal(Object.keys(v.coins).length, 12); assert.equal(lying(), due);
  const [id, n] = Object.entries(v.coins)[5]; assert.ok(v.remove(+id)); assert.deepEqual([v.state().purse, lying()], [1 + n, due - n], 'nothing goes down with a building'); assert.ok(v.undo()); assert.equal(v.select(+id).coins, 0);
  const again = Village.open(v.save()); assert.deepEqual([again.state().purse, again.state().coins], [1 + n, due - n]); assert.equal(again.collect(), due - n); assert.equal(again.state().purse, due + 1);

  // They are drawn over their buildings, and pointing at one is pointing at its building.
  const view = Sprout.View(v), frame = signs => { view.frame({ w: 900, h: 600, cam: { q: 2, x: 0, y: 0 }, now: 1e6, dusk: false, reduce: true, busy: true, climate: null, ripe: 0, budget: 0, signs }); return view.coins; };
  assert.deepEqual(frame(0), []); const seen = frame(1); assert.ok(seen.length > 8);
  assert.equal(view.pick(seen[0].x, seen[0].y), seen[0].id); v.collect(); assert.deepEqual(frame(1), []);
});

test('the shop has one of each for a town, which waits in store until it is put up', () => {
  let v = Village.open(null, { key: key(5) }); v.gift();
  assert.deepEqual(Object.keys(Village.SHOP).sort(), Quarters.SOLD.flatMap(sort => Object.keys(Places.MAKE[sort].forms)).sort(), 'everything drawn is sold, once');
  assert.equal(v.buy('lambs'), false); assert.equal(v.buy('constructor'), false); assert.equal(v.spot('lambs', 0, 0), null); assert.equal(v.place('lambs', { X: 40, Y: 40, k: 0 }), 0, 'not paid for');
  for (let i = 0; i < 4; i++) v.example(); v.collect(); const purse = 4600; v = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse }));
  const others = standing(v), ware = form => v.shop().find(w => w.form === form), wonders = v.shop().filter(w => w.shelf !== '이야기');
  assert.equal(v.shop().reduce((sum, w) => sum + w.price, 0), purse); assert.equal(wonders.length, 50); assert.deepEqual([...new Set(v.shop().map(w => w.shelf))], Village.SHELVES);
  for (const { form, price } of v.shop()) { const before = v.state().purse; assert.ok(v.buy(form)); assert.equal(before - v.state().purse, price); assert.ok(ware(form).owned && !ware(form).here); assert.equal(v.buy(form), false, 'only one'); }
  assert.equal(v.state().purse, 0); assert.deepEqual(standing(v), others, 'nothing stands yet');
  // Every one of them is put up from the store, in fields of its own.
  v = Village.open(v.save()); const grounds = Array.from({ length: 121 }, (_, i) => [60 * (i % 11) - 300, 60 * Math.floor(i / 11) - 300]);
  for (const { form, name, tale, shelf } of v.shop()) {
    let spot; do spot = v.spot(form, ...grounds.pop(), grounds.length & 3); while (!spot.free || /보관함/.test(spot.note)); const id = v.place(form, spot), it = v.select(id);
    assert.deepEqual([it.name, it.sort, it.building, it.bought], [name, shelf === '이야기' ? '특별한 건물' : '세계 유산', false, true]); assert.ok(it.story.startsWith(tale)); assert.deepEqual([it.x, it.y], [spot.X + spot.W / 2, spot.Y + spot.D / 2]);
    assert.ok(ware(form).here); assert.equal(v.spot(form, 0, 0), null); assert.equal(v.place(form, spot), 0, 'only one'); assert.deepEqual(v.offers(id), []); assert.equal(v.history()[0].id, id);
  }
  const taken = new Set(); for (const it of v.town.items.values()) for (let x = it.X; x < it.X + it.W; x++) for (let y = it.Y; y < it.Y + it.D; y++) { assert.ok(!taken.has(x * 5000 + y)); taken.add(x * 5000 + y); }
  const now = JSON.parse(v.save()); assert.deepEqual(standing(Village.open(v.save())), standing(v));

  // A town from before the shop starts with nothing in its purse.
  const { purse: _, coins, owned, ...old } = now; old.items = old.items.filter(it => others.some(([id]) => id === it.id)); const later = Village.open(JSON.stringify(old)); assert.deepEqual([later.state().purse, later.state().coins], [0, 0]);
  for (const bad of [{ purse: -1 }, { purse: '9' }, { coins: { 3: .5 } }, { owned: ['toString'] }]) assert.throws(() => Village.open(JSON.stringify({ ...now, ...bad })), /purse/);
});

test('what was bought goes up anywhere, and what stands there falls', () => {
  const v = Village.open(null, { key: key(5) }); v.gift(); for (let i = 0; i < 8; i++) v.example();
  const rich = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse: 999 })), before = standing(rich), { homes, big, coins } = rich.state(), T = rich.town, half = f => rich.shop().filter(w => w[f]).map(w => w.form); assert.ok(rich.buy('castle') && rich.buy('dragon'));
  const [near, spot] = [...T.items.values()].filter(it => it.design.sort === 'house' && rich.coins[it.id]).map(it => [it, rich.spot('castle', it.X + it.W / 2, it.Y + it.D / 2, 1)]).find(([, to]) => to.falls.length > 1), at = [near.X + near.W / 2, near.Y + near.D / 2]; assert.equal(spot.note, `여기에 지으면 건물 ${spot.falls.length}채가 무너져요.`); assert.ok(Math.hypot(spot.X + 28 - at[0], spot.Y + 28 - at[1]) < 8, 'where it was asked for');
  const lying = spot.falls.reduce((sum, id) => sum + (rich.coins[id] || 0), 0), id = rich.place('castle', spot); assert.ok(lying > 0);
  assert.deepEqual([rich.state().homes + rich.state().big, rich.state().purse, rich.state().coins], [homes + big - spot.falls.length + 1, 999 - 240 - 160 + lying, coins - lying], 'their coins are picked up'); for (const fell of spot.falls) assert.equal(rich.select(fell), null);
  assert.deepEqual(standing(Village.open(rich.save())), standing(rich));

  // What was bought itself goes back into store, and everything comes back when the change is taken back.
  const over = rich.spot('dragon', spot.X + 28, spot.Y + 28, 0); assert.deepEqual([over.falls, over.note], [[id], '보관함으로 돌아가는 건물: 왕의 성.']);
  assert.ok(rich.place('dragon', over)); assert.deepEqual(half('here'), ['dragon']); assert.ok(rich.spot('castle', 0, 200)); assert.ok(rich.undo()); assert.deepEqual(half('here'), ['castle']);
  assert.ok(rich.undo()); assert.deepEqual(standing(rich), before); assert.deepEqual(half('owned'), ['dragon', 'castle']); assert.deepEqual(half('here'), []);

  // Not on the square, not past the rim and not over what is going up. Houses still want free ground.
  const site = T.items.get(rich.sites[0].id), land = T.half, on = (X, Y) => rich.place('castle', { X, Y, k: 0 }); assert.equal(on(-28, -28), 0); assert.equal(on(land - 30, 0), 0); assert.equal(on(site.X, site.Y), 0); assert.ok(!rich.spot('castle', 0, 0).free); assert.match(rich.spot('castle', 0, 0).note, /광장/);
  const other = [...T.items.values()].find(it => it !== near && it.design.sort === 'house' && it.part === 1); assert.equal(rich.move(near.id, { X: other.X, Y: other.Y, k: near.k }), false); assert.deepEqual(standing(rich), before);

  // Moved onto others it does the same, and it turns where it stands.
  const field = rich.place('castle', rich.spot('castle', 0, 230)), to = rich.spot(field, ...at); assert.ok(to.falls.length); assert.ok(rich.move(field, to)); assert.ok(rich.turn(field)); const { X, Y, k } = T.items.get(field); assert.deepEqual([X, Y, k], [to.X, to.Y, 1]);
  for (let i = 0; i < 3; i++) assert.ok(rich.undo()); assert.deepEqual(standing(rich), before);
  // The town grows on round it.
  rich.place('castle', spot); for (let i = 0; i < 4; i++) rich.example(); assert.deepEqual(half('here'), ['castle']); assert.ok(rich.state().homes > homes);
});

test('what falls sinks into dust, and nothing of it stays in the picture', () => {
  const v = Village.open(null, { key: key(5) }); v.gift(); for (let i = 0; i < 4; i++) v.example(); v.collect(); const rich = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse: 999 })); assert.ok(rich.buy('dragon'));
  const spot = [...rich.town.items.values()].map(it => rich.spot('dragon', it.X, it.Y, 0)).find(to => to.falls.length > 2), cam = { q: 0, x: spot.X, y: spot.Y }; let now = 1e6;
  const frame = (view, more) => Buffer.from(view.frame({ w: 420, h: 300, cam, now, dusk: false, busy: true, climate: null, ripe: 0, budget: 0, ...more })), view = Sprout.View(rich), calm = { reduce: true, resting: true }; // nobody is out
  const bare = frame(view, calm); assert.notDeepEqual(frame(view, { ...calm, plan: spot }), bare, 'it is shown where it would stand'); assert.deepEqual(frame(view, calm), bare, 'and nothing of that stays');
  frame(view); rich.place('dragon', spot); now += .05; const standing = frame(view); assert.ok(view.rising); now += .4; assert.notDeepEqual(frame(view), standing);
  for (let i = 0; i < 60; i++) { now += .25; frame(view); } assert.ok(!view.rising); const inner = b => Array.from({ length: 298 }, (_, y) => b.toString('latin1', (y + 1) * 420 + 1, (y + 2) * 420 - 1)).join(''); assert.ok(inner(frame(view, calm)) === inner(frame(Sprout.View(rich), calm)));
  rich.undo(); assert.ok(inner(frame(view, calm)) === inner(bare), 'without moving anything it is all back at once');
});

test('people walk round what was built over their street', () => {
  const v = Village.open(null, { key: key(5) }); v.gift(); for (let i = 0; i < 8; i++) v.example();
  const rich = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse: 999 })), T = rich.town, homes = [...T.items.values()].filter(it => it.design.sort === 'house' && it.part === 1); assert.ok(rich.buy('castle'));
  const ways = new Map(homes.map(it => [it, T.walk(it)])), busy = new Map(); for (const way of ways.values()) for (const n of way) if (n.next && Math.hypot(n.x, n.y) > 75) busy.set(n, (busy.get(n) || 0) + 1);
  // On the street outside the square that most of them take.
  const [mid] = [...busy].sort((a, b) => b[1] - a[1]).find(([n]) => rich.place('castle', { X: n.x - 28, Y: n.y - 28, k: 0 })), castle = [...T.items.values()].find(it => it.design.form === 'castle'), inside = n => n.x >= castle.X && n.y >= castle.Y && n.x < castle.X + castle.W && n.y < castle.Y + castle.D;
  assert.ok(inside(mid)); let round = 0, home = 0;
  for (const it of homes) if (T.items.has(it.id)) {
    const was = ways.get(it), way = T.walk(it); if (!was.some(inside)) { assert.deepEqual(way, was); continue; } round++; assert.ok(way.every(n => !n.next || !inside(n)));
    for (let i = 1; i < way.length; i++) if (way[i].next && way[i - 1].next) assert.ok(way[i].next.includes(way[i - 1]), 'a step at a time'); if (way.length && way.at(-1).far < way.find(n => n.next).far - 20) home++;
  }
  assert.ok(round > 3 && home > 0, `${round} go another way`);
  // Its ground is its own, not the street under it, and nobody builds with a front to a street that is gone.
  assert.equal(T.under(mid.x, mid.y), castle); for (let i = 0; i < 6; i++) rich.example();
  rich.remove(castle.id); for (const it of homes) if (T.items.has(it.id)) assert.deepEqual(T.walk(it), ways.get(it), 'the old way is back');
});

test('the houses round a block share a yard where none of them reaches, and it makes way for anything', () => {
  const v = Village.open(null, { key: key(5) }); v.gift(); for (let i = 0; i < 16; i++) v.example();
  const rich = Village.open(JSON.stringify({ ...JSON.parse(v.save()), purse: 999 })), T = rich.town, text = rich.save(), lie = town => { town.tend(); return [...town.yards.values()].map(({ id, X, Y, W, D }) => [id, X, Y, W, D]).sort((a, b) => a[0] - b[0]); }, was = lie(T);
  assert.ok(was.length > 2, `${was.length} yards`); assert.deepEqual(was, lie(v.town), 'the same ones when the town opens again'); assert.equal(rich.save(), text, 'nothing is kept of them');
  for (const [, X, Y, W, D] of was) { assert.ok(W > 12 && D > 12); assert.deepEqual(T.below(X, Y, W, D), [], 'on free ground, off the streets'); }

  // Whoever is there goes home by a back door, and there is nothing to choose on it.
  const all = [...T.yards.values()].sort((a, b) => b.W * b.D - a.W * a.D), [yard] = all, cam = { q: 0, x: yard.X + yard.W / 2, y: yard.Y + yard.D / 2 }; let out = 0;
  for (const it of all) for (const s of T.body(it).sprites) if (s.type === 'person') { const way = T.out(it, s.x, s.y), [x, y] = way.at(-1); out++; assert.ok(way.length > 1 && [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([a, b]) => T.under(x + a, y + b)), 'to a house'); }
  const crowd = [...T.items.values()].filter(it => it.design.sort !== 'house').flatMap(it => T.body(it).sprites.filter(s => s.type === 'person').map(s => T.out(it, s.x, s.y).length > 1)); assert.ok(crowd.filter(Boolean).length > crowd.length * .9, 'and nearly everybody finds the way out of a market');
  const view = Sprout.View(rich), frame = (view, cam) => Buffer.from(view.frame({ w: 420, h: 300, cam, now: 1e6, dusk: false, reduce: true, resting: true, busy: false, climate: null, ripe: 0, budget: 0 })), inner = b => Array.from({ length: 298 }, (_, y) => b.toString('latin1', (y + 1) * 420 + 1, (y + 2) * 420 - 1)).join('');
  const same = () => assert.ok(inner(frame(view, cam)) === inner(frame(Sprout.View(rich), cam)), 'drawn like new'); assert.ok(out > 3); frame(view, cam); for (let y = 0; y < 300; y += 3) for (let x = 0; x < 420; x += 3) assert.ok(view.pick(x, y) >= 0);

  // It stays when a house beside it is torn down, and is gone when something else stands there, without a word about it.
  const beside = [...T.items.values()].find(it => it.design.sort === 'house' && it.part === 1 && it.X <= yard.X + yard.W && it.X + it.W >= yard.X && it.Y <= yard.Y + yard.D && it.Y + it.D >= yard.Y);
  assert.ok(rich.remove(beside.id)); same(); assert.equal(T.yards.get(yard.id), yard); assert.ok(rich.undo()); same();
  assert.ok(rich.buy('dragon')); const spot = rich.spot('dragon', cam.x, cam.y, 0), id = rich.place('dragon', spot); assert.ok(id); same(); const now = T.yards.get(yard.id); assert.ok(!now || T.below(now.X, now.Y, now.W, now.D).length === 0);
  assert.equal(T.under(cam.x, cam.y).id, id); assert.ok(rich.undo()); same(); assert.deepEqual(lie(T), was);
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
    t => { houses(t)[0].d.look.ornaments = 'media'; }, t => { houses(t)[0].d.look.door = 7; }, t => { t.items.find(it => it.d.form).d.form = '__proto__'; }, t => { t.why[3].by = 'constructor'; }, t => { t.why[3].mix = { typing: 'x' }; }]) assert.throws(broken(change), undefined, change.toString());
});

test('the houses of an older town all move over, except what cannot be read', () => {
  const was = JSON.parse(old), standing = was.buildings.filter(b => b.demolition == null).length;
  const moved = Village.open(null, { key: key(1), was: old });
  assert.equal(moved.state().homes, standing);
  for (const it of moved.town.items.values()) if (!it.fixed) assert.equal(/이사 온/.test(moved.select(it.id).story), it.design.sort === 'house');
  was.buildings[0] = null;
  was.buildings[1].design.kind = 'toString';
  was.buildings[2].design.look = { wall: 'constructor' };
  assert.equal(Village.open(null, { key: key(1), was }).state().homes, standing - 3);
  assert.equal(Village.open(null, { key: key(1), was: { buildings: 'none' } }).done, 0);
});

// ClimateTests.testTheBrowserVersionHasTheSameSky holds the Mac to the same numbers.
const KOREAN = /[가-힣]/, source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('whatever is written for somebody to read is there in every language', () => {
  const all = { Words: { ...Words, add(table) { for (const key in table) { assert.ok(!Words.TABLE.has(key), 'twice: ' + key); Words.TABLE.set(key, table[key]); } } } };
  for (const path of ['../mac/Sources/SproutTown/JS/words-mac.js', 'words.js']) new Function(source(path)).call(all);
  const values = text => [...new Set(text.match(/\{\d/g))].sort().join();
  for (const [key, others] of Words.TABLE) {
    assert.equal(others.length, 3, key);
    for (const text of others) assert.ok(text && !KOREAN.test(text) && values(text) === values(key), `${key}: ${text}`);
  }
  // Nothing Korean is written past `say`, but for the names the shelves go by and what only the makers of pictures use.
  const swift = '../mac/Sources/', files = readdirSync(new URL(swift, import.meta.url), { recursive: true }).filter(name => /\.swift$/.test(name) && !/(CaptureRecording|Screenshots|TextShape)\.swift$/.test(name)).map(name => swift + name);
  let said = 0;
  for (const path of [...files, 'page.js', 'worker.js']) for (const line of source(path).split('\n')) {
    if (/^\s*(\/\/|\/?\*)|static let store|var shelf|const KEPT|\(\.\w+, #"|\(nil, #"/.test(line)) continue;
    for (const [whole, before, , text] of line.replace(/ \/\/ .*/, '').matchAll(/(say\()?(["'`])((?:\\.|(?!\2).)*)\2/g)) if (KOREAN.test(text) && path !== swift + 'SproutTown/Words.swift') { assert.ok(before && Words.TABLE.has(text), `${path}: ${whole}`); said++; }
  }
  for (const [, text, name] of source('page.html').replace(/<select id="language">.*<\/select>/, '').matchAll(/>([^<]+)|(?:title|aria-label)="([^"]+)"/g)) if (KOREAN.test(text ?? name)) { assert.ok(Words.TABLE.has((text ?? name).trim()), text ?? name); said++; }
  assert.ok(said > 250, String(said));
});

test('the town speaks the language of whoever reads it', () => {
  assert.deepEqual([['ja-JP', 'en-US'], ['fr-FR', 'zh-Hant-TW'], ['fr-FR'], [], ['kok-IN', 'ko']].map(Words.pick), ['ja', 'zh', 'en', 'en', 'ko']);
  const { say, speak } = Words; speak('en');
  assert.deepEqual([1, 2].map(n => say('금화 {0}닢', n)), ['1 coin', '2 coins']); assert.equal(say('{0} 완성!', '$&'), '$& finished!');
  let korean = '';
  try {
    for (const language of Words.LANGUAGES) {
      speak(language); const v = Village.open(null, { key: key(9) }), heard = [...v.gift()], any = Object.keys(P.MAT)[0], look = { wall: any, wall2: any, roof: any, door: 0, ornaments: [] };
      for (const tag of ['', 'buildError', 'tutorial', 'schedule', 'inventory', 'expenses', 'palette']) heard.push(v.capture({ kind: 'photo', size: 'S', look: { ...look, tag } }));
      for (let i = 0; i < 40; i++) heard.push(...v.example(), ...v.sites.map(it => v.select(it.id)));
      heard.push(...v.record({ habits: Village.usual(20000), guess: true, now: 1e9, day: 90 }), v.state(90), v.history(), v.shop(), Village.NAMES.map(Village.leads)); v.collect();
      for (const form of ['lambs', 'cockaigne']) { assert.ok(v.buy(form)); for (const [x, y] of [[0, 0], [40, 20], [30, -50]]) heard.push(v.spot(form, x, y, 0)); heard.push(v.select(v.place(form, v.spot(form, 60, 20, 0)))); }
      for (const sort in Places.MAKE) for (const form in Places.MAKE[sort].forms) heard.push(Village.nameOf({ sort, form }));
      for (const kind of ['cottage', 'book', 'store', 'smithy', 'clock', 'photo']) heard.push(Village.nameOf({ sort: 'house', kind }));
      const save = JSON.parse(v.save()); delete save.why; heard.push(Village.open(save).history()[0]);
      // Shelves go by their Korean names and are put into words by whoever shows them.
      const words = JSON.stringify(heard, (name, value) => name === 'shelf' ? say(value) : value);
      if (language === 'ko') korean = v.save(); else { assert.doesNotMatch(words, KOREAN, language); assert.equal(v.save(), korean); }
    }
  } finally { speak('ko'); }
});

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

test('the page picks up coins and buys from the shop', () => {
  const page = start(), { tell } = page, v = Village.open(null, { key: key(5) }); v.gift(); for (let i = 0; i < 3; i++) v.example();
  tell({ type: 'open', text: v.save() }); const { coins } = page.notes(); assert.ok(coins > 30); assert.equal(page.notes().purse, 0);
  tell({ type: 'frame', pw: 1366, ph: 768, reduce: true, dots: 1, spent: 0, buffer: null }); const { w, h } = page.of('frame');
  tell({ type: 'edit', on: true });
  let first; for (let y = 4; !first && y < h; y += 5) for (let x = 4; !first && x < w; x += 5) { tell({ type: 'down', x, y }); tell({ type: 'up', x, y }); if (page.notes()?.purse) first = page.notes(); }
  assert.match(first.message, /^금화 \d+닢을 받았어요\.$/); assert.equal(first.purse + first.coins, coins); assert.equal(first.chosen, null);
  tell({ type: 'collect' }); assert.deepEqual([page.notes().purse, page.notes().coins], [coins, 0]);
  tell({ type: 'shop', on: true }); assert.equal(page.of('wares').wares.length, 9); assert.equal(page.notes().shop.length, 9);
  tell({ type: 'shop', on: true, shelf: '아메리카 · 태평양' }); assert.deepEqual(page.of('wares').wares.map(w => w.form), page.notes().shop.map(w => w.form)); assert.equal(page.notes().shop.length, 4); assert.equal(page.notes().shelf, page.notes().shelves.at(-1));
  tell({ type: 'buy', form: 'castle' }); assert.equal(page.save(), undefined); assert.equal(page.notes(), undefined, 'too dear');
  tell({ type: 'buy', form: 'lambs' }); let now = page.notes(); assert.deepEqual([now.purse, now.kept, now.chosen], [coins - 30, 1, null]); assert.match(now.message, /^양이 열리는 나무: 보관함에/); assert.equal(JSON.parse(page.save().text).purse, coins - 30);
  tell({ type: 'shop', on: true, shelf: now.shelves[0] }); assert.deepEqual(page.notes().shop.map(w => w.form), ['lambs']);

  // A spot is looked for with the mouse, and a finger shows it before it builds there.
  const draw = () => { tell({ type: 'frame', pw: 1366, ph: 768, reduce: true, dots: 1, spent: 0, buffer: null }); return Buffer.from(page.of('frame').pixels); }, count = () => JSON.parse(page.save().text).items.length, bare = draw();
  tell({ type: 'place', form: 'castle' }); assert.equal(page.notes()?.placing ?? null, null, 'not in store');
  tell({ type: 'place', form: 'lambs' }); now = page.notes(); assert.deepEqual([now.placing, now.shop], ['양이 열리는 나무', null]); assert.notDeepEqual(draw(), bare);
  let over; for (let x = 40; !over && x < w; x += 20) { tell({ type: 'over', x, y: Math.floor(h * .3) }); const { message } = page.notes() || {}; if (/무너져요/.test(message)) over = { x, y: Math.floor(h * .3) }; } assert.ok(over);
  const tap = ({ x, y }) => { tell({ type: 'down', x, y }); tell({ type: 'up', x, y }); };
  tap({ x: w - over.x, y: h - over.y }); assert.equal(page.save(), undefined, 'shown first'); tell({ type: 'turnBuilding' }); tap(over); assert.equal(page.save(), undefined); assert.match(page.notes().message, /무너져요/); tap(over);
  now = page.notes(); assert.deepEqual([now.chosen.name, now.chosen.bought, now.placing, now.kept], ['양이 열리는 나무', true, null, 0]); assert.match(now.message, /공사를 시작했어요.*무너진 건물도/); const fewer = count();
  tell({ type: 'undo' }); assert.ok(count() > fewer); assert.equal(page.notes().kept, 1);
  // The keys do as well: it keeps to the middle.
  tell({ type: 'place', form: 'lambs' }); tell({ type: 'pan', right: -300, down: 0 }); tell({ type: 'put' }); assert.equal(page.notes().chosen.name, '양이 열리는 나무');
  tell({ type: 'remove' }); assert.match(page.notes().message, /보관함에 넣었어요/); assert.equal(page.notes()?.kept ?? 1, 1);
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
  tell({ type: 'down', x: at[0], y: at[1] }); tell({ type: 'drag', x: w >> 1, y: (h >> 1) + 8 });
  assert.match(page.notes().message, /놓을 수 없어요/); tell({ type: 'up', x: w >> 1, y: (h >> 1) + 8 }); assert.equal(page.notes(), undefined, 'it still says so');
  assert.equal(page.save(), undefined);
  tell({ type: 'remove' });
  assert.equal(JSON.parse(page.save().text).items.length, village.items.length - 1);

  // A file that is no town changes nothing.
  for (const text of ['{}', 'null', '"town"', 'nonsense', '{"key":"oops","buildings":[]}']) {
    tell({ type: 'open', text, imported: true });
    assert.deepEqual(page.said.map(m => m.type), ['unreadable'], text);
  }
});
