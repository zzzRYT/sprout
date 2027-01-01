/* The town behind the page. It is the Mac app's own rules and pictures: a month at the computer is lived through once when
 * the page opens, and then as much of it stands as the page is scrolled. */
(function (self) {
  'use strict';
  const { Village, Sprout, Quarters, PixelGen } = self;
  const palette = new Uint32Array(new Uint8Array(Sprout.palette().flatMap(rgb => [...rgb, 255])).buffer);

  // ---- a month of ordinary days, five and a half hours each, ten minutes at a time

  const KEY = '00000021000000005370726f75742121', DAYS = 30, STEP = 600;
  const TIMED = ['working', 'typing', 'clicking', 'scrolling'];
  const amount = (habit, n) => {
    if (!TIMED.includes(habit)) return Math.round(n) + '번';
    const m = Math.round(n / 60);
    return m < 60 ? m + '분' : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`;
  };
  function month() {
    const life = Village.open(null, { key: KEY }), usual = Village.usual(STEP), roads = new Map(), when = [];
    let now = 0;
    const look = day => {
      const { blocks, items } = life.town, { habits } = life.state(day).today;
      for (const id of items.keys()) if (!roads.has(id)) roads.set(id, blocks.length);
      while (when.length < life.done) when.push({ day: day + 1, habits: Village.NAMES.map(h => amount(h, habits[h] || 0)) });
    };
    life.gift();
    look(0);
    for (let day = 0; day < DAYS; day++) {
      // No two days are alike: one is for writing, the next for pictures.
      const q = PixelGen.rng(day * 977 + 5), much = Object.fromEntries(Village.NAMES.map(h => [h, h === 'working' ? 1 : 0.4 + q.int(0, 12) / 10]));
      now = day * 86400 + 32400;
      for (let step = 1; step <= 33; step++) {
        now += STEP + (step % 9 === 1 && step > 1 ? 600 : 0);
        life.record({ habits: Object.fromEntries(Object.entries(usual).map(([h, n]) => [h, n * much[h]])), now, day });
        look(day);
      }
    }
    const { items, blocks } = JSON.parse(life.save());
    const homes = items.filter(it => !it.d.heart && !life.select(it.id).building).map((it, i) => {
      const { name, story, sort } = life.select(it.id);
      return { ...it, name, why: story.split('\n')[0].replace(/\.$/, ''), house: !sort, roads: roads.get(it.id), ...when[i] };
    });
    return { seed: life.seed, homes, blocks };
  }

  // ---- as much of it as is asked for

  /* A view lets a building it has not seen go up piece by piece, and knows them by their numbers. So those that should
   * simply stand there keep a small number, and those to be watched get the next large one. */
  const HEART = 1000, RISING = 4;
  function Show(life = month()) {
    const world = { town: null }, view = Sprout.View(world), S = { life, view, world };
    let up = [], serial = HEART, rising = [], clock = 0, still = 0, climate = null, rest = { on: false, since: -1e9 };

    function put(watch) {
      const home = life.homes[up.length], T = world.town;
      for (let i = T.blocks.length; i < home.roads; i++) T.open(life.blocks[i]);
      const it = T.put(home.d, home.X, home.Y, home.k, watch ? ++serial : home.id);
      up.push(it);
      if (watch) rising.push(clock + (home.house ? 8 : 13));
    }
    function lay(n) {
      world.town = Quarters.Town(life.seed, 0);
      world.town.heart(HEART);
      up = []; rising = [];
      while (up.length < n) put(false);
    }

    function grow(n, reduce, dt) {
      const behind = n - up.length;
      still = behind ? 0 : still + dt;
      // One by one before the reader's eyes, or in waves, each painted before the next.
      if (behind > 0 && behind <= RISING && !reduce) while (up.length < n) put(rising.length < RISING);
      else if (behind > 0 && (reduce || !view.baking)) for (let i = Math.ceil(behind / 3); i > 0; i--) put(false);
      if (behind < 0) for (let i = Math.max(1, Math.ceil(-behind * 0.2)); i > 0; i--) world.town.remove(up.pop());
      // Streets can't be taken up again, so once the reader rests the town is laid anew with only those it has.
      if (still > 0.25 && world.town.blocks.length > Math.max(1, up.length ? life.homes[up.length - 1].roads : 1)) lay(up.length);
      if (reduce && behind) grow(n, reduce, dt);
    }

    /// Where a sign for a building stands: above its roof, in pixels of the picture.
    function sign(i, { w, h, cam }) {
      const it = up[i];
      if (!it) return null;
      const roof = it.roof ??= Math.max(...world.town.body(it).pieces.map(p => PixelGen.pieceBBox(p)[5]), 0);
      const [a, b] = PixelGen.quarter(cam.x, cam.y, cam.q), [x, y] = PixelGen.quarter(it.X + it.W / 2, it.Y + it.D / 2, cam.q);
      return [Math.round(w / 2 - 2 * (a - b)) + 2 * (x - y), Math.round(h / 2 - a - b) + 14 + x + y - roof];
    }

    /* One picture. `dt` is how long the reader has watched since the last; `at` is the height of the square in it, from 0 to 1. */
    S.frame = ({ w, h, at = 0.5, q = 0, n, dt = 0, sky = null, dusk = false, resting = false, reduce = false, signs = [], budget }) => {
      // Time runs faster while there is something to wait for: a house going up, or everybody on the way home.
      if (rest.on !== resting) rest = { on: resting, since: clock };
      rising = rising.filter(end => end > clock);
      clock += dt * (reduce ? 1 : clock - rest.since < (resting ? 95 : 65) ? 16 : rising.length ? 5 : 1);
      if (!world.town) lay(n);
      grow(n, reduce, dt);
      // A new season is painted from the top down; the next step of it waits until that is done.
      if (!view.baking || !climate) climate = sky;
      const down = (0.5 - at) * h / 2, [x, y] = PixelGen.unturn(down, down, q), cam = { q, x, y };
      const picture = view.frame({ w, h, cam, now: clock, dusk, reduce, resting, busy: !resting, climate, ripe: 0.2, budget });
      return { picture, n: up.length, signs: signs.map(i => sign(i, { w, h, cam })), busy: view.baking || view.rising || climate !== sky || up.length !== n || clock - rest.since < 95 };
    };
    return S;
  }
  self.Show = Show;

  // ---- in the page

  if (!self.postMessage) return;
  let show = null, last = 0;
  self.onmessage = ({ data: { buffer, ...ask } }) => {
    const began = performance.now();
    if (!show) {
      show = Show();
      self.postMessage({ homes: show.life.homes.map(({ name, why, house, day, habits, X, Y }) => ({ name, why, house, day, habits, X, Y })), habits: Village.NAMES.map(h => [Village.HABITS[h].title, Village.leads(h)]) });
    }
    const { picture, ...rest } = show.frame({ ...ask, dt: Math.min(0.1, (began - last) / 1000), budget: 32 }), length = ask.w * ask.h;
    last = began;
    const pixels = buffer && buffer.byteLength === length * 4 ? new Uint32Array(buffer) : new Uint32Array(length);
    for (let i = 0; i < length; i++) pixels[i] = palette[picture[i]];
    self.postMessage({ ...rest, w: ask.w, h: ask.h, scale: ask.scale, cost: performance.now() - began, pixels: pixels.buffer }, [pixels.buffer]);
  };
})(this);
