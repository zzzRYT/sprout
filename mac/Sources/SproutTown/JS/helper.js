/* What the user's help looks like in the town: who asks for something, what the residents put up in thanks, and the
 * feast. Swift keeps the rules (Helper.swift); this file only draws the state it is given, and without any the town
 * looks as it did before the game. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash } = P;
  const ink = ['ink', 0], cream = ['cream', 4];
  const flip = rows => rows.map(row => row.split('').reverse().join(''));
  const season = sc => { const c = sc.climate; return c ? (c.mix > .5 ? c.to : c.from) : 'summer'; };

  // ------------------------------------------------------------------ what the thanks add up to
  const FLAGS = [['red', 3], ['cream', 4], ['blue', 3], ['gold', 3], ['green', 3]];
  const BLOOMS = { spring: [['blossom', 4], ['blossom', 3], ['cream', 4]], summer: [['red', 3], ['gold', 3], ['rose', 4]],
    autumn: [['maple', 3], ['gold', 3], ['straw', 3]], winter: [['red', 3], ['red', 2], ['cream', 4]] };
  const WAGON = [
    '......kkkkkkkkkkkkk.......',
    '....kkwwrrrwwwrrrwwkk.....',
    '...kwwwrrrwwwrrrwwwwsk....',
    '..kwwwrrrwwwwrrrwwwwssk...',
    '..kwwwrrrwwwwrrrwwwwssk...',
    '..kwwwrrrwwwwrrrwwwsssk...',
    '..kwwwrrrwwwwrrrwwwsssk...',
    '..kwwwrrrwwwwrrrwwwsssk...',
    '..kkkkkkkkkkkkkkkkkkkkk...',
    '..kyyyyyyyyyyyyyyyyyyyk...',
    '..koodoodoodoodoodoodok.kk',
    '..kddddddddddddddddddddkk.',
    '..kkkkkkkkkkkkkkkkkkkkk...',
    '....kyyk........kyyk......',
    '...kykkyk......kykkyk.....',
    '...kykkyk......kykkyk.....',
    '....kyyk........kyyk......'];
  const DONKEY = ['.........k.k.', '.........kgk.', '.kkkkkkkkgggk', 'kgggggggggwgk', 'kggggggggkkk.', '.kgggggggk...', '.kgkkkkgkk...', '.kgk..kgk....', '.kk...kk.....'];
  const CRATE = ['kkkkkkk', 'krrryyk', 'krwryyk', 'kkkkkkk', 'koyoyok', 'koyoyok', 'kkkkkkk'];
  const wagon = { k: ink, w: cream, s: ['cream', 2], r: ['red', 3], y: ['wood', 4], o: ['wood', 3], d: ['wood', 2] };
  const grid = (rows, x, y, map, more) => ({ type: 'grid', x, y, z: 0, ax: rows[0].length >> 1, rows, map, bias: 2, ...more });

  function flowers(x, y, k, look) {
    const [a, b, c] = BLOOMS[look], tall = k % 3 === 0;
    return grid(tall ? ['.a...', 'aya.b', '.g.by', 'vgvgb', '.gvg.'] : ['..b..', '.byba', 'vgbgv', '.gvg.'], x, y, { a, b: k % 2 ? b : c, y: ['glow', 3], g: ['green', 2], v: ['grass', 3] }, { bias: 1 });
  }
  function tub(x, y, k, look) {
    const [a, b] = BLOOMS[look];
    return grid(['..a.b..', '.abaab.', 'gbagbag', 'kkkkkkk', 'koooodk', 'kyyyydk', '.kkkkk.'], x, y, { a, b, g: ['green', 2], k: ink, o: ['wood', 3], d: ['wood', 1], y: ['wood', 2] });
  }
  // One span of string between two poles, sagging in the middle: flags, and lanterns between them from the last stage on.
  function garland([x0, y0], [x1, y1], n, lanterns, dark) {
    const wide = Math.round(2 * ((x1 - x0) - (y1 - y0))), drop = (x1 - x0) + (y1 - y0), long = Math.abs(wide), dir = Math.sign(wide), top = 25;
    const at = k => Math.round(drop * k / long - top + 8 * 4 * (k / long) * (1 - k / long));
    return { type: 'tree', x: x0, y: y0, z: 0, bias: 60, lit: 1, draw(sx, sy, put) {
      const col = (ramp, i) => dark ? P.NIGHT[C(ramp, i)] : C(ramp, i);
      for (const [px, py] of [[0, 0], [wide, drop]]) {
        for (let z = 0; z < top + 2; z++) put(sx + px, sy + py - z, z % 6 < 3 ? col('red', 3) : col('cream', 4)), put(sx + px + 1, sy + py - z, z % 6 < 3 ? col('red', 1) : col('cream', 2));
        for (const [a, b] of [[0, 0], [1, 0], [0, -1], [1, -1]]) put(sx + px + a, sy + py - top - 2 + b, col('gold', b ? 3 : 2));
      }
      for (let k = 0; k <= long; k++) put(sx + dir * k, sy + at(k), col('ink', 1));
      for (let k = 4, m = n * 3; k < long - 3; k += 6, m++) {
        const [ramp, i] = FLAGS[m % FLAGS.length], X = sx + dir * k;
        if (lanterns && m % 3 === 1) {
          const y = sy + at(k), glow = dark ? [C('glow', 3), C('glow', 2)] : [C('gold', 3), C('red', 3)];
          for (let b = 1; b <= 4; b++) for (let a = -1; a <= 1; a++) put(X + a, y + b, a || b === 1 || b === 4 ? glow[1] : glow[0]);
          continue;
        }
        for (let b = 1; b <= 4; b++) for (let a = -(b < 3 ? 2 : b < 4 ? 1 : 0); a <= (b < 3 ? 2 : b < 4 ? 1 : 0); a++) put(X + a, sy + at(Math.max(0, Math.min(long, k + dir * a))) + b, col(ramp, a > 0 ? i - 1 : i));
      }
    } };
  }

  // Everything that stands still, drawn once into the still picture like the trees.
  function dress(sc, stage, lamps) {
    if (!stage) return [];
    const out = [], look = season(sc), dark = sc.time === 'dusk';
    lamps.forEach((l, k) => out.push(tub(l.x - 1.6, l.y + 1.8, k, look)));
    (sc.fronts || []).forEach(([a, b], n) => {
      const flat = a[1] === b[1], at = (u, off) => flat ? [a[0] + u, a[1] + off] : [a[0] + off, a[1] + u];
      for (let u = 5, k = 0; u < 46; u += 3.1, k++) out.push(flowers(...at(u, 4.2 + 1.6 * ihash(k, n, 3)), k + n, look));
      if (stage > 1) for (let half = 0; half < 2; half++) out.push(garland(at(half * 24 + (half ? 0 : 3), 3.4), at(half * 24 + 24 - (half ? 3 : 0), 3.4), n + half, stage > 3, dark));
    });
    if (stage > 2 && sc.camp) {
      const [x, y] = sc.camp;
      out.push(grid(flip(WAGON), x, y, wagon), grid(flip(DONKEY), x - 4.5, y + 6.5, { k: ink, g: ['stone', 2], w: cream }),
        grid(CRATE, x + 6, y - 1, wagon), root.Folk.person(13, x + 4, y + 3.5, { weather: sc.weather || {} }));
    }
    return out;
  }

  // ------------------------------------------------------------------ who asks for something
  const CALL = ['..kkkkkk..', '.kwwwwwwk.', 'kwwwrrwwwk', 'kwwwrrwwwk', 'kwwwrrwwwk', 'kwwwwwwwwk', 'kwwwrrwwwk', '.kwwwwwwk.', '..kkwwkk..', '...kwk....', '...kk.....'];
  const WISH = ['..kkkkkkk..', '.kwwwrwwwk.', 'kwwwrrrwwwk', 'kwwrrrrrwwk', 'kwwooooowwk', 'kwwoyokowwk', 'kwwoyokowwk', '.kwwwwwwwk.', '..kkkwwkk..', '....kwk....', '....kk.....'];
  const HEART = ['.kk.kk.', 'krrkrrk', 'krprrrk', 'krrrrrk', '.krrrk.', '..krk..', '...k...'];
  const NOTE = ['..kkk', '..kbk', '..k..', '.kk..', 'kkk..', '.k...'];
  const LOG = ['.kkk.', 'kooyk', 'koyyk', 'kwook', '.kkk.'], bark = { k: ['wood', 0], w: ['wood', 1], o: ['wood', 3], y: ['ochre', 3] };
  const says = { k: ink, w: cream, r: ['red', 3], p: ['rose', 4], o: ['wood', 3], y: ['glow', 3], b: ['blue', 3] };
  const TREE = [
    '..............g...ggg...',
    '.............ggg.ggvgg..',
    '...k........gvgggggggvg.',
    '.kkwkkkkkkkkkkgggvgggggg',
    'kyywwwwwwwwwwwkgggggvgdg',
    'kyoyoooowooooookggvggggd',
    'kyydddddddddddkgggggdgg.',
    '.kkkkkkkkkkkkk.dggdggd..',
    '................dd.dd...'];
  const CART = ['..............kk.', '...kkkkkkkkkkkok.', '...kyoyoyoyoykk..', '...kddddddddkk...', '..kkkkkkkkkkk....', '.k.kkkk.....k....', 'k.kyoyok....k....', '..kokkok.........', '..kyoyok.........', '...kkkk..........'];
  const WHEEL = ['..kkkk..', '.kyooyk.', 'kyokkoyk', '.kyooyk.', '..kkkk..'], SOUND = ['..............kk.', '...kkkkkkkkkkkok.', '...kyoyoyoyoykk..', '...kddddddddkk...', '..kkkkkkkkkkk....', '....kkkk.........', '...kyoyok........', '...kokkok........', '...kyoyok........', '....kkkk.........'];
  const KITTEN = [['.k...k..', 'kokkkok.', 'koooook.', 'kbowobk.', '.kowok.k', '.kookkok', 'kwookok.', 'kwowok..', '.kkkk...'], ['.k...k..', 'kokkkok.', 'koooook.', 'kbowobk.', '.kowok..', '.kookk.k', 'kwookkok', 'kwowook.', '.kkkkk..']];
  const things = { k: ink, y: ['wood', 4], o: ['wood', 3], w: ['wood', 2], d: ['wood', 1], g: ['green', 2], v: ['green', 3] };
  const fur = { k: ink, o: ['ochre', 3], w: cream, b: ['green', 3] };

  const bubble = (rows, x, y, z, map = says, ui = true) => grid(rows, x, y, map, { z, bias: 6, lit: 1, ui });

  function favor(sc, f, { now, reduce }, t) {
    const spot = sc.spots?.[f.kind]; if (!spot) return;
    let [x, y, z = 0] = spot;
    const age = f.helped == null ? -1 : reduce ? 1 : Math.max(0, now - f.helped), done = age >= 0, push = s => sc.sprites.push(s);
    if (f.kind === 'log') {
      if (age < 1.4) push(grid(TREE, x, y, things, { ax: 11 }));
      else for (const [k, row] of [[0, 0], [1, 0], [2, 1]]) if (age < 3.6) push(grid(LOG, x, y, bark, { ax: 5 - 4 * k + row * 6, ay: -4 * row }));
    } else if (f.kind === 'cart') {
      const [dx, dy] = done ? [age * 1.2, -age * .4] : [0, 0]; x += dx * 1.6; y += dy;
      push(grid(done ? SOUND : CART, x, y, things)); if (!done) push(grid(WHEEL, x + 5, y + 1, things));
      push(root.Folk.person(29, x - 4, y + 3.4, { pose: done && !reduce ? Math.floor(t * 8) % 4 : 0, weather: sc.weather || {} }));
    } else if (f.kind === 'sheep') {
      // Home over the gate: a few hops towards the middle of the pasture.
      const to = sc.pen ? [sc.pen.x, sc.pen.y] : [x - 12, y], u = done ? Math.min(1, age / 4) : 0, left = to[0] - x < to[1] - y;
      const rows = root.Country.SHEEP[done || Math.floor(t / 2) % 3 ? 'up' : 'down'];
      push(grid(left || !done && Math.floor(t / 5) % 2 ? flip(rows) : rows, x + (to[0] - x) * u, y + (to[1] - y) * u, root.Country.wool, { z: done && !reduce ? Math.abs(Math.sin(age * 5)) * 5 : 0, ax: 4, bias: 8 }));
      x += (to[0] - x) * u; y += (to[1] - y) * u;
    } else {
      const u = done ? Math.min(1, age * 2.4) : 0; z *= 1 - u * .75; x += done ? age * 1.3 : 0; y -= u * 2.4;
      push(grid(KITTEN[Math.floor(t * 1.6) % 2], x, y, fur, { z, bias: 8 }));
    }
    const X = 2 * (x - y) + sc.ox, Y = x + y - z + sc.oy;
    if (!done) {
      push(bubble(CALL, x, y, z + 17 + (reduce ? 0 : Math.round(1.4 * Math.sin(t * 3 + f.id)))));
      sc.hits.push({ id: f.id, box: [X - 13, Y - 31, X + 13, Y + 5] });
      return;
    }
    // Hearts for the helper and three logs for the yard.
    if (age > 4.6) return;
    push(bubble(HEART, x, y, z + 15 + age * 3));
    for (let k = 0; k < 3; k++) { const a = age - .3 - k * .22; if (a > 0 && a < 1.5) push(grid(LOG, x, y, bark, { z: 12 + 46 * a - 22 * a * a, ax: 2 - (k - 1) * Math.round(3 + 9 * a), bias: 40, lit: 1, ui: true })); }
  }

  // Over one resident's head: a wish for whoever has one, joy after a kindness, and a tune while the town feasts.
  function mood(sc, p, o, t) {
    const h = o.helper; if (!h) return;
    const id = p.id, thanked = h.cheer == null ? 99 : o.now - h.cheer, dance = h.feast && !o.reduce;
    if (dance) p.z += Math.abs(Math.sin(t * 5 + id * 1.7)) * 3;
    const top = (p.rows.length > 16 ? 20 : 17) + p.z;
    if (thanked < 3.4 && id % 2 === 0) sc.sprites.push(bubble(HEART, p.x, p.y, top + thanked * 3, says, false));
    else if (h.wishes.includes(id)) {
      sc.sprites.push(bubble(WISH, p.x, p.y, top + (o.reduce ? 0 : Math.round(Math.sin(t * 2 + id))), says, false));
      const X = 2 * (p.x - p.y) + sc.ox, Y = p.x + p.y + sc.oy; sc.hits.push({ id: -1, box: [X - 7, Y - top - 11, X + 7, Y + 1] });
    } else if (h.feast) {
      const u = o.reduce ? .4 : (t * .7 + ihash(id, 5)) % 1; sc.sprites.push(bubble(NOTE, p.x + (u - .5) * 2, p.y, top + u * 8, says, false));
    }
  }

  // ------------------------------------------------------------------ the evening sky and the feast
  const BALLOON = ['......kkkkk......', '....kkrrwrrkk....', '...krrrwwwrrrk...', '..krrrrwwwrrrrk..', '.krrrrwwwwwrrrrk.', '.krrrrwwwwwrrrrk.', 'krrrrrwwwwwrrrrrk', 'krrrrrwwwwwrrrrsk', 'krrrrrwwwwwrrrrsk', 'krrrrrwwwwwrrrssk',
    '.krrrrwwwwwrrrsk.', '.krrrrwwwwwrrssk.', '..krrrrwwwrrssk..', '...krrrwwwrssk...', '....krrwwwrsk....', '.....kkrwskk.....', '......kk.kk......', '......k...k......', '......k...k......', '......kkkkk......', '......koyok......', '......kyoyk......', '......kkkkk......'];
  const spark = (x, y, a, size) => grid(size > 1 ? ['aa', 'aa'] : ['a'], 0, 0, { a }, { screen: { x: Math.round(x), y: Math.round(y) }, lit: 1, ui: true });
  function lights(sc, o, t) {
    const { stage, feast } = o.helper, dark = sc.time === 'dusk', W = sc.w, H = sc.h, fair = !(o.climate && o.climate.rain > .3);
    if (stage > 3 && dark && fair) for (let k = 0, n = feast ? 26 : 13; k < n; k++) {
      // Paper lanterns let go from the lanes, over a minute up into the night.
      const life = 52 + 30 * ihash(k, 11), u = (t / life + ihash(k, 12)) % 1, x = W * (.24 + .52 * ihash(k, 13)) + 14 * Math.sin(t / 9 + k) + 26 * u, y = H * (.74 - .72 * u);
      const small = u > .62, rows = small ? ['.o.', 'oyo', '.o.'] : ['.ooo.', 'oyyyo', 'oygyo', '.oyo.', '..k..'];
      if (u < .97) sc.sprites.push(grid(rows, 0, 0, { o: ['gold', 2], y: ['glow', 3], g: ['glow', 2], k: ['wood', 1] }, { screen: { x: Math.round(x), y: Math.round(y) }, lit: 1, ui: true }));
    }
    if (!feast) return;
    if (!dark) {
      // Balloons over the roofs, and paper scraps thrown from the windows.
      for (let k = 0; k < 3; k++) {
        const x = (W * (.2 + .29 * k) + t * (2.2 + k * .5) + 30) % (W + 60) - 30, y = H * [.22, .15, .26][k] + 5 * Math.sin(t * .5 + k * 2), [ramp, i] = [['red', 3], ['blue', 3], ['gold', 3]][k];
        sc.sprites.push(grid(BALLOON, 0, 0, { k: ink, w: cream, r: [ramp, i], s: [ramp, i - 1], y: ['wood', 4], o: ['wood', 2] }, { screen: { x: Math.round(x), y: Math.round(y) }, lit: 1, ui: true }));
      }
      if (!o.reduce) for (let k = 0; k < 150; k++) {
        const long = 5 + 3 * ihash(k, 21), a = (t / long + ihash(k, 22)) % 1, x = W * (.2 + .6 * ihash(k, 23)) + 9 * Math.sin(t * 1.6 + k), y = H * (.36 + .3 * ihash(k, 24)) - 60 * a + 95 * a * a, [ramp, i] = FLAGS[k % 5];
        sc.sprites.push(spark(x, y, [ramp, i], Math.floor(t * 6 + k) % 3 ? 2 : 1));
      }
    } else if (!o.reduce) for (let k = 0; k < 4; k++) {
      const long = 2.9 + k * .37, turn = Math.floor(t / long + k * .29), a = (t / long + k * .29 - turn) * long, x = W * (.16 + .68 * ihash(k, turn, 31)), y = H * (.12 + .14 * ihash(k, turn, 32));
      const [ramp, i] = [['glow', 3], ['rose', 4], ['sky', 3], ['gold', 3], ['blossom', 4]][Math.floor(ihash(k, turn, 33) * 5)], b = a - .7;
      if (b < 0) { for (let j = 0; j < 3; j++) sc.sprites.push(spark(x, y + (H * .4) * (1 - a / .7) ** 2 + j * 2, ['glow', 3 - j], 2)); continue; }
      if (b < 1.8) for (let j = 0; j < 44; j++) {
        const ring = j % 2 ? 1 : .55, r = 40 * ring * (1 - Math.exp(-b * 3.6)), th = j * 2.399, X = Math.cos(th), Y = Math.sin(th) * .94, fall = 11 * b * b;
        if (b > 1.1 && ihash(j, Math.floor(t * 10)) < (b - 1.1) / .7) continue;
        if (b < .9) for (const q of [5, 3]) sc.sprites.push(spark(x + X * Math.max(0, r - q), y + Y * Math.max(0, r - q) + fall * .8, [ramp, i - (q > 3 ? 2 : 1)], 1));
        sc.sprites.push(spark(x + X * r, y + Y * r + fall, b < .25 ? ['cream', 4] : [ramp, i], b < 1.3 ? 2 : 1));
      }
    }
  }

  function live(sc, o, t) {
    if (!o.helper) return;
    for (const f of o.helper.favors) favor(sc, f, o, t);
    lights(sc, o, t);
  }

  root.Helper = { dress, live, mood };
})(this);
