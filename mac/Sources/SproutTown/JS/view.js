/* The picture of a town, looked at from any of its four corners, from near or far. One view belongs to one screen and
 * draws the town that village.js keeps. The town is baked once, then only what changed, what scrolled into sight and what
 * moves is drawn, so a town of hundreds of buildings costs little more to watch than a small one. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, W = root.Weather, { C, ihash, quarter, unturn } = P;
  const TALL = 124, SIDE = 26, SHADOW = 125, POP = S.POP, DUST = .6;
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
  // Shadows under trees, as a mask over the picture.
  function shadows(sc, list, q) {
    sc.shade = sc.shade && sc.shade.length === sc.w * sc.h ? sc.shade.fill(0) : new Uint8Array(sc.w * sc.h);
    for (const [x, y, rw] of list) {
      const [a, b] = quarter(x, y, q), sx = Math.round(2 * (a - b) + sc.ox + rw * .7), sy = Math.round(a + b + sc.oy), rh = Math.max(1.2, rw * .4); if (sx + rw < 0 || sx - rw > sc.w || sy + rh < 0 || sy - rh > sc.h) continue;
      for (let j = -Math.ceil(rh); j <= rh; j++) for (let i = -Math.ceil(rw); i <= rw; i++) if ((i / rw) ** 2 + (j / rh) ** 2 <= 1) { const X = sx + i, Y = sy + j; if (X >= 0 && Y >= 0 && X < sc.w && Y < sc.h) sc.shade[Y * sc.w + X] = 1; }
    }
  }
  const byDepth = (a, b) => a.x + a.y - b.x - b.y;

  /* What moves in a building: sails, water, smoke. `t` is seconds. */
  function live(out, s, t, dark) {
    if (s.frames) return out.push({ ...s, rows: s.frames[Math.floor(t * 8 / s.rate) % s.frames.length] });
    if (s.type === 'jet') for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, u = (t * 1.05 + i * .39) % 1; out.push({ type: 'px', x: s.x + Math.cos(a) * 2.6 * u, y: s.y + Math.sin(a) * 2.6 * u, z: s.z + u * (8 - 17 * u), col: C('sky', i % 2 + 2), bias: 4 }); }
    else if (s.type === 'steam') for (let i = 0; i < 6; i++) { const p = (t * .16 + i / 6) % 1, g = s.big; out.push({ type: 'puff', x: s.x + p * p * 4 * g, y: s.y - p * p * 4 * g, z: s.z + 2 + p * 20 * g, r: (1.4 + p * 3.2) * g, a: p > .7 ? 1 - (p - .7) * 2.6 : 1, c: s.dark ? C('shingle', 2) : C('cream', 4), c2: s.dark ? C('shingle', 1) : C('pale', 3), bias: 6 }); }
    else for (let k = 0; k < 3; k++) { // the smoke of a hearth
      const p = (t * .22 + k / 3 + s.phase) % 1, drift = p * p * (5 + 2 * Math.sin(t * .5 + s.phase * 9)), dk = dark || s.dark;
      out.push({ type: 'puff', x: s.x + drift * .5, y: s.y - drift * .5, z: s.z + 1.5 + p * 11, r: 1.3 + p * 1.7, a: p > .75 ? 1 - (p - .75) * 2.4 : 1, c: dk ? C('slate', 2) : C('pale', 3), c2: dk ? C('slate', 1) : C('stone', 3), lit: 1, bias: 3 });
    }
    return 0;
  }

  // ================================================================== a building going up
  /* Its parts in the order they are put up: storey by storey for a house, from the ground up for anything else. */
  function stages(pieces) {
    const steps = [...new Set(pieces.map(p => p.step))].sort((a, b) => a - b); if (steps.length > 3) return steps.map(s => pieces.filter(p => p.step === s));
    const low = p => (p.bb || (p.bb = P.pieceBBox(p)))[2], order = pieces.slice().sort((a, b) => low(a) - low(b)), size = Math.max(1, Math.ceil(order.length / 24)), out = [];
    for (let i = 0; i < order.length; i += size) out.push(order.slice(i, i + size)); return out;
  }
  const around = list => { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const p of list) { const q = p.bb || (p.bb = P.pieceBBox(p)); for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], q[i]); b[i + 3] = Math.max(b[i + 3], q[i + 3]); } } return b; };

  // ================================================================== one view
  function View(village) {
    let pic = null, next = null, seen = null, strolled = null, stillRest = false, out = null;
    const V = { get village() { return village; }, set village(v) { village = v; pic = next = null; } };

    // A picture is the town from one corner at one size: everything a change of either makes useless.
    function begin(o, key) {
      const sc = new P.Scene(o.w, o.h, 0, 0), T = village.town;
      sc.turn = o.cam.q; sc.time = o.dusk ? 'dusk' : 'day';
      const p = { key, T, sc, q: o.cam.q, scale: o.scale, rr: null, bodies: new Map(), log: T.log.length, todo: [[0, 0, o.w, o.h]], still: null, water: null, eaves: null, dress: '', band: null };
      sc.ground = (x, y, px, py) => T.ground(x, y, px - sc.ox, py - sc.oy);
      aim(p, o.cam); sky(p, o); furnish(p); return p;
    }
    const middle = (p, cam) => { const [a, b] = quarter(cam.x, cam.y, p.q); return [Math.round(p.sc.w / 2 - 2 * (a - b)), Math.round(p.sc.h / 2 - a - b) + 14]; };
    const aim = (p, cam) => { [p.sc.ox, p.sc.oy] = middle(p, cam); };
    // What a patch of ground can cover on the screen, with everything standing on it.
    function reach(p, [x, y, w, d]) {
      const c = [[0, 0], [w, 0], [0, d], [w, d]].map(([a, b]) => quarter(x + a, y + b, p.q)), X = c.map(([a, b]) => 2 * (a - b) + p.sc.ox), Y = c.map(([a, b]) => a + b + p.sc.oy);
      return [Math.max(0, Math.floor(Math.min(...X)) - SIDE), Math.max(0, Math.floor(Math.min(...Y)) - TALL), Math.min(p.sc.w, Math.ceil(Math.max(...X)) + SHADOW), Math.min(p.sc.h, Math.ceil(Math.max(...Y)) + 12)];
    }
    const empty = r => r[0] >= r[2] || r[1] >= r[3];

    // --- the season and how ripe the fields are, painted over the finished picture
    function sky(p, o) {
      const { sc } = p, steps = W.steps(o.climate), ripe = Math.round((o.ripe || 0) * 24) / 24, key = JSON.stringify([steps, ripe]); if (p.dress === key) return;
      p.dress = key; sc.climate = steps || null;
      const cover = steps ? steps.cover : 0, weather = steps && W.dress(sc, steps);
      sc.dress = (i, x, y, c, edge, rr) => {
        const k = CROP[c]; if (!k || rr.cls[i] !== 1) return weather ? weather(i, x, y, c, edge, rr) : c;
        const a = x - sc.ox, b = y - sc.oy; if (cover > .2 && (k < (cover > .65 ? 4 : 3) || ihash(a, b, 7) < cover * .55)) return C('snow', k > 4 ? 3 : k);
        return W.field(a + 40, b + 90) < ripe ? RIPE[c] : c;
      };
      p.still = null; if (p.rr) p.band = 0;
    }

    // --- what stands where. Only what is in sight is made.
    function furnish(p) {
      const { sc, bodies, T } = p; let changed = !p.loose; const gone = new Set();
      for (const [id, b] of bodies) if (T.items.get(id) !== b.it) { for (const x of b.pieces) gone.add(x); bodies.delete(id); changed = true; }
      if (gone.size) { sc.pieces = sc.pieces.filter(x => !gone.has(x)); if (p.rr) for (const x of gone) if (x._i !== undefined) p.rr.pcs[x._i] = null; }
      for (const it of T.items.values()) {
        if (bodies.has(it.id) || empty(reach(p, [it.X, it.Y, it.W, it.D]))) continue;
        const body = T.body(it), b = { it, body, pieces: copy(body.pieces, p.q), shown: it.part, site: null }; bodies.set(it.id, b); sc.add(b.pieces); changed = true; if (it.part < 1) fence(p, b);
      }
      if (!changed) return;
      p.loose = T.loose(); p.still = null; const shades = p.loose.shades.slice(), lights = p.loose.lights.slice(); p.movers = [];
      for (const b of bodies.values()) if (!b.site) {
        shades.push(...b.body.shades); lights.push(...b.body.lights);
        for (const s of b.body.sprites) if (moves(s)) p.movers.push(stand(s, p.q));
        b.body.smoke.forEach((s, k) => { if (s.dark || ihash(b.it.id, 17, k) < (s.home ? .4 : .2)) p.movers.push(Object.assign(stand(s, p.q), { phase: ihash(b.it.id, k, 2) })); });
      }
      sc.lights = lights.map(([x, y, z, r]) => [...quarter(x, y, p.q), z, r]); shadows(sc, shades, p.q);
    }

    // --- baking. A part of the town at a time, so nothing ever waits for all of it.
    function bake(p, until) {
      while (p.todo.length) {
        const r = p.todo.pop(); if (empty(r)) continue;
        if (r[3] - r[1] > 48) p.todo.push([r[0], r[1] + 40, r[2], r[3]]);
        const part = [r[0], r[1], r[2], r[3] - r[1] > 48 ? r[1] + 40 : r[3]]; p.rr = P.render(p.sc, { rr: p.rr, region: part });
        // An outline looks one pixel past the edge, and a puddle shows what stands up to 25 pixels above it.
        P.post(p.sc, p.rr, { region: [part[0] - 1, part[1] - 1, part[2] + 1, part[3] + (p.sc.climate && p.sc.climate.wet ? 26 : 1)], sprites: false }); p.water = p.eaves = null;
        if (Date.now() >= until) return false;
      }
      return true;
    }
    function changes(p) {
      const { log } = p.T; if (p.log === log.length) return;
      const boxes = log.slice(p.log).map(b => reach(p, b)).filter(r => !empty(r)); p.log = log.length; furnish(p); if (!boxes.length) return;
      const area = ([a, b, c, d]) => (c - a) * (d - b), one = boxes.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      p.todo.push(...(area(one) < boxes.reduce((sum, b) => sum + area(b), 0) ? [one] : boxes));
    }
    // Scrolling keeps what is already drawn.
    function scroll(p, cam) {
      const { sc, rr } = p, [ox, oy] = middle(p, cam), dx = ox - sc.ox, dy = oy - sc.oy, { w, h } = sc; if (!dx && !dy) return;
      sc.ox = ox; sc.oy = oy; for (const x of sc.pieces) x.at = null; p.loose = null;
      if (!rr || Math.abs(dx) > w * .7 || Math.abs(dy) > h * .7) p.todo = [[0, 0, w, h]];
      else {
        const by = dy * w + dx, to = Math.max(0, by), from = Math.max(0, -by), end = w * h - to; for (const k of ['out', 'depth', 'pid', 'bid', 'cls', 'emit', 'ghost', 'up', 'dim', 'final']) rr[k].copyWithin(to, from, end);
        const lit = new Set(); for (const i of rr.windows) { const x = i % w + dx, y = Math.floor(i / w) + dy; if (x >= 0 && x < w && y >= 0 && y < h) lit.add(y * w + x); } rr.windows = lit;
        p.todo = p.todo.map(([a, b, c, d]) => [Math.max(0, a + dx), Math.max(0, b + dy), Math.min(w, c + dx), Math.min(h, d + dy)]);
        if (dx) p.todo.push(dx > 0 ? [0, 0, dx + 1, h] : [w + dx - 1, 0, w, h]);
        if (dy) p.todo.push(dy > 0 ? [0, 0, w, dy + 1] : [0, h + dy - 1, w, h]);
      }
      furnish(p);
    }

    // --- the building going up
    function fence(p, b) {
      const groups = stages(b.pieces), n = Math.floor(b.shown * groups.length + 1e-6); b.site = { groups, n, top: around(b.pieces)[5], since: null, born: groups.map(() => -1e9) };
      groups.forEach((g, i) => { for (const x of g) x.ghost = i >= n; });
    }
    const settle = (p, x) => { x.drawn = x.hidden ? null : (P.place(x, p.sc), x.reach); };
    /* Moves one building on. Its walls go up as fast as they are earned, but never faster than an eye can follow. */
    function raise(p, b, t, step, o, sprites) {
      const { site, it } = b, { groups } = site, went = b.shown;
      b.shown = o.reduce ? it.part : Math.min(it.part, b.shown + step / (it.design.sort === 'house' ? 7 : 12));
      const n = b.shown >= 1 ? groups.length : Math.min(groups.length - 1, Math.floor(b.shown * groups.length + 1e-6)), box = [1e9, 1e9, -1e9, -1e9];
      const grow = r => { if (r) { box[0] = Math.min(box[0], r[0]); box[1] = Math.min(box[1], r[1]); box[2] = Math.max(box[2], r[2]); box[3] = Math.max(box[3], r[3]); } };
      for (let i = site.n; i < n; i++) site.born[i] = o.reduce ? -1e9 : t;
      site.n = n;
      groups.forEach((g, i) => {
        const age = t - site.born[i], pop = i < n && age < POP, was = site.born[i] === -1e9 ? 0 : age - step; if (i >= n || !pop && was >= POP && !g[0].anim && !g[0].ghost) return;
        const a = around(g);
        if (pop || g[0].anim || g[0].ghost) for (const x of g) {
          if (x.drawn === undefined) settle(p, x);
          grow(x.drawn); x.ghost = false; const sz = pop ? Math.max(.02, S.popScale(age / POP)) : 1, sxy = Math.max(.84, Math.min(1.18, 1 / Math.sqrt(Math.max(sz, .5))));
          x.anim = pop ? { ax: (a[0] + a[3]) / 2, ay: (a[1] + a[4]) / 2, az: a[2], sx: sxy, sy: sxy, sz } : null; x.at = null; settle(p, x); grow(x.drawn);
        }
        if (age < DUST) for (let k = 0; k < 10; k++) { // a ring of dust round the foot of what has just landed
          const f = age / DUST, ang = k / 10 * Math.PI * 2 + i; sprites.push({ type: 'puff', x: (a[0] + a[3]) / 2 + Math.cos(ang) * ((a[3] - a[0]) / 2 + .5 + f * 3), y: (a[1] + a[4]) / 2 + Math.sin(ang) * ((a[4] - a[1]) / 2 + .5 + f * 3), z: a[2] + 1 + f * 4, r: 1.6 + f * 2.2, a: f < .5 ? 1 : 1 - (f - .5) * 1.8, c: C('cream', 4), c2: C('path', 3), bias: 2 });
        }
      });
      if (box[0] < box[2]) p.todo.push([Math.max(0, Math.floor(box[0] - 4)), Math.max(0, Math.floor(box[1] - 4)), Math.min(p.sc.w, Math.ceil(box[2] + 4)), Math.min(p.sc.h, Math.ceil(box[3] + 4))]);
      if (b.shown >= 1 && t - site.born[groups.length - 1] >= POP && !groups.some(g => g[0].anim)) { b.site = null; b.done = went < 1 || site.since !== null ? t : null; p.loose = null; return; }
      if (site.since === null) site.since = t;
      // The builders work while the user does, and sit down when nobody is there.
      const T = p.T, crew = it.design.sort === 'house' ? 1 : 3, [fx, fy] = T.front(it), [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][it.k], [vx, vy] = quarter(dx, dy, p.q);
      for (let k = 0; k < crew; k++) {
        const off = (k - (crew - 1) / 2) * 7, [x, y] = quarter(fx + dy * off, fy + dx * off, p.q), hit = Math.floor(t / .22 + k * 1.4) % 2 === 1 && !o.reduce, left = vx - vy > 0, work = o.busy || b.shown < it.part;
        sprites.push({ ...root.Folk.person(it.id * 3 + k, x, y, { pose: work ? hit ? 'down' : 'up' : 'rest', left, weather: p.sc.weather }), bias: 2 });
        if (work && hit) sprites.push({ type: 'px', x: x + (left ? -1.8 : 1.8), y: y - (left ? -1.8 : 1.8), z: 6, col: C('glow', 3), lit: 1, bias: 3 });
      }
    }
    function sparkle(p, b, t, sprites) {
      const age = t - b.done; if (age > .6) { b.done = null; return; }
      const [x, y] = quarter(b.it.X + b.it.W / 2, b.it.Y + b.it.D / 2, p.q), top = around(b.pieces)[5];
      for (let k = 0; k < 6; k++) { const ang = k / 6 * Math.PI * 2 + age * 6, r = 3 + age * 8, big = Math.abs(age - .1 - k % 3 * .12) < .11; sprites.push({ type: 'grid', x: x + Math.cos(ang) * r, y: y + Math.sin(ang) * r, z: top + 2 + age * 6, rows: big ? ['.g.', 'gwg', '.g.'] : ['g'], ax: big ? 1 : 0, ui: 1 }); }
    }

    // --- who walks about: somebody from every few houses, to the square and home again
    const BENCH = { rows: ['wwwwwwwwwwwwwww', 'kkkkkkkkkkkkkkk', 'wwwwwwwwwwwwwww', 'kkkkkkkkkkkkkkk', '.k...........k.', '.k...........k.'], map: { k: ['wood', 0], w: ['wood', 4] } };
    function stroll(p, t, resting, sprites) {
      const homes = []; for (const it of p.T.items.values()) if (it.part === 1 && !it.fixed) homes.push(it);
      const every = Math.max(1, Math.ceil(homes.length / 60));
      for (let i = 0; i < homes.length; i += every) {
        const it = homes[i], way = p.T.walk(it), last = way.length - 1; if (last < 8) continue;
        const pace = 5 + ihash(it.id, 9) * 3, go = last / pace, inside = 3 + ihash(it.id, 10) * 9, there = 2 + ihash(it.id, 11) * 7, u = (t + ihash(it.id, 16) * 500) % (2 * go + inside + there);
        const back = u > go + there; if (u > 2 * go + there) continue;
        const at = Math.min(last, back ? (2 * go + there - u) * pace : u * pace), standing = !back && u >= go, a = Math.min(last - 1, Math.floor(at)), f = at - a;
        // On the right-hand side of the street, cutting the corners a little.
        const spot = k => { const m = way[k], n = way[Math.min(last, k + 1)], o = way[Math.max(0, k - 1)], s = back ? 1 : -1, hx = Math.sign(n.x - o.x) * s, hy = Math.sign(n.y - o.y) * s; return [m.x + hy * m.h * .45, m.y - hx * m.h * .45]; };
        const [x0, y0] = spot(a), [x1, y1] = spot(a + 1), [x, y] = quarter(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, p.q), sx = 2 * (x - y) + p.sc.ox, sy = x + y + p.sc.oy; if (sx < -9 || sy < 0 || sx > p.sc.w + 9 || sy > p.sc.h + 24) continue;
        const [hx, hy] = quarter((x1 - x0) * (back ? -1 : 1), (y1 - y0) * (back ? -1 : 1), p.q);
        if (resting) sprites.push({ type: 'grid', x, y, z: 0, ax: 7, bias: 1, ...BENCH });
        sprites.push(root.Folk.person(it.id, x, y, { pose: resting ? 'rest' : standing ? 0 : Math.floor(at * 1.25) % 4, back: !resting && hx + hy < 0, left: hx < hy, weather: p.sc.weather }));
      }
    }

    // --- marks for editing
    function outline(p, buf, id) {
      const b = p.bodies.get(id); if (!b) return; const { W: w, H: h, bid } = p.rr, r = reach(p, [b.it.X, b.it.Y, b.it.W, b.it.D]);
      ground(p, buf, b.it, 'gold', false);
      for (let y = r[1]; y < r[3]; y++) for (let x = r[0]; x < r[2]; x++) {
        const i = y * w + x; if (bid[i] !== id) continue;
        if (bid[i - 1] !== id || bid[i + 1] !== id || bid[i - w] !== id || bid[i + w] !== id) buf[i] = C('gold', 3);
        else if (bid[i - 2] !== id || bid[i + 2] !== id || bid[i - 2 * w] !== id || bid[i + 2 * w] !== id) buf[i] = C('cream', 4);
      }
    }
    function ground(p, buf, { X, Y, W: w, D: d }, ramp, over) { // a lot drawn on the ground, or over everything
      const { sc } = p, r = reach(p, [X, Y, w, d]), light = C(ramp, 3), soft = C(ramp, 2);
      for (let py = r[1]; py < r[3]; py++) for (let px = r[0]; px < r[2]; px++) {
        const i = py * sc.w + px; if (!over && p.rr.cls[i] !== 1) continue;
        const [x, y] = spot(p, px, py), e = Math.min(x - X, X + w - x, y - Y, Y + d - y); if (e < 0) continue;
        if (e < .8) buf[i] = light; else if ((px + py) % 2 === 0) buf[i] = soft;
      }
    }
    const spot = (p, px, py) => { const a = (px + .5 - p.sc.ox) / 2, b = py + .5 - p.sc.oy; return unturn((a + b) / 2, (b - a) / 2, p.q); };

    // --- one frame
    /* `o`: w, h and scale of the picture wanted; cam { q, x, y }, the corner it is seen from and the ground in its middle;
     * now in seconds; dusk, reduce, resting, busy; climate and ripe; select an id, plan a lot to show; budget in ms. */
    V.frame = o => {
      const started = Date.now(), t = o.now, step = seen === null ? 0 : Math.max(0, Math.min(.25, t - seen)), key = [o.w, o.h, o.scale, o.cam.q, !!o.dusk].join();
      seen = t; if (strolled === null) strolled = t; if (!o.resting && !o.reduce) strolled += step;
      const climate = o.climate, weather = climate ? { umbrella: climate.rain > .15, scarf: climate.cover > .3 || (climate.mix > .5 ? climate.to : climate.from) === 'winter' } : {};
      if (next && (next.key !== key || next.T !== village.town)) next = null;
      if (pic && pic.key === key && pic.T === village.town) next = null;
      else if (!next) { next = begin(o, key); if (!pic || pic.T !== village.town) { bake(next, Infinity); pic = next; next = null; } }
      if (next) {
        sky(next, o); changes(next); if (bake(next, started + (o.budget || 12))) { pic = next; next = null; }
      }
      const p = pic, { sc } = p, buildsNow = [];
      if (!next) { scroll(p, o.cam); sky(p, o); }
      if (JSON.stringify(sc.weather) !== JSON.stringify(weather)) { sc.weather = weather; p.still = null; }
      changes(p); if (p.loose === null) furnish(p);
      sc.frame = Math.floor(t * 8); sc.sprites = [];
      for (const b of p.bodies.values()) { if (b.site) { raise(p, b, t, step, o, sc.sprites); buildsNow.push(b); } else if (b.done) sparkle(p, b, t, sc.sprites); }
      if (p.loose === null) furnish(p);
      // What a hand moves or a hammer raises must keep up; everything else may take a few frames.
      const whole = bake(p, next ? started : started + (o.budget || 12));
      if (p.band !== null) { const tall = step === 0 || o.reduce ? sc.h : Math.ceil(sc.h / 16), y = p.band; P.post(sc, p.rr, { region: [0, y, sc.w, y + tall], sprites: false }); p.band = y + tall < sc.h ? y + tall : null; }
      if (!p.still) {
        const all = p.loose.sprites.slice(); for (const b of p.bodies.values()) if (!b.site) for (const s of b.body.sprites) if (!moves(s)) all.push(s);
        const list = []; for (const s of all) { const [x, y] = quarter(s.x, s.y, p.q), sx = 2 * (x - y) + sc.ox, sy = x + y - (s.z || 0) + sc.oy; if (sx > -60 && sx < sc.w + 60 && sy > -4 && sy < sc.h + 130) list.push(dressed(stand(s, p.q, o.dusk), sc)); }
        if (sc.climate) list.push(...W.decor(sc, p.loose.sprites.filter(s => s.lamp).map(s => stand(s, p.q))));
        p.still = P.fixedPixels(sc, p.rr, list.sort(byDepth));
      }
      for (const s of p.movers) { const sx = 2 * (s.x - s.y) + sc.ox, sy = s.x + s.y - s.z + sc.oy; if (sx > -30 && sx < sc.w + 30 && sy > -20 && sy < sc.h + 60) live(sc.sprites, s, o.reduce ? 3 : t, o.dusk); }
      stroll(p, strolled, !!o.resting, sc.sprites); sc.sprites.sort(byDepth);
      const buf = out && out.length === sc.w * sc.h ? out : out = new Uint8Array(sc.w * sc.h); buf.set(p.rr.final);
      if (!o.reduce) glitter(p, buf, t);
      P.paintFixed(p.still, p.rr, buf); P.overlay(sc, p.rr, buf);
      if (climate) { if (climate.rain > .04) p.eaves ??= p.rr.eaves = W.eaves(p.rr); W.paint(sc, p.rr, buf, climate, t, o.reduce); }
      if (o.select) outline(p, buf, o.select);
      if (o.plan) ground(p, buf, o.plan, o.plan.free ? 'glow' : 'red', true);
      V.width = sc.w; V.height = sc.h; V.scale = p.scale; V.baking = !!next || !whole || p.band !== null; V.building = buildsNow.some(b => b.shown < b.it.part || t - Math.max(...b.site ? b.site.born : [-1e9]) < DUST);
      return buf;
    };
    // Ripples on the lakes, and by night a fire here and there behind the windows.
    function glitter(p, buf, t) {
      const { sc, rr } = p, frozen = sc.climate && sc.climate.cover >= .45;
      if (!p.water) { p.water = []; for (let i = 0; i < rr.out.length; i++) if (rr.cls[i] === 1 && WATER[rr.out[i]]) p.water.push(i); }
      const beat = Math.floor(t * 3), n = frozen ? 0 : Math.min(400, p.water.length / 70), night = sc.time === 'dusk', c = night ? P.NIGHT[C('sky', 1)] : C('sky', 3);
      for (let k = 0; k < n; k++) { const age = (beat + k) % 5, i = p.water[Math.floor(ihash(k, Math.floor((beat + k) / 5), 71) * p.water.length)], long = [1, 2, 3, 2, 1][age]; for (let j = 0; j < long; j++) if (rr.cls[i + j] === 1 && WATER[rr.out[i + j]]) buf[i + j] = c; }
      if (!night) return;
      const now = t % 19;
      for (const i of rr.windows) {
        const x = i % sc.w, y = Math.floor(i / sc.w); if (rr.emit[i] === 3) { buf[i] = C('glow', ihash(x, y, Math.floor(t * 7)) < .3 ? 3 : 2); continue; }
        let cycle = now + 19 * ihash(rr.bid[i], (x >> 2) + 7 * (y >> 3)); if (cycle >= 19) cycle -= 19; if (cycle < 1.5) buf[i] = C('glow', cycle < .4 ? 1 : cycle < 1.15 ? 2 : 3);
      }
    }

    // --- pointing at things. Everything is in pixels of the last frame.
    /// The building seen at a pixel, or the one whose ground it is; 0 for neither.
    V.pick = (x, y) => {
      const p = pic; if (!p || !(x >= 0 && y >= 0 && x < p.sc.w && y < p.sc.h)) return 0;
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
    let x = 0, y = 0; for (const it of T.items.values()) for (const [a, b] of [[0, 0], [it.W, 0], [0, it.D], [it.W, it.D]]) { const [u, v] = quarter(it.X + a, it.Y + b, q); x = Math.max(x, Math.abs(2 * (u - v))); y = Math.max(y, Math.abs(u + v)); }
    const up = v => Math.ceil(v / 40) * 40; return [2 * up(x + 16), 2 * up(y + 20)];
  }
  /// One design by itself on a lawn, for choosing between them.
  function sample(d, w, h, q, up) {
    const it = root.Quarters.make(d), sc = new P.Scene(w, h, 0, 0), [mx, my] = quarter(it.w / 2, it.d / 2, q), { lawn } = root.Places.ground;
    sc.ox = Math.round(w / 2 - 2 * (mx - my)); sc.oy = Math.round(h / 2 - mx - my) + up; sc.turn = q; sc.weather = {}; sc.ground = (x, y, px, py) => { const c = it.ground ? it.ground(x, y, px, py) : -1; return c < 0 ? lawn(x, y) : c; };
    sc.add(P.backs(it.pieces).map(p => P.turn(p, q))); sc.sprites = []; for (const s of it.sprites) { const e = stand(s, q); if (moves(s)) live(sc.sprites, e, 3, false); else sc.sprites.push(dressed(e, sc)); }
    sc.sprites.sort(byDepth); shadows(sc, it.shades, q); return P.post(sc, P.render(sc));
  }

  root.Sprout = { View, extent, sample, open: root.Village.open, palette: () => P.RGB };
})(this);
