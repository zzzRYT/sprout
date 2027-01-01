/* The picture of a town, looked at from any of its four corners, from near or far. One view belongs to one screen and
 * draws the town that village.js keeps. The town is baked once, then only what changed, what scrolled into sight and what
 * moves is drawn, so a town of hundreds of buildings costs little more to watch than a small one. */
(function (root) {
  'use strict';
  const P = root.PixelGen, W = root.Weather, { C, ihash, quarter, unturn } = P;
  const SIDE = 26, POP = .35, DUST = .6, FALL = .7, PART = 6144;
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, same = () => Uint8Array.from({ length: P.RGB.length }, (_, i) => i);
  // Young crops, and what they are when ripe; the water that glitters.
  const RIPE = same(), CROP = new Uint8Array(P.RGB.length), WATER = new Uint8Array(P.RGB.length);
  P.RAMP.crop.forEach((c, k) => { RIPE[c] = P.RAMP.harvest[k]; CROP[c] = k + 1; });
  for (const c of [...P.RAMP.lake.slice(1, 4), ...P.RAMP.sky.slice(0, 2)]) WATER[c] = 1;

  // A building's solids for one view: turned with the town, and free to appear one by one.
  const copy = (list, q) => list.map(p => { const c = Object.assign(Object.create(Object.getPrototypeOf(p)), p); c.P = p.P.slice(); delete c._i; return P.turn(c, q); });
  // Little pictures as they look from this corner, by this light.
  const stand = (s, q, dark) => { const [x, y] = quarter(s.x, s.y, q); return { ...s, x, y, ...(s.turned ? s.turned(q + (s.spin | 0) & 3) : {}), ...(dark && s.dusk ? { map: { ...s.map, ...s.dusk }, lit: 1 } : {}) }; };
  const moves = s => s.frames || s.type === 'jet' || s.type === 'steam';
  const dressed = (s, sc) => s.type === 'person' ? { ...s, ...root.Folk.person(s.who, s.x, s.y, { pose: s.pose, left: s.left, back: s.back, weather: sc.weather || {} }), z: s.z, upright: false } : sc.climate ? W.sprite(sc, s) : s;
  // Leaves are worked out once and then only painted.
  function kept(s) {
    if (s.type !== 'tree' || !s.draw) return s;
    let dots = null;
    return { ...s, draw: (sx, sy, put) => {
      if (!dots) { const seen = new Map(); s.draw(sx, sy, (x, y, c) => { seen.set((y - sy) * 4096 + x - sx, c); }); dots = new Int32Array(seen.size * 3); let n = 0; for (const [k, c] of seen) { const y = Math.round(k / 4096); dots[n++] = k - y * 4096; dots[n++] = y; dots[n++] = c; } }
      for (let n = 0; n < dots.length; n += 3) put(sx + dots[n], sy + dots[n + 1], dots[n + 2]);
    } };
  }
  // Shadows under trees, as a mask over the part of the picture that is being drawn: middles and half sizes, from its origin.
  const cast = ([x, y, rw], q) => { const [a, b] = quarter(x, y, q); return [2 * (a - b) + rw * .7, a + b, rw, Math.max(1.2, rw * .4)]; };
  function shadows(sc, list, [x0, y0, x1, y1]) {
    if (!sc.shade || sc.shade.length !== sc.w * sc.h) sc.shade = new Uint8Array(sc.w * sc.h);
    for (let y = y0; y < y1; y++) sc.shade.fill(0, y * sc.w + x0, y * sc.w + x1);
    for (const [cx, cy, rw, rh] of list) {
      const sx = Math.round(cx) + sc.ox, sy = Math.round(cy) + sc.oy; if (sx + rw < x0 || sx - rw > x1 || sy + rh < y0 || sy - rh > y1) continue;
      for (let j = -Math.ceil(rh); j <= rh; j++) for (let i = -Math.ceil(rw); i <= rw; i++) if ((i / rw) ** 2 + (j / rh) ** 2 <= 1) { const X = sx + i, Y = sy + j; if (X >= x0 && Y >= y0 && X < x1 && Y < y1) sc.shade[Y * sc.w + X] = 1; }
    }
  }
  const byDepth = (a, b) => a.x + a.y - b.x - b.y;

  // Steps of the streets as somebody walks them: on the right-hand side, cutting the corners a little.
  const lane = way => way.map((m, k) => { const n = way[Math.min(way.length - 1, k + 1)], o = way[Math.max(0, k - 1)]; return [m.x - Math.sign(n.y - o.y) * m.h * .45, m.y + Math.sign(n.x - o.x) * m.h * .45]; });
  // Where somebody is `at` steps along a way, and where they look.
  function along(way, at) { const a = Math.max(0, Math.min(way.length - 2, Math.floor(at))), [x, y] = way[a], [u, v] = way[a + 1] || way[a]; return [x + (u - x) * (at - a), y + (v - y) * (at - a), u - x, v - y]; }
  const even = way => way.flatMap(([x, y], i) => { const [u, v] = way[i + 1] || [x, y], n = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) - .01)); return Array.from({ length: n }, (_, k) => [x + (u - x) * k / n, y + (v - y) * k / n]); });

  /* What moves in a building: sails, water, smoke. `t` is seconds. */
  function live(out, s, t, dark) {
    if (s.frames) return out.push({ ...s, rows: s.frames[Math.floor((t + (s.phase || 0)) * 8 / s.rate) % s.frames.length] });
    if (s.type === 'jet') for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, u = (t * 1.05 + i * .39) % 1; out.push({ type: 'px', x: s.x + Math.cos(a) * 2.6 * u, y: s.y + Math.sin(a) * 2.6 * u, z: s.z + u * (8 - 17 * u), col: C('sky', i % 2 + 2), bias: 4 }); }
    else if (s.type === 'steam') for (let i = 0; i < 6; i++) { const p = (t * .16 + i / 6) % 1, g = s.big; out.push({ type: 'puff', x: s.x + p * p * 4 * g, y: s.y - p * p * 4 * g, z: s.z + 2 + p * 20 * g, r: (1.4 + p * 3.2) * g, a: p > .7 ? 1 - (p - .7) * 2.6 : 1, c: s.hue ? C(s.hue, 3) : s.dark ? C('shingle', 2) : C('cream', 4), c2: s.hue ? C(s.hue, 2) : s.dark ? C('shingle', 1) : C('pale', 3), bias: 6 }); }
    else for (let k = 0; k < 3; k++) { // the smoke of a hearth
      const p = (t * .22 + k / 3 + s.phase) % 1, drift = p * p * (5 + 2 * Math.sin(t * .5 + s.phase * 9)), dk = dark || s.dark;
      out.push({ type: 'puff', x: s.x + drift * .5, y: s.y - drift * .5, z: s.z + 1.5 + p * 11, r: 1.3 + p * 1.7, a: p > .75 ? 1 - (p - .75) * 2.4 : 1, c: dk ? C('slate', 2) : C('pale', 3), c2: dk ? C('slate', 1) : C('stone', 3), lit: 1, bias: 3 });
    }
    return 0;
  }

  // ================================================================== a building going up
  // A part is put up with a squash and a stretch: 0 to 1.24, .88, 1.05 and 1.
  function popScale(age) {
    const K = [[0, 0], [.32, 1.24], [.56, .88], [.78, 1.05], [1, 1]];
    for (let i = 1; i < K.length; i++) if (age <= K[i][0]) { const [t0, a] = K[i - 1], [t1, c] = K[i], f = (age - t0) / (t1 - t0); return a + (c - a) * f * f * (3 - 2 * f); }
    return 1;
  }
  /* Its parts in the order they are put up: storey by storey for a house, from the ground up for anything else. */
  function stages(pieces) {
    const steps = [...new Set(pieces.map(p => p.step))].sort((a, b) => a - b); if (steps.length > 3) return steps.map(s => pieces.filter(p => p.step === s));
    const low = p => (p.bb || (p.bb = P.pieceBBox(p)))[2], order = pieces.slice().sort((a, b) => low(a) - low(b)), size = Math.max(1, Math.ceil(order.length / 24)), out = [];
    for (let i = 0; i < order.length; i += size) out.push(order.slice(i, i + size)); return out;
  }
  const around = list => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of list) { const q = p.bb || (p.bb = P.pieceBBox(p)); for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], q[i]); b[i + 3] = Math.max(b[i + 3], q[i + 3]); } } return b; };

  // ================================================================== one view
  const LAYERS = ['out', 'depth', 'pid', 'bid', 'cls', 'emit', 'ghost', 'up', 'dim', 'final'];
  function View(village) {
    let pic = null, next = null, seen = null, out = null, top = null; // `top`: the newest building this view knows
    let wake = 1, mood = null, first = 0, lapse = false, calm = false, draft = {}; const walks = new Map(), trips = new WeakMap(); // who is out: see below
    const V = {};

    // A picture is the town from one corner, by day or by night: only a change of those needs a whole new one.
    const newest = T => { let id = 0; for (const k of T.items.keys()) if (k > id) id = k; return id; };
    function begin(o, key) {
      if (top === null) top = newest(village.town);
      village.town.tend();
      const sc = new P.Scene(o.w, o.h, 0, 0), T = village.town, p = { key, T, sc, q: o.cam.q, bodies: new Map(), boxes: new Map(), log: T.log.length, todo: [], movers: [], folk: [], falls: [], loose: null, list: null, worn: new Map(), still: null, water: null, eaves: null, dress: '', band: null, moved: -1 };
      sc.turn = o.cam.q; sc.time = o.dusk ? 'dusk' : 'day'; sc.ground = (x, y, px, py) => T.ground(x, y, px - sc.ox, py - sc.oy);
      sc.within = (x0, y0, x1, y1) => { const some = []; for (const b of p.bodies.values()) { const r = b.box; if (r[2] >= x0 && r[0] <= x1 && r[3] >= y0 && r[1] <= y1) for (const x of b.pieces) some.push(x); } return some; };
      [sc.ox, sc.oy] = middle(p, o); p.rr = P.render(sc, { region: [0, 0, 0, 0] }); P.post(sc, p.rr, { region: [0, 0, 0, 0], sprites: false });
      sky(p, o); furnish(p); wipe(p, [0, 0, o.w, o.h]); return p;
    }
    const middle = (p, { w, h, cam }) => { const [a, b] = quarter(cam.x, cam.y, p.q); return [Math.round(w / 2 - 2 * (a - b)), Math.round(h / 2 - a - b) + 14]; };
    // What a patch of ground can cover with everything standing on it, counted from the origin and as part of the picture.
    function cover(p, [x, y, w, d]) {
      const [tall, shadow] = Math.max(w, d) > 45 ? [280, 270] : [124, 125]; // only the shop's largest stand taller
      const c = [[0, 0], [w, 0], [0, d], [w, d]].map(([a, b]) => quarter(x + a, y + b, p.q)), X = c.map(([a, b]) => 2 * (a - b)), Y = c.map(([a, b]) => a + b);
      return [Math.floor(Math.min(...X)) - SIDE, Math.floor(Math.min(...Y)) - tall, Math.ceil(Math.max(...X)) + shadow, Math.ceil(Math.max(...Y)) + 12];
    }
    const shown = (p, r) => [Math.max(0, r[0] + p.sc.ox), Math.max(0, r[1] + p.sc.oy), Math.min(p.sc.w, r[2] + p.sc.ox), Math.min(p.sc.h, r[3] + p.sc.oy)], reach = (p, patch) => shown(p, cover(p, patch));
    const empty = r => r[0] >= r[2] || r[1] >= r[3];

    // --- the season and how ripe the fields are, painted over the finished picture
    function sky(p, o) {
      const { sc } = p, steps = W.steps(o.climate), ripe = Math.round((o.ripe || 0) * 24) / 24, key = JSON.stringify([steps, ripe]); if (p.dress === key) return;
      const first = p.dress === ''; p.dress = key; sc.climate = steps || null;
      const cover = steps ? steps.cover : 0, weather = steps && W.dress(sc, steps);
      sc.dress = (i, x, y, c, edge, rr) => {
        const k = CROP[c]; if (!k || rr.cls[i] !== 1) return weather ? weather(i, x, y, c, edge, rr) : c;
        const a = x - sc.ox, b = y - sc.oy; if (cover > .2 && (k < (cover > .65 ? 4 : 3) || ihash(a, b, 7) < cover * .55)) return C('snow', k > 4 ? 3 : k);
        return W.field(a + 40, b + 90) < ripe ? RIPE[c] : c;
      };
      p.list = null; p.worn.clear(); if (!first) p.band = 0;
    }

    // --- what stands where. Only what is in sight is made.
    function furnish(p) {
      const { sc, bodies, T } = p; let changed = !p.loose; const gone = new Set();
      for (const [id, b] of bodies) if ((T.items.get(id) || T.yards.get(id)) !== b.it) { if (id > 0 && !T.items.has(id) && !calm) p.falls.push(fallen(p, b)); for (const x of b.pieces) gone.add(x); bodies.delete(id); changed = true; }
      if (gone.size) { for (const x of gone) if (x._i !== undefined) p.rr.pcs[x._i] = null; }
      for (const it of [...T.items.values(), ...T.yards.values()]) {
        if (bodies.has(it.id)) continue;
        let box = p.boxes.get(it); if (!box) p.boxes.set(it, box = cover(p, [it.X, it.Y, it.W, it.D])); if (empty(shown(p, box))) continue;
        const body = T.body(it), b = { it, body, box, pieces: copy(body.pieces, p.q), shown: it.id > top ? 0 : it.part, site: null }; bodies.set(it.id, b); changed = true; if (b.shown < 1) fence(p, b); // one that began and ended since the last look still goes up before the eye
      }
      if (!changed) return;
      p.loose ||= p.T.loose(); p.list = null; p.movers = []; p.folk = []; const shades = p.loose.shades.slice(), lights = p.loose.lights.slice();
      for (const b of bodies.values()) if (!b.site) {
        shades.push(...b.body.shades); lights.push(...b.body.lights);
        for (const s of b.body.sprites) if (s.type === 'person') p.folk.push([b.it, s]); else if (moves(s)) p.movers.push(stand(s, p.q));
        b.body.smoke.forEach((s, k) => { if (s.dark || ihash(b.it.id, 17, k) < (s.home ? .4 : .2)) p.movers.push(Object.assign(stand(s, p.q), { phase: ihash(b.it.id, k, 2) })); });
      }
      sc.lights = lights.map(([x, y, z, r]) => [...quarter(x, y, p.q), z, r]); p.shades = shades.map(s => cast(s, p.q));
    }
    // Everything that never moves, as it looks from here in this season.
    function standing(p, o) {
      if (p.list) return p.list;
      const { sc } = p, all = p.loose.sprites.slice(); for (const b of p.bodies.values()) if (!b.site) for (const s of b.body.sprites) if (!moves(s) && s.type !== 'person') all.push(s);
      const list = all.map(s => { let as = p.worn.get(s); if (!as) p.worn.set(s, as = kept(dressed(stand(s, p.q, o.dusk), sc))); return as; }); if (sc.climate) list.push(...W.decor(sc, p.loose.sprites.filter(s => s.lamp).map(s => stand(s, p.q))));
      p.still = null; return p.list = list.sort(byDepth);
    }
    const inSight = ({ ox, oy, w, h }, s, side, over, under) => { const x = 2 * (s.x - s.y) + ox, y = s.x + s.y - (s.z || 0) + oy; return x > -side && x < w + side && y > -over && y < h + under; };

    // --- baking, a little of the town at a time from the middle outwards, so nothing ever waits for all of it
    function draw(p, r) {
      shadows(p.sc, p.shades, r);
      p.rr = P.render(p.sc, { rr: p.rr, region: r });
      // An outline looks one pixel past the edge, and a puddle shows what stands up to 25 pixels above it.
      P.post(p.sc, p.rr, { region: [r[0] - 1, r[1] - 1, r[2] + 1, r[3] + (p.sc.climate && p.sc.climate.wet ? 26 : 1)], sprites: false }); p.water = p.eaves = null; p.stale = true;
    }
    function bake(p, until) { while (p.todo.length) { draw(p, p.todo.pop()); if (Date.now() >= until) break; } }
    function want(p, rects) {
      for (const [a, b, c, d] of rects) { const w = Math.max(192, Math.ceil(PART / (d - b))), h = Math.max(32, Math.ceil(PART / (c - a))); for (let y = b; y < d; y += h) for (let x = a; x < c; x += w) p.todo.push([x, y, Math.min(c, x + w), Math.min(d, y + h)]); }
      const cx = p.sc.w / 2, cy = p.sc.h / 2, off = r => Math.hypot(((r[0] + r[2]) / 2 - cx) / 2, (r[1] + r[3]) / 2 - cy); p.todo.sort((a, b) => off(b) - off(a));
    }
    // Ground nobody has seen yet is plain grass until it is drawn.
    function wipe(p, r) {
      if (empty(r)) return;
      const { rr, sc } = p, plain = sc.climate && sc.climate.cover > .5 ? C('snow', 3) : C('grass', 2), to = { out: plain, final: sc.time === 'dusk' ? P.NIGHT[plain] : plain, cls: 1, pid: -1, bid: -1, depth: -1e9 };
      for (const k of LAYERS) for (let y = r[1]; y < r[3]; y++) rr[k].fill(to[k] || 0, y * sc.w + r[0], y * sc.w + r[2]);
      want(p, [r]);
    }
    function changes(p) {
      p.T.tend(); const { log } = p.T; if (p.log === log.length) return;
      const boxes = log.slice(p.log).map(b => reach(p, b)).filter(r => !empty(r)); p.log = log.length; p.loose = null; furnish(p); if (!boxes.length) return;
      const area = ([a, b, c, d]) => (c - a) * (d - b), one = boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      want(p, area(one) < boxes.reduce((sum, b) => sum + area(b), 0) ? [one] : boxes);
    }
    // Scrolling and zooming keep what is drawn: a pixel of the town is the same pixel, only elsewhere or larger.
    function aim(p, o) {
      const { sc, rr } = p, { w, h } = o, [ox, oy] = middle(p, o), dx = ox - sc.ox, dy = oy - sc.oy, was = [sc.w, sc.h], same = w === was[0] && h === was[1]; if (same && !dx && !dy) return;
      sc.ox = ox; sc.oy = oy; sc.w = rr.W = w; sc.h = rr.H = h; p.still = null; p.moved = o.now;
      const [a, b, c, d] = [Math.max(0, dx), Math.max(0, dy), Math.min(w, was[0] + dx), Math.min(h, was[1] + dy)], some = c - a > 8 && d - b > 8;
      if (some && same) { const by = dy * w + dx; for (const k of LAYERS) rr[k].copyWithin(Math.max(0, by), Math.max(0, -by), w * h - Math.max(0, by)); }
      else for (const k of LAYERS) { const from = rr[k], to = rr[k] = new from.constructor(w * h); if (some) for (let y = b; y < d; y++) to.set(from.subarray((y - dy) * was[0] + a - dx, (y - dy) * was[0] + c - dx), y * w + a); }
      const lit = new Set(); if (some) for (const i of rr.windows) { const x = i % was[0] + dx, y = Math.floor(i / was[0]) + dy; if (x >= a && x < c && y >= b && y < d) lit.add(y * w + x); } rr.windows = lit;
      p.todo = some ? p.todo.map(r => [Math.max(a, r[0] + dx), Math.max(b, r[1] + dy), Math.min(c, r[2] + dx), Math.min(d, r[3] + dy)]).filter(r => !empty(r)) : [];
      p.water = p.eaves = null; furnish(p);
      if (!some) return wipe(p, [0, 0, w, h]);
      wipe(p, [0, 0, w, b]); wipe(p, [0, d, w, h]); wipe(p, [0, b, a, d]); wipe(p, [c, b, w, d]);
      // The old edge had no neighbour to draw its outline against.
      if (b) want(p, [[a, b, c, b + 1]]); if (a) want(p, [[a, b, a + 1, d]]); if (c < w) want(p, [[c - 1, b, c, d]]);
    }

    // --- the building going up
    function fence(p, b) {
      const groups = stages(b.pieces), n = Math.floor(b.shown * groups.length + 1e-6); b.site = { groups, n, born: groups.map(() => -1e9) };
      groups.forEach((g, i) => { for (const x of g) x.ghost = i >= n; });
    }
    const settle = (p, x) => { P.place(x, p.sc); x.drawn = x.reach; };
    /* Moves one building on. Its walls go up as fast as they are earned, but never faster than an eye can follow. */
    function raise(p, b, t, step, o, sprites) {
      const { site, it } = b, { groups } = site;
      b.shown = o.reduce ? it.part : Math.min(it.part, b.shown + (p.falls.length ? 0 : step) / (it.design.sort === 'house' ? 7 : 12));
      const n = b.shown >= 1 ? groups.length : Math.min(groups.length - 1, Math.floor(b.shown * groups.length + 1e-6)), box = [1e9, 1e9, -1e9, -1e9];
      const grow = r => { if (r) { box[0] = Math.min(box[0], r[0]); box[1] = Math.min(box[1], r[1]); box[2] = Math.max(box[2], r[2]); box[3] = Math.max(box[3], r[3]); } };
      for (let i = site.n; i < n; i++) site.born[i] = o.reduce ? -1e9 : t;
      site.n = n;
      groups.forEach((g, i) => {
        const age = t - site.born[i], pop = i < n && age < POP, was = site.born[i] === -1e9 ? 0 : age - step; if (i >= n || !pop && was >= POP && !g[0].anim && !g[0].ghost) return;
        const a = around(g);
        if (pop || g[0].anim || g[0].ghost) for (const x of g) {
          if (x.drawn === undefined) settle(p, x);
          grow(x.drawn); x.ghost = false; const sz = pop ? Math.max(.02, popScale(age / POP)) : 1, sxy = Math.max(.84, Math.min(1.18, 1 / Math.sqrt(Math.max(sz, .5))));
          x.anim = pop ? { ax: (a[0] + a[3]) / 2, ay: (a[1] + a[4]) / 2, az: a[2], sx: sxy, sy: sxy, sz } : null; x.at = null; settle(p, x); grow(x.drawn);
        }
        if (age < DUST) for (let k = 0; k < 10; k++) { // a ring of dust round the foot of what has just landed
          const f = age / DUST, ang = k / 10 * Math.PI * 2 + i; sprites.push({ type: 'puff', x: (a[0] + a[3]) / 2 + Math.cos(ang) * ((a[3] - a[0]) / 2 + .5 + f * 3), y: (a[1] + a[4]) / 2 + Math.sin(ang) * ((a[4] - a[1]) / 2 + .5 + f * 3), z: a[2] + 1 + f * 4, r: 1.6 + f * 2.2, a: f < .5 ? 1 : 1 - (f - .5) * 1.8, c: C('cream', 4), c2: C('path', 3), bias: 2 });
        }
      });
      const r = shown(p, [Math.floor(box[0] - 4), Math.floor(box[1] - 4), Math.ceil(box[2] + 4), Math.ceil(box[3] + 4)]); if (!empty(r)) draw(p, r);
      if (b.shown >= 1 && t - site.born[groups.length - 1] >= POP && !groups.some(g => g[0].anim)) { b.site = null; b.done = t; p.loose = null; if (b.body.shades.length) want(p, [shown(p, b.box)]); return; } // its small shadows come with the last wall
      // The builders work while the user does, sit down when nobody is there and go home after a while.
      const T = p.T, crew = it.design.sort === 'house' ? 1 : 3, [fx, fy] = T.front(it), [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][it.k], [vx, vy] = quarter(dx, dy, p.q);
      for (let k = 0; k < crew; k++) {
        const off = (k - (crew - 1) / 2) * 7, s = (site.crew ||= [])[k] ||= { who: it.id * 3 + k, x: fx + dy * off, y: fy + dx * off }; if (absent(p, it, s, t, step, o, sprites)) continue;
        const [x, y] = quarter(s.x, s.y, p.q), hit = Math.floor(t / .22 + k * 1.4) % 2 === 1 && !o.reduce, left = vx - vy > 0, work = o.busy || b.shown < it.part;
        sprites.push({ ...root.Folk.person(s.who, x, y, { pose: work ? hit ? 'down' : 'up' : 'rest', left, weather: p.sc.weather }), bias: 2 });
        if (work && hit) sprites.push({ type: 'px', x: x + (left ? -1.8 : 1.8), y: y - (left ? -1.8 : 1.8), z: 6, col: C('glow', 3), lit: 1, bias: 3 });
      }
    }
    // What was taken down goes on standing as a picture until the ground behind it is drawn. Then it sinks into its own dust.
    function fallen(p, { it, box }) {
      const { sc, rr } = p, r = shown(p, box), dots = [], foot = new Map(); // the lowest pixel of every column
      for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) { const i = y * sc.w + x; if (rr.bid[i] === it.id && rr.cls[i] === 2) { dots.push([x - sc.ox, y - sc.oy, rr.final[i]]); foot.set(x - sc.ox, y - sc.oy); } }
      return { it, dots, foot, since: null };
    }
    function sink(p, f, t, buf) {
      const { sc } = p, tall = 1 - ((t - (f.since ?? t)) / FALL) ** 2; if (tall <= 0) return;
      for (const [a, b, c] of f.dots) { const low = f.foot.get(a), x = a + sc.ox, y = Math.round(low - (low - b) * tall) + sc.oy; if (x >= 0 && y >= 0 && x < sc.w && y < sc.h) buf[y * sc.w + x] = c; }
    }
    function dust({ it }, age, q, sprites) {
      const [x, y] = quarter(it.X + it.W / 2, it.Y + it.D / 2, q), f = Math.min(1, age / FALL), [w, d] = it.k + q & 1 ? [it.d, it.w] : [it.w, it.d];
      for (let k = 0; k < 14; k++) { const ang = k / 14 * Math.PI * 2 + it.id, far = .15 + ihash(it.id, k, 41) * .3 + f * .25; sprites.push({ type: 'puff', x: x + Math.cos(ang) * w * far, y: y + Math.sin(ang) * d * far, z: 1 + f * 5, r: 2 + f * 3, a: f < .6 ? 1 : 1 - (f - .6) * 2, c: C('cream', 4), c2: C('path', 3), bias: 2 }); }
    }
    // How high a building is. A tree has hardly any solids: its crown is a picture.
    const summit = b => b.top ??= Math.max(around(b.pieces)[5], b.it.design.sort === 'tree' ? 62 : 0);
    function sparkle(p, b, t, sprites) {
      const age = t - b.done; if (age > .6) { b.done = null; return; }
      const [x, y] = quarter(b.it.X + b.it.W / 2, b.it.Y + b.it.D / 2, p.q), top = summit(b);
      for (let k = 0; k < 6; k++) { const ang = k / 6 * Math.PI * 2 + age * 6, r = 3 + age * 8, big = Math.abs(age - .1 - k % 3 * .12) < .11; sprites.push({ type: 'grid', x: x + Math.cos(ang) * r, y: y + Math.sin(ang) * r, z: top + 2 + age * 6, rows: big ? ['.g.', 'gwg', '.g.'] : ['g'], ax: big ? 1 : 0, ui: 1 }); }
    }

    /* --- who is out. `wake` is 1 while the user works and falls to 0 when nobody is there. Everybody and every window goes
     * by a mark of their own on the way down: people go home a few at a time, then the lights go out, and when the user is
     * back the lights come on first. */
    const called = n => wake <= .25 + .75 * ihash(n, 21), dark = home => wake <= .75 * ihash(home, 22);
    const level = now => clamp(mood.wake + (now - mood.at) / (mood.resting ? -90 : 60));
    /// The user left or came back. Whoever draws only now and then says so when it happens; every frame says it too.
    V.rest = (resting, now) => { if (!mood || mood.resting !== resting) mood = { resting, wake: mood ? level(now) : resting ? 0 : 1, at: now }; };
    // Somebody on their feet, `at` steps from where they set out. They never jump: from one side of the street to the other they walk.
    function walker(p, sprites, who, trip, [x, y, hx, hy], at, step) {
      const dx = x - trip.x, dy = y - trip.y, d = Math.hypot(dx, dy), most = 14 * step; if (d > most && d < 9) { x = trip.x + dx / d * most; y = trip.y + dy / d * most; } trip.x = x; trip.y = y;
      const [u, v] = quarter(x, y, p.q), [a, b] = quarter(hx, hy, p.q); if (inSight(p.sc, { x: u, y: v }, 9, 0, 24)) sprites.push(root.Folk.person(who, u, v, { pose: Math.floor(at * 1.25) & 3, back: a + b < 0, left: a < b, weather: p.sc.weather }));
    }
    // Somebody from every few houses, to the square and home again.
    function stroll(p, step, o, sprites) {
      const homes = []; for (const it of p.T.items.values()) if (it.part === 1 && !it.fixed) homes.push(it);
      const every = Math.max(1, Math.ceil(homes.length / 60));
      for (let i = 0; i < homes.length; i += every) {
        const it = homes[i], way = p.T.walk(it), last = way.length - 1; if (last < 8) continue;
        const [there, back] = it.lanes ||= [lane(way), lane(way.slice().reverse())], pace = 5 + ihash(it.id, 9) * 3, go = last / pace, turn = go + 2 + ihash(it.id, 11) * 7, home = turn + go, round = home + 3 + ihash(it.id, 10) * 9;
        let trip = walks.get(it.id); if (!trip || o.reduce || lapse && called(it.id)) walks.set(it.id, trip = { u: called(it.id) ? home : (first + ihash(it.id, 16) * 500) % round, x: 1e9, y: 0 });
        else if (!called(it.id)) trip.u = (trip.u + step) % round; else trip.u = Math.min(home, trip.u < turn ? home - Math.min(trip.u, go) : trip.u + step);
        const { u } = trip; if (u >= home) { trip.x = 1e9; continue; }
        const at = Math.min(last, u < turn ? u * pace : (u - turn) * pace); walker(p, sprites, it.id, trip, along(u < turn ? there : back, at), u >= go && u < turn ? 0 : at, step);
      }
    }
    // Whether somebody has left the spot where they trade or build: round what stands there and along the streets to a door nearby, and back the same way.
    function absent(p, it, s, t, step, o, sprites) {
      const gone = called(s.who * 31 + it.id); let trip = trips.get(s); if (!trip) trips.set(s, trip = { at: gone && wake === 0 ? Infinity : 0, since: -ihash(s.who, it.id, 8) * 60, x: s.x, y: s.y, way: null });
      if (o.reduce || lapse && gone) trip.at = gone ? Infinity : 0; if (trip.at === (gone ? Infinity : 0)) { if (gone) trip.way = null; return gone; }
      if (!trip.way) { const doors = p.T.doors(it), from = gone ? [trip.x, trip.y] : [s.x, s.y]; trip.way = even([...(it.part < 1 || it.design.sort === 'house' ? [from] : p.T.out(it, ...from)), ...lane(doors[Math.floor(ihash(s.who, it.id, 9) * doors.length)])]); }
      const last = trip.way.length - 1, by = step * (5 + ihash(s.who, 9) * 3); trip.at = gone ? trip.at + by : Math.min(last, trip.at) - by;
      if (trip.at >= last) { trip.at = Infinity; return true; } if (trip.at <= 0) { trip.at = 0; trip.way = null; trip.since = t; [trip.x, trip.y] = [s.x, s.y]; return false; }
      const [x, y, hx, hy] = along(trip.way, trip.at); walker(p, sprites, s.who, trip, gone ? [x, y, hx, hy] : [x, y, -hx, -hy], trip.at, step); return true;
    }
    // The people of a place. Most look round now and then, and those with room take a few steps and come back.
    function mingle(p, t, step, o, sprites) {
      for (const [it, s] of p.folk) {
        if (absent(p, it, s, t, step, o, sprites)) continue;
        const trip = trips.get(s), round = 9 + ihash(s.who, 6) * 8, u = o.reduce ? 0 : (t - trip.since) % round, long = s.path ? Math.hypot(...s.path) : 0, go = long / 2.6, set = round * .25, turn = round * .6;
        const f = !long ? 0 : clamp((u - set) / go) - clamp((u - turn) / go), way = !long ? 0 : u > set && u < set + go ? 1 : u > turn && u < turn + go ? -1 : 0; trip.x = s.x + (long && s.path[0] * f); trip.y = s.y + (long && s.path[1] * f);
        const [x, y] = quarter(trip.x, trip.y, p.q); if (!inSight(p.sc, { x, y }, 12, 0, 30)) continue;
        const [a, b] = way ? quarter(s.path[0] * way, s.path[1] * way, p.q) : [0, 0], look = s.stirs && u > round * .4 && u < round * .55;
        sprites.push({ ...root.Folk.person(s.who, x, y, { pose: way ? Math.floor(f * long * 1.25) & 3 : s.pose, left: way ? a < b : s.left !== look, back: way ? a + b < 0 : s.back, weather: p.sc.weather }), upright: false });
      }
    }

    // --- marks for editing
    function outline(p, buf, id, ramp = 'gold') {
      const b = p.bodies.get(id); if (!b) return; const { W: w, H: h, bid } = p.rr, r = reach(p, [b.it.X, b.it.Y, b.it.W, b.it.D]);
      ground(p, buf, b.it, ramp, false, ramp === 'gold');
      for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) {
        const i = y * w + x; if (bid[i] !== id) continue;
        if (bid[i - 1] !== id || bid[i + 1] !== id || bid[i - w] !== id || bid[i + w] !== id) buf[i] = C(ramp, 3);
        else if (ramp === 'gold' && bid[i - 2] !== id || bid[i + 2] !== id || bid[i - 2 * w] !== id || bid[i + 2 * w] !== id) buf[i] = C('cream', 4);
      }
    }
    function ground(p, buf, { X, Y, W: w, D: d }, ramp, over, full = true) { // a lot drawn on the ground, or over everything
      const { sc } = p, r = reach(p, [X, Y, w, d]), light = C(ramp, 3), soft = C(ramp, 2);
      for (let py = r[1]; py < r[3]; py++) for (let px = r[0]; px < r[2]; px++) {
        const i = py * sc.w + px; if (!over && p.rr.cls[i] !== 1) continue;
        const [x, y] = spot(p, px, py), e = Math.min(x - X, X + w - x, y - Y, Y + d - y); if (e < 0) continue;
        if (e < .8) buf[i] = light; else if (full && (px + py) % 2 === 0) buf[i] = soft;
      }
    }
    // What is being set down, as it will look there, with every fourth pixel left out so that it is not taken for a building.
    function sketch(p, buf, { id, form, X, Y, W: w, D: d, k }, dusk) {
      const { sc } = p, it = p.T.items.get(id), key = [id, form, k, p.q].join(); if (draft.key !== key) draft = { key, ...sample(form ? village.design(form) : it.design, k + p.q & 3) };
      const [u, v] = quarter(X + (k === 1 || k === 2 ? w : 0), Y + (k > 1 ? d : 0), p.q), x0 = 2 * (u - v) + sc.ox - draft.ox, y0 = u + v + sc.oy - draft.oy;
      for (let j = Math.max(0, -y0); j < Math.min(draft.h, sc.h - y0); j++) for (let i = Math.max(0, -x0); i < Math.min(draft.w, sc.w - x0); i++) {
        const n = j * draft.w + i, x = x0 + i, y = y0 + j; if (draft.own[n] && (x & 1 || y & 1)) buf[y * sc.w + x] = dusk ? P.NIGHT[draft.pixels[n]] : draft.pixels[n];
      }
    }
    const spot = (p, px, py) => { const a = (px + .5 - p.sc.ox) / 2, b = py + .5 - p.sc.oy; return unturn((a + b) / 2, (b - a) / 2, p.q); };

    // --- one frame
    /* `o`: w and h of the picture wanted; cam { q, x, y }, the corner it is seen from and the ground in its middle; now in
     * seconds; dusk, reduce, resting, busy; climate and ripe; select an id, plan a spot of `Village` to show; budget in ms, or none for a
     * picture that has to be finished at once. */
    V.frame = o => {
      const until = o.budget ? Date.now() + o.budget : Infinity, t = o.now, step = seen === null ? 0 : Math.max(0, Math.min(.25, t - seen)), key = o.cam.q + (o.dusk ? 'n' : 'd');
      if (seen === null) first = t; lapse = seen !== null && t - seen > 5; seen = t; calm = !!o.reduce; V.rest(!!o.resting, t); wake = o.reduce ? +!o.resting : level(t);
      const climate = o.climate, weather = climate ? { umbrella: climate.rain > .15, scarf: climate.cover > .3 || (climate.mix > .5 ? climate.to : climate.from) === 'winter' } : {};
      const right = p => p && p.key === key && p.T === village.town;
      if (right(pic)) next = null;
      else { if (!right(next)) next = begin(o, key); aim(next, o); sky(next, o); changes(next); if (pic) bake(next, until); if (!pic || !next.todo.length) { pic = next; next = null; } }
      const p = pic, { sc } = p; let rising = false;
      aim(p, o); sky(p, o); changes(p);
      if (JSON.stringify(sc.weather) !== JSON.stringify(weather)) { sc.weather = weather; p.list = null; p.worn.clear(); }
      sc.frame = Math.floor(t * 8); sc.sprites = [];
      for (const b of p.bodies.values()) if (b.site) { raise(p, b, t, step, o, sc.sprites); rising ||= !!b.site && (b.shown < b.it.part || t - Math.max(...b.site.born) < DUST); } else if (b.done) { sparkle(p, b, t, sc.sprites); rising = true; }
      if (!p.loose) furnish(p);
      if (!next) bake(p, until);
      if (p.band !== null) { const tall = until === Infinity || o.reduce ? sc.h : Math.ceil(sc.h / 16), y = p.band; P.post(sc, p.rr, { region: [0, y, sc.w, y + tall], sprites: false }); p.stale = true; p.band = y + tall < sc.h ? y + tall : null; }
      p.falls = p.falls.filter(f => t - (f.since ?? t) < FALL); for (const f of p.falls) { rising = true; if (!p.todo.length) f.since ??= t; if (f.since !== null) dust(f, t - f.since, p.q, sc.sprites); }
      // While the picture moves its trees and lamps are drawn one by one; once it rests, as one list of pixels.
      const list = standing(p, o), near = s => inSight(sc, s, 60, 4, 130), gliding = t - p.moved < .3 && !o.reduce; if (!gliding) { if (!p.still) { p.still = P.fixedPixels(sc, p.rr, list.filter(near)); p.stale = true; } } else for (const s of list) if (near(s)) sc.sprites.push(s);
      for (const s of p.movers) if (inSight(sc, s, 30, 20, 60)) live(sc.sprites, s, o.reduce ? 3 : t, o.dusk);
      mingle(p, t, step, o, sc.sprites); stroll(p, step, o, sc.sprites); sc.sprites.sort(byDepth);
      const buf = out && out.length === sc.w * sc.h ? out : out = new Uint8Array(sc.w * sc.h); // `quiet` is the picture with everything on it that stands still.
      if (!gliding && p.stale) { if (p.quiet?.length !== buf.length) p.quiet = new Uint8Array(buf.length); p.quiet.set(p.rr.final); P.paintFixed(p.still, p.rr, p.quiet); p.stale = false; }
      const under = gliding ? p.rr.final : p.quiet; buf.set(under); for (const f of p.falls) sink(p, f, t, buf);
      if (!o.reduce && !gliding) glitter(p, buf, t);
      if (o.dusk && wake < .75) for (const i of p.rr.windows) { const pc = p.rr.pcs[p.rr.pid[i]]; if (pc && dark(pc.home) && under[i] === p.rr.final[i]) buf[i] = C('ink', 1); }
      P.overlay(sc, p.rr, buf, gliding ? null : p.still.foot);
      if (climate) { if (gliding) p.rr.eaves = []; else if (climate.rain > .04) p.eaves ||= p.rr.eaves = W.eaves(p.rr); W.paint(sc, p.rr, buf, climate, t, o.reduce); }
      if (o.select) outline(p, buf, o.select);
      if (o.plan) { if (o.plan.free) sketch(p, buf, o.plan, o.dusk); ground(p, buf, o.plan, o.plan.free ? 'glow' : 'red', true, !o.plan.free); for (const id of o.plan.falls) outline(p, buf, id, 'red'); }
      signs(p, o, buf); coins(p, o, buf);
      if (p.log !== p.known) { p.known = p.log; top = newest(village.town); }
      V.width = sc.w; V.height = sc.h; V.baking = !!next || p.todo.length > 0 || p.band !== null; V.rising = rising; V.asleep = wake === 0;
      return buf;
    };
    /* A gauge over every building going up, clear of one another. What is still to be done goes above it in `V.signs`, for whoever
     * shows the picture to write in real letters: `o.signs` is how many of its pixels a point of text takes, without it there are none. */
    function signs(p, o, buf) {
      V.signs = []; if (!o.signs) return;
      const { sc } = p, wide = Math.max(26, Math.round(60 * o.signs)), apart = Math.max(wide, 100 * o.signs) + 2, tall = Math.ceil(16 * o.signs) + 5, all = [];
      for (const { site, it, shown, pieces } of p.bodies.values()) if (site) {
        const [u, v] = quarter(it.X + it.W / 2, it.Y + it.D / 2, p.q), x = Math.round(2 * (u - v) + sc.ox), y = Math.round(u + v + sc.oy); if (x < 0 || y < 0 || x >= sc.w || y >= sc.h) continue;
        if (site.part !== it.part) { site.part = it.part; site.left = village.left(it.id); }
        all.push({ x, y: Math.max(tall, y - Math.ceil(site.top ??= around(pieces)[5]) - 6), text: site.left, shown });
      }
      for (const a of all.sort((a, b) => b.y - a.y)) {
        const foot = a.y + 6; for (let b; (b = V.signs.find(b => Math.abs(a.x - b.x) < apart && Math.abs(a.y - b.y) < tall));) a.y = b.y - tall;
        const x0 = a.x - (wide >> 1); V.signs.push({ x: a.x, y: a.y, text: a.text });
        if (a.y + 6 < foot) for (let y = a.y + 4; y < Math.min(foot, sc.h); y++) if (y >= 0) buf[y * sc.w + a.x] = C('ink', 0); // moved up, it still points at its own
        for (let y = 0; y < 4; y++) for (let x = -1; x <= wide; x++) if (x0 + x >= 0 && x0 + x < sc.w && a.y + y >= 0 && a.y + y < sc.h)
          buf[(a.y + y) * sc.w + x0 + x] = x < 0 || x === wide || y % 3 === 0 ? C('ink', 0) : x < Math.round(wide * a.shown) ? C('gold', y === 1 ? 3 : 2) : C('ink', 2);
      }
    }
    /* A coin over every finished building nobody took the coins of yet, about 22 points wide. `V.coins` is where they are, for `V.pick`. */
    const COIN = ['...kkkkk...', '.kkgwwgykk.', '.kgwggggyk.', 'kgwgggkgyok', 'kgwkggkkyok', 'kggkkgkgyok', 'kgggkkkgyok', 'kygggkggyok', '.kygggyyok.', '.kkyyyookk.', '...kkkkk...'], GILT = { k: C('ink', 0), w: C('cream', 4), g: C('gold', 3), y: C('gold', 2), o: C('gold', 1) };
    function coins(p, o, buf) {
      V.coins = []; if (!o.signs) return;
      const { sc } = p, big = Math.max(1, Math.round(o.signs * 2)), r = 5.5 * big;
      for (const b of p.bodies.values()) {
        const { it } = b, n = b.site ? 0 : village.coins[it.id] || 0; if (b.coins && !n) b.done = o.now; b.coins = n; if (!n) continue;
        const [u, v] = quarter(it.X + it.W / 2, it.Y + it.D / 2, p.q), x = Math.round(2 * (u - v) + sc.ox - r), foot = Math.round(u + v + sc.oy); if (x < -r || x >= sc.w - r || foot < 0 || foot >= sc.h) continue;
        const y = Math.max(big, foot - Math.ceil(summit(b)) - 2 * Math.round(r) - 3) - (!o.reduce && Math.sin(o.now * 3 + it.id) > 0 ? big : 0); V.coins.push({ id: it.id, x: x + r, y: y + r, r });
        for (let j = 0; j < 11 * big; j++) for (let i = 0; i < 11 * big; i++) { const c = GILT[COIN[Math.floor(j / big)][Math.floor(i / big)]]; if (c !== undefined && x + i >= 0 && x + i < sc.w && y + j < sc.h) buf[(y + j) * sc.w + x + i] = c; }
      }
    }
    // Ripples on the lakes, and by night a fire here and there behind the windows, but not over what stands in front of them.
    function glitter(p, buf, t) {
      const { sc, rr } = p, open = i => p.quiet[i] === rr.final[i], frozen = sc.climate && sc.climate.cover >= .45;
      if (!p.water) { p.water = []; for (let i = 0; i < rr.out.length; i++) if (rr.cls[i] === 1 && WATER[rr.out[i]]) p.water.push(i); }
      const beat = Math.floor(t * 3), fifth = Math.floor(beat / 5), past = beat - fifth * 5, n = frozen ? 0 : Math.min(400, p.water.length / 70), night = sc.time === 'dusk', c = night ? P.NIGHT[C('sky', 1)] : C('sky', 3);
      for (let k = 0; k < n; k++) { const age = (past + k) % 5, i = p.water[Math.floor(ihash(k, fifth + Math.floor((past + k) / 5), 71) * p.water.length)], long = [1, 2, 3, 2, 1][age]; for (let j = 0; j < long; j++) if (rr.cls[i + j] === 1 && WATER[rr.out[i + j]] && open(i + j)) buf[i + j] = c; }
      if (!night) return;
      const now = t % 19;
      for (const i of rr.windows) if (open(i)) {
        const x = i % sc.w - sc.ox, y = Math.floor(i / sc.w) - sc.oy; if (rr.emit[i] === 3) { buf[i] = C('glow', ihash(x, y, Math.floor(t * 7)) < .3 ? 3 : 2); continue; }
        let cycle = now + 19 * ihash(rr.bid[i], (x >> 2) + 7 * (y >> 3)); if (cycle >= 19) cycle -= 19; if (cycle < 1.5) buf[i] = C('glow', cycle < .4 ? 1 : cycle < 1.15 ? 2 : 3);
      }
    }

    // --- pointing at things. Everything is in pixels of the last frame.
    /// The building whose coins are at a pixel, the one seen there, or the one whose ground it is; 0 for none.
    V.pick = (x, y) => {
      const p = pic; if (!p || !(x >= 0 && y >= 0 && x < p.sc.w && y < p.sc.h)) return 0;
      const coin = V.coins.find(c => Math.abs(x + .5 - c.x) <= c.r && Math.abs(y + .5 - c.y) <= c.r); if (coin) return coin.id;
      const i = Math.floor(y) * p.sc.w + Math.floor(x), pc = p.rr.cls[i] === 2 && p.rr.pcs[p.rr.pid[i]]; if (pc && pc.home) return pc.home;
      const it = p.T.under(...spot(p, Math.floor(x), Math.floor(y))); return it ? it.id : 0;
    };
    V.ground = (x, y) => pic ? spot(pic, x, y) : [0, 0];
    /// Where something for a building should land: in front of its door, or null when that is out of sight.
    V.landing = id => {
      const p = pic, it = p && p.T.items.get(id); if (!it) return null; const [x, y] = quarter(...p.T.front(it), p.q), at = [Math.round(2 * (x - y) + p.sc.ox), Math.round(x + y + p.sc.oy)];
      return at[0] >= 0 && at[1] >= 0 && at[0] < p.sc.w && at[1] < p.sc.h ? at : null;
    };
    return V;
  }

  /* How much of the screen the whole town takes from corner `q`, measured both ways from the square and rounded up, so the
   * picture steps back now and then instead of with every house. */
  function extent(T, q) {
    const kept = T.extent; if (kept && kept.log === T.log.length && kept.q === q) return kept.size;
    let x = 234, y = 172; for (const it of T.items.values()) for (const [a, b] of [[0, 0], [it.W, 0], [0, it.D], [it.W, it.D]]) { const [u, v] = quarter(it.X + a, it.Y + b, q); x = Math.max(x, Math.abs(2 * (u - v))); y = Math.max(y, Math.abs(u + v)); }
    const up = v => 2 * Math.ceil(v / 40) * 40, size = [up(x + 6), up(y + 20)]; T.extent = { log: T.log.length, q, size }; return size;
  }
  /* The picture for a screen of `pw` by `ph` pixels: how many of them, a whole number, one pixel of the town takes. All of
   * the town fits, unless it has grown so large that a slow computer could not keep up; `near` is steps closer or further. */
  function fit(village, q, pw, ph, near = 0) {
    const [w, h] = extent(village.town, q), least = Math.max(1, Math.ceil(Math.sqrt(pw * ph / LARGEST))), whole = Math.max(least, Math.floor(Math.min(pw / w, ph / h))), scale = Math.max(least, Math.min(Math.max(whole, Math.floor(pw / 240)), whole + near));
    return { scale, w: Math.ceil(pw / scale), h: Math.ceil(ph / scale), near: scale - whole };
  }
  const LARGEST = 1.2e6;
  /// One design by itself on a lawn, for choosing between them.
  function sample(d, q = 0) {
    const it = root.Quarters.make(d), pieces = P.backs(it.pieces).map(p => P.turn(p, q)), b = [1e9, 1e9, -1e9, -1e9], stands = it.sprites.map(s => stand(s, q)), { lawn } = root.Places.ground;
    for (const p of pieces) { const [x0, y0, x1, y1] = P.projectBox(P.pieceBBox(p), 0, 0); b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], y0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], y1); }
    // A tree has hardly any solids: its crown is a picture.
    for (const s of stands) if (s.frames || s.rows) { const x = 2 * (s.x - s.y), y = s.x + s.y - s.z, a = s.ax || 0; b[0] = Math.min(b[0], x - a); b[1] = Math.min(b[1], y - (s.rows ? s.rows.length : s.ay)); b[2] = Math.max(b[2], x + (s.rows ? s.rows[0].length - a : a)); b[3] = Math.max(b[3], y); }
    for (const s of stands) if (s.type === 'tree') { const x = 2 * (s.x - s.y), y = s.x + s.y, [wide, tall] = s.reach || [34, 76]; b[0] = Math.min(b[0], x - wide); b[1] = Math.min(b[1], y - tall); b[2] = Math.max(b[2], x + wide); b[3] = Math.max(b[3], y + 6); }
    const sc = new P.Scene(Math.ceil(b[2] - b[0]) + 16, Math.ceil(b[3] - b[1]) + 14, 0, 0); sc.ox = Math.round(8 - b[0]); sc.oy = Math.round(8 - b[1]); sc.turn = q; sc.weather = {};
    sc.ground = (x, y, px, py) => { const c = it.ground ? it.ground(x, y, px - sc.ox, py - sc.oy) : -1; return c < 0 ? lawn(x, y) : c; };
    sc.add(pieces); sc.sprites = []; for (const s of stands) if (moves(s)) live(sc.sprites, s, 3, false); else sc.sprites.push(dressed(s, sc));
    sc.sprites.sort(byDepth); shadows(sc, it.shades.map(s => cast(s, q)), [0, 0, sc.w, sc.h]); const rr = P.render(sc), pixels = P.post(sc, rr), own = new Uint8Array(pixels.length);
    // `own` is all but the lawn round it. The picture counts from (ox, oy), the corner of the design.
    for (let i = 0; i < own.length; i++) { const a = (i % sc.w + .5 - sc.ox) / 2, c = Math.floor(i / sc.w) + .5 - sc.oy, [x, y] = unturn((a + c) / 2, (c - a) / 2, q); own[i] = +(rr.cls[i] !== 1 || pixels[i] !== rr.out[i] || x >= 0 && y >= 0 && x < it.w && y < it.d); }
    return { w: sc.w, h: sc.h, ox: sc.ox, oy: sc.oy, pixels, own };
  }

  root.Sprout = { View, fit, sample, open: root.Village.open, shelves: root.Village.SHELVES, palette: () => P.RGB };
})(this);
