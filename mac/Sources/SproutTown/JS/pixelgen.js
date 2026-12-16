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
  };
  const HEX = [], IDX = {};
  function addHex(h) { if (!(h in IDX)) { IDX[h] = HEX.length; HEX.push(h); } return IDX[h]; }
  const RAMP = {};
  for (const k in RAMPS) RAMP[k] = RAMPS[k].map(addHex);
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

  // nearest palette colour helpers (for night / haze remaps)
  function nearest(rgb, exclude) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < RGB.length; i++) {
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
    for (let i = 0; i < HEX.length; i++) NIGHT[i] = nearest(mix(mix(RGB[i], [0, 0, 0], 0.24), navy, 0.32), glowSet);
    const sat = c => { const mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0; };
    const keep = f => new Set(RGB.map((c, i) => i).filter(i => !f(RGB[i])));
    const S1 = keep(c => sat(c) < 0.5 && luma(c) > 70), S2 = keep(c => sat(c) < 0.36 && luma(c) > 100);
    const S1n = keep(c => sat(c) < 0.6), S2n = keep(c => sat(c) < 0.45 && luma(c) < 120);
    const hz = RGB[IDX['c0cbdc']], hzN = RGB[IDX['3a4466']];
    for (let i = 0; i < HEX.length; i++) {
      HAZE1[i] = nearest(mix(RGB[i], hz, 0.22), S1); HAZE2[i] = nearest(mix(RGB[i], hz, 0.42), S2);
      HAZE1N[i] = nearest(mix(RGB[i], hzN, 0.25), S1n); HAZE2N[i] = nearest(mix(RGB[i], hzN, 0.45), S2n);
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
    if (this.cls === 'R') { this.lit[i] = this.sh[i] = C(m.r, m.d + (off | 0)); }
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
  function genBuilding(kind, size, seed) {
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
    if (kind === 'cottage') b.chim.n = 1, b.chim.big = true;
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
    const out = []; // pieces
    const swap = opt.front === 'px';
    const lod = opt.lod | 0;
    const r = rng(b.seed * 7 + 13); // detail stream (stable regardless of adapt())
    const W = b.w, D = b.d, H = heightOf(b);
    const wallMat = i => (i === 0 ? (b.groundStone ? 'stone' : b.wall) : (b.wall2 || b.wall));
    const tm = b.timberMat;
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
      if (i === 1) jf += b.jetty; if (i === 2) jf += b.jetty2;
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
    b.steps = step + 1;
    return out;
  }

  // kind-specific parts (canonical space)
  function feature(b, emit, g) {
    const { W, Yt, Ze, k, lod, r, CL } = g;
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
      const cx = ox + ow / 2, cy = y0 + 0.5, kk = 4, zt = z1 + kk * ow / 2;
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
    let skipTo = -1;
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
  function dormerTex(b, Wpx, h, cls, lod) {
    const tx = new Tex(Wpx, h, cls);
    tx.fill(b.wall2 || b.wall, 0);
    for (let v = 0; v < h; v++) { tx.put(0, v, b.timberMat, 0); tx.put(Wpx - 1, v, b.timberMat, 0); }
    if (lod < 2) drawSmall(tx, 2, 2, Wpx - 4, 4, cls, b, lod);
    return tx;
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
    const a = pc.anim; if (!a) return null;
    return [a.ax + (o[0] - a.ax - (a.dx || 0)) / a.sx, a.ay + (o[1] - a.ay - (a.dy || 0)) / a.sy, a.az + (o[2] - a.az) / a.sz, d[0] / a.sx, d[1] / a.sy, d[2] / a.sz];
  }

  const LIGHT = [-1, 1, 3.2]; // toward the light: screen-left, from above

  // render(scene, {rr, region:[x0,y0,x1,y1]}) re-renders only a screen rectangle into existing buffers,
  // so a construction site can animate at full frame rate over a cached town.
  function render(scene, opt = {}) {
    const W = scene.w, H = scene.h, ox = scene.ox, oy = scene.oy;
    let rr = opt.rr;
    if (!rr) rr = { out: new Uint8Array(W * H), depth: new Float32Array(W * H), pid: new Int32Array(W * H), bid: new Int32Array(W * H), cls: new Uint8Array(W * H), emit: new Uint8Array(W * H), ghost: new Uint8Array(W * H), W, H };
    const [rx0, ry0, rx1, ry1] = opt.region || [0, 0, W, H];
    const { out, depth, pid, bid, cls, emit, ghost } = rr;
    const pcs = scene.pieces.filter(p => !p.hidden);
    rr.pcs = pcs;
    const TS = 16, TW = Math.ceil(W / TS), TH = Math.ceil(H / TS), bins = new Map();
    pcs.forEach((pc, i) => {
      pc._i = i; if (!pc.bb) pc.bb = pieceBBox(pc);
      let bb = pc.bb;
      if (pc.anim) { const a = pc.anim; bb = [a.ax + (bb[0] - a.ax) * a.sx + (a.dx || 0), a.ay + (bb[1] - a.ay) * a.sy + (a.dy || 0), a.az + (bb[2] - a.az) * a.sz, a.ax + (bb[3] - a.ax) * a.sx + (a.dx || 0), a.ay + (bb[4] - a.ay) * a.sy + (a.dy || 0), a.az + (bb[5] - a.az) * a.sz]; }
      pc.wbb = bb;
      const s = projectBox(bb, ox, oy);
      if (s[2] < rx0 || s[0] > rx1 || s[3] < ry0 || s[1] > ry1) return;
      for (let ty = Math.max(0, s[1] / TS | 0); ty <= Math.min(TH - 1, s[3] / TS | 0); ty++)
        for (let tx = Math.max(0, s[0] / TS | 0); tx <= Math.min(TW - 1, s[2] / TS | 0); tx++) { const k = ty * TW + tx; let a = bins.get(k); if (!a) bins.set(k, a = []); a.push(pc); }
    });
    // world xy grid for shadow rays (solid pieces only)
    const G = 4, gx0 = -300, gy0 = -300, grid = new Map();
    let zTop = 0;
    pcs.forEach(pc => {
      if (pc.ghost || pc.noShadow) return;
      const bb = pc.wbb; if (bb[5] > zTop) zTop = bb[5];
      for (let gx = Math.floor((bb[0] - gx0) / G); gx <= Math.floor((bb[3] - gx0) / G); gx++)
        for (let gy = Math.floor((bb[1] - gy0) / G); gy <= Math.floor((bb[4] - gy0) / G); gy++) {
          const k = gx * 4096 + gy; let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(pc);
        }
    });
    let stamp = 1; const seen = new Int32Array(pcs.length);
    const L = LIGHT;
    function shadowed(px, py, pz) {
      stamp++;
      px += L[0] * 0.04; py += L[1] * 0.04; pz += L[2] * 0.04;
      for (let s = 0; s < 160; s++) {
        const x = px + L[0] * s * 0.5, y = py + L[1] * s * 0.5, z = pz + L[2] * s * 0.5;
        if (z > zTop) break;
        const a = grid.get(Math.floor((x - gx0) / G) * 4096 + Math.floor((y - gy0) / G)); if (!a) continue;
        for (const pc of a) {
          if (seen[pc._i] === stamp) continue; seen[pc._i] = stamp;
          let ok;
          if (pc.anim) { const r = animRay(pc, [px, py, pz], L); ok = blocks(pc, r[0], r[1], r[2], r[3], r[4], r[5]); }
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
          const pc = bin[j];
          let h, r = null;
          if (pc.anim) { r = animRay(pc, [o0, 0, o2], [1, 1, 2]); h = intersect(pc, r[0], r[1], r[2], r[3], r[4], r[5]); }
          else h = intersect(pc, o0, 0, o2, 1, 1, 2);
          if (!h) continue;
          if (pc.ghost) { if (h.t > gt) gt = h.t; continue; }
          if (h.t > bt) { bt = h.t; bf = h.f; best = pc; bo = r; }
        }
        ghost[i] = gt > bt ? 1 : 0;
        emit[i] = 0;
        if (best) {
          let hx, hy, hz;
          if (bo) { hx = bo[0] + bt * bo[3]; hy = bo[1] + bt * bo[4]; hz = bo[2] + bt * bo[5]; }
          else { hx = o0 + bt; hy = bt; hz = o2 + 2 * bt; }
          const wx = o0 + bt, wy = bt, wz = o2 + 2 * bt;
          const fid = best.F[bf];
          const surf = best.faces[fid];
          const fw = best.swap ? (SWAPID[fid] || fid) : fid;
          const fc = FACE_CLASS[fw] || 'R';
          let lx = hx - best.X, ly = hy - best.Y;
          if (best.swap) { const t = lx; lx = ly; ly = t; }
          let sh = false;
          if (fc !== 'R' && !opt.noShadow) sh = shadowed(wx, wy, wz);
          const c = shade(best, surf, fid, fc, lx, ly, hz, sh, px, py);
          out[i] = c.col; emit[i] = c.em;
          depth[i] = wx + wy + wz; pid[i] = best._i; bid[i] = best.b ? best.b.uid | 0 : -1; cls[i] = 2;
        } else {
          const t = (sy - sx / 2) / 2; // ground z = 0
          const gxw = o0 + t, gyw = t;
          const gcol = groundFn(gxw, gyw, px, py, scene);
          pid[i] = -1; bid[i] = -1;
          if (gcol < 0) { cls[i] = 0; out[i] = 0; depth[i] = -1e9; continue; }
          const sh = !opt.noShadow && shadowed(gxw, gyw, 0.0);
          out[i] = sh ? groundShadow(gcol) : gcol;
          depth[i] = gxw + gyw; cls[i] = 1;
        }
      }
    }
    return rr;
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
      R.col = sh ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
    }
    if (surf.t === 'roof' || surf.t === 'hip') {
      const tx = surf.tex;
      let u, v;
      if (surf.t === 'hip') {
        if (surf.yc !== undefined) { u = Math.floor(2 * (x - surf.x0) + 1e-6); v = Math.floor((surf.zc + surf.kh * (surf.yc - y) - z) * 0 + (surf.yc - y) * (2 + surf.kh) + 1e-6); }
        else { u = Math.floor(2 * (y) + 1e-6); v = Math.floor((surf.xc - x) * (2 + surf.kh) + 1e-6); }
        v = tx.h - 1 - ((v % tx.h) + tx.h) % tx.h;
      } else if (surf.axis === 'x') { u = Math.floor(2 * (x - surf.x0) + 1e-6); v = Math.floor((y - surf.ridge) * (2 + surf.k) + 1e-6); }
      else { u = Math.floor(2 * (surf.y0 - y) + 1e-6); v = Math.floor((x - surf.ridge) * (2 + surf.k) + 1e-6); }
      u = u < 0 ? 0 : u >= tx.w ? tx.w - 1 : u; v = v < 0 ? 0 : v >= tx.h ? tx.h - 1 : v;
      const i = v * tx.w + u;
      R.col = sh ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;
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
      if (cls[i] === 0) c = scene.backdrop ? scene.backdrop[i] : skyCol(scene, px, py);
      else if (cls[i] === 2) {
        // selective outline: silhouette against sky, and the top edge over a much farther building
        const b = rr.pcs[pid[i]] && rr.pcs[pid[i]].b;
        if (!(b && (b.lod | 0) >= 2)) {
          const up = py > 0 ? i - W : -1;
          let edge = (up >= 0 && cls[up] === 0) || (px > 0 && cls[i - 1] === 0) || (px < W - 1 && cls[i + 1] === 0);
          if (!edge && up >= 0 && cls[up] === 2 && bid[up] !== bid[i] && depth[i] - depth[up] > 6) edge = true;
          if (edge) c = outlineOf(c);
        }
      }
      F[i] = finish(scene, rr, i, px, py, c, cls[i] === 2 ? emit[i] : 0, night);
      if (ghost[i]) {
        const edge = (px > 0 && !ghost[i - 1]) || (px < W - 1 && !ghost[i + 1]) || (py > 0 && !ghost[i - W]) || (py < H - 1 && !ghost[i + W]);
        F[i] = edge ? C('pale', 4) : ghostCol(scene, px, py, F[i], rr, i);
      }
    }
    if (night) for (const l of scene.lights) lightPool(scene, rr, l, [rx0, ry0, rx1, ry1]);
    if (opt.sprites !== false) for (const s of scene.sprites) drawSprite(scene, rr, s);
    return F;
  }
  function overlay(scene, rr, target) {
    rr.target = target; for (const s of scene.sprites) drawSprite(scene, rr, s); rr.target = null;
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
      const on = b ? ihash(b.uid | 0, (px >> 2) + (py >> 3) * 7, 3) < 0.62 : true;
      return on ? (ihash(px, py, 1) < 0.15 ? C('glow', 3) : C('glow', 2)) : C('ink', 1);
    }
    if (em === 3) return ihash(px, py, (scene.frame | 0)) < 0.3 ? C('glow', 3) : C('glow', 2);
    return NIGHT[c];
  }
  function ghostCol(scene, px, py, c, rr, i) {
    // blueprint preview of parts not yet built: sparse dither over what is behind
    return (px % 4 === 0 && py % 2 === 0) || ((px + 2 * py) % 8 === 0) ? C('pale', 4) : c;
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
      if (d < 0.5 || bayer(px, py) > (d - 0.5) / 0.5) out[i] = lift(out[i], d < 0.3 ? 2 : 1);
    }
  }
  const UP = new Uint8Array(HEX.length);
  (function () { for (let i = 0; i < HEX.length; i++) UP[i] = nearest(mix(RGB[i], [255, 190, 90], 0.35)); })();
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
    worker: [ // 5x9, two walk frames + two hammer frames (rows top->bottom)
      ['..h..', '.hhh.', '..s..', '.bbb.', 'sbbbs', '.bbb.', '.p.p.', '.p.p.', '.f.f.'],
      ['..h..', '.hhh.', '..s..', '.bbb.', 'sbbbs', '.bbb.', '.pp..', 'p..p.', 'f...f'],
      ['..h..', '.hhh.', '..s.m', '.bbbm', 'sbbbs', '.bbb.', '.p.p.', '.p.p.', '.f.f.'],
      ['..h..', '.hhh.', '..s..', '.bbb.', 'sbbbsmm', '.bbb.', '.p.p.', '.p.p.', '.f.f.'],
    ],
    lens: ['.ggg.', 'gkkkg', 'gkwkg', 'gkkkg', '.ggg.'],
    book: ['rrrr.', 'rwwr.', 'rwwr.', 'rrrr.', '.....'],
    crate: ['wwwww', 'wkwkw', 'wwwww', 'wkwkw', 'wwwww'],
    anvil: ['.....', 'kkkkk', '.kkk.', '.kkk.', 'kkkkk'],
    clock: ['.ggg.', 'gwkwg', 'gwkkg', 'gwwwg', '.ggg.'],
    tree: null,
  };
  const SPRC = { h: ['red', 2], s: ['rose', 3], b: ['blue', 2], p: ['wood', 1], f: ['ink', 0], m: ['slate', 3], g: ['gold', 2], k: ['ink', 1], w: ['cream', 4], r: ['red', 2], o: ['wood', 2], i: ['ink', 2], c: ['cream', 3] };
  function signRows(icon) {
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

  function drawSprite(scene, rr, s) {
    const { depth, cls, W, H } = rr, out = rr.target || rr.final;
    const night = scene.time === 'dusk';
    const sx = s.screen?.x ?? Math.round(2 * (s.x - s.y) + scene.ox);
    const sy = s.screen?.y ?? Math.round(s.x + s.y - s.z + scene.oy);
    const dz = s.x + s.y + s.z + (s.bias || 0);
    const put = (px, py, col, force) => {
      if (px < 0 || py < 0 || px >= W || py >= H) return;
      const i = py * W + px;
      if (!force && cls[i] === 2 && depth[i] > dz + 0.5) return;
      if (s.ui || s.lit) { out[i] = col; return; }
      if (s.type === 'tree' && scene.haze && dz < scene.haze[0]) {
        const far = dz < scene.haze[1];
        col = (night ? (far ? HAZE2N : HAZE1N) : (far ? HAZE2 : HAZE1))[col];
      }
      if (night) col = NIGHT[col];
      out[i] = col;
    };
    if (s.type === 'grid') {
      const rows = s.rows, h = rows.length;
      for (let y = 0; y < h; y++) for (let x = 0; x < rows[y].length; x++) {
        const ch = rows[y][x]; if (ch === '.') continue;
        const m = (s.map || SPRC)[ch]; if (!m) continue;
        put(sx + x - (s.ax | 0), sy + y - h + 1 + (s.ay | 0), C(m[0], m[1]), s.ui);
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
    } else if (s.type === 'ghost') {
      // blueprint preview: dithered outline of the final silhouette
      for (const [px, py] of s.pts) if (((px + py) & 1) === 0) put(px, py, C('pale', 4), true);
    }
  }
  function drawTree(s, sx, sy, put) {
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

  return {
    RAMPS, RAMP, HEX, RGB, IDX, C, MAT, NIGHT, KINDS, SIZES, rng, hashStr, ihash, bayer,
    genBuilding, adapt, buildPieces, heightOf, Scene, render, post, overlay, signRows, makePiece: (pl, f, m) => new Piece(pl, f, m), projectBox, pieceBBox, text, SPR, SPRC, luma, LIGHT,
  };
});
