/* Places: what a town has besides houses. Seven sorts, each with several forms, and a seed that changes the size, the
 * colours, the goods and who is about. Everything is solid, so the town can be looked at from all four corners.
 *
 * Own space: x and y run over the lot (0…w, 0…d), z is up in pixels. One step on the ground is 2 px wide, a door is
 * 10 px high and a grown person 15. Something as high as it is wide is 2.45 times as many pixels high as steps wide. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, MAT, ihash, rng, hashStr } = P;
  const range = n => Array.from({ length: n }, (_, i) => i), TAU = Math.PI * 2, UP = 2.45;
  const h2 = (a, b, c = 0) => ihash(Math.floor(a), Math.floor(b), c);
  Object.assign(MAT, {
    glass: { r: 'slate', l: 2, d: 1 }, gleam: { r: 'sky', l: 2, d: 1 }, deep: { r: 'ink', l: 2, d: 1 }, dark: { r: 'ink', l: 1, d: 0 }, clear: { r: 'azure', l: 3, d: 2 },
    cRed: { r: 'red', l: 3, d: 2 }, cBlue: { r: 'azure', l: 1, d: 0 }, cGreen: { r: 'spring', l: 1, d: 0 }, cGold: { r: 'gold', l: 2, d: 1 }, cPlum: { r: 'plum', l: 2, d: 1 }, cMint: { r: 'mint', l: 1, d: 0 },
    cWhite: { r: 'cream', l: 4, d: 3 }, cOrange: { r: 'maple', l: 2, d: 1 }, lawn: { r: 'grass', l: 2, d: 1 }, hedge: { r: 'leaf', l: 1, d: 0 }, flag: { r: 'path', l: 2, d: 1 }, rock: { r: 'stone', l: 3, d: 1 },
    knoll: { r: 'grass', l: 2, d: 2 }, oak: { r: 'wood', l: 3, d: 2 }, beam: { r: 'wood', l: 2, d: 1 }, iron: { r: 'slate', l: 2, d: 1 }, steel: { r: 'slate', l: 3, d: 2 }, pool: { r: 'sky', l: 1, d: 0 }, foam: { r: 'sky', l: 3, d: 2 }, soot: { r: 'shingle', l: 1, d: 0 }
  });

  // ------------------------------------------------------------------ paint: (u, v) in pixels of a wall gives a step
  const TEX = {
    none: () => 0,
    stone: (u, v, s) => { const row = Math.floor(v / 3), x = u + (row & 1) * 3 + 60; return v % 3 === 2 || x % 6 === 0 ? -1 : ihash(row, Math.floor(x / 6), s) < .2 ? 1 : 0; },
    brick: (u, v, s) => { const row = v >> 1, x = u + (row & 1) * 2 + 60; return v % 2 && x % 4 === 0 ? -1 : ihash(row, x >> 2, s) < .14 ? 1 : ihash(row, x >> 2, s + 7) < .12 ? -1 : 0; },
    plank: (u, v, s) => (u + 60) % 4 === 3 ? -1 : ihash((u + 60) >> 2, 5, s) < .3 ? 1 : 0,
    board: (u, v, s) => v % 4 === 3 ? -1 : ihash(v >> 2, u >> 4, s) < .3 ? 1 : 0,
    plaster: (u, v, s) => { const h = ihash(u >> 1, v, s); return h < .03 ? -1 : h > .985 ? 1 : 0; }
  };
  const tiles = (along, z, s = 0) => { const row = Math.floor(z / 3), q = ((Math.floor(z) % 3) + 3) % 3; return q === 0 ? -1 : (Math.floor(along) + (row & 1) * 2 + 80) % 4 === 0 && q === 1 ? -1 : ihash(Math.floor(along / 2), row, s) < .1 ? 1 : 0; };

  // What is painted over a wall. Each gives a colour, or nothing where the wall shows.
  const pane = (u, v, w, h) => [v >= h - 2 && u === 0 ? 'gleam' : u + h - v <= 3 ? 'glass' : 'deep', 0, 1];
  const inArch = (u, v, w, h, cut = 2) => u >= 0 && u < w && v >= 0 && v < h && Math.min(u, w - 1 - u) >= Math.max(0, cut - (h - 1 - v));
  function windows(n, v0, w, h, o = {}) {
    return (u, v, W) => {
      const gap = W / n, i = Math.min(n - 1, Math.max(0, Math.floor(u / gap))), a = Math.round(gap * (i + .5) - w / 2), x = u - a, y = v - v0;
      if (o.skip && o.skip(i, n)) return;
      if (inArch(x, y, w, h, o.arch ? (w > 4 ? 2 : 1) : 0)) return o.open ? ['dark', y > h - 3 ? -1 : 0, 0] : o.grid && (y === h >> 1 || w > 4 && x === w >> 1) ? [o.frame || 'cream', 0] : pane(x, y, w, h);
      if (y === -1 && x >= -1 && x <= w) return ['cream', 1];
      if (y === h && x >= 0 && x < w && o.head !== false) return [o.frame || 'cream', -1];
      if (o.shut && y >= 0 && y < h && (x === -1 || x === w)) return [o.shut, v % 2 ? 0 : -1];
    };
  }
  function door(at, w, h, mat = 'door', o = {}) {
    return (u, v, W) => {
      const x = u - Math.round(W * at - w / 2);
      if (inArch(x, v, w, h, o.arch ? 2 : 0)) return o.dark ? ['dark', 0] : x === w - 2 && v === 4 ? ['gold', 1] : [mat, x % 2 || w > 5 && x === w >> 1 ? -1 : 0];
      if (x >= -1 && x <= w && v <= h && v >= 0) return ['stone', v % 3 ? 0 : 1];
    };
  }
  const band = (v0, mat, off = 0, h = 1) => (u, v) => v >= v0 && v < v0 + h ? [mat, off] : undefined;
  function timber(every, v0, v1, mat = 'beam', o = {}) {
    return (u, v, W) => {
      if (v < v0 || v > v1) return;
      const n = Math.max(1, Math.round(W / every)), gap = W / n, i = Math.floor(u / gap), x = Math.floor(u - i * gap);
      if (v === v0 || v === v1 || x === 0 || u === W - 1) return [mat, 0];
      if (o.brace && (i + (o.brace | 0)) % 2 === 0) { const t = Math.floor((v - v0) / (v1 - v0) * gap); if (t === x || o.cross && Math.floor(gap) - t === x) return [mat, 0]; }
    };
  }
  // A shop window as wide as the shop, with what it sells behind the glass.
  function shopfront(doorAt, h, frame, goods) {
    return (u, v, W) => {
      const d = Math.round(W * doorAt), x = u - d + 2;
      if (v > h) return;
      if (v === h) return [frame, 1];
      if (x >= 0 && x < 5 && v < h - 1) return x === 0 || x === 4 ? [frame, 0] : v > 5 ? pane(x - 1, v - 6, 3, h - 7) : [frame, -1];
      if (v < 3) return [frame, v === 2 ? 1 : -1];
      if (u === 0 || u === W - 1 || (u - 1) % 6 === 5) return [frame, 0];
      if (v < 6 && ihash(u, v, 9) < .75) { const g = GOODS[goods], c = g[Math.floor(ihash(u >> 1, v, 11) * g.length)]; return [c[0], c[1], 1 - 1]; }
      return ['deep', 0, 1];
    };
  }
  const GOODS = {
    fruit: [['cRed', 0], ['cGold', 0], ['cOrange', 0], ['cGreen', 1], ['cRed', -1]], fish: [['steel', 1], ['clear', 0], ['pale', 1], ['steel', 0], ['cBlue', 1]],
    flower: [['cRed', 0], ['cGold', 1], ['lilac', 1], ['cGreen', 1], ['cGreen', 0], ['rose', 1]], pot: [['tile2', 0], ['sandstone', 1], ['cBlue', 1], ['tile2', -1], ['limestone', 0]],
    bread: [['thatch', 0], ['thatch', 1], ['ochre', 0], ['thatch', -1]], cloth: [['cBlue', 1], ['cPlum', 1], ['cRed', 0], ['cGold', 0], ['cMint', 1]],
    cheese: [['cGold', 1], ['cream', 1], ['cGold', 0], ['cWhite', 0]], book: [['cRed', -1], ['cBlue', 0], ['cGreen', 0], ['cream', 1], ['oak', 0]]
  };
  const SALE = Object.keys(GOODS), CLOTHS = ['cRed', 'cBlue', 'cGreen', 'cGold', 'cPlum', 'cMint', 'cOrange'];
  const WALLS = ['cream', 'rose', 'ochre', 'mint', 'azure', 'lilac', 'sage', 'pale', 'redbrick'], ROOFS = ['tile', 'tile2', 'slate', 'plum', 'copper', 'shingle'];

  // ------------------------------------------------------------------ solids
  function kit(X, Y, seed, r) {
    const pieces = [], sprites = [], lights = [], smoke = [], shades = [], owner = { uid: 7000 + seed % 9000, lod: 0, seed, smoke };
    const put = s => { sprites.push({ bias: 1, ...s, x: s.x + X, y: s.y + Y }); };
    // Half-spaces in the lot's own space, and one rule that paints every side.
    function solid(planes, skin, round) {
      const pc = P.makePiece(planes.map(([a, b, c, d, id]) => [a, b, c, d + a * X + b * Y, id]), {}, { b: owner, X, Y, swap: false, step: 0 });
      pc.skin = skin; if (round) pc.round = { ...round, x: round.x + X, y: round.y + Y };
      pieces.push(pc); return pc;
    }
    const plain = (mat, off = 0) => () => [mat, off];
    // `o`: tex, top (a material or (x, y) => colour), and paint for all the sides or for one of them.
    function box(x0, y0, z0, x1, y1, z1, mat = 'stone', o = {}) {
      const tex = TEX[o.tex || 'none'], H = Math.round(z1 - z0), off = o.off | 0;
      return solid([[1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']], (id, wx, wy, z) => {
        const x = wx - X, y = wy - Y;
        if (id === 'pz') return typeof o.top === 'function' ? o.top(x, y) : o.top ? [o.top, 0] : [mat, off];
        const across = id === 'px' || id === 'nx', W = Math.round(2 * (across ? y1 - y0 : x1 - x0)), a = Math.floor(2 * (across ? y - y0 : x - x0) + 1e-6);
        const u = Math.max(0, Math.min(W - 1, id === 'px' || id === 'ny' ? W - 1 - a : a)), v = Math.max(0, Math.min(H - 1, Math.floor(z - z0 + 1e-6)));
        for (const f of o[id] || o.all || []) { const c = f && f(u, v, W, H); if (c) return c; }
        return [mat, off + tex(u, v, seed)];
      });
    }
    // A convex plan, counter-clockwise from above, standing from z0 to z1; `side(i, u, v)` paints the walls.
    function prism(points, z0, z1, mat, o = {}) {
      const n = points.length, planes = points.map(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % n], L = Math.hypot(bx - ax, by - ay) || 1, a = (by - ay) / L, b = -(bx - ax) / L; return [a, b, 0, a * ax + b * ay, 's' + i];
      });
      planes.push(o.slope ? [...o.slope, 'pz'] : [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']);
      return solid(planes, (id, wx, wy, z) => {
        const x = wx - X, y = wy - Y; if (id === 'pz') return typeof o.top === 'function' ? o.top(x, y, z) : [o.top || mat, 0];
        const i = +id.slice(1), [ax, ay] = points[i], [bx, by] = points[(i + 1) % n], L = Math.hypot(bx - ax, by - ay), u = Math.floor(2 * ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / L), v = Math.floor(z - z0 + 1e-6);
        return o.side && o.side(i, u, v, Math.round(2 * L), z1 - z0) || [mat, TEX[o.tex || 'none'](u, v, seed)];
      });
    }
    const circle = (cx, cy, R, n, from = 0, turn = TAU) => range(n).map(i => [cx + R * Math.cos(from + turn * i / n), cy + R * Math.sin(from + turn * i / n)]);
    // From radius R0 at z0 to R1 at z1. `paint(a, z, round)`: a is the pixel column from the middle, as seen.
    function drum(cx, cy, R0, z0, R1, z1, mat, paint, top) {
      const lean = (R0 - R1) / (z1 - z0);
      const planes = range(16).map(i => { const t = (i + .5) * Math.PI / 8, a = Math.cos(t), b = Math.sin(t); return [a, b, lean, a * cx + b * cy + R0 + lean * z0, 'tl']; });
      planes.push([0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']);
      return solid(planes, (id, x, y, z, o) => {
        if (id !== 'tl') return typeof top === 'function' ? top(x - X, y - Y) : [top || mat, 0];
        const c = paint && paint(o.a, Math.floor(z + 1e-6), o); return Array.isArray(c) ? c : [mat, c | 0];
      }, { x: cx, y: cy, r: z => R0 + (R1 - R0) * (z - z0) / (z1 - z0) });
    }
    const rings = z => ((Math.floor(z) % 3) + 3) % 3 === 0 ? -1 : 0, ribs = a => (a + 80) % 4 === 0 ? -1 : 0;
    const courses = (a, z) => z % 3 === 2 || (a + 60 + (Math.floor(z / 3) & 1) * 3) % 6 === 0 ? -1 : 0;
    // `wins`: [from, to, every, wide] in pixels.
    const tower = (cx, cy, R0, z0, R1, z1, mat, wins = [], tex = courses) => drum(cx, cy, R0, z0, R1, z1, mat, (a, z) => {
      for (const [lo, hi, every, wide, open] of wins) { const u = ((a + 60 + (wide >> 1)) % every + every) % every; if (u < wide && z >= lo && z < hi) { if (z === hi - 1 && wide > 2 && (u === 0 || u === wide - 1)) continue; return open ? ['dark', 0] : pane(u, z - lo, wide, hi - lo); } if (u < wide && z === lo - 1) return ['cream', 1]; }
      return tex(a, z);
    });
    const finial = (x, y, z, h = 5) => box(x - .25, y - .25, z - 2, x + .25, y + .25, z + h, 'gold');
    const cone = (cx, cy, R, z0, H, mat, paint) => { drum(cx, cy, R, z0, .2, z0 + H, mat, paint || ((a, z) => rings(z0 + H - z))); return z0 + H; };
    function swell(cx, cy, R, z0, H, mat, shape, paint = ribs) { shape.forEach(([h, w], i) => { const n = shape[i + 1]; if (n) drum(cx, cy, R * w, Math.round(z0 + H * h), Math.max(.2, R * n[1]), Math.round(z0 + H * n[0]), mat, paint); }); return z0 + H; }
    const dome = (cx, cy, R, z0, H, mat, paint) => swell(cx, cy, R, z0, H, mat, [[0, 1], [.3, .96], [.55, .83], [.76, .62], [.92, .32], [1, .05]], paint);
    const ball = (cx, cy, R, z0, H, mat, paint) => swell(cx, cy, R, z0, H, mat, [[0, .3], [.08, .56], [.2, .8], [.36, .97], [.5, 1], [.64, .97], [.8, .8], [.92, .56], [1, .28]], paint);
    const onion = (cx, cy, R, z0, H, mat) => swell(cx, cy, R, z0, H, mat, [[0, .72], [.14, 1], [.34, 1.02], [.5, .78], [.64, .42], [.8, .18], [1, .04]]);
    // One ridge. `axis` is the way it runs; the two ends are walls painted by `end(u, v, W)`, u across and v up.
    function gable(x0, y0, x1, y1, z, k, axis, mat, o = {}) {
      const ov = o.ov ?? .7, hang = o.hang ?? .5, along = axis === 'x', lo = along ? y0 : x0, hi = along ? y1 : x1, c = (lo + hi) / 2, half = (hi - lo) / 2, zr = z + k * half;
      const cut = o.cut === undefined ? [] : [[0, 0, 1, o.cut, 'pz']], a = along ? [0, 1] : [1, 0], e0 = along ? x0 : y0, e1 = along ? x1 : y1, b = along ? [1, 0] : [0, 1];
      solid([[k * a[0], k * a[1], 1, zr + 1 + k * c, 'r0'], [-k * a[0], -k * a[1], 1, zr + 1 - k * c, 'r1'], [b[0], b[1], 0, e1 + hang, 'e1'], [-b[0], -b[1], 0, -(e0 - hang), 'e0'], [a[0], a[1], 0, hi + ov, 'o1'], [-a[0], -a[1], 0, -(lo - ov), 'o0'], [0, 0, -1, -(z - k * ov), 'nz'], ...cut], (id, wx, wy, h) => {
        const x = wx - X, y = wy - Y, s = along ? y : x, t = along ? x : y;
        if (id[0] === 'r') return o.paint ? o.paint(t, h, s - c) || [mat, 0] : [mat, tiles(2 * t, zr - h, seed) + (zr - h < 1.5 ? 1 : 0)];
        if (id[0] === 'o') return [o.trim || 'beam', 0]; if (id === 'pz') return [mat, 1];
        const edge = zr + 1 - k * Math.abs(s - c) - h; if (edge < 2.4) return [o.trim || 'beam', edge < 1 ? 1 : 0];
        const W = Math.round(2 * (hi - lo)), u = Math.floor(2 * (s - lo)), v = Math.floor(h - z); return v >= 0 && o.end && o.end(u, v, W) || [o.wall || 'cream', o.tex ? TEX[o.tex](u + 60, v + 60, seed) : 0];
      });
      return zr + 1;
    }
    function hip(x0, y0, x1, y1, z, k, mat, o = {}) {
      const ov = o.ov ?? .7, H = Math.min(x1 - x0, y1 - y0) / 2 + ov, top = o.top ?? z + k * H;
      solid([[k, 0, 1, z + k * (x1 + ov), 'x1'], [-k, 0, 1, z - k * (x0 - ov), 'x0'], [0, k, 1, z + k * (y1 + ov), 'y1'], [0, -k, 1, z - k * (y0 - ov), 'y0'], [0, 0, 1, top, 'pz'], [0, 0, -1, -z, 'nz']], (id, wx, wy, h) => {
        if (id === 'pz') return typeof o.lid === 'function' ? o.lid(wx - X, wy - Y) : [o.lid || mat, 0];
        const t = id[0] === 'x' ? wy : wx; return o.paint ? o.paint(id, t, h) || [mat, 0] : [mat, tiles(2 * t, top - h, seed) + (h - z < 1 ? -1 : 0)];
      });
      return top;
    }
    // A slab that falls from z1 at one side to z0 at the other: 0 falls to +y, 1 to +x, 2 to -y, 3 to -x.
    function slab(x0, y0, x1, y1, z0, z1, side, paint, thick = 1) {
      const across = side % 2, lo = across ? x0 : y0, hi = across ? x1 : y1, k = (z1 - z0) / (hi - lo), s = side < 2 ? 1 : -1, edge = side < 2 ? hi : lo, a = across ? s * k : 0, b = across ? 0 : s * k, d = z0 + s * k * edge;
      return solid([[1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [a, b, 1, d, 'top'], [-a, -b, -1, thick - d, 'nz']], (id, x, y, z) => paint(across ? y - Y : x - X, across ? x - X : y - Y, id, z));
    }
    const stripes = (a, b, wide = 1) => t => [Math.floor(t / wide) % 2 ? a : b, 0];
    // A beam between two points, `w` thick.
    function beam(p, q, w, mat, off = 0, flat) {
      const a = [q[0] - p[0], q[1] - p[1], (q[2] - p[2]) / UP], L = Math.hypot(...a), t = a.map(v => v / L);
      const s = Math.abs(t[2]) > .98 ? [1, 0, 0] : [t[1], -t[0], 0].map(v => v / Math.hypot(t[0], t[1])), n = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], h = w / 2, g = (flat ?? w) / 2;
      const face = (v, c, id) => [v[0], v[1], v[2] / UP, c, id], at = (v, m) => v[0] * m[0] + v[1] * m[1] + v[2] * m[2] / UP;
      return solid([face(t, at(t, q), 'e1'), face(t.map(v => -v), -at(t, p), 'e0'), face(s, at(s, p) + h, 's1'), face(s.map(v => -v), h - at(s, p), 's0'), face(n, at(n, p) + g, 'n1'), face(n.map(v => -v), g - at(n, p), 'n0')], typeof mat === 'function' ? (id, x, y, z) => mat(x - X, y - Y, z, id) : plain(mat, off));
    }
    const post = (x, y, z0, z1, mat = 'beam', w = .5) => box(x - w / 2, y - w / 2, z0, x + w / 2, y + w / 2, z1, mat);

    // ---------------------------------------------------------------- small things
    let someone = seed % 97;
    const person = (x, y, pose) => put({ ...root.Folk.person(someone += 7, x, y, { pose: pose ?? r.int(0, 3), left: r.chance(.5), back: r.chance(.25) }) });
    const crowd = (n, spots) => range(n > 4 ? Math.round(n * .7) : n).forEach(() => { const [x, y] = typeof spots === 'function' ? spots() : r.pick(spots); person(x + r.f() * 1.6 - .8, y + r.f() * 1.6 - .8); });
    function lamp(x, y) {
      put({ type: 'grid', x, y, z: 0, ax: 2, lamp: 1, rows: ['..k..', '.kkk.', 'kgygk', 'kgygk', '.kkk.', '..i..', '..i..', '..i..', '..i..', '..i..', '.iki.'], map: { k: ['ink', 1], i: ['ink', 2], g: ['ochre', 3], y: ['cream', 4] }, dusk: { g: ['glow', 2], y: ['glow', 3] } }); lights.push([x + X, y + Y, 0, 9]);
    }
    // Lanterns or pennants on a line between two points.
    function line(a, b, sag, sort, every = 3.4) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], (b[2] - a[2]) / UP), n = Math.max(3, Math.round(L * 3)), hang = Math.max(1, Math.round(L / every)), cols = r.pick([['cRed', 'cGold', 'cBlue'], ['cPlum', 'cWhite', 'cMint'], ['cOrange', 'cGreen', 'cWhite']]);
      const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - 4 * sag * t * (1 - t)];
      for (let i = 0; i <= n; i++) { const [x, y, z] = at(i / n); put({ type: 'px', x, y, z, col: C('ink', 2), bias: 1.5 }); }
      for (let i = 0; i < hang; i++) {
        const [x, y, z] = at((i + .5) / hang), m = MAT[cols[i % 3]];
        if (sort === 'lantern') { put({ type: 'grid', x, y, z: z - 5, ax: 1, bias: 6, rows: ['.k.', 'aya', 'aya', 'aya', '.k.'], map: { k: ['ink', 1], a: [m.r, m.l], y: ['glow', 3] }, dusk: { a: ['glow', 2] }, glows: 1 }); }
        else put({ type: 'grid', x, y, z: z - 3, ax: 1, bias: 6, rows: ['aaa', 'aab', '.b.'], map: { a: [m.r, m.l], b: [m.r, m.d] } });
      }
    }
    function pennant(x, y, z, col = 'cRed', long = 6) { const m = MAT[col]; box(x - .2, y - .2, z - 1, x + .2, y + .2, z + 9, 'beam'); put({ type: 'grid', x, y, z: z + 4, ax: 0, bias: 30, rows: ['k' + 'c'.repeat(long), 'k' + 'c'.repeat(long - 1) + 'd', 'k' + 'c'.repeat(long - 2) + 'd', 'k' + 'd'.repeat(long - 3)], map: { k: ['ink', 1], c: [m.r, m.l], d: [m.r, m.d] } }); }
    const heap = (g, s = 5) => (x, y) => { const c = GOODS[g][Math.floor(h2(x * 2, y * 2, s) * GOODS[g].length)]; return [c[0], c[1]]; };
    const crate = (x, y, z, g, w = 1.8, d = 1.8, h = 3) => box(x, y, z, x + w, y + d, z + h, 'oak', { tex: 'board', top: heap(g, Math.floor(x * 7)) });
    function barrel(x, y, z = 0) { drum(x, y, .9, z, 1.1, z + 3, 'oak', (a, h) => h - z === 1 ? ['iron', 0] : (a + 40) % 3 ? 0 : -1); drum(x, y, 1.1, z + 3, .9, z + 6, 'oak', (a, h) => h - z === 4 ? ['iron', 0] : (a + 40) % 3 ? 0 : -1, 'beam'); }
    function sack(x, y, z = 0, mat = 'thatch') { drum(x, y, .8, z, 1.05, z + 2, mat); drum(x, y, 1.05, z + 2, .4, z + 4, mat); }
    function bush(x, y, s = 2, ramp = 'leaf') { put({ type: 'tree', x, y, z: 0, turned: () => ({ draw: (sx, sy, dot) => crown(dot, sx, sy, [[-s * .7, -s * .7, s * .8], [s * .6, -s * .8, s * .9], [0, -s * .5, s * .8]], Math.floor(x * 9 + y), ramp, 0) }) }); shades.push([x + X, y + Y, s * 1.3]); }
    function tree(x, y, s = 5, ramp = r.pick([['leaf', 0], ['leaf', 0], ['spring', 0]])) { const q = Math.floor(x * 31 + y * 7 + seed); foliage(x, y, { trunk: [s * .55 + 2, 2], balls: [[0, 0, s * 1.6, s * .78], [s * .28, 0, s * 1.2, s * .62], [0, s * .28, s * 1.15, s * .66], [.1 * s, .1 * s, s * .85, s * .6]], ramp, seed: q, shade: s * 1.45 }); }
    // A living crown: leafy balls at (dx, dy, dz) over the foot, turned with the town.
    function foliage(x, y, o) {
      const g = o.grow || 1; if (g !== 1) o = { ...o, balls: o.balls.map(b => b.map(v => v * g)), shade: o.shade * g };
      put({ type: 'tree', x, y, z: 0, bias: o.bias ?? 1, turned: q => ({ draw(sx, sy, dot) {
        const flat = b => { const [a, c] = P.quarter(b[0], b[1], q); return [2 * (a - c), a + c - b[2], b[3], a + c]; };
        if (o.stem) o.stem(dot, sx, sy, flat); else for (let j = 0; j < o.trunk[0] + 3; j++) for (let i = 0; i < o.trunk[1]; i++) dot(sx + i - (o.trunk[1] >> 1), sy - j, C('wood', 2 - (i ? 1 : 0)));
        crown(dot, sx, sy, o.balls.map(flat).sort((a, b) => a[3] - b[3] + (b[1] - a[1]) * .02), o.seed, o.ramp[0], o.ramp[1], o); if (o.after) o.after(dot, sx, sy, flat);
      } }) }); shades.push([x + X, y + Y, o.shade]);
    }
    // One trader: a counter, what lies on it, and something against the sun. `side` is where the buyers stand.
    function stall(x, y, side, o = {}) {
      const w = o.w || 5, d = o.d || 4, across = side % 2, W = across ? d : w, D = across ? w : d, g = o.goods || r.pick(SALE), col = o.cloth || r.pick(CLOTHS), form = o.form || r.pick(['lean', 'lean', 'tent', 'peak', 'shade']), hi = o.h || 15;
      const near = (a, b) => side === 0 ? [x + a, y + D - b] : side === 1 ? [x + W - b, y + a] : side === 2 ? [x + a, y + b] : [x + b, y + a];
      const [ax, ay] = near(.4, .4), [bx, by] = near((across ? D : W) - .4, 2.1);
      box(Math.min(ax, bx), Math.min(ay, by), 0, Math.max(ax, bx), Math.max(ay, by), 5, 'oak', { tex: 'plank', top: heap(g, x | 0), all: o.skirt === false ? [] : [(u, v) => v > 0 ? [u % 4 < 2 ? col : 'cWhite', -1] : undefined] });
      if (form === 'shade') { const cx = x + W / 2, cy = y + D / 2, R = Math.max(W, D) * .62; post(cx, cy, 0, hi + 3, 'oak'); drum(cx, cy, R, hi - 3, .3, hi + 4, col, (a, z, q) => [Math.floor((q.f * 6 + 12)) % 2 ? col : 'cWhite', 0]); }
      else {
        for (const [a, b] of [[.2, .2], [W - .2, .2], [.2, D - .2], [W - .2, D - .2]]) post(x + a, y + b, 0, form === 'lean' ? ((side === 0 && b < 1) || (side === 1 && a < 1) || (side === 2 && b > 1) || (side === 3 && a > 1) ? hi + 2 : hi - 2) : hi - 2, 'oak', .4);
        if (form === 'lean') { slab(x - .3, y - .3, x + W + .3, y + D + .3, hi - 3, hi + 3, side, stripes(col, 'cWhite')); }
        else if (form === 'tent') gable(x, y, x + W, y + D, hi - 2, 2.2, across ? 'x' : 'y', col, { ov: .4, hang: .4, trim: col, wall: 'cWhite', paint: stripes(col, 'cWhite') });
        else { hip(x, y, x + W, y + D, hi - 2, 3, col, { ov: .4, paint: (id, t) => [Math.floor(t) % 2 ? col : 'cWhite', 0] }); }
      }
      const [mx, my] = near((across ? D : W) / 2, 3.1); if (o.keeper !== false) person(mx, my, 0);
      if (r.chance(.5)) { const [cx, cy] = near(r.chance(.5) ? -1.6 : (across ? D : W) - .2, 1.5); crate(cx, cy, 0, g); }
      return near;
    }
    // A cart on two wheels.
    function cart(x, y, g, col) {
      box(x, y, 3, x + 5, y + 2.6, 6.5, 'oak', { tex: 'board', top: heap(g, 3) }); for (const j of [-.35, 2.6]) disc(x + 2.5, y + j, 3, 1.25, .35, 'y', 'oak'); beam([x + 5, y + 1.3, 5], [x + 8, y + 1.3, 1.5], .35, 'oak');
      if (col) { for (const [a, b] of [[.2, .2], [4.8, .2], [.2, 2.4], [4.8, 2.4]]) post(x + a, y + b, 6, 14, 'oak', .35); gable(x - .2, y - .2, x + 5.2, y + 2.8, 13, 2.4, 'x', col, { ov: .3, hang: .3, trim: col, wall: 'cWhite', paint: stripes(col, 'cWhite') }); }
    }
    // An upright wheel: `axis` is the way its axle points.
    function disc(x, y, z, R, w, axis, mat, paint) {
      const n = 12, planes = range(n).map(i => { const t = TAU * (i + .5) / n, a = Math.cos(t), c = Math.sin(t); return axis === 'y' ? [a, 0, c / UP, a * x + c * z / UP + R, 't' + i] : [0, a, c / UP, a * y + c * z / UP + R, 't' + i]; });
      planes.push(axis === 'y' ? [0, 1, 0, y + w, 'f1'] : [1, 0, 0, x + w, 'f1'], axis === 'y' ? [0, -1, 0, -y, 'f0'] : [-1, 0, 0, -x, 'f0']);
      return solid(planes, (id, wx, wy, h) => { if (id[0] === 't') return [mat, -1]; const a = axis === 'y' ? wx - X - x : wy - Y - y, c = (h - z) / UP, q = Math.hypot(a, c) / R; return paint ? paint(q, Math.atan2(c, a)) : q > .72 || q < .2 ? [mat, 0] : Math.abs(Math.sin(2 * Math.atan2(c, a))) < .35 ? [mat, 1] : ['dark', 0]; });
    }
    function fountain(x, y, R = 3) { drum(x, y, R, 0, R, 4, 'stone', courses, (a, b) => Math.hypot(a - x, b - y) > R - .6 ? ['stone', 1] : ['pool', h2(a * 2, b * 2) < .2 ? 1 : 0]); drum(x, y, .5, 3, .5, 11, 'stone'); drum(x, y, .6, 11, 1.6, 13, 'stone', null, 'pool'); for (const i of range(8)) { const t = i * TAU / 8; put({ type: 'px', x: x + Math.cos(t) * 1.8, y: y + Math.sin(t) * 1.8, z: 9 - (i % 3), col: C('sky', 2), bias: 4 }); put({ type: 'px', x: x + Math.cos(t) * 1.3, y: y + Math.sin(t) * 1.3, z: 13 - (i % 2), col: C('sky', 3), bias: 4 }); } }
    function bench(x, y, across) { const [w, d] = across ? [1.2, 4] : [4, 1.2]; box(x, y, 2, x + w, y + d, 3, 'oak'); for (const t of [.3, across ? d - .6 : w - .6]) box(x + (across ? .2 : t), y + (across ? t : .2), 0, x + (across ? 1 : t + .4), y + (across ? t + .4 : 1), 2, 'beam'); }
    const fence = (a, b, h = 5) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 3)); for (const i of range(n + 1)) post(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0, h + 1, 'oak', .45); for (const z of [h - 3, h - .6]) beam([...a, z], [...b, z], .3, 'oak'); };
    const steam = (x, y, z, dark, big = 1) => { for (const i of range(6)) { const p = i / 5; put({ type: 'puff', x: x + p * p * 4 * big, y: y - p * p * 4 * big, z: z + 2 + p * 20 * big, r: (1.4 + p * 3.2) * big, a: p > .7 ? 1 - (p - .7) * 2 : 1, c: dark ? C('shingle', 2) : C('cream', 4), c2: dark ? C('shingle', 1) : C('pale', 3), bias: 6 }); } };
    function stack(x, y, z0, z1, R, mat = 'redbrick', dark = true, puffs = true) { tower(x, y, R, z0, R * .68, z1, mat, [], (a, z) => TEX.brick(a + 60, z, 3)); drum(x, y, R * .85, z1 - 3, R * .9, z1, 'stone'); drum(x, y, R * .72, z1 - .2, R * .72, z1 + .3, 'dark'); if (puffs) steam(x, y, z1, dark, .8 + R * .22); }
    return { X, Y, seed, r, pieces, sprites, lights, smoke, shades, put, solid, box, prism, circle, drum, tower, finial, cone, dome, ball, onion, swell, gable, hip, slab, stripes, beam, post, person, crowd, lamp, line, pennant, heap, crate, barrel, sack, bush, tree, foliage, stall, cart, disc, fountain, bench, fence, steam, stack, rings, ribs, courses, plain };
  }

  /* A heap of leafy balls, the later ones in front, lit from the upper left both as a whole and ball by ball. */
  function crown(put, sx, sy, balls, seed, ramp, up, o = {}) {
    const x0 = Math.min(...balls.map(b => b[0] - b[2])), x1 = Math.max(...balls.map(b => b[0] + b[2])), y0 = Math.min(...balls.map(b => b[1] - b[2])), y1 = Math.max(...balls.map(b => b[1] + b[2]));
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, half = (y1 - y0) / 2, sq = o.squash || 1.1;
    for (let y = Math.floor(y0 - 1); y <= y1 + 1; y++) for (let x = Math.floor(x0 - 1); x <= x1 + 1; x++) {
      let ball; for (const b of balls) if (Math.hypot(x - b[0], (y - b[1]) * sq) <= b[2] + (ihash(x, y, seed) - .5) * 1.1) ball = b;
      if (!ball) continue;
      const own = ((x - ball[0]) * .6 + (y - ball[1]) * sq) / ball[2], t = own * .62 + ((x - mx) * .5 + (y - my)) / half * .5, h = ihash(x + 3, y, seed);
      let k = t < -.6 ? 3 : t < .02 ? 2 : t < .6 ? 1 : 0;
      if (h < .1) k = Math.min(3, k + 1); else if (h > .92) k = Math.max(0, k - 1);
      put(sx + Math.round(x), sy + Math.round(y), C(ramp, k + up));
    }
  }

  const MAKE = {}, NAMES = {};
  root.Places = { kit, MAKE, NAMES, crown, tools: { windows, door, band, timber, shopfront, GOODS, SALE, CLOTHS, WALLS, ROOFS, TEX, tiles, range, TAU, UP, h2, pane },
    // `form` may be left to the seed. Gives solids, small pictures and the ground, all in the town's space.
    make(sort, seed, X = 0, Y = 0, form) {
      const forms = Object.keys(MAKE[sort].forms), r = rng((seed * 2654435761) ^ hashStr('place/' + sort)), drawn = r.pick(forms), f = form || drawn, k = kit(X, Y, seed, r), size = MAKE[sort].size;
      const ground = MAKE[sort].forms[f](k, r, size) || (() => -1);
      return { sort, form: f, seed, X, Y, w: size[0], d: size[1], ...k, ground: (x, y, px, py, t) => x < X || y < Y || x >= X + size[0] || y >= Y + size[1] ? -1 : ground(x - X, y - Y, px, py, t) };
    } };
})(this);
