/* Sprout pixelgen — procedural isometric pixel-art medieval buildings.
 * Original art: every pixel comes from the rules, ramps and part generators below.
 * No network, no assets.
 *
 * World: x = screen right-down, y = screen left-down, z = up.
 * Projection (2:1): sx = 2(x - y) + ox, sy = (x + y) - z + oy. 1 z unit = 1 px.
 * Light comes from screen-left/up: lit = top, +y walls (left faces), +y roof slopes.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- palette
  // Ramps run dark -> light. Base colours are EDG32 (ENDESGA) and Resurrect 64 (Kerrie Lake);
  // a few in-between steps are our own, each hue-shifted (dark -> purple/navy, light -> yellow).
  const RAMPS = {
    ink: ['181425', '262b44', '3a4466'],
    slate: ['262b44', '3a4466', '5a6988', '8b9bb4', 'c0cbdc'],
    stone: ['3e3546', '625565', '7f708a', '9babb2', 'c7dcd0'],
    wood: ['2e222f', '3e2731', '733e39', 'a05b45', 'c28569'],
    oxblood: ['2e222f', '45293f', '6e2727', 'a05b45', 'c28569'],
    tile: ['2e222f', '6e2727', 'b33831', 'ea4f36', 'd77643'],
    tile2: ['3e2731', '733e39', 'a8492f', 'd77643', 'e6b464'],
    moss: ['193c3e', '265c42', '3e8948', '63c74d', 'b2ba90'],
    cream: ['733e39', 'a8795e', 'c9a27f', 'ead4aa', 'fbf1d6'],
    rose: ['6e2727', 'a05b45', 'c98a74', 'e8b796', 'fbf1d6'],
    pale: ['3a4466', '5a6988', '9babb2', 'c7dcd0', 'f1f4ec'],
    sage: ['265c42', '547e64', '7f9a78', 'b2ba90', 'f1f4ec'],
    ochre: ['733e39', 'a05b45', 'c98a4a', 'e6b464', 'fbf1d6'],
    glow: ['733e39', 'f77622', 'feae34', 'fee761'],
    leaf: ['193c3e', '265c42', '3e8948', '63c74d'],
    grass: ['265c42', '3e8948', '5e9e4a', '7fb85a', 'b2ba90'],
    path: ['625565', '7f708a', 'a39389', 'c2b5a4', 'ddd2bd'],
    sky: ['4d9be6', '8fd3ff', 'b9e6ff', 'c7dcd0'],
    dusk: ['262b44', '3a4466', '6b3e75', 'a24b6f', 'ed8099', 'e8b796'],
    hill: ['5a6988', '8b9bb4', '9babb2', 'c0cbdc'],
    hillDusk: ['262b44', '3a4466', '6b3e75', '5a6988'],
    blue: ['262b44', '124e89', '4d9be6'],
    green: ['193c3e', '265c42', '3e8948', '63c74d'],
    red: ['3e2731', '6e2727', 'a22633', 'e43b44'],
    gold: ['733e39', 'c98a4a', 'feae34', 'fee761'],
    crop: ['376d42','528e3e','84b641','a5ce54','d5e780','436539','abb86a'],
    harvest: ['a15b2c','cc8635','eaae40','ffcf58','fff099','785333','f0c273'],
  };
  // Added with the seasons. They come after the ramps above, whose colours keep their own night (BASE).
  const SEASON_RAMPS = {
    thatch: ['5a3a2e', '8f5e34', 'bf8a45', 'dcb160', 'f3dd96'],
    copper: ['1d3b4a', '2c5f66', '3f8a83', '6fb8a0', 'b4dcc0'],
    plum: ['3a1f3d', '5f2e55', '8a4470', 'b5668a', 'dd9cae'],
    shingle: ['33262e', '574249', '7d6460', 'a38a78', 'c9b59b'],
    azure: ['33507a', '5b82a8', '86add0', 'b5d2e6', 'e9f3f4'],
    mint: ['2e5f5a', '5c917f', '8dbfa2', 'c0e0bf', 'eef6de'],
    lilac: ['4d3d66', '7d6796', 'a894bd', 'd0c1dc', 'f2e9f2'],
    redbrick: ['4a2230', '7a3436', 'a34d3f', 'c46d51', 'df9a73'],
    snow: ['6f8fbd', '9dbce0', 'c3dcf2', 'e6f3fc', 'fbfeff'],
    maple: ['6b2a2c', 'a8392b', 'd9652b', 'f0a03c', 'f8d56b'],
    blossom: ['9a4a6d', 'd1708f', 'f09fb6', 'ffc9d5', 'fff0f2'],
    spring: ['2f7a45', '4fa14c', '78bd52', 'a0d562', 'dcf0a0'],
    straw: ['6a5f38', '8a8040', 'a99a4c', 'c6b360', 'e4d48c'],
    frost: ['4f6a5e', '6d8672', '8ba088', 'abb99f', 'd2dac6'],
    storm: ['3f4d68', '596a88', '7686a1', '96a4b6', 'b9c4cd'],
    lake: ['1d4f8f', '2f74c4', '4d9be6', '8fd3ff', 'e4f7ff'],
    puddle: ['3a5678', '557ba1', '83abca', 'c2deec'],
    sandstone: ['4a3338', '80604f', 'ab8a65', 'd3b581', 'f0dfae'],
    limestone: ['4c4a63', '7f7f9c', 'a9adc2', 'd5dadf', 'f7f6ee'],
  };
  const HEX = [], IDX = {};
  function addHex(h) { if (!(h in IDX)) { IDX[h] = HEX.length; HEX.push(h); } return IDX[h]; }
  const RAMP = {};
  for (const k in RAMPS) RAMP[k] = RAMPS[k].map(addHex);
  const BASE = HEX.length;
  for (const k in SEASON_RAMPS) RAMP[k] = SEASON_RAMPS[k].map(addHex);
  const RGB = HEX.map(h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
  function C(ramp, i) { const r = RAMP[ramp]; return r[i < 0 ? 0 : i >= r.length ? r.length - 1 : i]; }

  // materials: lit index (L faces), dark index (R faces / cast shadow)
  const MAT = {
    cream: { r: 'cream', l: 3, d: 2 }, rose: { r: 'rose', l: 3, d: 2 }, pale: { r: 'pale', l: 3, d: 2 },
    sage: { r: 'sage', l: 3, d: 2 }, ochre: { r: 'ochre', l: 3, d: 2 },
    stone: { r: 'stone', l: 3, d: 2 }, slate: { r: 'slate', l: 3, d: 2 },
    tile: { r: 'tile', l: 3, d: 2 }, tile2: { r: 'tile2', l: 3, d: 2 }, moss: { r: 'tile2', l: 3, d: 2, moss: 1 },
    wood: { r: 'wood', l: 2, d: 1 }, oxblood: { r: 'oxblood', l: 2, d: 1 }, painted: { r: 'slate', l: 1, d: 0 },
    door: { r: 'wood', l: 3, d: 2 }, brick: { r: 'rose', l: 2, d: 1 },
    glassRoof: { r: 'slate', l: 4, d: 3 }, gold: { r: 'gold', l: 2, d: 1 }, ink: { r: 'ink', l: 1, d: 0 },
  };
  for (const r of ['thatch', 'copper', 'plum', 'shingle', 'azure', 'mint', 'lilac', 'redbrick', 'sandstone', 'limestone']) MAT[r] = { r, l: 3, d: 2 };

  // nearest palette colour helpers (for the night)
  function nearest(rgb, exclude, count = RGB.length) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < count; i++) {
      if (exclude && exclude.has(i)) continue;
      const c = RGB[i], dr = c[0] - rgb[0], dg = c[1] - rgb[1], db = c[2] - rgb[2];
      const d = 3 * dr * dr + 4 * dg * dg + 2 * db * db;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  // dusk: one lighter step than v1, pulled toward navy; built from ramps so materials stay materials
  const NIGHT = new Uint8Array(HEX.length);
  (function buildMaps() {
    const glowSet = new Set(RAMP.glow.slice(1));
    const navy = RGB[IDX['262b44']];
    const count = i => i < BASE ? BASE : HEX.length;
    // Snow and water stay blue in any light, straw and dry grass stay warm.
    const only = (...names) => { const kept = new Set(names.flatMap(k => RAMP[k])); return HEX.map((_, i) => i).filter(i => !kept.has(i)); };
    const within = new Map();
    for (const k of ['snow', 'puddle', 'storm']) for (const c of RAMP[k]) if (c >= BASE) within.set(c, only('snow', 'storm', 'slate', 'ink', 'puddle'));
    for (const k of ['thatch', 'straw', 'maple']) for (const c of RAMP[k]) if (c >= BASE) within.set(c, only(...(k === 'thatch' ? [] : ['straw']), 'thatch', 'maple', 'ochre', 'wood', 'cream', 'tile2'));
    for (const c of RAMP.sandstone) within.set(c, only('sandstone', 'thatch', 'shingle', 'ochre', 'cream', 'rose', 'wood', 'stone'));
    const near = (i, rgb, not) => nearest(rgb, within.has(i) ? new Set(within.get(i)) : not, count(i));
    for (let i = 0; i < HEX.length; i++) NIGHT[i] = near(i, mix(mix(RGB[i], [0, 0, 0], 0.24), navy, 0.32), glowSet);
  })();

  // ---------------------------------------------------------------- rng
  function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function rng(seed) {
    let a = seed >>> 0;
    const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return {
      f, int: (lo, hi) => lo + Math.floor(f() * (hi - lo + 1)), pick: arr => arr[Math.floor(f() * arr.length)],
      chance: p => f() < p, wpick(items) { let s = 0; for (const it of items) s += it[1]; let x = f() * s; for (const it of items) { x -= it[1]; if (x < 0) return it[0]; } return items[items.length - 1][0]; },
    };
  }
  const ihash = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

  // ---------------------------------------------------------------- face textures
  // A face texture is painted in face space (U = pixel column, V = pixel row up from the face base).
  // Because the projection shears exactly 2:1, any horizontal line in face space renders as a clean
  // 2-2-2 stair and any vertical line as a vertical line.
  function Tex(w, h, cls, sg) {
    this.w = w; this.h = h; this.cls = cls; this.sg = sg || 1; // sg: +1 base stair falls with U (local +y faces), -1 rises // 'L' lit face, 'R' unlit face, 'T' top
    this.lit = new Uint8Array(w * h); this.sh = new Uint8Array(w * h); this.em = new Uint8Array(w * h);
  }
  Tex.prototype.put = function (u, v, mat, off, em) {
    if (u < 0 || v < 0 || u >= this.w || v >= this.h) return;
    const m = typeof mat === 'string' ? MAT[mat] : mat, i = v * this.w + u;
    if (this.cls === 'R') { this.lit[i] = C(m.r, m.l + (off | 0)); this.sh[i] = C(m.r, m.d + (off | 0)); }
    else if (this.cls === 'T') { this.lit[i] = C(m.r, m.l + 1 + (off | 0)); this.sh[i] = C(m.r, m.d + (off | 0)); }
    else { this.lit[i] = C(m.r, m.l + (off | 0)); this.sh[i] = C(m.r, m.d + (off | 0)); }
    this.em[i] = em | 0;
  };
  Tex.prototype.raw = function (u, v, colLit, colSh, em) { // fixed palette colours (glass, glow, icons)
    if (u < 0 || v < 0 || u >= this.w || v >= this.h) return;
    const i = v * this.w + u; this.lit[i] = colLit; this.sh[i] = colSh === undefined ? colLit : colSh; this.em[i] = em | 0;
  };
  Tex.prototype.fill = function (mat, off) { for (let v = 0; v < this.h; v++) for (let u = 0; u < this.w; u++) this.put(u, v, mat, off); };
  Tex.prototype.rect = function (u0, v0, w, h, mat, off, em) { for (let v = v0; v < v0 + h; v++) for (let u = u0; u < u0 + w; u++) this.put(u, v, mat, off, em); };
  // ---------------------------------------------------------------- convex pieces
  // A piece is an intersection of half-spaces n.p <= c. Visible face = the plane bounding the ray exit.
  function Piece(planes, faces, meta) {
    this.P = new Float64Array(planes.length * 4); this.F = [];
    planes.forEach((p, i) => { this.P.set(p.slice(0, 4), i * 4); this.F.push(p[4]); });
    this.faces = faces; // faceId -> surface
    Object.assign(this, meta);
  }
  function boxPlanes(x0, y0, z0, x1, y1, z1) {
    return [[1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']];
  }

  // ---------------------------------------------------------------- kinds
  const KINDS = {
    cottage: { name: '오두막', en: 'COTTAGE', w: [[7, 8], [8, 9], [10, 12]], d: [[6, 7], [7, 8], [7, 8]], f: [[1, 1], [2, 2], [2, 2]], icon: null },
    photo: { name: '사진관', en: 'PHOTO', w: [[7, 8], [9, 10], [11, 13]], d: [[7, 8], [8, 9], [9, 10]], f: [[2, 2], [3, 3], [3, 4]], icon: 'lens' },
    book: { name: '서점', en: 'BOOKS', w: [[7, 8], [9, 10], [10, 12]], d: [[7, 8], [8, 9], [8, 10]], f: [[2, 2], [3, 3], [4, 4]], icon: 'book' },
    store: { name: '물류창고', en: 'STORE', w: [[8, 9], [10, 11], [12, 13]], d: [[8, 9], [9, 10], [10, 11]], f: [[2, 2], [3, 3], [4, 4]], icon: 'crate' },
    smithy: { name: '조립 공방', en: 'SMITHY', w: [[7, 8], [8, 9], [10, 11]], d: [[7, 8], [8, 9], [8, 9]], f: [[1, 1], [2, 2], [2, 3]], icon: 'anvil' },
    clock: { name: '시계탑', en: 'CLOCK', w: [[7, 8], [8, 9], [10, 11]], d: [[7, 8], [8, 9], [9, 10]], f: [[2, 2], [2, 3], [3, 3]], icon: 'clock' },
  };
  const SIZES = ['S', 'M', 'L'];
  const WALLS = [['cream', 5], ['rose', 2], ['pale', 2], ['sage', 1.5], ['ochre', 1.5]];

  // ---------------------------------------------------------------- building generator
  // Returns a parameter record. Shape is decided only by (kind, size, seed).
  // `look` (what a capture showed) replaces the drawn walls, roof and door after every seeded draw and adds a
  // detail for each other kind of content in it, so the footprint and all else stay those of (kind, size, seed).
  function genBuilding(kind, size, seed, look) {
    const K = KINDS[kind], si = SIZES.indexOf(size);
    const r = rng((seed * 2654435761) ^ hashStr(kind + size));
    const b = { kind, size, si, seed, biz: kind !== 'cottage' };
    b.w = r.int(K.w[si][0], K.w[si][1]); b.d = r.int(K.d[si][0], K.d[si][1]);
    b.nf = r.int(K.f[si][0], K.f[si][1]);
    r.pick([14, 15]); r.pick([12, 13]); // preserve v1 seed stream through floor-height draws

    b.wall = r.wpick(WALLS); b.wall2 = r.chance(0.25) ? r.wpick(WALLS) : b.wall; // upper floors may differ
    b.groundStone = b.biz ? r.chance(0.7) : r.chance(0.3);
    b.timber = r.chance(kind === 'store' ? 0.5 : 0.8);
    b.timberMat = r.wpick([['wood', 6], ['oxblood', 3], ['painted', 1]]);
    b.timberStyle = r.pick(['k', 'x', 'slash', 'mixed']);
    b.jetty = b.nf > 1 && r.chance(0.65) ? 1 : 0;
    b.jetty2 = b.nf > 2 && b.jetty && r.chance(0.4) ? 1 : 0;
    b.roofMat = r.wpick([['tile', 5], ['tile2', 4], ['slate', 1.4], ['moss', 1]]);
    b.k = r.wpick([[3, 8], [5, si === 0 ? 0.5 : 2]]);
    b.gableFront = r.chance(0.65); // giebelständig
    b.roofType = r.wpick([['gable', 6], ['halfhip', 2.2], ['hip', kind === 'cottage' ? 2.5 : 0.8]]);
    b.halfHip = b.roofType === 'halfhip';
    b.win = { w: r.pick([3, 3, 4]), h: r.pick([5, 6]), cross: r.chance(0.6), shut: r.chance(b.biz ? 0.3 : 0.55) ? r.pick(['green', 'blue', 'red', 'wood']) : null, box: r.chance(0.35) };
    b.doorMat = r.pick(['door', 'door', 'green', 'blue', 'red']);
    b.doorPos = r.f();
    b.chim = { pos: r.f(), side: r.chance(0.5) ? 1 : -1, n: kind === 'cottage' ? 1 : r.chance(0.4) ? 1 : 0, mat: 'stone' };
    if (kind === 'cottage') { b.chim.n = 1; b.chim.big = true; }
    b.dormers = r.wpick([[0, 4], [1, 4], [2, si > 0 ? 2 : 0]]);
    b.dormerType = r.pick(['gable', 'gable', 'shed']);
    b.lean = kind === 'smithy' ? true : kind === 'cottage' && si === 2 ? r.chance(0.6) : r.chance(0.12);
    b.r = r; // remaining stream for details
    b.feat = {};
    const f = b.feat;
    if (kind === 'photo') { f.glass = { u: r.f(), w: r.pick([0.4, 0.5, 0.6]), rows: r.pick([0.45, 0.55]) }; f.display = true; f.studio = r.chance(0.6); b.gableFront = r.chance(0.45); }
    if (kind === 'book') { f.oriel = { pos: r.f(), w: r.pick([3, 4]), floors: si === 2 ? 2 : 1, cap: r.pick(['pyr', 'hip']) }; f.arcade = r.chance(0.6); }
    if (kind === 'store') { f.hoist = true; b.gableFront = r.chance(0.6); b.win.w = 3; b.win.h = 4; b.win.shut = null; b.dormers = 0; }
    if (kind === 'smithy') { f.forge = true; b.groundStone = true; b.chim.n = 0; f.stack = { pos: r.f(), w: si === 2 ? 3 : 2.5 }; f.leanSide = 'side'; b.lean = r.chance(0.7); b.gableFront = r.chance(0.5); }
    if (kind === 'clock') { f.tower = si === 0 ? 'rider' : si === 1 ? r.pick(['corner', 'rider']) : r.pick(['center', 'corner']); f.towerPos = r.chance(0.5) ? 1 : 0; f.spire = r.pick(['pyr', 'spire']); }
    if (kind === 'cottage') { b.groundStone = r.chance(0.25); f.pile = r.chance(0.5); f.bench = r.chance(0.3); b.win.w = r.pick([3, 3, 2]); }
    b.weather = r.f();
    // B: enlarge each footprint exactly, on the half-unit (1 screen pixel) grid.
    b.w *= 1.5; b.d *= 1.5;
    b.gh = 24; b.fh = 19;
    b.win.h += 2;
    if (b.nf === 1) { b.knee = 5; b.k=2; b.dormers=0; }
    b.tilt = b.weather < 0.72;
    b.sag = ihash(seed, 6, 23) < 0.7;
    if (look) {
      b.tag = look.tag;
      b.wall = look.wall; b.wall2 = look.wall2 || look.wall; b.roofMat = look.roof; b.doorPos = look.door;
      // A stone ground floor would hide the largest capture's colour: altogether on one storey, and wherever
      // the floors above are painted differently.
      if (b.nf === 1 || b.wall !== b.wall2) b.groundStone = false;
      // One detail per other kind of content the capture showed.
      // shortcut: a seed may draw the same detail on a building without that content, so it is a hint rather
      // than a sign; make each exclusive once the pairing of contents and details is settled.
      for (const o of look.ornaments || []) {
        if (o === 'code') { b.timber = true; b.timberStyle = 'x'; }                       // cross braces
        if (o === 'document' && b.nf > 1 && kind !== 'store') b.dormers = Math.max(1, b.dormers); // a dormer to read by
        if (o === 'table' && kind !== 'store') b.win.shut = b.win.shut || 'green';       // rows of shutters
        if (o === 'chat') b.win.box = true;                                               // flower boxes
        if (o === 'design') { b.timber = true; b.timberMat = 'oxblood'; }                 // painted beams
        if (o === 'media') b.doorMat = 'blue';                                            // a painted door
      }
    }
    return b;
  }

  // ---------------------------------------------------------------- building -> pieces

  const icons = {
    tutorial: ['.......', 'www.www', 'wcwwwcw', 'wwwkwww', 'wcwkwcw', 'wwwkwww', 'rrrgrrr'],
    expenses: ['...g...', 'ggggggg', '.w.g.w.', 'w.wgw.w', 'ggggggg', '...g...', '.ggggg.'],
    palette: ['..www..', '.wrwgw.', 'wrrwggw', 'wwwwwww', 'wbbww.w', '.wbw...', '..www..']
  };
  const gear = [
    '.....kkk.....',
    '..kk.kgk.kk..',
    '.kgkkgggkkgk.',
    '..kggwwwggk..',
    '..kgwkkkwgk..',
    'kkgwkk.kkwgkk',
    'kggwk...kwggk',
    'kkgwkk.kkwgkk',
    '..kgwkkkwgk..',
    '..kggwwwggk..',
    '.kgkkgggkkgk.',
    '..kk.kgk.kk..',
    '.....kkk.....'
  ];
  const clock = [
    '...kkgkk...',
    '..kgggggk..',
    '.kgwwwwwgk.',
    'kgwwwkwwwgk',
    'kgwwwkwwwgk',
    'ggwwwkkkwgg',
    'kgwwwwwwwgk',
    'kgwwwwwwwgk',
    '.kgwwwwwgk.',
    '..kgggggk..',
    '...kkgkk...'
  ];
  const cloth = [
    '.g.................',
    '.krrrggg...bbb.....',
    '.krrrgggyyybbbwww..',
    '.krrrgggyyybbbwww..',
    '.krrrgggyyybbbwww..',
    '.krrrgggyyybbbwww..',
    '.k.r..g.yyy.b..w...',
    '.k.......y.........',
    '.k.................',
    '.k.................',
    '.k.................',
    '.k.................'
  ];
  const crate = [
    '...ooo...',
    '.oocccoo.',
    'occcgccco',
    'ogooooogo',
    'oogocogoo',
    'ocogogoco',
    'ococgcoco',
    'ocogogoco',
    'oogocogoo',
    'ogooooogo',
    '.oocccoo.',
    '...ooo...'
  ];
  const pile = [
    '.......ooo.......',
    '.....oocccoo.....',
    '...oocccgcccoo...',
    '...ogooooooogo...',
    '...oogocccogoo...',
    '...ocogocogoco...',
    '...ocoogcgooco...',
    '...ococogoocco...',
    '..oooogocogoooo..',
    'oocccooocooocccoo',
    'occccccogccccccco',
    'ogooooogogooooogo',
    'oogccogoogogccogo',
    'ocogogococogogoco',
    'ococgcocococgcoco',
    'ocogogococogogoco',
    'oogccogooogccogoo',
    'ogooooogoogoooogo',
    '.ooocooo.ooocooo.'
  ];
  const till = [
    '.........gg......',
    '........goog.....',
    '.........gg......',
    '.....gg..go..gg..',
    '....gggg.gg.gggg.',
    '....gogg.og.gogg.',
    '..kkkkkkkkkkkkkk.',
    '.owwwkwwwocccccoo',
    'owbbwkwbwoooooooo',
    'ocwwckcwwogcgcgco',
    'ooccckccoogcgcgco',
    'kooooooookooooook',
    'kocccocccocccocok',
    'koocoooooocoooook',
    'kkk...........kkk'
  ];

  // ---------------------------------------------------------------- face painters
  const MATX = { green: { r: 'green', l: 2, d: 1 }, blue: { r: 'blue', l: 1, d: 0 }, red: { r: 'red', l: 2, d: 1 } };
  Object.assign(MAT, MATX);

  // ---------------------------------------------------------------- scene + renderer
  function Scene(w, h, ox, oy) {
    this.w = w; this.h = h; this.ox = ox; this.oy = oy;
    this.pieces = []; this.sprites = []; this.lights = []; this.ground = null; this.time = 'day';
    this.sky = true; this.hills = true;
  }
  Scene.prototype.add = function (pcs) { for (const p of pcs) this.pieces.push(p); };

  function projectBox(bb, ox, oy) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? bb[3] : bb[0], y = i & 2 ? bb[4] : bb[1], z = i & 4 ? bb[5] : bb[2];
      const sx = 2 * (x - y) + ox, sy = x + y - z + oy;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
    return [Math.floor(x0) - 1, Math.floor(y0) - 1, Math.ceil(x1) + 1, Math.ceil(y1) + 1];
  }
  // exact world bbox of a convex piece by vertex enumeration (planes are few)
  function pieceBBox(pc) {
    const P = pc.P, n = P.length / 4, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
      const a1 = P[i * 4], b1 = P[i * 4 + 1], c1 = P[i * 4 + 2], d1 = P[i * 4 + 3];
      const a2 = P[j * 4], b2 = P[j * 4 + 1], c2 = P[j * 4 + 2], d2 = P[j * 4 + 3];
      const a3 = P[k * 4], b3 = P[k * 4 + 1], c3 = P[k * 4 + 2], d3 = P[k * 4 + 3];
      const det = a1 * (b2 * c3 - b3 * c2) - b1 * (a2 * c3 - a3 * c2) + c1 * (a2 * b3 - a3 * b2);
      if (Math.abs(det) < 1e-9) continue;
      const x = (d1 * (b2 * c3 - b3 * c2) - b1 * (d2 * c3 - d3 * c2) + c1 * (d2 * b3 - d3 * b2)) / det;
      const y = (a1 * (d2 * c3 - d3 * c2) - d1 * (a2 * c3 - a3 * c2) + c1 * (a2 * d3 - a3 * d2)) / det;
      const z = (a1 * (b2 * d3 - b3 * d2) - b1 * (a2 * d3 - a3 * d2) + d1 * (a2 * b3 - a3 * b2)) / det;
      let ok = true;
      for (let m = 0; m < n && ok; m++) if (P[m * 4] * x + P[m * 4 + 1] * y + P[m * 4 + 2] * z > P[m * 4 + 3] + 1e-6) ok = false;
      if (!ok) continue;
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z;
      if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
    }
    if (b[0] > b[3]) return [0, 0, 0, 0, 0, 0]; // empty piece
    return b;
  }

  // ray: o = (sx/2, 0, sx/2 - sy), d = (1,1,2); larger t = nearer the viewer
  function intersect(pc, ox, oy, oz, dx, dy, dz) {
    const P = pc.P;
    let tmin = -1e9, tmax = 1e9, fi = -1;
    for (let i = 0; i < P.length; i += 4) {
      const nd = P[i] * dx + P[i + 1] * dy + P[i + 2] * dz;
      const num = P[i + 3] - (P[i] * ox + P[i + 1] * oy + P[i + 2] * oz);
      if (nd > 1e-9) { const t = num / nd; if (t < tmax) { tmax = t; fi = i >> 2; } }
      else if (nd < -1e-9) { const t = num / nd; if (t > tmin) tmin = t; }
      else if (num < 0) return null;
    }
    if (tmin > tmax || fi < 0) return null;
    HIT.t = tmax; HIT.f = fi; HIT.tmin = tmin; return HIT;
  }
  const HIT = { t: 0, f: 0, tmin: 0 };
  // generic interval test for shadow rays (any overlap with s > eps)
  function blocks(pc, px, py, pz, lx, ly, lz) {
    const P = pc.P;
    let tmin = 1e-3, tmax = 1e9;
    for (let i = 0; i < P.length; i += 4) {
      const nd = P[i] * lx + P[i + 1] * ly + P[i + 2] * lz;
      const num = P[i + 3] - (P[i] * px + P[i + 1] * py + P[i + 2] * pz);
      if (nd > 1e-9) { const t = num / nd; if (t < tmax) tmax = t; }
      else if (nd < -1e-9) { const t = num / nd; if (t > tmin) tmin = t; }
      else if (num < 0) return false;
      if (tmin > tmax) return false;
    }
    return tmin <= tmax;
  }

  // transform for pop animation: scale about an anchor (applied to the ray, so textures squash too)
  function animRay(pc, o, d) {
    const a = pc.transform;
    return [a.ax + (o[0] - a.ax - (a.dx || 0)) / a.sx, a.ay + (o[1] - a.ay - (a.dy || 0)) / a.sy, a.az + (o[2] - a.az - (a.dz || 0)) / a.sz, d[0] / a.sx, d[1] / a.sy, d[2] / a.sz];
  }

  const LIGHT = [-1, 1, 3.2]; // toward the light: screen-left, from above

  // Where a piece stands this frame, its box on the canvas (counted from the scene's origin, so scrolling changes nothing), and how far its picture and its shadow reach together:
  // a point z above the ground shades the points down to 1.25z right of it. Only a moving piece is worked out again.
  function place(pc, scene) {
    if (pc.at === scene && !pc.anim) return;
    const a = pc.anim;
    pc.at = a ? null : scene;
    let bb = pc.bb || (pc.bb = pieceBBox(pc)), t = a;
    if (pc.scale) t = a ? { ...a, sz: a.sz * pc.scale, az: 0, dz: a.az * (1 - a.sz) * pc.scale } : { ax: 0, ay: 0, az: 0, sx: 1, sy: 1, sz: pc.scale };
    if (t) bb = [t.ax + (bb[0] - t.ax) * t.sx + (t.dx || 0), t.ay + (bb[1] - t.ay) * t.sy + (t.dy || 0), t.az + (t.dz || 0) + (bb[2] - t.az) * t.sz, t.ax + (bb[3] - t.ax) * t.sx + (t.dx || 0), t.ay + (bb[4] - t.ay) * t.sy + (t.dy || 0), t.az + (t.dz || 0) + (bb[5] - t.az) * t.sz];
    pc.transform = t;
    pc.wbb = bb;
    const s = pc.sb = projectBox(bb, 0, 0);
    pc.reach = [s[0], s[1], s[2] + 1.25 * Math.max(0, bb[5]), s[3] + Math.max(0, bb[2])];
  }

  // render(scene, {rr, region:[x0,y0,x1,y1]}) re-renders only a screen rectangle into existing buffers,
  // so a construction site can animate at full frame rate over a cached town.
  function render(scene, opt = {}) {
    const W = scene.w, H = scene.h, ox = scene.ox, oy = scene.oy;
    let rr = opt.rr;
    if (!rr) rr = { out: new Uint8Array(W * H), depth: new Float32Array(W * H), pid: new Int32Array(W * H), bid: new Int32Array(W * H), cls: new Uint8Array(W * H), emit: new Uint8Array(W * H), ghost: new Uint8Array(W * H), up: new Uint8Array(W * H), dim: new Uint8Array(W * H), W, H };
    const [rx0, ry0, rx1, ry1] = opt.region || [0, 0, W, H];
    const { out, depth, pid, bid, cls, emit, ghost, up, dim } = rr;
    // Pieces keep their number for good, so a pixel drawn long ago still knows its own.
    const all = rr.pcs || (rr.pcs = []), pcs = [];
    const TS = 16, TW = Math.ceil(W / TS), TH = Math.ceil(H / TS), bins = new Map(), shady = new Uint8Array(TW * TH);
    const tiles = (x0, y0, x1, y1, visit) => {
      for (let ty = Math.max(0, y0 / TS | 0); ty <= Math.min(TH - 1, y1 / TS | 0); ty++)
        for (let tx = Math.max(0, x0 / TS | 0); tx <= Math.min(TW - 1, x1 / TS | 0); tx++) visit(ty * TW + tx);
    };
    // The region as the pieces count it. A large scene may know which of them can matter there.
    const qx0 = rx0 - ox, qy0 = ry0 - oy, qx1 = rx1 - ox, qy1 = ry1 - oy;
    for (const pc of scene.within ? scene.within(qx0, qy0, qx1, qy1) : scene.pieces) {
      if (pc.hidden) continue;
      place(pc, scene);
      const far = pc.reach, s = pc.sb, bb = pc.wbb;
      if (far[2] < qx0 || far[0] > qx1 || far[3] < qy0 || far[1] > qy1) continue;
      if (all[pc._i] !== pc) { pc._i = all.length; all.push(pc); }
      pcs.push(pc);
      // The tiles of ground its shadow can fall on. All others are in the sun without asking.
      if (!pc.ghost && !pc.noShadow) tiles(2 * (bb[0] - bb[4]) + ox - 2, bb[0] + bb[1] + oy - 2, 2 * (bb[3] - bb[1]) + 1.25 * bb[5] + ox + 2, bb[3] + bb[4] + oy + 2, k => { shady[k] = 1; });
      if (s[2] < qx0 || s[0] > qx1 || s[3] < qy0 || s[1] > qy1) continue;
      tiles(s[0] + ox, s[1] + oy, s[2] + ox, s[3] + oy, k => { const a = bins.get(k); if (a) a.push(pc); else bins.set(k, [pc]); });
    }
    // world xy grid for shadow rays (solid pieces only)
    const G = 4, gx0 = -300, gy0 = -300, grid = new Map();
    // The tallest thing in each cell: most of a ray passes above the roofs, where no piece needs a look.
    const N = 256, tops = new Float32Array(N * N);
    let zTop = 0;
    pcs.forEach(pc => {
      if (pc.ghost || pc.noShadow) return;
      const bb = pc.wbb; if (bb[5] > zTop) zTop = bb[5];
      for (let gx = Math.floor((bb[0] - gx0) / G); gx <= Math.floor((bb[3] - gx0) / G); gx++)
        for (let gy = Math.floor((bb[1] - gy0) / G); gy <= Math.floor((bb[4] - gy0) / G); gy++) {
          const k = gx * 4096 + gy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(pc);
          const c = (gx & N - 1) * N + (gy & N - 1); if (bb[5] + 2 > tops[c]) tops[c] = bb[5] + 2;
        }
    });
    let stamp = 1; const seen = new Int32Array(all.length);
    const L = LIGHT;
    // Whether the shadow ray meets a box at all, asked before the planes of the solid in it.
    function hits(bb, x, y, z) {
      return Math.max(0, x - bb[3], bb[1] - y, (bb[2] - z) / L[2]) <= Math.min(x - bb[0], bb[4] - y, (bb[5] - z) / L[2]) + 1e-6;
    }
    function shadowed(px, py, pz) {
      stamp++;
      px += L[0] * 0.04; py += L[1] * 0.04; pz += L[2] * 0.04;
      let last = -1;
      for (let s = 0; s < 160;) {
        const x = px + L[0] * s * 0.5, y = py + L[1] * s * 0.5, z = pz + L[2] * s * 0.5;
        if (z > zTop) break;
        const gx = Math.floor((x - gx0) / G), gy = Math.floor((y - gy0) / G);
        // One look per cell: go on where the ray, heading for -x and +y, leaves it.
        s = Math.max(s + 1, Math.min(Math.floor((px - gx0 - gx * G) / (-L[0] * 0.5)), Math.floor(((gy + 1) * G + gy0 - py) / (L[1] * 0.5))));
        const k = gx * 4096 + gy;
        if (k === last) continue;
        last = k;
        if (z > tops[(gx & N - 1) * N + (gy & N - 1)]) continue;
        const a = grid.get(k); if (!a) continue;
        for (const pc of a) {
          if (seen[pc._i] === stamp) continue; seen[pc._i] = stamp;
          let ok;
          if (!hits(pc.wbb, px, py, pz)) continue;
          if (pc.transform) { const r = animRay(pc, [px, py, pz], L); ok = blocks(pc, r[0], r[1], r[2], r[3], r[4], r[5]); }
          else ok = blocks(pc, px, py, pz, L[0], L[1], L[2]);
          if (ok) return true;
        }
      }
      return false;
    }
    const groundFn = scene.ground || defaultGround;
    for (let py = Math.max(0, ry0); py < Math.min(H, ry1); py++) {
      for (let px = Math.max(0, rx0); px < Math.min(W, rx1); px++) {
        const i = py * W + px;
        const sx = px + 0.5 + 1.3e-4 - ox, sy = py + 0.5 + 2.9e-4 - oy;
        const o0 = sx / 2, o2 = sx / 2 - sy;
        const bin = bins.get((py / TS | 0) * TW + (px / TS | 0)) || [];
        let best = null, bt = -1e9, bf = -1, bo = null, gt = -1e9;
        for (let j = 0; j < bin.length; j++) {
          const pc = bin[j], sb = pc.sb;
          if (px - ox < sb[0] || px - ox > sb[2] || py - oy < sb[1] || py - oy > sb[3]) continue;
          const a = pc.transform;
          let h;
          // animRay written out: every small house is scaled, and an array per piece and pixel is most of the bake.
          if (a) h = intersect(pc, a.ax + (o0 - a.ax - (a.dx || 0)) / a.sx, a.ay + (0 - a.ay - (a.dy || 0)) / a.sy, a.az + (o2 - a.az - (a.dz || 0)) / a.sz, 1 / a.sx, 1 / a.sy, 2 / a.sz);
          else h = intersect(pc, o0, 0, o2, 1, 1, 2);
          if (!h) continue;
          if (pc.ghost) { if (h.t > gt) gt = h.t; continue; }
          if (h.t > bt) { bt = h.t; bf = h.f; best = pc; }
        }
        if (best && best.transform) bo = animRay(best, [o0, 0, o2], [1, 1, 2]);
        ghost[i] = gt > bt ? 1 : 0;
        emit[i] = 0;
        if (best) {
          let hx, hy, hz;
          if (bo) { hx = bo[0] + bt * bo[3]; hy = bo[1] + bt * bo[4]; hz = bo[2] + bt * bo[5]; }
          else { hx = o0 + bt; hy = bt; hz = o2 + 2 * bt; }
          const wx = o0 + bt, wy = bt, wz = o2 + 2 * bt;
          const fid = best.F[bf];
          const nx = best.P[bf * 4], ny = best.P[bf * 4 + 1];
          const fc = fid === 'tl' ? 'R' : Math.abs(nx) + Math.abs(ny) < 1e-6 ? 'T' : ny > nx ? 'L' : 'R';
          const [face, surf] = facing(best, fid);
          const vx = hx, vy = hy; if (scene.turn) [hx, hy] = unturn(hx, hy, scene.turn); if (best.spin) [hx, hy] = unturn(hx - best.spin[1], hy - best.spin[2], best.spin[0]);
          let lx = hx - best.X, ly = hy - best.Y;
          if (best.swap) { const t = lx; lx = ly; ly = t; }
          let sh = false;
          if (fc !== 'R' && !opt.noShadow) sh = shadowed(wx, wy, wz);
          const c = best.skin ? skinned(best, fid, fc, hx, hy, hz, vx, vy, sh) : shade(best, surf, face, fc, lx, ly, hz, sh, px, py);
          out[i] = c.col; emit[i] = c.em; dim[i] = sh || fc === 'R' ? 1 : 0;
          up[i] = surf && surf.bare ? 0 : lie(best, bf, wz); // no snow holds on a mill's or a kiln's sloping wall
          depth[i] = wx + wy + wz; pid[i] = best._i; bid[i] = best.b ? best.b.uid | 0 : -1; cls[i] = 2;
        } else {
          const t = (sy - sx / 2) / 2; // ground z = 0
          const gxw = o0 + t, gyw = t;
          const g = scene.turn ? unturn(gxw, gyw, scene.turn) : [gxw, gyw], gcol = groundFn(g[0], g[1], px, py, scene);
          pid[i] = -1; bid[i] = -1;
          up[i] = 0; dim[i] = 0;
          if (gcol < 0) { cls[i] = 0; out[i] = 0; depth[i] = -1e9; continue; }
          const sh = scene.shade && scene.shade[i] || !opt.noShadow && shady[(py / TS | 0) * TW + (px / TS | 0)] && shadowed(gxw, gyw, 0.0);
          out[i] = sh ? groundShadow(gcol) : gcol; dim[i] = sh ? 1 : 0;
          depth[i] = gxw + gyw; cls[i] = 1;
        }
      }
    }
    return rr;
  }
  // The town seen from another corner: every solid is turned by quarters, and a point on it is turned back before it is painted.
  const quarter = (x, y, q) => q === 1 ? [-y, x] : q === 2 ? [-x, -y] : q === 3 ? [y, -x] : [x, y];
  const unturn = (x, y, q) => quarter(x, y, (4 - q) % 4);
  function turn(pc, q) {
    const P = pc.P; for (let i = 0; i < P.length; i += 4) [P[i], P[i + 1]] = quarter(P[i], P[i + 1], q);
    pc.bb = null; pc.at = null; pc.turned = q; return pc;
  }
  // One building turned by quarters on its own spot: made at the origin, then set down with its corner at (tx, ty).
  function settle(pc, k, tx, ty) {
    const P = pc.P; for (let i = 0; i < P.length; i += 4) { [P[i], P[i + 1]] = quarter(P[i], P[i + 1], k); P[i + 3] += P[i] * tx + P[i + 1] * ty; }
    pc.bb = null; pc.at = null; pc.spin = [k, tx, ty]; return pc;
  }
  // Where a point of the building's own plan lies once it is set down and the town is turned.
  function seen(pc, x, y) { if (pc.spin) { [x, y] = quarter(x, y, pc.spin[0]); x += pc.spin[1]; y += pc.spin[2]; } return quarter(x, y, pc.turned | 0); }
  // Walls and slopes that nobody could see borrow the picture of the side across.
  const ACROSS = { nx: ['px', 'py'], ny: ['py', 'px'], px: ['nx', 'py'], py: ['ny', 'px'], sxn: ['sx', 'sy'], syn: ['sy', 'sx'], hxn: ['hx', 'sx', 'hy'], hyn: ['hy', 'sy', 'hx'], back: ['sy', 'sx'], q: ['hx', 'hy', 'sy', 'sx'] };
  function facing(pc, fid) {
    if (pc.faces[fid]) return [fid, pc.faces[fid]];
    const known = pc.far || (pc.far = {}); return known[fid] || (known[fid] = across(pc, fid));
  }
  function across(pc, fid) {
    const f = pc.faces, h = pc.b && pc.b.house;
    if (h && /^b[1-4]$/.test(fid)) { // the far leaves of a curb roof: the near ones, mirrored about the house
      const both = f.sx && f.sy, id = fid === 'b1' ? f.sy ? 'sy' : 'sx' : fid === 'b2' ? both ? 'sx' : f.hy ? 'hy' : 'hx' : fid === 'b3' ? 'hy' : 'hx';
      if (f[id]) return [id, { ...f[id], ridge: (f[id].axis === 'x' ? pc.b.d : pc.b.w) - f[id].ridge }];
    }
    if (h && fid === 'n1') for (const id of ['py', 'px']) if (f[id] && f[id].t === 'wall') return [id, f[id]];
    // The far gable of a house whose street gable is a separate stepped wall: plain wall, not eaves board.
    const end = fid === 'ny' ? f.sx && f.py : fid === 'nx' ? f.sy && f.px : null;
    if (h && end && end.t === 'fascia') return [fid, { t: 'mat', mat: h.upper || h.wall }];
    for (const id of ACROSS[fid] || []) if (f[id]) return [id, f[id]];
    if (pc.behind && pc.behind[fid]) return [fid, pc.behind[fid]];
    if (pc.b && pc.b.roofMat && /^(sxn|syn|a1|a2|back|hxn|hyn)$/.test(fid)) return [fid, { t: 'mat', mat: h ? h.roof : pc.b.roofMat, pat: 'rows' }];
    return [fid, f.px || f.py || f.pz];
  }
  // A roof built as two leaves: the far one takes the tiles of the near one, which was laid just before it.
  function backs(pieces) {
    let sy = null, sx = null;
    for (const pc of pieces) {
      if (pc.faces.sy && pc.faces.sy.t === 'roof') sy = pc.faces.sy; if (pc.faces.sx && pc.faces.sx.t === 'roof') sx = pc.faces.sx;
      pc.behind = { syn: sy, sxn: sx, hyn: sy, hxn: sx };
    }
    return pieces;
  }
  // A solid painted by one rule for all its sides: skin(face, x, y, z, round) gives [material, step, light]. A light of 8 is
  // turf, which the seasons colour like the ground.
  function skinned(pc, fid, fc, x, y, z, vx, vy, sh) {
    const R = SH, o = pc.round; let m, i;
    if (o && fid === 'tl') {
      const [cx, cy] = seen(pc, o.x, o.y), a = vx - vy - cx + cy, f = (a / Math.max(.3, o.r(z) * Math.SQRT2) + 1) / 2;
      const s = pc.skin(fid, x, y, z, { a: Math.floor(2 * a), f, angle: Math.atan2(y - o.y, x - o.x) });
      R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; if (m.em) R.em = m.em; i = (f < .14 ? m.l : f < .42 ? m.l + 1 : f < .66 ? m.l : f < .86 ? m.d : m.d - 1) + s[1];
    } else {
      const s = pc.skin(fid, x, y, z); R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; if (m.em) R.em = m.em; i = (fc === 'T' ? sh ? m.d : m.l + 1 : fc === 'L' ? sh ? m.d : m.l : m.d) + s[1];
    }
    R.col = C(m.r, i); return R;
  }
  // How willingly snow lies here: 0 on a wall, 255 on a level top, and on a roof 1 at the ridge up to 200 at the eaves.
  // Steep roofs shed it sooner.
  function lie(pc, f, z) {
    const nz = pc.P[f * 4 + 2];
    const k = Math.hypot(pc.P[f * 4], pc.P[f * 4 + 1]);
    if (nz <= 0 || k > nz * 8) return 0; // a chimney that narrows is still a wall
    if (k < 1e-6) return 255;
    const bb = pc.wbb, t = (bb[5] - z) / Math.max(1, bb[5] - bb[2]);
    return 1 + Math.round(199 * Math.max(0, Math.min(1, t * (0.7 + 0.12 * k / nz))));
  }
  // shadow colour for a ground colour: one step down its own ramp (hard edge, single colour)
  const DOWN = new Uint8Array(HEX.length);
  (function () {
    for (let i = 0; i < HEX.length; i++) DOWN[i] = i;
    for (const k in RAMP) { const r = RAMP[k]; for (let j = r.length - 1; j > 0; j--) if (DOWN[r[j]] === r[j]) DOWN[r[j]] = r[j - 1]; }
  })();
  function groundShadow(c) { return DOWN[c]; }

  function defaultGround(x, y, px, py, scene) {
    const a = Math.floor(x), b = Math.floor(y), h = ihash(a, b, 9);
    return C('grass', h < 0.08 ? 3 : h > 0.94 ? 1 : 2);
  }

  function shade(pc, surf, fid, fc, x, y, z, sh, px, py) {
    const R = SH; R.em = 0;
    if (!surf) { R.col = C('wood', fc === 'R' ? 1 : 2); return R; }
    if (surf.t === 'wall') {
      const tx = surf.tex;
      let u, v = Math.floor(z - surf.z0 + 1e-6);
      if (fid === 'py') u = Math.floor(2 * (x - surf.u0) + 1e-6); else u = Math.floor(2 * (surf.u0 - y) + 1e-6);
      u = u < 0 ? 0 : u >= tx.w ? tx.w - 1 : u; v = v < 0 ? 0 : v >= tx.h ? tx.h - 1 : v;
      const i = v * tx.w + u;
      R.col = sh || fc === 'R' ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
    }
    if (surf.t === 'roof') {
      const tx = surf.tex;
      let u, v;
      if (surf.axis === 'x') { u = Math.floor(2 * (x - surf.x0) + 1e-6); v = Math.floor(Math.abs(y - surf.ridge) * (2 + surf.k) + 1e-6); }
      else { u = Math.floor(2 * (surf.y0 - y) + 1e-6); v = Math.floor(Math.abs(x - surf.ridge) * (2 + surf.k) + 1e-6); }
      u = u < 0 ? 0 : u >= tx.w ? tx.w - 1 : u; v = v < 0 ? 0 : v >= tx.h ? tx.h - 1 : v;
      const i = v * tx.w + u;
      R.col = sh || fc === 'R' ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
    }
    if (surf.t === 'fascia') { const m = MAT[surf.mat]; R.col = C(m.r, fc === 'R' ? m.d - 1 : m.d); return R; }
    if (surf.t === 'mat') {
      const m = MAT[surf.mat] || MAT.stone;
      let i = fc === 'T' ? m.l + 1 : fc === 'L' ? m.l : m.d;
      if (sh && fc !== 'R') i = m.d;
      i += surf.off | 0;
      if (surf.pat === 'brick') {
        const zz = Math.floor(z - (surf.z0 | 0)), uu = fid === 'py' ? Math.floor(2 * x) : Math.floor(-2 * y);
        if (zz % 3 === 2 || (uu + (Math.floor(zz / 3) % 2) * 2) % 4 === 0) i -= 1;
      } else if (surf.pat === 'rows') {
        const zz = Math.floor(z + 1e-6);
        if (zz % 3 === 0) i -= 1;
      }
      R.col = C(m.r, i); return R;
    }
    if (surf.t === 'raw') { R.col = surf.col; return R; }
    if (surf.t === 'tube') {
      // Round walls and cones: vertical bands across the screen width, lit from the left.
      let dx = x - surf.cx, dy = y - surf.cy; if (pc.swap) [dx, dy] = [dy, dx]; [dx, dy] = quarter(dx, dy, (pc.turned | 0) + (pc.spin ? pc.spin[0] : 0) & 3);
      const a = dx - dy, half = Math.max(0.3, surf.r(z) * Math.SQRT2);
      const f = (a / half + 1) / 2, m = MAT[surf.mat];
      let i = f < 0.14 ? m.l : f < 0.42 ? m.l + 1 : f < 0.66 ? m.l : f < 0.86 ? m.d : m.d - 1;
      if (sh && i > m.d) i = m.d;
      const mark = surf.paint && surf.paint(Math.floor(2 * a), Math.floor(z + 1e-6), f);
      if (Array.isArray(mark)) { R.col = C(mark[0], mark[1] - (f > 0.66 || sh ? 1 : 0)); R.em = mark[2] | 0; } else R.col = C(m.r, i + (mark | 0));
      return R;
    }
    R.col = C('wood', 1); return R;
  }
  const SH = { col: 0, em: 0 };

  // ---------------------------------------------------------------- post: outline, sprites, night
  function post(scene, rr, opt = {}) {
    const { out, depth, pid, bid, cls, emit, ghost, W, H } = rr;
    const night = scene.time === 'dusk';
    if (!rr.final) {
      rr.final = new Uint8Array(W * H);
      rr.windows = new Set();
    }
    const F = rr.final;
    const [rx0, ry0, rx1, ry1] = (opt.region || [0, 0, W, H]).map((v, i) => Math.max(0, Math.min(i % 2 ? H : W, v)));
    for (let py = ry0; py < ry1; py++) for (let px = rx0; px < rx1; px++) {
      const i = py * W + px;
      let c = out[i];
      if (night) {
        if (!ghost[i] && (emit[i] === 1 || emit[i] === 3)) rr.windows.add(i);
        else if (opt.region) rr.windows.delete(i);
      }
      let edge = false;
      if (cls[i] === 0) c = C('grass', 2); // not drawn yet
      else if (cls[i] === 2) {
        // selective outline: silhouette against sky, and the top edge over a much farther building
        const b = rr.pcs[pid[i]] && rr.pcs[pid[i]].b;
        if (!(b && (b.lod | 0) >= 2)) {
          const up = py > 0 ? i - W : -1;
          edge = (up >= 0 && cls[up] === 0) || (px > 0 && cls[i - 1] === 0) || (px < W - 1 && cls[i + 1] === 0);
          if (!edge && up >= 0 && cls[up] === 2 && bid[up] !== bid[i] && depth[i] - depth[up] > 6) edge = true;
          if (edge) c = outlineOf(c);
        }
      }
      if (scene.dress) c = scene.dress(i, px, py, c, edge, rr);
      F[i] = c > 255 ? c & 255 : finish(scene, rr, i, px, py, c, cls[i] === 2 ? emit[i] : 0, night);
      if (ghost[i]) {
        const edge = (px > 0 && !ghost[i - 1]) || (px < W - 1 && !ghost[i + 1]) || (py > 0 && !ghost[i - W]) || (py < H - 1 && !ghost[i + W]);
        F[i] = edge ? ghostInk(scene) : ghostCol(scene, px, py, F[i], rr, i);
      }
    }
    if (night) for (const l of scene.lights) lightPool(scene, rr, l, [rx0, ry0, rx1, ry1]);
    if (opt.sprites !== false) for (const s of scene.sprites) drawSprite(scene, rr, s);
    return F;
  }
  // `foot` says for every pixel how far in front the sprites stand that are painted there already.
  function overlay(scene, rr, target, foot = null) {
    rr.target = target; rr.foot = foot; for (const s of scene.sprites) drawSprite(scene, rr, s); rr.target = rr.foot = null;
  }
  // Sprites that never move, as a flat list of pixels to paint under the moving ones. Each pixel keeps the depth that
  // hides it, so the list stays right while the buildings around it change.
  function fixedPixels(scene, rr, sprites) {
    const at = [], limit = [], col = [], reach = new Float64Array(rr.W * rr.H).fill(-Infinity), foot = new Float32Array(rr.W * rr.H).fill(-Infinity);
    for (const s of sprites) drawSprite(scene, { ...rr, record: (i, top, c) => { at.push(i); limit.push(top); col.push(c); foot[i] = s.x + s.y; } }, s);
    // A later pixel that shows wherever an earlier one does always covers it.
    const kept = [];
    for (let k = at.length - 1; k >= 0; k--) if (limit[k] > reach[at[k]]) { reach[at[k]] = limit[k]; kept.push(k); }
    kept.reverse();
    return { at: Int32Array.from(kept, k => at[k]), limit: Float64Array.from(kept, k => limit[k]), col: Uint8Array.from(kept, k => col[k]), foot };
  }
  function paintFixed({ at, limit, col }, { cls, depth }, target) {
    for (let k = 0; k < at.length; k++) {
      const i = at[k];
      if (cls[i] !== 2 || depth[i] <= limit[k]) target[i] = col[k];
    }
  }
  // Night for one pixel (also used for sprites so they sit in the same light)
  function finish(scene, rr, i, px, py, c, em, night) {
    if (!night || rr.cls[i] === 0) return c;
    if (em === 1) {
      const b = rr.pcs[rr.pid[i]] && rr.pcs[rr.pid[i]].b;
      const x = px - scene.ox, y = py - scene.oy, on = b ? ihash(b.uid | 0, (x >> 2) + (y >> 3) * 7, 3) < 0.62 : true;
      return on ? (ihash(x, y, 1) < 0.15 ? C('glow', 3) : C('glow', 2)) : C('ink', 1);
    }
    if (em === 7) return c; // stained glass keeps its colours over the light behind it
    if (em === 3) return ihash(px, py, (scene.frame | 0)) < 0.3 ? C('glow', 3) : C('glow', 2);
    return NIGHT[c];
  }
  const ghostInk = scene => scene.climate && scene.climate.cover > .3 ? C('puddle', 1) : C('pale', 4); // chalk is lost on snow
  function ghostCol(scene, px, py, c, rr, i) {
    // blueprint preview of parts not yet built: sparse dither over what is behind
    const x = px - scene.ox, y = py - scene.oy; return (x % 4 === 0 && y % 2 === 0) || ((x + 2 * y) % 8 === 0) ? ghostInk(scene) : c;
  }
  function outlineOf(c) { // darkest step of the colour's own ramp (never black)
    for (const k of ['tile', 'tile2', 'slate', 'stone', 'wood', 'cream', 'rose', 'pale', 'sage', 'ochre', 'oxblood', 'moss']) {
      const r = RAMP[k]; if (r.indexOf(c) >= 0) return r[0];
    }
    return C('ink', 1);
  }
  function lightPool(scene, rr, l, reg) {
    const { cls, W, H } = rr, out = rr.final;
    const sx = Math.round(2 * (l[0] - l[1]) + scene.ox), sy = Math.round(l[0] + l[1] - (l[2] || 0) + scene.oy);
    const R = l[3] || 8;
    for (let dy = -R; dy <= R; dy++) for (let dx = -2 * R; dx <= 2 * R; dx++) {
      const px = sx + dx, py = sy + dy; if (px < 0 || py < 0 || px >= W || py >= H) continue;
      if (reg && (px < reg[0] || py < reg[1] || px >= reg[2] || py >= reg[3])) continue;
      const i = py * W + px; if (cls[i] !== 1) continue;
      const d = Math.sqrt(dx * dx / 4 + dy * dy) / R; if (d > 1) continue;
      if (d < 0.5 || bayer(dx, dy) > (d - 0.5) / 0.5) out[i] = lift(out[i], d < 0.3 ? 2 : 1);
    }
  }
  const UP = new Uint8Array(HEX.length);
  (function () { for (let i = 0; i < HEX.length; i++) UP[i] = nearest(mix(RGB[i], [255, 190, 90], 0.35), null, BASE); })();
  function lift(c, n) { let x = c; for (let i = 0; i < n; i++) x = UP[x]; return x; }


  // ---------------------------------------------------------------- sprites
  const SPRC = { h: ['red', 2], s: ['rose', 3], b: ['blue', 2], p: ['wood', 1], f: ['ink', 0], m: ['slate', 3], g: ['gold', 2], k: ['ink', 1], w: ['cream', 4], r: ['red', 2], o: ['wood', 2], i: ['ink', 2], c: ['cream', 3] };

  // The painted cells of a grid sprite: column, row, colour. The same rows come back frame after frame.
  const GRIDS = new WeakMap();
  function cells(rows, map) {
    let g = GRIDS.get(rows);
    if (g && g.map === map) return g;
    const x = [], y = [], col = [];
    rows.forEach((row, j) => { for (let k = 0; k < row.length; k++) { const m = row[k] !== '.' && map[row[k]]; if (m) { x.push(k); y.push(j - rows.length + 1); col.push(C(m[0], m[1])); } } });
    GRIDS.set(rows, g = { map, x: Int16Array.from(x), y: Int16Array.from(y), col: Uint8Array.from(col) });
    return g;
  }
  function drawSprite(scene, rr, s) {
    const { depth, cls, W, H } = rr, out = rr.target || rr.final;
    const night = scene.time === 'dusk';
    const sx = s.screen?.x ?? Math.round(2 * (s.x - s.y) + scene.ox);
    const sy = s.screen?.y ?? Math.round(s.x + s.y - s.z + scene.oy);
    const dz = s.x + s.y + s.z + (s.bias || 0);
    const put = (px, py, col, force) => {
      if (px < 0 || py < 0 || px >= W || py >= H) return;
      const i = py * W + px;
      const limit = force ? Infinity : dz + 0.5 + (s.upright ? sy - py : 0);
      if (!rr.record && cls[i] === 2 && depth[i] > limit) return;
      const plain = s.ui || s.lit;
      if (!plain && night) col = NIGHT[col];
      if (rr.record) rr.record(i, limit, col); else out[i] = col;
    };
    if (s.type === 'grid') {
      const g = cells(s.rows, s.map || SPRC), n = g.col.length, x0 = sx - (s.ax | 0), y0 = sy + (s.ay | 0);
      if (rr.record) { for (let k = 0; k < n; k++) put(x0 + g.x[k], y0 + g.y[k], g.col[k], s.ui); return; }
      const dark = night && !(s.ui || s.lit), top = s.ui ? Infinity : dz + 0.5, foot = s.ui ? null : rr.foot, near = s.x + s.y;
      for (let k = 0; k < n; k++) {
        const px = x0 + g.x[k], py = y0 + g.y[k];
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const i = py * W + px;
        // Whatever is upright comes nearer with its height, and along a wall it hangs on (`slant`).
        if (cls[i] === 2 && depth[i] > top + (s.upright ? sy - py : 0) + (s.slant ? s.slant * (px - sx) : 0) || foot && foot[i] > near) continue;
        out[i] = dark ? NIGHT[g.col[k]] : g.col[k];
      }
    } else if (s.type === 'puff') {
      // solid round puff, lit top-left, one darker step bottom-right; dither only while fading out
      const r = s.r, R = Math.ceil(r);
      for (let dy = -R; dy <= R; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) {
        const d = Math.sqrt(dx * dx / 1.5 + dy * dy); if (d > r) continue;
        const px = sx + dx, py = sy + dy;
        if (s.a < 1 && bayer(px, py) > s.a) continue;
        put(px, py, dx + dy > r * 0.45 ? s.c2 : s.c);
      }
    } else if (s.type === 'gauge') {
      const w = s.w, x0 = sx - (w >> 1), y0 = sy;
      for (let x = -1; x <= w; x++) for (let y = -1; y <= 2; y++) {
        const edge = x === -1 || x === w || y === -1 || y === 2;
        put(x0 + x, y0 + y, edge ? C('ink', 0) : (x < Math.round(w * s.p) ? (y === 0 ? C('gold', 3) : C('gold', 2)) : C('ink', 2)), true);
      }
    } else if (s.type === 'px') {
      put(sx, sy, s.col, s.ui);
    } else if (s.type === 'line') {
      for (let k = 0; k < s.len; k++) put(sx, sy + k, s.col);
    } else if (s.type === 'tree') {
      drawTree(s, sx, sy, put);
    }
  }
  function drawTree(s, sx, sy, put) {
    if (s.draw) return s.draw(sx, sy, put);
    const r = s.r, h = s.h, conifer = s.kind === 'fir';
    for (let y = 0; y < h; y++) { put(sx, sy - y, C('wood', 1)); put(sx + 1, sy - y, C('wood', 0)); }
    if (conifer) {
      const top = sy - h - r * 3;
      for (let y = 0; y < r * 3; y++) { const w = Math.floor(y / 3) + 1; for (let dx = -w; dx <= w; dx++) put(sx + dx, top + y, C('green', dx < 0 ? 2 : dx === w ? 0 : 1)); }
      return;
    }
    const cy = sy - h - r + 1;
    for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 2; dx <= r + 2; dx++) {
      const d = Math.sqrt(dx * dx * 0.7 + dy * dy), edge = r + (ihash(dx, dy, s.seed) - 0.5) * 1.2;
      if (d > edge) continue;
      const rim = d > edge - 1 && (dx > 0 || dy > 0);
      const lit = dx + dy < -r * 0.5 ? 3 : dx + dy > r * 0.6 ? 1 : 2;
      put(sx + dx, cy + dy, C('leaf', rim ? 0 : (ihash(dx + 3, dy, s.seed) < 0.12 ? Math.min(3, lit + 1) : lit)));
    }
  }

  root.PixelGen = {
    turn, quarter, unturn, settle, backs, RAMP, RGB, IDX, C, MAT, NIGHT, KINDS, rng, hashStr, ihash, bayer, genBuilding, Tex, boxPlanes, Scene, render, place, post, overlay,
    fixedPixels, paintFixed, TAGART: { icons, gear, cloth, crate, pile, till }, makePiece: (pl, f, m) => new Piece(pl, f, m), projectBox, pieceBBox, SPRC,
  };
})(this);
