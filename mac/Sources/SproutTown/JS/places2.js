/* Grand markets and shopping streets. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash } = P, { MAKE, NAMES } = root.Places, { flags, lawn, near } = root.Places.ground, { windows, door, band, timber, shopfront, SALE, CLOTHS, WALLS, ROOFS, range, TAU, UP, h2 } = root.Places.tools;
  const shuffle = (r, list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = r.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  root.Places.shuffle = shuffle;
  const W = 44, D = 44, walkers = (k, r, n, spots) => k.crowd(n, () => { const [x0, y0, x1, y1] = r.pick(spots); return [x0 + r.f() * (x1 - x0), y0 + r.f() * (y1 - y0)]; });
  const rose = (x, y) => { const q = Math.hypot(x - 22, y - 22), ring = Math.floor(q / 2), seg = Math.floor(Math.atan2(y - 22, x - 22) / TAU * Math.max(6, ring * 6) + 99); return C('path', q - ring * 2 < .3 ? 1 : (ring + seg) % 2 ? 3 : ring % 4 === 1 ? 4 : 2); };
  // Glass over an iron frame, seen from any side.
  const panes = (every = 4, rows = 7) => (u, v, w) => u % every === 0 || v % rows === 0 || u === w - 1 ? ['cWhite', 0] : undefined;
  const ironGlass = (every = 2, rows = 6) => (t, h) => [Math.floor(t * 2) % (every * 2) === 0 || Math.floor(h) % rows === 0 ? 'cWhite' : 'clear', 0];

  NAMES.bigmarket = '큰 장터';
  MAKE.bigmarket = { size: [W, D], forms: {
    hall(k, r) { // 기둥 위의 큰 지붕 아래로 장이 선다
      const roof = r.pick(['tile', 'tile2', 'shingle', 'slate']), goods = shuffle(r, SALE);
      for (const x of range(6)) for (const y of range(4)) if (y === 0 || y === 3 || x === 0 || x === 5) k.post(7 + x * 6, 8 + y * 5.6, 0, 22, 'oak', 1);
      range(4).forEach(i => { const x = 9 + i * 7; k.box(x, 11, 0, x + 5, 14, 5, 'oak', { tex: 'plank', top: k.heap(goods[i], i) }); k.box(x, 18.5, 0, x + 5, 21.5, 5, 'oak', { tex: 'plank', top: k.heap(goods[i + 4], i + 9) }); k.person(x + 2.5, 16.5); });
      for (const x of range(5)) for (const y of [8, 24.8]) { k.beam([7 + x * 6, y, 16], [9.4 + x * 6, y, 21], .5, 'beam'); k.beam([13 + x * 6, y, 16], [10.6 + x * 6, y, 21], .5, 'beam'); }
      const top = k.gable(5.5, 6.5, 38.5, 26.3, 22, 2.2, 'x', roof, { wall: 'cream', end: timber(5, 0, 18, 'beam'), ov: 1, hang: 1 });
      k.box(19, 13.6, top - 9, 25, 19.2, top + 6, 'cream', { all: [windows(2, 7, 3, 5, { arch: true }), timber(20, 0, 14, 'beam')] }); k.hip(19, 13.6, 25, 19.2, top + 6, 4, roof === 'slate' ? 'copper' : 'slate'); k.pennant(22, 16.4, top + 20, r.pick(CLOTHS));
      const g = shuffle(r, SALE); [[2, 31], [12, 32.4], [22, 31.6], [32, 32]].forEach(([x, y], i) => k.stall(x, y, 0, { w: 6.4, goods: g[i], form: r.pick(['lean', 'tent']) })); k.stall(39, 12, 1, { w: 6, form: 'lean' }); k.stall(39, 21, 1, { w: 6, form: 'lean' });
      walkers(k, r, 9, [[4, 38, 40, 42], [4, 27.6, 38, 30]]); for (const [x, y] of [[2, 28], [42, 29], [2, 41.6], [42, 41.6]]) k.lamp(x, y); return (x, y) => flags(x, y);
    },
    bigtop(k, r) { // 큰 천막
      const [a, b, c] = shuffle(r, CLOTHS), cx = 21, cy = 18, R = 12.6, h = 22, stripe = (q, n, z) => Math.floor((q.angle + Math.PI) / TAU * n + 1e-6) % 2 ? a : 'cWhite';
      k.drum(cx, cy, R, 0, R, h, a, (u, z, q) => { const n = 20, t = ((q.angle + Math.PI) / TAU * 5) % 1; return t > .44 && t < .56 && z < 14 ? ['dark', 0] : z > h - 3 ? [b, z % 2 ? 0 : -1] : [stripe(q, n), 0]; });
      k.drum(cx, cy, R + 1.4, h, 3, h + 24, a, (u, z, q) => [stripe(q, 20), 0]); k.drum(cx, cy, 2.6, h + 23, 2.6, h + 28, b); k.drum(cx, cy, 3.4, h + 28, .3, h + 38, b, (u, z, q) => [Math.floor((q.angle + Math.PI) / TAU * 10) % 2 ? b : 'cWhite', 0]); k.pennant(cx, cy, h + 38, c, 8);
      for (const t of range(6)) { const q = t / 6 * TAU + .3, x = cx + Math.cos(q) * 18, y = cy + Math.sin(q) * 18; if (x > 1 && y > 1 && x < 43 && y < 40) { k.beam([cx + Math.cos(q) * R, cy + Math.sin(q) * R, h], [x, y, 0], .25, 'oak'); } }
      const g = shuffle(r, SALE); [[2, 37, 2], [11, 38, 2], [30, 38, 2]].forEach(([x, y, s], i) => k.stall(x, y, s, { goods: g[i], form: 'peak', w: 5.4, h: 13 })); k.stall(38, 6, 1, { form: 'peak', goods: g[4] }); k.stall(38.6, 15, 1, { form: 'peak', goods: g[5] });
      k.box(36, 32, 0, 42, 36, 7, c, { py: [band(5, 'cWhite', 0, 2)], top: 'oak' }); k.person(39, 37); for (const [x, y, m] of [[24, 34, 'cRed'], [25, 34.6, 'cGold'], [24.6, 33.4, 'cBlue']]) { k.put({ type: 'line', x, y, z: 21, len: 9, col: C('ink', 2), bias: 3 }); k.put({ type: 'puff', x, y, z: 24, r: 3, a: 1, c: C(P.MAT[m].r, P.MAT[m].l), c2: C(P.MAT[m].r, P.MAT[m].d), bias: 4 }); } k.person(24.8, 35);
      walkers(k, r, 9, [[4, 32.6, 36, 36], [34, 26, 42, 31]]); return (x, y) => near(x, y, 21, 20, 25, 2) ? root.Places.ground.earth(x, y) : lawn(x, y);
    },
    clock(k, r) { // 시계탑 광장
      const stone = r.pick(['stone', 'sandstone', 'limestone', 'redbrick']), spire = r.pick(['copper', 'slate', 'tile', 'plum']), h = r.int(58, 70), x0 = 18, y0 = 18, face = (u, v, w, H) => { const a = u - w / 2 + .5, b = v - (H - 10), q = Math.hypot(a, b); return q < 5.4 ? q > 4.4 ? ['gold', 0] : a === .5 && b >= 0 && b < 4 || b === 0 && a > 0 && a < 3 ? ['dark', 0] : ['cWhite', 0, 1] : undefined; };
      k.box(15.5, 15.5, 0, 28.5, 28.5, 3, 'stone', { tex: 'stone' }); k.box(x0, y0, 3, 26, 26, h, stone, { tex: stone === 'redbrick' ? 'brick' : 'stone', all: [face, windows(1, 28, 4, 11, { arch: true }), door(.5, 6, 12, 'door', { arch: true }), band(20, 'cream', 0, 2)] }); k.box(17.4, 17.4, h, 26.6, 26.6, h + 2, 'cream'); for (const [x, y] of [[18, 18], [25, 18], [18, 25], [25, 25]]) k.post(x + .5, y + .5, h + 2, h + 13, 'cream', 1); k.drum(22, 22, 1.6, h + 4, 1.9, h + 10, 'gold'); const t = k.hip(17.6, 17.6, 26.4, 26.4, h + 13, 5, spire); k.finial(22, 22, t, 6);
      const g = shuffle(r, SALE), c = shuffle(r, CLOTHS); [[2, 3, 0], [11, 3, 0], [20, 3, 0], [29, 3, 0], [3, 34, 0], [12.4, 35, 0], [22, 35, 0], [32, 34, 0]].forEach(([x, y, s], i) => k.stall(x, y, s, { w: 6.4, goods: g[i], cloth: c[i % 7], form: i % 2 ? 'peak' : 'lean' })); [[2.6, 12.6], [2.6, 22]].forEach(([x, y], i) => k.stall(x, y, 1, { w: 6, goods: g[i + 2], form: 'tent' })); [[36, 13], [36, 22.6]].forEach(([x, y], i) => k.stall(x, y, 1, { w: 6, goods: g[i + 5], form: 'lean' }));
      for (const [x, y] of [[8, 10], [36, 31], [8, 31]]) { k.post(x, y, 0, 24, 'oak'); k.line([x, y, 24], [22, 22, h - 16], 7, 'flag', 3); } walkers(k, r, 11, [[10, 28, 36, 33], [30, 10, 35, 30], [10, 11, 34, 15], [4, 40, 40, 43]]); return rose;
    },
    glass(k, r) { // 유리와 철로 지은 시장
      const col = r.pick(['cGreen', 'cBlue', 'cPlum', 'cMint']), g = shuffle(r, SALE), wall = (u, v, w) => v < 6 ? [v === 5 ? 'cWhite' : 'redbrick', v === 5 ? 0 : (u + (v >> 1) * 2) % 4 ? 0 : -1] : u % 6 === 0 || v % 8 === 5 || u === w - 1 ? [col, 0] : [ihash(u, v, 8) < .07 ? 'gleam' : 'clear', 0, ihash(u, v, 3) < .8 ? 1 : 0], arch = door(.5, 8, 16, 'dark', { arch: true, dark: true });
      k.box(5, 6, 0, 39, 28, 22, 'clear', { all: [wall], py: [door(.5, 10, 16, 'dark', { dark: true, arch: true }), door(.17, 6, 13, 'dark', { dark: true, arch: true }), door(.83, 6, 13, 'dark', { dark: true, arch: true }), wall], px: [arch, wall] }); k.box(4.6, 5.6, 21.6, 39.4, 28.4, 23.4, col);
      k.gable(5, 6, 39, 13, 23, 2.4, 'x', 'clear', { trim: col, wall: 'clear', paint: ironGlass() }); k.gable(5, 21, 39, 28, 23, 2.4, 'x', 'clear', { trim: col, wall: 'clear', paint: ironGlass() }); k.gable(5, 11, 39, 23, 30, 2.6, 'x', 'clear', { trim: col, wall: 'clear', paint: ironGlass() });
      k.drum(22, 17, 6, 36, 6, 50, 'clear', (a) => (a + 80) % 5 === 0 ? ['cWhite', 0] : 0); k.dome(22, 17, 6.4, 50, 17, 'clear', (a) => (a + 80) % 6 === 0 ? ['cWhite', 0] : 0); k.finial(22, 17, 67, 8);
      [[3, 32], [13, 33], [27, 33], [36, 32]].forEach(([x, y], i) => k.stall(x, y, 0, { w: 5.6, goods: g[i], cloth: i % 2 ? col : 'cGold', form: 'shade' })); for (const x of [10, 34]) k.tree(x, 40, 3.6); walkers(k, r, 9, [[4, 38, 40, 42], [19, 29, 25, 36]]); for (const [x, y] of [[18, 30], [26, 30], [2, 30], [42, 30]]) k.lamp(x, y); return (x, y) => flags(x, y, 2.5);
    },
    bazaar(k, r) { // 돔이 늘어선 바자르
      const stone = r.pick(['sandstone', 'cream', 'rose']), dome = r.pick(['copper', 'azure', 'tile2', 'plum']), g = shuffle(r, SALE);
      const arcade = (u, v, w) => { const n = Math.round(w / 15), gap = w / n, i = Math.floor(u / gap), x = Math.floor(u - i * gap - gap / 2 + 5), good = root.Places.tools.GOODS[g[(i + (w > 60 ? 0 : 3)) % 8]]; if (x < 0 || x >= 10 || v >= 15) return x >= -1 && x <= 10 && v < 17 ? ['cWhite', 0] : undefined; if (v > 11 && Math.min(x, 9 - x) < v - 11) return ['cWhite', 0]; const c = good[Math.floor(ihash(u >> 1, v >> 1, 5) * good.length)]; return v > 8 ? [CLOTHS[(i * 3 + k.seed) % 7], u % 4 < 2 ? 0 : -1] : v < 5 ? [c[0], c[1]] : ['deep', 0, 1]; };
      k.box(4, 4, 0, 40, 34, 22, stone, { tex: 'plaster', all: [arcade, band(19, dome, 0, 2)], top: (x, y) => [stone, Math.floor(x) % 6 === 0 || Math.floor(y) % 6 === 0 ? -1 : 0] }); for (const i of range(12)) { k.box(4 + i * 3, 33.2, 22, 5.6 + i * 3, 34, 25, stone); k.box(39.2, 4 + i * 2.6, 22, 40, 5.4 + i * 2.6, 25, stone); }
      for (const i of range(4)) for (const j of range(3)) { if (i > 0 && i < 3 && j === 1) continue; const x = 9 + i * 8.7, y = 9 + j * 10; k.drum(x, y, 3.6, 22, 3.6, 25, stone); k.finial(x, y, k.dome(x, y, 3.5, 25, 9, i % 2 === j % 2 ? dome : 'cWhite'), 3); } k.drum(22, 19, 7, 22, 7, 34, stone, (a, z) => (a + 80) % 7 < 3 && z > 24 && z < 31 ? ['deep', 0, 1] : z > 31 ? [dome, 0] : 0); k.finial(22, 19, k.onion(22, 19, 6.8, 34, 30, dome), 8);
      for (const [x, y] of [[4, 34], [40, 34], [40, 4]]) { k.tower(x, y, 1.8, 0, 1.5, 44, 'cWhite', [[36, 41, 5, 2, true]], (a, z) => z % 11 === 0 ? -1 : 0); k.drum(x, y, 2.3, 34, 2.3, 35.4, dome); k.finial(x, y, k.onion(x, y, 1.9, 44, 10, dome), 3); }
      k.stall(6, 37.5, 0, { goods: g[1], form: 'shade' }); k.stall(17, 38, 0, { goods: g[2], form: 'lean' }); k.stall(30, 38, 0, { goods: g[5], form: 'lean' }); walkers(k, r, 9, [[4, 35.6, 40, 37], [41, 8, 43, 34], [11, 41, 40, 43]]); return (x, y) => { const a = Math.floor(x), b = Math.floor(y); return C('sandstone', (a + b) % 6 === 0 && (a - b + 60) % 6 === 0 ? 1 : h2(x, y, 3) < .1 ? 2 : 3); };
    },
    court(k, r) { // 회랑으로 둘러싸인 안마당 장
      const wall = r.pick(['cream', 'ochre', 'rose', 'pale']), roof = r.pick(['tile', 'tile2', 'slate']), g = shuffle(r, SALE), arc = (u, v, w) => { const n = Math.round(w / 9), gap = w / n, x = Math.floor(u % gap - gap / 2 + 3); return x >= 0 && x < 6 && v < 12 - Math.max(0, 1 - Math.min(x, 5 - x)) ? ['dark', v > 8 ? -1 : 0] : v === 12 ? ['cream', 1] : undefined; };
      const wing = (x0, y0, x1, y1, axis) => { k.box(x0, y0, 0, x1, y1, 25, wall, { tex: 'plaster', all: [arc, windows(Math.max(2, Math.round((axis === 'x' ? x1 - x0 : y1 - y0) / 4)), 16, 3, 5, { shut: 'cGreen' })], ...(axis === 'x' ? { px: [windows(1, 16, 3, 5)], nx: [windows(1, 16, 3, 5)] } : { py: [windows(1, 16, 3, 5)], ny: [windows(1, 16, 3, 5)] }) }); };
      wing(2, 2, 42, 9, 'x'); wing(2, 9, 9, 40, 'y'); k.gable(2, 2, 42, 9, 25, 3, 'x', roof, { wall }); k.gable(2, 5, 9, 40, 25, 3, 'y', roof, { wall }); k.box(2, 2, 25, 9, 9, 44, wall, { all: [windows(2, 8, 3, 8, { arch: true })] }); k.pennant(5.5, 5.5, k.hip(2, 2, 9, 9, 44, 4, roof), r.pick(CLOTHS));
      k.box(36, 9, 0, 42, 16, 12, wall, { tex: 'plaster', all: [arc] }); k.hip(36, 9, 42, 16, 12, 2.6, roof); k.box(12, 35, 0, 17, 40, 9, 'stone', { tex: 'stone' }); k.box(37, 35, 0, 42, 40, 9, 'stone', { tex: 'stone' }); for (const x of [14.5, 39.5]) { k.finial(x, 37.5, 9, 3); k.ball(x, 37.5, 1.2, 9, 6, 'stone'); }
      k.fountain(25, 23, 3.2); [[13, 12, 0], [22, 12, 0], [13, 27, 0], [31, 27, 0], [32, 18, 1]].forEach(([x, y, s], i) => k.stall(x, y, s, { goods: g[i], w: 5.6, form: r.pick(['peak', 'shade', 'lean']) })); walkers(k, r, 9, [[18, 18, 38, 34], [18, 36, 36, 42]]); k.lamp(20, 30); k.lamp(31, 15); return (x, y) => x > 9 && y > 9 ? flags(x, y, 2) : C('path', 2);
    }
  } };

  // ================================================================== 상점가
  // One narrow shop. `side` 0 looks to +y and 1 to +x; (x, y) is the corner nearest the back.
  function shop(k, r, x, y, w, d, side, o = {}) {
    const wall = o.wall || r.pick(WALLS), roof = o.roof || r.pick(ROOFS), nf = o.nf || r.pick([2, 2, 3]), col = o.col || r.pick(CLOTHS), goods = o.goods || r.pick(SALE), h = 13 + (nf - 1) * 11, X1 = side ? x + d : x + w, Y1 = side ? y + w : y + d, at = r.pick([.25, .5, .75]), n = Math.max(1, Math.round(w / 3.4)), look = o.look || r.pick(['gable', 'gable', 'step', 'flat', 'eaves']), brick = wall === 'redbrick';
    const upper = range(nf - 1).map(i => windows(n, 16 + i * 11, 3, 6, { grid: r.chance(.5), arch: r.chance(.3), shut: r.chance(.5) ? r.pick(['cGreen', 'cBlue', 'cRed']) : null })), front = [shopfront(at, 11, r.pick(['oak', 'cGreen', 'cBlue', 'cPlum', 'beam']), goods), ...upper, band(13, 'cream', 0)], back = [door(.3, 4, 9), windows(2, 4, 3, 5, { skip: i => i === 0 }), ...upper], framed = !brick && r.chance(.45) ? [timber(5, 13, h - 1, 'beam', { brace: r.pick([0, 1, 2]) })] : [];
    k.box(x, y, 0, X1, Y1, h, wall, { tex: brick ? 'brick' : 'plaster', all: [windows(2, 16, 3, 5), ...framed], [side ? 'px' : 'py']: [...front, ...framed], [side ? 'nx' : 'ny']: [...back, ...framed] });
    const axis = side ? 'x' : 'y', trim = r.pick(['beam', 'cWhite']);
    if (look === 'eaves') k.gable(x, y, X1, Y1, h, 3, side ? 'y' : 'x', roof, { wall, trim });
    else if (look === 'flat') { k.box(x - .3, y - .3, h, X1 + .3, Y1 + .3, h + 2, 'cream', { top: 'flag' }); k.box(x + .8, y + .8, h + 2, X1 - .8, Y1 - .8, h + 2.4, 'flag'); if (r.chance(.6)) { const cx = (x + X1) / 2, cy = (y + Y1) / 2; k.post(cx, cy, h + 2, h + 13, 'oak', .35); k.drum(cx, cy, 2.4, h + 11, .2, h + 15, col, (a, z, q) => [Math.floor(q.f * 6) % 2 ? col : 'cWhite', 0]); } for (const i of range(2)) k.bush(side ? X1 - 1 : x + 1.5 + i * (w - 3), side ? y + 1.5 + i * (w - 3) : Y1 - 1, 1.6), k.sprites.at(-1).z = h + 2; }
    else {
      const top = k.gable(x, y, X1, Y1, h, 3.4, axis, roof, { wall, trim, end: windows(1, 3, 3, 5, { arch: true }), hang: look === 'step' ? -.6 : .5 });
      if (look === 'step') for (const i of range(4)) { const t = i / 4 * w / 2, z1 = h + 3.4 * t + 7; if (side) k.box(X1 - .8, y + t, i ? h + 2 : h - 1, X1 + .3, Y1 - t, z1, wall, { px: [band(z1 - h - 2, 'cream', 0, 3), i === 3 ? undefined : undefined, windows(1, 4, 3, 5, { arch: true })] }); else k.box(x + t, Y1 - .8, i ? h + 2 : h - 1, X1 - t, Y1 + .3, z1, wall, { py: [windows(1, 4, 3, 5, { arch: true })] }); }
    }
    if (o.awning !== false) { if (side) k.slab(X1, y + .3, X1 + 2.6, Y1 - .3, 9, 13, 1, k.stripes(col, 'cWhite')); else k.slab(x + .3, Y1, X1 - .3, Y1 + 2.6, 9, 13, 0, k.stripes(col, 'cWhite')); }
    // A sign on an arm.
    const sg = { fruit: ['.kk..', 'rrrr.', 'rrrr.', '.rr..'], fish: ['.ss.s', 'sssss', '.ss.s', '.....'], flower: ['.r.r.', '..y..', '.r.r.', '..g..'], pot: ['.oo..', 'oooo.', 'oooo.', '.oo..'], bread: ['.yyy.', 'yoyoy', 'yyyyy', '.....'], cloth: ['bb.bb', 'bbbbb', '.bbb.', '.bbb.'], cheese: ['..yy.', '.yyyy', 'yyoyy', 'yyyyy'], book: ['rrwrr', 'rwwwr', 'rwwwr', 'rrwrr'] }[goods].map(l => 'k' + l + 'k');
    const [sx, sy] = side ? [X1 + 1.5, Y1 - .6] : [X1 - .6, Y1 + 1.5]; k.put({ type: 'grid', x: sx, y: sy, z: 15, ax: 3, bias: 8, rows: ['kkkkkkk', ...sg, 'kkkkkkk'].map(l => l.replace(/\./g, 'w')), map: { k: ['wood', 1], w: ['cream', 4], r: ['red', 3], s: ['slate', 3], y: ['gold', 3], g: ['green', 2], o: ['tile2', 3], b: ['blue', 2] } });
    return h;
  }
  root.Places.shop = shop;
  const street = (k, r, spec, side, x, y, d) => { let t = 0; const cols = shuffle(r, CLOTHS), walls = shuffle(r, WALLS), goods = shuffle(r, SALE); spec.forEach((w, i) => { shop(k, r, side ? x : x + t, side ? y + t : y, w, d, side, { col: cols[i % 7], wall: walls[i % 9], goods: goods[i % 8] }); t += w; }); };
  const widths = (r, total) => { const a = []; let left = total; while (left > 11) { const w = r.pick([6.5, 7, 7.5, 8, 9]); if (left - w < 6) break; a.push(w); left -= w; } a.push(left); return a; };
  const paved = (x, y) => { const row = Math.floor(y), u = x + (row & 1) * .75, b = Math.floor(u / 1.5); return C('path', u - b * 1.5 < .24 || y - row < .18 ? 2 : ihash(b, row, 3) < .16 ? 4 : 3); };
  NAMES.shops = '상점가';
  MAKE.shops = { size: [W, 40], forms: {
    corner(k, r) { // ㄱ자로 꺾인 상점 거리
      street(k, r, widths(r, 34), 0, 9.5, 2, 9.5); street(k, r, widths(r, 27), 1, 1, 11.5, 9); shop(k, r, 1, 2, 8.5, 9.5, 0, { nf: 3, look: 'gable', awning: false });
      for (const [x, y] of [[18, 20], [30, 24]]) { k.tree(x, y, 3.8); k.drum(x, y, 1.8, 0, 1.8, 2.4, 'stone', null, 'lawn'); } for (const [x, y] of [[23, 21], [16, 28], [26, 31]]) { k.drum(x, y, 1.3, 4, 1.3, 5, 'oak'); k.post(x, y, 0, 13, 'oak', .4); k.drum(x, y, 3, 11, .2, 16, 'cRed', (a, z, q) => [Math.floor(q.f * 6) % 2 ? 'cRed' : 'cWhite', 0]); k.person(x - 1.8, y + .8, 'rest'); k.person(x + 1.8, y + 1, 'rest'); }
      walkers(k, r, 7, [[14, 15.5, 42, 18], [13.5, 18, 16, 38], [20, 34, 42, 38]]); for (const [x, y] of [[14, 16], [42, 16], [14, 38], [40, 36]]) k.lamp(x, y); return paved;
    },
    arcade(k, r) { // 유리 지붕을 씌운 골목
      const col = r.pick(['cGreen', 'cBlue', 'cPlum']); street(k, r, widths(r, 42), 0, 1, 1, 10); const back = widths(r, 42); let t = 1; for (const [i, w] of back.entries()) { const wall = shuffle(r, WALLS)[i % 9], h = 13 + 11, roof = r.pick(ROOFS); k.box(t, 24, 0, t + w, 33, h, wall, { tex: wall === 'redbrick' ? 'brick' : 'plaster', py: [door(.3, 4, 9, r.pick(['cGreen', 'cBlue', 'door'])), windows(2, 4, 3, 5, { skip: j => j === 0 }), windows(Math.round(w / 3.4), 15, 3, 6, { shut: r.pick(['cGreen', 'cBlue', null]) }), band(12, 'cream', 0)], ny: [shopfront(.5, 11, 'oak', r.pick(SALE)), windows(2, 15, 3, 6)], all: [windows(2, 15, 3, 6)] }); k.gable(t, 24, t + w, 33, h, 3, 'x', roof, { wall }); t += w; }
      k.gable(-.5, 11, 44, 24, 29, 2.3, 'x', 'clear', { trim: col, wall: 'clear', paint: (a, h) => [Math.floor(a) % 5 === 0 || Math.floor(h) % 7 === 0 ? 'cWhite' : 'clear', 0], end: (u, v, w) => u % 5 === 0 || v % 6 === 0 ? ['cWhite', 0] : undefined }); for (const x of [.2, 43.4]) { k.box(x - .5, 11, 0, x + .5, 12, 30, col); k.box(x - .5, 23, 0, x + .5, 24, 30, col); k.box(x - .5, 11, 24, x + .5, 24, 30, col, { all: [(u, v, w) => v === 0 || v === 5 ? ['gold', 0] : u > 3 && u < w - 4 && v > 1 && v < 5 && u % 3 ? ['cWhite', 0, 1] : undefined] }); }
      for (const x of range(5)) k.put({ type: 'grid', x: 4 + x * 9, y: 17.5, z: 20, ax: 1, bias: 6, rows: ['.k.', 'gyg', 'yyy', 'gyg'], map: { k: ['ink', 1], g: ['ochre', 3], y: ['cream', 4] }, dusk: { g: ['glow', 2], y: ['glow', 3] } }); walkers(k, r, 6, [[42, 13, 43.6, 22], [2, 35, 42, 38]]); for (const x of [10, 22, 34]) k.tree(x, 36.6, 3); k.lamp(16, 37); k.lamp(28, 37); return (x, y) => y > 11 && y < 24 ? C('limestone', (Math.floor(x / 2) + Math.floor(y / 2)) % 2 ? 3 : 2) : paved(x, y);
    },
    sails(k, r) { // 천을 드리운 골목
      street(k, r, widths(r, 42), 0, 1, 1, 9.5); const cols = shuffle(r, CLOTHS), n = 6; for (const i of range(n)) { const x = 2 + i * 7; k.slab(x, 11, x + 5, 23, 22, 28, i % 2 ? 0 : 2, (a, b, id) => [id === 'top' && Math.floor(b) % 4 === 0 ? 'cWhite' : cols[i % 7], 0], .8); for (const a of [x, x + 5]) k.post(a, 23, 0, i % 2 ? 23 : 29, 'oak', .45); }
      let t = 3; for (const i of range(4)) { k.stall(t, 24.5, 0, { w: 6, form: 'lean', h: 12 }); t += 10; } for (const [x, y] of [[6, 34], [18, 35], [31, 34]]) { k.drum(x, y, 1.4, 4, 1.4, 5, 'oak'); k.post(x, y, 0, 4, 'oak'); k.person(x - 2, y + .4, 'rest'); k.person(x + 2, y + .6, 'rest'); } for (const x of [12.5, 25, 38]) k.tree(x, 35.5, 3.2); walkers(k, r, 7, [[2, 14, 42, 22], [4, 31, 40, 33]]); k.lamp(1.2, 30); k.lamp(42.6, 30); return paved;
    },
    lanterns(k, r) { // 등불 골목
      street(k, r, widths(r, 42), 0, 1, 1, 10); const [a, b] = [r.pick([20, 22]), 27]; for (const x of [2, 15, 28, 41]) k.post(x, b, 0, 27, 'cRed', .7); for (const x of [2, 15, 28, 41]) k.line([x, 11.4, 27], [x, b, 27], 3, 'lantern', 3); for (const x of [2, 15, 28]) k.line([x, b, 27], [x + 13, b, 27], 4, 'lantern', 3);
      const g = shuffle(r, SALE); [[5, 29], [18, 29.4], [31, 29]].forEach(([x, y], i) => { k.box(x, y, 0, x + 8, y + 4, 5, 'oak', { tex: 'plank', top: k.heap(g[i], i) }); for (const p of [x, x + 8]) for (const q of [y, y + 4]) k.post(p, q, 0, 14, 'oak'); k.gable(x - .4, y - .4, x + 8.4, y + 4.4, 14, 3, 'x', r.pick(['plum', 'slate', 'tile']), { wall: 'oak' }); k.person(x + 4, y + 5.4); k.lights.push([k.X + x + 4, k.Y + y + 6, 0, 10]); }); for (const x of [8, 22, 35]) k.lights.push([k.X + x, k.Y + 19, 0, 13]);
      walkers(k, r, 8, [[3, 14, 41, 25], [3, 35, 41, 38]]); return paved;
    },
    gallery(k, r) { // 2층 회랑이 이어진 거리
      const roof = r.pick(ROOFS), walls = shuffle(r, WALLS); let t = 1; const list = widths(r, 42), goods = shuffle(r, SALE), cols = shuffle(r, CLOTHS); list.forEach((w, i) => { shop(k, r, t, 1, w, 9, 0, { nf: 3, wall: walls[i % 9], goods: goods[i % 8], col: cols[i % 7], look: 'eaves', roof, awning: false }); t += w; });
      k.box(1, 10, 13, 43, 14.6, 14.6, 'oak', { top: (x) => ['oak', Math.floor(x * 2) % 3 ? 0 : -1] }); for (const i of range(8)) { k.post(1.4 + i * 5.9, 14.2, 0, 13, 'cream', .9); k.post(1.4 + i * 5.9, 14.2, 14, 30, 'oak', .6); } for (const i of range(42)) k.box(1 + i, 14.1, 14, 1.4 + i, 14.4, 19, 'oak'); k.beam([1, 14.25, 19], [43, 14.25, 19], .4, 'oak'); k.slab(.6, 9.6, 43.4, 15.4, 29.6, 34, 0, (x, y, id, z) => [roof, root.Places.tools.tiles(x * 2, 60 - z)]); for (const i of range(5)) { k.person(4 + i * 9, 12.4); k.sprites.at(-1).z = 14.6; }
      for (const [i, [x, y]] of [[3, 25], [15, 27], [28, 25.6]].entries()) k.stall(x, y, 0, { form: ['tent', 'shade', 'peak'][i], w: 6 }); k.fountain(38.4, 28, 2.8); for (const x of [10.6, 23.6]) k.tree(x, 33, 3.6); walkers(k, r, 7, [[3, 17, 41, 22], [3, 34, 41, 38]]); for (const x of [6, 20, 34]) k.lamp(x, 21); return paved;
    },
    canal(k, r) { // 물길을 낀 상점가
      street(k, r, widths(r, 42), 0, 1, 1, 9.5); const cols = shuffle(r, CLOTHS); for (const [i, x] of [4, 26].entries()) { const y = 24.2, L = 8, w = 3; k.prism([[x, y + .3], [x + L - 2, y], [x + L, y + w / 2], [x + L - 2, y + w], [x, y + w - .3]], 0, 3, 'oak', { tex: 'board', side: (a, u, v) => v === 2 ? [cols[i], 0] : undefined, top: k.heap(r.pick(SALE), i) }); k.person(x + 5.4, y + 1.4); for (const [a, b] of [[x + .4, y + .4], [x + 4, y + .4], [x + .4, y + 2.6], [x + 4, y + 2.6]]) k.post(a, b, 3, 13, 'oak', .35); k.slab(x, y, x + 4.4, y + 3, 12, 14, 0, k.stripes(cols[i], 'cWhite'), .6); }
      const n = 9, z = t => 1 + 8 * Math.sin(Math.PI * t); for (const i of range(n)) { const a = 19.4 + i * 1.5, h = z((i + .5) / n); k.box(17.4, a, Math.max(0, h - 3), 22.4, a + 1.5, h, 'stone', { tex: 'stone', top: () => ['flag', i % 2] }); for (const x of [17.4, 21.8]) k.box(x, a, h, x + .6, a + 1.5, h + 4, 'stone'); } k.person(20, 26); k.sprites.at(-1).z = 9;
      for (const [x, y] of [[4, 35], [30, 35.4]]) k.stall(x, y, 0, { w: 6.4, form: r.pick(['shade', 'lean']) }); k.tree(13, 35.6, 4); k.tree(39.4, 35, 4); walkers(k, r, 7, [[2, 13.6, 42, 17.6], [3, 33, 41, 34]]); for (const [x, y] of [[2, 19], [30, 19], [42, 19], [16, 34], [24, 34]]) k.lamp(x, y);
      return (x, y, px, py) => y > 20.6 && y < 31.4 ? (y < 21.4 || y > 30.8 ? C('stone', 3) : y < 22 ? C('lake', 0) : ihash(Math.floor((px + (py % 3) * 5) / 6), py, 13) > .9 ? C('lake', 3) : C('lake', 1)) : paved(x, y);
    }
  } };
})(this);
