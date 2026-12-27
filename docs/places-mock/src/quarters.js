/* Quarters: a town of straight streets and square-cornered blocks, no two of the same size. One number cuts the land
 * into plots; the plots nearest the square are built up first, one building at a time along their sides, and those
 * further out stay fields and woods until the town reaches them. Nothing already standing moves. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash, rng, quarter } = P, { lawn, flags } = root.Places.ground, cobble = root.Scenes.cobble;
  const M = 336, N = M * 2, FAR = 99, KINDS = ['cottage', 'cottage', 'cottage', 'book', 'store', 'smithy', 'clock', 'photo'];
  const mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
  // Smooth noise, 0 to 1.
  const noise = (x, y, s) => { const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j); return mix(mix(ihash(i, j, s), ihash(i + 1, j, s), u), mix(ihash(i, j + 1, s), ihash(i + 1, j + 1, s), u), v); };
  const field = () => new Float32Array(N * N).fill(FAR);
  const cell = (x, y) => { const i = Math.floor(x) + M, j = Math.floor(y) + M; return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  // Keeps, for every cell around, how far it is from the edge of a disc.
  function stamp(f, x, y, h, reach) {
    const r = h + reach; for (let j = Math.max(-M, Math.floor(y - r)); j <= Math.min(M - 1, y + r); j++) for (let i = Math.max(-M, Math.floor(x - r)); i <= Math.min(M - 1, x + r); i++) { const d = Math.hypot(i + .5 - x, j + .5 - y) - h, k = (j + M) * N + i + M; if (d < f[k]) f[k] = d; }
  }
  function at(f, x, y) { // between the middles of four cells
    x += M - .5; y += M - .5; const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return FAR;
    const u = x - i, v = y - j, k = j * N + i; return mix(mix(f[k], f[k + 1], u), mix(f[k + N], f[k + N + 1], u), v);
  }
  const SIZES = () => Object.fromEntries(Object.entries(root.Places.MAKE).map(([k, v]) => [k, v.size]));
  // The corner of a turned w by d plan that starts at (0, 0) again; and where its front (the +y side) looks.
  const slide = (k, w, d) => k === 1 ? [d, 0] : k === 2 ? [w, d] : k === 3 ? [0, w] : [0, 0], FRONT = [[0, 1], [-1, 0], [0, -1], [1, 0]];

  // ================================================================== the plan of a town
  function plan(seed) {
    const r = rng((seed * 2654435761 ^ 0x51ed) >>> 0), road = field(), leafAt = new Int16Array(N * N), nodes = [], byPlace = new Map(), lines = [], leaves = [];
    // How this town likes its blocks: small or roomy, and whether they lie long one way.
    const lo = 25 + r.int(0, 3), hi = 66 + r.int(0, 20), lean = (r.f() - .5) * .8;
    // Cuts a piece of land in two with a street, then each half again, until the pieces are blocks.
    function cut(x0, y0, x1, y1, edge, depth) {
      const w = x1 - x0, h = y1 - y0, out = Math.hypot(Math.max(x0, -x1, 0), Math.max(y0, -y1, 0)), roomy = out > 175 ? 1.5 : 1, cap = t => (lo + (hi - lo) * r.f() ** .8 * (1 + t)) * roomy;
      const canX = w >= lo * 2, canY = h >= lo * 2, large = Math.min(w, h) >= 30 && Math.max(w, h) >= 51 && w <= 84 && h <= 84 && r.chance(Math.min(w, h) >= 50 ? .5 : .3);
      if (!canX && !canY || large || w <= cap(lean) && h <= cap(-lean) && Math.max(w / h, h / w) < 2.8) return leaves.push({ x0, y0, x1, y1, X: Math.ceil(x0 + edge[0] + .8), Y: Math.ceil(y0 + edge[1] + .8), R: Math.floor(x1 - edge[2] - .8), B: Math.floor(y1 - edge[3] - .8) });
      const across = !canY || canX && (w * (1 + lean * .3) > h ? r.chance(.9) : r.chance(.1)), [a, b] = across ? [x0, x1] : [y0, y1], heart = depth < 2 && x0 < 0 && x1 > 0 && y0 < 0 && y1 > 0;
      const at = Math.round(heart ? (r.chance(.5) ? 1 : -1) * (17 + r.f() * 12) : a + lo + r.f() * (b - a - lo * 2)), half = depth < 2 ? 3.6 : depth < 5 ? 2.6 + r.f() * .5 : 1.9 + r.f() * .4;
      lines.push({ across, at, a: across ? y0 : x0, b: across ? y1 : x1, h: half, main: depth < 2 });
      if (across) { cut(x0, y0, at, y1, [edge[0], edge[1], half, edge[3]], depth + 1); cut(at, y0, x1, y1, [half, edge[1], edge[2], edge[3]], depth + 1); }
      else { cut(x0, y0, x1, at, [edge[0], edge[1], edge[2], half], depth + 1); cut(x0, at, x1, y1, [edge[0], half, edge[2], edge[3]], depth + 1); }
    }
    cut(4 - M, 4 - M, M - 4, M - 4, [0, 0, 0, 0], 0);
    // --- streets as walks of one step, sharing the step where they meet
    lines.forEach((l, id) => { let last = null; for (let t = l.a; t <= l.b; t++) { const x = l.across ? l.at : t, y = l.across ? t : l.at, key = x + ',' + y; let n = byPlace.get(key); if (!n) { n = { x, y, tx: l.across ? 0 : 1, ty: l.across ? 1 : 0, h: l.h, road: id, i: t - l.a, main: l.main, next: [] }; byPlace.set(key, n); nodes.push(n); stamp(road, x, y, l.h, 3); } if (last && !last.next.includes(n)) { last.next.push(n); n.next.push(last); } last = n; } });
    const lure = [r.f() * 900, r.f() * 900], middle = leaves.find(l => l.x0 <= 0 && l.x1 > 0 && l.y0 <= 0 && l.y1 > 0);
    leaves.forEach((l, i) => {
      l.id = i + 1; l.w = l.R - l.X; l.h = l.B - l.Y; const x = (l.x0 + l.x1) / 2, y = (l.y0 + l.y1) / 2; l.score = l === middle ? -1 : Math.hypot(x, y) + noise(x / 60 + lure[0], y / 60 + lure[1], 3) * 46; l.tone = r.f(); l.way = r.chance(.5);
      for (let b = l.Y; b < l.B; b++) for (let a = l.X; a < l.R; a++) { const c = cell(a, b); if (c >= 0) leafAt[c] = l.id; }
      const side = (x, y, dx, dy, n) => Array.from({ length: n + 1 }, (_, t) => byPlace.get((x + dx * t) + ',' + (y + dy * t))).filter(Boolean);
      l.sides = [{ in: [0, 1], list: side(l.x0, l.y0, 1, 0, l.x1 - l.x0) }, { in: [-1, 0], list: side(l.x1, l.y0, 0, 1, l.y1 - l.y0) }, { in: [0, -1], list: side(l.x0, l.y1, 1, 0, l.x1 - l.x0) }, { in: [1, 0], list: side(l.x0, l.y0, 0, 1, l.y1 - l.y0) }].filter(s => s.list.length);
    });
    // --- how far along the streets everything is from the square
    const start = nodes.reduce((a, b) => Math.hypot(b.x, b.y) < Math.hypot(a.x, a.y) ? b : a); start.far = 0; let edge = [start]; while (edge.length) { const more = []; for (const n of edge) for (const m of n.next) if (m.far === undefined) { m.far = n.far + 1; m.back = n; more.push(m); } edge = more; }
    leaves.sort((a, b) => a.score - b.score); for (const l of leaves) { for (const s of l.sides) s.far = Math.min(...s.list.map(n => n.far ?? 1e6)); l.sides.sort((a, b) => a.far - b.far); }
    // --- which blocks are given to the big things: the ones they fill best
    const size = SIZES(), bag = ['market', 'tree', 'shops', 'sight', 'lake', 'factory', 'tree', 'bigmarket', 'shops', 'market', 'sight', 'tree', 'factory', 'lake', 'sight', 'shops', 'market', 'bigmarket', 'sight', 'factory', 'tree', 'lake', 'sight', 'shops'], seenForms = {};
    for (let i = 0; i < bag.length - 1; i++) { const j = Math.min(bag.length - 1, i + r.int(0, 3)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    bag.forEach((sort, i) => {
      const [w, d] = size[sort], from = 1 + Math.floor(i * 1.1); let best = null, cost = 1e9;
      leaves.slice(from, from + 30).forEach((l, t) => { if (l.place || l === middle) return; for (const turned of [0, 1]) { const W = turned ? d : w, D = turned ? w : d; if (W > l.w || D > l.h) continue; const c = (sort === 'tree' ? Math.abs(l.w * l.h - 1500) * .4 : l.w * l.h - W * D) + t * 90; if (c < cost) { cost = c; best = { l, W, D, turned }; } } });
      if (!best) return; const { l, W, D, turned } = best, fronts = l.sides.filter(s => (s.in[0] !== 0) === !!turned), [fx, fy] = (fronts[0] || l.sides[0]).in, k = turned ? fx > 0 ? 1 : 3 : fy > 0 ? 2 : 0;
      const roomX = l.w - W, roomY = l.h - D, mid = sort === 'tree' && roomX > 25 && roomY > 25, end = r.chance(.5) ? 1 : 0, pick = (room, dir) => mid || room < 9 ? room >> 1 : dir > 0 ? 0 : dir < 0 ? room : room * end;
      const forms = Object.keys(root.Places.MAKE[sort].forms), used = seenForms[sort] ||= [], left = forms.filter(f => !used.includes(f)), form = r.pick(left.length ? left : forms); used.push(form);
      l.place = { sort, form, seed: r.int(1, 9999), k, X: l.X + pick(roomX, fx), Y: l.Y + pick(roomY, fy), W, D };
    });
    return { seed, road, leafAt, nodes, lines, leaves, middle, start };
  }

  // ================================================================== the town itself
  function Town(seed) {
    const L = plan(seed), { road, leafAt, nodes, middle } = L, blockOf = new Map(L.leaves.map(l => [l.id, l])), occ = new Int16Array(N * N), items = new Map(), order = [], paved = field(), track = field(), r = rng(seed * 77 + 5);
    let ids = 0; const dirty = [], T = { seed, plan: L, items, order, dirty, half: M };
    for (const n of nodes) if (n.main) stamp(track, n.x, n.y, 1.5, 3);
    // What has to be drawn again: the building and the streets it opened.
    function mark(it) {
      dirty.push([it.X - 3, it.Y - 3, it.W + 6, it.D + 6]); if (it.opened.length) { const xs = it.opened.map(n => n.x), ys = it.opened.map(n => n.y), x = Math.min(...xs) - 5, y = Math.min(...ys) - 5; dirty.push([x, y, Math.max(...xs) + 5 - x, Math.max(...ys) + 5 - y]); }
    }
    // --- making and setting down
    function build(d, id) {
      const k = root.Places.kit(0, 0, d.seed, rng(d.seed * 7919 + 13)); let out;
      if (d.sort === 'house') {
        const q = rng(d.seed * 31 + 3), b = P.genBuilding(d.kind || q.pick(KINDS), d.size || q.pick(['S', 'M', 'M', 'L']), d.seed); b.w = d.w; root.House.plan(b, { corner: q.chance(.3), low: !!d.low }); b.d = Math.min(b.d, d.d); b.uid = 1000 + id; b.home = id;
        out = { w: d.w, d: Math.ceil(b.d), pieces: root.House.build(b, 0, Math.ceil(b.d) - b.d, 'py'), sprites: (b.extras || []).map(e => e.frames ? { ...e, rows: e.frames[0] } : e), lights: [], shades: [], ground: null };
      } else { const it = root.Places.make(d.sort, d.seed, 0, 0, d.form); d.form = it.form; out = { w: it.w, d: it.d, pieces: it.pieces, sprites: it.sprites, lights: it.lights, shades: it.shades, ground: it.ground }; }
      return out;
    }
    const put = (it, X, Y, k) => { // turns a building made at the origin and sets its corner at (X, Y)
      const [a, b] = slide(k, it.w, it.d), tx = X + a, ty = Y + b, go = (x, y) => { const [u, v] = quarter(x, y, k); return [u + tx, v + ty]; };
      P.backs(it.pieces); for (const p of it.pieces) { P.settle(p, k, tx, ty); p.home = it.id; }
      it.sprites = it.sprites.map(s => { const [x, y] = go(s.x, s.y); return { ...s, x, y, spin: k }; }); it.lights = it.lights.map(([x, y, ...o]) => [...go(x, y), ...o]); it.shades = it.shades.map(([x, y, ...o]) => [...go(x, y), ...o]);
      it.local = (x, y) => quarter(x - tx, y - ty, 4 - k & 3); Object.assign(it, { X, Y, k, W: k & 1 ? it.d : it.w, D: k & 1 ? it.w : it.d }); return it;
    };
    const room = (X, Y, W, D, o = {}) => { for (let y = Y; y < Y + D; y++) for (let x = X; x < X + W; x++) { const c = cell(x, y); if (c < 0 || road[c] < .3 || occ[c] && occ[c] !== o.me || leafAt[c] === middle.id && !o.square) return false; } return true; };
    const fill = (it, v) => { for (let y = it.Y; y < it.Y + it.D; y++) for (let x = it.X; x < it.X + it.W; x++) { const c = cell(x, y); if (c >= 0 && (v || occ[c] === it.id)) occ[c] = v; } };
    function pave(n, it) { for (let m = n; m && !m.open; m = m.back) { m.open = true; it.opened.push(m); stamp(paved, m.x, m.y, m.h, 3); } }
    // The first building of a block brings the streets all round it.
    function settle(d, X, Y, k, block, id = ++ids) {
      const it = Object.assign({ id, design: d, opened: [], block }, build(d, id)), back = d.sort === 'house' ? d.d - it.d : 0; put(it, X + (k === 3 ? back : 0), Y + (k === 0 ? back : 0), k); fill(it, id); items.set(id, it);
      if (block && !block.built) { for (const s of block.sides) for (const n of s.list) pave(n, it); dirty.push([block.x0, block.y0, block.x1 - block.x0, block.y1 - block.y0]); } if (block) block.built = (block.built || 0) + 1; mark(it); return it;
    }
    // --- growing
    // A house with its front to the street beside step `n`, starting there and running along it.
    function lot(l, side, n, w, deep, back) {
      const [ix, iy] = side.in, k = iy > 0 ? 2 : iy < 0 ? 0 : ix > 0 ? 1 : 3, W = ix ? deep : w, D = ix ? w : deep, X = ix > 0 ? l.X + back : ix < 0 ? l.R - W - back : n.x, Y = iy > 0 ? l.Y + back : iy < 0 ? l.B - D - back : n.y;
      return X >= l.X && Y >= l.Y && X + W <= l.R && Y + D <= l.B && room(X, Y, W, D) ? { X, Y, k } : null;
    }
    function next() {
      if (!order.length) { const it = heart(); order.push(it.id); return it; }
      for (const l of L.leaves) {
        if (l === middle || l.full) continue;
        if (l.place && !l.set) { l.set = true; const p = l.place; if (room(p.X, p.Y, p.W, p.D)) { const it = settle({ sort: p.sort, form: p.form, seed: p.seed }, p.X, p.Y, p.k, l); it.brought = true; order.push(it.id); return it; } }
        const out = l.score;
        for (const side of l.sides) for (const n of side.list) {
          if (n.shut && n.shut.has(l.id)) continue; const q = rng((seed * 131 + n.x * 7919 + n.y * 104729 + l.id) >>> 0), size = out < 70 ? q.pick(['M', 'L', 'L']) : out < 130 ? q.pick(['S', 'M', 'L']) : q.pick(['S', 'S', 'M']), back = q.pick([0, 0, 0, 1]);
          let spot = null, w, deep; if (!q.chance(.02)) for (w of [q.int(13, 17), 13, 11]) { for (deep of [15, 12]) if ((spot = lot(l, side, n, w, deep, back))) break; if (spot) break; }
          if (!spot) { (n.shut ||= new Set()).add(l.id); continue; }
          const it = settle({ sort: 'house', seed: q.int(1, 1e6), w, d: deep, size, low: out > 150 && q.chance(.5) }, spot.X, spot.Y, spot.k, l); order.push(it.id); return it;
        }
        l.full = true;
      }
      return null;
    }
    // The square: a fountain or a great tree with lamps and benches round it, as large as its block.
    function heart() {
      const l = middle, X = l.X + (l.w - 20 >> 1), Y = l.Y + (l.h - 20 >> 1); let it;
      if (r.chance(.5)) it = settle({ sort: 'tree', seed: r.int(1, 9999), heart: 1 }, X, Y, 0, l);
      else {
        const k = root.Places.kit(0, 0, seed, rng(seed)), id = ++ids; k.fountain(10, 10, 3.8); for (const [x, y] of [[4, 4], [16, 4], [4, 16], [16, 16]]) k.lamp(x, y); k.bench(8, 16.6); k.bench(8, 2.6); k.bench(16.4, 8, true); k.crowd(6, () => { const a = k.r.f() * 6.28; return [10 + Math.cos(a) * 6.8, 10 + Math.sin(a) * 6.8]; });
        it = { id, design: { sort: 'heart' }, opened: [], block: l, w: 20, d: 20, pieces: k.pieces, sprites: k.sprites, lights: k.lights, shades: k.shades, ground: null }; put(it, X, Y, 0); fill(it, id); items.set(id, it); for (const s of l.sides) for (const n of s.list) pave(n, it); l.built = 1; mark(it);
      }
      it.fixed = true; return it;
    }
    T.grow = next;
    T.shrink = () => { const it = items.get(order.pop()); if (!it) return null; fill(it, 0); items.delete(it.id); for (const n of it.opened) n.open = false; const l = it.block; if (l) { l.built--; l.full = false; if (it.brought) l.set = false; for (const s of l.sides) for (const n of s.list) n.shut = null; } for (const o of L.leaves) o.full = false; repave(); return it; };
    const repave = () => { paved.fill(FAR); for (const n of nodes) if (n.open) stamp(paved, n.x, n.y, n.h, 3); };
    // --- editing: any clear ground will do
    T.fits = (it, X, Y, k = it.k) => { const w = k & 1 ? it.d : it.w, d = k & 1 ? it.w : it.d; return room(X, Y, w, d, { me: it.id }); };
    T.replace = (it, d, X, Y, k) => { fill(it, 0); mark(it); const next = settle(d, X, Y, k, null, it.id); next.opened = it.opened; next.block = it.block; next.brought = it.brought; return next; };
    T.make = d => build(d, 0); T.under = (x, y) => { const c = cell(x, y); return c < 0 ? null : items.get(occ[c]) || null; };
    T.box = it => [it.X, it.Y, it.W, it.D];

    // ================================================================ the ground
    // Land the town has not reached: some of the blocks are ploughed, some are wood.
    const crop = (x, y) => { const c = cell(x, y), l = c < 0 ? null : blockOf.get(leafAt[c]); return l && !l.built && l.tone < .42 && x > l.X + 1 && y > l.Y + 1 && x < l.R - 1 && y < l.B - 1 ? l : null; };
    T.ground = (x, y, px, py) => {
      const c = cell(x, y); if (c < 0) return lawn(x, y); const it = occ[c] && items.get(occ[c]);
      if (it && it.ground && !it.fixed) { const [a, b] = it.local(x, y), g = it.ground(a, b, px, py); if (g >= 0) return g; }
      const p = at(paved, x, y); if (p < 0) return p > -.4 ? C('stone', 2) : cobble(x, y);
      if (leafAt[c] === middle.id && middle.built) return flags(x, y);
      if (at(track, x, y) < 0) return C('path', ihash(Math.floor(x * 1.4), Math.floor(y * 1.4), 4) < .16 ? 1 : 2);
      const l = crop(x, y); if (l) { const s = Math.floor(l.way ? x : y) & 1; return l.tone < .22 ? C('ochre', s ? 3 : 2) : l.tone < .33 ? C('spring', s ? 2 : 1) : C('leaf', s ? 2 : 1); }
      return lawn(x, y);
    };

    // ================================================================ what grows and walks between
    const wood = []; { const k = root.Places.kit(0, 0, seed, rng(seed + 9)), q = k.r; for (let n = 0; n < 4200; n++) { const u = (q.f() * 2 - 1) * 325, v = (q.f() * 2 - 1) * 350, x = (u + v) / 2, y = (v - u) / 2, home = blockOf.get(leafAt[Math.max(0, cell(x, y))]), dense = home ? home.tone : .5, roll = q.f(), big = q.f(), c = cell(x, y); if (road[c] < 1.6 || leafAt[c] === middle.id || wood.some(t => Math.abs(t.x - x) < 5 && Math.abs(t.y - y) < 5 && Math.hypot(t.x - x, t.y - y) < 3.4 + 2 * big)) continue;
      const from = k.sprites.length; if (roll < .4) k.put({ type: 'tree', kind: 'fir', x, y, z: 0, r: q.int(4, 6), h: 5, seed: n, bias: 1 }); else if (roll < .86) k.tree(x, y, 3 + big * 2.4); else k.bush(x, y); wood.push({ x, y, home, dense, fir: roll < .4, roll: q.f(), sprites: k.sprites.slice(from), shades: k.shades.splice(0) }); } }
    const lively = nodes.filter(n => true).map((n, i) => { const h = ihash(n.road, n.i, 17 + (seed & 255)), side = ihash(n.i, n.road, 3) < .5 ? 1 : -1, k = root.Places.kit(0, 0, seed * 3 + i, rng(seed * 5 + i)); if (n.i % 24 === 9) k.lamp(n.x - n.ty * side * (n.h - .1), n.y + n.tx * side * (n.h - .1)); else if (h < .03) k.crowd(1, () => [n.x - n.ty * side * n.h * .5, n.y + n.tx * side * n.h * .5]); else return null; return { n, sprites: k.sprites, lights: k.lights }; }).filter(Boolean);
    const clear = (x, y, m) => { for (const [a, b] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) { const c = cell(x + a, y + b); if (c < 0 || occ[c]) return false; } return true; };
    // Everything loose that is there now.
    T.loose = () => {
      const sprites = [], lights = [], shades = [], pieces = [];
      for (const t of wood) { if (!clear(t.x, t.y, 2.4)) continue; const inTown = t.home && t.home.built; if (inTown ? t.fir || t.roll > .75 : t.dense < .72 && t.roll > .14) continue; if (crop(t.x, t.y)) continue; sprites.push(...t.sprites); shades.push(...t.shades); }
      for (const l of lively) if (l.n.open && clear(l.n.x, l.n.y, 0)) { sprites.push(...l.sprites); lights.push(...l.lights); }
      return { sprites, lights, shades, pieces };
    };
    return T;
  }
  root.Quarters = { Town, plan, M };
})(this);
