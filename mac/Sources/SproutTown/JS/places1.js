/* Great trees, lakes and markets. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, { C, ihash } = P, { MAKE, NAMES } = root.Places, { windows, door, band, timber, SALE, CLOTHS, WALLS, ROOFS, TEX, range, TAU, UP, h2, pane } = root.Places.tools;
  const flags = (x, y, big = 2) => { const a = Math.floor(x / big), b = Math.floor(y / big), j = x - a * big < .3 || y - b * big < .3, h = ihash(a, b, 2); return C('path', j ? 1 : h < .16 ? 4 : h > .86 ? 2 : 3); };
  const lawn = (x, y) => { const h = h2(x, y, 9); return C('grass', h < .05 ? 3 : h > .985 ? 1 : 2); };
  const earth = (x, y) => { const h = h2(x * 1.4, y * 1.4, 4); return C('path', h < .2 ? 1 : h > .9 ? 3 : 2); };
  const near = (x, y, cx, cy, R, rough = .6) => Math.hypot(x - cx, y - cy) + (h2(x * 2, y * 2, 6) - .5) * rough < R;
  root.Places.ground = { flags, lawn, earth, near, water };

  // ================================================================== 큰 나무
  // A trunk that widens at the foot, leans by `lean` pixels, and splits towards the crown.
  function stem(H, wide, o = {}, g = 1) {
    H *= g; wide *= g; if (g !== 1) o = { ...o, lean: (o.lean || 0) * g, bend: (o.bend || 0) * g, limbs: (o.limbs || []).map(l => l.map(v => v * g)) };
    const [ramp, up] = o.bark || ['wood', 0];
    return (dot, sx, sy) => {
      const limb = (x0, y0, x1, y1, w0, w1) => { const n = Math.ceil(Math.abs(y1 - y0)) || 1; for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t + Math.sin(t * 3) * (o.bend || 0), w = w0 + (w1 - w0) * t; for (let j = -Math.round(w); j <= Math.round(w); j++) { const f = (j + w) / (2 * w || 1), g = ihash(j + 9, Math.floor((y0 - (y0 - y1) * t) / 3), 5); dot(Math.round(sx + x + j), Math.round(sy + y0 + (y1 - y0) * t), C(ramp, up + (f < .22 ? 3 : f < .55 ? 2 : f < .8 ? 1 : 0) - (g < .16 ? 1 : 0))); } } };
      for (const [a, b, w] of o.limbs || []) limb((o.lean || 0) * .6, -H * .55, a, b, w, 1);
      for (let y = 0; y <= Math.round(H); y++) { const t = y / H, w = wide * (1 - t * .4) + (y < 7 ? (7 - y) * .5 : 0), x = (o.lean || 0) * t + Math.sin(t * 3) * (o.bend || 0); for (let j = -Math.round(w); j <= Math.round(w); j++) { const f = (j + w) / (2 * w), g = ihash(j + 9, y >> 2, 5); if (y < 2 && ihash(j, y, 8) < .3) continue; dot(Math.round(sx + x + j), sy - y + (y < 5 ? Math.round(Math.abs(j) * .22) : 0), C(ramp, up + (f < .2 ? 3 : f < .52 ? 2 : f < .8 ? 1 : 0) - (g < .18 ? 1 : 0))); } }
      if (o.hollow) for (let y = 0; y < 13; y++) for (let j = -3; j <= 3; j++) if (Math.abs(j) < 3.4 - Math.max(0, y - 8) * .7) dot(sx + j - 1, sy + 1 - y, y < 11 && Math.abs(j) < 2 ? C(o.lit ? 'glow' : 'ink', o.lit ? 2 : 1) : C('ink', 0));
    };
  }
  const cloud = (r, n, R, z, spread, size, flat = 1) => range(n).map(i => { const t = i * 2.4 + r.f() * .6, q = Math.sqrt((i + .5) / n) * R * spread; return [Math.cos(t) * q, Math.sin(t) * q, z + (1 - q / R) * R * flat + r.f() * 4, size * (.8 + r.f() * .4)]; });
  const drop = (k, r, n, R, col, cx = 10, cy = 10) => range(n).forEach(() => { const t = r.f() * TAU, q = Math.sqrt(r.f()) * R; k.put({ type: 'px', x: cx + Math.cos(t) * q, y: cy + Math.sin(t) * q, z: 0, bias: .2, col: C(...r.pick(col)) }); });
  // A round seat about the trunk.
  const seat = (k, R, cx = 10, cy = 10, mat = 'oak') => k.drum(cx, cy, R, 0, R, 3, mat, (a) => (a + 40) % 4 === 0 ? -1 : 0, (x, y) => Math.floor(Math.hypot(x - cx, y - cy) * 2) % 3 ? [mat, 0] : [mat, -1]);
  NAMES.tree = '큰 나무';
  MAKE.tree = { size: [20, 20], forms: {
    zelkova(k, r) {
      const n = r.int(9, 12), R = 10.5 + r.f() * 2; seat(k, 4.4);
      k.foliage(10, 10, { stem: stem(30, 4, { limbs: [[-13, -38, 2.4], [14, -40, 2.4], [-4, -44, 2]] }, 1.34), balls: cloud(r, n, R, 36, .92, 10, .9).concat([[-6, -6, 40, 11], [0, 0, 56, 11]]), ramp: r.pick([['leaf', 0], ['spring', 0], ['leaf', 0]]), grow: 1.34, seed: k.seed, shade: 26, bias: 9 });
      k.box(1.5, 14.5, 0, 6.5, 18.5, 2.5, 'oak', { tex: 'plank' }); k.crowd(2, [[4, 16]]); k.crowd(3, [[14, 14], [16, 9], [13.5, 17]]); k.lamp(18, 17);
      return (x, y) => near(x, y, 10, 10, 9, 1.4) ? earth(x, y) : -1;
    },
    ginkgo(k, r) {
      const H = r.int(4, 6);
      k.foliage(10, 10, { stem: stem(26, 3, { limbs: [[-7, -32, 1.6], [7, -34, 1.6]] }, 1.25), balls: range(H * 3).map(i => { const f = Math.floor(i / 3) / H, t = i * 2.1; return [Math.cos(t) * (1 - f) * 5, Math.sin(t) * (1 - f) * 5, 24 + f * 52, 5 + (1 - f) * 6.5]; }), ramp: ['gold', 0], grow: 1.25, seed: k.seed, shade: 15, bias: 7 });
      drop(k, r, 120, 9.4, [['gold', 2], ['gold', 3], ['gold', 1]]); k.box(6.5, 6.5, 0, 13.5, 13.5, 2, 'stone', { tex: 'stone', top: 'lawn' }); k.bench(3, 16.5); k.crowd(3, [[4, 14], [15, 15], [16, 7]]);
      return (x, y) => near(x, y, 10, 10, 8.6, 1.6) ? flags(x, y) : -1;
    },
    cherry(k, r) {
      const lean = r.pick([-5, 5]);
      k.foliage(10, 10, { stem: stem(22, 3.4, { lean, limbs: [[-17, -30, 2], [17, -31, 2], [lean, -38, 2]], bark: ['oxblood', 0] }, 1.2), balls: cloud(r, 13, 11, 25, 1, 8.4, .7), ramp: ['blossom', 0], grow: 1.2, seed: k.seed, shade: 25, bias: 9 });
      drop(k, r, 110, 11, [['blossom', 3], ['blossom', 4], ['blossom', 2]]);
      for (const [x, y] of [[3, 14], [14, 15.5]]) { k.box(x, y, 0, x + 4, y + 3, .5, 'cRed', { top: (a, b) => [(Math.floor(a) + Math.floor(b)) % 2 ? 'cRed' : 'cWhite', 0] }); k.person(x + 1.2, y + 1.6, 'rest'); k.person(x + 3, y + 1.4, 'rest'); }
      k.post(1, 6, 0, 18, 'oak'); k.post(18.5, 18.5, 0, 18, 'oak'); k.line([1, 6, 18], [18.5, 18.5, 18], 5, 'lantern', 3); k.crowd(2, [[9, 18]]);
      return (x, y) => lawn(x, y);
    },
    pine(k, r) {
      const d = r.pick([-1, 1]), pads = [[0, 0, 56, 10], [-5 * d, 3 * d, 44, 9], [5 * d, -4 * d, 40, 9], [-7 * d, 5 * d, 30, 7.5], [7 * d, -1 * d, 27, 7.5], [2 * d, 6 * d, 35, 7]];
      k.foliage(10, 10, { stem: stem(48, 2.6, { lean: 0, bend: 5 * d, limbs: pads.slice(1).map(([a, b, z]) => [2 * (a - b) * .8, -z + 2, 1.3]), bark: ['oxblood', 0] }, 1.25), balls: pads.flatMap(([a, b, z, s]) => [[a - 2, b, z, s * .7], [a + 2.4, b, z + 1, s * .7], [a, b, z + 3, s * .82], [a, b + 2, z, s * .7]]), ramp: ['green', 0], squash: 1.7, grow: 1.25, seed: k.seed, shade: 17, bias: 7 });
      for (const [x, y, w, h] of [[4, 13, 3, 5], [12.5, 13.5, 4, 7], [14, 5, 3, 4]]) k.prism(k.circle(x + w / 2, y + w / 2, w * .6, 6, r.f()), 0, h, 'rock', { tex: 'none' });
      k.box(3, 17, 0, 6, 18.2, 12, 'limestone', { py: [band(3, 'stone', 0), band(6, 'stone', 0), band(9, 'stone', 0)] }); k.crowd(2, [[9, 17.5], [17, 15]]);
      return (x, y) => near(x, y, 10, 10, 8, 2) ? C('grass', h2(x * 2, y * 2, 3) < .3 ? 1 : 2) : -1;
    },
    house(k, r) {
      const wall = r.pick(['cream', 'rose', 'mint']), roof = r.pick(['tile', 'plum', 'thatch']);
      k.foliage(10, 9, { stem: stem(34, 4.4, { limbs: [[-14, -46, 2.6], [15, -48, 2.6]] }), balls: cloud(r, 10, 9.6, 50, .95, 9.5, .95), ramp: ['leaf', 0], seed: k.seed, shade: 24, bias: 5 });
      k.box(4, 11, 26, 16, 18, 27.5, 'oak', { tex: 'board' }); for (const [x, y] of [[5, 17.4], [15, 17.4]]) k.beam([x, y, 26], [10, 11, 12], .6, 'beam');
      k.box(5.5, 11.5, 27.5, 13, 16.5, 40, wall, { all: [timber(6, 0, 12, 'beam'), windows(2, 4, 3, 5, { grid: true })], py: [door(.75, 4, 9, 'cBlue'), windows(2, 4, 3, 5, { skip: i => i === 1 }), timber(8, 0, 12, 'beam')] }); k.gable(5.5, 11.5, 13, 16.5, 40, 3.2, 'x', roof, { wall });
      k.fence([4, 17.7], [16, 17.7], 0); for (const x of range(7)) k.post(4.3 + x * 1.9, 17.7, 27, 32, 'oak', .35); k.beam([4, 17.7, 32], [16, 17.7, 32], .35, 'oak');
      k.beam([14, 18, 27], [14, 19.6, 0], .3, 'oak'); k.beam([15.4, 18, 27], [15.4, 19.6, 0], .3, 'oak'); for (const i of range(8)) k.beam([14, 18 + i * .2, 25 - i * 3.3], [15.4, 18 + i * .2, 25 - i * 3.3], .3, 'oak');
      k.person(14.6, 16.6); k.sprites.at(-1).z = 27.5; k.crowd(2, [[5, 18], [17.5, 13]]); k.lamp(2, 17);
      return (x, y) => near(x, y, 10, 12, 8, 1.6) ? earth(x, y) : -1;
    },
    willow(k, r) {
      const n = 76;
      k.foliage(10, 9, { stem: stem(28, 3.4, { lean: -3, limbs: [[-12, -40, 2], [11, -42, 2]] }, 1.25), balls: cloud(r, 9, 8, 34, 1, 8, 1), ramp: ['spring', 0], grow: 1.25, seed: k.seed, shade: 21, bias: 8, after(dot, sx, sy) {
        for (const i of range(n)) { const t = i / n * 2 - 1, x = Math.round(t * 31), top = -43 - Math.round(Math.sqrt(1 - t * t) * 11), L = 24 + Math.round(ihash(i, k.seed, 3) * 14 * (1 - Math.abs(t) * .3)); if (ihash(i, 5, k.seed) < .22) continue; for (let y = 0; y < L; y++) dot(sx + x + Math.round(Math.sin(y / 7 + i) * .6), sy + top + y, C('spring', (y > L - 4 ? 3 : (i + (y >> 2)) % 3) + (t < -.3 ? 1 : 0))); } } });
      k.bench(2, 14.5); k.crowd(2, [[3.4, 17.6], [18, 5]]);
      return (x, y, px, py) => { const d = Math.hypot((x - 13) / 7, (y - 13) / 5.4); return d < 1 ? C('sky', d > .86 ? 1 : (py + (px >> 3)) % 5 === 0 ? 1 : 0) : d < 1.12 ? C('path', 2) : lawn(x, y); };
    },
    ancient(k, r) {
      k.foliage(10, 10, { stem: stem(38, 6, { hollow: true, lit: true, limbs: [[-20, -48, 3], [21, -50, 3], [3, -58, 3]] }, 1.28), balls: cloud(r, 12, 10.5, 48, 1, 9, .8), ramp: r.pick([['maple', 0], ['maple', 0], ['moss', 0]]), grow: 1.28, seed: k.seed, shade: 26, bias: 8 });
      drop(k, r, 70, 10, [['maple', 2], ['maple', 3], ['maple', 1]]); for (const i of range(9)) { const t = i / 9 * TAU + .3; if (Math.sin(t) + Math.cos(t) > 1.25) continue; k.prism(k.circle(10 + Math.cos(t) * 8, 10 + Math.sin(t) * 8, .9, 5, t), 0, 4 + (i % 3) * 2, 'rock'); }
      k.crowd(2, [[12, 15.5]]); k.lamp(3.5, 14.5); k.lights.push([k.X + 11, k.Y + 11, 0, 9]);
      return (x, y) => near(x, y, 10, 10, 9, 1.4) ? C('moss', h2(x * 2, y * 2, 4) < .3 ? 2 : 1) : -1;
    }
  } };

  // ================================================================== 호수
  function shore(r, cx, cy, a, b) { const p = [r.f() * 6, r.f() * 6, r.f() * 6], m = [.05 + r.f() * .06, .04 + r.f() * .06, .02 + r.f() * .04]; return (x, y) => { const t = Math.atan2(y - cy, x - cx); return Math.hypot((x - cx) / a, (y - cy) / b) / (1 + m[0] * Math.sin(2 * t + p[0]) + m[1] * Math.sin(3 * t + p[1]) + m[2] * Math.sin(5 * t + p[2])); }; }
  // How the water looks `d` of the way to the shore; ripples run level on the screen whichever way the town is turned.
  function water(d, px, py, x, y) {
    const q = d + (h2(px >> 1, py, 7) - .5) * .05; if (q > .965) return C('sky', 3); if (q > .92) return C('sky', 1);
    const wave = ihash(Math.floor((px + (py % 3) * 5) / 6), py, 13);
    if (q > .6) return C('lake', wave > .955 ? 4 : wave > .87 ? 3 : 2);
    return wave > .97 ? C('lake', 3) : q > .46 && P.bayer(px, py) < (q - .46) / .14 ? C('lake', 2) : wave > .9 ? C('lake', 2) : C('lake', 1);
  }
  const wet = (f, bank = 'sand') => (x, y, px, py) => { const d = f(x, y); if (d < 1) return water(d, px, py, x, y); if (d < 1.045) return C(bank === 'sand' ? 'cream' : 'path', bank === 'sand' ? 2 : 0); if (d < 1.12 + (h2(x * 2, y * 2, 3) - .5) * .06) return bank === 'sand' ? C('cream', h2(x * 2, y * 2, 8) < .2 ? 4 : 3) : C('grass', 1); return lawn(x, y); };
  const at = (r, f, lo, hi, w, d) => { for (let i = 0; i < 400; i++) { const x = r.f() * w, y = r.f() * d, q = f(x, y); if (q > lo && q < hi) return [x, y]; } return [w / 2, d / 2]; };
  const REEDS = { type: 'grid', ax: 3, bias: 1, rows: ['b...v..', 'b.v.g..', 'g.v.g.b', 'g.g.gvg', 'gvgvg.g', '.gvgvgg'], map: { b: ['wood', 3], g: ['grass', 1], v: ['grass', 3] } };
  const DUCK = { type: 'grid', ax: 3, bias: 0, rows: ['...kk.', '...kko', 'bwww..', '.www..'], map: { k: ['green', 1], o: ['gold', 2], w: ['pale', 3], b: ['wood', 3] } };
  const SWAN = { type: 'grid', ax: 4, bias: 0, rows: ['.....wwo', '.....w..', '.....w..', 'w.wwww..', 'wwwwwww.', '.wwwww..', '..sss...'], map: { w: ['pale', 4], o: ['maple', 2], s: ['sky', 2] } };
  const wild = (k, r, f, w, d, { reeds = 10, ducks = 3, bushes = 3, trees = 2, swan = false } = {}) => {
    range(reeds).forEach(() => { const [x, y] = at(r, f, .97, 1.1, w, d); k.put({ ...REEDS, x, y, z: 0 }); }); range(ducks).forEach(() => { const [x, y] = at(r, f, .2, .8, w, d); k.put({ ...(swan ? SWAN : DUCK), x, y, z: 0 }); });
    range(bushes).forEach(() => { const [x, y] = at(r, f, 1.16, 1.4, w, d); if (x > 2 && y > 2 && x < w - 2 && y < d - 2) k.bush(x, y, 2 + r.f()); }); range(trees).forEach(() => { const [x, y] = at(r, f, 1.2, 1.5, w, d); if (x > 3 && y > 3 && x + y < (w + d) * .62) k.tree(x, y, 4 + r.f() * 3); });
  };
  function boat(k, x, y, col, across, sail) {
    const L = 6, W = 2.4, p = [[0, .3], [L - 1.6, 0], [L, W / 2], [L - 1.6, W], [0, W - .3]], place = across ? p.map(([a, b]) => [x + b, y + a]).reverse() : p.map(([a, b]) => [x + a, y + b]);
    k.prism(place, 0, 3, 'oak', { tex: 'board', side: (i, u, v) => v === 2 ? [col, 0] : undefined, top: () => ['beam', -1] }); const [bx, by] = across ? [x + .3, y + 2] : [x + 2, y + .3]; k.box(bx, by, 2.4, bx + (across ? 1.8 : .8), by + (across ? .8 : 1.8), 3.4, 'oak');
    if (sail) { const cx = x + (across ? W / 2 : 3), cy = y + (across ? 3 : W / 2); k.post(cx, cy, 3, 30, 'oak', .4); k.solid(across ? [[1, 0, 0, cx + .15, 'px'], [-1, 0, 0, .15 - cx, 'nx'], [0, -1, 0, -cy - .2, 'ny'], [0, 4, 1, 28 + 4 * cy, 'sy'], [0, 0, -1, -7, 'nz']] : [[0, 1, 0, cy + .15, 'py'], [0, -1, 0, .15 - cy, 'ny'], [-1, 0, 0, -cx - .2, 'nx'], [4, 0, 1, 28 + 4 * cx, 'sx'], [0, 0, -1, -7, 'nz']], (id, a, b, z) => [Math.floor(z / 4) % 2 ? sail : 'cWhite', 0]); }
  }
  // Boards on posts along x or y.
  function pier(k, x0, y0, x1, y1, z = 3) { const across = y1 - y0 > x1 - x0; k.box(x0, y0, z - 1, x1, y1, z, 'oak', { top: (x, y) => [Math.floor((across ? y : x) * 2) % 3 ? 'oak' : 'beam', Math.floor((across ? y : x) * 2) % 3 ? 0 : 1] }); const L = across ? y1 - y0 : x1 - x0; for (let i = 0; i <= Math.round(L / 3); i++) { const t = Math.min(L - .4, i * 3); for (const s of [0, 1]) { const px = across ? (s ? x1 : x0) : x0 + t, py = across ? y0 + t : (s ? y1 : y0); k.box(px - .25, py - .25, 0, px + .25, py + .25, z + 2.5, 'beam'); } } }
  // A humped bridge along x.
  function bridge(k, x0, x1, y, w = 3.4, rise = 7, mat = 'oak', rail = 'cRed') { const n = 9, z = t => 1.5 + rise * Math.sin(Math.PI * t); for (const i of range(n)) { const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, h = z((i + .5) / n); k.box(a, y, Math.max(0, h - 2), b, y + w, h, mat, { top: x => [mat, Math.floor(x * 2) % 3 ? 0 : -1] }); for (const s of [y, y + w - .35]) { k.box(a, s, h, a + .45, s + .35, h + 5, rail); k.beam([a, s + .17, h + 4.6], [b, s + .17, z((i + 1.5) / n) + 4.6], .4, rail); } } }
  function pavilion(k, cx, cy, R, z0, h, roof, pole = 'cRed') { k.prism(k.circle(cx, cy, R + .8, 8, .39), 0, z0, 'stone', { tex: 'stone', top: () => ['flag', 1] }); for (const [x, y] of k.circle(cx, cy, R, 6, .26)) k.post(x, y, z0, z0 + h, pole, .6); k.drum(cx, cy, R + 1.6, z0 + h, .6, z0 + h + R * 2.6, roof, (a, z) => (a + 80) % 5 === 0 ? -1 : k.rings(z)); k.finial(cx, cy, z0 + h + R * 2.6); }
  const LW = 44, LD = 42;
  NAMES.lake = '호수';
  MAKE.lake = { size: [LW, LD], forms: {
    island(k, r) {
      const f = shore(r, 22, 21, 19, 17.5), isle = (x, y) => Math.hypot((x - 22) / 6.6, (y - 19) / 6.2), roof = r.pick(['copper', 'slate', 'tile']);
      pavilion(k, 22, 19, 3.6, 3, 14, roof); bridge(k, 28, 41, 17.6, 3.2, 6, 'oak', r.pick(['cRed', 'cBlue', 'cWhite'])); k.crowd(3, [[22, 20], [40.5, 19], [35, 38]]); k.tree(17.6, 16.4, 3.4); wild(k, r, f, LW, LD, { reeds: 9, ducks: 3, swan: r.chance(.6), bushes: 4, trees: 3 }); k.lamp(42, 16); k.lamp(42, 22);
      return (x, y, px, py) => { const i = isle(x, y); return i < .88 ? lawn(x, y) : i < 1 ? C('cream', 3) : i < 1.12 ? C('sky', 2) : wet(f)(x, y, px, py); };
    },
    harbour(k, r) {
      const f = shore(r, 21, 21, 18.5, 17), cols = r.pick([['cRed', 'cBlue', 'cGold'], ['cGreen', 'cPlum', 'cWhite'], ['cBlue', 'cOrange', 'cMint']]);
      pier(k, 24, 24, 27, 40); pier(k, 15, 26, 24, 28.6); boat(k, 29, 25, cols[0], true, cols[0]); boat(k, 16, 30.5, cols[1], false); boat(k, 9, 18, cols[2], false, r.chance(.6) ? cols[2] : null); boat(k, 28.6, 34, cols[1], true);
      const wall = r.pick(['cream', 'azure', 'cream']); k.box(33, 34, 0, 41.5, 40.5, 13, wall, { tex: 'board', all: [windows(2, 5, 3, 5, { grid: true })], ny: [door(.5, 7, 10, 'cBlue')], nx: [door(.5, 5, 9, cols[0])], py: [windows(2, 5, 3, 5, { grid: true })] }); k.gable(33, 34, 41.5, 40.5, 13, 3, 'x', r.pick(ROOFS), { wall });
      for (const [x, y] of [[31, 38], [30, 40.5], [22, 41]]) k.barrel(x, y); k.crowd(4, [[25.5, 36], [20, 27.5], [27, 41], [12, 40]]); wild(k, r, f, LW, LD, { reeds: 8, ducks: 2, bushes: 3, trees: 3 });
      return wet(f);
    },
    lotus(k, r) {
      const f = shore(r, 22, 21, 18.5, 17), pink = r.pick([['blossom', 3], ['pale', 4], ['lilac', 3]]);
      range(34).forEach(() => { const [x, y] = at(r, f, .25, .9, LW, LD), big = r.chance(.6); k.put({ type: 'grid', x, y, z: 0, ax: 3, bias: -.4, rows: big ? ['.gggg.', 'gvvgg.', 'ggggdd', '.dddd.'] : ['ggv.', 'gggd', '.dd.'], map: { g: ['leaf', 2], v: ['leaf', 3], d: ['leaf', 1] } }); if (r.chance(.45)) k.put({ type: 'grid', x: x + .2, y: y + .2, z: 1, ax: 2, bias: 1, rows: ['..p..', '.pwp.', 'pwywp', '.ppp.'], map: { p: pink, w: ['blossom', 4], y: ['gold', 3] } }); });
      for (const i of range(9)) { const t = i / 8, x = 6 + t * 32, y = 24 + Math.sin(t * 5 + r.f()) * 4; k.prism(k.circle(x, y, 1.9, 7, i), 0, 1.8, 'rock', { top: () => ['stone', 1] }); if (i === 4 || i === 6) k.person(x, y); }
      wild(k, r, f, LW, LD, { reeds: 16, ducks: 2, bushes: 5, trees: 2 }); k.bench(14, 39.5); k.crowd(2, [[16, 41]]); pavilion(k, 8, 7, 3, 2, 13, r.pick(['tile', 'copper', 'thatch']), 'oak');
      return wet(f, 'grass');
    },
    falls(k, r) {
      const f = shore(r, 23, 24, 17, 15.5), H = r.int(34, 42);
      for (const [x, y, R, h] of [[12, 5, 7, H * .72], [20, 4.6, 6.5, H], [28, 5, 6.5, H * .86], [35, 7, 5.5, H * .5], [6, 11, 5, H * .42], [4, 17, 3.4, H * .2], [39.5, 11, 3, H * .22]]) k.prism(k.circle(x, y, R, 7, x), 0, h, 'rock', { side: (i, u, v) => [v > h - 3 ? 'lawn' : 'rock', v > h - 3 ? 0 : ihash(u >> 2, v >> 2, i) < .25 ? -1 : ihash(u >> 1, v >> 3, i) > .86 ? 1 : 0], top: (a, b) => ['lawn', h2(a, b) < .12 ? 1 : 0] });
      k.box(20.5, 8.6, 0, 26.5, 11.6, H * .84, 'pool', { all: [(u, v) => { const q = ihash(u, (v >> 3), 3); return [q < .35 ? 'foam' : 'pool', q > .8 ? -1 : 0]; }], top: 'foam' });
      range(26).forEach(() => k.put({ type: 'px', x: 19.5 + r.f() * 8, y: 12 + r.f() * 2, z: r.f() * 5, col: C('sky', 3), bias: 4 })); for (const [x, y] of [[15, 3.5], [27, 3], [33, 6]]) k.tree(x, y, 3.2), k.sprites.at(-1).z = x === 33 ? H * .5 : x === 15 ? H * .72 : H * .86;
      k.box(33, 34, 2, 41, 40, 3, 'oak', { tex: 'board' }); for (const [x, y] of [[33.4, 39.6], [40.6, 39.6], [40.6, 34.4]]) k.post(x, y, 0, 8, 'oak'); k.beam([33.4, 39.6, 7.6], [40.6, 39.6, 7.6], .35, 'oak'); k.beam([40.6, 34.4, 7.6], [40.6, 39.6, 7.6], .35, 'oak'); k.person(35.5, 36); k.sprites.at(-1).z = 3; k.person(38, 37.5); k.sprites.at(-1).z = 3;
      wild(k, r, f, LW, LD, { reeds: 7, ducks: 2, bushes: 3, trees: 0 }); return wet(f, 'grass');
    },
    beach(k, r) {
      const f = shore(r, 20, 19, 17, 15.5), cols = [r.pick(CLOTHS), r.pick(CLOTHS), r.pick(CLOTHS)];
      for (const [i, [x, y]] of [[34, 29], [27, 36], [39, 22], [18, 38]].entries()) { k.post(x, y, 0, 13, 'oak', .4); k.drum(x, y, 3.4, 11, .2, 16, cols[i % 3], (a, z, q) => [Math.floor(q.f * 6) % 2 ? cols[i % 3] : 'cWhite', 0]); k.box(x + 1.6, y - .4, 0, x + 4.6, y + 1, 1, cols[(i + 1) % 3], { top: a => [Math.floor(a) % 2 ? cols[(i + 1) % 3] : 'cWhite', 0] }); if (i < 3) k.person(x + 3, y + .4, 'rest'); }
      for (const i of range(4)) { const [x, y] = at(r, f, .5, .86, LW, LD); k.drum(x, y, 1.3, 0, 1.3, 1.6, i % 2 ? 'cRed' : 'cGold', (a, z, q) => [Math.floor(q.f * 5) % 2 ? 'cWhite' : i % 2 ? 'cRed' : 'cGold', 0], () => ['pool', 0]); }
      pier(k, 18.6, 20, 21.2, 32); k.box(18, 18, 2, 22, 20.4, 3.4, 'oak', { tex: 'plank' }); k.person(20, 22); k.sprites.at(-1).z = 3; k.stall(37, 36, 0, { form: 'peak', goods: 'fruit' }); wild(k, r, f, LW, LD, { reeds: 0, ducks: 1, bushes: 3, trees: 3 }); k.crowd(3, [[31, 33], [35, 25]]);
      return (x, y, px, py) => { const d = f(x, y); return d < 1 ? water(d, px, py) : d < 1.3 + (x + y - 40) * .012 + (h2(x * 2, y * 2, 3) - .5) * .05 ? C('cream', h2(x * 2, y * 2, 8) < .16 ? 4 : h2(x * 2, y * 2, 9) < .08 ? 2 : 3) : lawn(x, y); };
    },
    mill(k, r) {
      const f = shore(r, 20, 23, 16.5, 15.5), wall = r.pick(['cream', 'rose', 'mint']);
      k.box(28, 5, 0, 40, 16, 14, 'stone', { tex: 'stone', all: [windows(2, 5, 3, 6, { arch: true })], py: [door(.72, 5, 10, 'door', { arch: true }), windows(3, 5, 3, 6, { arch: true, skip: i => i === 2 })] }); k.box(27.5, 4.5, 14, 40.5, 16.5, 25, wall, { all: [timber(7, 0, 10, 'beam', { brace: 1 }), windows(3, 3, 3, 5, { grid: true })] }); k.gable(27.5, 4.5, 40.5, 16.5, 25, 3, 'x', r.pick(ROOFS), { wall, end: windows(1, 4, 3, 5) });
      const R = 6.4; for (const i of range(12)) { const t = TAU * i / 12, u = TAU * (i + 1) / 12, p = q => [26.6, 11 + Math.cos(q) * R, 14 + Math.sin(q) * R * UP]; for (const x of [25, 27]) k.beam([x, p(t)[1], p(t)[2]], [x, p(u)[1], p(u)[2]], .6, 'beam', 0, .5); k.beam([24.6, p(t)[1], p(t)[2]], [27.2, p(t)[1], p(t)[2]], 1.2, 'oak', 0, .4); if (i < 6) k.beam([25, p(t)[1], p(t)[2]], [25, 22 - p(t)[1], 28 - p(t)[2]], .45, 'oak'); } k.box(24.4, 10.6, 13, 28, 11.4, 15, 'iron');
      range(16).forEach(() => k.put({ type: 'px', x: 24 + r.f() * 3, y: 12 + r.f() * 6, z: r.f() * 4, col: C('sky', 3), bias: 4 })); for (const [x, y] of [[39, 19], [40.5, 21], [38, 21.5]]) k.sack(x, y); k.cart(33, 21, 'bread'); k.crowd(3, [[36, 18.5], [33, 34], [37, 25]]); wild(k, r, f, LW, LD, { reeds: 12, ducks: 3, bushes: 4, trees: 3 });
      return (x, y, px, py) => x > 23.4 && x < 27.6 && y < 22 ? water(.7, px, py) : wet(f, 'grass')(x, y, px, py);
    }
  } };

  // ================================================================== 장터
  const MW = 44, MD = 22, square = () => flags;
  const scatter = (k, r, n, w, d, y0 = 0) => k.crowd(n, () => [1.5 + r.f() * (w - 3), y0 + r.f() * (d - y0 - 1)]);
  NAMES.market = '장터';
  MAKE.market = { size: [MW, MD], forms: {
    rows(k, r) {
      const n = 5, goods = [...SALE].sort(() => r.f() - .5); for (const i of range(n)) { k.stall(2 + i * 8.2, 2.4, 0, { w: 6, goods: goods[i % 8], form: r.pick(['lean', 'lean', 'tent']) }); if (i !== 2) k.stall(4 + i * 8, 14.5, 2, { w: 5.4, goods: goods[(i + 4) % 8], form: r.pick(['lean', 'tent']), h: 12 }); }
      scatter(k, r, 9, MW, 13, 9); k.lamp(1.4, 11); k.lamp(42.4, 11); return square();
    },
    well(k, r) {
      k.drum(22, 11, 2.4, 0, 2.4, 5, 'stone', k.courses, (x, y) => Math.hypot(x - 22, y - 11) > 1.7 ? ['stone', 1] : ['pool', 0]); for (const x of [19.9, 24.1]) k.post(x, 11, 0, 17, 'oak', .6); k.gable(19, 9, 25, 13, 16, 3, 'x', r.pick(ROOFS), { wall: 'oak' });
      [[3, 2, 0], [12.5, 1.6, 0], [26.5, 1.6, 0], [36, 2, 0], [3, 14.6, 2], [35.5, 14.6, 2]].forEach(([x, y, s]) => k.stall(x, y, s, { w: 5.6, form: 'shade' })); scatter(k, r, 9, MW, 18, 8); for (const [a, b] of [[8, 11], [35, 11]]) k.line([a, 11, 20], [22, 11, 26], 4, 'flag', 2.4), k.post(a, 11, 0, 20, 'oak');
      return (x, y) => near(x, y, 22, 11, 7, 0) ? C('path', Math.floor(Math.hypot(x - 22, y - 11) * 1.2) % 2 ? 3 : 4) : flags(x, y);
    },
    carts(k, r) {
      const goods = [...SALE].sort(() => r.f() - .5), cols = [...CLOTHS].sort(() => r.f() - .5);
      [[3, 3], [14, 2.4], [25, 3.4], [35, 2.6], [6, 13], [30, 13.4]].forEach(([x, y], i) => { k.cart(x, y, goods[i], i % 3 === 2 ? null : cols[i]); k.person(x + 2.4, y + 4.6); k.barrel(x + 6.8, y + 3.8); }); k.sack(19, 14); k.sack(21, 15); k.sack(20, 13); for (const i of range(3)) k.crate(22.5, 13 + i * 2.2, 0, goods[i + 2]); scatter(k, r, 6, MW, 20, 8); k.lamp(18, 11);
      return (x, y) => earth(x, y);
    },
    tents(k, r) {
      const cols = [...CLOTHS].sort(() => r.f() - .5); [[7, 6.5, 5], [20, 5.5, 4], [32, 6.6, 5.4]].forEach(([x, y, R], i) => { const c = cols[i], h = 16; k.drum(x, y, R, 0, R, h, c, (a, z, q) => { const s = Math.floor(q.f * 7); return q.f > .36 && q.f < .58 && z < 12 ? ['dark', 0] : [s % 2 ? c : 'cWhite', z > h - 3 ? -1 : 0]; }); k.drum(x, y, R + .8, h, .3, h + R * 4, c, (a, z, q) => [Math.floor(q.f * 7) % 2 ? c : 'cWhite', 0]); k.pennant(x, y, h + R * 4, cols[(i + 3) % 7]); });
      k.stall(38, 14.6, 2, { form: 'lean', w: 5 }); k.stall(3, 14.4, 2, { form: 'lean', w: 5, h: 12 }); k.stall(13, 14.8, 2, { form: 'tent', w: 5, h: 12 }); for (const x of [24, 31]) { k.box(x, 15, 3.4, x + 5, 17, 4.4, 'oak'); k.bench(x + .4, 13.4); k.bench(x + .4, 17.6); k.person(x + 1.4, 14, 'rest'); k.person(x + 3.6, 18.2, 'rest'); } scatter(k, r, 6, MW, 14, 11); return (x, y) => near(x % 44, y, 22, 11, 26, 3) ? earth(x, y) : lawn(x, y);
    },
    flowers(k, r) {
      const beds = ['blossom', 'red', 'gold', 'lilac']; [[2, 2.4], [11, 2.4], [20, 2.4]].forEach(([x, y]) => k.stall(x, y, 0, { goods: 'flower', w: 7, form: 'lean', cloth: r.pick(['cGreen', 'cMint', 'cPlum']) }));
      k.box(31, 2, 0, 42, 10, 14, 'clear', { all: [(u, v, W) => u % 4 === 0 || v % 7 === 0 || v < 3 || u === W - 1 ? ['cWhite', v < 3 ? -1 : 0] : v < 7 && ihash(u, v, 4) < .6 ? r.pick([['cGreen', 0], ['cGreen', 1]]) && ['cGreen', ihash(u, v, 5) < .3 ? 1 : 0] : undefined], py: [door(.5, 5, 10, 'cGreen'), (u, v, W) => u % 4 === 0 || v % 7 === 0 || v < 3 || u === W - 1 ? ['cWhite', 0] : v < 7 && ihash(u, v, 4) < .6 ? ['cGreen', ihash(u, v, 5) < .3 ? 1 : 0] : undefined] }); k.gable(31, 2, 42, 10, 14, 2.4, 'x', 'clear', { trim: 'cWhite', wall: 'clear', paint: (t, h) => [Math.floor(t * 2) % 4 === 0 || Math.floor(h) % 6 === 0 ? 'cWhite' : 'clear', 0] });
      range(5).forEach(i => { const x = 3 + i * 8, c = beds[i % 4]; k.box(x, 14, 0, x + 6, 18, 3, 'oak', { tex: 'board', top: (a, b) => { const h = h2(a * 2, b * 2, i); return h < .4 ? ['cGreen', h < .2 ? 0 : 1] : [{ blossom: 'rose', red: 'cRed', gold: 'cGold', lilac: 'lilac' }[c], h > .8 ? 1 : 0]; } }); }); for (const x of [10, 26]) k.bush(x, 12, 2.4); scatter(k, r, 8, MW, 13, 10); return square();
    },
    fishers(k, r) {
      k.gable(3, 2, 27, 10, 16, 2, 'x', r.pick(['slate', 'shingle', 'tile2']), { wall: 'oak', end: (u, v) => (u % 3 ? undefined : ['beam', 0]) }); for (const x of [3.4, 9, 15, 21, 26.6]) for (const y of [2.4, 9.6]) k.post(x, y, 0, 16, 'oak', .7); for (const x of [4.6, 12, 19.4]) { k.box(x, 6, 0, x + 6, 8.6, 5, 'stone', { tex: 'stone', top: k.heap('fish', x | 0) }); k.person(x + 3, 4.8); } for (const i of range(5)) k.put({ type: 'grid', x: 5 + i * 4.6, y: 10.4, z: 9, ax: 1, bias: 5, rows: ['.k.', 'sps', 'sps', '.s.', 's.s'], map: { k: ['ink', 1], s: ['slate', 3], p: ['pale', 3] } });
      k.stall(31, 3, 0, { goods: 'fish', cloth: 'cBlue', w: 6 }); k.box(39, 4, 0, 42, 12, 8, 'clear', { top: 'foam' }); for (const [x, y] of [[4, 15], [6.6, 16], [5, 18], [33, 15]]) k.barrel(x, y); k.cart(24, 14.6, 'fish'); for (const i of range(3)) k.crate(12 + i * 2.6, 15.4, 0, 'fish', 2.2, 2.2); scatter(k, r, 7, MW, 15, 11); k.lamp(29.4, 11); return (x, y) => flags(x, y, 1.5);
    }
  } };
})(this);
