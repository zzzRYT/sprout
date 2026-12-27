// node --test web/test.mjs: town.js plays the same game as the Mac's rules, and refuses files it could not play on.
process.env.TZ = 'Asia/Seoul';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { scripts } from './build.mjs';

const world = {};
new Function(scripts()).call(world);
const T = world.SproutTown, Engine = world.SproutEngine;
const fixture = JSON.parse(readFileSync(new URL('parity.json', import.meta.url), 'utf8'));

// Counts by kind are saved in no particular order.
function town(json) {
  const t = JSON.parse(json), counts = {};
  for (let i = 0; i < t.perKind.length; i += 2) counts[t.perKind[i]] = t.perKind[i + 1];
  return { ...t, perKind: counts };
}

function act(t, { what, number: n = 0 }, wall) {
  const h = t.helper, some = list => list.length ? list[n % list.length] : 0, ids = (list, test = () => true) => some((list || []).filter(test).map(x => x.id));
  const all = { first: () => T.startFirstCottage(t, t.clock), speed: () => { T.setSpeed(t, n, wall); }, work: () => { T.work(t, n, wall); }, leave: () => { T.work(t, n, wall, 300); },
    demolish: () => { T.demolish(t, some(t.buildings.filter(b => b.done && b.demolition == null && b.mergedInto == null)
      .concat(T.monuments(t).filter(m => m.demolition == null)).map(b => b.serial)), t.clock); } };
  if (all[what]) return all[what]();
  const value = { prefer: () => ids(h?.wishes), pass: () => ids(h?.wishes), tend: () => ids(h?.favors) }[what];
  if (value) T.help(t, [what, value()], wall);
  return null;
}

for (const play of fixture.plays) {
  test('the same town as on a Mac: ' + play.name, () => {
    const draw = Engine.frame;
    let last;
    Engine.frame = json => { last = JSON.parse(json); return draw(json); };
    let t = play.save ? T.load(play.save) : T.create([...Buffer.from(play.key, 'base64')], play.start), wall = play.start, delivery = null;
    play.steps.forEach((step, i) => {
      wall += step.after;
      T.tick(t, wall);
      delivery = act(t, step, wall) ?? delivery;
      for (let reply; (reply = T.grow(t, T.handoff));) if (reply.building != null) delivery = { start: t.clock, count: 3, target: reply.building };
      if (i % 10 === 9) {
        assert.deepEqual([t.clock, T.board(t).materials, T.board(t).thanks, t.built, t.population, t.buildings.length, T.monuments(t).length, t.helper?.issued ?? 0],
          play.tallies[(i - 9) / 10], `after ${i + 1} steps`);
      }
      const e = play.ends.findIndex(end => end.steps === i + 1), end = play.ends[e];
      if (!end) return;
      // A town may close and open again at any moment.
      const expected = town(end.town), saved = town(T.save(t));
      delete saved.preservedTravel; delete expected.preservedTravel;
      assert.deepEqual(saved, expected);
      t = T.load(T.save(t));
      const b = T.board(t);
      assert.deepEqual({ materials: b.materials, thanks: b.thanks, feasting: b.feasting, next: b.next ? [b.next.name, b.next.thanks] : [],
        wishes: b.wishes.map(w => [w.who, w.text, w.cost, w.crowded]), favors: b.favors.map(f => f.text), current: b.current ?? 0, habit: b.habit ?? '',
        homes: T.homes(t), shortage: T.shortage(t), occupied: T.occupied(t), vacancies: T.vacancies(t),
        names: t.buildings.filter(x => x.done && x.demolition == null && x.mergedInto == null).slice(-20).map(x => T.selection(t, x.serial).name.split('의 ').at(-1))
          .concat(T.monuments(t).map(T.landmarkName)) }, JSON.parse(end.board));
      const picture = T.frame(t, { deliveries: delivery ? [delivery] : [], now: t.clock, width: 748, height: 484 + e, dusk: T.isDusk(wall), speed: T.speed(t), climate: T.climate(t, wall) });
      assert.equal(picture.length, 748 * (484 + e));
      const frame = JSON.parse(end.frame);
      for (const key in frame.climate) if (typeof frame.climate[key] === 'number') assert.ok(Math.abs(frame.climate[key] - last.climate[key]) < 1e-9, key);
      assert.deepEqual({ ...last, climate: 0 }, { ...frame, climate: 0 });
    });
    Engine.frame = draw;
  });
}

test('the same trades for the same habits as on a Mac', () => assert.deepEqual(T.HABITS.map(habit => habit.join(' ')), fixture.habits));

test('the same sky as on a Mac', () => {
  const t = T.create([...Buffer.from('sprout-demo-key!')], 0);
  for (const { at, season, weather, values, names } of fixture.skies) {
    const c = T.climate(t, at, { season, weather });
    assert.deepEqual([c.from, c.to], names);
    [c.mix, c.rain, c.snow, c.cover, c.wet].forEach((v, i) => assert.ok(Math.abs(v - values[i]) < 1e-9, `${at} ${i}: ${v} for ${values[i]}`));
  }
});

test('a file the rules could stumble over is refused', () => {
  const good = fixture.plays.at(-1).ends.at(-1).town, broken = change => { const t = JSON.parse(good); change(t); return () => T.load(JSON.stringify(t)); };
  T.load(good);
  for (const text of ['', 'null', '[]', '{}', '"town"', '{"key":"AAAA"}']) assert.throws(() => T.load(text), undefined, text);
  assert.throws(broken(t => { t.population = 1e9; }));
  assert.throws(broken(t => { t.buildings[3].lot = 5000; }));
  assert.throws(broken(t => { t.buildings[3].design.kind = '__proto__'; }));
  assert.throws(broken(t => { t.buildings.pop(); }));
  assert.throws(broken(t => { t.built += 1; }));
  assert.throws(broken(t => { t.clock = null; }));
  assert.throws(broken(t => { t.helper.wishes[0].tier = 7; }));
  assert.throws(broken(t => { t.helper.habits = [1, 2, '3']; }));
  assert.throws(broken(t => { t.helper.spare = 1e300; }));
  // One from when the user wrote down things to do still opens, without them.
  const old = JSON.parse(good);
  Object.assign(old.helper, { chores: [{ id: 1, title: '장보기' }], newcomers: 2 });
  assert.equal(T.load(JSON.stringify(old)).helper.chores, undefined);
  assert.throws(broken(t => { t.landmarks[0].consumed = [0]; }));
});

test('pressing whoever calls in the picture helps them', () => {
  let live;
  const said = [], self = Object.assign({ postMessage: message => said.push(message), setInterval: action => { live = action; } }, world);
  new Function(readFileSync(new URL('worker.js', import.meta.url), 'utf8')).call(self);
  const tell = data => { said.length = 0; self.onmessage({ data }); return said; }, of = type => said.find(m => m.type === type);
  const saved = JSON.parse(fixture.plays[0].ends.at(-1).town);
  saved.wallClock = Date.now() / 1000 - T.EPOCH;
  tell({ type: 'open', text: JSON.stringify(saved) });
  assert.ok(of('opened') && of('save'));
  tell({ type: 'frame', pw: 1496, ph: 968, reduce: true, spent: 0, buffer: null });
  const { width, height, scale, rate, pixels } = of('frame');
  assert.deepEqual([width, height, scale, rate, pixels.byteLength], [748, 484, 2, 1, 748 * 484 * 4]);
  let at;
  for (let i = 0; !at && i < width * height; i++) if (Engine.asks(i % width, Math.floor(i / width)) > 0) at = [i % width, Math.floor(i / width)];
  tell({ type: 'point', x: at[0], y: at[1], press: true });
  assert.equal(JSON.parse(of('save').text).helper.thanks, saved.helper.thanks + 1);
  // It grows while someone is there, and not while the town is out of sight or the computer slept.
  const now = Date.now, seconds = () => JSON.parse(of('save').text).journal.seconds, passed = s => { const t = Date.now() + s * 1000; Date.now = () => t; said.length = 0; live(); };
  try {
    passed(30);
    const before = seconds();
    passed(60);
    assert.ok(Math.abs(seconds() - before - 60) < 1);
    passed(3600);
    assert.deepEqual(said, []);
    tell({ type: 'seen', on: false });
    passed(60);
    assert.deepEqual(said, []);
  } finally { Date.now = now; }
  // A file that is no town changes nothing.
  tell({ type: 'open', text: '{}', imported: true });
  assert.deepEqual(said.map(m => m.type), ['unreadable']);
});
