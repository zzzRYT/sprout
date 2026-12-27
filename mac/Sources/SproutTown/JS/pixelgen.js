/* Sprout pixelgen — procedural isometric pixel-art medieval buildings.
 * Original art: every pixel comes from the rules, ramps and part generators below.
 * Runs in Node (require) and in the browser (window.PixelGen). No network, no assets.
 *
 * World: x = screen right-down, y = screen left-down, z = up.
 * Projection (2:1): sx = 2(x - y) + ox, sy = (x + y) - z + oy. 1 z unit = 1 px.
 * Light comes from screen-left/up: lit = top, +y walls (left faces), +y roof slopes.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelGen = factory();
})(typeof self !== 'undefined' ? self : this, function () {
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
  // Added with the seasons. They come after the ramps above, whose colours keep their own night and haze (BASE).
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
  const luma = c => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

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

  // nearest palette colour helpers (for night / haze remaps)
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
  const NIGHT = new Uint8Array(HEX.length), HAZE1 = new Uint8Array(HEX.length), HAZE2 = new Uint8Array(HEX.length);
  const HAZE1N = new Uint8Array(HEX.length), HAZE2N = new Uint8Array(HEX.length);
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
    // Night is applied after the haze, so far snow has to stay one of the season's own blues.
    const far = (i, rgb, not) => within.has(i) && within.get(i).includes(C('thatch', 1)) ? nearest(rgb, new Set(HEX.map((_, j) => j).filter(j => j < BASE || !['snow', 'storm', 'puddle'].some(k => RAMP[k].includes(j))))) : near(i, rgb, not);
    for (let i = 0; i < HEX.length; i++) NIGHT[i] = near(i, mix(mix(RGB[i], [0, 0, 0], 0.24), navy, 0.32), glowSet);
    const sat = c => { const mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0; };
    const keep = f => new Set(RGB.map((c, i) => i).filter(i => !f(RGB[i])));
    const S1 = keep(c => sat(c) < 0.5 && luma(c) > 70), S2 = keep(c => sat(c) < 0.36 && luma(c) > 100);
    const S1n = keep(c => sat(c) < 0.6), S2n = keep(c => sat(c) < 0.45 && luma(c) < 120);
    const hz = RGB[IDX['c0cbdc']], hzN = RGB[IDX['3a4466']];
    for (let i = 0; i < HEX.length; i++) {
      HAZE1[i] = near(i, mix(RGB[i], hz, 0.22), S1); HAZE2[i] = near(i, mix(RGB[i], hz, 0.42), S2);
      HAZE1N[i] = far(i, mix(RGB[i], hzN, 0.25), S1n); HAZE2N[i] = far(i, mix(RGB[i], hzN, 0.45), S2n);
    }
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
  // stair offset of the face base line (see derivation in report): face rows vs screen rows
  const stair = u => Math.floor((u + 1) / 2);
  // draw a screen-straight line in face space: slope in screen rows per column (+ = rises to the right)
  // ---------------------------------------------------------------- convex pieces
  // A piece is an intersection of half-spaces n.p <= c. Visible face = the plane bounding the ray exit.
  const FACE_CLASS = { px: 'R', py: 'L', pz: 'T', sx: 'R', sy: 'L', hx: 'R', hy: 'L' };
  const SWAPID = { px: 'py', py: 'px', sx: 'sy', sy: 'sx', hx: 'hy', hy: 'hx', pz: 'pz' };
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
  // Returns a parameter record. Shape is decided only by (kind, size, seed); neighbours adjust it in adapt().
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

  // Townscaper-like neighbour adaptation for a straight row of buildings.
  // Row: [{b, x}] sorted by x along the street, touching when x1 == next.x0.
  function adapt(row, opt = {}) {
    for (let i = 0; i < row.length; i++) {
      const cur = row[i], b = cur.b, L = row[i - 1], R = row[i + 1];
      const touchL = L && Math.abs(L.x + L.b.w - cur.x) < 0.01, touchR = R && Math.abs(cur.x + b.w - R.x) < 0.01;
      b.party = { nx: touchL ? L.b : null, px: touchR ? R.b : null };
      b.rowEnd = !touchL || !touchR;
      // aligned storey lines: share the street's floor heights (Townscaper keeps levels on a grid)
      if (opt.gh) { b.gh = opt.gh; b.fh = opt.fh; }
      // jetty continuity with the left neighbour
      if (touchL && L.b.jetty && b.nf > 1 && b.r.chance(0.7)) b.jetty = 1;
      // corner / row end: hip or half-hip roof facing the open side, gable stays on the street
      if (b.rowEnd && !b.feat.tower && b.r.chance(0.5)) { if (!b.gableFront) { b.roofType = 'hip'; b.halfHip = false; } }
      // chimney on the shared wall (party walls carry flues)
      if (touchR && !touchL) b.chim.side = 1; else if (touchL && !touchR) b.chim.side = -1;
    }
    for (const {b} of row) {
      if (b.roofType === 'hip') b.gableFront = false;
      if (b.nf < 3 || (b.nf === 3 && Math.max(b.w,b.d)>13)) b.k = 3;
      if (b.nf === 2 && b.w >= 16.5 && b.w>b.d) b.gableFront=false;
      if (b.nf === 1) b.k=2;
    }
    // no three identical silhouettes in a row
    for (let i = 2; i < row.length; i++) {
      const a = row[i - 2].b, m = row[i - 1].b, c = row[i].b;
      const sig = x => x.nf + (x.gableFront ? 'g' : 't') + x.k;
      if (sig(a) === sig(m) && sig(m) === sig(c)) {
        c.gableFront = !c.gableFront; c.ruleFlip = true;
        if (c.roofType === 'hip') c.roofType = 'gable';
      }
    }
    // merged ridges: eaves-to-street neighbours with the same height share one roof line
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1].b, c = row[i].b;
      if (a.party && a.party.px === c && !a.gableFront && !c.gableFront && a.roofType !== 'hip' && c.roofType !== 'hip' && a.nf === c.nf && Math.abs(a.d - c.d) <= 1.5) {
        c.d = a.d; c.k = a.k; c.halfHip = false; a.halfHip = false; if (a.roofType === 'hip') a.roofType = 'gable'; c.roofType = 'gable'; c.jetty = a.jetty; c.jetty2 = a.jetty2; c.mergedL = true; a.mergedR = true;
      }
    }
  }

  // ---------------------------------------------------------------- building -> pieces
  // Everything is built in canonical space (street front at +y), then mirrored for 'px' fronts.
  function heightOf(b) { return b.gh + (b.knee | 0) + (b.nf - 1) * b.fh; }

  function buildPieces(b, X, Y, opt = {}) {
    if (b.tag) tagLayout(b);
    const out = []; // pieces
    const swap = opt.front === 'px';
    const lod = opt.lod | 0;
    const r = rng(b.seed * 7 + 13); // detail stream (stable regardless of adapt())
    const W = b.w, D = b.d, H = heightOf(b);
    let step = 0;
    const SW = { px: 'py', py: 'px', sx: 'sy', sy: 'sx', hx: 'hy', hy: 'hx', pz: 'pz' };
    const CL = id => FACE_CLASS[swap ? (SW[id] || id) : id] || 'R';
    const toWorld = (lx, ly, z) => swap ? [X + ly, Y + lx, z] : [X + lx, Y + ly, z];
    b.toWorld = toWorld;
    const pushPiece = (planes, faces, extra) => {
      // canonical -> world (translate, optional mirror x<->y); face ids stay canonical
      const P = planes.map(p => {
        let [nx, ny, nz, c, id] = p;
        if (swap) [nx, ny] = [ny, nx];
        return [nx, ny, nz, c + nx * X + ny * Y, id];
      });
      const pc = new Piece(P, faces, Object.assign({ b, step, swap, X, Y }, extra || {}));
      out.push(pc); return pc;
    };
    // One pixel of settlement over the middle of a ridge. Split both roof
    // slabs at the same places. Their thickness still covers the attic.
    const emit = (planes, faces, extra) => {
      const axis = b.gableFront ? 1 : 0;
      if (extra?.roof && step === b.nf + 1 && b.sag && !lod &&
          !b.mergedL && !b.mergedR && b.roofType !== 'hip' &&
          planes.some(p => p[4] === 'nb') && !planes.some(p => p[4] === 'hxn' || p[4] === 'hyn')) {
        const span = axis ? Yt : W;
        const plane = (d,v) => [axis ? 0 : d, axis ? d : 0, 0, d*v, 'join'];
        const a = Math.round(span*.29), c = span-a;
        pushPiece([...planes, plane(1,a)],faces,extra);
        pushPiece([...planes.map(([x,y,z,k,id])=>[x,y,z,k-z,id]),plane(-1,a),plane(1,c)],faces,{...extra,sunk:true});
        return pushPiece([...planes,plane(-1,c)],faces,extra);
      }
      return pushPiece(planes, faces, extra);
    };
    // --- floors ---
    let z = 0, jf = 0;
    b.floorBoxes = [];
    for (let i = 0; i < b.nf; i++) {
      const h = i === 0 ? b.gh + (b.knee | 0) : b.fh;
      // Dedicated facades are flush. Preserve the street's jetty values
      // because they also locate the incoming materials, even before OCR.
      if (!b.tag) {
        if (i === 1) jf += b.jetty;
        if (i === 2) jf += b.jetty2;
      }
      const box = [0, 0, z, W, D + jf, z + h];
      b.floorBoxes.push(box);
      step = 1 + i;
      const front = wallTex(b, i, 2 * W, h, CL('py'), 'front', lod, r);
      const side = wallTex(b, i, 2 * (D + jf), h, CL('px'), 'side', lod, r);
      const walls = boxPlanes(...box);
      // Keep party walls and plinth locked. Lean the free edge 0.5 world units (1px).
      if (b.tilt && !b.party?.px && !lod && !b.mergedR && !b.overAlley) {
        walls[0][2] = -0.5/H; walls[0][3] = W;
      }
      emit(walls, { py: { t: 'wall', tex: front, u0: 0, z0: z }, px: { t: 'wall', tex: side, u0: D + jf, z0: z }, pz: { t: 'flat', mat: 'stone' } }, { bx: box });
      // plinth ledge on the ground floor
      if (i === 0) {
        const pl = [-0.5 * 0, 0, 0, W, D + 0.5, 2];
        step = 1;
        emit(boxPlanes(...pl), { py: { t: 'mat', mat: 'stone', off: -1 }, px: { t: 'mat', mat: 'stone', off: -1 }, pz: { t: 'mat', mat: 'stone' } });
      }
      // jetty beam: dark band under the overhang
      z += h;
    }
    const top = b.floorBoxes[b.nf - 1];
    const Yt = top[4], Ze = H;
    step = b.nf + 1;

    // --- roof ---
    const k = b.k, ov = 0.5, ob = 0.5;
    const roofTexFor = (len, rowsN, cls, glass) => roofTex(b, len, rowsN, cls, lod, r, glass);
    if (b.roofType === 'hip') {
      // hipped roof: one convex solid, all four edges are eaves; shallower on single-storey buildings
      const kh = b.k, zt = Ze + 2, x0 = -ov, x1 = W + ov, y0 = -ov, y1 = Yt + ov;
      const rowsY = Math.ceil((Yt / 2 + ov) * (2 + kh)) + 2, rowsX = Math.ceil((W / 2 + ov) * (2 + kh)) + 2;
      const tY = roofTexFor(2 * (x1 - x0) + 4, rowsY, CL('sy'), b.feat.glass), tX = roofTexFor(2 * (y1 - y0) + 4, rowsX, CL('sx'), null);
      emit([[0, kh, 1, zt + kh * Yt, 'sy'], [0, -kh, 1, zt, 'syn'], [kh, 0, 1, zt + kh * W, 'sx'], [-kh, 0, 1, zt, 'sxn'], [1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [0, 0, -1, -(Ze - kh * ov), 'nz']],
        { sy: { t: 'roof', tex: tY, axis: 'x', ridge: Yt / 2, k: kh, x0 }, sx: { t: 'roof', tex: tX, axis: 'y', ridge: W / 2, k: kh, y0: y1 }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
      b.ridgeZ = zt + kh * Math.min(W, Yt) / 2; b.ridge = { axis: W >= Yt ? 'x' : 'y', c: W >= Yt ? Yt / 2 : W / 2 };
      b.gableFront = false;
    } else if (b.gableFront) {
      // ridge along y; slopes face +x (visible) and -x; gable triangle on the +y front
      const xc = W / 2, zr = Ze + k * W / 2, half = W / 2;
      const rows = Math.ceil((half + ov) * (2 + k)) + 2;
      const ylo = 0, yhi = Yt + ob;
      const glass = b.feat.glass;
      const tx = roofTexFor(2 * (yhi - ylo) + 4, rows, CL('sx'), glass);
            // slope facing +x
      const sx = [[k, 0, 1, zr + k * xc + 2, 'sx'], [-k, 0, -1, -(zr + k * xc + 2 - 2), 'nb'], [-1, 0, 0, -xc, 'nx'], [1, 0, 0, W + ov, 'px'], [0, 1, 0, yhi, 'py'], [0, -1, 0, -(ylo - ob), 'ny']];
      const sxn = [[-k, 0, 1, zr - k * xc + 2, 'sxn'], [k, 0, -1, -(zr - k * xc + 2 - 2), 'nb'], [1, 0, 0, xc, 'xm'], [-1, 0, 0, ov, 'nx'], [0, 1, 0, yhi, 'py'], [0, -1, 0, -(ylo - ob), 'ny']];
      const roofFaces = { sx: { t: 'roof', tex: tx, axis: 'y', eave: W + ov, ridge: xc, k, y0: yhi }, px: { t: 'mat', mat: b.roofMat, off: -1 }, py: { t: 'fascia', mat: 'wood' }, hy: { t: 'roof', tex: tx, axis: 'y', eave: W + ov, ridge: xc, k, y0: yhi } };
      // gable wall (attic prism)
      const gt = gableTex(b, 2 * W, Math.ceil(k * W / 2) + 1, CL('py'), lod, r);
      const attic = [[0, 1, 0, Yt, 'py'], [0, -1, 0, 0, 'ny'], [0, 0, -1, -Ze, 'nz'], [k, 0, 1, Ze + k * W, 'a1'], [-k, 0, 1, Ze, 'a2']];
      if (b.halfHip) {
        // half-hip: clip the gable apex with a plane sloping toward the street
        const zc = Ze + k * W / 2 * 0.62, kh = 3;
        const cut = [0, kh, 1, zc + kh * (Yt + ob), 'hy'];
        sx.push(cut); sxn.push(cut); attic.push([0, kh, 1, zc + kh * Yt, 'a3']);
        const cap = [[k, 0, 1, zr + k * xc + 2, 'hx'], [-k, 0, 1, zr - k * xc + 2, 'hxn'], [0, kh, 1, zc + kh * (Yt + ob) + 0.0, 'hy'], [0, -kh, -1, -(zc + kh * (Yt + ob) - 3), 'nb'], [0, 1, 0, Yt + ob, 'py'], [0, 0, -1, -(Ze), 'nz'], [0, -1, 0, -(Yt - 4), 'ny']];
        emit(cap, { hy: { t: 'hip', tex: hipTex(b, 2 * W + 4, 24, CL('py'), lod), x0: -ov, kh, zc, yc: Yt + ob }, py: { t: 'fascia', mat: 'wood' }, hx: roofFaces.sx }, { roof: true });
      }
      emit(attic, { py: { t: 'wall', tex: gt, u0: 0, z0: Ze } }, { roof: true });
      emit(sx, roofFaces, { roof: true });
      emit(sxn, { px: { t: 'mat', mat: b.roofMat, off: -1 }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
      b.ridgeZ = zr; b.ridge = { axis: 'y', c: xc };
    } else {
      // ridge along x; slopes face +y (visible, lit) and -y; gables on the sides
      const yc = Yt / 2, zr = Ze + k * Yt / 2;
      const rows = Math.ceil((Yt / 2 + ov) * (2 + k)) + 2;
      const xlo = b.mergedL ? 0 : -ob, xhi = b.mergedR ? W : W + ob;
      const tx = roofTexFor(2 * (xhi - xlo) + 4, rows, CL('sy'), b.feat.glass);
      const sy = [[0, k, 1, zr + k * yc + 2, 'sy'], [0, -k, -1, -(zr + k * yc + 2 - 2), 'nb'], [0, -1, 0, -yc, 'ny'], [0, 1, 0, Yt + ov, 'py'], [1, 0, 0, xhi, 'px'], [-1, 0, 0, -xlo, 'nx']];
      const syn = [[0, -k, 1, zr - k * yc + 2, 'syn'], [0, k, -1, -(zr - k * yc + 2 - 2), 'nb'], [0, 1, 0, yc, 'ym'], [0, -1, 0, ov, 'ny'], [1, 0, 0, xhi, 'px'], [-1, 0, 0, -xlo, 'nx']];
      const gt = gableTex(b, 2 * Yt, Math.ceil(k * Yt / 2) + 1, CL('px'), lod, r);
      const attic = [[1, 0, 0, W, 'px'], [-1, 0, 0, 0, 'nx'], [0, 0, -1, -Ze, 'nz'], [0, k, 1, Ze + k * Yt, 'a1'], [0, -k, 1, Ze, 'a2']];
      if (b.halfHip && !b.mergedR) {
        const zc = Ze + k * Yt / 2 * 0.62, kh = 3;
        const cut = [kh, 0, 1, zc + kh * (W + ob), 'hx'];
        sy.push(cut); syn.push(cut); attic.push([kh, 0, 1, zc + kh * W, 'a3']);
        const cap = [[0, k, 1, zr + k * yc + 2, 'hy'], [0, -k, 1, zr - k * yc + 2, 'hyn'], [kh, 0, 1, zc + kh * (W + ob), 'hx'], [-kh, 0, -1, -(zc + kh * (W + ob) - 3), 'nb'], [1, 0, 0, W + ob, 'px'], [0, 0, -1, -Ze, 'nz'], [-1, 0, 0, -(W - 4), 'nx']];
        emit(cap, { hx: { t: 'hip', tex: hipTex(b, 2 * Yt + 4, 24, CL('px'), lod), kh, zc, xc: W + ob }, px: { t: 'fascia', mat: 'wood' }, hy: { t: 'roof', tex: tx, axis: 'x', eave: Yt + ov, ridge: yc, k, x0: xlo } }, { roof: true });
      }
      emit(attic, { px: { t: 'wall', tex: gt, u0: Yt, z0: Ze } }, { roof: true });
      emit(sy, { sy: { t: 'roof', tex: tx, axis: 'x', eave: Yt + ov, ridge: yc, k, x0: xlo }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
      emit(syn, { px: { t: 'fascia', mat: 'wood' } }, { roof: true });
      b.ridgeZ = zr; b.ridge = { axis: 'x', c: yc };
    }

    // --- chimneys ---
    step = b.nf + 2;
    b.smoke = [];
    for (let c = 0; c < b.chim.n; c++) {
      const s = b.chim.big && b.si > 0 ? 2 : 1.5;
      let cx, cy;
      if (b.gableFront) { cx = b.chim.side > 0 ? W - 1.5 - s : 1.5; cy = 1 + b.chim.pos * Math.max(0, Yt - 3 - s); }
      else { cx = 1 + b.chim.pos * Math.max(0, W - 2 - s); cy = Yt / 2 - s / 2; }
      cx = Math.round(cx * 2) / 2; cy = Math.round(cy * 2) / 2;
      const ztop = Math.round(b.ridgeZ + (b.chim.big ? 4 : 2));
      const mat = b.roofMat === 'slate' ? 'brick' : 'stone';
      emit(boxPlanes(cx, cy, Ze - 2, cx + s, cy + s, ztop), { px: { t: 'mat', mat, pat: 'brick', u0: cy + s, z0: Ze }, py: { t: 'mat', mat, pat: 'brick', u0: cx, z0: Ze }, pz: { t: 'mat', mat: 'ink', off: 0 } }, { chim: true });
      emit(boxPlanes(cx - 0.5, cy - 0.5, ztop - 2, cx + s + 0.5, cy + s + 0.5, ztop), { px: { t: 'mat', mat: 'stone', off: -1 }, py: { t: 'mat', mat: 'stone', off: -1 }, pz: { t: 'mat', mat: 'stone', off: -2 } }, { chim: true });
      b.smoke.push(toWorld(cx + s / 2, cy + s / 2, ztop));
    }

    // --- dormers on the visible slope: gable-fronted body + two thin roof slabs ---
    step = b.nf + 2;
    const dk = 3, dw = 3;
    for (let i = 0; i < b.dormers; i++) {
      const t = b.dormers === 1 ? 0.5 : (i + 0.5) / b.dormers;
      const along = b.gableFront ? Yt : W;
      const a0 = Math.round((1 + t * (along - 2)) * 2) / 2 - dw / 2;
      if (b.chim.n && Math.abs(a0 + dw / 2 - (b.gableFront ? 1 + b.chim.pos * Math.max(0, Yt - 5) + 1 : 1 + b.chim.pos * Math.max(0, W - 4) + 1)) < 3) continue;
      const zb = Ze + 1 + (b.roofType === 'hip' ? 3 : k), zt = zb + 7, dc = a0 + dw / 2, dzr = zt + dk * dw / 2;
      if (b.gableFront) {
        // slope faces +x: dormer front at x = W - 1
        const xf = W - 1, back = W / 2;
        const ft = gableDormerTex(b, 2 * dw, zt - zb + Math.ceil(dk * dw / 2), CL('px'), lod);
        emit([[1, 0, 0, xf, 'px'], [-1, 0, 0, -back, 'nx'], [0, 1, 0, a0 + dw, 'py'], [0, -1, 0, -a0, 'ny'], [0, 0, -1, -(zb - 6), 'nz'], [0, dk, 1, dzr + dk * dc, 'a1'], [0, -dk, 1, dzr - dk * dc, 'a2']],
          { px: { t: 'wall', tex: ft, u0: a0 + dw, z0: zb }, py: { t: 'mat', mat: b.wall2 || b.wall, off: 0 } }, { roof: true });
        emit([[0, dk, 1, dzr + 1 + dk * dc, 'sy'], [0, -dk, -1, -(dzr + 1 + dk * dc - 2), 'nb'], [0, -1, 0, -dc, 'ny'], [0, 1, 0, a0 + dw + 0.5, 'py'], [1, 0, 0, xf + 0.5, 'px'], [-1, 0, 0, -back, 'nx']],
          { sy: { t: 'mat', mat: b.roofMat, off: 0, pat: 'rows' }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
        emit([[0, -dk, 1, dzr + 1 - dk * dc, 'syn'], [0, dk, -1, -(dzr + 1 - dk * dc - 2), 'nb'], [0, 1, 0, dc, 'ym'], [0, -1, 0, -(a0 - 0.5), 'ny'], [1, 0, 0, xf + 0.5, 'px'], [-1, 0, 0, -back, 'nx']],
          { px: { t: 'fascia', mat: 'wood' } }, { roof: true });
      } else {
        const yf = Yt - 1, back = Yt / 2;
        const ft = gableDormerTex(b, 2 * dw, zt - zb + Math.ceil(dk * dw / 2), CL('py'), lod);
        emit([[0, 1, 0, yf, 'py'], [0, -1, 0, -back, 'ny'], [1, 0, 0, a0 + dw, 'px'], [-1, 0, 0, -a0, 'nx'], [0, 0, -1, -(zb - 6), 'nz'], [dk, 0, 1, dzr + dk * dc, 'a1'], [-dk, 0, 1, dzr - dk * dc, 'a2']],
          { py: { t: 'wall', tex: ft, u0: a0, z0: zb }, px: { t: 'mat', mat: b.wall2 || b.wall, off: 0 } }, { roof: true });
        emit([[dk, 0, 1, dzr + 1 + dk * dc, 'sx'], [-dk, 0, -1, -(dzr + 1 + dk * dc - 2), 'nb'], [-1, 0, 0, -dc, 'nx'], [1, 0, 0, a0 + dw + 0.5, 'px'], [0, 1, 0, yf + 0.5, 'py'], [0, -1, 0, -back, 'ny']],
          { sx: { t: 'mat', mat: b.roofMat, off: -1, pat: 'rows' }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
        emit([[-dk, 0, 1, dzr + 1 - dk * dc, 'sxn'], [dk, 0, -1, -(dzr + 1 - dk * dc - 2), 'nb'], [1, 0, 0, dc, 'xm'], [-1, 0, 0, -(a0 - 0.5), 'nx'], [0, 1, 0, yf + 0.5, 'py'], [0, -1, 0, -back, 'ny']],
          { py: { t: 'fascia', mat: 'wood' } }, { roof: true });
      }
    }

    // --- hanging sign anchor (businesses only; drawn as a small sprite, rule 7/12: signs stay small)
    if (b.biz && KINDS[b.kind].icon) {
      const plan = b.plans && b.plans['front' + 2 * W], doorU = plan ? (plan.bays[plan.door].a + plan.bays[plan.door].z) / 2 : W;
      const sxl = Math.min(W - 1, Math.max(1, doorU / 2 + (doorU / 2 > W / 2 ? -2.5 : 2.5)));
      b.sign = { at: toWorld(sxl, D + (b.jetty ? 1 : 0) + 1.6, b.gh + 1), icon: KINDS[b.kind].icon, swap };
    }
    // Sunshade cut from cloth, then folded round both facades at a crossing.
    if (lod === 0 && (b.biz || b.corner) && !b.feat.forge && !b.feat.tower) {
      step = b.nf + 3;
      const cloth = b.kind === 'book' ? 'green' : b.kind === 'photo' ? 'blue' : 'red';
      function canopy(turn) {
        const width = turn ? D : W, start = turn ? W : D;
        const over = turn ? 0 : b.corner ? 2 : 0;
        for (let a = 0, n = 0; a < width+over; a += 2, n++) {
          const hi = Math.min(width+over,a+2);
          const pl = boxPlanes(a,start,12,hi,start+2,18);
          pl.push([0,1,1,start+17,'pz'],[0,-1,-1,-start-15,'nz']);
          const face = {t:'mat',mat:n%2 ? 'cream' : cloth,off:0};
          if (turn) for (const q of pl) [q[0],q[1]] = [q[1],q[0]];
          emit(pl,{pz:face,px:face,py:face},{awning:true});
        }
      }
      canopy(false); if (b.corner) canopy(true);
    }
    // --- kind features ---
    step = b.nf + 3;
    feature(b, emit, { W, D, H, Yt, Ze, k, lod, r, CL });
    if (b.tag) tagFeatures(b, emit);
    b.steps = step + 1;
    return out;
  }

  // kind-specific parts (canonical space)
  function feature(b, emit, g) {
    const { W, Yt, Ze, k, lod, CL } = g;
    const f = b.feat;
    if (f.oriel) {
      const ow = f.oriel.w, ox = Math.round((1 + f.oriel.pos * (W - 2 - ow)) * 2) / 2;
      const fb = b.floorBoxes[1] || b.floorBoxes[0];
      const z0 = fb[2] + 1, z1 = fb[2] + (f.oriel.floors === 2 && b.floorBoxes[2] ? b.fh * 2 : b.fh) - 1;
      const y0 = fb[4], y1 = y0 + 2;
      const t1 = orielTex(b, 2 * ow, z1 - z0, CL('py'), lod), t2 = orielTex(b, 4, z1 - z0, CL('px'), lod);
      emit(boxPlanes(ox, y0 - 1, z0, ox + ow, y1, z1), { py: { t: 'wall', tex: t1, u0: ox, z0 }, px: { t: 'wall', tex: t2, u0: y1, z0 }, pz: { t: 'mat', mat: 'stone' } }, { feat: 1 });
      emit(boxPlanes(ox + 0.5, y0 - 1, z0 - 3, ox + ow - 0.5, y1 - 1, z0), { py: { t: 'mat', mat: 'stone', off: 0 }, px: { t: 'mat', mat: 'stone', off: -1 } }, { feat: 1 });
      // little roof: pyramid / hip
      const cx = ox + ow / 2, kk = 4, zt = z1 + kk * ow / 2;
      emit([[kk, 0, 1, zt + kk * cx, 'sx'], [-kk, 0, 1, zt - kk * cx, 'sxn'], [0, kk, 1, zt + kk * (y1 - 1.5 + 0.0) - kk * 0.0 + 0, 'sy'], [0, -kk, 1, zt - kk * (y0 - 1), 'syn'], [0, 0, -1, -z1, 'nz'], [1, 0, 0, ox + ow + 0.5, 'px'], [-1, 0, 0, -(ox - 0.5), 'nx'], [0, 1, 0, y1 + 0.5, 'py']],
        { sx: { t: 'mat', mat: b.roofMat, off: -1, pat: 'rows' }, sy: { t: 'mat', mat: b.roofMat, off: 0, pat: 'rows' }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'fascia', mat: 'wood' } }, { feat: 1 });
    }
    if (f.hoist) {
      // hoist beam out of the gable apex + pulley
      if (b.gableFront) {
        const xc = W / 2, zb = Math.round(Ze + k * W / 2 - 6);
        emit(boxPlanes(xc - 0.5, Yt - 1, zb, xc + 0.5, Yt + 2.5, zb + 2), { py: { t: 'mat', mat: 'wood', off: 0 }, px: { t: 'mat', mat: 'wood', off: 0 }, pz: { t: 'mat', mat: 'wood', off: 0 } }, { feat: 1 });
        b.rope = [W / 2, Yt + 2, zb, 10];
      } else {
        // cross gable (Zwerchhaus) carrying the loading doors
        const cw = 4, cx0 = Math.round((W / 2 - cw / 2) * 2) / 2, yf = Yt, zt = Ze + 10, kk = 3, zr = zt + kk * cw / 2, cc = cx0 + cw / 2;
        const tt = hoistTex(b, 2 * cw, 10 + Math.ceil(kk * cw / 2), CL('py'), lod);
        emit([[1, 0, 0, cx0 + cw, 'px'], [-1, 0, 0, -cx0, 'nx'], [0, 1, 0, yf, 'py'], [0, -1, 0, -(Yt / 2), 'ny'], [0, 0, -1, -(Ze - 4), 'nz'], [kk, 0, 1, zr + kk * cc, 'a1'], [-kk, 0, 1, zr - kk * cc, 'a2']],
          { py: { t: 'wall', tex: tt, u0: cx0, z0: Ze }, px: { t: 'mat', mat: b.wall, off: 0 } }, { roof: true });
        emit([[kk, 0, 1, zr + kk * cc + 2, 'sx'], [-kk, 0, 1, zr - kk * cc + 2, 'sxn'], [-kk, 0, -1, -(zr + kk * cc + 2 - 3), 'nb'], [kk, 0, -1, -(zr - kk * cc + 2 - 3), 'nb'], [0, 1, 0, yf + 1, 'py'], [0, -1, 0, -(Yt / 2), 'ny']],
          { sx: { t: 'mat', mat: b.roofMat, off: -1, pat: 'rows' }, py: { t: 'fascia', mat: 'wood' } }, { roof: true });
        emit(boxPlanes(cc - 0.5, yf - 1, zr - 4, cc + 0.5, yf + 2.5, zr - 2), { py: { t: 'mat', mat: 'wood', off: 0 }, px: { t: 'mat', mat: 'wood', off: 0 }, pz: { t: 'mat', mat: 'wood', off: 0 } }, { feat: 1 });
        b.rope = [cc, yf + 2, zr - 4, 10];
      }
    }
    if (b.lean && !(b.party && b.party.px)) {
      // lean-to shed on the open side with a single slope
      const side = 'side';
      if (side === 'side') {
        const x0 = W, x1 = W + 4, y0 = Math.max(1, Math.min(Yt, b.d) - 6), y1 = Math.min(Yt, b.d) - 1, zt = Math.min(b.gh + 2, 15), kk = 1;
        emit(boxPlanes(x0, y0, 0, x1 - 0.5, y1, zt - 5), { px: { t: 'wall', tex: shedTex(b, 2 * (y1 - y0), zt - 5, CL('px'), lod), u0: y1, z0: 0 }, py: { t: 'wall', tex: shedTex(b, 8, zt - 5, CL('py'), lod, true), u0: x0, z0: 0 } }, { feat: 1 });
        emit([[kk, 0, 1, zt + kk * x0, 'sx'], [-kk, 0, -1, -(zt + kk * x0 - 2), 'nb'], [1, 0, 0, x1, 'px'], [-1, 0, 0, -(x0 - 1), 'nx'], [0, 1, 0, y1 + 0.5, 'py'], [0, -1, 0, -(y0 - 0.5), 'ny']],
          { sx: { t: 'mat', mat: b.roofMat === 'slate' ? 'slate' : 'tile2', off: -1, pat: 'rows' }, py: { t: 'fascia', mat: 'wood' }, px: { t: 'fascia', mat: 'wood' } }, { feat: 1 });
      } else {
        const y0 = Yt, y1 = Yt + 3, x0 = 1, x1 = Math.min(W - 1, 7), zt = 11, kk = 2;
        emit(boxPlanes(x0, y0, 0, x1, y1 - 0.5, zt - 5), { py: { t: 'wall', tex: shedTex(b, 2 * (x1 - x0), zt - 5, CL('py'), lod, true), u0: x0, z0: 0 }, px: { t: 'wall', tex: shedTex(b, 6, zt - 5, CL('px'), lod), u0: y1 - 0.5, z0: 0 } }, { feat: 1 });
        emit([[0, kk, 1, zt + kk * y0, 'sy'], [0, -kk, -1, -(zt + kk * y0 - 2), 'nb'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [1, 0, 0, x1 + 0.5, 'px'], [-1, 0, 0, -(x0 - 0.5), 'nx']],
          { sy: { t: 'mat', mat: 'tile2', off: 0, pat: 'rows' }, py: { t: 'fascia', mat: 'wood' }, px: { t: 'fascia', mat: 'wood' } }, { feat: 1 });
      }
    }
    if (f.stack) {
      // tall external stone stack against the side wall (through the roof if the side is shared)
      const sw = f.stack.w, open = !(b.party && b.party.px);
      const sy0 = Math.round((1 + f.stack.pos * Math.max(0, Yt - 3 - sw)) * 2) / 2;
      const sx0 = open ? W : Math.round((W / 2 + 0.5) * 2) / 2;
      const ztop = Math.round(b.ridgeZ + 5 + 4*b.weather);
      emit(boxPlanes(sx0, sy0, open ? 0 : Ze - 2, sx0 + sw, sy0 + sw, ztop), { px: { t: 'mat', mat: 'stone', pat: 'brick', z0: 0 }, py: { t: 'mat', mat: 'stone', pat: 'brick', z0: 0 }, pz: { t: 'mat', mat: 'ink', off: 0 } }, { feat: 1, chim: true });
      emit(boxPlanes(sx0 - 0.5, sy0 - 0.5, ztop - 2, sx0 + sw + 0.5, sy0 + sw + 0.5, ztop), { px: { t: 'mat', mat: 'stone', off: -1 }, py: { t: 'mat', mat: 'stone', off: -1 }, pz: { t: 'mat', mat: 'stone', off: -2 } }, { feat: 1, chim: true });
      // Small workshops alternate an open flue and a narrow terracotta chimney pot.
      const pot=b.si===0 && b.weather<.5 ? 4 : 0;
      if(pot){
        const face={t:'mat',mat:'tile2'};
        emit(boxPlanes(sx0+.5,sy0+.5,ztop,sx0+sw-.5,sy0+sw-.5,ztop+pot),
          {px:face,py:face,pz:{t:'mat',mat:'ink'}},{feat:1,chim:true});
      }
      b.smoke.push(b.toWorld(sx0 + sw / 2, sy0 + sw / 2, ztop+pot));
      b.smokeDark = true;
    }
    if (f.tower) {
      const tw = f.tower === 'rider' ? 2 : f.tower === 'corner' ? 4 : 4;
      let tx0, ty0, tz0, tz1;
      if (f.tower === 'rider') {
        tx0 = b.gableFront ? W / 2 - 1 : Math.round((W / 2 - 1) * 2) / 2; ty0 = b.gableFront ? Math.round(Yt * 0.4) : Yt / 2 - 1;
        tz0 = Math.round(b.ridgeZ - 5); tz1 = Math.round(b.ridgeZ + 6);
      } else if (f.tower === 'corner') {
        tx0 = f.towerPos ? W - tw + 1 : -1; ty0 = Yt - tw + 1; tz0 = 0; tz1 = Ze + b.fh + 2;
      } else { tx0 = Math.round((W / 2 - tw / 2) * 2) / 2; ty0 = Yt - tw + 1.5; tz0 = 0; tz1 = Ze + b.fh * 2 - 2; }
      const th = tz1 - tz0;
      const t1 = towerTex(b, 2 * tw, th, CL('py'), lod, f.tower), t2 = towerTex(b, 2 * tw, th, CL('px'), lod, f.tower);
      emit(boxPlanes(tx0, ty0, tz0, tx0 + tw, ty0 + tw, tz1), { py: { t: 'wall', tex: t1, u0: tx0, z0: tz0 }, px: { t: 'wall', tex: t2, u0: ty0 + tw, z0: tz0 }, pz: { t: 'mat', mat: 'stone' } }, { feat: 1, tower: 1 });
      // cornice
      emit(boxPlanes(tx0 - 0.5, ty0 - 0.5, tz1, tx0 + tw + 0.5, ty0 + tw + 0.5, tz1 + 2), { py: { t: 'mat', mat: 'stone', off: 1 }, px: { t: 'mat', mat: 'stone', off: 0 }, pz: { t: 'mat', mat: 'stone', off: 0 } }, { feat: 1, tower: 1 });
      const kk = f.tower === 'rider' ? (f.spire === 'spire' ? 9 : 6) : f.spire==='spire' ? 8 : 4, cx = tx0 + tw / 2, cy = ty0 + tw / 2, half = tw / 2 + 0.5, zt = tz1 + 2 + kk * half;
      emit([[kk, 0, 1, zt + kk * cx, 'sx'], [-kk, 0, 1, zt - kk * cx, 'sxn'], [0, kk, 1, zt + kk * cy, 'sy'], [0, -kk, 1, zt - kk * cy, 'syn'], [0, 0, -1, -(tz1 + 2), 'nz']],
        { sx: { t: 'mat', mat: b.roofMat === 'slate' ? 'slate' : 'slate', off: -1, pat: 'rows' }, sy: { t: 'mat', mat: 'slate', off: 0, pat: 'rows' } }, { feat: 1, tower: 1 });
      if(b.si===0 && b.weather>.6){
        const metal={t:'mat',mat:'gold'}, faces={px:metal,py:metal,pz:metal};
        emit(boxPlanes(cx-.25,cy-.25,zt-2,cx+.25,cy+.25,zt+5),faces,{feat:1,tower:1});
        emit(boxPlanes(cx,cy-.25,zt+3,cx+2.5,cy+.25,zt+5),faces,{feat:1,tower:1});
      }
      b.vane = [cx, cy, zt];
    }
  }

  // Set the silhouette after street adaptation so it never changes a lot's
  // frontage or the shape of a neighbouring building.
  function tagLayout(b) {
    Object.assign(b, {
      mergedL: false,
      mergedR: false,
      lean: false,
      tilt: false,
      nf: 2,
      k: 3,
      knee: 0,
      roofType: 'gable',
      halfHip: false,
      gableFront: true,
      dormers: 0,
      timber: true,
      timberMat: 'wood',
      groundStone: true,
      sag: false,
      feat: {}
    });
    b.chim.n = 0;
    switch (b.tag) {
      case 'buildError':
        Object.assign(b, { gh: 28, nf: 1, k: 2, wall: 'stone', roofMat: 'tile', gableFront: false, feat: { forge: true } });
        break;
      case 'tutorial':
        Object.assign(b, {
          nf: 3,
          k: 5,
          roofMat: 'slate',
          wall2: 'cream',
          timberMat: 'oxblood',
          dormers: 2,
          feat: { oriel: { pos: 0.5, w: 5, floors: 2 } }
        });
        b.win.shut = 'green';
        break;
      case 'schedule':
        Object.assign(b, {
          wall2: 'rose',
          timberMat: 'oxblood',
          roofMat: 'tile',
          gableFront: false,
          feat: { tower: 'center', spire: 'spire' },
          dormers: 2
        });
        break;
      case 'inventory':
        Object.assign(b, { biz: false, corner: false, wall2: 'ochre', roofMat: 'tile2', timberStyle: 'x', feat: { hoist: true } });
        b.win.shut = 'green';
        break;
      case 'expenses':
        Object.assign(b, {
          corner: false,
          timber: false,
          groundStone: false,
          wall: 'pale',
          wall2: 'cream',
          roofMat: 'gold',
          roofType: 'hip',
          gableFront: false,
          biz: false
        });
        break;
      case 'palette':
        Object.assign(b, {
          corner: false,
          timberMat: 'painted',
          roofMat: 'glassRoof',
          wall2: 'sage',
          k: 3,
          groundStone: false,
          feat: { glass: { u: 0.5, w: 0.68, rows: 0.8 } },
          biz: false
        });
        break;
    }
  }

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
  const carrier = [
    '..hhh.........',
    '.hhhhh........',
    '.khssk...mmm..',
    '..sss...mkmmm.',
    '..bbb..mmm.mm.',
    '.sbbbsmmmmmm..',
    '..bbb..kmkkk..',
    '..ppp.........',
    '.p...p........',
    'ff...ff.......'
  ];
  const postman = [
    '..hhh........',
    '.hhhhh.......',
    '.khssk.......',
    '..sss.kkkkkkk',
    '..bbbkwwwwwk.',
    '.sbbbswkwkwk.',
    '..bbbkwwrwwk.',
    '..ppp.kkkkkk.',
    '.p...p.......',
    'ff...ff......'
  ];

  function tagFeatures(b, emit) {
    const W = b.w,
      D = b.d,
      H = heightOf(b),
      c = W / 2,
      d = D / 2;
    const ink = { ...SPRC, y: ['green', 3], r: ['tile', 3] };
    // The lanes are half as wide as the old streets, and residents walk down the middle.
    const out = b.scale ? 0.4 : 1;
    b.extras = [];
    function grid(x, y, z, rows, ax, bias = 6, map = ink) {
      const [u, v] = b.toWorld(x, y, z);
      b.extras.push({ type: 'grid', x: u, y: v, z, rows, ax, map, bias });
    }
    function sign(icon) {
      const rows = [
        'kkkkkkkgkkk',
        '..k.....k..',
        '.ooooooooo.',
        'okkkkkkkkko',
        ...icons[icon].map((row) => 'ok' + row.replaceAll('.', 'k') + 'ko'),
        '.ooooooooo.',
        '.....g.....'
      ];
      b.sign = null;
      grid(3, D + 2.5, 21, rows, 5, 10);
    }
    function carry(rows, coat, hat) {
      const x = c + 2,
        y = D + 4.5 * out;
      grid(x, y, 0, ['.kkkkkk.'], 3);
      grid(x, y, 0, rows, 3, 8, { ...ink, h: [hat, 2], b: [coat, 2] });
    }
    const mat = (m, off = 0, pat) => (typeof m === 'string' ? { t: 'mat', mat: m, off, pat } : m);
    const solid = (m, top = m) => ({ px: mat(m), py: mat(m), pz: mat(top) });
    function box(x, y, z, w, l, h, m, top = m) {
      emit(boxPlanes(x, y, z, x + w, y + l, z + h), solid(m, top));
    }
    function crown(x, y, z, w, h, m) {
      const k = h / w;
      emit(
        [
          [k, 0, 1, z + h + k * x, 'sx'],
          [-k, 0, 1, z + h - k * x, 'sxn'],
          [0, k, 1, z + h + k * y, 'sy'],
          [0, -k, 1, z + h - k * y, 'syn'],
          [0, 0, -1, -z, 'nz']
        ],
        { sx: mat(m, -1, 'rows'), sy: mat(m, 0, 'rows') }
      );
    }
    function flag(x, y, z) {
      grid(x, y, z, cloth, 1, 8);
    }
    function lamp(x, y, z, cap) {
      box(x - 2, y - 2, z - 6, 4, 4, 12, 'cream');
      for (const dx of [-2, 1.5]) for (const dy of [-2, 1.5]) box(x + dx, y + dy, z - 6, 0.5, 0.5, 12, 'wood');
      box(x - 2.5, y - 2.5, z + 5, 5, 5, 1, 'gold');
      crown(x, y, z + 6, 3, 9, cap);
      box(x - 0.3, y - 0.3, z + 14, 0.6, 0.6, 3, 'gold');
    }
    switch (b.tag) {
      case 'buildError': {
        // Paired fired-brick flues with stone belts above an open repair bay.
        for (const [x, z] of [
          [2.25, 65],
          [W - 2.25, 54]
        ]) {
          const y = d - 1;
          box(x - 1.5, y - 1.5, 28, 3, 3, z - 28, mat('tile2', 0, 'brick'), 'ink');
          for (const v of [z - 11, z - 4, z - 2]) box(x - 2, y - 2, v, 4, 4, 2, 'stone', 'ink');
          box(x - 1.5, y - 1.5, z, 3, 3, 2, 'tile', 'ink');
          b.smoke.push(b.toWorld(x, y, z + 2));
        }
        b.smokeDark = true;
        box(0, D, 11, W, 2, 2, 'wood', 'tile2');
        for (const x of [0, W - 1]) box(x, D + 0.75, 0, 1, 1, 12, 'wood');
        b.sign = null;
        grid(c, D + 1, 14, gear, 6, 10);
        carry(carrier, 'blue', 'red');
        break;
      }
      case 'tutorial':
        // A reading room with a two-storey projecting bay, books and a bell.
        lamp(c, 3, b.ridgeZ, 'tile2');
        for (const z of [28, 46]) {
          grid(c, D + 2.2, z, ['krrrrgwwwk', 'krbyggrbck', 'krbyggrbck', 'krbyggrbck', 'oooooooooo'], 5, 9);
        }
        sign('tutorial');
        break;
      case 'schedule': {
        const [x, y, z] = b.vane;
        box(x - 0.25, y - 0.25, z - 1, 0.5, 0.5, 9, 'wood');
        grid(x, y, z + 3, ['rrrrrrr..', 'rrrwwrrrr', 'rrrrrrr..', 'rrrrr....'], 0);
        grid(c, D + 1.8, H + 25, clock, 5, 13);
        b.sign = null;
        grid(
          c,
          D + 2,
          17,
          ['kkkkkkkkkkk', 'kwwwwwwwwwk', 'kkwwwwwwwkk', 'kwkkwwwkkwk', 'kwwwkrkwwwk', 'kwwwwrwwwwk', 'kkkkkkkkkkk'],
          5,
          10
        );
        carry(postman, 'red', 'blue');
        break;
      }
      case 'inventory': {
        // Exposed gable winch over double loading doors, with hanging cargo.
        b.sign = null;
        box(c - 1, D - 5, b.ridgeZ - 9, 2, 2, 19, 'wood', 'door');
        box(c - 1, D - 5, b.ridgeZ + 5, 2, 11, 2, 'wood', 'door');
        box(c - 0.5, D + 4.5, b.ridgeZ + 3, 1, 1, 4, 'gold');
        for (let k = 0; k < 7; k++) box(c - 0.5, D - 3 + k, b.ridgeZ - 8 + 2 * k, 1, 1.5, 3, 'wood');
        box(c - 0.25, D + 5, b.ridgeZ - 16, 0.5, 0.5, 20, 'wood');
        grid(c, D + 5, b.ridgeZ - 22, crate, 4, 10);
        for (let i = 0; i < 12; i++) box(c - 3 + i * 0.5, D, 1, 0.5, 0.6, 20, mat('wood', i % 2));
        for (const z of [2, 8, 18]) box(c - 3, D + 0.5, z, 6, 0.5, 1, 'painted');
        grid(W - 3.5, D + 3 * out, 0, pile, 8, 10);
        break;
      }
      case 'expenses': {
        // A stone exchange: raised portico and a gold roof lantern.
        for (let n = 0; n < 3; n++) box(0.5 + n * 0.5, D, 2 * n, W - 1 - n, (4 - n * 0.5) * out, 2, 'stone', 'pale');
        for (const x of [1, 4, W - 5, W - 2]) {
          box(x - 0.5, D + out, 6, 2, 2 * out, 2, 'stone');
          box(x, D + 1.5 * out, 8, 1, out, 16, 'pale');
          box(x - 0.5, D + out, 24, 2, 2 * out, 2, 'cream');
        }
        box(0, D, 26, W, 3.5 * out, 3, 'stone', 'gold');
        box(0, D, 29, W, 3 * out, 2, 'slate', 'slate');
        lamp(c, d, b.ridgeZ, 'gold');
        box(0, 0, 23, W + 0.5, D + 0.5, 1, 'stone', 'gold');
        box(0, 0, H - 3, W + 0.5, D + 0.5, 2, 'stone', 'cream');
        if (!b.party?.px)
          for (const y of [1, D - 2]) {
            box(W, y, 0, 0.5, 1.5, H - 2, mat('stone', 0, 'brick'));
            box(W, y - 0.5, 3, 1, 2.5, 2, 'stone');
            box(W, y - 0.5, 20, 1, 2.5, 2, 'stone');
          }
        box(c - 2, D + 2.8 * out, 27, 4, 1, 10, 'painted', 'gold');
        grid(c, D + 4 * out, 28, icons.expenses, 3, 12);
        grid(W - 4, D + 3 * out, 0, till, 8, 10);
        break;
      }
      case 'palette': {
        // North-light roof and a projecting stained-glass gallery.
        lamp(c, 3, b.ridgeZ, 'tile');
        flag(c, 3, b.ridgeZ + 17);
        box(1, D, 22, W - 2, 2, 2, 'wood', 'gold');
        box(1, D, 24, W - 2, 1.5, 14, 'painted');
        const cols = ['tile', 'gold', 'green', 'blue', 'tile'];
        for (let i = 0; i < 5; i++) {
          const x = 1 + ((W - 2) * i) / 5,
            w = (W - 2) / 5;
          box(x + 0.25, D + 1.5, 25, w - 0.5, 0.25, 12, { t: 'raw', col: C(cols[i], i === 3 ? 2 : 3) });
          box(x, D + 1.75, 29, w, 0.25, 1, 'painted');
          box(x, D + 1.75, 34, w, 0.25, 1, 'painted');
        }
        box(0.5, D, 38, W - 1, 2.5, 2, 'tile', 'tile2');
        box(1, D, 14, W - 2, 1.5, 2, 'tile', 'tile2');
        for (const x of [1, W - 2]) box(x, D + 0.5, 0, 1, 1, 14, 'wood');
        sign('palette');
        break;
      }
    }
  }

  // ---------------------------------------------------------------- face painters
  function shutCol(name) { return name === 'green' ? 'green' : name === 'blue' ? 'blue' : name === 'red' ? 'red' : 'wood'; }
  const MATX = { green: { r: 'green', l: 2, d: 1 }, blue: { r: 'blue', l: 1, d: 0 }, red: { r: 'red', l: 2, d: 1 } };
  Object.assign(MAT, MATX);

  function glassPix(tx, u, v, cls, lit, lod) {
    // window glass: dark navy with a highlight; em marks it for night lighting
    const dark = C('ink', 1), mid = C('ink', 2), hi = C('slate', 3);
    tx.raw(u, v, lit === 2 ? hi : lit === 1 ? mid : dark, lit === 2 ? mid : dark, 1);
  }
  function drawWindow(tx, u0, v0, w, h, b, cls, lod, wantBox, seedv) {
    if (lod >= 2) { for (let u = u0; u < u0 + Math.max(1, w - 1); u++) glassPix(tx, u, v0 + h - 2, cls, 0, lod); return; }
    if (lod === 1) { for (let v = v0 + h - 3; v < v0 + h - 1; v++) for (let u = u0; u < u0 + 2; u++) glassPix(tx, u, v, cls, 0, lod); return; }
    const frame = b.timberMat === 'painted' ? 'slate' : 'wood';
    for (let v = v0; v < v0 + h; v++) for (let u = u0; u < u0 + w; u++) glassPix(tx, u, v, cls, u === u0 && v === v0 + h - 1 ? 2 : 0, lod);
    if (w >= 4) { const mu = u0 + (w >> 1); for (let v = v0; v < v0 + h; v++) tx.put(mu, v, frame, 1); }
    if (b.win.cross) { const tv = v0 + h - 2; for (let u = u0; u < u0 + w; u++) tx.put(u, tv, frame, 1); }
    for (let u = u0 - (b.win.shut ? 0 : 0); u < u0 + w; u++) tx.put(u, v0 - 1, 'stone', 2); // sill
    if (b.win.shut) {
      const m = shutCol(b.win.shut);
      for (let v = v0; v < v0 + h; v++) { tx.put(u0 - 1, v, m, v === v0 + h - 1 ? 1 : 0); tx.put(u0 + w, v, m, -1); }
    }
    if (wantBox && b.win.box) {
      for (let u = u0 - 1; u <= u0 + w; u++) tx.put(u, v0 - 2, 'wood', 0);
      for (let u = u0 - 1; u <= u0 + w; u++) if (ihash(u, seedv, b.seed) < 0.55) tx.raw(u, v0 - 1, C('red', 3), C('red', 2)); else tx.raw(u, v0 - 1, C('leaf', 3), C('leaf', 2));
    }
  }
  function drawDoor(tx, u0, w, h, matName, arch) {
    const m = matName === 'door' ? 'door' : matName;
    for (let v = 0; v < h; v++) for (let u = u0; u < u0 + w; u++) {
      if (arch && v === h - 1 && (u === u0 || u === u0 + w - 1)) continue;
      const plank = (u - u0) % 2 === 1 ? -1 : 0;
      tx.put(u, v, m, v === h - 1 ? -1 : plank);
    }
    tx.put(u0 + w - 2, Math.floor(h / 2), 'gold', 1);
    // stone frame
    for (let v = 0; v <= h; v++) { tx.put(u0 - 1, v, 'stone', v === h ? 0 : 0); tx.put(u0 + w, v, 'stone', -1); }
    for (let u = u0 - 1; u <= u0 + w; u++) tx.put(u, h, 'stone', 0);
  }

  function plaster(tx, matName, lod, r, density) {
    const m = MAT[matName];
    tx.fill(m, 0);
    if (lod > 0) return;
    // Flaked plaster, contiguous islands under the timber rather than white noise.
    if (tx.w >= 14 && tx.h >= 12) {
      const x=r.int(2,tx.w-6), y=r.int(4,tx.h-4);
      for (const [dx,dy] of [[0,0],[1,0],[1,1],[2,0],[2,1],[3,1],[4,1],[2,2]]) tx.put(x+dx,y+dy,m,-1);
      tx.put(x+2,y-1,m,1);
    }
    const n = Math.floor(tx.w * tx.h * density);
    for (let i = 0; i < n; i++) tx.put(r.int(0, tx.w - 1), r.int(0, tx.h - 1), m, -1);
  }
  function ashlar(tx, lod, r, v0, v1) {
    // stone blocks: rows of 3 px, staggered joints, two tones
    for (let v = v0; v < v1; v++) for (let u = 0; u < tx.w; u++) {
      const row = Math.floor(v / 3), off = row % 2 ? 2 : 0;
      const joint = (v % 3 === 2) || (lod === 0 && (u + off) % 5 === 0);
      tx.put(u, v, 'stone', joint ? -1 : (ihash(row, Math.floor((u + off) / 5), 3) < 0.25 ? 1 : 0));
    }
  }

  // one bay plan per face width, shared by every floor so windows stack in columns
  function facadePlan(b, role, Wpx) {
    b.plans = b.plans || {};
    const key = role + Wpx; if (b.plans[key]) return b.plans[key];
    const r = rng(b.seed * 97 + (role === 'front' ? 1 : 2));
    const n = Math.max(1, Math.round(Wpx / r.pick([6, 7, 7, 8])));
    const posts = []; for (let i = 0; i <= n; i++) posts.push(Math.min(Wpx - 1, Math.round(i * (Wpx - 1) / n)));
    const pattern = role === 'front' ? r.wpick([['all', 6], ['ends', n >= 3 ? 2 : 0]]) : r.wpick([['alt0', 3], ['alt1', 3], ['mid', 2], ['all', 1]]);
    const bays = [];
    for (let i = 0; i < n; i++) {
      const a = posts[i], z = posts[i + 1], inner = z - a - 1;
      let win = inner >= b.win.w + 1;
      if (pattern === 'ends' && (i === 0 || i === n - 1)) win = false;
      if (pattern === 'alt0' && i % 2 === 1) win = false;
      if (pattern === 'alt1' && i % 2 === 0) win = false;
      if (pattern === 'mid' && n > 1 && i !== (n >> 1)) win = false;
      bays.push({ a, z, inner, win, cu: a + 1 + Math.floor((inner - b.win.w) / 2) });
    }
    return (b.plans[key] = { posts, bays, n, door: Math.min(n - 1, Math.floor(b.doorPos * n)) });
  }

  function wallTex(b, fi, Wpx, h, cls, role, lod, r) {
    const tx = new Tex(Wpx, h, cls, role === 'side' ? -1 : 1);
    const ground = fi === 0;
    const matName = ground ? (b.groundStone ? 'stone' : b.wall) : (b.wall2 || b.wall);
    const party = role === 'side' && b.party && b.party.px;
    if (ground && b.groundStone) ashlar(tx, lod, r, 0, h); else plaster(tx, matName, lod, r, 0.006);
    const timber = b.timber && !(ground && b.groundStone) && lod < 2;
    const tm = b.timberMat;
    const second = role === 'side' && b.corner && !party;
    const plan = facadePlan(b, second ? 'front' : role, Wpx);
    const ww = b.win.w, wh = Math.min(b.win.h, h - 6), wv = ground ? (b.nf===1 ? 7 : 5) : Math.max(3, Math.floor((h - wh) / 2));
    if (timber) {
      for (let u = 0; u < Wpx; u++) { tx.put(u, 0, tm, 0); tx.put(u, h - 1, tm, 0); }
      for (const p of plan.posts) for (let v = 0; v < h; v++) tx.put(p, v, tm, 0);
    }
    if (!lod && ground && b.nf===1) {
      tx.rect(0,h-5,Wpx,1,'wood',1);
      for(let u=1;u<Wpx;u+=4) tx.rect(u,h-4,1,3,'wood',1);
      tx.rect(0,1,Wpx,2,'stone',0);
      tx.rect(0,16,Wpx,1,'wood',0);
      for(let i=0;i<plan.n;i++){
        const bay=plan.bays[i];
        if (i===plan.door && role==='front') tx.rect(bay.a+1,17,bay.inner,1,'stone',1);
        else if(!party && i%2===0) tx.rect(bay.a+2,h-10,Math.max(2,bay.inner-2),2,'wood',0);
      }
    }
    if (party) { if (timber && lod === 0) for (let i = 0; i < plan.n; i++) if (i % 2 === 0) brace(tx, plan.bays[i].a, plan.bays[i].z, h, tm, b.timberStyle, i); return tx; }
    if (ground && role === 'front' && b.feat.forge && lod < 2) {
      // open forge: a wide arch across two bays, dark inside, hearth glow (emissive, flickers at night)
      const i0 = plan.n > 2 ? (plan.door === 0 ? 1 : 0) : 0, i1 = Math.min(plan.n - 1, i0 + 1);
      const u0 = plan.bays[i0].a + 1, u1 = plan.bays[i1].z - 1, ah = Math.min(h - 3, 10);
      for (let v = 0; v < ah; v++) for (let u = u0; u < u1; u++) {
        const cut = v >= ah - 2 && (u - u0 < ah - v - (ah - 3) || u1 - 1 - u < ah - v - (ah - 3));
        if (cut) continue;
        tx.raw(u, v, C('ink', 0), C('ink', 0));
      }
      for (let u = u0 - 1; u <= u1; u++) tx.put(u, ah, 'stone', 1);
      const hu = u0 + 1;
      for (let u = hu; u < hu + 4 && u < u1; u++) { tx.raw(u, 0, C('stone', 1), C('stone', 1)); tx.raw(u, 1, C('glow', 1), C('glow', 1), 3); tx.raw(u, 2, C('glow', 2), C('glow', 2), 3); }
      tx.raw(hu + 1, 3, C('glow', 3), C('glow', 3), 3); tx.raw(hu + 2, 3, C('glow', 2), C('glow', 2), 3);
      if (u1 - u0 >= 8) { for (let u = u1 - 4; u < u1 - 1; u++) tx.raw(u, 3, C('slate', 3), C('slate', 2)); tx.raw(u1 - 3, 2, C('slate', 2), C('slate', 1)); tx.raw(u1 - 3, 1, C('slate', 1), C('slate', 1)); }
      plan.forge = [i0, i1];
    }
    for (let i = 0; i < plan.n; i++) {
      const bay = plan.bays[i], { a, z, inner, cu } = bay;
      if (ground && role === 'front' && plan.forge && i >= plan.forge[0] && i <= plan.forge[1]) continue;
      if (ground && (role === 'front' || second)) {
        if (i === plan.door) { const dw = inner >= 6 ? 5 : 4; drawDoor(tx, a + 1 + Math.floor((inner - dw) / 2), dw, Math.min(14, h - 4), b.doorMat, ihash(b.seed, 3) < 0.45); continue; }
        if (b.biz && lod === 0) { // shop window between the posts
          const sw = Math.max(3, inner), su = a + 1 + Math.floor((inner - sw) / 2);
          for (let v = 3; v < 13; v++) for (let u = su; u < su + sw; u++) glassPix(tx, u, v, cls, v === 12 && u === su ? 2 : 0, lod);
          for (let u = su - 1; u <= su + sw; u++) { tx.put(u, 2, 'wood', 0); tx.put(u, 13, 'wood', 0); }
          for (let u = su + 2; u < su + sw - 1; u += 3) for (let v = 3; v < 13; v++) tx.put(u, v, 'wood', 0);
          for (let p=0;p<sw;p++) {
            const col = b.kind === 'book' ? C(['red','ochre','green'][p%3],2) : C('sky',p%3);
            tx.raw(su+p,3,col,col);
            if (b.kind==='book' && p%2) tx.raw(su+p,4,col,col);
          }
          continue;
        }
      }
      if (!bay.win) { if (timber && lod === 0 && !(ground && role === 'front')) brace(tx, a, z, h, tm, b.timberStyle, i); continue; }
      if (ground && role === 'side' && b.groundStone && i % 2) continue;
      drawWindow(tx, cu, wv, ww, wh, b, cls, lod, role === 'front' && fi === 1 && i % 2 === 0, i);
      if (timber && lod === 0) {
        // rails at sill and lintel height, and a small cross in the parapet panel (Franconian framing)
        for (let u = a + 1; u < z; u++) { if (u >= cu - (b.win.shut ? 1 : 0) && u < cu + ww + (b.win.shut ? 1 : 0)) continue; tx.put(u, wv - 1, tm, 0); tx.put(u, wv + wh, tm, 0); }
        if ((b.timberStyle === 'x' || b.timberStyle === 'mixed') && wv >= 4 && inner >= 4) {
          for (let d = 0; d < wv - 2; d++) { tx.put(a + 1 + d, 1 + d, tm, 0); tx.put(z - 1 - d, 1 + d, tm, 0); }
        }
      }
    }
    return tx;
  }
  // Timber braces follow the real 3D slope (rise 1.5 rows per column in face space, ~51 deg) and are
  // stepped against the face's 2:1 base stair, so on screen one direction is an exact 45 deg line and
  // the other an exact 1:2 line - never a broken 1-2-1 run.
  function braceLine(tx, Ua, Va, dir, cols, tm) {
    const sg = tx.sg, s = dir * sg > 0 ? 1 : 2;
    const rel0 = sg * stair(Ua) - Va;
    for (let c = 0; c <= cols; c++) {
      const U = Ua + dir * c, rel = rel0 - s * c;
      for (let k = 0; k < s; k++) { const V = sg * stair(U) - (rel + k); if (V >= 1 && V < tx.h - 1) tx.put(U, V, tm, 0); }
    }
  }
  function brace(tx, a, z, h, tm, style, i) {
    const s = style === 'mixed' ? (i % 2 ? 'k' : 'x') : style;
    const span = z - a - 2, cols = Math.max(1, Math.min(span, Math.floor((h - 3) / 1.5)));
    if (s === 'slash') braceLine(tx, a + 1, 1, +1, cols, tm);
    if (s === 'x') { braceLine(tx, a + 1, 1, +1, cols, tm); braceLine(tx, z - 1, 1, -1, cols, tm); }
    if (s === 'k') { const half = Math.ceil(span / 2); braceLine(tx, a + 1, 1, +1, half, tm); braceLine(tx, z - 1, 1, -1, half, tm); }
  }

  function gableTex(b, Wpx, h, cls, lod, r) {
    const tx = new Tex(Wpx, h + 2, cls, b.gableFront ? 1 : -1);
    const m = b.wall2 || b.wall;
    plaster(tx, m, lod, r, 0.01);
    const tm = b.timberMat, mid = Wpx / 2;
    if (b.timber && lod < 2) {
      for (let u = 0; u < Wpx; u++) tx.put(u, 0, tm, 0);
      const collar = Math.round(h * 0.5);
      for (let u = 0; u < Wpx; u++) tx.put(u, collar, tm, 0);
      for (let v = 0; v < h; v++) tx.put(Math.floor(mid) - (Wpx % 4 ? 0 : 0), v, tm, 0);
      const q = Math.round(Wpx / 4);
      for (let v = 0; v < collar; v++) { tx.put(q - 1, v, tm, 0); tx.put(Wpx - q, v, tm, 0); }
    }
    if (b.feat.hoist && b.gableFront) {
      // stacked loading doors run through the gable
      const dw = 4, du = Math.floor(mid - dw / 2);
      for (let v = 1; v < 8; v++) for (let u = du; u < du + dw; u++) tx.put(u, v, 'door', (u - du) % 2 ? -1 : 0);
      return tx;
    }
    // attic windows
    if (lod < 2) {
      const n = Wpx >= 16 ? 2 : 1, ww = 2, wh = 3;
      if (n === 1) drawSmall(tx, Math.floor(mid - 1), 3, ww, wh, cls, b, lod);
      else { drawSmall(tx, Math.floor(mid / 2) - 1, 3, ww, wh, cls, b, lod); drawSmall(tx, Math.floor(mid * 1.5) - 1, 3, ww, wh, cls, b, lod); }
      if (h > 14) drawSmall(tx, Math.floor(mid) - 1, Math.round(h * 0.5) + 2, 2, 2, cls, b, lod);
    }
    return tx;
  }
  function drawSmall(tx, u0, v0, w, h, cls, b, lod) {
    for (let v = v0; v < v0 + h; v++) for (let u = u0; u < u0 + w; u++) glassPix(tx, u, v, cls, u === u0 && v === v0 + h - 1 && lod === 0 ? 1 : 0, lod);
    for (let u = u0; u < u0 + w; u++) tx.put(u, v0 - 1, 'stone', 1);
  }
  function gableDormerTex(b, Wpx, h, cls, lod) {
    const tx = new Tex(Wpx, h, cls);
    tx.fill(b.wall2 || b.wall, 0);
    for (let v = 0; v < 8; v++) { tx.put(0, v, b.timberMat, 0); tx.put(Wpx - 1, v, b.timberMat, 0); }
    for (let u = 0; u < Wpx; u++) tx.put(u, 7, b.timberMat, 0);
    if (lod < 2) drawSmall(tx, 2, 2, Wpx - 4, 4, cls, b, lod);
    return tx;
  }
  function orielTex(b, Wpx, h, cls, lod) {
    const tx = new Tex(Wpx, h, cls);
    tx.fill(b.wall2 || b.wall, 0);
    for (let u = 0; u < Wpx; u++) { tx.put(u, 0, b.timberMat, 0); tx.put(u, h - 1, b.timberMat, 0); }
    if (lod < 2) for (let v = 3; v < h - 2; v++) for (let u = 1; u < Wpx - 1; u++) {
      if (cls === 'L' && (u % 3 === 0)) tx.put(u, v, b.timberMat, 0); else glassPix(tx, u, v, cls, u === 1 && v === h - 3 ? 2 : 0, lod);
    }
    return tx;
  }
  function hoistTex(b, Wpx, h, cls, lod) {
    const tx = new Tex(Wpx, h, cls);
    tx.fill(b.wall2 || b.wall, 0);
    for (let v = 0; v < h; v++) { tx.put(0, v, b.timberMat, 0); tx.put(Wpx - 1, v, b.timberMat, 0); }
    for (let v = 2; v < 13; v++) for (let u = 2; u < Wpx - 2; u++) tx.put(u, v, 'door', (u % 2) ? -1 : 0);
    return tx;
  }
  function shedTex(b, Wpx, h, cls, lod, open) {
    const tx = new Tex(Wpx, h, cls);
    for (let v = 0; v < h; v++) for (let u = 0; u < Wpx; u++) tx.put(u, v, 'wood', (u % 3 === 0) ? -1 : 0);
    if (open && b.feat.forge) {
      // open front: dark interior with the forge glow (emissive, flickers)
      for (let v = 0; v < h - 1; v++) for (let u = 1; u < Wpx - 1; u++) tx.raw(u, v, C('ink', 0), C('ink', 0));
      for (let u = 2; u < Math.min(Wpx - 2, 6); u++) { tx.raw(u, 1, C('glow', 1), C('glow', 1), 3); tx.raw(u, 2, C('glow', 2), C('glow', 2), 3); }
      tx.raw(3, 3, C('glow', 3), C('glow', 3), 3);
      for (let u = Wpx - 5; u < Wpx - 2; u++) tx.put(u, 2, 'slate', 1); // anvil
      tx.put(Wpx - 4, 1, 'slate', 0);
    } else if (open) {
      for (let v = 0; v < h - 2; v++) for (let u = 1; u < Wpx - 1; u++) tx.raw(u, v, C('ink', 1), C('ink', 0));
      for (let v = 0; v < 3; v++) for (let u = 2; u < Wpx - 2; u++) tx.put(u, v, 'wood', (v === 1 ? 1 : 0)); // wood pile
    }
    return tx;
  }
  function towerTex(b, Wpx, h, cls, lod, type) {
    const tx = new Tex(Wpx, h, cls);
    if (type === 'rider') { tx.fill(b.wall2 || b.wall, 0); for (let v = 0; v < h; v++) { tx.put(0, v, b.timberMat, 0); tx.put(Wpx - 1, v, b.timberMat, 0); } }
    else ashlar(tx, lod, rng(b.seed), 0, h);
    // clock face near the top, on both visible faces
    const cr = type === 'rider' ? 1 : 2, cu = Math.floor(Wpx / 2) - (Wpx % 2 ? 0 : 1), cv = h - cr - 3;
    for (let dv = -cr - 1; dv <= cr + 1; dv++) for (let du = -cr - 1; du <= cr + 2; du++) {
      const d2 = (du - 0.5) * (du - 0.5) / 1.0 + dv * dv;
      const R2 = (cr + 0.9) * (cr + 0.9);
      if (d2 <= R2) tx.raw(cu + du, cv + dv, C('cream', 4), C('cream', 3));
      else if (d2 <= R2 + 2.6 * cr + 2) tx.put(cu + du, cv + dv, 'gold', 0);
    }
    // hands: hour (up-left) and minute (right)
    tx.raw(cu, cv, C('ink', 0)); tx.raw(cu + 1, cv, C('ink', 0)); if (cr > 1) { tx.raw(cu, cv + 1, C('ink', 0)); tx.raw(cu + 2, cv, C('ink', 0)); }
    if (type !== 'rider') {
      for (let v = h - 12 - 6; v < h - 12; v += 1) for (let u = Math.floor(Wpx / 2) - 1; u <= Math.floor(Wpx / 2); u++) if (v > 4) glassPix(tx, u, v, cls, 0, lod);
      if (type === 'center' && cls === 'L') { // gate arch through the tower
        for (let v = 0; v < 13; v++) for (let u = 1; u < Wpx - 1; u++) { if (v === 8 && (u === 1 || u === Wpx - 2)) continue; tx.raw(u, v, C('ink', 0)); }
      }
    }
    return tx;
  }
  function hipTex(b, Wpx, h, cls, lod) { const tx = new Tex(Wpx, h, cls); roofPaint(tx, b, lod, null); return tx; }

  function roofTex(b, Wpx, rows, cls, lod, r, glass) {
    const tx = new Tex(Wpx, rows, cls);
    roofPaint(tx, b, lod, glass);
    return tx;
  }
  function roofPaint(tx, b, lod, glass) {
    const m = MAT[b.roofMat];
    const slate = b.roofMat === 'slate';
    const rowH = lod === 0 ? 4 : lod === 1 ? 5 : 99;
    for (let v = 0; v < tx.h; v++) for (let u = 0; u < tx.w; u++) {
      let off = 0;
      const row = Math.floor(v / rowH), inRow = v % rowH;
      if (inRow === rowH - 1) off = -1; // tile row shadow line
      else if (lod === 0 && inRow === rowH - 2 && ((u + (row % 2) * 2) % 4 === 0)) off = -1; // staggered seam
      if (lod === 0 && !slate && off === 0 && ihash(u >> 1, row, b.seed) < 0.035) off = 1; // a few lighter tiles
      tx.put(u, v, m, off);
      if (m.moss && lod < 2 && off === 0 && ihash(u, v, b.seed + 5) < 0.12 + 0.2 * (v / tx.h)) tx.raw(u, v, C('moss', tx.cls === 'R' ? 1 : 2), C('moss', 1));
    }
    if (glass && lod < 2) {
      // atelier skylight: a few tall panes running down from the ridge, sky reflected as a light top band
      const gw = Math.round(tx.w * glass.w), gu = 2 + Math.round((tx.w - gw - 4) * glass.u), gr0 = 2, gr1 = Math.round(tx.h * glass.rows);
      const panes = Math.max(2, Math.round(gw / 5));
      for (let v = gr0; v <= gr1; v++) for (let u = gu; u <= gu + gw; u++) {
        const pu = (u - gu) * panes / gw;
        const mull = u === gu || u === gu + gw || Math.abs(pu - Math.round(pu)) * gw / panes < 0.5 || v === gr0 || v === gr1;
        if (mull) { tx.put(u, v, 'wood', 1); continue; }
        const t = (v - gr0) / (gr1 - gr0);
        const col = t < 0.3 ? C('pale', 4) : t < 0.55 ? C('slate', 4) : C('slate', 3);
        tx.raw(u, v, col, C('slate', 2), 2);
      }
    }
    // ridge highlight (first row) for the lit slope
    for (let u = 0; u < tx.w; u++) tx.put(u, 0, m, 1);
  }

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
  // A solid painted by one rule for all its sides: skin(face, x, y, z, round) gives [material, step, light].
  function skinned(pc, fid, fc, x, y, z, vx, vy, sh) {
    const R = SH, o = pc.round; let m, i;
    if (o && fid === 'tl') {
      const [cx, cy] = seen(pc, o.x, o.y), a = vx - vy - cx + cy, f = (a / Math.max(.3, o.r(z) * Math.SQRT2) + 1) / 2;
      const s = pc.skin(fid, x, y, z, { a: Math.floor(2 * a), f, angle: Math.atan2(y - o.y, x - o.x) });
      R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; i = (f < .14 ? m.l : f < .42 ? m.l + 1 : f < .66 ? m.l : f < .86 ? m.d : m.d - 1) + s[1];
    } else {
      const s = pc.skin(fid, x, y, z); R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; i = (fc === 'T' ? sh ? m.d : m.l + 1 : fc === 'L' ? sh ? m.d : m.l : m.d) + s[1];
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
    if (surf.t === 'distant') {
      const u = Math.floor((x - surf.left) * 2), v = Math.floor(z) % surf.fh;
      const m = MAT[surf.mat], tiny = surf.fh === 4;
      if (u % (tiny ? 3 : 5) === 1 && (tiny ? v === 2 : v >= 3 && v <= 5)) {
        R.col = C('ink', 2); R.em = 1;
      } else R.col = v === 0 ? C('stone', 1) : C(m.r, sh ? m.d : m.l);
      return R;
    }
    if (surf.t === 'wall') {
      const tx = surf.tex;
      let u, v = Math.floor(z - surf.z0 + 1e-6);
      if (fid === 'py') u = Math.floor(2 * (x - surf.u0) + 1e-6); else u = Math.floor(2 * (surf.u0 - y) + 1e-6);
      u = u < 0 ? 0 : u >= tx.w ? tx.w - 1 : u; v = v < 0 ? 0 : v >= tx.h ? tx.h - 1 : v;
      const i = v * tx.w + u;
      R.col = sh || fc === 'R' ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
    }
    if (surf.t === 'roof' || surf.t === 'hip') {
      const tx = surf.tex;
      let u, v;
      if (surf.t === 'hip') {
        if (surf.yc !== undefined) { u = Math.floor(2 * (x - surf.x0) + 1e-6); v = Math.floor((surf.zc + surf.kh * (surf.yc - y) - z) * 0 + (surf.yc - y) * (2 + surf.kh) + 1e-6); }
        else { u = Math.floor(2 * (y) + 1e-6); v = Math.floor((surf.xc - x) * (2 + surf.kh) + 1e-6); }
        v = tx.h - 1 - ((v % tx.h) + tx.h) % tx.h;
      } else if (surf.axis === 'x') { u = Math.floor(2 * (x - surf.x0) + 1e-6); v = Math.floor(Math.abs(y - surf.ridge) * (2 + surf.k) + 1e-6); }
      else { u = Math.floor(2 * (surf.y0 - y) + 1e-6); v = Math.floor(Math.abs(x - surf.ridge) * (2 + surf.k) + 1e-6); }
      u = u < 0 ? 0 : u >= tx.w ? tx.w - 1 : u; v = v < 0 ? 0 : v >= tx.h ? tx.h - 1 : v;
      const i = v * tx.w + u;
      R.col = sh || fc === 'R' ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
    }
    if (surf.t === 'fascia') { const m = MAT[surf.mat]; R.col = C(m.r, fc === 'R' ? m.d - 1 : m.d); return R; }
    if (surf.t === 'mat' || surf.t === 'flat') {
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

  // ---------------------------------------------------------------- post: outline, sprites, night, haze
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
      if (cls[i] === 0) c = scene.backdrop ? scene.backdrop[i] : skyCol(scene, px, py);
      else if (cls[i] === 2) {
        // selective outline: silhouette against sky, and the top edge over a much farther building
        const b = rr.pcs[pid[i]] && rr.pcs[pid[i]].b;
        if (b && b.glaze) c = glaze(rr, i, c, night);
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
  function overlay(scene, rr, target) {
    rr.target = target; for (const s of scene.sprites) drawSprite(scene, rr, s); rr.target = null;
  }
  // Sprites that never move, as a flat list of pixels to paint under the moving ones. Each pixel keeps the depth that
  // hides it, so the list stays right while the buildings around it change.
  function fixedPixels(scene, rr, sprites) {
    const at = [], limit = [], col = [], reach = new Float64Array(rr.W * rr.H).fill(-Infinity);
    for (const s of sprites) drawSprite(scene, { ...rr, record: (i, top, c) => { at.push(i); limit.push(top); col.push(c); } }, s);
    // A later pixel that shows wherever an earlier one does always covers it.
    const kept = [];
    for (let k = at.length - 1; k >= 0; k--) if (limit[k] > reach[at[k]]) { reach[at[k]] = limit[k]; kept.push(k); }
    kept.reverse();
    return { at: Int32Array.from(kept, k => at[k]), limit: Float64Array.from(kept, k => limit[k]), col: Uint8Array.from(kept, k => col[k]) };
  }
  function paintFixed({ at, limit, col }, { cls, depth }, target) {
    for (let k = 0; k < at.length; k++) {
      const i = at[k];
      if (cls[i] !== 2 || depth[i] <= limit[k]) target[i] = col[k];
    }
  }
  // Landmarks were drawn with plain dark windows. This gives them the panes and sills of the houses around them.
  function glaze({ emit, pid, dim, W }, i, c, night) {
    const pane = j => j >= 0 && emit[j] === 1 && pid[j] === pid[i];
    if (emit[i] === 1) {
      if (night || c !== C('ink', 1) && c !== C('ink', 2) || !pane(i + W)) return c;
      const high = !pane(i - W) ? 0 : !pane(i - 2 * W) ? 1 : 2, left = !pane(i - 1);
      return high === 0 || high === 1 && left ? C(left ? 'sky' : 'slate', dim[i] ? 1 : 2) : high === 1 || high === 2 && left && !pane(i - 3 * W) ? C('slate', dim[i] ? 1 : 2) : c;
    }
    return emit[i] === 0 && pane(i - W) && pane(i - 2 * W) && pane(i - 3 * W) ? C('stone', dim[i] ? 3 : 4) : c;
  }
  // haze + night for one pixel (also used for sprites so they sit in the same light)
  function finish(scene, rr, i, px, py, c, em, night) {
    if (rr.cls[i] !== 0 && scene.haze) {
      const [d1, d2] = scene.haze, d = rr.depth[i], th = bayer(px, py) * 8;
      if (d < d2 - th) c = (night ? HAZE2N : HAZE2)[c]; else if (d < d1 - th) c = (night ? HAZE1N : HAZE1)[c];
    }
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

  function skyCol(scene, px, py) {
    const night = scene.time === 'dusk';
    const hz = scene.horizonY;
    if (hz !== undefined) {
      const n = (x, f, s) => Math.sin(x / f + s) * 0.5 + Math.sin(x / (f * 0.37) + s * 2.1) * 0.25 + Math.sin(x / (f * 0.13) + s * 3.7) * 0.08;
      const far = hz - 26 - 12 * n(px, 70, 1.3), mid = hz - 12 - 6 * n(px, 40, 4.1);
      const bump = (Math.abs(Math.sin(px * 0.9 + 1)) * 2 + Math.abs(Math.sin(px * 0.37)) * 2) | 0;
      const H = night ? 'hillDusk' : 'hill';
      if (py >= mid - bump) return C(H, py === Math.floor(mid - bump) ? 1 : 0) === undefined ? 0 : (py <= mid - bump + 1 ? C(night ? 'hillDusk' : 'leaf', night ? 1 : 1) : C(night ? 'ink' : 'hill', night ? 1 : 0));
      if (py >= far) return py <= far + 1 ? C(H, night ? 3 : 3) : C(H, night ? 2 : 2);
    }
    if (scene.clouds) {
      for (const c of scene.clouds) {
        const dx = (px - c[0]) / c[2], dy = (py - c[1]) / (c[2] * 0.42);
        // a cloud = flat-bottomed union of three bumps
        if (dy > 0.55) continue;
        const b1 = Math.hypot(dx + 0.45, dy * 1.1 + 0.05), b2 = Math.hypot(dx - 0.05, dy + 0.35), b3 = Math.hypot(dx - 0.55, dy * 1.2 - 0.05);
        const m = Math.min(b1 * 1.15, b2, b3 * 1.25);
        if (m < 0.62) { const under = dy > 0.25 || (dy > 0.05 && dx > 0.3); return night ? (under ? IDX['6b3e75'] : IDX['ed8099']) : (under ? IDX['c7dcd0'] : IDX['f1f4ec']); }
      }
    }
    const H = scene.skyH || scene.h * 0.45;
    const ramp = night ? RAMPS.dusk : RAMPS.sky;
    const n = ramp.length;
    const t = Math.max(0, Math.min(n - 1, py / H * (n - 1)));
    const k = Math.floor(t), f = t - k;
    const c = f > 0.8 && bayer(px, py) < (f - 0.8) / 0.2 ? k + 1 : k;
    if (night && ihash(px, py, 77) < 0.0035 && py < H * 0.5) return IDX['f1f4ec'];
    return IDX[ramp[Math.min(n - 1, c)]];
  }

  // ---------------------------------------------------------------- sprites
  // tiny original sprites encoded as strings; colour keys map to palette entries
  const SPR = {
    lens: ['.ggg.', 'gkkkg', 'gkwkg', 'gkkkg', '.ggg.'],
    book: ['rrrr.', 'rwwr.', 'rwwr.', 'rrrr.', '.....'],
    crate: ['wwwww', 'wkwkw', 'wwwww', 'wkwkw', 'wwwww'],
    anvil: ['.....', 'kkkkk', '.kkk.', '.kkk.', 'kkkkk'],
    clock: ['.ggg.', 'gwkwg', 'gwkkg', 'gwwwg', '.ggg.'],
    tree: null,
  };
  const SPRC = { h: ['red', 2], s: ['rose', 3], b: ['blue', 2], p: ['wood', 1], f: ['ink', 0], m: ['slate', 3], g: ['gold', 2], k: ['ink', 1], w: ['cream', 4], r: ['red', 2], o: ['wood', 2], i: ['ink', 2], c: ['cream', 3] };
  const SIGNS = {};
  const signRows = icon => SIGNS[icon] || (SIGNS[icon] = drawSign(icon));
  function drawSign(icon) {
    const crests = {
      lens:['..ggg..','.gkkkg.','gkwibkg','gkibbkg','gkbbikg','.gkkkg.','..ggg..'],
      book:['...g...','wwwkwww','wcwkwcw','wwwkwww','wcwkwcw','wwwkwww','rrrgrrr'],
      crate:['ggggggg','gwocowg','gowowog','goowoog','gowowog','gwocowg','ggggggg'],
      clock:['..ggg..','.gwwwg.','gwwkwwg','gwwkkkg','gwwwwwg','.gwwwg.','..ggg..'],
      anvil:['.....g.','wwwwwww','.cccccc','..iii..','..ccc..','.wwwww.','ggggggg']
    };
    if (crests[icon]) return ['kkkkkkkgkkk','..k.....k..','.ooooooooo.','okkkkkkkkko',...crests[icon].map(s=>'ok'+s.replaceAll('.','k')+'ko'),'.ooooooooo.','.....g.....'];
    const ic = SPR[icon];
    const rows = ['iiiiii.', '..i..i.'.slice(0, 7), 'ooooooo'];
    for (const r of ic) rows.push('o' + r.replace(/\./g, 'c') + 'o');
    rows.push('ooooooo');
    return rows;
  }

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
      if (!plain && s.type === 'tree' && scene.haze && dz < scene.haze[0]) {
        const far = dz < scene.haze[1];
        col = (night ? (far ? HAZE2N : HAZE1N) : (far ? HAZE2 : HAZE1))[col];
      }
      if (!plain && night) col = NIGHT[col];
      if (rr.record) rr.record(i, limit, col); else out[i] = col;
    };
    if (s.type === 'grid') {
      const g = cells(s.rows, s.map || SPRC), n = g.col.length, x0 = sx - (s.ax | 0), y0 = sy + (s.ay | 0);
      if (rr.record) { for (let k = 0; k < n; k++) put(x0 + g.x[k], y0 + g.y[k], g.col[k], s.ui); return; }
      const dark = night && !(s.ui || s.lit), top = s.ui ? Infinity : dz + 0.5;
      for (let k = 0; k < n; k++) {
        const px = x0 + g.x[k], py = y0 + g.y[k];
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const i = py * W + px;
        if (cls[i] === 2 && depth[i] > top + (s.upright ? sy - py : 0)) continue;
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

  // ---------------------------------------------------------------- tiny 3x5 font for labels
  const FONT = {
    A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
    G: '011100101101011', H: '101101111101101', I: '111010010010111', K: '101101110101101', L: '100100100100111', M: '101111111101101',
    N: '110101101101101', O: '010101101101010', P: '110101110100100', R: '110101110101101', S: '011100010001110', T: '111010010010010',
    U: '101101101101111', V: '101101101101010', W: '101101111111101', Y: '101101010010010', X: '101101010101101', ' ': '000000000000000',
    0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110',
    6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110', '#': '101111101111101', '-': '000000111000000', '/': '001001010100100', '.': '000000000000010', ':': '000010000010000',
  };
  function text(buf, W, H, x, y, s, col) {
    for (const ch of s.toUpperCase()) {
      const g = FONT[ch] || FONT[' '];
      for (let i = 0; i < 15; i++) if (g[i] === '1') { const px = x + (i % 3), py = y + ((i / 3) | 0); if (px >= 0 && py >= 0 && px < W && py < H) buf[py * W + px] = col; }
      x += 4;
    }
  }

  // ---------------------------------------------------------------- landmarks (np-sprout-landmarks)
  // Every landmark is assembled from the cottage generator's own volumes (same walls, timber, windows,
  // roofs, chimneys) plus a few stone parts, so it sits next to ordinary houses without a second style.
  // Shape is decided only by (type, seed), exactly like genBuilding: save those two and the look is frozen.
  Object.assign(FACE_CLASS, { o1: 'L', o2: 'L', o3: 'R', o4: 'R' });
  const LANDMARKS = {
    great:     { w: 27, d: 13 },
    manor:     { w: 36, d: 18 },
    chapel:    { w: 24, d: 17 },
    market:    { w: 26, d: 14 },
    guild:     { w: 24, d: 14 },
    townhall:  { w: 36, d: 15 },
    keep:      { w: 30, d: 19 },
    cathedral: { w: 36, d: 38 },
    castle:    { w: 44, d: 40 },
  };

  // `look` (monuments.js) sets another stone, other roofs and perhaps another form for the same type.
  function genLandmark(type, seed, X = 0, Y = 0, look = null, more = null) {
    const r = rng((seed * 2654435761) ^ hashStr('landmark/' + type));
    const out = [], sprites = [], smoke = [];
    const uid = 5000 + (hashStr(type + seed) % 4000);
    const owner = { uid, lod: 0, seed, smoke };
    const wall = r.wpick(WALLS);
    const drawn = r.wpick([['tile', 5], ['tile2', 3], ['slate', 1.5]]), roof = look ? look.roof : drawn;
    const spireMat = look ? look.spire : drawn === 'slate' ? 'tile' : 'slate';
    const tm = r.wpick([['wood', 6], ['oxblood', 3]]);
    const style = r.pick(['k', 'x', 'slash', 'mixed']);

    // a cottage volume with a chosen massing; everything not overridden comes from the seed
    function vol(x, y, o) {
      const b = genBuilding('cottage', 'L', seed * 31 + out.length + 1);
      Object.assign(b, {
        w: 12, d: 10, nf: 2, gh: 24, fh: 19, knee: 0, wall, wall2: wall, roofMat: roof, timber: true,
        timberMat: tm, timberStyle: style, gableFront: false, roofType: 'gable', k: 3, jetty: 0, jetty2: 0,
        dormers: 0, lean: false, groundStone: true, tilt: false, sag: false, halfHip: false,
      }, o);
      b.feat = {};
      b.chim = { pos: r.f(), side: r.chance(0.5) ? 1 : -1, n: o.chim === undefined ? 1 : o.chim, mat: 'stone' };
      b.uid = uid;
      const p = buildPieces(b, X + x, Y + y, { front: 'py' });
      out.push(...p); smoke.push(...b.smoke);
      return b;
    }
    const piece = (planes, faces) => { const pc = new Piece(planes, faces, { b: owner, X: 0, Y: 0, swap: false, step: 0 }); out.push(pc); return pc; };
    const flat = (mat, off = 0) => { const f = { t: 'mat', mat, off }; return { px: f, py: f, pz: f }; };
    // axis-aligned box in local coordinates
    const box = (x0, y0, z0, x1, y1, z1, faces) => piece(boxPlanes(X + x0, Y + y0, z0, X + x1, Y + y1, z1), faces);
    const solid = (x0, y0, z0, x1, y1, z1, mat, off) => box(x0, y0, z0, x1, y1, z1, flat(mat, off));

    // painted box: paint(tx, face, Wpx, h) draws on the two visible faces
    function panel(x0, y0, z0, x1, y1, z1, mat, paint, top = 'stone') {
      const h = Math.max(1, Math.round(z1 - z0));
      const make = (Wpx, cls, face) => {
        const tx = new Tex(Math.max(1, Math.round(Wpx)), h, cls, face === 'px' ? -1 : 1);
        if (mat === 'stone') ashlar(tx, 0, null, 0, h); else tx.fill(mat, 0);
        if (paint) paint(tx, face, tx.w, h);
        return tx;
      };
      return box(x0, y0, z0, x1, y1, z1, {
        py: { t: 'wall', tex: make(2 * (x1 - x0), 'L', 'py'), u0: X + x0, z0 },
        px: { t: 'wall', tex: make(2 * (y1 - y0), 'R', 'px'), u0: Y + y1, z0 },
        pz: { t: 'mat', mat: top },
      });
    }
    // round-headed (or pointed) opening, lit at dusk
    function arch(tx, u, v, w, h, o = {}) {
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const fromTop = h - 1 - j, edge = Math.min(i, w - 1 - i);
        const cut = o.pointed ? (w >> 1) - edge - fromTop * 0.5 : (w >= 4 ? 2 : 1) - edge - fromTop;
        if (cut > 0) continue;
        if (o.door) tx.put(u + i, v + j, 'door', i % 2 ? -1 : 0);
        else if (o.dark) tx.raw(u + i, v + j, C('ink', 0), C('ink', 0));
        else glassPix(tx, u + i, v + j, tx.cls, j === h - 3 && i === 0 ? 2 : 0, 0);
      }
      if (o.door) tx.put(u + w - 2, v + (h >> 1), 'gold', 1);
      if (o.sill !== false && !o.door && !o.dark) for (let i = -1; i <= w; i++) tx.put(u + i, v - 1, 'cream', 0);
    }
    function row(tx, n, v, w, h, o) {
      const gap = tx.w / n;
      for (let i = 0; i < n; i++) arch(tx, Math.round(gap * (i + 0.5) - w / 2), v, w, h, o);
    }
    function rose(tx, cu, cv, R) {
      for (let dv = -R - 1; dv <= R + 1; dv++) for (let du = -R - 1; du <= R + 1; du++) {
        const d = Math.hypot(du, dv);
        if (d <= R) { if (du === 0 || dv === 0 || Math.abs(du) === Math.abs(dv)) tx.put(cu + du, cv + dv, 'cream', 1); else glassPix(tx, cu + du, cv + dv, tx.cls, 1, 0); }
        else if (d <= R + 1.2) tx.put(cu + du, cv + dv, 'cream', 1);
      }
    }
    function merlons(x0, y0, x1, y1, z, sides = 'xXyY') {
      const at = (x, y) => solid(x, y, z, x + 1.5, y + 1.5, z + 4, 'stone');
      for (let x = x0; x <= x1 - 1.5 + 1e-6; x += 3) { if (sides.includes('y')) at(x, y0); if (sides.includes('Y')) at(x, y1 - 1.5); }
      for (let y = y0 + 3; y <= y1 - 4.5 + 1e-6; y += 3) { if (sides.includes('x')) at(x0, y); if (sides.includes('X')) at(x1 - 1.5, y); }
    }
    // curtain wall / stone tower body with arrow slits and a walk
    function rampart(x0, y0, x1, y1, z1, sides, z0 = 0) {
      panel(x0, y0, z0, x1, y1, z1, 'stone', (tx, face, w, h) => {
        for (let u = 6; u < w - 4; u += 11) for (let v = h - 14; v < h - 8; v++) tx.raw(u, v, C('ink', 0), C('ink', 0));
      });
      merlons(x0, y0, x1, y1, z1, sides);
    }
    const OCT = [112.5, 67.5, 22.5, -22.5, 157.5, 202.5, 247.5, 292.5];
    const octId = i => ['o1', 'o2', 'o3', 'o4'][i] || 'o4';
    function prism(cx, cy, R, z0, z1, mat, pat) {
      const planes = OCT.map((a, i) => {
        const nx = Math.cos(a * Math.PI / 180), ny = Math.sin(a * Math.PI / 180);
        return [nx, ny, 0, nx * (X + cx) + ny * (Y + cy) + R, octId(i)];
      });
      planes.push([0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']);
      const f = off => ({ t: 'mat', mat, off, pat, z0: 0 });
      return piece(planes, { o1: f(0), o2: f(0), o3: f(0), o4: f(-1), pz: { t: 'mat', mat: 'stone' } });
    }
    function cone(cx, cy, R, z0, k, mat) {
      const planes = OCT.map((a, i) => {
        const nx = Math.cos(a * Math.PI / 180), ny = Math.sin(a * Math.PI / 180);
        return [k * nx, k * ny, 1, z0 + k * (nx * (X + cx) + ny * (Y + cy) + R), octId(i)];
      });
      planes.push([0, 0, -1, -z0, 'nz']);
      const f = off => ({ t: 'mat', mat, off, pat: 'rows' });
      piece(planes, { o1: f(1), o2: f(0), o3: f(0), o4: f(-1) });
      const top = z0 + k * R;
      solid(cx - 0.25, cy - 0.25, top - 2, cx + 0.25, cy + 0.25, top + 4, 'gold');
      return top + 4;
    }
    function turret(cx, cy, R, h, o = {}) {
      prism(cx, cy, R, o.z0 || 0, h, o.mat || 'stone', 'brick');
      prism(cx, cy, R + 0.6, h - 3, h, 'stone');
      for (let z = h - 14; z > (o.z0 || 0) + 10; z -= 18) { solid(cx - 0.5, cy + R - 0.4, z, cx + 0.5, cy + R + 0.1, z + 6, 'ink'); solid(cx + R - 0.4, cy - 0.5, z, cx + R + 0.1, cy + 0.5, z + 6, 'ink'); }
      return cone(cx, cy, R + 1, h, o.k || 5, o.roof || spireMat);
    }
    // round or square tower with a pointed roof
    function tower(square, cx, cy, R, h, mat) {
      if (!square) return turret(cx, cy, R, h, { k: 5, roof: mat });
      panel(cx - R, cy - R, 0, cx + R, cy + R, h, 'stone', (tx, face, w, hh) => { row(tx, 1, hh - 16, 3, 8, {}); });
      solid(cx - R - 0.5, cy - R - 0.5, h, cx + R + 0.5, cy + R + 0.5, h + 2, 'stone', 1);
      return pyramid(cx - R, cy - R, cx + R, cy + R, h + 2, 5, mat);
    }
    function pyramid(x0, y0, x1, y1, z0, k, mat, finial = true) {
      const cx = X + (x0 + x1) / 2, cy = Y + (y0 + y1) / 2, hw = (x1 - x0) / 2, hd = (y1 - y0) / 2, H = k * Math.min(hw, hd);
      const kx = H / hw, ky = H / hd, zt = z0 + H;
      const f = off => ({ t: 'mat', mat, off, pat: 'rows' });
      piece([[kx, 0, 1, zt + kx * cx, 'sx'], [-kx, 0, 1, zt - kx * cx, 'sxn'], [0, ky, 1, zt + ky * cy, 'sy'], [0, -ky, 1, zt - ky * cy, 'syn'], [0, 0, -1, -z0, 'nz']],
        { sx: f(0), sy: f(0), sxn: f(0), syn: f(0) });
      if (finial) solid((x0 + x1) / 2 - 0.25, (y0 + y1) / 2 - 0.25, zt - 2, (x0 + x1) / 2 + 0.25, (y0 + y1) / 2 + 0.25, zt + 5, 'gold');
      return zt + 5;
    }
    function flag(x, y, z, col) {
      sprites.push({ type: 'grid', x: X + x, y: Y + y, z, rows: ['kccccc.', 'kcccccc', 'kcccc..', 'k......', 'k......', 'k......'], map: { k: ['ink', 1], c: [col, 3] }, bias: 30, lm: 1 });
    }
    function banner(x, y, z, col, len = 16) {
      solid(x - 0.5, y, z - len, x + 2.5, y + 0.5, z, col, 0);
      solid(x + 0.5, y + 0.25, z - len + 5, x + 1.5, y + 0.75, z - 4, 'gold', 1);
      solid(x - 1, y, z, x + 3, y + 1, z + 1, 'wood', 0);
    }
    // stepped gable (Treppengiebel) standing just proud of a street-facing gable
    function stepped(x0, x1, y, ze, k, mat) {
      const w = x1 - x0, n = 5, sw = w / (2 * n + 1);
      for (let i = 0; i <= n; i++) {
        const z1 = Math.round(ze + k * sw * (i + 1) + 3), a = x0 + i * sw, z = x1 - i * sw;
        panel(a, y, i ? Math.round(ze + k * sw * i + 3) : ze - 2, z, y + 1.5, z1, mat, (tx, face, tw, th) => {
          if (face === 'py' && i < n - 1) row(tx, Math.max(1, Math.round((tw - 4) / 8)), 3, 3, Math.min(th - 4, 6), {});
        }, 'cream');
        solid(a - 0.3, y - 0.2, z1, a + Math.min(sw, z - a) + 0.3, y + 1.8, z1 + 1.5, 'cream', 0);
        if (i < n) solid(z - sw - 0.3, y - 0.2, z1, z + 0.3, y + 1.8, z1 + 1.5, 'cream', 0);
      }
    }

    const flagCol = r.pick(['red', 'blue', 'green', 'gold']);
    const spire = r.pick(['needle', 'needle', 'pyr']);
    const side = r.chance(0.5) ? 1 : 0;

    const make = {
      // two cottages knocked through: one long house with a cross gable
      great() {
        const nf = r.pick([2, 2, 3]), gs = r.chance(0.6);
        vol(0, 0, { w: 27, d: 11, nf, groundStone: gs, jetty: r.pick([0, 1]), dormers: r.pick([0, 1]), chim: 1, roofType: r.pick(['gable', 'gable', 'hip']) });
        const gw = r.pick([10, 11, 12]), gx = [1, 27 - gw - 1, (27 - gw) / 2][r.int(0, 2)];
        vol(gx, 3, { w: gw, d: 10, nf, groundStone: gs, gableFront: true, chim: 0, jetty: 1, wall: r.wpick(WALLS), roofType: r.pick(['gable', 'halfhip']), halfHip: false });
        if (r.chance(0.5)) turret(side ? 26.5 : 0.5, 11, 2.2, 24 + nf * 19 - 6, { mat: wall, k: 5 });
      },
      // three cottages around a yard: hall behind, two gabled wings, gate wall, stair turret
      manor() {
        const nf = r.pick([2, 3]);
        vol(0, 0, { w: 36, d: 9, nf, dormers: r.pick([1, 2]), chim: 1, wall2: r.wpick(WALLS) });
        vol(0, 8, { w: 10, d: 10, nf: 2, gableFront: true, jetty: 1, chim: side });
        vol(26, 8, { w: 10, d: 10, nf: 2, gableFront: true, jetty: 1, chim: 1 - side });
        const gate = (tx, face, w) => { if (face === 'py') arch(tx, (w >> 1) - 5, 0, 10, 15, { dark: true }); };
        panel(10, 16, 0, 26, 18, 19, 'stone', gate);
        pyramid(14, 15.5, 22, 18.5, 19, 4, roof);
        turret(side ? 26 : 10, 9, 3, 24 + nf * 19 + 2, { mat: 'stone' });
      },
      chapel() {
        const nx = side ? 9 : 0, tx0 = side ? 0 : 15, ze = 36;
        vol(nx, 0, { w: 15, d: 17, nf: 1, gh: ze, gableFront: true, k: 4, chim: 0, timber: false, wall: 'cream', wall2: 'cream' });
        panel(nx, 0, 0, nx + 15.25, 17.25, ze, 'stone', (tx, face, w) => {
          if (face === 'py') { arch(tx, (w >> 1) - 5, 0, 10, 17, { door: true }); rose(tx, w >> 1, 27, 5); }
          else row(tx, 3, 8, 5, 19, { pointed: true });
        });
        panel(nx, 17.25, ze - 1, nx + 15.25, 17.75, ze + 1, 'cream');
        // bell tower
        const th = r.pick([66, 72, 78]);
        panel(tx0, 9, 0, tx0 + 9, 18, th, r.pick(['stone', 'stone', 'cream']), (tx, face, w, h) => {
          arch(tx, (w >> 1) - 4, h - 17, 8, 13, { dark: true });
          arch(tx, (w >> 1) - 2, h - 36, 4, 10, { pointed: true });
          arch(tx, (w >> 1) - 3, 0, 6, 13, face === 'py' ? { door: true } : {});
        });
        solid(tx0 - 0.5, 8.5, th, tx0 + 9.5, 18.5, th + 2, 'stone', 1);
        const top = spire === 'needle' ? cone(tx0 + 4.5, 13.5, 5, th + 2, 8, spireMat) : pyramid(tx0, 9, tx0 + 9, 18, th + 2, 6, spireMat);
        solid(tx0 + 3.5, 13.25, top - 2, tx0 + 5.5, 13.75, top - 1, 'gold');
      },
      // open timber arcade on posts, hall above, ridge turret (stalls underneath)
      market() {
        const h = 19, nx = r.pick([3, 4]);
        solid(0, 0, 0, 26, 14, 1.5, 'stone', 0);
        for (let i = 0; i <= nx; i++) for (const y of [0, 12.5]) {
          const x = i * (24.5 / nx);
          solid(x, y, 0, x + 1.5, y + 1.5, h, 'wood', 0);
          solid(x - 1, y, h - 4, x + 2.5, y + 1.5, h - 2, 'wood', -1);
        }
        solid(0, 6, 0, 1.5, 7.5, h, 'wood', 0); solid(24.5, 6, 0, 26, 7.5, h, 'wood', 0);
        for (let i = 0; i < 3; i++) {
          const x = 3 + i * 7.5;
          solid(x, 6, 1.5, x + 4, 9, 6, 'wood', 0);
          for (let k = 0; k < 6; k++) solid(x + 0.4 + (k % 3) * 1.2, 6.5 + (k > 2 ? 1.3 : 0), 6, x + 1.2 + (k % 3) * 1.2, 7.3 + (k > 2 ? 1.3 : 0), 7.5, r.pick(['red', 'green', 'gold', 'tile2']), 0);
          for (let k = 0; k < 4; k++) solid(x + k, 9, 11, x + k + 1, 12, 12, k % 2 ? 'cream' : r.pick(['red', 'blue', 'green']), 0);
        }
        // the hall sits on the posts: an ordinary upper storey lifted onto them
        const n0 = out.length;
        const hall = vol(0, 0, { w: 26, d: 14, nf: 1, gh: 21, knee: 0, groundStone: false, chim: 0, roofType: r.pick(['hip', 'halfhip', 'gable']), k: 2, dormers: 0 });
        if (r.chance(0.5)) vol(r.pick([1, 8.5, 16]), 4, { w: 9, d: 11, nf: 1, gh: 21, groundStone: false, chim: 0, gableFront: true, k: 3, wall: hall.wall });
        lift(out.slice(n0), h);
        solid(10.5, 5, h + 33, 15.5, 9, h + 47, 'wood', 0);
        solid(11.5, 8.5, h + 37, 14.5, 9.25, h + 44, 'ink', 0);
        pyramid(10, 4.5, 16, 9.5, h + 47, 5, spireMat);
      },
      // tall trade house with stepped gable and banners
      guild() {
        const nf = r.pick([3, 3, 4]), gw = r.pick([15, 16]), gx = side ? 24 - gw : 0, ze = 24 + (nf - 1) * 19;
        const w2 = r.pick(['rose', 'ochre', 'cream']), bk = r.pick(['rose', 'ochre', 'sage']);
        vol(gx, 0, { w: gw, d: 13, nf, gableFront: true, k: 3, chim: 1, wall: w2, wall2: w2, timber: false });
        stepped(gx, gx + gw, 13.25, ze, 3, bk);
        panel(gx, 13, 0, gx + gw, 14.5, 25, 'stone', (tx, face, w) => { if (face === 'py') { arch(tx, (w >> 1) - 6, 0, 12, 19, { door: true }); arch(tx, 3, 6, 5, 11, {}); arch(tx, w - 8, 6, 5, 11, {}); } }, 'cream');
        for (let f = 1; f < nf; f++) panel(gx, 13, 24 + (f - 1) * 19, gx + gw, 14, 24 + f * 19, bk, (tx, face, w) => { if (face === 'py') row(tx, 4, 5, 3, 10, {}); solidLine(tx, 0); }, 'cream');
        banner(gx + 2, 14.75, 40, flagCol === 'gold' ? 'red' : flagCol); banner(gx + gw - 4, 14.75, 40, flagCol === 'gold' ? 'red' : flagCol);
        // weigh-house annex
        vol(side ? 0 : gw - 0.5, 1, { w: 24 - gw + 0.5, d: 11, nf: 2, chim: 0 });
        flag(gx + gw / 2, 13.5, ze + 3 * gw / 2 + 12, flagCol);
      },
      townhall() {
        const nf = 2, ze = 24 + 19, tx = r.pick([14, 14, 2, 26]), ends = r.pick(['turrets', 'turrets', 'gables', 'one']);
        vol(0, 0, { w: 36, d: 14, nf, dormers: r.pick([0, 2]), chim: 1, roofType: ends === 'gables' ? 'gable' : r.pick(['gable', 'hip']), timber: r.chance(0.65), wall2: wall });
        const bays = r.pick([5, 6, 7]);
        panel(0, 14, 0, 36, 15, 24, 'stone', (tx2, face, w) => { if (face === 'py') row(tx2, bays, 0, Math.floor(w / bays) - 3, 19, { dark: true }); }, 'cream');
        const th = r.pick([84, 96, 108]);
        panel(tx, 9, 0, tx + 8, 17, th, r.pick(['stone', 'cream']), (tx2, face, w, h) => {
          if (face === 'py') arch(tx2, (w >> 1) - 5, 0, 10, 19, { door: true });
          row(tx2, 2, 28, 3, 9, {}); row(tx2, 2, 46, 3, 9, {});
          clock(tx2, w >> 1, h - 11, 6);
        });
        solid(tx - 0.5, 8.5, th, tx + 8.5, 17.5, th + 2, 'stone', 1);
        let top;
        if (spire === 'needle') {
          panel(tx + 1, 10, th + 2, tx + 7, 16, th + 14, 'cream', (tx2, face, w) => arch(tx2, (w >> 1) - 3, 2, 6, 8, { dark: true }));
          top = cone(tx + 4, 13, 4.5, th + 14, 6, spireMat);
        } else top = pyramid(tx, 9, tx + 8, 17, th + 2, 7, spireMat);
        flag(tx + 4, 13, top + 3, flagCol);
        if (ends === 'turrets') for (const x of [2.5, 33.5]) turret(x, 13.5, 2.5, ze + 12, { z0: 20, mat: wall, k: 6 });
        else if (ends === 'one') turret(tx > 14 ? 3 : 33, 13, 3, ze + 18, { mat: 'stone', k: 6 });
      },
      keep() {
        const h = r.pick([60, 72, 84]), square = r.chance(0.4), roofed = r.chance(0.5), ax = side ? 0 : 21;
        const cap = r.chance(0.35) ? roof : spireMat;
        rampart(side ? 21 : 0, 11, side ? 30 : 9, 14, 22, 'yY');
        panel(7, 3, 0, 23, 16, h, 'stone', (tx, face, w, hh) => {
          if (face === 'py') arch(tx, (w >> 1) - 6, 0, 12, 20, { door: true });
          row(tx, r.pick([2, 3]), hh - 20, 4, 10, {}); row(tx, 2, hh - 42, 3, 9, {});
        });
        merlons(7, 3, 23, 16, h, 'xXyY');
        if (roofed) pyramid(9, 5, 21, 14, h + 1, r.pick([3, 5]), cap);
        const tall = r.pick([0, 1, 3]);
        let flagAt;
        [[7, 3], [23, 3], [23, 16], [7, 16]].forEach(([x, y], i) => {
          const top = tower(square, x, y, 3, h + (i === tall ? 26 : 10), cap);
          if (i === tall) flagAt = [x, y, top];
        });
        rampart(ax, 11, ax + 9, 14, 22, 'yY');
        vol(ax, 0, { w: 9, d: 11, nf: 2, gableFront: true, chim: 1 });
        flag(flagAt[0], flagAt[1], flagAt[2] + 3, flagCol);
      },
      // two lots deep: west front with towers, nave and lower aisle
      cathedral() {
        const th = r.pick([80, 90, 100]), ze = 52, plan = r.pick(['twin', 'twin', 'uneven', 'single']), fleche = r.chance(0.5);
        const bays = r.pick([4, 5, 6]);
        vol(8, 2, { w: 20, d: 32, nf: 1, gh: ze, gableFront: true, k: 3, chim: 0, timber: false, wall: 'cream', wall2: 'cream', roofMat: roof });
        panel(8, 2, 0, 28.25, 34.25, ze, 'stone', (tx, face, w) => {
          if (face === 'px') row(tx, bays, 30, 6, 18, { pointed: true });
          else { rose(tx, w >> 1, 38, plan === 'single' ? 7 : 9); arch(tx, (w >> 1) - 7, 0, 14, 24, { door: true }); }
        });
        panel(28, 4, 0, 34, 30, 26, 'stone', (tx, face) => { row(tx, face === 'px' ? bays + 1 : 1, 6, 4, 15, { pointed: true }); });
        // single-pitch aisle roof falling away from the nave
        piece([[2, 0, 1, 40 + 2 * (X + 28), 'sx'], [-1, 0, 0, -(X + 28), 'nx'], [1, 0, 0, X + 35, 'px'], [0, 1, 0, Y + 30.5, 'py'], [0, -1, 0, -(Y + 3.5), 'ny'], [0, 0, -1, -26, 'nz']],
          { sx: { t: 'mat', mat: roof, off: 0, pat: 'rows' }, px: { t: 'fascia', mat: 'wood' }, py: { t: 'mat', mat: roof, off: -1 } });
        for (let y = 4; y <= 30; y += 26 / bays) { solid(34, y, 0, 36, y + 1.5, 22, 'stone', 0); solid(34, y, 22, 35, y + 1.5, 28, 'stone', 1); pyramid(34, y, 35, y + 1.5, 28, 8, 'stone', false); }
        const westTower = (x, h, tall) => {
          panel(x, 30, 0, x + 9, 38, h, 'stone', (tx, face, w, hh) => {
            arch(tx, (w >> 1) - 4, hh - 21, 8, 16, { dark: true });
            arch(tx, (w >> 1) - 2, hh - 44, 5, 14, { pointed: true });
            arch(tx, (w >> 1) - 2, 22, 5, 14, { pointed: true });
            if (face === 'py') arch(tx, (w >> 1) - 4, 0, 8, 15, { door: true });
          });
          solid(x - 0.5, 29.5, h, x + 9.5, 38.5, h + 2, 'stone', 1);
          if (!tall) { pyramid(x, 30, x + 9, 38, h + 2, 4, roof); return; }
          for (const [px, py] of [[x, 30], [x + 7.5, 30], [x, 36.5], [x + 7.5, 36.5]]) pyramid(px, py, px + 1.5, py + 1.5, h + 2, 10, spireMat, false);
          if (spire === 'needle') cone(x + 4.5, 34, 4.5, h + 2, 8, spireMat); else pyramid(x + 0.5, 30.5, x + 8.5, 37.5, h + 2, 9, spireMat);
        };
        const first = side ? 27 : 0, other = side ? 0 : 27;
        westTower(first, plan === 'single' ? th + 12 : th, true);
        if (plan === 'twin') westTower(other, th, true);
        else if (plan === 'uneven') westTower(other, th - 24, false);
        else westTower(other, 40, false);
        if (fleche) { panel(15, 10, ze + 18, 21, 16, ze + 40, 'cream', (tx, face, w) => arch(tx, (w >> 1) - 2, 8, 4, 9, { dark: true })); cone(18, 13, 3.5, ze + 40, 8, spireMat); }
      },
      // a whole back block: curtain wall, four round towers, gatehouse, keep and great hall
      castle() {
        const wh = r.pick([22, 26, 30]), th = wh + r.pick([16, 22]), kh = r.pick([64, 76, 88]), tr = r.pick([4, 4.5]);
        const square = r.chance(0.4), kx = side ? 23 : 7, hx = side ? 7 : 23, gx = r.pick([10, 16, 22]), cap = r.chance(0.35) ? roof : spireMat;
        rampart(4, 2, 40, 5, wh, 'yY'); rampart(2, 4, 5, 36, wh, 'xX');
        tower(square, 4, 4, tr, th, cap);
        // keep in one back corner, great hall in the other
        panel(kx, 7, 0, kx + 14, 21, kh, 'stone', (tx, face, w, hh) => { row(tx, 3, hh - 18, 4, 9, {}); row(tx, 2, hh - 38, 3, 9, {}); });
        merlons(kx, 7, kx + 14, 21, kh);
        const tx0 = r.pick([kx, kx + 14]), top = turret(tx0, 7, 3, kh + 16, { k: 5, roof: cap });
        pyramid(kx + 2, 9, kx + 12, 19, kh + 1, r.pick([3, 5]), roof);
        flag(tx0, 7, top + 3, flagCol);
        tower(square, 40, 4, tr, th, cap);
        // great hall and lodging along the inner walls
        vol(hx, 6, { w: 14, d: 11, nf: r.pick([2, 3]), gableFront: r.chance(0.5), chim: 1, dormers: 1 });
        vol(side ? 7 : 29, 19, { w: 9, d: 13, nf: 2, gableFront: true, chim: 1, wall: r.wpick(WALLS) });
        vol(side ? 27 : 7, 24, { w: 10, d: 9, nf: 1, knee: 5, gableFront: true, k: 2, chim: 1 });
        solid(21, 27, 0, 25, 31, 5, 'stone', 0); solid(22, 28, 5, 24, 30, 5.5, 'blue', 2);
        rampart(39, 4, 42, 36, wh, 'xX');
        rampart(4, 35, gx - 1, 38, wh, 'yY'); rampart(gx + 13, 35, 40, 38, wh, 'yY');
        // gatehouse
        panel(gx, 33, 0, gx + 12, 40, wh + 12, 'stone', (tx, face, w) => {
          if (face === 'py') { arch(tx, (w >> 1) - 7, 0, 14, 20, { dark: true }); for (let u = (w >> 1) - 6; u < (w >> 1) + 7; u += 3) for (let v = 9; v < 18; v++) tx.put(u, v, 'wood', 0); }
          row(tx, 2, wh + 1, 3, 7, {});
        });
        merlons(gx, 33, gx + 12, 40, wh + 12);
        turret(gx, 39, 3, th - 2, { k: 5, roof: cap }); turret(gx + 12, 39, 3, th - 2, { k: 5, roof: cap });
        tower(square, 4, 36, tr, th, cap); tower(square, 40, 36, tr, th, cap);
        banner(gx + 3, 40.25, wh + 8, flagCol === 'gold' ? 'red' : flagCol, 12); banner(gx + 7.5, 40.25, wh + 8, flagCol === 'gold' ? 'red' : flagCol, 12);
      },
    };
    function clock(tx, cu, cv, R) {
      for (let dv = -R - 1; dv <= R + 1; dv++) for (let du = -R - 1; du <= R + 1; du++) {
        const d = Math.hypot(du, dv);
        if (d <= R - 1) tx.raw(cu + du, cv + dv, C('cream', 4), C('cream', 3));
        else if (d <= R + 0.4) tx.put(cu + du, cv + dv, 'gold', 0);
      }
      for (let i = 0; i < R - 1; i++) tx.raw(cu, cv + i, C('ink', 0));
      for (let i = 1; i < R - 2; i++) tx.raw(cu + i, cv, C('ink', 0));
    }
    function solidLine(tx, v) { for (let u = 0; u < tx.w; u++) tx.put(u, v, 'cream', 0); }
    // raise a finished volume: shift its planes up by dz and move wall textures with it
    function lift(pcs, dz) {
      for (const pc of pcs) {
        for (let i = 0; i < pc.P.length; i += 4) pc.P[i + 3] += pc.P[i + 2] * dz;
        const faces = {};
        for (const k in pc.faces) {
          const f = { ...pc.faces[k] };
          for (const key of ['z0', 'zc']) if (f[key] !== undefined) f[key] += dz;
          faces[k] = f;
        }
        pc.faces = faces;
      }
    }

    if (look && look.form) more.build({ X, Y, r, side, roof, wall, spire: spireMat, flagCol, r2wall: () => r.wpick(WALLS), vol, piece, solid, panel, arch, row, rose, clock, merlons, rampart, pyramid, flag, banner, stepped }, look);
    else make[type]();
    if (look) more.restone(out, look.stone);
    // construction stage = storey band of the part, so every landmark rises bottom-up in at most 6 pops
    for (const pc of out) {
      const z0 = pieceBBox(pc)[2];
      pc.step = 1 + Math.min(5, Math.max(0, Math.floor((z0 + 2) / 18)));
      pc.b = owner;
    }
    const L = LANDMARKS[type];
    return { type, seed, X, Y, w: L.w, d: L.d, pieces: out, sprites, smoke };
  }

  return {
    LANDMARKS, genLandmark, turn, quarter, unturn, settle, backs, RAMPS, RAMP, HEX, RGB, IDX, C, MAT, NIGHT, KINDS, SIZES, rng, hashStr, ihash, bayer,
    genBuilding, adapt, buildPieces, heightOf, Tex, boxPlanes, Scene, render, place, post, overlay, fixedPixels, paintFixed, signRows, TAGART: { icons, gear, cloth, crate, pile, till }, makePiece: (pl, f, m) => new Piece(pl, f, m), projectBox, pieceBBox, text, SPR, SPRC, luma, LIGHT,
  };
});
