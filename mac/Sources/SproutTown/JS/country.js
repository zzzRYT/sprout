/* The land around the lanes: woods in groves with meadows between them, a brook on the left, a cart track on the right,
 * and a pasture under the fields. All of it keeps clear of every address the town can ever open. Positions are given
 * from the middle of the square's screen column: X = 2(x - y) to the right, s = x + y downwards, both in pixels. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, { C, ihash } = P;
  const WATER = 1, DIRT = 2, BANK = 3, RUT = 4, CLEAR = 5;
  const field = (x, y) => root.Weather.field(Math.round(x), Math.round(y));

  // Between the fields and the last blocks. Both lines move in with the fields on a narrow canvas.
  const BROOK = [[-398, 160], [-320, 124], [-248, 91], [-188, 70], [-154, 54], [-116, 35], [-86, 27], [-60, 22]];
  const TRACK = [[60, 22], [86, 26], [116, 34], [161, 56], [208, 75], [254, 92], [320, 122], [398, 160]];
  function along(line, X) {
    let i = 1; while (i < line.length - 1 && X > line[i][0]) i++;
    const [a, b] = [line[i - 1], line[i]]; return a[1] + (b[1] - a[1]) * (X - a[0]) / (b[0] - a[0]);
  }

  // ------------------------------------------------------------------ what grows
  /* Each plant is a function of its season and snow, drawn once into the still picture. A crown is a heap of leafy
   * balls, the later ones in front, lit from the upper left both as a whole and ball by ball. */
  function crown(put, sx, sy, balls, seed, ramp, up, cover) {
    const x0 = Math.min(...balls.map(b => b[0] - b[2])), x1 = Math.max(...balls.map(b => b[0] + b[2])), y0 = Math.min(...balls.map(b => b[1] - b[2])), y1 = Math.max(...balls.map(b => b[1] + b[2]));
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, half = (y1 - y0) / 2;
    for (let y = Math.floor(y0 - 1); y <= y1 + 1; y++) for (let x = Math.floor(x0 - 1); x <= x1 + 1; x++) {
      let ball; for (const b of balls) if (Math.hypot(x - b[0], (y - b[1]) * 1.1) <= b[2] + (ihash(x, y, seed) - .5) * .7) ball = b;
      if (!ball) continue;
      const own = ((x - ball[0]) * .6 + (y - ball[1])) / ball[2], t = own * .5 + ((x - mx) * .5 + (y - my)) / half * .62, h = ihash(x + 3, y, seed);
      let k = t < -.62 ? 3 : t < .06 ? 2 : t < .66 ? 1 : 0;
      if (h < .1) k = Math.min(3, k + 1); else if (h > .93) k = Math.max(0, k - 1);
      const white = cover > .25 && t < .15 && ihash(x, y, seed + 1) < cover * 1.1;
      put(sx + x, sy + y, white ? C('snow', t < -.4 ? 4 : 2) : C(ramp, k + up));
    }
  }
  function trunk(put, sx, sy, h, wide, bark = ['wood', 2]) {
    for (let y = 0; y < h; y++) for (let x = 0; x < wide; x++) put(sx + x, sy - y, bark[0] === 'pale' && ihash(x, y, 5) < .28 ? C('ink', 2) : C(bark[0], bark[1] - (x ? 1 : 0)));
  }
  const GROW = {
    fir(e, { cover }) {
      const { r, seed } = e, tiers = r < 5 ? 3 : r < 7 ? 4 : 5, deep = r < 5 ? 4 : 5, tall = tiers * deep, foot = 2 + (r >> 2);
      return (sx, sy, put) => {
        trunk(put, sx, sy, foot + 1, 2, ['wood', 1]);
        for (let y = 0; y < tall; y++) {
          const tier = Math.floor(y / deep), q = y % deep, w = Math.round(.4 + tier * (r / tiers) * .72 + q * (.62 + tier * .1)), last = q === deep - 1;
          for (let x = -w; x <= w; x++) {
            if (last && ihash(x, tier, seed) < .34 && x) continue;
            let k = x < -w * .2 ? 2 : x > w * .45 ? 0 : 1;
            if (last && k) k--; else if (k === 2 && ihash(x, y, seed) < .16) k = 3;
            const lies = cover > .25 && (q >= deep - 2 || x < -w * .3) && !(last && x > 0) && ihash(x, y, seed) < .25 + cover * .8;
            put(sx + x + (x > 0 ? 1 : 0), sy - foot - tall + y, lies ? C('snow', x <= 0 ? 4 : 2) : C('green', k)); if (!x) put(sx + 1, sy - foot - tall + y, lies ? C('snow', 3) : C('green', k));
          }
        }
      };
    },
    oak(e, { season, cover }) {
      const { r, seed } = e; if (season === 'winter') return root.Weather.tree(e, { season, cover });
      const [ramp, up] = root.Weather.leaf(seed, season), h = 2 + (r >> 1), c = -h - r * .8, f = k => ihash(k, seed, 31) - .5;
      const balls = [[f(1) * 2, c - r * .45, r * .78], [r * .62, c + f(3) * 2, r * .62], [-r * .6, c + f(2) * 2, r * .66], [f(4) * r * .6, c + r * .28, r * .64]];
      return (sx, sy, put) => { trunk(put, sx, sy, h + 2, r > 6 ? 3 : 2); crown(put, sx + 1, sy, balls, seed, ramp, up, cover); litter(e, season, ramp, sx, sy, put); };
    },
    birch(e, { season, cover }) {
      const { r, seed } = e, h = 4 + (r >> 1);
      if (season === 'winter') return (sx, sy, put) => { root.Weather.tree(e, { season, cover })(sx, sy, put); trunk(put, sx, sy, h, 2, ['pale', 3]); };
      const ramp = season === 'autumn' ? 'gold' : 'spring', w = r * .56;
      return (sx, sy, put) => { trunk(put, sx, sy, h + 1, 2, ['pale', 4]); crown(put, sx + 1, sy, [[0, -h - r * 1.5, w * .75], [-w * .35, -h - r * .9, w], [w * .45, -h - r * .45, w * 1.05], [-w * .2, -h - r * .1, w * .9]], seed, ramp, season === 'spring' ? 1 : 0, cover); litter(e, season, ramp, sx, sy, put); };
    },
    bush(e, { season, cover }) {
      const { r, seed } = e, [ramp, up] = season === 'winter' ? ['frost', 0] : season === 'autumn' ? [seed % 2 ? 'maple' : 'straw', 0] : root.Weather.leaf(seed | 1, season === 'spring' ? 'summer' : season);
      return (sx, sy, put) => {
        crown(put, sx, sy, [[-r * .7, -r * .7, r * .8], [r * .6, -r * .8, r * .9], [0, -r * .5, r * .8]], seed, ramp, up, cover);
        if (season !== 'winter' && seed % 3 === 0) for (let k = 0; k < 4; k++) put(sx + Math.round((ihash(k, seed, 7) - .5) * r * 2.4), sy - 1 - Math.floor(ihash(k, seed, 8) * r * 1.2), season === 'spring' ? C('blossom', 4) : season === 'autumn' ? C('red', 3) : C('rose', 3));
      };
    },
    rows(e, { season, cover }) {
      const { rows, ax } = e, dry = { winter: 'thatch', autumn: 'straw' }[season], empty = (x, y) => (rows[y]?.[x] ?? '.') === '.', deep = cover > .4 ? Math.min(3, rows.length >> 1) : 0;
      const map = dry ? Object.fromEntries(Object.entries(e.map).map(([k, m]) => [k, m[0] === 'grass' ? [dry, m[1]] : m])) : e.map;
      return (sx, sy, put) => rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
        if (row[x] === '.') continue;
        const m = map[row[x]], bare = deep && empty(x, y - deep + (x > ax ? 1 : 0));
        put(sx + x - ax, sy - rows.length + 1 + y, bare ? C('snow', empty(x, y - 1) ? 1 : 4) : C(m[0], m[1])); // a blue rim against the white ground
      } });
    }
  };
  // Fallen leaves under an autumn tree.
  function litter({ r, seed }, season, ramp, sx, sy, put) {
    if (season === 'autumn') for (let k = 0; k < r; k++) put(sx + Math.round((ihash(k, seed, 21) - .5) * r * 3), sy + Math.round((ihash(k, seed, 22) - .4) * 4), C(ramp, 2 + k % 2));
  }
  const THINGS = {
    rock: { rows: ['..aab..', '.aabbc.', 'aabbbcc', 'abbbccc'], map: { a: ['stone', 4], b: ['stone', 3], c: ['stone', 2] } },
    pebble: { rows: ['.ab.', 'abbc'], map: { a: ['stone', 4], b: ['stone', 3], c: ['stone', 2] } },
    stump: { rows: ['.yyy.', 'yoyoy', 'wyyyk', 'wwwkk', 'wwwkk'], map: { y: ['wood', 4], o: ['wood', 3], w: ['wood', 3], k: ['wood', 1] } },
    logs: { rows: ['....yww..', '...yoywk.', '.ywwyywww', 'yoywkoywk', 'yyywkyywk'], map: { y: ['wood', 4], o: ['wood', 3], w: ['wood', 2], k: ['wood', 1] } },
    hay: { rows: ['....y....', '...yyh...', '..yyhhs..', '.yyhyhhs.', '.yhhhshs.', 'yyhshhhss', 'yhhhhshss', 'hhshhhsss', '.sshsssd.'], map: { y: ['thatch', 4], h: ['thatch', 3], s: ['thatch', 2], d: ['thatch', 1] } },
    reeds: { rows: ['b...v..', 'b.v.g..', 'g.v.g.b', 'g.g.gvg', 'gvgvg.g', '.gvgvgg'], map: { b: ['wood', 3], g: ['grass', 1], v: ['grass', 3] } }
  };

  // ------------------------------------------------------------------ the lie of the land
  function lay(sc, o, { road, active, plots, inset, lines }) {
    const W = o.W, H = o.H, { ox, oy } = sc, st = sc.staticSprites, r = P.rng(o.townSeed + 933);
    const mask = new Uint8Array(W * H), shade = sc.shade = new Uint8Array(W * H);
    const brook = X => along(BROOK, X - inset) + 1.6 * Math.sin(X / 17) + Math.sin(X / 7.3), half = s => 1.4 + s * .029;
    const track = X => along(TRACK, X + inset) + 1.2 * Math.sin(X / 21);
    for (let px = 0; px < W; px++) {
      const X = px - ox, left = X < -45, c = left ? brook(X) : track(X); if (!left && X < 45) continue;
      const h = left ? half(c) : .9 + c * .013;
      for (let s = Math.max(24, Math.floor(c - h - 2)); s <= c + h + 1; s++) {
        const y = oy + s, d = (s - c) / h; if (y < 0 || y >= H) continue;
        if (left) mask[y * W + px] = d < -1 ? (d > -1 - 2 / h ? BANK : mask[y * W + px]) : d <= 1 ? WATER : 0;
        else if (Math.abs(d) <= 1 + (ihash(px, s, 6) - .5) * .5) mask[y * W + px] = h > 2 && Math.abs(Math.abs(d) - .55) < .2 ? RUT : DIRT;
      }
    }
    // A lane on the ground through these points, about 2w wide.
    function lane(points, w) {
      for (let k = 1; k < points.length; k++) {
        const [X0, s0] = points[k - 1], [X1, s1] = points[k], a = (X1 - X0) / 2, b = s1 - s0, long = a * a + b * b || 1;
        for (let s = Math.floor(Math.min(s0, s1) - w - 1); s <= Math.max(s0, s1) + w + 1; s++) for (let X = Math.floor(Math.min(X0, X1) - 2 * w - 2); X <= Math.max(X0, X1) + 2 * w + 2; X++) {
          const px = X + ox, y = s + oy; if (px < 0 || y < 0 || px >= W || y >= H || s < 24 || mask[y * W + px]) continue;
          const u = Math.max(0, Math.min(1, ((X - X0) / 2 * a + (s - s0) * b) / long));
          if (Math.hypot((X - X0) / 2 - u * a, s - s0 - u * b) < w + (ihash(px, s, 6) - .5) * .9) mask[y * W + px] = DIRT;
        }
      }
    }
    // One lane out of the town on either side, in line with a street, so the next blocks grow along it.
    const own = [...active].map(id => [id % 5, Math.floor(id / 5)]), mid = 144;
    const west = Math.min(...own.filter(([, j]) => j === 2 || j === 3).map(([i]) => i)) * 48, north = Math.min(...own.filter(([i]) => i === 2 || i === 3).map(([, j]) => j)) * 48;
    let near = west; while (near > -90 && mid + near > brook(2 * (near - mid)) + half(mid + near) + 1.5) near--;
    let far = near; while (far > -110 && mid + far > brook(2 * (far - mid)) - half(mid + far) - 1.5) far--;
    lane([[2 * (west - mid), west + mid], [2 * (far - mid), far + mid], [2 * (far - mid) - 14, far + mid - 14], [-300 + inset, 84]], 1.5);
    let gate = north; while (gate > -110 && mid + gate > track(2 * (mid - gate))) gate--;
    lane([[2 * (mid - north), mid + north], [2 * (mid - gate), mid + gate]], 1.5);
    const wood = off => ({ t: 'mat', mat: 'wood', off }), own0 = { uid: 0, lod: 0 }, box = (bb, off = 0) => sc.add([S.mkBox(bb, { px: wood(off - 1), py: wood(off), pz: wood(off + 1) }, own0)]);
    for (let x = far - 1; x < near + 1; x++) box([x, mid - 2.2, 0, x + .8, mid + 2.2, 1.4], 1);
    for (const y of [mid - 2.6, mid + 2.2]) { box([far - 1, y, 4.4, near + 1, y + .4, 5.2]); for (let x = far - 1; x <= near + .7; x += (near - far + 1.6) / 3) box([x, y, 0, x + .4, y + .4, 6.4]); }
    S.lamp(sc, near + 5, mid - 3.4, st);
    for (const end of [far - 4, null]) {
      const [a, b] = end === null ? [[mid, north], [mid, gate]] : [[west, mid], [end, mid]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 4) sc.routes.push([a, m, b, m]);
    }

    // The pasture: a fenced rectangle of ground.
    const pen = { X: 345 - inset, s: 105, a: 12, b: 8 }, px0 = (pen.s + pen.X / 2) / 2, py0 = (pen.s - pen.X / 2) / 2;
    sc.pen = { x: px0, y: py0, a: pen.a, b: pen.b };
    for (const [x0, y0, x1, y1] of [[-1, -1, 1, -1], [-1, -1, -1, 1], [1, -1, 1, 1], [-1, 1, 1, 1]]) {
      const ax = px0 + x0 * pen.a, ay = py0 + y0 * pen.b, bx = px0 + x1 * pen.a, by = py0 + y1 * pen.b, n = Math.round(Math.hypot(bx - ax, by - ay) / 4);
      for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / n, y = ay + (by - ay) * k / n; box([x, y, 0, x + .5, y + .5, 5], 1); }
      for (const z of [1.8, 3.6]) box([ax, ay, z, bx + (bx > ax ? 0 : .3), by + (by > ay ? 0 : .3), z + .8], 1);
    }
    // Nothing grows where it would hide the bridge, the sheep or the hay.
    const span = [near + far - 2 * mid, (near + far) / 2 + mid];
    const hay = [[-296, 88], [-283, 92], [-308, 93]].map(([X, s]) => [X + inset, s]), ground = (X, s) => [(s + X / 2) / 2, (s - X / 2) / 2];
    // Where things happen (JS/helper.js), and where a pedlar may camp.
    const bend = 2 * (gate - mid) * -1 + 34, stray = [[2 * (far - mid) - 14, far + mid - 14], [bend, track(bend)], [pen.X - 26, pen.s + 25], [283 - inset, 96]];
    sc.spots = { log: ground(...stray[0]), cart: ground(...stray[1]), sheep: ground(...stray[2]), kitten: [(near + far) / 2, mid + 2.4, 5.6] };
    sc.camp = ground(...stray[3]);
    const clear = (X0, s0, a, b, inside) => {
      for (let y = Math.max(0, Math.floor(s0 - b + oy)); y <= Math.min(H - 1, s0 + b + oy); y++) for (let x = Math.max(0, Math.floor(X0 - a + ox)); x <= Math.min(W - 1, X0 + a + ox); x++)
        if (!mask[y * W + x] && inside(x - ox, y - oy)) mask[y * W + x] = CLEAR;
    };
    const round = (X0, s0, a, b) => clear(X0, s0, a, b, (X, s) => Math.hypot((X - X0) / a, (s - s0) / b) < 1);
    round(hay[0][0], 97, 26, 13);
    round(span[0], span[1] + 8, 30, 18);
    stray.forEach(([X, s], k) => { if (k > 2) round(X, s + 4, 27, 16); else round(X, s + 7, 17, 13); });
    clear(pen.X, pen.s + 16, 44, 16, (X, s) => Math.abs(X - pen.X) < 44 && s > pen.s && s < pen.s + 32 - Math.abs(X - pen.X) * .5);
    const inPen = (x, y, m = 0) => Math.abs(x - px0) < pen.a + m && Math.abs(y - py0) < pen.b + m;

    // Woods and meadows.
    const at = (X, s) => { const px = Math.round(X + ox), y = Math.round(s + oy); return px < 0 || y < 0 || px >= W || y >= H ? 0 : mask[y * W + px]; };
    const free = (x, y, m) => {
      const X = 2 * (x - y), s = x + y;
      if (s < 30 || road(x, y, m) || inPen(x, y, m)) return false;
      if (s < 160 && plots.some(([a, b, w, h]) => Math.abs(398 + X - a - (a < 398 ? inset : -inset)) / (w + 10) + Math.abs(40 + s - b - 4) / (h + 9) < 1.1)) return false;
      for (const [a, b] of [[0, 0], [-2 * m, 0], [2 * m, 0], [0, -m], [0, m], [0, -2.6 * m]]) if (at(X + a, s + b)) return false;
      return !own.some(([i, j]) => Math.abs(x - 48 * i - 24) < 24 && Math.abs(y - 48 * j - 24) < 24);
    };
    const spots = [], near2 = (x, y, d) => spots.some(p => Math.abs(p.x - x) < d && Math.abs(p.y - y) < d && Math.hypot(p.x - x, p.y - y) < d);
    const plant = (kind, x, y, r, more) => {
      const e = { type: 'tree', x, y, z: 0, r, h: Math.floor(r * .66) + 1, kind, bias: 1, seed: Math.floor(ihash(Math.round(x * 4), Math.round(y * 4), o.townSeed & 1023) * 9999), ...more };
      e.grow = GROW[more ? 'rows' : kind]; e.draw = e.grow(e, { season: 'summer', cover: 0 }); st.push(e);
      const sx = Math.round(2 * (x - y) + ox), sy = Math.round(x + y + oy), w = more ? more.rows[0].length * .7 : kind === 'fir' ? r * 1.15 : kind === 'birch' ? r : r * 1.45, h = Math.max(1.2, w * .36);
      for (let j = -Math.ceil(h); j <= h; j++) for (let i = -Math.ceil(w); i <= w; i++) if ((i / w) ** 2 + (j / h) ** 2 <= 1) { const a = sx + i + Math.round(w * .75), b = sy + j; if (a >= 0 && b >= 0 && a < W && b < H) shade[b * W + a] = 1; }
    };
    const thing = (name, x, y) => plant(name, x, y, 2, { ...THINGS[name], ax: THINGS[name].rows[0].length >> 1 });
    for (const [X, s] of hay) thing('hay', ...ground(X, s));
    for (let X = -W / 2; X < -60; X += r.int(5, 19)) { const c = brook(X), [x, y] = ground(X, c + half(c) + 1.5); if (c > 60 && Math.abs(x + y - mid - near) > 9 && !road(x, y, 2)) thing('reeds', x, y); }
    const anywhere = () => ground(r.int(-W / 2 - 12, W / 2 + 12), r.int(26, H - oy + 14));
    const deep = (X, s) => field(X / 2 + 40, s / 2 + 200) + .14 * Math.min(1, Math.abs(X) / 420) ** 2;
    for (let n = Math.round(W * (H - oy) / 38); n > 0; n--) {
      const [x, y] = anywhere(), X = 2 * (x - y), s = x + y, d = deep(X, s), lone = r.f(), size = r.f(), mix = r.f();
      const back = s < 86, close = d > .57 ? 3.9 : 15;
      if (!back && d <= .57 && lone > .05 || back && lone > .22 || !free(x, y, 3) || near2(x, y, close + size * 1.6)) continue;
      const grove = field(X / 2 + 150, s / 2 + 20), kind = back ? 'fir' : mix < .1 ? 'birch' : grove + (mix - .5) * .35 < .46 ? 'fir' : 'oak';
      spots.push({ x, y }); plant(kind, x, y, back ? 3 + Math.floor(size * 3) : kind === 'birch' ? 5 + Math.floor(size * 3) : 5 + Math.floor(size * size * 5));
    }
    // The skirts of the woods, then stones, stumps and flowers in the open.
    for (let n = Math.round(W * (H - oy) / 330); n > 0; n--) {
      const [x, y] = anywhere(), d = deep(2 * (x - y), x + y), what = r.f();
      if (x + y < 90 || d < .45 || d > .66 || !free(x, y, 2) || near2(x, y, 3)) continue;
      spots.push({ x, y }); plant('bush', x, y, 2 + Math.floor(what * 2));
    }
    for (let n = Math.round(W * (H - oy) / 1500); n > 0; n--) {
      const [x, y] = anywhere(), what = r.f(); if (x + y < 92 || !free(x, y, 3) || near2(x, y, 4)) continue;
      spots.push({ x, y }); thing(what < .3 ? 'rock' : what < .65 ? 'pebble' : what < .88 ? 'stump' : 'logs', x, y);
    }
    for (let n = Math.round(W * (H - oy) / 95); n > 0; n--) {
      const [x, y] = anywhere(), X = 2 * (x - y), s = x + y, bloom = field(X + 60, s + 110), stray = r.f(), open = r.f();
      if (s < 88 || !free(x, y, 1) || near2(x, y, 2) || bloom < .42 && stray > .25) continue;
      const flower = bloom > .72 && open < .75;
      st.push({ type: 'grid', x, y, z: 0, ax: 2, wild: 1, bias: 1, rows: flower ? ['.wy..', '..g.v', '.vss.'] : ['..v.', 'vg.g'],
        map: { s: ['green', 1], v: ['grass', 3], g: ['green', 2], w: field(X + 10, s + 40) < .5 ? ['cream', 4] : ['rose', 3], y: ['glow', 3] } });
    }
    st.sort((a, b) => a.x + a.y - b.x - b.y);

    // Ground colours under all that.
    const plain = sc.ground;
    sc.ground = (x, y, px, py) => {
      const m = mask[py * W + px], X = px - ox, s = py - oy; if (s < 24 || road(x, y)) return plain(x, y);
      if (m === WATER) { const c = brook(X), d = (s - c) / half(c); return d < -.62 ? C('blue', 1) : field(X * 2, s * 3) > .8 ? C('sky', 1) : C('sky', 0); }
      if (m === BANK) return C('path', ihash(px, py, 4) < .4 ? 1 : 0);
      if (m === RUT) return C('path', ihash(px >> 1, py, 4) < .7 ? 1 : 2);
      if (m === DIRT) return C('path', ihash(px >> 1, py, 4) < .22 ? 3 : 2);
      const h = ihash(Math.floor(x), Math.floor(y), 9), tone = field(X, s);
      return C('grass', h < (tone > .74 ? .2 : tone > .5 ? .06 : .015) ? 3 : h > (tone < .22 ? .9 : .985) ? 1 : 2);
    };
    const reach = [];
    for (let X = Math.max(-ox, -900); X < -62; X++) reach.push([X, brook(X)]);
    sc.brook = { reach, half, mask, W };
  }

  // ------------------------------------------------------------------ what moves
  const SHEEP = { up: ['..www...', '.wwwwwkk', 'wwwwwwkf', 'wwwwwws.', '.swwss..', '.k..k...'], down: ['..www...', '.wwwww..', 'wwwwwww.', 'wwwwwwkk', '.swwsskf', '.k..k...'] };
  const DUCK = ['...kk.', '...kko', 'bwww..', '.www..'];
  const mirror = rows => rows.map(row => row.split('').reverse().join(''));
  const wool = { w: ['cream', 4], s: ['pale', 2], k: ['ink', 1], f: ['stone', 1] }, plumage = { k: ['green', 1], o: ['gold', 2], w: ['pale', 3], b: ['wood', 3] };
  function live(sc, t) {
    const cover = sc.climate ? sc.climate.cover : 0, { x, y, a, b } = sc.pen;
    if (cover < .4) for (let k = 0; k < 6; k++) {
      // Each has its own patch to graze, and walks a few steps between two bites.
      const beat = t / 14 + ihash(k, 3) * 9, turn = Math.floor(beat), u = Math.min(1, (beat - turn) * 3.2), spot = n => [(k % 3 - 1) * a * .62 + (ihash(k, n, 71) - .5) * 5, (k < 3 ? -.45 : .5) * b + (ihash(k, n, 72) - .5) * 4];
      const [x0, y0] = spot(turn), [x1, y1] = spot(turn + 1), left = x1 - x0 < y1 - y0, rows = SHEEP[u < 1 || Math.floor(t / 3 + k) % 4 === 0 ? 'up' : 'down'].slice();
      if (u < 1 && Math.floor(t * 5 + k) % 2) rows[5] = '..kk....';
      sc.sprites.push({ type: 'grid', x: x + x0 + (x1 - x0) * u, y: y + y0 + (y1 - y0) * u, z: 0, ax: 4, bias: 1, rows: left ? mirror(rows) : rows, map: wool });
    }
    const { reach, half } = sc.brook;
    if (cover < .45 && reach.length > 120) for (let k = 0; k < 3; k++) {
      const drift = Math.sin(t / 37 + k * 1.9), i = Math.floor(reach.length * (.3 + .16 * drift)) + k * 9, [X, c] = reach[Math.max(0, Math.min(reach.length - 1, i))], s = c + half(c) * .25;
      if (s > 62) sc.sprites.push({ type: 'grid', x: (s + X / 2) / 2, y: (s - X / 2) / 2, z: 0, ax: 3, bias: 0, rows: Math.cos(t / 37 + k * 1.9) > 0 ? DUCK : mirror(DUCK), map: plumage });
    }
  }
  // Light running down the brook.
  function flow(sc, rr, buf, t) {
    const { reach, half, mask, W } = sc.brook; if (!reach.length || sc.climate && sc.climate.cover >= .45) return;
    const night = sc.time === 'dusk', light = night ? P.NIGHT[C('sky', 2)] : C('sky', 2);
    for (let k = 0, n = reach.length / 3; k < n; k++) {
      const u = (ihash(k, 81) - t * .012 * (1 + ihash(k, 82)) % 1 + 1) % 1, [X, c] = reach[Math.floor(u * reach.length) % reach.length], y = Math.round(sc.oy + c + half(c) * (ihash(k, 83) * 1.3 - .5));
      const long = c < 60 ? 1 : 2 + k % 3; if (Math.sin(t * 1.7 + k) < -.2) continue;
      for (let j = 0; j < long; j++) { const px = X + sc.ox + j, i = y * W + px; if (px >= 0 && px < W && mask[i] === WATER && rr.cls[i] === 1 && !rr.ghost[i]) buf[i] = light; }
    }
  }

  root.Country = { lay, live, flow, GROW, SHEEP, wool };
})(this);
