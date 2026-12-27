/* The houses of the lane town. Every one is drawn at the same pixel scale: a door is 10 px high in a cottage and in a
 * tower, so nothing is squeezed to fit. A house is decided by what is saved about it (kind, size, seed, look) and the
 * width of its lot, never by its neighbours. Solids come from pixelgen.js; this file decides which ones and paints them.
 *
 * Canonical space: x runs along the street (0…w), the front stands at y = d and faces +y, z is up and 1 px high.
 * em on a texture pixel: 1 glass, 2 skylight, 3 fire, 4 ledge that catches snow, 5 blossom, 6 leaf (see weather.js). */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, MAT, Tex, ihash, rng, hashStr } = P;
  const GROUND = 13, FLOOR = 10;

  // The saved wall and roof name a family; the seed picks a member, so a captured colour stays recognisable.
  const WALL = {
    cream: [['cream', 5], ['pale', 1], ['ochre', 1]], rose: [['rose', 4], ['redbrick', 2], ['lilac', 1.5]],
    pale: [['pale', 2], ['azure', 3], ['lilac', 1]], sage: [['sage', 3], ['mint', 3]], ochre: [['ochre', 4], ['cream', 1]]
  };
  const ROOF = {
    tile: [['tile', 5], ['plum', 1.4]], tile2: [['tile2', 4], ['thatch', 1.3], ['shingle', 1.5]],
    slate: [['slate', 3], ['copper', 1.6]], moss: [['moss', 2], ['copper', 2]]
  };
  const FORMS = {
    cottage: { S: [['gable', 3], ['eaves', 3], ['thatch', 2.6], ['garden', 2.4], ['halfhip', 1.6], ['gambrel', 1.2]],
      M: [['cross', 2.4], ['garden', 2], ['gambrel', 2], ['halfhip', 2], ['step', 1.2], ['twin', 1.4], ['turret', 1.4], ['thatch', 1], ['gable', 1.4], ['eaves', 1]],
      L: [['cross', 2], ['turret', 2], ['mansard', 1.6], ['twin', 1.6], ['step', 1.4], ['tower', 1.6], ['halfhip', 1.4], ['terrace', 1]] },
    book: { S: [['step', 2], ['cross', 2], ['gable', 1.5], ['arcade', 1.5]], M: [['step', 2.4], ['arcade', 2], ['turret', 1.6], ['mansard', 1.5], ['cross', 1.2]],
      L: [['step', 2.2], ['arcade', 1.8], ['turret', 2], ['mansard', 2], ['tower', 1]] },
    photo: { S: [['atelier', 3], ['mansard', 1.2], ['terrace', 1.4]], M: [['atelier', 2.4], ['dome', 2], ['mansard', 1.6], ['terrace', 1.6]],
      L: [['dome', 2.4], ['atelier', 2], ['mansard', 1.8], ['turret', 1.2]] },
    store: { S: [['hoist', 2], ['gambrel', 2.4], ['granary', 2]], M: [['hoist', 2], ['gambrel', 2], ['mill', 2], ['granary', 1.6], ['twin', 1.2]],
      L: [['mill', 2.4], ['hoist', 2], ['twin', 1.6], ['granary', 1.4], ['gambrel', 1]] },
    smithy: { S: [['forge', 3], ['kiln', 2]], M: [['forge', 2.6], ['kiln', 2.2]], L: [['forge', 2.4], ['kiln', 2.4]] },
    clock: { S: [['cupola', 3], ['belfry', 1.5]], M: [['belfry', 2.4], ['cupola', 2], ['turret', 1.2]], L: [['belfry', 3], ['tower', 1.4], ['cupola', 1]] }
  };
  const LOW = { cottage: ['thatch', 'eaves', 'gable', 'halfhip'], book: ['gable', 'eaves'], photo: ['atelier', 'terrace'], store: ['gambrel', 'granary'], smithy: ['forge', 'kiln'], clock: ['cupola'] };

  // What a dedicated building always wears; the seed still picks the rest.
  const TAGS = {
    buildError: { wall: 'stone', roof: 'tile', trim: 'wood', finish: 'stone', base: 'stone', floors: [1, 2, 2], d: 14 },
    tutorial: { wall: 'cream', roof: 'slate', trim: 'oxblood', finish: 'timber', base: 'stone', floors: [2, 3, 3], d: 12 },
    schedule: { wall: 'rose', roof: 'tile', trim: 'oxblood', finish: 'timber', base: 'stone', floors: [2, 2, 2], d: 13 },
    inventory: { wall: 'ochre', roof: 'tile2', trim: 'wood', finish: 'timber', base: 'stone', floors: [2, 2, 3], d: 12 },
    expenses: { wall: 'pale', upper: 'cream', roof: 'gold', trim: 'wood', finish: 'plaster', base: 'wall', floors: [2, 2, 2], d: 12 },
    palette: { wall: 'cream', upper: 'sage', roof: 'slate', trim: 'painted', finish: 'timber', base: 'stone', floors: [2, 2, 3], d: 12 }
  };

  // Decides the form and the footprint. `before` is what stood on the lot until now: a rebuilt lot looks different.
  function plan(b, { low = false, corner = false, before } = {}) {
    const r = rng((b.seed ^ hashStr('house/' + b.kind)) >>> 0), wide = b.w >= 18, slim = b.w < 12;
    const forms = (low ? LOW[b.kind].map(f => [f, 1]) : FORMS[b.kind][b.size]).filter(([f]) =>
      !(slim && ['twin', 'mill', 'arcade', 'garden', 'turret', 'dome', 'granary', 'kiln'].includes(f)) && !(wide && f === 'tower'));
    let form = r.wpick(forms);
    const others = forms.filter(([f]) => f !== before);
    if (form === before && others.length) form = r.wpick(others);
    const h = {
      form, corner, wall: r.wpick(WALL[b.wall] || [[b.wall, 1]]), roof: r.wpick(ROOF[b.roofMat] || [[b.roofMat, 1]]),
      floors: low ? 1 : b.kind === 'cottage' ? { S: r.pick([1, 1, 2]), M: 2, L: r.pick([2, 2, 3]) }[b.size] : { S: r.pick([1, 2, 2]), M: r.pick([2, 2, 2, 3]), L: r.pick([2, 3, 3]) }[b.size],
      trim: r.wpick([['wood', 5], ['oxblood', 3], ['painted', 1.2]]), r
    };
    h.upper = b.wall2 && b.wall2 !== b.wall ? r.wpick(WALL[b.wall2] || [[b.wall2, 1]]) : h.wall;
    if (form === 'thatch') { h.roof = 'thatch'; h.floors = 1; }
    if (form === 'garden') h.floors = Math.min(h.floors, 2);
    if (h.roof === 'thatch' && h.floors > 2) h.roof = 'tile2';
    h.finish = b.timber ? 'timber' : r.wpick([['plaster', 3], ['stone', 1.6], ['brick', 1.6]]);
    if (h.wall === 'redbrick') h.finish = r.chance(.5) ? 'brick' : h.finish;
    h.base = b.biz ? r.wpick([['stone', 5], ['wall', 3], ['brick', 1]]) : r.wpick([['wall', 5], ['stone', 3]]);
    b.d = { garden: 15.5, turret: 13.5, twin: 12, mill: 14, tower: 11, forge: 14, kiln: 13, granary: 12.5, arcade: 13 }[form] || 10.5 + r.int(0, 4) / 2;
    const own = b.tag && TAGS[b.tag];
    if (own) { Object.assign(h, own, { form: b.tag, upper: own.upper || own.wall, floors: low ? 1 : own.floors[['S', 'M', 'L'].indexOf(b.size)] }); b.d = own.d; }
    b.house = h; b.scale = 1; b.jetty = 0; b.lean = false;
    return b;
  }

  // ------------------------------------------------------------------ paint
  const has = (em, tx, u, v) => tx.em[v * tx.w + u] === em;
  function plaster(tx, u0, v0, w, h, m, seed) {
    tx.rect(u0, v0, w, h, m, 0);
    // A few flakes, each a small island.
    for (let k = 0; k < w * h / 90; k++) {
      const u = u0 + 1 + Math.floor(ihash(k, seed, 1) * (w - 4)), v = v0 + 1 + Math.floor(ihash(k, seed, 2) * (h - 3));
      const off = ihash(k, seed, 3) < .6 ? -1 : 1;
      tx.put(u, v, m, off); tx.put(u + 1, v, m, off); if (ihash(k, seed, 4) < .5) tx.put(u + 1, v + 1, m, off);
    }
  }
  function ashlar(tx, u0, v0, w, h, seed, m = 'stone') {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const row = Math.floor(v / 3), x = u + (row % 2) * 3 + seed % 5, block = Math.floor(x / 6);
      tx.put(u0 + u, v0 + v, m, v % 3 === 2 || x % 6 === 0 ? -1 : ihash(row, block, seed) < .22 ? 1 : ihash(row, block, seed + 1) < .12 ? -1 : 0);
    }
  }
  function bricks(tx, u0, v0, w, h, m = 'redbrick', seed = 0) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const row = v >> 1, x = u + (row % 2) * 2;
      tx.put(u0 + u, v0 + v, m, v % 2 && x % 4 === 0 ? -1 : ihash(row, x >> 2, seed) < .14 ? 1 : ihash(row, x >> 2, seed + 7) < .1 ? -1 : 0);
    }
  }
  function planks(tx, u0, v0, w, h, m = 'wood', seed = 0) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++)
      tx.put(u0 + u, v0 + v, m, u % 4 === 3 ? -1 : ihash(u >> 2, 5, seed) < .3 ? 1 : 0);
  }
  function fill(tx, u0, v0, w, h, finish, m, seed) {
    if (finish === 'stone') ashlar(tx, u0, v0, w, h, seed);
    else if (finish === 'brick') bricks(tx, u0, v0, w, h, 'redbrick', seed);
    else if (finish === 'plank') planks(tx, u0, v0, w, h, 'door', seed);
    else plaster(tx, u0, v0, w, h, m, seed);
  }
  const glass = (tx, u, v, i) => tx.raw(u, v, i === 2 ? C('sky', 2) : i === 1 ? C('slate', 2) : C('ink', 2), i ? C('slate', 1) : C('ink', 1), 1);

  // One window: glass w × h with its sill at v0-1. `o`: frame, shut, box, arch, grid.
  function pane(tx, u0, v0, w, h, o) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      if (o.arch && v === h - 1 && (u === 0 || u === w - 1) && w > 2) continue;
      glass(tx, u0 + u, v0 + v, v >= h - 2 && u === 0 ? 2 : u + h - v <= 3 ? 1 : 0);
    }
    if (o.grid) { for (let u = 0; u < w; u++) tx.put(u0 + u, v0 + Math.floor(h / 2), o.frame, 1); if (w > 3) for (let v = 0; v < h; v++) tx.put(u0 + (w >> 1), v0 + v, o.frame, 1); }
    for (let u = -1; u <= w; u++) { tx.put(u0 + u, v0 - 1, o.sill || 'cream', 1, 4); if (!o.arch || (u >= 0 && u < w)) tx.put(u0 + u, v0 + h, o.frame, 0); }
    if (o.shut) for (let v = 0; v < h; v++) {
      tx.put(u0 - 1, v0 + v, o.shut, v % 2 ? 0 : 1); tx.put(u0 + w, v0 + v, o.shut, v % 2 ? -1 : 0);
      if (o.shut2) { tx.put(u0 - 2, v0 + v, o.shut, 0); tx.put(u0 + w + 1, v0 + v, o.shut, -1); }
    }
    if (o.box) for (let u = -1; u <= w; u++) {
      tx.put(u0 + u, v0 - 2, 'wood', u % 2 ? 0 : 1);
      const bloom = (u + o.box) % 2;
      tx.raw(u0 + u, v0 - 1, bloom ? C('red', 3) : C('leaf', 3), bloom ? C('red', 2) : C('leaf', 2), bloom ? 5 : 6);
    }
  }
  function door(tx, u0, w, h, m, o = {}) {
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      if (o.arch && v === h - 1 && (u === 0 || u === w - 1)) continue;
      tx.put(u0 + u, v, m, o.double && u === w >> 1 ? -2 : u % 2 ? -1 : 0);
    }
    if (o.light) for (let u = 1; u < w - 1; u++) glass(tx, u0 + u, h - 3, u === 1 ? 1 : 0);
    for (let u = 0; u < w; u++) if (h > 7) tx.put(u0 + u, 2, 'ink', 1);
    tx.put(u0 + w - 2, 4, 'gold', 1);
    for (let v = 0; v < h; v++) { tx.put(u0 - 1, v, o.jamb || 'stone', v % 3 ? 0 : 1); tx.put(u0 + w, v, o.jamb || 'stone', -1); }
    for (let u = o.arch ? 0 : -1; u < w + (o.arch ? 0 : 1); u++) tx.put(u0 + u, h, o.jamb || 'stone', 1);
  }
  function brace(tx, a, z, v0, v1, m, style) {
    const n = Math.min(z - a - 1, v1 - v0);
    for (let k = 0; k < n; k++) {
      const v = v0 + Math.floor(k * (v1 - v0) / n);
      if (style !== 'back') tx.put(a + 1 + k, v, m, 0);
      if (style === 'x' || style === 'back') tx.put(z - 1 - k, v, m, 0);
    }
  }
  const bays = (w, size) => { const n = Math.max(1, Math.round(w / size)); return Array.from({ length: n + 1 }, (_, i) => Math.round(i * (w - 1) / n)); };

  // ------------------------------------------------------------------ solids
  function build(b, X, Y, front) {
    const h = b.house, W = b.w, D = b.d, swap = front === 'px', out = [], S = b.seed;
    const r = rng((S * 31 + 7) >>> 0), biz = b.biz, corner = h.corner && biz;
    let step = 1;
    const pitch = r.pick([2, 2.5, 3]);
    const world = (x, y, z) => swap ? [X + y, Y + x, z] : [X + x, Y + y, z];
    b.toWorld = world; b.smoke = []; b.extras = []; b.sign = null; b.smokeDark = false; b.rope = b.vane = undefined;
    // Which side of the light a canonical face lands on.
    const L = swap ? 'R' : 'L', R = swap ? 'L' : 'R';
    function solid(planes, faces, round) {
      const pl = planes.map(([nx, ny, nz, c, id]) => { if (swap) [nx, ny] = [ny, nx]; return [nx, ny, nz, c + nx * X + ny * Y, id]; });
      const p = P.makePiece(pl, faces, { b, step, swap, X, Y });
      if (round) { const [cx, cy, R0, z0, z1] = round, [x, y] = world(cx, cy, 0), e = R0 * 1.03; p.bb = [x - e, y - e, z0, x + e, y + e, z1]; }
      out.push(p);
    }
    const mat = (m, off = 0, pat) => ({ t: 'mat', mat: m, off, pat });
    function box(x0, y0, z0, x1, y1, z1, m, o = {}) {
      const f = typeof m === 'string' ? mat(m, o.off | 0, o.pat) : m;
      solid(P.boxPlanes(x0, y0, z0, x1, y1, z1), { py: o.py || f, px: o.px || f, pz: o.pz || (typeof m === 'string' ? mat(o.top || m, o.topOff | 0) : f) });
    }
    const wall = (tex, u0, z0 = 0) => ({ t: 'wall', tex, u0, z0 });
    const prop = (x, y, z, rows, map, o = {}) => {
      const [a, c] = world(x, y, z);
      b.extras.push({ type: 'grid', x: a, y: c, z, rows, ax: rows[0].length >> 1, map, bias: 4, ...o });
    };

    // --- walls
    const style = { frame: h.finish === 'timber' ? h.trim : 'cream', shut: r.chance(h.finish === 'timber' ? .28 : biz ? .35 : .6) ? r.pick(['green', 'blue', 'red', 'copper', 'wood']) : null,
      box: r.chance(biz ? .3 : .5) ? 1 + r.int(0, 1) : 0, grid: r.chance(.6), arch: h.finish !== 'timber' && r.chance(.45), w: r.pick([3, 3, 4]), h: r.pick([5, 5, 6]) };
    if (b.win && b.win.shut) style.shut = b.win.shut;
    if (b.win && b.win.box) style.box = style.box || 1;
    if (style.shut === 'red') style.shut = 'tile';
    const braces = b.timberStyle === 'mixed' ? r.pick(['x', 'k', 'slash']) : b.timberStyle;
    const doorMat = b.doorMat === 'red' ? 'tile' : b.doorMat === 'blue' ? 'azure' : b.doorMat;

    /* The wall of one volume as one picture: storeys from the ground up, then the gable. o.top(u) is the roof line over
     * column u when the gable is part of the wall. */
    function facade(len, zs, o) {
      const w = Math.round(2 * len), H = zs[zs.length - 1], up = o.rise ? Math.ceil(o.rise) + 3 : 0;
      const tx = new Tex(w, H + up, o.cls), posts = bays(w, o.bay || 8), role = o.role, tall = up && w >= 14;
      const kinds = o.kinds || [];
      for (let f = 0; f + 1 < zs.length; f++) {
        const z0 = zs[f], fh = zs[f + 1] - z0, ground = f === 0 && !o.aloft;
        const m = ground ? h.wall : h.upper, fin = kinds[f] || (ground && h.base !== 'wall' ? h.base : h.finish), timber = fin === 'timber';
        fill(tx, 0, z0, w, fh, fin, m, S + f * 3);
        if (timber) {
          tx.rect(0, z0, w, 1, h.trim, 0); tx.rect(0, z0 + fh - 1, w, 1, h.trim, 0);
          for (const p of posts) tx.rect(p, z0, 1, fh, h.trim, 0);
        } else if (f) tx.rect(0, z0, w, 1, 'stone', 1, 4);
        if (!timber && fin !== 'plank') for (let v = 0; v < fh; v++) if (v % 4 < 3) { const q = v % 8 < 4 ? 2 : 3; tx.rect(0, z0 + v, q, 1, 'stone', 0); tx.rect(w - q, z0 + v, q, 1, 'stone', 0); }
        const shop = ground && (role === 'front' || o.shop);
        const di = Math.min(posts.length - 2, Math.floor((o.doorAt ?? b.doorPos) * (posts.length - 1)));
        for (let i = 0; i + 1 < posts.length; i++) {
          const a = posts[i], z = posts[i + 1], inner = z - a - 1;
          if (o.skip && o.skip(a, z, f)) continue;
          if (shop && i === di) {
            const dw = Math.min(inner, biz ? 5 : 5), u = a + 1 + ((inner - dw) >> 1);
            door(tx, u, dw, 10, doorMat, { arch: fin === 'stone' || S % 3 === 0, light: S % 5 < 2, jamb: timber ? h.trim : 'stone' });
            continue;
          }
          if (shop && biz && b.kind !== 'store') {
            for (let v = 3; v < 10; v++) for (let u = a + 1; u < z; u++) glass(tx, u, v, v > 7 && u < a + 3 ? 2 : v > 6 && u < a + 4 ? 1 : 0);
            for (let u = a + 3; u < z - 1; u += 3) tx.rect(u, 3, 1, 7, h.trim, 1);
            tx.rect(a + 1, 2, inner, 1, 'cream', 1, 4); tx.rect(a + 1, 1, inner, 1, h.trim, 0); tx.rect(a + 1, 10, inner, 1, h.trim, 1);
            for (let u = a + 1; u < z; u++) if ((u + S) % 2) { const c = C(b.kind === 'book' ? ['red', 'gold', 'green'][u % 3] : b.kind === 'photo' ? 'sky' : 'gold', 2); if (!has(0, tx, u, 3)) tx.raw(u, 3, c, c); }
            continue;
          }
          const ww = Math.min(style.w, inner - (style.shut ? 2 : 1)), wh = Math.min(style.h, fh - 5), blank = role === 'side' && (i + f + S) % 3 === 0;
          if (ww < 2 || blank || (ground && role === 'side' && !o.shop && i % 2)) {
            if (timber && !ground) brace(tx, a, z, z0 + 1, z0 + fh - 2, h.trim, braces === 'k' ? (i % 2 ? 'back' : 'slash') : braces);
            continue;
          }
          const v0 = z0 + (ground ? 4 : 3), u = a + 1 + Math.floor((inner - ww) / 2);
          pane(tx, u, v0, ww, wh, { frame: timber ? h.trim : style.frame, sill: fin === 'timber' ? 'cream' : 'stone', shut: inner >= ww + 2 ? style.shut : null,
            box: role === 'front' && f === 1 && style.box && (style.box > 1 || i % 2 === 0) ? S + i & 1 || 2 : 0, arch: style.arch, grid: style.grid });
        }
      }
      if (up) {
        const m = h.upper, timber = h.finish === 'timber' || h.finish === 'plank', fin = o.gable || h.finish;
        fill(tx, 0, H, w, up, fin, m, S + 11);
        if (timber) {
          tx.rect(0, H, w, 1, h.trim, 0);
          for (const q of w >= 22 ? [.25, .5, .75] : [.5]) tx.rect(Math.round(q * (w - 1)), H, 1, up, h.trim, 0);
          tx.rect(0, H + Math.round(up * .52), w, 1, h.trim, 0);
        }
        const mid = Math.floor(w / 2);
        if (o.hoist) { door(tx, mid - 2, 4, 1, 'door'); planks(tx, mid - 3, H + 1, 6, 8, 'door', S); tx.rect(mid - 3, H + 9, 6, 1, h.trim, 1); tx.rect(mid - 4, H + 1, 1, 8, h.trim, 0); tx.rect(mid + 3, H + 1, 1, 8, h.trim, 0); tx.rect(mid - 3, H + 4, 6, 1, 'ink', 1); }
        else if (o.round) { for (let v = 0; v < 5; v++) for (let u = 0; u < 5; u++) { const q = Math.hypot(u - 2, v - 2); if (q < 1.6) glass(tx, mid - 2 + u, H + 3 + v, u + 4 - v < 2 ? 2 : 0); else if (q < 2.6) tx.put(mid - 2 + u, H + 3 + v, 'cream', 1, v === 4 ? 4 : 0); } }
        else if (tall) {
          if (w >= 24 && up > 9) for (const u of [Math.round(w * .32), Math.round(w * .64)]) pane(tx, u - 1, H + 3, 3, 4, { frame: h.trim, sill: 'cream', arch: style.arch });
          else pane(tx, mid - 1, H + 3, 3, Math.min(4, up - 6), { frame: h.trim, sill: 'cream', arch: style.arch });
        }
        // Barge boards follow the roof line, with a shadow under them.
        if (o.top) for (let u = 0; u < w; u++) {
          const e = Math.floor(o.top(u));
          for (let v = Math.max(H, e - 3); v < H + up; v++) tx.put(u, v, v >= e - 1 ? (o.barge || h.trim) : m, v >= e - 1 ? (v >= e ? 1 : 0) : v === e - 2 ? -1 : 0);
        }
      }
      return tx;
    }
    // Storey heights as a list of floor lines.
    const lines = (n, ground = biz ? GROUND + 1 : GROUND) => { const z = [0, ground]; for (let i = 1; i < n; i++) z.push(z[i] + FLOOR); return z; };

    // Stacks one box per storey, each a construction step. `out` pushes the upper storeys over the street.
    function body(x0, y0, x1, y1, zs, tf, ts, o = {}) {
      for (let f = 0; f + 1 < zs.length; f++) {
        step = Math.max(step, f + 1);
        const jut = f && o.jetty ? .5 : 0;
        solid(P.boxPlanes(x0, y0, zs[f], x1, y1 + jut, zs[f + 1]), { py: wall(tf, x0), px: wall(ts, y1 + jut), pz: mat('stone') });
        if (jut && f === 1) for (let x = x0 + 1; x < x1 - .5; x += 3) box(x, y1, zs[1] - 2, x + .5, y1 + .5, zs[1], h.trim);
      }
      if (!o.bare) box(x0, y1, 0, x1, y1 + .5, 2, 'stone', { off: -1 });
      step++;
    }

    // --- roofs
    function tiles(w, rows, cls, m = h.roof, o = {}) {
      const tx = new Tex(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(rows)), cls);
      const M = MAT[m];
      for (let v = 0; v < tx.h; v++) for (let u = 0; u < tx.w; u++) {
        let off = 0;
        if (m === 'thatch') {
          // Bundles laid in courses, darker where each course ends in a ragged hem.
          const course = 7, hem = v + Math.floor(ihash(u >> 1, 0, S) * 3), q = hem % course;
          off = q === course - 1 ? -2 : q === course - 2 && ihash(u, 1, S) < .7 ? -1 : q < 2 ? 1 : ihash(u, hem / course | 0, S + 3) < .16 ? -1 : 0;
          if (v < 3) off = v === 2 ? -2 : (u % 4 < 2 ? 1 : 0);
        } else if (m === 'copper') off = u % 5 === 0 ? 1 : u % 5 === 1 ? -1 : (v + Math.floor(u / 5) * 5) % 13 === 0 ? -1 : 0;
        else if (m === 'slate' || m === 'shingle') {
          const row = Math.floor(v / 3), q = v % 3, x = u + (row % 2) * 2;
          off = q === 2 ? -1 : x % 4 === 0 && q === 1 ? -1 : ihash(x >> 2, row, S) < .13 ? 1 : ihash(x >> 2, row, S + 9) < .09 ? -1 : 0;
        } else {
          const row = Math.floor(v / 4), q = v % 4, x = u + (row % 2) * 2, t = x >> 2;
          off = q === 3 ? -1 : q === 2 && x % 4 === 0 ? -1 : q === 0 && x % 4 === 1 ? 1 : ihash(t, row, S) < .07 ? 1 : ihash(t, row, S + 9) < .06 ? -1 : 0;
        }
        tx.put(u, v, M, off);
        if (M.moss && ihash(u >> 1, v >> 1, S + 5) < .1 + .3 * v / tx.h) tx.raw(u, v, C('moss', cls === 'R' ? 1 : 2), C('moss', 1));
      }
      if (m !== 'thatch') for (let u = 0; u < tx.w; u++) { tx.put(u, 0, M, 1); if (tx.h > 1) tx.put(u, 1, M, u % 4 ? 0 : -1); }
      if (o.sky) {
        // Skylights: tall panes let into the slope.
        const { u0, u1, v0, v1 } = o.sky;
        for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
          if (v === v0 || v === v1 || (u - u0) % 5 === 0 || u === u1) tx.put(u, v, 'painted', 1);
          else tx.raw(u, v, v < v0 + 3 ? C('pale', 4) : (u + v) % 9 < 2 ? C('sky', 2) : C('sky', v > v0 + 6 ? 0 : 1), C('slate', 2), 2);
        }
      }
      return tx;
    }
    const steep = (c, k) => ({ t: 'roof', axis: c[0], tex: c[1], ridge: c[2], k, x0: c[3], y0: c[3] });
    const under = 1.5, ov = .5;
    /* A pitched roof over the rectangle, ridge along 'x' or 'y'. The solid carries the gable wall on its open end, so
     * wall and roof always meet. o: hang, hip (1 cuts the visible gable end), tex on the gable, m, sky. */
    function roof(axis, x0, y0, x1, y1, z, k, o = {}) {
      const m = o.m || h.roof, along = axis === 'x', hang = o.hang ?? .5;
      const c = along ? o.ridge ?? (y0 + y1) / 2 : o.ridge ?? (x0 + x1) / 2, half = (along ? y1 : x1) - c, zr = z + k * half + 1;
      const back = c - (along ? y0 : x0), kb = back > 0 ? k * half / back : k;
      const bottom = z + 1 - k * ov - under - (m === 'thatch' ? 2 : 0);
      const rows = (half + ov) * (2 + k) + 2, len = along ? x1 - x0 + 2 * hang : y1 - y0 + 2 * hang;
      const tx = tiles(2 * len + 2, rows, along ? L : R, m, o);
      const pl = along
        ? [[0, k, 1, zr + k * c, 'sy'], [0, -kb, 1, zr - kb * c, 'syn'], [1, 0, 0, x1 + hang, 'px'], [-1, 0, 0, -(x0 - (o.flushL ? 0 : hang)), 'nx'], [0, 1, 0, y1 + ov, 'py'], [0, -1, 0, -(y0 - ov), 'ny'], [0, 0, -1, -bottom, 'nz']]
        : [[k, 0, 1, zr + k * c, 'sx'], [-kb, 0, 1, zr - kb * c, 'sxn'], [0, 1, 0, y1 + hang, 'py'], [0, -1, 0, -(y0 - hang), 'ny'], [1, 0, 0, x1 + ov, 'px'], [-1, 0, 0, -(x0 - ov), 'nx'], [0, 0, -1, -bottom, 'nz']];
      const edge = { t: 'fascia', mat: m === 'thatch' ? 'door' : h.trim };
      const slope = steep(along ? ['x', tx, c, x0 - hang] : ['y', tx, c, y1 + hang], k);
      const faces = along ? { sy: slope, py: edge, px: o.gable ? wall(o.gable, y1) : edge } : { sx: slope, px: edge, py: o.gable ? wall(o.gable, x0) : edge };
      if (o.hip) {
        // Cut the gable: from the ridge down when hip = 1, only its tip when smaller.
        const kh = o.hipK || 2.5, cut = zr - (zr - z) * o.hip + kh * (along ? x1 : y1) + (o.hip === 1 ? 1 : 0);
        pl.push(along ? [kh, 0, 1, cut, 'hx'] : [0, kh, 1, cut, 'hy']);
        const top = (cut - zr) / kh, ht = tiles(2 * ((along ? y1 - y0 : x1 - x0) + 2), 60, along ? R : L, m);
        faces[along ? 'hx' : 'hy'] = steep(along ? ['y', ht, top, y1 + ov] : ['x', ht, top, x0 - ov], kh);
        if (o.hip === 1) { const back = kh, q = zr + 1 - back * (along ? x0 : y0) + 0; pl.push(along ? [-back, 0, 1, z + 1 - back * x0, 'q'] : [0, -back, 1, z + 1 - back * y0, 'q']); }
      }
      solid(pl, faces);
      return zr;
    }
    // Roof line over texture column u of the gable end, for the barge boards.
    const line = (a0, a1, z, k, c = (a0 + a1) / 2, shift = 0) => u => { const at = a0 + (u + .5) / 2 + shift, kb = k * (a1 - c) / Math.max(.1, c - a0); return z + 1 + (at > c ? k * (a1 - at) : kb * (at - a0)); };

    function chimney(x, y, z0, z1, o = {}) {
      const s = o.s || 1.5, m = o.m || (h.finish === 'brick' || r.chance(.4) ? 'redbrick' : 'stone');
      box(x, y, z0, x + s, y + s, z1, m, { pat: 'brick', pz: mat('ink') });
      box(x - .25, y - .25, z1 - 2, x + s + .25, y + s + .25, z1, 'stone', { off: 1, pz: mat('ink', 0) });
      if (o.pot !== false && r.chance(.6)) { box(x + s / 2 - .5, y + s / 2 - .5, z1, x + s / 2 + .5, y + s / 2 + .5, z1 + 3, 'tile2', { pz: mat('ink') }); z1 += 3; }
      b.smoke.push(world(x + s / 2, y + s / 2, z1));
    }
    // A house-shaped window on the slope; `at` runs along the ridge, `foot` is where its sill meets the roof.
    function dormer(axis, at, face, foot, o = {}) {
      const w = o.w || 3, dh = o.h || 6, k = o.k || 2, depth = o.depth || 5, px = Math.round(2 * w), e = foot + dh, zr = e + k * w / 2;
      const tx = new Tex(px, dh + Math.ceil(k * w / 2) + 2, axis === 'x' ? L : R);
      tx.fill(o.wall || h.upper, 0);
      pane(tx, 1, 2, px - 2, dh - 3, { frame: h.trim, sill: 'cream' });
      for (let u = 0; u < px; u++) { const t = Math.floor(e - foot + k * Math.min((u + .5) / 2, w - (u + .5) / 2)); for (let v = t - 1; v < tx.h; v++) tx.put(u, v, h.trim, 1); }
      const m = o.m || h.roof, a = at - w / 2, z = at + w / 2, f = { ...mat(m, 0, 'rows') };
      if (axis === 'x') solid([[1, 0, 0, z, 'px'], [-1, 0, 0, -a, 'nx'], [0, 1, 0, face, 'py'], [0, -1, 0, depth - face, 'ny'], [0, 0, -1, -foot + 1, 'nz'], [k, 0, 1, zr + k * at, 'sx'], [-k, 0, 1, zr - k * at, 'sxn']],
        { py: wall(tx, a, foot), px: mat(o.wall || h.upper), sx: f, sxn: f });
      else solid([[0, 1, 0, z, 'py'], [0, -1, 0, -a, 'ny'], [1, 0, 0, face, 'px'], [-1, 0, 0, depth - face, 'nx'], [0, 0, -1, -foot + 1, 'nz'], [0, k, 1, zr + k * at, 'sy'], [0, -k, 1, zr - k * at, 'syn']],
        { px: wall(tx, z, foot), py: mat(o.wall || h.upper), sy: f, syn: f });
    }

    // --- round parts
    const ring = (cx, cy, R0, id = 'tl', n = 16) => Array.from({ length: n }, (_, i) => { const t = (i + .5) * 2 * Math.PI / n, nx = Math.cos(t), ny = Math.sin(t); return [nx, ny, 0, nx * cx + ny * cy + R0, id]; });
    function tube(cx, cy, R0, z0, z1, m, paint) {
      solid([...ring(cx, cy, R0), [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']], { tl: { t: 'tube', cx, cy, r: () => R0, mat: m, paint }, pz: mat('stone') }, [cx, cy, R0, z0, z1]);
    }
    // A cone from radius R0 at z0 to R1 at z1.
    function cone(cx, cy, R0, z0, R1, z1, m, paint) {
      const k = (z1 - z0) / Math.max(.01, R0 - R1);
      const side = Array.from({ length: 16 }, (_, i) => { const t = (i + .5) * 2 * Math.PI / 16, nx = Math.cos(t), ny = Math.sin(t); return [k * nx, k * ny, 1, z0 + k * (nx * cx + ny * cy + R0), 'tl']; });
      solid([...side, [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']], { tl: { t: 'tube', cx, cy, r: z => R1 + Math.max(0, (z1 - z) / k), mat: m, paint: paint || ((u, z) => m === 'copper' ? (u % 4 === 0 ? -1 : 0) : (z1 - z) % 3 === 0 ? -1 : (u + z) % 5 === 0 && (z1 - z) % 3 === 1 ? -1 : 0) }, pz: mat(m, 1) }, [cx, cy, R0, z0, z1]);
    }
    const stonework = (u, z) => z % 3 === 2 || (u + 60 + (Math.floor(z / 3) % 2) * 3) % 6 === 0 ? -1 : 0;
    function finial(x, y, z, m = 'gold') { box(x - .25, y - .25, z - 1, x + .25, y + .25, z + 3, m); }

    // --- street furniture on the building
    function awning(x0, x1, y, z, colour, depth = 1.5) {
      const w = Math.round(2 * (x1 - x0)), rows = Math.ceil(depth * 3) + 1, cloth = new Tex(w, rows, L), hem = new Tex(w, 3, L);
      for (let u = 0; u < w; u++) {
        const m = (u >> 2) % 2 ? 'cream' : colour;
        for (let v = 0; v < rows; v++) cloth.put(u, v, m, v === 0 ? -1 : 0, 0);
        for (let v = 0; v < 3; v++) hem.put(u, v, m, v === 0 ? -1 : 0);
      }
      const k = 1;
      solid([[0, k, 1, z + k * y, 'sy'], [1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y + depth, 'py'], [0, -1, 0, -y, 'ny'], [0, -k, -1, -(z + k * y - 3), 'nz']],
        { sy: { t: 'roof', axis: 'x', tex: cloth, ridge: y, k, x0 }, py: wall(hem, x0, z - k * depth - 2), px: mat(colour, 0) });
    }
    function sideAwning(y0, y1, x, z, colour) {
      const w = Math.round(2 * (y1 - y0)), cloth = new Tex(w, 6, R), hem = new Tex(w, 3, R);
      for (let u = 0; u < w; u++) for (let v = 0; v < 6; v++) { const m = (u >> 2) % 2 ? 'cream' : colour; cloth.put(u, v, m, 1); if (v < 3) hem.put(u, v, m, 0); }
      solid([[1, 0, 1, z + x, 'sx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [1, 0, 0, x + 1.5, 'px'], [-1, 0, 0, -x, 'nx'], [-1, 0, -1, -(z + x - 3), 'nz']],
        { sx: { t: 'roof', axis: 'y', tex: cloth, ridge: x, k: 1, y0: y1 }, px: wall(hem, y1, z - 3.5), py: mat(colour, 0) });
    }
    function balcony(x0, x1, y, z) {
      box(x0, y, z - 1, x1, y + 1.5, z, h.trim);
      const w = Math.round(2 * (x1 - x0)), t = new Tex(w, 4, L), s = new Tex(3, 4, R);
      for (const q of [t, s]) for (let u = 0; u < q.w; u++) for (let v = 0; v < 4; v++) q.put(u, v, h.trim, v === 3 ? 1 : u % 2 ? -1 : 0, v === 3 ? 4 : 0);
      box(x0, y + 1, z, x1, y + 1.5, z + 4, h.trim, { py: wall(t, x0, z), px: wall(s, y + 1.5, z) });
      for (let u = 1; u < w - 1; u += 2) { const [a, c] = [x0 + u / 2, y + 1.6]; if (ihash(u, S, 8) < .7) prop(a, c, z + 3, [ihash(u, S, 9) < .5 ? 'f' : 'l'], { f: ['red', 3], l: ['leaf', 3] }, { bias: 5, em: 1 }); }
    }
    function oriel(x, w, y, z0, z1, m) {
      const t = new Tex(Math.round(2 * w), z1 - z0, L), s = new Tex(3, z1 - z0, R);
      for (const q of [t, s]) { q.fill(m, 0); q.rect(0, 0, q.w, 1, h.trim, 0); q.rect(0, q.h - 1, q.w, 1, h.trim, 0);
        for (let v = 3; v < q.h - 1; v++) for (let u = 0; u < q.w; u++) if (q.w < 4 ? u === 1 : u % 3) glass(q, u, v, v > q.h - 4 && u % 3 === 1 ? 2 : 0); else q.put(u, v, h.trim, 0);
        q.rect(0, 2, q.w, 1, 'cream', 1, 4); }
      box(x, y, z0, x + w, y + 1.5, z1, m, { py: wall(t, x, z0), px: wall(s, y + 1.5, z0) });
      box(x + .5, y, z0 - 2, x + w - .5, y + 1, z0, 'stone', { off: -1 });
      const k = 2.5, cx = x + w / 2, zr = z1 + k * w / 2 + 1, f = mat(h.roof, 0, 'rows');
      solid([[k, 0, 1, zr + k * cx, 'sx'], [-k, 0, 1, zr - k * cx, 'sxn'], [0, k, 1, z1 + 1 + k * (y + 1.5), 'sy'], [0, -1, 0, -(y - 1), 'ny'], [0, 0, -1, -(z1 - .5), 'nz']], { sx: f, sy: f });
    }
    // Leaves climbing one wall, as pixels of its picture.
    function ivy(tx, u0, w, top) {
      for (let u = u0; u < Math.min(tx.w, u0 + w); u++) {
        const t = top * (.45 + .55 * ihash(u >> 1, S, 41));
        for (let v = 0; v < t; v++) if (ihash(u, v, S) < .86 - .5 * v / t && !has(1, tx, u, v)) tx.raw(u, v, C('leaf', ihash(u, v, S + 1) < .3 ? 3 : 2), C('leaf', 1), 6);
      }
    }
    const put = (name, x, y, z = 0, o = {}) => { const [rows, map, em] = PROPS[name]; prop(x, y, z, rows, map, { em, ...o }); };
    // Things on the pavement, clear of the door and of the walkers in the middle of the lane.
    function pavement(list) {
      const at = [1.2, W - 1.5].filter(x => Math.abs(x - doorX) > 3);
      for (const x of at) if (r.chance(.62)) put(r.pick(list), x, D + 1);
    }
    const doorX = (() => { const p = bays(Math.round(2 * W), 8), i = Math.min(p.length - 2, Math.floor(b.doorPos * (p.length - 1))); return (p[i] + p[i + 1]) / 4; })();
    const signX = doorX > W / 2 ? doorX - 4 : doorX + 4;
    function hang(z = 13) { if (P.KINDS[b.kind].icon) b.sign = { at: world(Math.max(1.5, Math.min(W - 1.5, signX)), D + 1.8, z), icon: P.KINDS[b.kind].icon, swap }; }
    const cloth = { book: 'green', photo: 'azure', store: 'gold', smithy: 'tile2', clock: 'plum', cottage: 'tile' }[b.kind];
    function shopfront() {
      if (b.kind === 'store' || b.kind === 'smithy') return;
      const c = S % 4 === 0 ? 'tile' : cloth;
      awning(.5, W - .5, D, 15, c === 'gold' ? 'ochre' : c);
      if (corner) sideAwning(1, D - .5, W, 15, c);
    }

    const side = (y0, y1, zs, o = {}) => facade(y1 - y0, zs, { cls: R, role: 'side', shop: corner && !o.plain, doorAt: .99, ...o });
    const ctx = { b, h, W, D, S, r, biz, corner, facade, side, lines, body, roof, line, chimney, dormer, tube, cone, stonework, finial, awning, balcony, oriel, ivy, put, prop, pavement,
      hang, shopfront, box, solid, wall, mat, tiles, steep, bays, doorX, L, R, world, style, doorMat, pitch, cloth, next: () => { step++; }, get step() { return step; }, set step(v) { step = v; } };
    (MAKE[h.form] || MAKE.gable)(ctx);
    if (!biz) pavement(['barrel', 'pot', 'pot', 'bush', 'bench', 'wood']);
    else if (b.kind === 'store') pavement(['crate', 'barrel', 'sacks', 'crate']);
    else pavement(['pot', 'barrel', 'crate', 'bush']);
    b.steps = step + 1;
    return out;
  }

  const PROPS = {
    barrel: [['.www.', 'wooow', 'kkkkk', 'odood', 'kkkkk', 'odood', '.ddd.'], { w: ['wood', 4], o: ['wood', 3], d: ['wood', 2], k: ['ink', 2] }],
    crate: [['wwwwww', 'wodddo', 'wdoddo', 'wddodo', 'dddddd'], { w: ['wood', 4], o: ['wood', 3], d: ['wood', 2] }],
    sacks: [['..ww...', '.wccw..', 'wccccww', 'ccccccd', '.ddddd.'], { w: ['cream', 3], c: ['cream', 2], d: ['cream', 1] }],
    pot: [['.f.f.', 'flflf', '.lll.', '.ooo.', '.odo.'], { f: ['red', 3], l: ['leaf', 3], o: ['tile2', 3], d: ['tile2', 2] }, 1],
    bush: [['..ll..', '.llgl.', 'llgllg', 'lglggg', '.gggg.'], { l: ['leaf', 3], g: ['leaf', 2] }, 1],
    bench: [['wwwwwwwww', 'k.......k', 'wwwwwwwww', 'k.......k'], { w: ['wood', 4], k: ['wood', 1] }],
    wood: [['.o.o.o.', 'owowowo', '.o.o.o.', 'owowowo', 'ddddddd'], { o: ['wood', 3], w: ['cream', 3], d: ['wood', 1] }],
    lantern: [['kkk.', '.k..', 'kyk.', 'kyk.', '.k..'], { k: ['ink', 1], y: ['glow', 3] }],
    cat: [['k.k....', 'kkk...k', '.kkkkk.', '.k..k..'], { k: ['ink', 1] }],
    pigeon: [['.w..', 'wwwg', '.o..'], { w: ['pale', 3], g: ['slate', 2], o: ['tile2', 3] }]
  };
  const MAKE = {};
  // ------------------------------------------------------------------ forms
  // Storeys and one pitched roof, the core of most forms. o: x0 y0 x1 y1 n axis k hip hipK m jetty sky gable round hoist kinds
  function house(c, o) {
    const { W, D, h } = c, x0 = o.x0 ?? 0, y0 = o.y0 ?? 0, x1 = o.x1 ?? W, n = o.n ?? h.floors, zs = c.lines(n, o.ground);
    const jut = o.jetty && n > 1 ? .5 : 0, y1 = (o.y1 ?? D), Y1 = y1 + jut, z = zs[zs.length - 1], along = o.axis === 'x';
    const half = (along ? Y1 - y0 : x1 - x0) / 2, k = o.k, rise = k * half, cut = o.hip ? z + rise * (1 - o.hip) + 1 : 1e9;
    const l = along ? c.line(0, Y1 - y0, z, k) : c.line(0, x1 - x0, z, k), top = u => Math.min(cut, l(u)), face = { rise, top, round: o.round, gable: o.gable, bay: o.bay };
    const tf = c.facade(x1 - x0, zs, { cls: c.L, role: 'front', kinds: o.kinds, hoist: o.hoist, skip: o.skip, bay: o.bay, doorAt: o.doorAt, ...(along ? {} : face) });
    const ts = c.side(y0, Y1, zs, { kinds: o.kinds, plain: o.plain, ...(along ? face : {}) });
    c.body(x0, y0, x1, y1, zs, tf, ts, { jetty: !!jut });
    const zr = o.bare ? z : c.roof(o.axis, x0, y0, x1, Y1, z, k, { gable: along ? ts : tf, hip: o.hip, hipK: o.hipK, m: o.m, sky: o.sky, hang: o.hang });
    // Height of the front slope over y, or of the side slope over x.
    const at = v => z + 1 + k * ((along ? Y1 : x1) - v);
    return { x0, y0, x1, y1: Y1, z, zr, zs, tf, ts, k, at, along, half };
  }
  // The steepest whole slope that keeps the roof near `rise`, so its edges stay regular pixel stairs.
  const slope = (half, rise) => Math.max(2, Math.min(5, Math.round(rise / half)));
  function dormers(c, m, n, o = {}) {
    const y = m.y1 - (o.back ?? 2.2);
    for (let i = 0; i < n; i++) c.dormer('x', m.x0 + (m.x1 - m.x0) * (i + 1) / (n + 1), y, Math.round(m.at(y)) - 1, o);
  }
  function details(c, m, o = {}) {
    const { r, W, D, h, S } = c;
    if (r.chance(o.ivy ?? .22)) c.ivy(r.chance(.5) ? m.tf : m.ts, r.pick([0, 0, 4]), r.int(5, 9), m.z * .9);
    if (h.floors > 1 && !o.noBalcony && r.chance(o.balcony ?? .2)) c.balcony(Math.max(1, c.doorX - 2.5), Math.min(W - 1, c.doorX + 2.5), m.y1, m.zs[1] + 2);
    if (r.chance(.5)) c.put('lantern', c.doorX + 2.2, D + .4, 9, { em: 0 });
    const rx = m.along ? W * .4 : (m.x0 + m.x1) / 2;
    if (r.chance(.12)) c.put('cat', rx, m.along ? (m.y0 + m.y1) / 2 : D * .5, m.zr);
    else if (r.chance(.16)) c.put('pigeon', rx, m.along ? (m.y0 + m.y1) / 2 : D * .4, m.zr);
  }
  const sideChimney = (c, m, o = {}) => {
    const { r } = c, y = m.along ? (m.y0 + m.y1) / 2 - 1.5 : m.y0 + 1.5 + r.int(0, 3), x = m.along ? m.x0 + 1 + r.int(0, 1) * (m.x1 - m.x0 - 4) : (m.x0 + m.x1) / 2 + 1;
    c.chimney(x, y, m.z, m.zr + r.int(4, 7), o);
  };
  const trade = c => { if (c.biz) { c.shopfront(); c.hang(); } };

  Object.assign(MAKE, {
    gable(c) {
      const { W, r, h } = c, k = slope(W / 2, 17), m = house(c, { axis: 'y', k, jetty: h.finish === 'timber' && r.chance(.6), round: r.chance(.25) });
      c.next(); sideChimney(c, m); c.next(); trade(c); details(c, m);
    },
    halfhip(c) {
      const { W, D, r } = c, along = W > 14 || r.chance(.4), k = slope((along ? D : W) / 2, 17), m = house(c, { axis: along ? 'x' : 'y', k, hip: .42, hipK: 3 });
      c.next(); if (along) dormers(c, m, W > 14 ? 2 : 1); sideChimney(c, m); c.next(); trade(c); details(c, m);
    },
    eaves(c) {
      const { W, D, r, h } = c, m = house(c, { axis: 'x', k: c.pitch, jetty: h.finish === 'timber' && r.chance(.5), round: r.chance(.2) });
      c.next(); dormers(c, m, W < 12 ? 1 : r.int(1, 2)); sideChimney(c, m); c.next(); trade(c); details(c, m);
    },
    thatch(c) {
      const { W, r } = c, m = house(c, { axis: 'x', k: 3, n: 1, ground: 12, hip: r.chance(.5) ? 1 : .55, hipK: 3, m: 'thatch', hang: 1 });
      c.next(); if (W > 10) dormers(c, m, 1, { w: 4, h: 5, k: 2 }); sideChimney(c, m, { m: 'stone', s: 2 }); c.next(); trade(c); details(c, m, { ivy: .4 });
    },
    // A cottage behind its own front garden.
    garden(c) {
      const { W, D, r, b, doorX, S } = c, front = D - 5, along = r.chance(.5), k = slope((along ? front : W) / 2, 18);
      const m = house(c, { y1: front, axis: along ? 'x' : 'y', k, hip: r.chance(.3) ? .4 : 0 });
      c.next(); if (along) dormers(c, m, W > 14 ? 2 : 1); sideChimney(c, m); c.next();
      const leaf = (w, cls) => { const t = new Tex(w, 4, cls); for (let u = 0; u < w; u++) for (let v = 0; v < 4; v++) t.raw(u, v, C('leaf', v > 2 || ihash(u, v, S) < .25 ? 3 : 2), C('leaf', 1), ihash(u, v, S + 2) < .08 ? 5 : 6); return t; };
      const top = { t: 'raw', col: C('leaf', 3) };
      const hedge = (x0, y0, x1, y1) => { if (x1 - x0 > .4) c.box(x0, y0, 0, x1, y1, 4, 'stone', { py: c.wall(leaf(Math.round(2 * (x1 - x0)), c.L), x0), px: c.wall(leaf(Math.round(2 * (y1 - y0)), c.R), y1), pz: top }); };
      hedge(0, D - 1, doorX - 1.5, D); hedge(doorX + 1.5, D - 1, W, D); hedge(W - 1, front + .5, W, D - 1);
      for (const x of [doorX - 1.5, doorX + 1]) c.box(x, D - .8, 0, x + .5, D - .2, 7, 'cream');
      if (S % 2) c.box(doorX - 1.5, D - .8, 7, doorX + 1.5, D - .2, 8, 'cream', { pz: { t: 'raw', col: C('leaf', 3) } });
      for (let y = front + 1; y < D - .5; y += 1.5) c.box(doorX - .75, y, 0, doorX + .75, y + 1, .3, 'stone', { topOff: 0 });
      for (let i = 0; i < W * 1.4; i++) {
        const x = 1 + ihash(i, S, 71) * (W - 3), y = front + 1.2 + ihash(i, S, 72) * 2.4; if (Math.abs(x - doorX) < 1.6) continue;
        const q = ihash(i, S, 73); c.prop(x, y, 0, q < .5 ? ['.f.', 'flf', '.l.'] : ['f', 'l'], { f: [['red', 3], ['gold', 3], ['blossom', 2], ['lilac', 3]][Math.floor(q * 40) % 4], l: ['leaf', 2] }, { em: 1, bias: 1 });
      }
      c.next(); details(c, m, { noBalcony: true, ivy: .5 });
      if (r.chance(.4)) c.put('bush', W - 2.5, D - 2.4);
    },
    // A long roof along the street with a gabled bay rising through it.
    cross(c) {
      const { W, D, r, h } = c, m = house(c, { axis: 'x', k: c.pitch, jetty: h.finish === 'timber' });
      const w = W > 14 ? 8 : 7, x = r.pick([1, (W - w) / 2, W - w - 1]), k = 4, hi = m.z + (r.chance(.5) ? 5 : 0), zs = [0, hi], len = w;
      const t = c.facade(len, [0, hi], { cls: c.L, role: 'gable', aloft: true, rise: k * len / 2, top: c.line(0, len, hi, k), skip: () => true, round: r.chance(.3) });
      c.box(x, m.y1 - 2, m.z - 1, x + w, m.y1 + .5, hi + 1, h.upper, { py: c.wall(t, x) });
      c.roof('y', x, m.y0 + m.half + 1, x + w, m.y1 + .5, hi, k, { gable: t });
      c.next(); if (W > 14) { const at = x > W / 2 - 2 ? 4 : W - 4; c.dormer('x', at, m.y1 - 2.2, Math.round(m.at(m.y1 - 2.2)) - 1); }
      sideChimney(c, m); c.next(); trade(c); details(c, m, { balcony: 0 });
    },
    // Crow steps: the gable wall climbs past the roof in stone stairs.
    step(c) {
      const { W, D, r, h } = c, wide = W > 14, w = wide ? 11 : W, x = wide ? r.pick([0, W - 11]) : 0, half = w / 2, k = slope(half, 20);
      if (wide) house(c, { x0: x ? 0 : w, x1: x || W, axis: 'x', k: 3, n: Math.max(1, h.floors - 1), y1: D - .5, doorAt: x ? 0 : .99 });
      c.step = 1;
      const zs = c.lines(h.floors), z = zs[zs.length - 1], rise = k * half, n = Math.round(half / 1.5);
      const tf = c.facade(w, zs, { cls: c.L, role: 'front', rise: rise + 7, round: r.chance(.4), gable: h.finish === 'timber' ? 'plaster' : h.finish, top: null }), ts = c.side(0, D - 1, zs);
      c.body(x, 0, x + w, D - 1, zs, tf, ts); c.roof('y', x, 0, x + w, D - 1.5, z, k, {});
      const f = c.wall(tf, x), m = { t: 'mat', mat: 'stone', off: 0 }, cap = { t: 'mat', mat: 'stone', off: 0 };
      c.box(x, D - 1, 0, x + w, D, z + 3, 'stone', { py: f, px: m, pz: cap });
      for (let i = 1; i <= n; i++) { const e = i * half / (n + .6), top = z + 3 + Math.round((rise + 2) * i / n); c.box(x + e, D - 1, z, x + w - e, D, top, 'stone', { py: f, px: m, pz: cap }); }
      for (let i = 0; i <= n; i++) for (const s of [0, 1]) { const e = i * half / (n + .6), e1 = (i + 1) * half / (n + .6), a = s ? x + w - e1 : x + e, q = z + 3 + Math.round((rise + 2) * i / n); if (i < n) c.box(a, D - 1, q - 1, a + e1 - e, D + .4, q, 'stone', { off: 1 }); }
      c.finial(x + half, D - .5, z + 5 + rise, 'stone');
      c.next(); c.chimney(x + half + 1, 2, z, z + rise + 5); c.next(); trade(c);
      details(c, { x0: x, x1: x + w, y0: 0, y1: D, z, zr: z + rise, zs, tf, ts }, { balcony: .15 });
    },
    // Two narrow gables side by side under one address.
    twin(c) {
      const { W, D, h, r } = c, a = W / 2, zs = c.lines(h.floors), z = zs[zs.length - 1], k = a > 8 ? 3 : 4, l = c.line(0, a, z, k), gap = r.pick([0, 0, 4]);
      const tf = c.facade(W, zs, { cls: c.L, role: 'front', bay: 6.5 }), ts = c.side(0, D, zs);
      c.body(0, 0, W, D, zs, tf, ts, { jetty: h.finish === 'timber' });
      const y1 = D + (h.finish === 'timber' && h.floors > 1 ? .5 : 0);
      for (const i of [0, 1]) {
        const hi = z + (i ? gap : 0), t = c.facade(a, [0, hi], { cls: c.L, role: 'gable', aloft: true, rise: k * a / 2, top: c.line(0, a, hi, k), skip: () => true });
        if (hi > z) c.box(a, 0, z - 1, W, y1, hi + 1, h.upper, { py: c.wall(t, a) });
        c.roof('y', i * a, i ? 0 : 1, (i + 1) * a, y1, hi, k, { gable: t, m: h.roof });
      }
      c.next(); c.chimney(a - .8, D * .35, z, z + k * a / 2 + 6); c.next(); trade(c); details(c, { x0: 0, x1: W, y0: 0, y1, z, zr: z + k * a / 2, zs, tf, ts });
    },
    // Barn roof: steep below, easy above.
    gambrel(c) {
      const { W, D, h, r, b } = c, along = W > 14, half = (along ? D : W) / 2, zs = c.lines(Math.min(2, h.floors)), z = zs[zs.length - 1], s = Math.min(2.5, half * .36), k1 = 6, k2 = 2;
      const rise = s * k1 + (half - s) * k2, hgt = d => d < s ? k1 * d : s * k1 + (d - s) * k2, len = 2 * half;
      const top = u => { const at = (u + .5) / 2; return z + 1 + hgt(Math.min(at, len - at)); };
      const store = b.kind === 'store', gab = { rise, top, hoist: store && !along, gable: store ? 'plank' : undefined };
      const tf = c.facade(W, zs, { cls: c.L, role: 'front', ...(along ? {} : gab), kinds: store ? [undefined, 'plank'] : [] }), ts = c.side(0, D, zs, along ? gab : {});
      c.body(0, 0, W, D, zs, tf, ts);
      const ctr = half, zk = z + 1, a = along ? [0, 1] : [1, 0], T = (rows, cls) => c.tiles(2 * ((along ? W : D) + 2), rows, cls);
      const lo = T(s * 8 + 6, along ? c.L : c.R), up = T((half - s) * 4 + 3, along ? c.L : c.R), ax = along ? 'x' : 'y', st = along ? -.5 : D + .5;
      const E = (sg, k, base) => [a[0] * sg * k, a[1] * sg * k, 1, base]; // slope planes
      const far = len, pl = [
        [...E(1, k1, zk + k1 * far), along ? 'sy' : 'sx'], [...E(-1, k1, zk), 'b1'], [...E(1, k2, zk + s * k1 + k2 * (far - s)), along ? 'hy' : 'hx'], [...E(-1, k2, zk + s * k1 - k2 * s), 'b2'],
        [a[1], a[0], 0, (along ? W : D) + .5, along ? 'px' : 'py'], [-a[1], -a[0], 0, .5, 'n1'], [a[0], a[1], 0, far + .5, along ? 'py' : 'px'], [-a[0], -a[1], 0, .5, 'n2'], [0, 0, -1, -(z - 3), 'nz']];
      const edge = { t: 'fascia', mat: h.trim }, faces = {};
      faces[along ? 'sy' : 'sx'] = c.steep([ax, lo, far - s, st], k1); faces[along ? 'hy' : 'hx'] = c.steep([ax, up, ctr, st], k2);
      faces[along ? 'py' : 'px'] = edge; faces[along ? 'px' : 'py'] = along ? c.wall(ts, D) : c.wall(tf, 0);
      c.solid(pl, faces);
      const m = { x0: 0, y0: 0, x1: W, y1: D, z, zr: z + rise, zs, tf, ts, along, half };
      c.next();
      if (along) for (const x of [W * .28, W * .72]) c.dormer('x', x, D - .7, z + 4, { h: 7 });
      if (store && !along) hoistBeam(c, W / 2, z + rise - 1); else c.chimney(along ? 2 : half + 1, along ? half - 1.5 : 3, z, z + rise + 5);
      c.next(); if (store) barnDoor(c, tf); trade(c); details(c, m, { balcony: 0 });
    },
    mansard(c) {
      const { W, D, h, r } = c, zs = c.lines(Math.max(2, h.floors) - (h.floors > 2 ? 1 : 0)), z = zs[zs.length - 1], s = 2, k1 = 6, k2 = 2, m = h.roof === 'thatch' ? 'slate' : h.roof;
      const tf = c.facade(W, zs, { cls: c.L, role: 'front' }), ts = c.side(0, D, zs); c.body(0, 0, W, D, zs, tf, ts);
      c.box(-.5, -.5, z - 1, W + .5, D + .5, z + 1, 'stone', { off: 1 });
      const zk = z + 1, zt = zk + s * k1, T = (l, rows, cls) => c.tiles(2 * l + 2, rows, cls, m);
      c.solid([[0, k1, 1, zk + k1 * D, 'sy'], [k1, 0, 1, zk + k1 * W, 'sx'], [0, -k1, 1, zk, 'b1'], [-k1, 0, 1, zk, 'b2'], [0, k2, 1, zt + k2 * (D - s), 'hy'], [k2, 0, 1, zt + k2 * (W - s), 'hx'], [0, -k2, 1, zt - k2 * s, 'b3'], [-k2, 0, 1, zt - k2 * s, 'b4'], [0, 0, 1, zt + 6, 'pz'], [0, 0, -1, -z, 'nz']],
        { sy: c.steep(['x', T(W, 18, c.L), D - s, 0], k1), sx: c.steep(['y', T(D, 18, c.R), W - s, D], k1), hy: c.steep(['x', T(W, 14, c.L), D - s - 3, 0], k2), hx: c.steep(['y', T(D, 14, c.R), W - s - 3, D], k2), pz: { t: 'mat', mat: m, off: 0 } });
      c.next();
      const n = W < 12 ? 1 : W > 14 ? 3 : 2; for (let i = 0; i < n; i++) c.dormer('x', W * (i + 1) / (n + 1), D - .4, z + 3, { h: 7, depth: 3, wall: 'cream' });
      c.dormer('y', D * .5, W - .4, z + 3, { h: 7, depth: 3, wall: 'cream' });
      c.chimney(1.5, D * .3, z, zt + 12); if (r.chance(.6)) c.chimney(W - 4, 1.5, z, zt + 10, { pot: true }); c.next(); trade(c); details(c, { x0: 0, x1: W, y0: 0, y1: D, z, zr: zt + 6, zs, tf, ts, along: true }, { balcony: .5 });
    },
    // A round stair tower on the corner nearest the viewer.
    turret(c) {
      const { W, D, h, r, S } = c, x1 = W - 1.5, y1 = D - 1.5, n = Math.max(2, h.floors), m = house(c, { x1, y1, axis: r.chance(.5) && W < 15 ? 'y' : 'x', k: 3, n, plain: true, doorAt: .1 });
      const R = 3, cx = W - R, cy = D - R, top = m.z + 10, wallM = h.finish === 'stone' ? 'stone' : h.wall, bands = m.zs.slice(1);
      const slit = (u, z) => { for (const q of [...bands, m.z]) { const v = z - q - 2; if (u >= -5 && u <= -3 && v >= 0 && v < 5) return ['ink', v === 4 ? 1 : 2, 1]; if (u >= -6 && u <= -2 && v === -1) return ['cream', 4, 4]; } return null; };
      c.step = 2;
      c.tube(cx, cy, R, 0, top, wallM, (u, z) => slit(u, z) || (z < 12 && wallM !== 'stone' || wallM === 'stone' ? (z < 12 ? ['stone', 3 + c.stonework(u, z)] : c.stonework(u, z)) : bands.includes(z) ? ['stone', 3, 4] : 0));
      c.next(); c.cone(cx, cy, R + .8, top - 1, 0, top + 20, h.roof === 'thatch' ? 'tile' : h.roof); c.finial(cx, cy, top + 20);
      if (S % 3) c.prop(cx, cy, top + 22, ['prr.', 'prrr', 'pr..', 'p...'], { p: ['ink', 1], r: [['red', 3], ['gold', 3], ['azure', 2]][S % 3] || ['red', 3] }, { bias: 9 });
      c.next(); if (m.along) c.dormer('x', W * .3, m.y1 - 2.2, Math.round(m.at(m.y1 - 2.2)) - 1); sideChimney(c, { ...m, x1: W * .6 }); c.next();
      if (c.biz) { c.awning(.5, W - 7, y1, 15, c.cloth === 'gold' ? 'ochre' : c.cloth); c.hang(); } details(c, m, { balcony: 0 });
    },
    // A tall town house under a steep hipped cap.
    tower(c) {
      const { W, D, h, r, S } = c, n = 3 + (h.floors > 2), zs = c.lines(n), z = zs[n], w = Math.min(W, 13), x = (W - w) / 2;
      const tf = c.facade(w, zs, { cls: c.L, role: 'front', kinds: ['stone'] }), ts = c.side(0, D, zs, { kinds: ['stone'] });
      c.body(x, 0, x + w, D, zs, tf, ts); c.box(x - .5, -.5, z - 1, x + w + .5, D + .5, z + 1, h.trim, { off: 1 });
      const k = 4, zr = c.roof(w > D ? 'x' : 'y', x, 0, x + w, D, z, k, { hip: 1, hipK: k });
      c.next(); c.finial(x + w / 2, D / 2, zr); c.dormer('x', x + w / 2, D - 1.6, z + 5, { h: 6 }); c.chimney(x + 1.5, 2, z, zr - 4); c.next(); trade(c);
      details(c, { x0: x, x1: x + w, y0: 0, y1: D, z, zr: zr - 1, zs, tf, ts }, { balcony: .7 });
    },
    // A flat roof lived on: parapet, pots, washing and a stair hut.
    terrace(c) {
      const { W, D, h, r, S } = c, zs = c.lines(h.floors), z = zs[zs.length - 1], tf = c.facade(W, zs, { cls: c.L, role: 'front' }), ts = c.side(0, D, zs);
      c.body(0, 0, W, D, zs, tf, ts);
      const deck = c.box, m = h.upper;
      deck(0, 0, z, W, D, z + 1, 'stone', { topOff: -1 });
      for (const [a, e, f, g] of [[0, D - .7, W, D], [W - .7, 0, W, D], [0, 0, .7, D], [0, 0, W, .7]]) c.box(a, e, z, f, g, z + 4, m, { pz: { t: 'mat', mat: 'stone', off: 0 } });
      c.next();
      const t = new Tex(8, 11, c.L); t.fill(h.wall, 0); for (let v = 0; v < 8; v++) for (let u = 2; u < 6; u++) t.put(u, v, c.doorMat, u % 2 ? -1 : 0);
      c.box(1, 1, z, 5, 5, z + 11, h.wall, { py: c.wall(t, 1, z) }); c.roof('x', 1, 1, 5, 5, z + 10, 3, { hip: 1, hipK: 3 }); c.chimney(W - 3, 1.2, z, z + 14); c.next();
      const span = Math.round(W * 1.5);
      c.prop(W * .55, D * .6, z + 1, ['k' + '-'.repeat(span - 2) + 'k', ...['.', '.', '.', '.'].map((_, j) => 'k' + Array.from({ length: span - 2 }, (_, i) => { const q = Math.floor(i / 5); return i % 5 > 0 && i % 5 < 5 - (q % 2) && j < 3 + q % 2 ? 'abc'[(q + S) % 3] : '.'; }).join('') + 'k'), 'k' + '.'.repeat(span - 2) + 'k', 'k' + '.'.repeat(span - 2) + 'k'], { k: ['wood', 1], '-': ['cream', 2], a: ['cream', 4], b: ['azure', 3], c: ['tile', 4] }, { bias: 5, wash: 1 });
      for (let i = 0; i < 3; i++) c.put(r.pick(['pot', 'bush', 'pot']), 7 + i * (W - 8) / 3, D - 1.8, z + 1);
      trade(c); details(c, { x0: 0, x1: W, y0: 0, y1: D, z, zr: z + 4, zs, tf, ts, along: true }, { balcony: .5 });
    },
    // Columns carry the upper floors over a covered walk.
    arcade(c) {
      const { W, D, h, r } = c, back = D - 3, zs = c.lines(h.floors), z = zs[zs.length - 1], k = slope(W / 2, 20), along = W > 14;
      const rise = along ? 3 * D / 2 : k * W / 2, tf = c.facade(W, zs, { cls: c.L, role: 'front', kinds: ['stone'] }), kk = along ? 3 : k;
      const up = c.facade(W, zs, { cls: c.L, role: 'upper', ...(along ? {} : { rise, top: c.line(0, W, z, k) }) }), ts = c.side(0, back, zs), su = c.side(0, D, zs, along ? { rise, top: c.line(0, D, z, 3) } : {});
      c.box(0, 0, 0, W, back, zs[1], 'stone', { py: c.wall(tf, 0), px: c.wall(ts, back) });
      const n = Math.round(W / 4.5); for (let i = 0; i <= n; i++) { const x = i * (W - 1.5) / n; c.box(x, D - 1.5, 0, x + 1.5, D, zs[1] - 2, 'stone', { off: 0 }); c.box(x - .3, D - 1.6, zs[1] - 4, x + 1.8, D + .2, zs[1] - 2, 'stone', { off: 1 }); }
      c.box(0, back, 0, W, D, .6, 'stone'); c.next();
      for (let f = 1; f < h.floors; f++) { c.box(0, 0, f === 1 ? zs[1] - 2 : zs[f], W, D, zs[f + 1], h.upper, { py: c.wall(up, 0), px: c.wall(su, D) }); c.next(); }
      if (h.floors === 1) c.box(0, 0, zs[1] - 2, W, D, zs[1], h.trim);
      c.roof(along ? 'x' : 'y', 0, 0, W, D, z, kk, { gable: along ? su : up }); c.next();
      const m = { x0: 0, x1: W, y0: 0, y1: D, z, zr: z + rise, zs, tf: up, ts: su, k: kk, along, half: (along ? D : W) / 2, at: v => z + 1 + kk * (D - v) };
      if (along) dormers(c, m, 2); sideChimney(c, m); c.next(); c.hang(12); details(c, m, { ivy: 0 });
    },
    // Workshops with a wall of glass in the roof.
    atelier(c) {
      const { W, D, r, h } = c, w = Math.round(2 * W), m = house(c, { axis: 'x', k: c.pitch, sky: { u0: Math.round(w * .2), u1: Math.round(w * .2) + 5 * Math.max(2, Math.floor(w * .62 / 5)), v0: 4, v1: Math.round(D / 2 * (2 + c.pitch)) - 7 } });
      c.next(); c.chimney(1, D / 2 - 2, m.z, m.zr + 5); if (W > 14) c.chimney(W - 3, D / 2 - 2, m.z, m.zr + 4); c.next(); trade(c); details(c, m, { balcony: 0 });
    },
    // An observatory over a flat-roofed hall.
    dome(c) {
      const { W, D, h, r } = c, zs = c.lines(Math.min(2, h.floors)), z = zs[zs.length - 1], tf = c.facade(W, zs, { cls: c.L, role: 'front' }), ts = c.side(0, D, zs);
      c.body(0, 0, W, D, zs, tf, ts); c.box(-.5, -.5, z - 1, W + .5, D + .5, z + 2, 'stone', { off: 1, topOff: 0 }); c.next();
      const R = Math.min(W, D) / 2 - 1.2, cx = W / 2, cy = D / 2, z0 = z + 9, H = R * 2.3, m = ['tile', 'tile2', 'thatch', 'shingle', 'plum'].includes(h.roof) ? 'copper' : h.roof;
      c.tube(cx, cy, R, z, z0, h.upper, (u, q) => q === z0 - 1 ? ['stone', 4, 4] : u % 7 > 1 && u % 7 < 5 && q > z + 3 && q < z0 - 2 ? ['ink', 2, 1] : 0); c.next();
      const pl = [[0, 0, -1, -z0, 'nz']]; for (const p of [.12, .42, .74, 1.08, 1.45]) for (let i = 0; i < 16; i++) { const t = (i + .5) * Math.PI / 8, a = Math.cos(p) * Math.cos(t) / R, e = Math.cos(p) * Math.sin(t) / R, g = Math.sin(p) / H; pl.push([a, e, g, 1 + a * cx + e * cy + g * z0, 'tl']); }
      c.solid(pl, { tl: { t: 'tube', cx, cy, r: q => R * Math.sqrt(Math.max(.02, 1 - ((q - z0) / H) ** 2)), mat: m, paint: (u, q, f) => u >= -5 && u <= -2 && q > z0 + 2 ? ['ink', 2, 1] : (u === -6 || u === -1) && q > z0 + 1 ? 1 : (q - z0) % 5 === 0 ? -1 : 0 } }, [cx, cy, R, z0, z0 + H * 1.03]);
      c.finial(cx, cy, z0 + H); c.next(); trade(c); details(c, { x0: 0, x1: W, y0: 0, y1: D, z, zr: z + 2, zs, tf, ts, along: true }, { balcony: .4 });
    },
    // A warehouse: loft doors, a beam and a load on its rope.
    hoist(c) {
      const { W, D, h, r } = c, along = W > 14, w = along ? 11 : W, k = slope(w / 2, 24), n = Math.min(3, h.floors), x = along ? r.pick([0, W - w]) : 0;
      if (along) house(c, { x0: x ? 0 : w, x1: x || W, y1: D - 1, axis: 'x', k: 3, n: Math.max(1, n - 1), kinds: ['stone', 'plank'] });
      c.step = 1; const m = house(c, { x0: x, x1: x + w, axis: 'y', k, n, hoist: true, gable: 'plank', kinds: ['stone', undefined, 'plank'] }); c.main = m;
      c.next(); hoistBeam(c, x + w / 2, m.zr - 6); c.next(); barnDoor(c, m.tf); c.hang(); details(c, m, { balcony: 0 });
    },
    // A grain store on staddle stones.
    granary(c) {
      const { W, D, h, r } = c, lift = 6, zs = [lift, lift + 12, ...(h.floors > 2 ? [lift + 23] : [])], z = zs[zs.length - 1], along = W > 14, half = (along ? D : W) / 2, k = slope(half, 21), rise = k * half;
      const y1 = D - 1.5, f = { rise, top: c.line(0, along ? y1 : W, z, k), gable: 'plank', hoist: !along };
      const tf = c.facade(W, [0, ...zs], { cls: c.L, role: 'upper', kinds: ['plank', 'plank', 'timber'], skip: (a, e, q) => q === 0 || q === 1 && a < W && e > W, ...(along ? {} : f) }), ts = c.side(0, y1, [0, ...zs], { kinds: ['plank', 'plank', 'timber'], ...(along ? f : {}) });
      for (const px of [.5, W / 2 - .75, W - 2]) for (const py of [.5, y1 - 2]) { c.box(px, py, 0, px + 1.5, py + 1.5, lift - 1, 'stone'); c.box(px - .3, py - .3, lift - 2, px + 1.8, py + 1.8, lift - 1, 'stone', { off: 1 }); }
      c.next(); c.solid(P.boxPlanes(0, 0, lift - 1, W, y1, z), { py: c.wall(tf, 0), px: c.wall(ts, y1), pz: { t: 'mat', mat: 'wood' } });
      door(tf, Math.round(W) - 3, 6, 0, 'door'); for (let v = lift; v < lift + 10; v++) for (let u = 0; u < 6; u++) tf.put(Math.round(W) - 3 + u, v, 'door', u === 3 ? -2 : u % 2 ? 0 : -1);
      c.next(); c.roof(along ? 'x' : 'y', 0, 0, W, y1, z, k, { gable: along ? ts : tf });
      c.next(); for (let i = 0; i < 3; i++) c.box(W / 2 - 1.5, y1 + i * .8, 0, W / 2 + 1.5, y1 + (i + 1) * .8, lift - 1 - i * 2, 'wood', { off: 1, topOff: 1 });
      if (!along) hoistBeam(c, W / 2, z + rise - 4); c.next(); c.hang(17); for (const x of [1.5, W - 2]) c.put(r.pick(['sacks', 'crate']), x, D + .6);
      details(c, { x0: 0, x1: W, y0: 0, y1, z, zr: z + rise, zs, tf, ts, along }, { balcony: 0, ivy: 0 });
    },
    // A tower mill beside its flour store. The sails turn with the clock.
    mill(c) {
      const { W, D, h, r, S } = c, wide = W > 14, R = 4.6, cx = wide ? W - R - 1 : W / 2, cy = D / 2 + 1, top = 44, R1 = 3.3;
      if (wide) house(c, { x1: W - 7, y1: D - 1, axis: 'y', k: 3, n: 1, kinds: ['stone'] });
      c.step = 1; const k = (R - R1) / top, wallM = h.finish === 'brick' ? 'redbrick' : h.wall;
      const ring = Array.from({ length: 16 }, (_, i) => { const t = (i + .5) * Math.PI / 8, nx = Math.cos(t), ny = Math.sin(t); return [nx, ny, k, nx * cx + ny * cy + R, 'tl']; });
      const shut = (u, q) => { for (const [a, z] of [[-6, 17], [-3, 30]]) { const du = u - a, v = q - z; if (du >= 0 && du < 3 && v >= 0 && v < 5) return ['ink', v === 4 && !du ? 1 : 2, 1]; if (du >= -1 && du < 4 && v === -1) return ['cream', 4, 4]; if (du >= -1 && du < 4 && v === 5) return ['wood', 2]; } if (u >= -7 && u < -2 && q < 10) return ['wood', u % 2 ? 2 : 3]; if (u >= -8 && u < -1 && q < 11) return ['stone', 4]; return q < 6 ? ['stone', 3 + c.stonework(u, q)] : wallM === 'redbrick' ? (q % 2 && (u + (q >> 1) * 2) % 4 === 0 ? -1 : 0) : ihash(u >> 1, q >> 1, S) < .05 ? -1 : 0; };
      for (const [a, e] of [[0, 14], [14, 28], [28, top]]) { c.solid([...ring, [0, 0, 1, e, 'pz'], [0, 0, -1, -a, 'nz']], { tl: { t: 'tube', bare: 1, cx, cy, r: q => R - k * q, mat: wallM, paint: shut }, pz: { t: 'mat', mat: 'stone' } }, [cx, cy, R, a, e]); c.next(); }
      c.solid([...ring.map(p => [p[0], p[1], 0, p[3] + .5, 'tl']), [0, 0, 1, 15, 'pz'], [0, 0, -1, -13, 'nz']], { tl: { t: 'tube', cx, cy, r: () => R + .5, mat: 'door', paint: (u, q) => q === 14 ? 1 : 0 }, pz: { t: 'mat', mat: 'door', off: -1 } }, [cx, cy, R + .5, 13, 15]);
      c.cone(cx, cy, R1 + 1, top - 1, .4, top + 11, h.roof); c.finial(cx, cy, top + 11); c.next();
      c.box(cx - .4, cy, top + 1, cx + .4, cy + R1 + 1.6, top + 3, 'wood');
      const [x, y] = c.world(cx, cy + R1 + 1.8, 0);
      c.b.extras.push({ ...sails(6.6), x, y, z: top + 2, bias: 1, phase: ihash(c.b.seed | 0, 41) * 3 }); c.next();
      c.hang(12); if (!wide) for (const q of [1.5, W - 1.5]) c.put(r.pick(['sacks', 'sacks', 'crate']), q, D + .4);
    },
    // The hearth is open to the street; a lean-to on posts keeps the stock dry beside it.
    forge(c) {
      const { W, D, h, r } = c, wide = W > 14, n = Math.min(2, h.floors), back = D - 4, flip = r.chance(.5);
      const m = house(c, { y1: back, axis: 'x', k: 3, n, kinds: ['stone'], hip: r.chance(.4) ? .5 : 0, skip: (a, z, f) => f === 0 }), tf = m.tf;
      const lw = wide ? 9 : W * .46, lx = flip ? W - lw : 0, fx = flip ? 1.5 : W - 6, u0 = Math.round(2 * fx);
      for (let v = 0; v < 12; v++) for (let u = -1; u < 10; u++) {
        const arch = v === 10 ? u < 2 || u > 6 : v === 9 ? u < 1 || u > 7 : v > 10; if (arch || u < 0 || u > 8) { if (v < 12 && (u < 0 || u > 8 || arch)) tf.put(u0 + u, v, 'redbrick', (u + v) % 3 ? 0 : -1); continue; }
        const hot = u > 1 && u < 7 && v > 1 && v < 4 + (u * 5) % 3, bed = v < 2;
        tf.raw(u0 + u, v, hot ? C('glow', v < 4 ? 3 : 2) : bed ? C('stone', 1) : C('ink', 0), undefined, hot ? 3 : 0);
      }
      door(tf, flip ? tf.w - 8 : 3, 5, 10, c.doorMat); c.next();
      const z = 12, k = 1, d = 4;
      for (const x of [lx + .3, lx + lw - 1.3]) c.box(x, D - 1, 0, x + 1, D, z, h.trim);
      const t = c.tiles(2 * lw + 2, d * 3 + 4, c.L);
      c.solid([[0, k, 1, z + d + back, 'sy'], [1, 0, 0, lx + lw + .5, 'px'], [-1, 0, 0, -lx + .5, 'nx'], [0, 1, 0, D + .5, 'py'], [0, -1, 0, -back, 'ny'], [0, -k, -1, -(z + d + back - 2), 'nz']], { sy: c.steep(['x', t, back, lx - .5], k), py: { t: 'fascia', mat: h.trim }, px: { t: 'mat', mat: h.trim } });
      c.next(); (c.b.tag ? flue : c.chimney)(...(c.b.tag ? [c] : []), fx + .5, back / 2 - 1.5, 0, m.zr + 12, { s: 3, m: 'redbrick', pot: false }); c.b.smokeDark = true; c.next();
      c.prop(fx + 3, D - 1, 0, ['.kkkkkk', 'kkkkkkk', '...kk..', '.oooooo', '.odoodo', '.oooooo'], { k: ['slate', 1], o: ['wood', 3], d: ['wood', 1] }, { bias: 3 });
      c.put('wood', lx + lw / 2, D - 1.4); c.put('barrel', flip ? 1 : W - .8, D - .2); c.hang(15); details(c, m, { balcony: 0, ivy: 0 });
    },
    // A bottle kiln next to its workshop.
    kiln(c) {
      const { W, D, h, r } = c, R = W > 14 ? 5 : 4.2, cx = W - R - .3, cy = D - R - .5, m = house(c, { x1: W - 2 * R + (W > 14 ? 1 : 2.5), y1: D - 1, axis: 'y', k: 4, n: Math.min(2, h.floors), kinds: ['stone'], doorAt: 0 });
      c.step = 2; const H = 36, prof = z => z < 10 ? R : R - (R - 1.5) * Math.pow((z - 10) / (H - 10), .8);
      const fire = (u, q) => u >= -6 && u <= -1 && q < 7 ? (q === 6 || u === -6 || u === -1 ? ['stone', 4] : q < 4 ? ['glow', q < 2 ? 3 : 2, 3] : ['ink', 0]) : q === 10 || q === 11 && 0 ? ['ink', 1] : q % 2 && (u + 40 + (q >> 1) % 2 * 2) % 4 === 0 ? -1 : ihash(u >> 1, q >> 1, 5) < .1 ? -1 : 0;
      for (const [a, e] of [[0, 10], [10, 17], [17, 24], [24, 31], [31, H]]) {
        const ra = prof(a), re = prof(e), k = (ra - re) / (e - a), ring = Array.from({ length: 16 }, (_, i) => { const t = (i + .5) * Math.PI / 8, nx = Math.cos(t), ny = Math.sin(t); return [nx, ny, k, nx * cx + ny * cy + ra + k * a, 'tl']; });
        c.solid([...ring, [0, 0, 1, e, 'pz'], [0, 0, -1, -a, 'nz']], { tl: { t: 'tube', bare: 1, cx, cy, r: q => ra - k * (q - a), mat: 'redbrick', paint: fire }, pz: { t: 'mat', mat: 'ink' } }, [cx, cy, ra, a, e]); if (a === 0 || a === 17) c.next();
      }
      c.tube(cx, cy, 1.9, H - 1, H + 2, 'stone'); c.b.smoke.push(c.world(cx, cy, H + 2)); c.b.smokeDark = true; c.next();
      c.put('wood', W - 2, D + .8); c.put('wood', W - 5, D + 1); c.hang(); details(c, m, { balcony: 0 });
    },
    // A clock in a little turret astride the ridge.
    cupola(c) {
      const { W, D, r, h } = c, along = W > 10, m = house(c, { axis: along ? 'x' : 'y', k: along ? 3 : 4, jetty: h.finish === 'timber', hip: along && r.chance(.4) ? .5 : 0 }), w = W > 14 ? 6 : 5, x = (W - w) / 2, y = along ? D / 2 - w / 2 : D - w - 1.5, z0 = m.zr - 10, H = 27;
      c.next(); clockTower(c, x, y, w, z0, H, h.upper); c.next(); if (W > 14) for (const q of [3.2, W - 3.2]) c.dormer('x', q, m.y1 - 2.2, Math.round(m.at(m.y1 - 2.2)) - 1); c.next(); trade(c); details(c, m);
    },
    // The clock tower stands to the front, the hall behind.
    belfry(c) {
      const { W, D, r, h } = c, slim = W < 12, w = slim ? 6.5 : 7, x = slim ? 1.2 : r.pick([0, (W - w) / 2, W - w]), m = house(c, { y1: D - 1.5, axis: 'x', k: 3, n: Math.min(2, h.floors), kinds: ['stone'] });
      c.step = 1; const H = m.z + (slim ? 14 : 18), t = c.facade(w, [0, 15, 26, H], { cls: c.L, role: 'front', doorAt: .4, kinds: ['stone', 'stone', 'plaster'], skip: (a, z, f) => f > 1 }), s = c.side(0, w, [0, 15, 26, H], { kinds: ['stone', 'stone', 'plaster'], plain: true, skip: (a, z, f) => f > 1 });
      for (const [a, e] of [[0, 15], [15, 26], [26, H]]) { c.box(x, D - w, a, x + w, D, e, 'stone', { py: c.wall(t, x), px: c.wall(s, D) }); c.next(); }
      clockTower(c, x, D - w, w, H - 2, 22, h.upper); c.next(); sideChimney(c, m); c.next(); c.hang(12); details(c, m, { balcony: 0 });
    }
  });

  // ------------------------------------------------------------------ dedicated buildings (D-046)
  const { icons, gear, cloth, crate, pile, till } = P.TAGART, INK = { ...P.SPRC, y: ['green', 3], r: ['tile', 3] };
  const plaque = icon => ['kkkkkkkgkkk', '..k.....k..', '.ooooooooo.', 'okkkkkkkkko', ...icon.map(q => 'ok' + q.replaceAll('.', 'k') + 'ko'), '.ooooooooo.', '.....g.....'];
  function flue(c, x, y, z0, z1, { s }) {
    c.box(x, y, z0, x + s, y + s, z1, 'redbrick', { pat: 'brick', pz: { t: 'mat', mat: 'ink' } });
    for (const v of [z1 - 9, z1 - 2]) c.box(x - .4, y - .4, v, x + s + .4, y + s + .4, v + 2, 'stone', { off: 1, pz: { t: 'mat', mat: 'ink' } });
    c.b.smoke.push(c.world(x + s / 2, y + s / 2, z1));
  }
  function lantern(c, x, y, z, cap) {
    const w = 3.5, T = cls => { const t = new Tex(7, 14, cls); t.fill('cream', 0); for (let v = 6; v < 12; v++) for (let u = 1; u < 6; u++) if (u !== 3) glass(t, u, v, v > 10 && u === 1 ? 2 : 0); return t; };
    c.box(x - w / 2, y - w / 2, z - 8, x + w / 2, y + w / 2, z + 6, 'cream', { py: c.wall(T(c.L), x - w / 2, z - 8), px: c.wall(T(c.R), y + w / 2, z - 8) });
    c.finial(x, y, c.roof('x', x - w / 2, y - w / 2, x + w / 2, y + w / 2, z + 6, 5, { hip: 1, hipK: 5, m: cap }));
  }
  Object.assign(MAKE, {
    // Repair shop: two brick flues over an open hearth, under the sign of the gear.
    buildError(c) {
      const { W, D } = c; MAKE.forge(c); const back = (D - 4) / 2 - 1.25, right = c.b.smoke[0] && c.b.toWorld && c.b.smoke[0], z = right[2];
      const lx = c.L === 'L' ? right[0] - c.b.toWorld(0, 0, 0)[0] : right[1] - c.b.toWorld(0, 0, 0)[1];
      flue(c, lx > W / 2 ? 1 : W - 3.5, back, 0, z - 8, { s: 2.5 }); c.b.sign = null;
      c.prop(W / 2, D + .6, 15, gear, INK, { ax: 6, bias: 10 });
    },
    // Reading house: a two-storey bay, a lantern for late readers and a stall of books.
    tutorial(c) {
      const { W, D, h } = c, along = W > 14, m = house(c, { axis: along ? 'x' : 'y', k: along ? 3 : slope(W / 2, 20), jetty: true });
      c.next(); lantern(c, W / 2, along ? D / 2 : 3.5, m.zr, 'tile2'); c.next();
      const w = W < 12 ? 4 : 5, x = c.doorX > W / 2 ? 1 : W - w - 1; if (h.floors > 1) c.oriel(x, w, m.y1, m.zs[1] - 1, m.z - 1, 'cream'); if (along) c.dormer('x', c.doorX, m.y1 - 2.2, Math.round(m.at(m.y1 - 2.2)) - 1);
      sideChimney(c, m); c.next(); c.shopfront();
      c.prop(x + w / 2, D + 1.2, 0, ['krrrrgwwwk', 'krbyggrbck', 'krbyggrbck', 'oooooooooo', 'k........k', 'k........k'], INK, { ax: 5, bias: 4 });
      c.prop(c.doorX, D + 1.8, 17, plaque(icons.tutorial), INK, { ax: 5, bias: 10 });
    },
    // Post office: the clock tower, a pennant, a letter over the door and a letter box.
    schedule(c) {
      const { W, D } = c; MAKE.belfry(c); c.b.sign = null;
      c.prop(c.doorX, D + 1.4, 14, ['kkkkkkkkkkk', 'kwwwwwwwwwk', 'kkwwwwwwwkk', 'kwkkwwwkkwk', 'kwwwkrkwwwk', 'kwwwwrwwwwk', 'kkkkkkkkkkk'], INK, { ax: 5, bias: 10 });
      const { x, y, z } = c.towerTop; c.prop(x, y, z + 2, ['krrrrrr..', 'krrwwrrrr', 'krrrrrr..', 'krrrr....', 'k........'], INK, { ax: 0, bias: 9 });
      c.prop(c.doorX > W / 2 ? 1.5 : W - 1.5, D + .9, 0, ['.rrr.', 'rrrrr', 'rkkkr', 'rrwrr', 'rrrrr', '.k.k.'], INK, { bias: 4 });
    },
    // Loading yard: a long crane over double doors, with cargo waiting below.
    inventory(c) {
      const { W, D } = c; MAKE.hoist(c); c.b.sign = null; const m = c.main, x = m.x0 + (m.x1 - m.x0) / 2, z = m.zr - 5;
      c.box(x - .5, D - 4, z + 2, x + .5, D + 3.4, z + 4, 'door'); c.box(x - .3, D + .2, z - 4, x + .3, D + .8, z + 2, 'wood');
      c.prop(x > W / 2 ? 2.6 : W - 3, D + 1, 0, pile, INK, { ax: 8, bias: 9 });
    },
    // Counting house: a portico, a gilded roof and the scales over the steps.
    expenses(c) {
      const { W, D } = c, along = W > D, m = house(c, { axis: along ? 'x' : 'y', k: 2.5, hip: 1, hipK: 2.5, round: false, bay: 7 });
      c.box(-.5, -.5, m.z - 2, W + .5, D + .5, m.z, 'stone', { off: 1 }); c.next();
      for (let n = 0; n < 3; n++) c.box(.5 + n * .4, D, 0, W - .5 - n * .4, D + 2.4 - n * .4, n + 1, 'stone', { off: 0, topOff: 0 });
      const q = Math.max(3, Math.round(W / 3.6)); for (let i = 0; i < q; i++) { const x = 1 + i * (W - 3) / (q - 1); c.box(x, D + .5, 3, x + 1, D + 1.5, 13, 'pale', { off: 0 }); c.box(x - .25, D + .4, 11, x + 1.25, D + 1.7, 13, 'cream'); }
      c.next(); c.box(.25, D, 13, W - .25, D + 2, 16, 'pale', { top: 'gold', topOff: 0 }); c.box(0, D, 15, W, D + 2.2, 16, 'stone', { off: 1, top: 'gold', topOff: 0 }); c.next();
      lantern(c, W / 2, D / 2, m.zr - 1, 'gold'); c.next();
      c.prop(W / 2, D + 2, 14, icons.expenses, INK, { ax: 3, bias: 12 }); c.prop(W - 3.5, D + 1.6, 0, till, INK, { ax: 8, bias: 9 });
    },
    // Stained-glass studio: a roof of glass and a band of colour across the front.
    palette(c) {
      const { W, D, h } = c, w = Math.round(2 * W), m = house(c, { axis: 'x', k: 3, sky: { u0: 2, u1: 2 + 5 * Math.floor((w - 3) / 5), v0: 3, v1: Math.round(D / 2 * 5) - 4 }, skip: (a, z, f) => f === 1 });
      const cols = [['tile', 3], ['gold', 3], ['green', 3], ['sky', 0], ['plum', 3]], z = m.zs[h.floors > 1 ? 1 : 0] + (h.floors > 1 ? 2 : 4);
      if (h.floors > 1) for (let u = 1; u < w - 1; u++) for (let v = 0; v < 7; v++) { const k = Math.floor((u - 1) / 4), lead = (u - 1) % 4 === 3 || v === 0 || v === 6, col = cols[(k + (v > 3 ? 1 : 0)) % 5]; if (lead) m.tf.put(u, z + v, 'painted', v === 6 ? 1 : 0); else m.tf.raw(u, z + v, C(col[0], Math.min(4, col[1] + (v === 5 ? 1 : 0))), C(...col), 7); }
      c.next(); lantern(c, W / 2, D / 2, m.zr, 'tile'); c.next(); c.shopfront(); const [x, y] = [W / 2, D / 2];
      c.prop(x, y, m.zr + 16, cloth, INK, { ax: 1, bias: 8 }); c.prop(c.doorX > W / 2 ? c.doorX - 4 : c.doorX + 4, D + 1.8, 17, plaque(icons.palette), INK, { ax: 5, bias: 10 });
    }
  });

  function clockTower(c, x, y, w, z, H, m) {
    const px = Math.round(2 * w), T = cls => {
      const t = new Tex(px, H, cls); plaster(t, 0, 0, px, H, m, c.S); const R = px > 11 ? 4 : 3, u0 = (px - 1) / 2, v0 = H - R - 7;
      for (let v = 0; v < H; v++) { t.put(0, v, 'stone', 0); t.put(px - 1, v, 'stone', 0); }
      for (let u = 1; u < px - 1; u++) t.put(u, H - 5, 'stone', 1);
      if (cls !== c.L) {
        const a = px > 11 ? 4 : 3;
        for (const [q, k] of [[H - 16, 9], ...(H > 24 ? [[H - 25, 5]] : [])]) for (let v = 0; v < k; v++) for (let u = a; u < px - a; u++) if (v < k - 1 || (u > a && u < px - a - 1)) t.raw(u, q + v, C(v % 3 === 2 && k > 5 ? 'wood' : 'ink', v % 3 === 2 && k > 5 ? 2 : 0), undefined, k > 5 ? 0 : 1);
        return t;
      }
      for (let v = -R - 1; v <= R + 1; v++) for (let u = 0; u < px; u++) { const d = Math.hypot(u - u0, v); if (d <= R - .3) t.raw(u, v0 + v, C('cream', 4), C('cream', 3)); else if (d <= R + .75) t.put(u, v0 + v, 'gold', 0); }
      const cu = Math.floor(u0); for (let v = 0; v < R - 1; v++) t.raw(cu, v0 + v, C('ink', 0)); for (let u = 1; u < R - 1; u++) t.raw(cu + u, v0, C('ink', 0)); return t;
    };
    c.box(x, y, z, x + w, y + w, z + H, m, { py: c.wall(T(c.L), x, z), px: c.wall(T(c.R), y + w, z) });
    c.box(x - .5, y - .5, z + H - 1, x + w + .5, y + w + .5, z + H + 1, 'stone', { off: 1 });
    const k = c.r.pick([4, 5, 6]), zr = c.roof('x', x, y, x + w, y + w, z + H, k, { hip: 1, hipK: k }); c.finial(x + w / 2, y + w / 2, zr); c.towerTop = { x: x + w / 2, y: y + w / 2, z: zr }; return zr;
  }
  function hoistBeam(c, x, z) {
    const { D, b } = c, y = D + 2; c.box(x - .4, D - 1, z, x + .4, y + .6, z + 2, 'wood');
    const drop = Math.max(8, z - 14 - c.S % 6), [wx, wy] = c.world(x, y, z);
    b.extras.push({ type: 'line', x: wx, y: wy, z, len: drop, col: C('wood', 1), bias: 8 }, { type: 'grid', x: wx, y: wy, z: z - drop - 5, rows: PROPS.crate[0], ax: 3, map: PROPS.crate[1], bias: 9 });
  }
  function barnDoor(c, tf) {
    const w = 10, u0 = Math.round(tf.w / 2) - 5, h = 11;
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const q = u % 5, edge = v === 0 || v === h - 1 || q === 0 || q === 4, x = Math.abs(q * (h - 1) / 4 - v) < 1.3;
      tf.put(u0 + u, v, edge || x ? 'cream' : c.doorMat, edge || x ? 0 : u % 2 ? -1 : 0);
    }
    tf.rect(u0 - 1, 0, 1, h + 1, 'stone', 1); tf.rect(u0 + w, 0, 1, h + 1, 'stone', 0); tf.rect(u0 - 1, h, w + 2, 1, 'stone', 1);
  }
  /* The sails of a mill, `long` steps from hub to tip, on a wall that looks to +y: twenty-four pictures of a quarter turn
   * for each corner they are seen from. From behind they turn the other way round, and the mill hides them. */
  const SAILS = new Map(), SAILMAP = { k: ['wood', 1], o: ['wood', 3], w: ['cream', 4], g: ['gold', 2] };
  function sails(long) {
    const X = Math.ceil(long * 2), Y = Math.ceil(long * 3);
    const turned = q => {
      const key = long + '/' + q; if (SAILS.has(key)) return SAILS.get(key);
      const [nx, ny] = P.quarter(0, 1, q), seen = nx + ny > 0, lean = ny ? .5 : -.5;
      const frames = Array.from({ length: 24 }, (_, f) => Array.from({ length: 2 * Y + 1 }, (_, j) => Array.from({ length: 2 * X + 1 }, (_, i) => {
        const px = i - X, u = (seen ? px : -px) / 2, v = (px * lean - j + Y) / 2.45; if (Math.hypot(u, v) < .7) return 'g';
        for (let n = 0; n < 4; n++) {
          const a = (n + f / 24) * Math.PI / 2, along = u * Math.cos(a) + v * Math.sin(a), off = v * Math.cos(a) - u * Math.sin(a); if (along < 0 || along > long) continue;
          if (Math.abs(off) < .33) return 'k'; if (along > long * .2 && off > 0 && off < 2) return off > 1.5 || Math.floor(along * 2.2) % 4 === 0 ? 'o' : 'w';
        }
        return '.';
      }).join('')));
      const face = { frames, ax: X, ay: Y, slant: 2 * lean }; SAILS.set(key, face); return face;
    };
    return { type: 'grid', map: SAILMAP, rate: 1, upright: true, turned, ...turned(0) };
  }
  root.House = { plan, build, sails, MAKE, FORMS, GROUND, FLOOR };
})(this);
