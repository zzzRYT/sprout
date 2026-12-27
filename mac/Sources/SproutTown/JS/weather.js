/* Seasons and weather over a finished picture. Nothing here moves or rebuilds a house: post() asks `sc.dress` for the
 * colour of each pixel, trees and plants are drawn in the season's leaves, and rain, snow and petals fall on top.
 * Swift decides the climate (Climate.swift): { from, to, mix, rain, snow, cover, wet }, all but the names 0…1. Without
 * one the town keeps its timeless look. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, RAMP, RGB, IDX, NIGHT, ihash, bayer } = P;
  const N = RGB.length, clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
  const same = () => Uint8Array.from({ length: N }, (_, i) => i);

  function nearest(rgb, among) {
    let best = 0, bd = 1e9;
    for (const i of among) { const c = RGB[i], d = 3 * (c[0] - rgb[0]) ** 2 + 4 * (c[1] - rgb[1]) ** 2 + 2 * (c[2] - rgb[2]) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const every = Array.from({ length: N }, (_, i) => i);
  const toward = (rgb, t, among = every) => Uint8Array.from(RGB, c => nearest(c.map((v, k) => v + (rgb[k] - v) * t), among));
  const swap = pairs => { const m = same(); for (const [a, b] of pairs) m[a] = b; return m; };
  const ramp = (from, to, shift = 0) => RAMP[from].map((c, k) => [c, C(to, k + shift)]);

  // Two octaves of smooth noise on a 256 px tile, 0…1, evenly spread so that `noise < x` covers the share x.
  const TILE = 256, noise = new Float32Array(TILE * TILE), grain = new Float32Array(TILE * TILE), pool = new Float32Array(TILE * TILE);
  (function () {
    const s = t => t * t * (3 - 2 * t);
    const lay = (out, sx, sy, salt, weight) => {
      const nx = TILE / sx, ny = TILE / sy;
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const a = Math.floor(x / sx), b = Math.floor(y / sy), u = s(x / sx - a), v = s(y / sy - b), h = (i, j) => ihash(i % nx, j % ny, salt);
        out[y * TILE + x] += weight * ((h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v);
      }
    };
    lay(noise, 32, 16, 41, .62); lay(noise, 8, 4, 42, .28); lay(noise, 2, 1, 43, .1);
    lay(grain, 4, 2, 44, .7); lay(grain, 2, 1, 45, .3); lay(pool, 16, 8, 46, .85); lay(pool, 4, 2, 47, .15);
    for (const out of [noise, grain, pool]) { const order = Array.from(out.keys()).sort((a, b) => out[a] - out[b]); order.forEach((i, k) => { out[i] = k / order.length; }); }
  })();
  const at = (field, x, y) => field[(y & 255) << 8 | (x & 255)];

  // Which step of its own ramp a colour is: tells a tile from the shadow line under it.
  const STEP = new Uint8Array(N).fill(2);
  for (const k of ['ink', 'gold', 'glow', 'shingle', 'thatch', 'copper', 'plum', 'moss', 'stone', 'slate', 'tile', 'tile2']) RAMP[k].forEach((c, i) => { STEP[c] = i; });
  for (const c of RAMP.wood) STEP[c] = 1; // the line under orange tiles is brown

  const GRASS = {
    spring: swap(ramp('grass', 'spring')), summer: same(), winter: swap(ramp('grass', 'frost')),
    autumn: swap([[C('grass', 0), C('straw', 0)], [C('grass', 1), C('straw', 1)], [C('grass', 2), C('straw', 2)], [C('grass', 3), C('straw', 3)], [C('grass', 4), C('straw', 4)]])
  };
  const LEAVES = { spring: swap(ramp('leaf', 'spring')), summer: same(), autumn: swap(ramp('leaf', 'maple')), winter: swap(ramp('leaf', 'frost')) };
  const FAR = {
    spring: swap([[C('sage', 1), C('spring', 1)]]), summer: same(), winter: same(),
    autumn: swap([[C('sage', 1), C('ochre', 1)], [C('sage', 2), C('ochre', 2)]])
  };
  const WHITE = swap([[C('hill', 3), C('snow', 4)], [C('hill', 2), C('snow', 2)], [C('hill', 1), C('hill', 2)], [C('sage', 1), C('snow', 1)], [C('sage', 2), C('snow', 3)], [C('slate', 2), C('storm', 2)], [C('pale', 3), C('snow', 4)]]);
  const CLOUDED = {
    day: swap([0, 1, 2, 3].map(k => [C('sky', k), C('storm', k + 1)])),
    snow: swap([0, 1, 2].map(k => [C('sky', k), C('storm', k + 2)])),
    dusk: swap([[C('dusk', 2), C('storm', 0)], [C('dusk', 3), C('storm', 0)], [C('dusk', 4), C('storm', 1)], [C('dusk', 5), C('storm', 1)], [C('pale', 4), C('dusk', 1)], [C('cream', 4), C('storm', 2)], [C('cream', 3), C('storm', 1)]])
  };
  const WET = swap(RAMP.path.map((c, k) => [c, C('path', k - 1)])), WATER = toward([62, 104, 158], .5), MIST = toward([196, 222, 244], .5);
  // The dull light of a rainy day. Warm and grey things must not land on the icy blues.
  const icy = new Set([...RAMP.snow, ...RAMP.puddle, ...RAMP.azure, ...RAMP.lilac]), plain = every.filter(i => !icy.has(i));
  const vivid = c => { const top = Math.max(...RGB[c]); return top ? 1 - Math.min(...RGB[c]) / top : 0; };
  const gloom = t => Uint8Array.from(RGB, (rgb, i) => nearest(rgb.map((v, k) => v + ([70, 88, 122][k] - v) * t), (icy.has(i) ? every : plain).filter(j => vivid(j) < vivid(i) + .1)));
  const GLOOM = [same(), gloom(.07), gloom(.13), gloom(.19)];
  const grassy = new Uint8Array(N), paved = new Uint8Array(N);
  for (const c of RAMP.grass) grassy[c] = 1;
  for (const c of [C('sage', 2), C('sage', 3), C('ochre', 2), C('ochre', 3)]) grassy[c] = 1; // the old farmland
  for (const c of RAMP.path) paved[c] = 1;
  const watery = new Uint8Array(N); for (const c of [C('sky', 0), C('sky', 1), C('blue', 1)]) watery[c] = 1;
  const KEEP = 256; // "not even night changes this one"

  const round = (v, n) => Math.round(clamp(v) * n) / n;
  // The parts of the climate that are painted into the baked picture, in steps, so a slow thaw is a few repaints.
  function steps(c) {
    return c && { from: c.from, to: c.to, mix: round(c.mix, 14), cover: round(c.cover, 16), wet: round(c.wet, 10), cloud: round(Math.max(c.rain, c.snow) * 1.6, 4), falling: c.snow > c.rain };
  }

  // What is random about it belongs to the ground (gx, gy), so snow and puddles stay where they are while the picture scrolls.
  function dress(sc, s) {
    const night = sc.time === 'dusk', W = sc.w, H = sc.h, cover = s.cover, wet = s.wet, cloud = CLOUDED[night ? 'dusk' : s.falling ? 'snow' : 'day'];
    const turn = (x, y) => at(noise, x + 90, y + 30) < s.mix ? s.to : s.from;
    const lies = (rr, i, x, y) => { // x and y on the ground
      const v = rr.up[i]; if (!v || !cover) return false;
      if (rr.emit[i] === 2 && cover < .8) return false; // warm glass
      if (v === 255) return cover > .1;
      return v / 200 < cover * 1.6 - .16 + .3 * (at(noise, x * 2, y >> 1) - .5) + .07 * (ihash(x >> 1, rr.bid[i], 5) - .5);
    };
    const puddle = (x, y, share) => at(pool, x + 17, y + 60) < wet * share;
    return (i, sx, sy, c, edge, rr) => {
      const x = sx - sc.ox, y = sy - sc.oy;
      const kind = rr.cls[i];
      if (kind === 0) {
        c = FAR[s.mix > .5 ? s.to : s.from][c];
        if (cover && at(grain, x, y) < cover * 1.3) c = WHITE[c];
        return s.cloud && bayer(sx, sy) < s.cloud ? cloud[c] : c;
      }
      const dim = rr.dim[i];
      if (kind === 1) {
        if (grassy[c]) {
          if (cover && at(noise, x, y) * .82 + at(grain, x, y) * .18 < cover * 1.35 - .08) {
            if (dim) return C('snow', at(grain, x, y) < .12 ? 1 : 2);
            return C('snow', at(noise, x + 120, y + 70) > .7 || c === C('grass', 3) ? 4 : 3);
          }
          if (wet && puddle(x, y, .07)) return C('puddle', dim ? 0 : puddle(x, y - 1, .07) ? 1 : 0);
          let season = turn(x, y);
          // Green lingers in patches under the turning trees, and far fields are too pale to show the spring.
          if (season === 'autumn' && at(noise, x + 200, y + 150) * .75 + at(grain, x, y) * .25 < .3 || season === 'spring' && sc.haze && rr.depth[i] < sc.haze[0] - bayer(sx, sy) * 8) season = 'summer';
          if (season === 'autumn' && !dim && ihash(x, y, 91) < .018) return C('maple', 2 + (ihash(x, y, 92) < .5 ? 1 : 0));
          if (season === 'spring' && !dim && ihash(x, y, 93) < .006) return C('blossom', 3);
          return GRASS[season][c];
        }
        if (paved[c]) {
          if (cover && at(noise, x + 40, y) * .6 + at(grain, x, y) * .4 < cover * .72 - .06) return C('snow', dim ? 1 : at(grain, x, y) < .3 ? 3 : 2);
          const share = sc.brook && sc.brook.mask[i] ? .15 : .42; // earth drinks most of it
          if (wet && puddle(x, y, share)) {
            // A puddle holds the house behind it upside down.
            if (!puddle(x, y - 1, share)) return C('puddle', 0);
            for (let d = 1; d < 13 && sy - 2 * d >= 0; d++) if (rr.cls[i - d * W] === 2) {
              const j = i - (2 * d - 1) * W; if (rr.cls[j] !== 2) break;
              if (rr.emit[j] === 1 && night) return C('glow', 1) + KEEP;
              return WATER[rr.out[j]];
            }
            return C('puddle', dim ? 1 : at(grain, x, y) < .16 ? 3 : 2);
          }
          if (wet > .15) return WET[c];
        }
        if (sc.brook && watery[c]) {
          // The brook freezes when the snow lies, and goes grey under a grey sky.
          if (cover >= .45) return C('snow', at(grain, x, y) < .06 ? 3 : at(noise, x + 33, y * 2) < .3 ? 0 : 1);
          if (s.cloud >= .5) return C('puddle', c === C('blue', 1) ? 0 : c === C('sky', 1) ? 2 : 1);
        }
        return c;
      }
      const em = rr.emit[i];
      if (lies(rr, i, x, y)) {
        const flat = rr.up[i] === 255, line = STEP[c] < (dim ? 2 : 3);
        // Thin snow leaves the shadow lines of the tiles bare.
        if (!flat && line && cover < .55 && ihash(x >> 2, y, 6) < 1.1 - cover * 1.5) return edge ? c : GRASS.summer[c];
        // A blue rim keeps a white roof apart from the white ground and the roof behind it.
        if (edge || !dim && (rr.bid[i - 1] !== rr.bid[i] || rr.bid[i - W] !== rr.bid[i])) return C('snow', 1);
        const below = sy + 1 < H && rr.bid[i + W] === rr.bid[i] && rr.up[i + W] && !lies(rr, i + W, x, y + 1);
        return C('snow', (dim ? 2 : 4) - (below || line && !flat ? 1 : 0));
      }
      if (cover > .2 && em === 4) return C('snow', dim ? 2 : 4);
      if (cover > .5 && !rr.up[i]) {
        // Icicles under a loaded eave.
        const long = ihash(x, rr.bid[i], 8) < .3 ? 1 + Math.floor(ihash(x, rr.bid[i], 9) * 4 * cover) : 0;
        for (let k = 1; k <= long + 1 && sy - k >= 0; k++) { const j = i - k * W, v = rr.up[j]; if (rr.bid[j] !== rr.bid[i]) break; if (v && v < 255) { if (k <= long && v > 90 && lies(rr, j, x, y - k)) return C('snow', k === long ? 3 : 1); break; } }
      }
      if (em === 5 || em === 6) {
        const season = ihash(x >> 3, y >> 3, 12) < s.mix ? s.to : s.from;
        if (em === 5) return season === 'winter' ? C(cover > .2 ? 'snow' : 'frost', cover > .2 ? 4 : 1) : season === 'autumn' ? C('gold', 2) : c;
        return LEAVES[season][c];
      }
      // Someone lights a lamp when the sky turns dark by day.
      if (em === 1 && !night && s.cloud >= .75 && ihash(rr.bid[i], (x >> 2) + (y >> 3) * 7, 3) < .42) return C('glow', ihash(x, y, 1) < .2 ? 3 : 2);
      return c;
    };
  }

  // ------------------------------------------------------------------ trees and plants
  const autumnal = ['maple', 'maple', 'gold', 'tile2', 'spring'];
  // The ramp of a tree's leaves and the step they start at.
  function foliage(seed, season) {
    const pick = ihash(seed, 7, 1), leaf = season === 'spring' ? (pick < .3 ? 'blossom' : 'spring') : season === 'autumn' ? autumnal[Math.floor(pick * 5)] : 'leaf';
    return [leaf, leaf === 'blossom' || leaf === 'tile2' ? 1 : 0];
  }
  function tree(s, { season, cover }) {
    const { r, h } = s, seed = s.seed | 0;
    return (sx, sy, put) => {
      const snow = cover > .25;
      if (s.kind === 'fir') {
        for (let y = 0; y < h; y++) { put(sx, sy - y, C('wood', 1)); put(sx + 1, sy - y, C('wood', 0)); }
        const top = sy - h - r * 3;
        for (let y = 0; y < r * 3; y++) {
          const w = Math.floor(y / 3) + 1;
          for (let dx = -w; dx <= w; dx++) {
            // Snow rests on the outer boughs, thicker to the left where the light falls.
            const lies = snow && (y % 3 === 0 || y < 2 || y % 3 === 1 && dx < 0) && ihash(dx, y, seed) < .35 + cover * .75;
            put(sx + dx, top + y, lies ? C('snow', dx < 0 || !dx ? 4 : 2) : C('green', dx < 0 ? 2 : dx === w ? 0 : 1));
          }
        }
        return;
      }
      const cy = sy - h - r + 1;
      if (season === 'winter') {
        const twig = (x, y, lit) => { put(x, y, C('wood', lit ? 2 : 1)); if (snow && ihash(x, y, seed) < .3 + cover * .6) put(x, y - 1, C('snow', 4)); };
        for (let y = 0; y < h + r; y++) { put(sx, sy - y, C('wood', 2)); if (y < h + 1) put(sx + 1, sy - y, C('wood', 1)); }
        for (let k = 0; k < r; k++) {
          const y0 = sy - h - Math.floor(k * 1.15) + 1, side = (k + seed) % 2 ? 1 : -1, len = Math.max(2, Math.round((r + 1 - k * .55) * (.65 + .5 * ihash(k, seed, 3))));
          for (let j = 1; j <= len; j++) { twig(sx + side * j, y0 - Math.floor(j * .75), side < 0); if (j === len - 2 && j > 1) twig(sx + side * j, y0 - Math.floor(j * .75) - 2, side < 0); }
        }
        return;
      }
      for (let y = 0; y < h; y++) { put(sx, sy - y, C('wood', 1)); put(sx + 1, sy - y, C('wood', 0)); }
      const [leaf, up] = foliage(seed, season);
      for (let dy = -r - 1; dy <= r + 1; dy++) for (let dx = -r - 2; dx <= r + 2; dx++) {
        const d = Math.sqrt(dx * dx * .7 + dy * dy), edge = r + (ihash(dx, dy, seed) - .5) * 1.2; if (d > edge) continue;
        const rim = d > edge - 1 && (dx > 0 || dy > 0), lit = dx + dy < -r * .5 ? 3 : dx + dy > r * .6 ? 1 : 2;
        const k = rim ? 0 : ihash(dx + 3, dy, seed) < .12 ? Math.min(3, lit + 1) : lit;
        if (snow && dy < -r * .2 && dx < r * .6 && ihash(dx, dy, seed + 1) < cover * 1.1 && lit > 1) put(sx + dx, cy + dy, C('snow', lit + 1));
        else put(sx + dx, cy + dy, C(leaf, k + up));
      }
      if (season === 'autumn') for (let k = 0; k < r; k++) put(sx + Math.round((ihash(k, seed, 21) - .5) * r * 3), sy + Math.round((ihash(k, seed, 22) - .4) * 4), C(leaf, 2 + k % 2));
    };
  }

  // A tree that brings its own picture keeps its shape: only its leaves change colour, and snow lies on the lit ones.
  const YEAR = {
    leaf: { spring: 'spring', winter: 'frost' }, spring: { summer: 'leaf', winter: 'frost' }, blossom: { summer: 'leaf', autumn: 'maple', winter: 'frost' }, gold: { spring: 'spring', summer: 'leaf', winter: 'frost' },
    maple: { spring: 'spring', summer: 'leaf', winter: 'frost' }
  };
  const LEAFY = new Uint8Array(N); for (const k of ['leaf', 'spring', 'blossom', 'gold', 'maple', 'green']) RAMP[k].forEach((c, i) => { LEAFY[c] = i + 1; });
  function turned(e, season, cover) {
    const seed = e.seed | 0 || Math.round(e.x * 7 + e.y * 13), map = same();
    for (const k in YEAR) RAMP[k].forEach((c, i) => {
      const to = YEAR[k][season] || (season === 'autumn' && k !== 'gold' && k !== 'maple' ? foliage(seed, season)[0] : null); if (to) map[c] = C(to, Math.min(i, RAMP[to].length - 1));
    });
    return (sx, sy, put) => e.draw(sx, sy, (x, y, c) => put(x, y, cover > .25 && LEAFY[c] > 2 && ihash(x - sx, y - sy, seed) < cover * (LEAFY[c] > 3 ? 1.2 : .7) ? C('snow', LEAFY[c] > 3 ? 4 : 3) : map[c]));
  }

  const PLANT = {
    spring: { l: ['spring', 2] }, summer: {}, autumn: { l: ['straw', 1], f: ['maple', 3] },
    winter: { l: ['frost', 1], f: ['snow', 4] }
  };
  const WILD = {
    spring: { v: ['spring', 3], g: ['spring', 1], s: ['spring', 0], w: ['blossom', 3] }, summer: {},
    autumn: { v: ['straw', 3], g: ['straw', 1], s: ['straw', 0], w: ['maple', 3], y: ['maple', 4] },
    winter: { v: ['frost', 3], g: ['frost', 1], s: ['frost', 0], w: ['frost', 4], y: ['snow', 4] }
  };
  const cap = rows => rows.map((row, y) => row.split('').map((ch, x) => ch !== '.' && ch !== '-' && (!y || (rows[y - 1][x] ?? '.') === '.') ? '*' : ch).join(''));
  /* One sprite in the season's clothes: leaves turn, flowers fade and snow settles on whatever stands outside. The
   * answer is kept with the sprite until the season or the snow moves on. */
  function sprite(sc, e) {
    const s = sc.climate; if (!s || e.wash) return e;
    const cover = Math.round(s.cover * 4) / 4, key = s.from + s.to + s.mix + cover; if (e.worn && e.worn.key === key) return e.worn.as;
    const seed = (e.seed | 0) + Math.round(e.x * 7 + e.y * 13), season = ihash(seed, 77) < s.mix ? s.to : s.from;
    let as = e;
    if (e.type === 'tree') as = { ...e, draw: e.draw ? turned(e, season, cover) : tree(e, { season, cover }) };
    else if (e.type === 'grid') {
      as = { ...e, map: { ...(e.map || P.SPRC) } };
      if (e.wild) { Object.assign(as.map, WILD[season]); if (cover > .3 && ihash(seed, 5) < cover) as.rows = []; }
      else if (e.em === 1) Object.assign(as.map, PLANT[season]);
      if (cover >= .5 && !e.wild && !e.frames && e.rows.length > 2) { as.rows = cap(e.rows); as.map['*'] = ['snow', 4]; }
    }
    Object.defineProperty(e, 'worn', { value: { key, as }, configurable: true, enumerable: false });
    return as;
  }

  const DECOR = {
    snowman: { rows: ['....kkk....', '....kkk....', '...kkkkk...', '....www....', '...wkwko...', '...wwwwb...', '..rrrrrr...', 'd.wwwwrwb.d', '.dwwkwwwbd.', '..wwwwwwb..', '..wwkwwbb..', '...wwbbb...'], map: { k: ['ink', 1], w: ['snow', 4], b: ['snow', 1], o: ['tile2', 3], r: ['red', 3], d: ['wood', 2] } },
    pumpkin: { rows: ['..g..', '.ooo.', 'oyoyd', 'oyoyd', '.odd.'], map: { g: ['leaf', 1], o: ['tile2', 3], y: ['gold', 2], d: ['tile2', 2] } },
    tulips: { rows: ['r.y.p', 'g.g.g', '.ggg.'], map: { r: ['red', 3], y: ['gold', 3], p: ['blossom', 1], g: ['spring', 1] } }
  };
  // Small things that come out with the season, beside the lamps and the well.
  function decor(sc, lamps) {
    const s = sc.climate; if (!s) return [];
    const season = s.mix > .5 ? s.to : s.from, out = [], add = (name, x, y) => out.push({ type: 'grid', x, y, z: 0, ax: DECOR[name].rows[0].length >> 1, bias: 2, ...DECOR[name] });
    if (s.cover >= .5) for (const [x, y] of sc.corners || []) add('snowman', x, y);
    const what = { autumn: 'pumpkin', spring: 'tulips' }[season];
    if (what) lamps.forEach((l, k) => { if (ihash(k, 3, 9) < .6) add(what, l.x + 1.6, l.y + .4); });
    return out;
  }

  const BOW = [C('red', 3), C('tile2', 4), C('gold', 3), C('grass', 3), C('azure', 1), C('blossom', 2)];
  // ------------------------------------------------------------------ what falls and flies, frame by frame
  // `c` is the climate of this very moment, `t` the clock; a still picture gets the light of the rain but no drops.
  function paint(sc, rr, buf, c, t, still) {
    const { w: W, h: H } = sc, night = sc.time === 'dusk', { cls, up } = rr, s = sc.climate;
    const dull = GLOOM[Math.round(clamp(c.rain * 1.3) * 3)];
    if (dull !== GLOOM[0]) for (let i = 0; i < buf.length; i++) buf[i] = dull[buf[i]];
    if (!night && c.wet > .4 && c.rain < .2 && c.snow < .04) {
      // A rainbow stands in the open sky while the lanes dry.
      const open = new Set(RAMP.sky.concat(RAMP.storm, C('pale', 4))), strong = Math.min(.75, (c.wet - .4) * 3) * (1 - c.rain * 5), cx = Math.round(W * .3);
      let ground = 0; while (ground < H && cls[ground * W] === 0) ground++;
      for (let y = 0; y < ground - 20; y++) for (let x = Math.max(0, cx - 200); x < Math.min(W, cx + 200); x++) {
        const i = y * W + x; if (cls[i] !== 0 || !open.has(buf[i]) || bayer(x, y) >= strong) continue;
        const band = Math.floor((88 - Math.hypot((x - cx) / 2, y - ground - 32)) / 2.4); if (band >= 0 && band < BOW.length) buf[i] = BOW[band];
      }
    }
    if (still) return;
    const tone = col => night ? NIGHT[col] : col, dot = (x, y, col) => { if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = col; };
    const area = W * H, season = s.mix > .5 ? s.to : s.from;
    if (c.rain > .04) {
      const beat = Math.floor(t * 9), light = tone(C('snow', 3)), pale = tone(C('puddle', 3));
      // Splashes on roofs and paving, rings on standing water.
      for (let k = 0, n = c.rain * area / 1100; k < n; k++) {
        const age = (beat + k) % 3, turn = Math.floor((beat + k) / 3), x = 2 + Math.floor(ihash(k, turn, 61) * (W - 4)), y = 2 + Math.floor(ihash(k, turn, 62) * (H - 4)), i = y * W + x;
        if (cls[i] === 0 || cls[i] === 2 && !up[i] || rr.ghost[i]) continue;
        if (age === 0) buf[i] = light;
        else if (age === 1) { buf[i - 1] = MIST[buf[i - 1]]; buf[i + 1] = MIST[buf[i + 1]]; buf[i - W] = MIST[buf[i - W]]; }
        else if (cls[i] === 1) { buf[i - 2] = pale; buf[i + 2] = pale; buf[i - W] = MIST[buf[i - W]]; }
      }
      // Drops let go of the eaves.
      for (const i of rr.eaves || []) {
        const u = (t * 1.5 + ihash(i, 4) * 7) % 7; if (u > 1) continue;
        const j = i + Math.floor(1 + u * u * 17) * W; if (j < buf.length && cls[j] === 2 && !up[j]) buf[j] = pale;
      }
      for (let k = 0, n = c.rain * area / 520; k < n; k++) {
        const near = k % 3 === 0, fall = near ? 330 : 240, y = Math.floor((ihash(k, 63) * (H + 20) + t * fall) % (H + 20)) - 10, x = Math.floor(((ihash(k, 64) * (W + 80) - (y + 10) * .22) % W + W) % W);
        for (let j = 0, long = near ? 8 : 5; j < long; j++) { const px = x - (j >> 2), py = y + j; if (px >= 0 && py >= 0 && px < W && py < H) { const i = py * W + px; buf[i] = near ? MIST[MIST[buf[i]]] : MIST[buf[i]]; } }
      }
    }
    if (c.snow > .04) {
      const white = night ? C('snow', 3) : C('snow', 4), soft = night ? C('snow', 1) : C('snow', 2);
      for (let k = 0, n = c.snow * area / 420; k < n; k++) {
        const size = k % 7 === 0 ? 2 : 1, fall = size === 2 ? 26 : 13 + k % 5 * 2, y = Math.floor((ihash(k, 65) * (H + 8) + t * fall) % (H + 8)) - 4;
        const x = Math.floor(((ihash(k, 66) * W - t * (4 + k % 3) + 4 * Math.sin(t * .8 + k)) % W + W) % W), col = k % 3 ? white : soft;
        dot(x, y, col); if (size === 2) { dot(x + 1, y, col); dot(x, y + 1, col); dot(x + 1, y + 1, soft); }
      }
    }
    const calm = c.rain < .1 && c.snow < .1;
    if (calm && season === 'spring' || calm && season === 'autumn') {
      const fall = season === 'autumn', share = s.from === s.to ? 1 : s.mix > .5 ? s.mix : 1 - s.mix;
      for (let k = 0, n = share * area / (fall ? 11000 : 9000); k < n; k++) {
        const y = Math.floor((ihash(k, 67) * (H + 6) + t * (9 + k % 4 * 2)) % (H + 6)) - 3, sway = Math.sin(t * (fall ? 1.7 : 1.1) + k * 2.4), x = Math.floor(((ihash(k, 68) * W + t * (fall ? 9 : 6) + sway * 7) % W + W) % W);
        const col = tone(fall ? C('maple', 1 + k % 4) : C('blossom', 2 + k % 3)); dot(x, y, col); if (sway > -.3) dot(x + 1, y + (sway > .5 ? 1 : 0), col);
      }
    }
    if (calm && season === 'summer') {
      for (let k = 0, n = area / (night ? 5200 : 40000); k < n; k++) {
        const x = Math.floor(ihash(k, 69) * W + 9 * Math.sin(t * .37 + k) + 4 * Math.sin(t * .9 + k * 3)), y = Math.floor(ihash(k, 70) * H + 5 * Math.sin(t * .51 + k * 1.7)), i = y * W + x;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || cls[i] !== 1) continue;
        if (!night) { const col = C(k % 2 ? 'cream' : 'glow', k % 2 ? 4 : 3), open = Math.floor(t * 9 + k) % 2; buf[i] = col; if (open) { buf[i + 1] = col; buf[i - W] = col; } continue; }
        const glow = Math.sin(t * 1.3 + k * 2.1); if (glow < .1) continue;
        buf[i] = C('glow', 3); if (glow > .7) for (const j of [i - 1, i + 1, i - W, i + W]) buf[j] = MIST[buf[j]];
      }
    }
  }

  // The lowest pixels of the roofs, a few of which drip.
  function eaves(rr) {
    const { up, cls, W, H } = rr, out = [];
    for (let i = 0; i < W * (H - 1); i++) if (up[i] > 60 && up[i] < 255 && cls[i + W] === 2 && !up[i + W] && ihash(i, 3) < .3) out.push(i);
    return out;
  }

  root.Weather = { steps, dress, sprite, decor, paint, eaves, tree, leaf: foliage, field: (x, y) => at(noise, x, y), KEEP };
})(this);
