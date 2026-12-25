/* Further forms, stones and roofs for the landmarks. genLandmark() keeps its own shape for each type; here every type
 * gets one or two more on the same footprint, built from the same parts. The seed alone decides, so a saved landmark
 * always looks the same. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, RAMP, MAT } = P;

  // The colour of the masonry, and the roofs and spires that suit it.
  const STONES = {
    stone: [[['tile', 3], ['tile2', 3], ['slate', 1.5], ['plum', 1.5]], { slate: 'tile', default: 'slate' }],
    sandstone: [[['tile2', 3], ['tile', 2.5], ['shingle', 1.5]], { shingle: 'copper', default: 'copper' }],
    limestone: [[['slate', 3], ['plum', 1.6], ['copper', 2]], { copper: 'slate', default: 'copper' }],
    redbrick: [[['slate', 3], ['copper', 2]], { copper: 'slate', default: 'copper' }]
  };
  const ORDER = ['stone', 'sandstone', 'limestone', 'stone', 'redbrick', 'sandstone', 'limestone'];
  const range = n => Array.from({ length: n }, (_, i) => i);

  /* Round parts and roofs the art study did not have. `k` is the kit of genLandmark(). */
  function parts(k) {
    const { X, Y, piece, solid } = k;
    const flat = (mat, off = 0, pat) => ({ t: 'mat', mat, off, pat, z0: 0 });
    const courses = (u, z) => z % 3 === 2 || (u + 60 + (Math.floor(z / 3) % 2) * 3) % 6 === 0 ? -1 : 0;
    const tiles = top => (u, z) => (top - z) % 3 === 0 ? -1 : 0;
    const ribs = u => u % 4 === 0 ? -1 : 0;
    // From radius R0 at z0 to R1 at z1, wider or narrower.
    function drum(cx, cy, R0, z0, R1, z1, mat, paint) {
      const lean = (R0 - R1) / (z1 - z0), x = X + cx, y = Y + cy;
      const planes = range(16).map(i => { const t = (i + .5) * Math.PI / 8, a = Math.cos(t), b = Math.sin(t); return [a, b, lean, a * x + b * y + R0 + lean * z0, 'tl']; });
      planes.push([0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']);
      return piece(planes, { tl: { t: 'tube', cx: x, cy: y, r: z => R0 + (R1 - R0) * (z - z0) / (z1 - z0), mat, paint }, pz: flat(mat) });
    }
    // `sides` are tall windows evenly spaced round the wall, [from, to, every, wide].
    const tower = (cx, cy, R, z0, z1, mat, sides) => drum(cx, cy, R, z0, R, z1, mat, (u, z) => {
      for (const [a, b, every, wide] of sides || []) {
        const v = ((u + 60) % every + every) % every;
        if (v < wide && z >= a && z < b - (v === 0 || v === wide - 1 ? 1 : 0)) return ['ink', 2, 1];
        if (v < wide && z === a - 1) return ['cream', 3];
      }
      return courses(u, z);
    });
    const cone = (cx, cy, R, z0, H, mat) => { drum(cx, cy, R, z0, .2, z0 + H, mat, mat === 'copper' ? ribs : tiles(z0 + H)); finial(cx, cy, z0 + H); return z0 + H + 4; };
    const finial = (x, y, z) => solid(x - .25, y - .25, z - 2, x + .25, y + .25, z + 4, 'gold');
    // Domes are stacked rings; an onion swells before it closes.
    function rings(cx, cy, R, z0, H, mat, shape) {
      shape.forEach(([h, w], i) => { const next = shape[i + 1]; if (next) drum(cx, cy, R * w, Math.round(z0 + H * h), Math.max(.2, R * next[1]), Math.round(z0 + H * next[0]), mat, ribs); });
      finial(cx, cy, z0 + H); return z0 + H + 4;
    }
    const dome = (cx, cy, R, z0, H, mat) => rings(cx, cy, R, z0, H, mat, [[0, 1], [.3, .97], [.55, .84], [.76, .62], [.92, .32], [1, .06]]);
    const onion = (cx, cy, R, z0, H, mat) => rings(cx, cy, R, z0, H, mat, [[0, .72], [.14, 1], [.34, 1.02], [.5, .78], [.64, .42], [.8, .18], [1, .04]]);
    // The same slope on all four sides, so a long roof keeps a ridge. Cut at `top` it is a skirt for the next storey.
    function hip(x0, y0, x1, y1, z0, slope, mat, top) {
      const s = slope, H = top ?? z0 + s * Math.min(x1 - x0, y1 - y0) / 2, f = flat(mat, 0, 'rows');
      piece([[s, 0, 1, z0 + s * (X + x1), 'sx'], [-s, 0, 1, z0 - s * (X + x0), 'sxn'], [0, s, 1, z0 + s * (Y + y1), 'sy'], [0, -s, 1, z0 - s * (Y + y0), 'syn'],
        [0, 0, 1, H, 'pz'], [0, 0, -1, -z0, 'nz']], { sx: f, sy: f, sxn: f, syn: f, pz: flat(mat) });
      return H;
    }
    // A square tower: windows high up, a cornice, then whatever roof the caller sets on it.
    function shaft(x0, y0, x1, y1, z1, mat, paint, z0 = 0) {
      k.panel(x0, y0, z0, x1, y1, z1, mat, paint);
      solid(x0 - .5, y0 - .5, z1, x1 + .5, y1 + .5, z1 + 2, 'stone', 1);
    }
    const hedge = (x0, y0, x1, y1, h = 4) => solid(x0, y0, 0, x1, y1, h, 'hedge');
    function fountain(x, y) {
      drum(x, y, 2.6, 0, 2.6, 3, 'stone', courses); solid(x - 1.6, y - 1.6, 3, x + 1.6, y + 1.6, 3.3, 'water', 0); solid(x - .5, y - .5, 3, x + .5, y + .5, 9, 'stone', 1);
    }
    return { drum, tower, cone, dome, onion, hip, shaft, hedge, fountain, finial, courses };
  }

  const FORMS = {
    great: {
      // The tithe barn: one sweep of thatch and a porch high enough for a loaded cart.
      barn(k, p, r) {
        k.vol(0, 0, { w: 27, d: 11, nf: 1, gh: 19, k: 4, roofMat: 'thatch', chim: 0, groundStone: false, timberMat: 'wood' });
        const x = r.pick([3, 9, 14]);
        k.vol(x, 3, { w: 10, d: 10, nf: 1, gh: 21, k: 3, gableFront: true, roofMat: 'thatch', chim: 0, groundStone: false, timberMat: 'wood' });
        k.panel(x + 2, 12.75, 0, x + 8, 13.25, 17, 'door', (tx, face, w, h) => { if (face === 'py') for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) tx.put(u, v, 'door', u === w >> 1 || u === 0 || u === w - 1 ? -2 : v === 4 || v === 12 ? -1 : u % 2 ? 0 : 1); });
      },
      // An inn with an open gallery along the front.
      gallery(k, p, r) {
        const nf = r.pick([2, 3]), top = 24 + (nf - 1) * 19;
        k.vol(0, 0, { w: 27, d: 9, nf, chim: 1, dormers: 2, groundStone: true });
        for (let f = 1; f < nf + 1; f++) {
          const z = f === nf ? top : 5 + f * 19;
          k.solid(0, 9, z - 2, 27, 12.5, z, 'wood', 1);
          if (f < nf) { k.solid(0, 12, z + 5, 27, 12.5, z + 6, 'wood', 1); for (let x = 0; x < 27; x += 1.5) k.solid(x, 12.1, z, x + .5, 12.4, z + 5, 'wood', 0); }
        }
        for (let x = 0; x <= 26; x += 5.2) k.solid(x, 11.5, 0, x + 1, 12.5, top, 'wood', 0);
        k.piece([[0, 2, 1, top + 2 * (k.Y + 13), 'sy'], [0, -1, 0, -(k.Y + 8.5), 'ny'], [1, 0, 0, k.X + 27.3, 'px'], [-1, 0, 0, -(k.X - .3), 'nx'], [0, 0, -1, -top, 'nz']], { sy: { t: 'mat', mat: k.roof, off: 0, pat: 'rows' }, px: { t: 'fascia', mat: 'wood' } });
      }
    },
    manor: {
      // A stone house between two square towers, with clipped hedges in front.
      towers(k, p, r) {
        k.vol(5, 1, { w: 26, d: 11, nf: 2, roofType: 'hip', chim: 1, dormers: 2, timber: false });
        const h = r.pick([58, 66]);
        for (const x of [0, 28]) { p.shaft(x, 4, x + 8, 12, h, 'stone', (tx, f, w, H) => { k.row(tx, 2, H - 16, 3, 9, {}); k.row(tx, 1, H - 34, 4, 9, {}); k.row(tx, 1, 8, 4, 9, {}); }); k.pyramid(x, 4, x + 8, 12, h + 2, 5, k.spire); }
        k.panel(14, 11.5, 0, 22, 14, 21, 'stone', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 4, 0, 8, 16, { door: true }); }, 'cream'); p.hip(13.5, 11, 22.5, 14.5, 21, 3, k.roof);
        p.hedge(0, 16.5, 13, 18); p.hedge(23, 16.5, 36, 18); p.hedge(3, 13.6, 11, 15, 3); p.hedge(25, 13.6, 33, 15, 3);
      },
      // An L of two wings with a great round tower in the corner.
      corner(k, p, r) {
        const nf = r.pick([2, 3]), h = 24 + nf * 19 + 6;
        k.vol(0, 0, { w: 29, d: 10, nf, dormers: 2, chim: 1 });
        k.vol(0, 8, { w: 11, d: 10, nf: 2, gableFront: true, jetty: 1, chim: 1, wall: k.r2wall() });
        p.tower(30, 9, 5.6, 0, h, 'stone', [[h - 13, h - 5, 7, 3], [30, 38, 9, 3], [10, 18, 11, 3]]); p.drum(30, 9, 6.2, h, 6.2, h + 2, 'stone'); p.cone(30, 9, 6.8, h + 2, 30, k.spire);
        p.hedge(12.5, 16.5, 27, 18); p.hedge(25.5, 11.5, 27, 18);
      }
    },
    chapel: {
      // A round church under a copper dome.
      rotunda(k, p) {
        p.tower(12, 8.5, 8.3, 0, 30, 'stone', [[9, 24, 8, 4]]); p.drum(12, 8.5, 8.9, 30, 8.9, 32, 'stone');
        p.drum(12, 8.5, 9, 32, 5, 42, k.roof, (u, z) => (42 - z) % 3 === 0 ? -1 : 0);
        p.tower(12, 8.5, 4.6, 40, 52, 'cream', [[43, 50, 6, 3]]); p.drum(12, 8.5, 5.1, 52, 5.1, 53, 'stone'); p.dome(12, 8.5, 4.9, 53, 15, 'copper');
        k.panel(8, 14, 0, 16, 17, 24, 'stone', (tx, f, w) => { if (f === 'py') { k.arch(tx, (w >> 1) - 4, 0, 8, 16, { door: true }); } }, 'cream'); p.hip(7.5, 13.5, 16.5, 17.3, 24, 3, k.roof);
      },
      // A timber church: roof over roof, like a fir tree.
      stave(k, p) {
        const plank = (tx, w, h) => { for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) tx.put(u, v, 'oxblood', u % 4 === 0 ? 0 : 1); };
        const hall = (x0, y0, x1, y1, z0, z1, n) => k.panel(x0, y0, z0, x1, y1, z1, 'wood', (tx, f, w, h) => { plank(tx, w, h); if (n) k.row(tx, n, Math.max(2, h - 9), 3, Math.min(7, h - 3), { pointed: true, sill: false }); }, 'wood');
        k.solid(1, 0, 0, 23, 17, 3, 'stone');
        hall(2, 1, 22, 16, 3, 17, 5); p.hip(.8, -.2, 23.2, 17.2, 16, 2.6, 'shingle', 26);
        hall(5.5, 4, 18.5, 13, 23, 37, 3); p.hip(4.2, 2.7, 19.8, 14.3, 36, 3, 'shingle', 47);
        hall(8.5, 5.5, 15.5, 11.5, 44, 57, 2); p.hip(7.5, 4.5, 16.5, 12.5, 56, 3, 'shingle', 61);
        k.pyramid(9, 5.5, 15, 11.5, 60, 10, 'shingle');
        k.panel(9, 14, 3, 15, 17, 16, 'wood', (tx, f, w, h) => { plank(tx, w, h); if (f === 'py') k.arch(tx, (w >> 1) - 3, 0, 6, 11, { door: true }); }, 'wood'); p.hip(8, 13, 16, 17.6, 16, 3.4, 'shingle');
        for (const x of [2.5, 20.5]) { k.solid(x, 15.8, 22, x + 1, 16.3, 27, 'gold'); }
      }
    },
    market: {
      // A cloth hall: a stone arcade, tall windows above, one long roof with a lantern.
      cloth(k, p, r) {
        k.panel(0, 0, 0, 26, 14, 20, 'stone', (tx, f, w) => k.row(tx, f === 'py' ? 6 : 3, 0, 6, 16, { dark: true }), 'cream');
        k.panel(0, 0, 20, 26, 14, 42, k.wall, (tx, f) => { k.row(tx, f === 'py' ? 7 : 4, 6, 4, 11, {}); for (let u = 0; u < tx.w; u++) tx.put(u, 0, 'cream', 0); });
        k.solid(-.5, -.5, 42, 26.5, 14.5, 44, 'stone', 1);
        const top = p.hip(-.5, -.5, 26.5, 14.5, 44, 3, k.roof);
        p.shaft(10.5, 4.5, 15.5, 9.5, top + 8, 'cream', (tx, f, w, h) => k.arch(tx, (w >> 1) - 2, h - 9, 4, 7, { dark: true }), top - 12); p.onion(13, 7, 3, top + 10, 15, k.spire);
        for (const x of [2, 21]) k.banner(x, 14.1, 38, r.pick(['red', 'blue', 'green']));
      },
      // An open round market under a tent of a roof, stalls all about.
      round(k, p, r) {
        k.solid(0, 0, 0, 26, 14, 1.5, 'stone');
        for (const i of range(8)) { const t = (i + .5) * Math.PI / 4, x = 13 + 6.2 * Math.cos(t), y = 7 + 6.2 * Math.sin(t); k.solid(x - .6, y - .6, 0, x + .6, y + .6, 21, 'wood', 0); }
        p.drum(13, 7, 2.2, 1.5, 2.2, 6, 'wood'); p.drum(13, 7, 7, 20, 7, 23, 'wood');
        p.drum(13, 7, 8, 22, 3.2, 38, k.roof, (u, z) => (38 - z) % 3 === 0 ? -1 : 0); p.tower(13, 7, 2.8, 37, 46, 'cream', [[39, 44, 5, 2]]); p.cone(13, 7, 3.6, 46, 14, k.spire);
        [[0, 'red'], [20.5, 'blue']].forEach(([x, col]) => {
          k.solid(x + .5, 5, 1.5, x + 5, 9, 6, 'wood', 0); for (const [a, b] of [[x + .3, 4], [x + 4.7, 4], [x + .3, 11], [x + 4.7, 11]]) k.solid(a, b, 0, a + .5, b + .5, 14, 'wood', 0);
          for (const i of range(5)) k.solid(x + i * 1.1, 3.5, 14, x + i * 1.1 + 1.1, 12, 15.5, i % 2 ? 'cream' : col, 0);
          for (const i of range(4)) k.solid(x + 1 + i, 7.5, 6, x + 1.7 + i, 8.3, 7.4, r.pick(['red', 'green', 'gold', 'tile2']), 0);
        });
      }
    },
    guild: {
      // Two merchants' houses, gable to gable, trying to outdo each other.
      pair(k, p, r) {
        const colours = [['rose', 'ochre'], ['mint', 'rose'], ['ochre', 'azure'], ['cream', 'redbrick'], ['lilac', 'cream']], pair = r.pick(colours), first = r.pick([3, 4]);
        [0, 1].forEach(i => {
          const x = i * 12, nf = i ? 7 - first : first, ze = 24 + (nf - 1) * 19, m = pair[i], n = i ? 3 : 4;
          k.vol(x, 0, { w: 12, d: 12, nf, gableFront: true, k: 3, chim: i, wall: m, wall2: m, timber: false, roofMat: i ? k.spire : k.roof });
          k.stepped(x, x + 12, 12.25, ze, 3, m);
          k.panel(x, 12, 0, x + 12, 13.5, 24, 'stone', (tx, f, w) => { if (f === 'py') { k.arch(tx, i ? 3 : w - 9, 0, 7, 16, { door: true }); k.row(tx, 2, 7, 4, 10, {}); k.arch(tx, i ? 3 : w - 9, 0, 7, 16, { door: true }); } }, 'cream');
          for (let f = 1; f < nf; f++) k.panel(x, 12, 5 + f * 19, x + 12, 13, 24 + f * 19, m, (tx, face) => { if (face === 'py') k.row(tx, n, 5, 3, 10, {}); for (let u = 0; u < tx.w; u++) tx.put(u, 0, 'cream', 0); }, 'cream');
        });
        k.banner(10.8, 13.75, 42, k.flagCol === 'gold' ? 'red' : k.flagCol);
      },
      // A trading house that is mostly tower, its top storey of timber leaning out all round.
      tower(k, p, r) {
        const x = k.side ? 13 : 0, h = r.pick([62, 72]);
        k.vol(k.side ? 0 : 10, 1, { w: 14, d: 12, nf: 2, chim: 1, dormers: 1 });
        k.panel(x, 1, 0, x + 11, 12, h, 'stone', (tx, f, w, H) => { if (f === 'py') k.arch(tx, (w >> 1) - 4, 0, 8, 17, { door: true }); k.row(tx, 2, 28, 3, 10, {}); k.row(tx, 2, H - 17, 3, 10, {}); });
        for (const i of range(5)) { k.solid(x + .5 + i * 2.2, 12, h - 4, x + 1.5 + i * 2.2, 13, h, 'wood', 0); k.solid(x + 11, 1.5 + i * 2.2, h - 4, x + 12, 2.5 + i * 2.2, h, 'wood', 0); }
        k.panel(x - 1, 0, h, x + 12, 13, h + 14, 'cream', (tx, f, w, H) => { for (let u = 0; u < w; u++) for (const v of [0, H - 1]) tx.put(u, v, 'wood', 0); for (let u = 0; u < w; u += 6) for (let v = 0; v < H; v++) tx.put(Math.min(u, w - 1), v, 'wood', 0); k.row(tx, Math.floor(w / 6), 4, 3, 7, { sill: false }); });
        k.flag(x + 5.5, 6.5, k.pyramid(x - 1.5, -.5, x + 12.5, 13.5, h + 14, 4, k.roof) + 3, k.flagCol);
      }
    },
    townhall: {
      // Even on both sides of a clock tower with an onion dome.
      onion(k, p, r) {
        const h = r.pick([74, 84]);
        k.panel(0, 1, 0, 36, 14, 24, 'stone', (tx, f) => k.row(tx, f === 'py' ? 7 : 2, 0, 7, 18, { dark: true }), 'cream');
        k.panel(0, 1, 24, 36, 14, 44, k.wall, (tx, f) => { k.row(tx, f === 'py' ? 10 : 4, 5, 3, 11, {}); for (let u = 0; u < tx.w; u++) tx.put(u, 0, 'cream', 0); });
        k.solid(-.5, .5, 44, 36.5, 14.5, 46, 'stone', 1); p.hip(-.5, .5, 36.5, 14.5, 46, 2.4, k.roof);
        for (const x of [4, 28]) { k.panel(x, 13, 44, x + 5, 15, 56, k.wall, (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 2, 3, 4, 7, {}); }, 'cream'); p.hip(x - .5, 11, x + 5.5, 15.5, 56, 3, k.roof); }
        p.shaft(13.5, 7, 22.5, 15, h, 'stone', (tx, f, w, H) => { if (f === 'py') k.arch(tx, (w >> 1) - 5, 0, 10, 19, { door: true }); k.row(tx, 2, 30, 3, 10, {}); k.clock(tx, w >> 1, H - 11, 6); });
        p.tower(18, 11, 3.8, h + 2, h + 13, 'cream', [[h + 4, h + 11, 6, 3]]); k.flag(18, 11, p.onion(18, 11, 4.6, h + 13, 22, k.spire === 'tile' ? 'copper' : k.spire) + 2, k.flagCol);
      },
      // A palace with battlements and one slender tower.
      palazzo(k, p, r) {
        const x = r.pick([3, 13, 25]), h = r.pick([98, 110]);
        k.panel(0, 0, 0, 36, 14, 56, 'stone', (tx, f, w) => { k.row(tx, f === 'py' ? 6 : 2, 0, 7, 17, { door: f === 'py' }); k.row(tx, f === 'py' ? 8 : 3, 25, 5, 11, {}); k.row(tx, f === 'py' ? 8 : 3, 42, 3, 7, {}); for (const v of [21, 39]) for (let u = 0; u < w; u++) tx.put(u, v, 'cream', 0); });
        k.solid(-.7, -.7, 54, 36.7, 14.7, 58, 'stone', 0); k.merlons(-.7, -.7, 36.7, 14.7, 58);
        k.panel(x, 5, 58, x + 7, 12, h, 'stone', (tx, f, w, H) => { k.clock(tx, w >> 1, 12, 5); k.row(tx, 1, H - 16, 3, 8, {}); });
        k.solid(x - 1, 4, h - 2, x + 8, 13, h + 3, 'stone', 1); k.merlons(x - 1, 4, x + 8, 13, h + 3);
        for (const [a, b] of [[x + 1, 6], [x + 5, 6], [x + 5, 10], [x + 1, 10]]) k.solid(a, b, h + 3, a + 1, b + 1, h + 15, 'stone', 0);
        k.flag(x + 3.5, 8.5, k.pyramid(x + .5, 5.5, x + 6.5, 11.5, h + 15, 5, k.spire) + 2, k.flagCol);
        for (const a of [6, 28]) k.banner(a, 14.1, 50, k.flagCol === 'gold' ? 'red' : k.flagCol, 18);
      }
    },
    keep: {
      // One mighty round tower behind a low wall.
      donjon(k, p, r) {
        const h = r.pick([72, 82]), cx = 15, cy = 8.5;
        p.tower(cx, cy, 8, 0, h, 'stone', [[h - 24, h - 14, 9, 3], [34, 44, 11, 3]]);
        p.drum(cx, cy, 8, h - 6, 9.2, h, 'stone', p.courses); p.tower(cx, cy, 9.2, h, h + 9, 'stone', [[h + 3, h + 7, 5, 2]]);
        k.flag(cx, cy, p.cone(cx, cy, 10, h + 9, r.pick([22, 30]), k.spire) + 1, k.flagCol);
        k.rampart(0, 12, 9, 15, 20, 'yY'); k.rampart(21, 12, 30, 15, 20, 'yY');
        k.panel(9.5, 13, 0, 20.5, 19, 30, 'stone', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 5, 0, 10, 19, { door: true }); k.row(tx, 2, 21, 3, 6, {}); }); k.merlons(9.5, 13, 20.5, 19, 30);
        p.tower(2, 13.5, 2.6, 0, 32, 'stone', [[20, 27, 7, 2]]); p.cone(2, 13.5, 3.4, 32, 16, k.roof); p.tower(28, 13.5, 2.6, 0, 32, 'stone', [[20, 27, 7, 2]]); p.cone(28, 13.5, 3.4, 32, 16, k.roof);
        k.vol(k.side ? 0 : 23, 0, { w: 7, d: 11, nf: 2, gableFront: true, chim: 1 });
      },
      // A watchtower in three steps, with a beacon that burns all night.
      beacon(k, p) {
        const steps = [[4, 1, 26, 18, 30], [7.5, 3.5, 22.5, 15.5, 58], [10.5, 5.5, 19.5, 13.5, 84]]; let z = 0;
        steps.forEach(([x0, y0, x1, y1, z1], i) => {
          k.panel(x0, y0, z, x1, y1, z1, 'stone', (tx, f, w, h) => { if (!i && f === 'py') k.arch(tx, (w >> 1) - 6, 0, 12, 20, { door: true }); else k.row(tx, i ? 2 : 3, h - 17, 4, 10, {}); });
          k.solid(x0 - .6, y0 - .6, z1 - 2, x1 + .6, y1 + .6, z1, 'stone', 1); k.merlons(x0 - .6, y0 - .6, x1 + .6, y1 + .6, z1); z = z1;
        });
        for (const [x, y] of [[11, 6], [18, 6], [18, 12], [11, 12]]) k.solid(x, y, 84, x + 1, y + 1, 99, 'stone', 0);
        p.drum(15, 9.5, 1.4, 84, 2.6, 89, 'ink'); p.drum(15, 9.5, 2.1, 89, .4, 96, 'gold', (u, q) => ['glow', q > 93 ? 3 : 2, 3]);
        k.pyramid(10, 5, 20, 14, 99, 3, k.spire);
        for (const x of [4, 26]) { p.tower(x, 17, 2.4, 0, 36, 'stone', [[24, 31, 7, 2]]); p.cone(x, 17, 3.2, 36, 15, k.roof); }
      }
    },
    cathedral: {
      // A great dome over the crossing and two slim bell towers at the front.
      domed(k, p, r) {
        const ze = 44, H = r.pick([26, 30]);
        k.vol(8, 2, { w: 20, d: 33, nf: 1, gh: ze, gableFront: true, k: 2, chim: 0, timber: false, wall: 'cream', wall2: 'cream' });
        k.panel(8, 2, 0, 28.25, 35.25, ze, 'stone', (tx, f, w) => { if (f === 'px') k.row(tx, 5, 24, 6, 15, {}); else { k.arch(tx, (w >> 1) - 7, 0, 14, 22, { door: true }); k.rose(tx, w >> 1, 34, 7); } });
        k.panel(1, 9, 0, 35, 25, 36, 'stone', (tx, f) => k.row(tx, f === 'px' ? 3 : 1, 10, 6, 17, {})); p.hip(.5, 8.5, 35.5, 25.5, 36, 1.5, k.roof);
        k.panel(9, 8, 36, 27, 26, 58, 'stone', (tx) => k.row(tx, 3, 8, 4, 10, {})); k.solid(8.5, 7.5, 58, 27.5, 26.5, 60, 'stone', 1);
        p.tower(18, 17, 8.2, 60, 74, 'cream', [[63, 72, 6, 3]]); p.drum(18, 17, 8.9, 74, 8.9, 76, 'stone'); const top = p.dome(18, 17, 8.7, 76, H, k.spire === 'tile' ? 'copper' : k.spire) - 5;
        p.tower(18, 17, 1.8, top - 1, top + 7, 'cream', [[top + 1, top + 6, 3, 1]]); p.cone(18, 17, 2.3, top + 7, 9, 'gold');
        for (const x of [4, 26]) {
          p.shaft(x, 31, x + 6, 37, 62, 'stone', (tx, f, w, h) => { k.arch(tx, (w >> 1) - 3, h - 17, 6, 13, { dark: true }); k.arch(tx, (w >> 1) - 2, 26, 4, 11, {}); });
          p.onion(x + 3, 34, 3.2, 64, 17, k.spire === 'tile' ? 'copper' : k.spire);
        }
        p.tower(31, 29, 4, 0, 26, 'stone', [[10, 21, 7, 3]]); p.dome(31, 29, 4.4, 26, 9, k.roof === 'slate' ? 'slate' : 'copper');
      }
    },
    castle: {
      // A palace rather than a fortress: pale walls, tall cones, a garden inside the gate.
      chateau(k, p, r) {
        const spire = k.spire, big = r.pick([84, 94]);
        k.panel(8, 3, 0, 36, 17, 46, 'cream', (tx, f) => { k.row(tx, f === 'py' ? 7 : 3, 27, 4, 12, {}); k.row(tx, f === 'py' ? 7 : 3, 7, 4, 12, {}); for (let u = 0; u < tx.w; u++) tx.put(u, 23, 'stone', 1); });
        k.solid(7.5, 2.5, 46, 36.5, 17.5, 48, 'stone', 1); p.hip(7.5, 2.5, 36.5, 17.5, 48, 3.4, k.roof);
        for (const x of [13, 21, 29]) { k.panel(x, 15.5, 48, x + 4, 17.7, 57, 'cream', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 1, 2, 3, 6, {}); }, 'cream'); p.hip(x - .5, 13.5, x + 4.5, 18, 57, 3.4, k.roof); }
        const tall = [[8, 4, 5, big - 12, 30], [36, 4, 5, big, 34], [8, 17, 4.6, 62, 28], [36, 17, 4.6, 54, 26]];
        for (const [x, y, R, h, H] of tall) { p.tower(x, y, R, 0, h, 'cream', [[h - 13, h - 5, 7, 3], [26, 35, 9, 3]]); p.drum(x, y, R, h - 3, R + .9, h, 'stone'); p.drum(x, y, R + .9, h, R + .9, h + 2, 'stone'); k[`top${h}`] = p.cone(x, y, R + 1.4, h + 2, H, spire); }
        k.flag(36, 4, k[`top${big}`] + 1, k.flagCol);
        k.panel(18, 16, 0, 26, 20, 30, 'stone', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 5, 0, 10, 20, { door: true }); k.row(tx, f === 'py' ? 2 : 1, 21, 3, 6, {}); }, 'cream'); p.hip(17.5, 15.5, 26.5, 20.5, 30, 3, k.roof);
        k.rampart(3, 18, 5.5, 37, 16, 'xX'); k.rampart(38.5, 18, 41, 37, 16, 'xX'); k.rampart(4, 36, 16, 38.5, 16, 'yY'); k.rampart(28, 36, 40, 38.5, 16, 'yY');
        for (const [x, y] of [[4, 37], [40, 37]]) { p.tower(x, y, 3.2, 0, 34, 'stone', [[22, 29, 7, 2]]); p.cone(x, y, 4, 34, 19, spire); }
        for (const x of [16.5, 27.5]) { p.tower(x, 37, 2.8, 0, 38, 'stone', [[26, 33, 7, 2]]); p.cone(x, 37, 3.6, 38, 18, spire); }
        k.panel(17, 35.5, 0, 27, 38.5, 28, 'stone', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 6, 0, 12, 20, { dark: true }); }); k.merlons(17, 35.5, 27, 38.5, 28);
        p.fountain(22, 28); for (const x of [9, 28]) for (const y of [22, 30]) { p.hedge(x, y, x + 8, y + 1.2, 3); p.hedge(x, y, x + 1.2, y + 5, 3); p.hedge(x + 6.8, y, x + 8, y + 5, 3); p.hedge(x + 3, y + 2.6, x + 5, y + 4.4, 6); }
      },
      // A citadel in three terraces with the great tower on top.
      citadel(k, p, r) {
        const h = r.pick([98, 108]), cap = k.roof;
        k.panel(2, 2, 0, 42, 38, 22, 'stone', (tx, f, w) => { if (f === 'py') k.arch(tx, (w >> 1) - 7, 0, 14, 19, { dark: true }); for (let u = 7; u < w - 5; u += 13) if (f === 'px' || Math.abs(u - w / 2) > 11) k.arch(tx, u, 8, 3, 9, {}); }, 'path'); k.merlons(2, 2, 42, 38, 22);
        k.panel(9, 6, 22, 35, 27, 48, 'stone', (tx) => { k.row(tx, 4, 10, 4, 11, {}); }, 'path'); k.merlons(9, 6, 35, 27, 48);
        k.panel(15, 8, 48, 29, 20, h, 'stone', (tx, f, w, H) => { k.row(tx, 3, H - 20, 4, 10, {}); k.row(tx, 2, H - 40, 3, 9, {}); });
        k.solid(14.3, 7.3, h - 3, 29.7, 20.7, h, 'stone', 1); k.merlons(14.3, 7.3, 29.7, 20.7, h); p.hip(16.5, 9.5, 27.5, 18.5, h, 4, cap);
        const top = [];
        for (const [x, y, R, H, t] of [[3, 3, 4, 42, 1], [41, 3, 4, 42, 1], [3, 37, 4, 38, 1], [41, 37, 4, 38, 1], [9.5, 26.5, 3, 66, 0], [34.5, 26.5, 3, 72, 0], [34.5, 6.5, 3, 66, 0], [15, 20, 2.4, h + 14, 0], [29, 8, 2.4, h + 8, 0]]) {
          p.tower(x, y, R, t ? 0 : 22, H, 'stone', [[H - 12, H - 5, 7, 2]]); p.drum(x, y, R + .7, H - 3, R + .7, H, 'stone'); top.push(p.cone(x, y, R + 1.2, H, 7 * R - 4, k.spire)); }
        k.flag(15, 20, top[7] + 1, k.flagCol);
        for (const s of range(6)) k.solid(19, 27 + s, 22, 25, 28 + s, 40 - s * 3, 'stone', 1);
        k.vol(k.side ? 26 : 8, 28, { w: 9, d: 8, nf: 1, gh: 40, gableFront: true, k: 3, chim: 1, groundStone: true });
        k.banner(16, 38.1, 18, k.flagCol === 'gold' ? 'red' : k.flagCol, 13); k.banner(26, 38.1, 18, k.flagCol === 'gold' ? 'red' : k.flagCol, 13);
      }
    }
  };

  // What becomes of the town's n-th landmark: the seed picks its form (null keeps the first one) and roofs, and the
  // stones take turns, so neighbours differ.
  function plan(type, seed, n) {
    const r = P.rng(Math.imul(seed + 17, 0x9E3779B1) ^ P.hashStr('monument/' + type)), names = [null, ...Object.keys(FORMS[type])];
    r.f();
    const stone = ORDER[n % ORDER.length], [roofs, spires] = STONES[stone], roof = r.wpick(roofs);
    return { form: r.pick(names), stone, roof, spire: spires[roof] || spires.default, r };
  }

  // Lays another stone everywhere the study's grey one was used.
  function restone(pieces, stone) {
    if (stone === 'stone') return;
    const to = new Map(RAMP.stone.map((c, i) => [c, C(stone, i)])), done = new Set();
    for (const pc of pieces) for (const id in pc.faces) {
      const f = pc.faces[id];
      if (f.mat === 'stone') pc.faces[id] = { ...f, mat: stone };
      if (f.t !== 'wall' || done.has(f.tex)) continue;
      done.add(f.tex);
      const { lit, sh, em } = f.tex;
      for (let i = 0; i < lit.length; i++) if (!em[i]) { lit[i] = to.get(lit[i]) ?? lit[i]; sh[i] = to.get(sh[i]) ?? sh[i]; }
    }
  }

  MAT.hedge = { r: 'leaf', l: 1, d: 0 }; MAT.water = { r: 'sky', l: 0, d: 0 }; MAT.path = { r: 'path', l: 2, d: 1 };
  root.Monuments = { FORMS, plan, restone, build: (k, look) => FORMS[look.type][look.form](k, parts(k), look.r) };
})(this);
