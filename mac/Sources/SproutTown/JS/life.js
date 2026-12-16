/* Small, clock-driven layers shared by the wallpaper and the construction square.
 * All art is drawn on the generator's pixel grid. The landscape is baked once,
 * then only moving silhouettes and visible windows change between scene bakes. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('./pixelgen.js'));
  else root.TownLife = make(root.PixelGen);
})(this, function (P) {
  'use strict';
  const { C, ihash, bayer } = P;
  const wrap = (x, size) => (x % size + size) % size;
  const wave = (x, period, phase) => Math.sin(x / period + phase);
  const pennant = [
    ['rrgggrr.', 'rggggrrr', 'grrrr...'],
    ['.rrrggg.', 'rrrgggrr', 'ggrrrr..'],
    ['....rrr.', 'rrggggrr', 'rgggrrr.', 'rrr.....'],
    ['.gggrr..', 'rrgggrr.', 'rrrgggrr']
  ];

  function landscape(sc, seed) {
    const dark = sc.time === 'dusk', w = sc.w, h = Math.max(1, sc.horizonY);
    const rng = P.rng(seed + 236), phase = rng.f() * 6;
    const sky = new Uint8Array(w * h), clear = new Int32Array(w);
    const colours = dark ? P.RAMP.dusk : P.RAMP.sky;
    const towers = [], sun = Math.round(w * .76);
    // Use the study's stepped gradient and Bayer transition, with three ridges
    // of different frequencies. Only the most distant crests catch the light.
    for (let x = 0; x < w; x++) {
      const far = Math.round(h - 27 + 6 * wave(x, 58, phase) + 3 * wave(x, 17, 1) + 1.5 * wave(x, 7, 2));
      const mid = Math.round(h - 18 + 4 * wave(x, 40, 1) + 2 * wave(x, 13, phase));
      const fir = Math.round(h - 10 + 2 * wave(x, 19, 3) - 3 * ihash(x >> 1, seed));
      clear[x] = far;
      for (let y = 0; y < h; y++) {
        const t = Math.min(colours.length - 1, y * (colours.length - 1) / Math.max(1, h - 22));
        const k = Math.floor(t), d = bayer(x, y);
        let col = colours[t - k > .76 + .24 * d ? k + 1 : k];
        if (dark && y < (h - 22) * .57 && ihash(x, y, 77) < .0035) col = C('pale', 4);
        if (dark && (x - sun) ** 2 + (y - h + 35) ** 2 < 64) col = C('cream', y < h - 35 ? 4 : 3);
        if (y >= far) col = dark ? C('dusk', y === far ? 3 : 2) : C('hill', y < far + 2 ? 3 : 2);
        if (y >= mid) col = dark ? C('hillDusk', 1) : C('hill', 1);
        if (y >= fir) col = dark ? C('ink', 1) : C('slate', 2);
        sky[y * w + x] = col;
      }
    }
    const put = (x, y, c) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      clear[x] = Math.min(clear[x], y);
      sky[y * w + x] = c;
    };
    const stone = C(dark ? 'ink' : 'hill', dark ? 2 : 1), trim = C(dark ? 'stone' : 'pale', dark ? 2 : 3);
    const base = x => Math.round(h - 7 + wave(x, 40, phase) * 2);
    for (let x = 0; x < w; x++) {
      const top = base(x) - (x % 5 < 2 ? 1 : 0);
      for (let y = top; y < h; y++) put(x, y, y === top ? trim : stone);
    }
    for (let x = 27; x < w; x += rng.int(64, 98)) {
      const y = base(x) - rng.int(6, 10);
      for (let dx = -5; dx <= 5; dx++) {
        for (let z = y; z < h; z++) put(x + dx, z, dx < -1 ? trim : stone);
        for (let z = y - 8 + Math.round(1.4 * Math.abs(dx)); z <= y; z++)
          put(x + dx, z, C(dark ? 'ink' : 'hill', dx < 0 ? 1 : 0));
      }
      for (const dx of [-2, 2]) for (let j = 2; j <= 3; j++)
        put(x + dx, y + j, dark ? C('ochre', 3) : C('slate', 2));
      for (let k = 8; k <= 14; k++) put(x, y - k, stone);
      towers.push([x, y - 14]);
    }
    // A ragged tree line breaks the straight edge where fields meet the wall.
    for (let x = -3; x < w; x += rng.int(2, 6)) {
      const height = rng.int(3, 8), col = C(dark ? 'ink' : 'sage', dark ? 1 : rng.int(1, 2));
      for (let y = 0; y < height; y++) for (let dx = -(y >> 1); dx <= (y >> 1); dx++) put(x + dx, h - height + y, col);
    }
    sc.backdrop = sky;
    sc.skyline = { clear, towers, phase };
  }

  // Move the cloud banks at different speeds. Do not paint over a chimney,
  // a blueprint, or a mountain just because it lies inside the sky rectangle.
  function skyMotion(sc, rr, buf, t) {
    const { clear, towers, phase } = sc.skyline, w = sc.w, dark = sc.time === 'dusk';
    const dot = (x, y, col, aboveRidge = true) => {
      if (x < 0 || x >= w || y < 0 || y >= sc.horizonY || (aboveRidge && y >= clear[x])) return;
      const i = y * w + x;
      if (!rr.cls[i] && !rr.ghost[i]) buf[i] = col;
    };
    sc.clouds.forEach(([cx, cy, radius], n) => {
      // Keep the banks spread out even after the app has run for days.
      const x = Math.round(wrap(cx + 36 + t * 1.6 + 18 * wave(t, 23 + n * 8, n), w + 72) - 36);
      const y = Math.round(cy);
      for (let dx = -radius; dx <= radius; dx++) {
        const a = dx / radius;
        const height = Math.max(0, 1 - (a * 1.7) ** 2,
          .58 - ((a + .5) * 1.6) ** 2, .42 - ((a - .57) * 1.6) ** 2);
        const top = Math.round(height * radius * .46);
        if (!top) continue;
        for (let j = 0; j < top; j++) {
          const shade = j < Math.min(top - 1, 2 + (dx > radius * .24 ? 2 : 0));
          dot(x + dx, y - j, dark ? C('dusk', shade ? 2 : 4) : C('pale', shade ? 3 : 4));
        }
      }
      for (let dx = -radius; dx < -radius * .42; dx++) dot(x + dx, y + 2, C(dark ? 'dusk' : 'pale', dark ? 3 : 4));
    });
    for (const [x, y] of towers) {
      const rows = pennant[Math.floor(t * 5 + x) % 4];
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) if (row[i] !== '.')
          dot(x + i + 1, y + j, row[i] === 'g' ? C('ochre', 3) : C('tile', dark ? 2 : 3), false);
      });
    }
    const birds = [['k...k', '.k.k.', '..k..'], ['.....', 'kk.kk', '..k..'], ['.....', '..k..', 'kk.kk']];
    for (let n = 0; n < 2; n++) {
      const lead = wrap(t * (n ? 13 : 17) + w * (.2 + n * .62), w + 160) - 60;
      for (let j = 0; j < (n ? 2 : 3); j++) {
        const x = Math.round(n ? w - lead + j * 12 : lead - j * 12);
        const y = Math.round(sc.horizonY * (n ? .2 : .37) + 3 * wave(x, 17, phase) + [0, 4, -2][j]);
        const wing = wave(t, .17, n + j) + .5 * wave(t, 1, j);
        const rows = birds[wing > .6 ? 0 : wing < -.6 ? 2 : 1];
        rows.forEach((row, dy) => {
          for (let dx = 0; dx < 5; dx++) if (row[dx] === 'k') dot(x + dx, y + dy, C('ink', dark ? 0 : 2));
        });
      }
    }
  }

  function canal(sc, rr, buf, t) {
    // Ripples stay between the two banks and leave the timber bridge clear.
    for (let i = 0; i < sc.w / 8; i++) {
      const x = Math.floor(wrap(ihash(i, 90) * sc.w + t * (2 + i % 3), sc.w));
      const y = sc.oy + 214 + Math.floor(ihash(i, 61) * 12);
      if (y < 0 || y >= sc.h || (x > sc.ox && x < sc.ox + 42)) continue;
      const len = Math.round(2 + 2 * wave(t, .48, i));
      for (let dx = 0; dx < len && x + dx < sc.w; dx++) {
        const pos = y * sc.w + x + dx;
        if (rr.cls[pos] === 1) buf[pos] = C('sky', i % 5 ? 0 : 1);
      }
    }
  }

  function ambience(sc, rr, buf, t) {
    skyMotion(sc, rr, buf, t);
    if (sc.time !== 'dusk') return;
    for (const i of rr.windows) {
      const id = rr.bid[i], x = i % sc.w, y = Math.floor(i / sc.w);
      if (rr.emit[i] === 3) {
        buf[i] = C('glow', ihash(x, y, Math.floor(t * 7)) < .3 ? 3 : 2);
        continue;
      }
      // Keep the original window mask. An occasional pane catches the
      // firelight for a second or two, out of phase with the next house.
      const room = (x >> 2) + 7 * (y >> 3);
      const cycle = wrap(t + 19 * ihash(id, room), 19);
      if (cycle < 1.5) buf[i] = C('glow', cycle < .4 ? 1 : cycle < 1.15 ? 2 : 3);
    }
  }

  // Closed pavements in world coordinates. The fountain occupies 108…116 ×
  // 107…115. Opposing traffic keeps to separate sides of the same street.
  const streets = [
    [[96,60],[96,122],[119,122],[119,105],[98,105],[98,60]],
    [[142,98],[98,98],[65,98],[65,96],[142,96]],
    [[15,146],[50,146],[74,146],[96,146],[96,119],[116,119],[116,121],[98,121],[98,148],[15,148]],
    [[146,12],[146,51],[146,73],[146,96],[119,96],[119,118],[121,118],[121,98],[148,98],[148,12]],
    [[104,97],[104,119],[119,119],[119,104],[97,104],[97,97]]
  ];
  const squareStreets = [
    [[25,96],[96,96],[96,109],[80,109],[80,98],[25,98]],
    [[99,45],[99,108],[96,108],[96,45]],
    [[50,98],[106,98],[106,104],[69,104],[69,96],[50,96]],
    [[78,124],[78,103],[98,103],[98,74],[95,74],[95,100],[66,100],[66,124]]
  ];
  const coats = [
    ['blue',2,'red'], ['leaf',3,'wood'], ['red',3,'ochre'],
    ['sage',3,'blue'], ['ochre',3,'green'], ['rose',2,'slate']
  ];
  const stride = [
    ['..hhh..','.hhhhh.','.khssk.','..sss..','..bbb..','.sbbbs.','..bbb..','..ppp..','..p.p..','..f.f..'],
    ['..hhh..','.hhhhh.','.khssk.','..sss..','..bbb..','.sbbb..','..bbbs.','..ppp..','.p...p.','ff...ff'],
    ['..hhh..','.hhhhh.','.khssk.','..sss..','..bbb..','..bbbs.','.sbbb..','..ppp..','...p...','..ff...'],
    ['..hhh..','.hhhhh.','.khssk.','..sss..','..bbb..','..bbbs.','.sbbb..','..ppp..','.p..p..','.ff.ff.']
  ];
  const left = stride.map(rows => rows.map(row => row.split('').reverse().join('')));
  function walk(sc, seed, t, population, busy, square = false) {
    const paths = square ? squareStreets : streets;
    const sprites = [];
    for (let id = 0; id < population; id++) {
      if (busy.has(id)) continue;
      const lane = paths[id % paths.length], pace = 6.8 + 2.6 * ihash(seed, id, 21);
      const legs = lane.map(([x, y], i) => {
        const [X, Y] = lane[(i + 1) % lane.length], dx = X - x, dy = Y - y;
        const duration = Math.hypot(dx, dy) / pace;
        const wait = ihash(id, i, seed) < .45 ? .7 + 1.8 * ihash(i, seed, id) : 0;
        return { x, y, dx, dy, duration, wait };
      });
      const period = legs.reduce((sum, leg) => sum + leg.duration + leg.wait, 0);
      let clock = wrap(t + (id * .23 + ihash(id, seed) * .39) * period, period);
      for (const leg of legs) {
        const { dx, dy, duration, wait } = leg;
        if (clock >= duration + wait) { clock -= duration + wait; continue; }
        // Ease into and out of stops in continuous world coordinates.
        // Only the sprite painter rounds the projected position to a pixel.
        const t = Math.min(1, clock / duration), ramp = Math.min(.2, .16 / duration);
        const travel = t < ramp ? .5*t*t/ramp : t > 1-ramp ?
          1-ramp - .5*(1-t)*(1-t)/ramp : t - .5*ramp;
        const u = travel / (1-ramp), phase = u * duration * pace * 1.25;
        const frame = t === 1 ? 0 : Math.floor(phase) % 4;
        const x = leg.x + dx * u, y = leg.y + dy * u;
        const [coat, shade, hat] = coats[id % coats.length];
        const map = { ...P.SPRC, b: [coat, shade], h: [hat, 2] };
        sprites.push({ type: 'grid', x, y, z: t === 1 ? 0 : .38*(1-Math.cos(phase*Math.PI)), ax: 3, rows: (dx < dy ? left : stride)[frame],
          map, bias: 2, lit: 1 });
        break;
      }
    }
    sprites.sort((a, b) => a.x + a.y - b.x - b.y);
    for (const s of sprites) {
      sc.sprites.push({ type: 'grid', x: s.x, y: s.y, z: 0, rows: ['.kkkkk.'], ax: 3, bias: 1 });
      sc.sprites.push(s);
    }
  }

  // Draw gauges last, clear of adjacent sites, even when a pair of
  // neighbouring lots starts on the very same tick.
  function gauges(sc) {
    const bars = sc.sprites.filter(s => s.type === 'gauge');
    if (!bars.length) return;
    sc.sprites = sc.sprites.filter(s => s.type !== 'gauge');
    const placed = [];
    for (const bar of bars) {
      const x = Math.max(18, Math.min(sc.w - 18, Math.round(sc.ox + 2 * (bar.x - bar.y))));
      let y = Math.max(6, Math.min(sc.h - 6, Math.round(sc.oy + bar.x + bar.y - bar.z)));
      while (placed.some(p => Math.abs(p.x - x) < bar.w + 4 && Math.abs(p.y - y) < 7)) y += 7;
      placed.push({ x, y });
      bar.screen = { x, y };
      sc.sprites.push(bar);
    }
  }

  function fountain(sc, t) {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, u = wrap(t * 1.05 + i * .39, 1);
      sc.sprites.push({ type: 'px', x: 112 + Math.cos(a) * 3 * u, y: 111 + Math.sin(a) * 3 * u,
        z: 10 + u * (10 - 17 * u), col: C('sky', i % 2 + 1), lit: 1, bias: 2 });
    }
  }

  return { landscape, ambience, walk, fountain, gauges, canal };
});
