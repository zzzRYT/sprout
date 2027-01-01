/* Quarters: a town of straight streets and square-cornered blocks, no two of the same size. One number cuts the land
 * into plots; the plots nearest the square are built up first, one building at a time along their sides, and those
 * further out stay fields and woods until the town reaches them. Nothing already standing moves, not even when the land
 * itself grows: new land is laid round the old as a ring of its own. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash, rng, quarter } = P, { lawn, flags } = root.Places.ground;
  // Blocks staggered on the world grid. A half-cell here would alias with the 2:1 projection and read as bars on the screen.
  function cobble(x, y) {
    const row = Math.floor(y), u = x + (row & 1) * .75, block = Math.floor(u / 1.5), h = ihash(block, row, 23);
    return C('path', u - block * 1.5 < .22 || y - row < .16 ? 2 : h < .14 ? 4 : 3);
  }
  const trodden = (x, y) => C('path', ihash(Math.floor(x * 1.4), Math.floor(y * 1.4), 4) < .16 ? 1 : 2);
  // The land reaches from -LAND to LAND both ways, and RING further with every ring round it. EDGE is the street at its rim.
  // Ground as wide as a house both ways that no house can reach (YARD) becomes a yard.
  const LAND = 336, RING = 100, EDGE = 332, FAR = 99, YARD = 13;
  const mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
  // Smooth noise, 0 to 1.
  const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j); return mix(mix(ihash(i, j, s), ihash(i + 1, j, s), u), mix(ihash(i, j + 1, s), ihash(i + 1, j + 1, s), u), v); };
  const most = list => list.reduce((a, b) => Math.max(a, b)), least = list => list.reduce((a, b) => Math.min(a, b));

  // Something known for every step of the land.
  function grid(M) {
    const N = M * 2;
    const cell = (x, y) => { const i = Math.floor(x) + M, j = Math.floor(y) + M; return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
    // Keeps, for every cell around, how far it is from the edge of a disc.
    function stamp(f, x, y, h, reach) {
      const r = h + reach;
      for (let j = Math.max(-M, Math.floor(y - r)); j <= Math.min(M - 1, y + r); j++) for (let i = Math.max(-M, Math.floor(x - r)); i <= Math.min(M - 1, x + r); i++) {
        const d = Math.hypot(i + .5 - x, j + .5 - y) - h, k = (j + M) * N + i + M; if (d < f[k]) f[k] = d;
      }
    }
    function at(f, x, y) { // between the middles of four cells
      x += M - .5; y += M - .5; const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return FAR;
      const u = x - i, v = y - j, k = j * N + i; return mix(mix(f[k], f[k + 1], u), mix(f[k + N], f[k + N + 1], u), v);
    }
    return { N, cell, stamp, at, field: () => new Float32Array(N * N).fill(FAR) };
  }
  const SIZE = Object.fromEntries(Object.entries(root.Places.MAKE).map(([sort, made]) => [sort, made.size]));
  // What a town builds by itself. The rest comes from the shop.
  const SOLD = ['special', 'grand', 'relic', 'site', 'wonder'], OWN = Object.keys(SIZE).filter(sort => !SOLD.includes(sort));
  // The corner of a turned w by d plan that starts at (0, 0) again. Unturned, the front looks to +y.
  const slide = (k, w, d) => k === 1 ? [d, 0] : k === 2 ? [w, d] : k === 3 ? [0, w] : [0, 0];
  // How much of a block something fills. A great tree likes some lawn round it.
  const cover = (sort, l) => sort === 'tree' ? Math.min(l.w * l.h, 1500) / Math.max(l.w * l.h, 1500) : SIZE[sort][0] * SIZE[sort][1] / (l.w * l.h);
  const turns = (sort, l) => [0, 1].filter(t => SIZE[sort][t] <= l.w && SIZE[sort][1 - t] <= l.h);

  // ================================================================== the plan of a town
  function plan(seed, rings) {
    const M = LAND + RING * rings, land = grid(M), { N, cell, stamp } = land, r = rng((seed * 2654435761 ^ 0x51ed) >>> 0);
    const road = land.field(), leafAt = new Int16Array(N * N), nodes = [], byPlace = new Map(), lines = [];
    // How this town likes its blocks: small or roomy, and whether they lie long one way.
    const lo = 25 + r.int(0, 3), hi = 66 + r.int(0, 20), lean = (r.f() - .5) * .8;
    // Cuts a piece of land in two with a street, then each half again, until the pieces are blocks.
    function cut(r, leaves, x0, y0, x1, y1, edge, depth) {
      const w = x1 - x0, h = y1 - y0, out = Math.hypot(Math.max(x0, -x1, 0), Math.max(y0, -y1, 0)), roomy = out > 175 ? 1.5 : 1, cap = t => (lo + (hi - lo) * r.f() ** .8 * (1 + t)) * roomy;
      const canX = w >= lo * 2, canY = h >= lo * 2, large = Math.min(w, h) >= 30 && Math.max(w, h) >= 51 && w <= 84 && h <= 84 && r.chance(Math.min(w, h) >= 50 ? .75 : .6);
      if (!canX && !canY || large || w <= cap(lean) && h <= cap(-lean) && Math.max(w / h, h / w) < 2.8)
        return leaves.push({ x0, y0, x1, y1, X: Math.ceil(x0 + edge[0] + .8), Y: Math.ceil(y0 + edge[1] + .8), R: Math.floor(x1 - edge[2] - .8), B: Math.floor(y1 - edge[3] - .8) });
      const across = !canY || canX && (w * (1 + lean * .3) > h ? r.chance(.9) : r.chance(.1)), [a, b] = across ? [x0, x1] : [y0, y1], heart = depth < 2 && x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0;
      const at = Math.round(heart ? (r.chance(.5) ? 1 : -1) * (17 + r.f() * 12) : a + lo + r.f() * (b - a - lo * 2)), half = depth < 2 ? 3.6 : depth < 5 ? 2.6 + r.f() * .5 : 1.9 + r.f() * .4;
      lines.push({ across, at, a: across ? y0 : x0, b: across ? y1 : x1, h: half, main: depth < 2 });
      if (across) { cut(r, leaves, x0, y0, at, y1, [edge[0], edge[1], half, edge[3]], depth + 1); cut(r, leaves, at, y0, x1, y1, [half, edge[1], edge[2], edge[3]], depth + 1); }
      else { cut(r, leaves, x0, y0, x1, at, [edge[0], edge[1], edge[2], half], depth + 1); cut(r, leaves, x0, at, x1, y1, [edge[0], half, edge[2], edge[3]], depth + 1); }
      return 0;
    }
    const rim = e => { for (const across of [true, false]) for (const at of [-e, e]) lines.push({ across, at, a: -e, b: e, h: 2.6, main: false }); }, street = [2.6, 2.6, 2.6, 2.6];
    const old = []; cut(r, old, -EDGE, -EDGE, EDGE, EDGE, street, 0); rim(EDGE);
    const lure = [r.f() * 900, r.f() * 900], middle = old.find(l => l.x0 <= 0 && l.x1 > 0 && l.y0 <= 0 && l.y1 > 0), leaves = [];
    function settle(list, r, from) {
      for (const l of list) {
        l.id = leaves.length + 1; leaves.push(l); l.w = l.R - l.X; l.h = l.B - l.Y; const x = (l.x0 + l.x1) / 2, y = (l.y0 + l.y1) / 2;
        l.score = l === middle ? -1 : from + Math.hypot(x, y) + noise(x / 60 + lure[0], y / 60 + lure[1], 3) * 46; l.tone = r.f(); l.way = r.chance(.5);
        for (let b = l.Y; b < l.B; b++) for (let a = l.X; a < l.R; a++) { const c = cell(a, b); if (c >= 0) leafAt[c] = l.id; }
      }
    }
    settle(old, r, 0);
    for (let n = 1; n <= rings; n++) {
      const q = rng((seed * 7919 + n * 104729) >>> 0), i = EDGE + RING * (n - 1), o = i + RING, list = [];
      for (const [x0, y0, x1, y1] of [[-o, -o, o, -i], [-o, i, o, o], [-o, -i, -i, i], [i, -i, o, i]]) cut(q, list, x0, y0, x1, y1, street, 5);
      rim(o); settle(list, q, 1000 * n);
    }
    // --- streets as walks of one step, sharing the step where they meet
    lines.forEach((l, id) => {
      let last = null;
      for (let t = l.a; t <= l.b; t++) {
        const x = l.across ? l.at : t, y = l.across ? t : l.at, key = x + ',' + y; let n = byPlace.get(key);
        if (!n) { n = { x, y, tx: l.across ? 0 : 1, ty: l.across ? 1 : 0, h: l.h, road: id, i: t - l.a, main: l.main, next: [] }; byPlace.set(key, n); nodes.push(n); stamp(road, x, y, l.h, 3); }
        if (last && !last.next.includes(n)) { last.next.push(n); n.next.push(last); }
        last = n;
      }
    });
    const side = (x, y, dx, dy, n) => Array.from({ length: n + 1 }, (_, t) => byPlace.get((x + dx * t) + ',' + (y + dy * t))).filter(Boolean);
    for (const l of leaves) l.sides = [{ in: [0, 1], list: side(l.x0, l.y0, 1, 0, l.x1 - l.x0) }, { in: [-1, 0], list: side(l.x1, l.y0, 0, 1, l.y1 - l.y0) }, { in: [0, -1], list: side(l.x0, l.y1, 1, 0, l.x1 - l.x0) }, { in: [1, 0], list: side(l.x0, l.y0, 0, 1, l.y1 - l.y0) }].filter(s => s.list.length);
    // --- how far along the streets everything is from the square
    const start = nodes.reduce((a, b) => Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a); start.far = 0;
    for (let edge = [start]; edge.length;) { const more = []; for (const n of edge) for (const m of n.next) if (m.far === undefined) { m.far = n.far + 1; m.back = n; more.push(m); } edge = more; }
    leaves.sort((a, b) => a.score - b.score);
    for (const l of leaves) { for (const s of l.sides) s.far = least(s.list.map(n => n.far ?? 1e6)); l.sides.sort((a, b) => a.far - b.far); }
    // --- which blocks are given to the big things: near the square one of each before long, further out now and then
    const bag = ['market', 'tree', 'shops', 'sight', 'lake', 'factory', 'tree', 'bigmarket', 'shops', 'market', 'sight', 'tree', 'factory', 'lake', 'sight', 'shops', 'market', 'bigmarket', 'sight', 'factory', 'tree', 'lake', 'sight', 'shops'];
    for (let i = 0; i < bag.length - 1; i++) { const j = Math.min(bag.length - 1, i + r.int(0, 3)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    bag.forEach((sort, i) => {
      const from = 1 + Math.floor(i * 1.1); let best = null, cost = 1e9;
      leaves.slice(from, from + 30).forEach((l, t) => {
        if (l.place || l === middle || !turns(sort, l).length) return;
        const spare = sort === 'tree' ? Math.abs(l.w * l.h - 1500) * .4 : l.w * l.h - SIZE[sort][0] * SIZE[sort][1]; const far = t * (i < 8 ? 200 : 90); if (spare + far < cost) { cost = spare + far; best = l; }
      });
      if (best) best.place = sort;
    });
    for (const l of leaves.slice(40)) {
      if (l.place || rng((seed * 31 + l.id * 7919) >>> 0).f() > .3) continue;
      const [sort, full] = OWN.map(sort => [sort, turns(sort, l).length ? cover(sort, l) : 0]).reduce((a, b) => b[1] > a[1] ? b : a); if (full > .4) l.place = sort;
    }
    return { seed, land, road, leafAt, nodes, byPlace, leaves, middle, start, M };
  }

  // ================================================================== making one building
  const KINDS = ['cottage', 'cottage', 'cottage', 'book', 'store', 'smithy', 'clock', 'photo'];
  // Gives the house of a design its plan: as wide as its lot and never deeper.
  function house(d) {
    const q = rng(d.seed * 31 + 3), b = P.genBuilding(d.kind || q.pick(KINDS), d.size || q.pick(['S', 'M', 'M', 'L']), d.seed, d.look); b.w = d.w; root.House.plan(b, { corner: q.chance(.3), low: !!d.low }); b.d = Math.min(b.d, d.d); return b;
  }
  // The square: a fountain with lamps and benches round it.
  function square(k) {
    k.fountain(10, 10, 3.8); for (const [x, y] of [[4, 4], [16, 4], [4, 16], [16, 16]]) k.lamp(x, y); k.bench(8, 16.6); k.bench(8, 2.6); k.bench(16.4, 8, true);
    k.crowd(6, () => { const a = k.r.f() * 6.28; return [10 + Math.cos(a) * 6.8, 10 + Math.sin(a) * 6.8]; }); return k;
  }
  /* The yard behind the houses of a block: a well where two trodden paths meet, and something else in each of the four
   * corners between them. What grows there ripens with the fields. */
  function yard(k, w, d) {
    const { r } = k, cx = w / 2, cy = d / 2, R = Math.min(w, d) < 18 ? 2.8 : 4.2, beds = [];
    const spread = (from, long, gap) => { const n = Math.max(1, Math.round(long / gap)); return Array.from({ length: n }, (_, i) => from + long * (i + .5) / n); };
    const hen = (x, y) => k.put({ type: 'grid', x, y, z: 0, ax: 1, rows: r.chance(.5) ? ['.r..', 'ww.w', '.www', '.o..'] : ['..r.', 'w.ww', 'www.', '..o.'], map: { r: ['red', 3], w: r.pick([['cream', 4], ['cream', 4], ['tile2', 2]]), o: ['gold', 2] } });
    const corners = {
      garden(x, y, w, d) { beds.push([x, y, w, d, 'crop']); k.person(x + w / 2, y + d / 2); },
      flowers(x, y, w, d) { const deep = Math.min(d, 6); beds.push([x, y, w, deep, r.pick(['blossom', 'red', 'gold'])]); if (d > deep + 4) { k.bench(x + w / 2 - 2, y + deep + 1); k.tree(x + w / 2, y + deep + 5, 4); } },
      orchard(x, y, w, d) { const leaf = r.pick(['blossom', 'maple', 'leaf']); for (const a of spread(x, w, 5.4)) for (const b of spread(y, d, 5.4)) if (Math.hypot(a - cx, b - cy) > R + 1) k.tree(a, b, 3.4 + r.f() * 1.2, [leaf, 0]); },
      washing(x, y, w, d) {
        const long = Math.min(w, 11), b = y + Math.min(d / 2, 5), top = 13; for (const a of [x, x + long]) k.post(a, b, 0, top, 'oak', .4); k.beam([x, b, top - 1], [x + long, b, top - 1], .15, 'cream');
        for (const a of spread(x, long, 2.4)) { const [ramp, step] = r.pick([['cream', 4], ['cream', 4], ['azure', 2], ['red', 3], ['gold', 3]]), tall = r.int(4, 6); k.put({ type: 'grid', x: a, y: b, z: top - 1 - tall, ax: 1, bias: 2, rows: Array.from({ length: tall }, () => 'aab'), map: { a: [ramp, step], b: [ramp, step - 1] } }); }
        k.person(x + long / 2, b + 1.6); if (d > 8) hen(x + 2, b + 4);
      },
      hens(x, y, w, d) {
        w = Math.min(w, 9); d = Math.min(d, 7); beds.push([x, y, w, d, 'path']); for (const [a, b] of [[[x, y], [x + w, y]], [[x + w, y], [x + w, y + d]], [[x + w, y + d], [x, y + d]], [[x, y + d], [x, y]]]) k.fence(a, b, 4);
        k.box(x + .5, y + .5, 0, x + 2.7, y + 2.3, 5, 'oak', { tex: 'plank' }); k.gable(x + .5, y + .5, x + 2.7, y + 2.3, 5, 2.4, 'x', 'thatch', { wall: 'oak', ov: .3, hang: .3 }); for (let i = 0; i < 2 + w * d / 14; i++) hen(x + 1 + r.f() * (w - 2), y + 2.8 + r.f() * (d - 3.4));
      }
    };
    k.drum(cx, cy, 1.6, 0, 1.6, 4, 'stone', k.courses, (x, y) => Math.hypot(x - cx, y - cy) > 1 ? ['stone', 1] : ['pool', 0]); for (const x of [cx - 1.6, cx + 1.6]) k.post(x, cy, 0, 12, 'oak'); k.gable(cx - 2.3, cy - 1.5, cx + 2.3, cy + 1.5, 11, 2.6, 'x', r.pick(root.Places.tools.ROOFS), { wall: 'oak' }); k.person(cx + 2.6, cy + 1.4);
    const left = Object.keys(corners); for (const x of [1, cx + 1.4]) for (const y of [1, cy + 1.4]) corners[left.splice(r.int(0, left.length - 1), 1)[0]](x, y, cx - 2.4, cy - 2.4);
    const long = w > d; k.ground = (x, y) => {
      if (Math.hypot(x - cx, y - cy) < R) return trodden(x, y);
      for (const [a, b, wide, deep, ramp] of beds) if (x >= a && y >= b && x < a + wide && y < b + deep) {
        const u = long ? x - a : y - b, row = Math.floor(u * 2) % 4; if (ramp === 'path' || (long ? y - b : x - a) % 7 > 6) return trodden(x, y);
        return ramp === 'crop' ? C('crop', [1, 2, 3, 2][row]) : row > 1 ? C('spring', 0) : C(ramp, ihash(Math.floor(x * 2), Math.floor(y * 2), 3) < .35 ? 3 : 2);
      }
      return Math.abs(x - cx) < .9 || Math.abs(y - cy) < .9 ? trodden(x, y) : -1;
    };
    return k;
  }
  const plot = d => d.sort === 'house' ? [d.w, Math.ceil(house(d).d)] : d.sort === 'heart' ? [20, 20] : SIZE[d.sort];
  /* A building by itself, its corner at (0, 0) and its front to +y: solids, small pictures, lights, shadows, chimneys
   * and, under anything but a house, the colour of the ground. */
  function make(d, id = 1) {
    if (d.sort === 'house') {
      const b = house(d), deep = Math.ceil(b.d); b.uid = id;
      const pieces = root.House.build(b, 0, deep - b.d, 'py');
      return { w: d.w, d: deep, pieces, sprites: b.extras || [], lights: [], shades: [], ground: null, smoke: (b.smoke || []).map(([x, y, z]) => ({ x, y, z, dark: b.smokeDark, home: b.kind === 'cottage' })) };
    }
    const kit = () => root.Places.kit(0, 0, d.seed, rng(d.seed)), it = d.sort === 'heart' ? { w: 20, d: 20, ...square(kit()) } : d.sort === 'yard' ? { w: d.w, d: d.d, ...yard(kit(), d.w, d.d) } : root.Places.make(d.sort, d.seed, 0, 0, d.form);
    for (const p of it.pieces) if (p.b) p.b.uid = id;
    return { w: it.w, d: it.d, pieces: it.pieces, sprites: it.sprites, lights: it.lights, shades: it.shades, ground: it.ground || null, smoke: [] };
  }

  // ================================================================== the town itself
  function Town(seed, rings = 0) {
    const L = plan(seed, rings), { land, road, leafAt, nodes, middle, M } = L, { cell, stamp, at } = land, blockOf = new Map(L.leaves.map(l => [l.id, l]));
    const occ = new Int32Array(land.N * land.N), items = new Map(), paved = land.field(), track = land.field(), blocks = [], log = [], yards = new Map(), stale = new Set();
    const T = { seed, rings, items, yards, blocks, log, half: M, middle };
    for (const n of nodes) if (n.main) stamp(track, n.x, n.y, 1.5, 3);

    // --- setting down. `log` keeps every patch of ground that has to be drawn again, for whoever draws the town.
    const patch = (x0, y0, x1, y1) => log.push([x0, y0, x1 - x0, y1 - y0]), mark = it => patch(it.X - 3, it.Y - 3, it.X + it.W + 3, it.Y + it.D + 3);
    // What is set down or taken away changes what the blocks it touches have left.
    const fill = (it, v) => {
      for (let y = it.Y; y < it.Y + it.D; y++) for (let x = it.X; x < it.X + it.W; x++) { const c = cell(x, y); if (c >= 0 && (v || occ[c] === it.id)) occ[c] = v; }
      for (const l of L.leaves) if (it.X <= l.x1 && it.Y <= l.y1 && it.X + it.W > l.x0 && it.Y + it.D > l.y0) { stale.add(l); if (!v) { l.full = false; for (const s of l.sides) for (const n of s.list) if (n.shut) n.shut.delete(l.id); } }
    };
    const room = (X, Y, W, D) => { for (let y = Y; y < Y + D; y++) for (let x = X; x < X + W; x++) { const c = cell(x, y); if (c < 0 || road[c] < .3 || occ[c] || leafAt[c] === middle.id) return false; } return true; };
    // Only what was bought may stand on a street. Everybody looks for a way round it then, and for the old one once it is gone.
    const bought = d => SOLD.includes(d.sort), built = n => occ[cell(n.x, n.y)] !== 0, detour = d => { if (bought(d)) for (const it of items.values()) it.way = it.lanes = null; };
    /// Sets a design down with its corner at (X, Y), turned by k quarters.
    T.put = (d, X, Y, k, id) => {
      const [w, deep] = plot(d), it = { id, design: d, X, Y, k, w, d: deep, W: k & 1 ? deep : w, D: k & 1 ? w : deep, part: 1, fixed: !!d.heart }; fill(it, id); items.set(id, it); mark(it); detour(d); return it;
    };
    /// Everything that is drawn of a building, in the town's own space, made when somebody first looks.
    T.body = it => {
      if (it.body) return it.body;
      const b = make(it.design, it.id), { k } = it, [a, c] = slide(k, b.w, b.d), tx = it.X + a, ty = it.Y + c, go = (x, y) => { const [u, v] = quarter(x, y, k); return [u + tx, v + ty]; };
      P.backs(b.pieces); for (const p of b.pieces) { P.settle(p, k, tx, ty); p.home = Math.max(0, it.id); }
      const put = s => { const [x, y] = go(s.x, s.y); return { ...s, x, y, spin: k }; }, spot = ([x, y, ...o]) => [...go(x, y), ...o];
      it.local = (x, y) => quarter(x - tx, y - ty, 4 - k & 3);
      it.body = { pieces: b.pieces, sprites: b.sprites.map(put), smoke: b.smoke.map(put), lights: b.lights.map(spot), shades: b.shades.map(spot), ground: b.ground };
      for (const s of it.body.sprites) if (s.type === 'person') { s.stirs = ihash(s.who, it.id, 5) < .75; if (s.pose !== 'rest' && ihash(s.who, it.id, 6) < .55) s.path = path(it, s); }
      return it.body;
    };
    /// Where the front of a building meets the street.
    T.front = it => { const [x, y] = [[it.W / 2, it.D + 1.6], [-1.6, it.D / 2], [it.W / 2, -1.6], [it.W + 1.6, it.D / 2]][it.k]; return [it.X + x, it.Y + y]; };
    /// The first building of a block brings the streets all round it, and the way back to the square.
    T.open = l => {
      if (typeof l === 'number') l = blockOf.get(l);
      if (!l || l.built) return;
      l.built = true; stale.add(l); blocks.push(l.id); patch(l.x0, l.y0, l.x1, l.y1);
      for (const s of l.sides) for (const n of s.list) {
        const way = []; for (let m = n; m && !m.open; m = m.back) { m.open = true; stamp(paved, m.x, m.y, m.h, 3); way.push(m); }
        for (let i = 0; i < way.length; i += 24) { const run = way.slice(i, i + 24), xs = run.map(m => m.x), ys = run.map(m => m.y); patch(least(xs) - 5, least(ys) - 5, most(xs) + 5, most(ys) + 5); }
      }
    };
    T.remove = it => { fill(it, 0); items.delete(it.id); mark(it); detour(it.design); };
    T.replace = (it, d, X, Y, k) => { fill(it, 0); mark(it); return Object.assign(T.put(d, X, Y, k, it.id), { part: it.part, raw: it.raw }); };
    /// Building work goes from 0 to 1. The ground of a square or a lake is laid a little after the start (`raw` until then).
    T.build = (it, part) => { it.part = part; const raw = part < .3; if (!!it.raw !== raw) { it.raw = raw; mark(it); } };

    // --- growing
    // A house with its front to the street beside step `n`, starting there and running along it.
    function lot(l, side, n, w, deep, back) {
      const [ix, iy] = side.in, k = iy > 0 ? 2 : iy < 0 ? 0 : ix > 0 ? 1 : 3, W = ix ? deep : w, D = ix ? w : deep, X = ix > 0 ? l.X + back : ix < 0 ? l.R - W - back : n.x, Y = iy > 0 ? l.Y + back : iy < 0 ? l.B - D - back : n.y;
      return X >= l.X && Y >= l.Y && X + W <= l.R && Y + D <= l.B && room(X, Y, W, D) ? { X, Y, k } : null;
    }
    // Which big thing stands on a block kept for one, and which of its forms the town has seen least. A town gets one of
    // each before a second of any.
    function choose(l, wish) {
      const q = rng((seed * 131 + l.id * 7919) >>> 0), fits = [], [ax, ay] = l.sides[0].in;
      for (const sort of OWN) for (const t of turns(sort, l)) if (sort === l.place || cover(sort, l) > .35) fits.push([[sort, t], wish(sort) * cover(sort, l) * (sort === l.place ? 3 : sort === 'tree' ? .3 : 1) * ((ax !== 0) === !!t ? 1 : .4)]);
      const seen = {}; for (const { design: d } of items.values()) if (d.form) { seen[d.sort] = 1; seen[d.form] = (seen[d.form] || 0) + 1; }
      const fresh = fits.filter(([[sort]]) => !seen[sort]), [sort, turned] = q.wpick(fresh.length ? fresh : fits), [w, d] = SIZE[sort], W = turned ? d : w, D = turned ? w : d;
      const forms = Object.keys(root.Places.MAKE[sort].forms), rare = least(forms.map(f => seen[f] || 0)), form = q.pick(forms.filter(f => (seen[f] || 0) === rare));
      const fronts = l.sides.filter(s => (s.in[0] !== 0) === !!turned), [fx, fy] = (fronts[0] || l.sides[0]).in, k = turned ? fx > 0 ? 1 : 3 : fy > 0 ? 2 : 0;
      const roomX = l.w - W, roomY = l.h - D, mid = sort === 'tree' && roomX > 25 && roomY > 25, end = q.chance(.5) ? 1 : 0, pick = (room, dir) => mid || room < 9 ? room >> 1 : dir > 0 ? 0 : dir < 0 ? room : room * end;
      return { d: { sort, form, seed: q.int(1, 9999) }, X: l.X + pick(roomX, fx), Y: l.Y + pick(roomY, fy), k, W, D };
    }
    // The next lot along the streets round a block, or null when they are used up.
    function vacant(l) {
      for (const side of l.sides) for (const n of side.list) {
        if (n.shut && n.shut.has(l.id) || built(n)) continue;
        const q = rng((seed * 131 + n.x * 7919 + n.y * 104729 + l.id) >>> 0), size = l.score < 70 ? q.pick(['M', 'L', 'L']) : l.score < 130 ? q.pick(['S', 'M', 'L']) : q.pick(['S', 'S', 'M']), back = q.pick([0, 0, 0, 1]);
        if (!q.chance(.02)) for (const w of [q.int(13, 17), 13, 11]) for (const deep of [15, 12]) { const spot = lot(l, side, n, w, deep, back); if (spot) return { ...spot, w, deep, size, low: l.score > 150 && q.chance(.5) }; }
        (n.shut ||= new Set()).add(l.id);
      }
      l.full = true; return null;
    }
    /* The next building of the town, on the nearest ground that is free, or null when the land is full. `wish(sort)` weighs
     * the big things, or is null for a house and nothing else, and `style(q)` gives a house its kind, its size and anything
     * a capture decided. */
    T.next = (id, wish = () => 1, style = () => ({})) => {
      for (const l of L.leaves) {
        if (l === middle || l.full) continue;
        if (l.place && !l.built) { if (!wish) continue; const c = choose(l, wish); T.open(l); if (room(c.X, c.Y, c.W, c.D)) return T.put(c.d, c.X, c.Y, c.k, id); }
        const on = vacant(l); if (!on) continue;
        // Whatever is built where a house was torn down is another one.
        const { w, deep, size, low } = on, own = rng((seed * 31 + id * 7919) >>> 0), d = { sort: 'house', seed: own.int(1, 1e6), w, d: deep, size, ...(low ? { low } : {}), ...style(own) }, less = deep - plot(d)[1];
        T.open(l); return T.put(d, on.X + (on.k === 3 ? less : 0), on.Y + (on.k === 0 ? less : 0), on.k, id);
      }
      return null;
    };
    /// The square of a new town: a fountain or a great tree in the middle of its block.
    T.heart = id => { const l = middle, d = rng(seed * 77 + 5).chance(.5) ? { sort: 'tree', seed: seed % 9999 + 1, heart: 1 } : { sort: 'heart', seed, heart: 1 }; T.open(l); if (d.sort === 'tree') d.form = root.Places.make('tree', d.seed).form; return T.put(d, l.X + (l.w - 20 >> 1), l.Y + (l.h - 20 >> 1), 0, id); };

    // --- editing
    /* The buildings on a piece of ground where something is to stand, or null when nothing can: on the square, past the rim of
     * the land, where something is going up and, unless `street`, on a street. `me` does not count. */
    T.below = (X, Y, W, D, me, street) => {
      const ids = new Set(); for (let y = Y; y < Y + D; y++) for (let x = X; x < X + W; x++) { const c = cell(x, y); if (c < 0 || leafAt[c] === middle.id || !street && road[c] < .3) return null; if (occ[c] && occ[c] !== me) ids.add(occ[c]); }
      const all = [...ids].map(id => items.get(id)); return all.some(it => it.part < 1) ? null : all;
    };
    /// Brings the streets to something bought. A block kept for a big thing stays kept when another has them.
    T.reach = it => { const on = L.leaves.filter(l => l.X < it.X + it.W && l.R > it.X && l.Y < it.Y + it.D && l.B > it.Y); for (const l of on) if (!l.place) T.open(l); if (!on.some(l => l.built)) T.open(on[0]); };
    // --- the ground behind the houses
    // The largest free rectangle of a block, or null when none has room for a house.
    // shortcut: one yard to a block; when much more than the one full block in two hundred has room for a second, look for the next largest too.
    function hollow(l) {
      const up = new Array(l.w).fill(0); let best = null, most = 0;
      for (let y = l.Y; y < l.B; y++) {
        for (let i = 0; i < l.w; i++) up[i] = occ[cell(l.X + i, y)] ? 0 : up[i] + 1;
        for (let i = 0; i < l.w; i++) for (let j = i, D = up[i]; j < l.w && (D = Math.min(D, up[j])) >= YARD; j++) { const W = j - i + 1; if (W >= YARD && W * D > most) { most = W * D; best = { X: l.X + i, Y: y - D + 1, W, D }; } }
      }
      return best;
    }
    /* Where the streets round a block are full and there is still room behind the houses, they share a yard. It is no building:
     * nobody counts it or keeps it in a file, and it makes way for whatever is set down there. A house that is torn down
     * leaves it as it is. Whoever draws the town asks for this before looking at `log`. */
    T.tend = () => {
      for (const l of stale) {
        const was = l.yard, open = l.built && l !== middle, to = !open ? null : l.full || !vacant(l) ? hollow(l) : was && room(was.X, was.Y, was.W, was.D) ? was : null;
        if (was && to && ['X', 'Y', 'W', 'D'].every(k => was[k] === to[k])) continue;
        if (was) { yards.delete(was.id); mark(was); } l.yard = null; if (!to) continue;
        const id = -1 - l.id, it = l.yard = { ...to, id, design: { sort: 'yard', seed: (seed * 31 + l.id * 7919) % 9999 + 1, w: to.W, d: to.D }, k: 0, w: to.W, d: to.D, part: 1, fixed: true }; yards.set(id, it); mark(it); // -1 is the ground
      }
      stale.clear();
    };
    const yardAt = (x, y) => { const c = cell(x, y), l = c < 0 ? null : blockOf.get(leafAt[c]), it = l && l.yard; return it && x >= it.X && y >= it.Y && x < it.X + it.W && y < it.Y + it.D ? it : null; };
    T.under = (x, y) => { const c = cell(x, y); return c < 0 ? null : items.get(occ[c]) || null; };

    // ================================================================ the ground
    // Land the town has not reached: some of the blocks are ploughed, some are wood.
    const crop = (x, y) => { const c = cell(x, y), l = c < 0 ? null : blockOf.get(leafAt[c]); return l && !l.built && l.tone < .42 && x > l.X + 1 && y > l.Y + 1 && x < l.R - 1 && y < l.B - 1 ? l : null; };
    T.ground = (x, y, px, py) => {
      const c = cell(x, y); if (c < 0) return lawn(x, y);
      const it = occ[c] && items.get(occ[c]);
      if (it && it.design.sort !== 'house' && !it.fixed && !it.raw) { const { ground } = T.body(it), [a, b] = it.local(x, y), g = ground ? ground(a, b, px, py) : -1; if (g >= 0) return g; if (bought(it.design)) return lawn(x, y); }
      const p = at(paved, x, y); if (p < 0) return p > -.4 ? C('stone', 2) : cobble(x, y);
      if (leafAt[c] === middle.id && middle.built) return flags(x, y);
      if (at(track, x, y) < 0) return trodden(x, y);
      const own = yardAt(x, y), g = own ? T.body(own).ground(...own.local(x, y)) : -1; if (g >= 0) return g;
      const l = crop(x, y); if (!l) return lawn(x, y);
      // Furrows, some fields darker than others. What is ripe is painted over it (engine.js).
      const row = Math.floor((l.way ? x : y) * 2) % 4 + 4 & 3; return C('crop', l.tone < .2 ? [1, 2, 3, 2][row] : l.tone < .32 ? [0, 1, 2, 1][row] : [1, 2, 2, 0][row]);
    };

    // ================================================================ what grows and stands between
    const wood = [], near = new Map();
    for (let n = 0; n <= rings; n++) {
      const k = root.Places.kit(0, 0, seed, rng(seed + 9 + n)), q = k.r, R = LAND + RING * n, old = n && EDGE + RING * (n - 1);
      for (let i = 0; i < 4200 * (R / LAND) ** 2; i++) {
        const u = (q.f() * 2 - 1) * (R - 11), v = (q.f() * 2 - 1) * (R + 14), x = (u + v) / 2, y = (v - u) / 2, c = cell(x, y), roll = q.f(), big = q.f(); if (c < 0 || Math.max(Math.abs(x), Math.abs(y)) < old) continue;
        const home = blockOf.get(leafAt[c]), gx = Math.floor(x / 6), gy = Math.floor(y / 6);
        const close = () => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const t of near.get((gx + a) * 4096 + gy + b) || []) if (Math.hypot(t.x - x, t.y - y) < 3.4 + 2 * big) return true; return false; };
        if (road[c] < 1.6 || leafAt[c] === middle.id || close()) continue;
        const from = k.sprites.length, fir = roll < .4; if (fir) k.put({ type: 'tree', kind: 'fir', x, y, z: 0, r: q.int(4, 6), h: 5, seed: i, bias: 1 }); else if (roll < .86) k.tree(x, y, 3 + big * 2.4); else k.bush(x, y);
        const t = { x, y, home, dense: home ? home.tone : .5, fir, roll: q.f(), sprites: k.sprites.slice(from), shades: k.shades.splice(0) }, key = gx * 4096 + gy; wood.push(t); near.has(key) ? near.get(key).push(t) : near.set(key, [t]);
      }
    }
    const lamps = nodes.filter(n => n.i % 24 === 9).map(n => {
      const side = ihash(n.i, n.road, 3) < .5 ? 1 : -1, k = root.Places.kit(0, 0, seed, rng(seed)); k.lamp(n.x - n.ty * side * (n.h - .1), n.y + n.tx * side * (n.h - .1)); return { n, sprites: k.sprites, lights: k.lights };
    });
    const clear = (x, y, m) => { for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) { const c = cell(x + a, y + b); if (c < 0 || occ[c] || yardAt(x + a, y + b)) return false; } return true; };
    /// Trees and street lamps that are there now.
    T.loose = () => {
      const sprites = [], lights = [], shades = [];
      for (const t of wood) { if (t.home && t.home.built ? t.fir || t.roll > .75 : t.dense < .72 && t.roll > .14) continue; if (!clear(t.x, t.y, 2.4) || crop(t.x, t.y)) continue; sprites.push(...t.sprites); shades.push(...t.shades); }
      for (const l of lamps) if (l.n.open && clear(l.lights[0][0], l.lights[0][1], 0)) { sprites.push(...l.sprites); lights.push(...l.lights); }
      return { sprites, lights, shades };
    };

    // ================================================================ who is out
    const AROUND = [[0, 1], [1, 0], [0, -1], [-1, 0]], WET = new Set([...P.RAMP.lake, ...P.RAMP.sky]);
    // Dry ground of a place with nothing standing on it at the height of a knee.
    function free(it, x, y) {
      if (!(x >= it.X + .5 && y >= it.Y + .5 && x <= it.X + it.W - .5 && y <= it.Y + it.D - .5)) return false; // the middle of the outermost steps counts
      const { ground, pieces } = it.body; if (ground && WET.has(ground(...it.local(x, y), 0, 0))) return false;
      return !pieces.some(({ P: p }) => { for (let i = 0; i < p.length; i += 4) if (p[i] * x + p[i + 1] * y + p[i + 2] * 2.5 > p[i + 3] + .5) return false; return true; });
    }
    // A few steps somebody in a place can take from where they stand, or nothing when it is too crowded.
    function path(it, { who, x, y }) {
      for (const long of [4, 2.5]) for (let i = 0; i < 6; i++) {
        const a = (ihash(who, it.id, 7) + i / 6) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); let far = .5; while (far <= long && free(it, x + dx * far, y + dy * far)) far += .5;
        if (far > long) return [dx * long, dy * long];
      }
      return null;
    }
    /// The way out of a place for somebody in it, round whatever stands there, a step at a time: to its front, or from a yard to a back door.
    T.out = (it, x, y) => {
      const { X, Y, W, D } = it, [nx, ny] = quarter(0, 1, it.k), way = [[x, y]], inside = (a, b) => a >= 0 && b >= 0 && a < W && b < D; let { far } = T.body(it);
      if (!far) { // how many steps it is to the front from everywhere, worked out when the first one leaves
        far = it.body.far = new Int16Array(W * D).fill(-1); let edge = [];
        const reach = (list, a, b, n) => { const c = b * W + a; if (inside(a, b) && far[c] === -1) { far[c] = free(it, X + a + .5, Y + b + .5) ? n : -2; if (far[c] === n) list.push([a, b]); } };
        const doors = it.design.sort === 'yard' ? AROUND : [[nx, ny]], leads = (a, b) => !inside(a, b) && (doors.length < 2 || T.under(X + a, Y + b));
        for (let b = 0; b < D; b++) for (let a = 0; a < W; a++) if (doors.some(([u, v]) => leads(a + u, b + v))) reach(edge, a, b, 0);
        for (let n = 1; edge.length; n++) { const more = []; for (const [a, b] of edge) for (const [u, v] of AROUND) reach(more, a + u, b + v, n); edge = more; }
      }
      // From behind a counter to the nearest free ground first.
      let at = null, gap = 1e9; for (let b = 0; b < D; b++) for (let a = 0; a < W; a++) { const g = Math.hypot(X + a + .5 - x, Y + b + .5 - y); if (far[b * W + a] >= 0 && g < gap) { gap = g; at = [a, b]; } }
      if (!at) return way;
      let [a, b] = at, on = [nx, ny]; way.push([X + a + .5, Y + b + .5]);
      for (let n = far[b * W + a] - 1; n >= 0; n--) { const leads = ([u, v]) => inside(a + u, b + v) && far[(b + v) * W + a + u] === n; if (!leads(on)) on = AROUND.find(leads); a += on[0]; b += on[1]; way.push([X + a + .5, Y + b + .5]); }
      return way;
    };
    /// The ways along the streets from a building to the doors nearest to it.
    T.doors = it => {
      if (it.design.sort === 'yard') return [[]];
      if (it.doors && it.doors.log === log.length) return it.doors.ways;
      const from = T.walk(it), step = new Map(from.map((n, i) => [n, i])), [x, y] = T.front(it), found = [];
      for (const h of items.values()) {
        if (h === it || h.design.sort !== 'house' || h.part < 1) continue; const [a, b] = T.front(h); if (Math.hypot(a - x, b - y) > 70) continue;
        const way = T.walk(h), i = way.findIndex(n => step.has(n)); if (i >= 0) found.push({ way, i, j: step.get(way[i]) });
      }
      const ways = found.sort((a, b) => a.i + a.j - b.i - b.j).slice(0, 6).map(({ way, i, j }) => from.slice(0, j + 1).concat(way.slice(0, i).reverse()));
      it.doors = { log: log.length, ways: ways.length ? ways : [from] }; return it.doors.ways;
    };
    // The step of the streets after `n` on the way to the square, or the ones round what was built on it.
    function onward(n) {
      if (!n.back || !built(n.back)) return n.back ? [n.back] : [];
      const from = new Map([[n, null]]);
      for (let edge = [n]; edge.length;) {
        const more = [];
        for (const a of edge) for (const b of a.next) if (b.open && !from.has(b) && !built(b)) {
          from.set(b, a); more.push(b); if (b.far >= n.far) continue;
          const way = []; for (let m = b; m !== n; m = from.get(m)) way.unshift(m); return way;
        }
        edge = more;
      }
      return []; // no way round: they turn back there
    }
    /* The way somebody takes from their own door towards the square, as steps of the streets. They keep to it until something is built on a street. */
    T.walk = it => {
      if (it.way) return it.way;
      const [x, y] = T.front(it), [nx, ny] = quarter(0, 1.6, it.k); let n = null, gap = 14;
      for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) { const m = L.byPlace.get(Math.round(x + i) + ',' + Math.round(y + j)), g = Math.hypot(i, j); if (m && m.open && g < gap && !built(m)) { gap = g; n = m; } }
      const way = [], long = 24 + ihash(it.id, 5, seed & 255) * 90, steps = n ? Math.ceil(Math.hypot(n.x - x + nx, n.y - y + ny)) : 0; for (let i = 0; i < steps; i++) way.push({ x: x - nx + (n.x - x + nx) * i / steps, y: y - ny + (n.y - y + ny) * i / steps, h: 0 });
      for (let next = n ? [n] : []; next.length && way.length < long; next = onward(next[next.length - 1])) way.push(...next);
      return it.way = way;
    };
    return T;
  }
  root.Quarters = { Town, plot, make, SIZE, SOLD, LAND, RING };
})(this);
