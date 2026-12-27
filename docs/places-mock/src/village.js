/* Village: the mock-up town. Blocks of 48 on a grid that grows ring by ring from the middle; each block holds houses, a
 * place, or both. Everything is made from (kind, form, seed), so one block can be moved, turned into another form or redrawn. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash, rng } = P, { flags, lawn, earth } = root.Places.ground, B = 48, G = 44, range = n => Array.from({ length: n }, (_, i) => i);
  const KINDS = ['cottage', 'cottage', 'cottage', 'book', 'store', 'smithy', 'clock', 'photo'];
  // One house on its lot; `front` is the street it looks at.
  function house(out, seed, x, y, w, front, uid, r, corner) {
    const b = P.genBuilding(r.pick(KINDS), r.pick(['S', 'M', 'M', 'L']), seed); b.w = w; root.House.plan(b, { corner }); b.d = Math.min(b.d, 15); b.uid = uid;
    const X = front === 'py' ? x : x - b.d, Y = front === 'py' ? y - b.d : y;
    out.pieces.push(...root.House.build(b, X, Y, front)); for (const e of b.extras || []) out.sprites.push(e.frames ? { ...e, rows: e.frames[0] } : e); out.houses++; return b;
  }
  const green = (k, r, x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) k.tree(x0 + r.f() * (x1 - x0), y0 + r.f() * (y1 - y0), 3 + r.f() * 2.4); };
  // A block of houses: a row on each long side, one or two looking down the short side, gardens between.
  function homes(k, r, seed, X, Y, deep, uid) {
    const out = { pieces: k.pieces, sprites: k.sprites, houses: 0 }, D = deep;
    const row = (y, off) => { const cuts = r.pick([[14, 14, 14], [15, 13, 14], [18, 12, 12], [12, 18, 12], [13, 13, 16]]); let x = 1; cuts.forEach((w, i) => { house(out, seed * 97 + off + i, X + x, Y + y, w, 'py', uid + off + i, r, i === 2); x += w; }); };
    row(D - 1, 0); if (D > 30) { row(15, 3); house(out, seed * 97 + 7, X + 43, Y + 17, 11, 'px', uid + 7, r); green(k, r, 4, 18, 26, D - 17, 4); for (let i = 0; i < 3; i++) k.bush(3 + r.f() * 24, 18 + r.f() * 6); }
    else green(k, r, 3, 2, 40, Math.max(3, D - 17), 3);
    return out.houses;
  }
  // Makes one block. `d` = { sort, form, seed }.
  const HALF = { market: 22 };
  function block(d, X, Y, uid) {
    const r = rng((d.seed * 7919 + 13) >>> 0), k = root.Places.kit(X, Y, d.seed, r), grounds = []; let houses = 0;
    const take = it => { k.pieces.push(...it.pieces); k.sprites.push(...it.sprites); k.lights.push(...it.lights); k.shades.push(...it.shades); grounds.push(it.ground); };
    if (d.sort === 'homes') houses = homes(k, r, d.seed, X, Y, G, uid);
    else if (d.sort === 'market') { take(root.Places.make('market', d.seed, X, Y + 22, d.form)); const o = { pieces: k.pieces, sprites: k.sprites, houses: 0 }; [15, 13, 14].reduce((x, w, i) => (house(o, d.seed * 97 + i, X + x, Y + 17, w, 'py', uid + i, r, i === 2), x + w), 1); houses = 3; }
    else if (d.sort === 'tree') { take(root.Places.make('tree', d.seed, X + 12, Y + 7, d.form)); const o = { pieces: k.pieces, sprites: k.sprites, houses: 0 }; [14, 14, 14].reduce((x, w, i) => (house(o, d.seed * 97 + i, X + x, Y + 43, w, 'py', uid + i, r, i === 2), x + w), 1); houses = 3; k.bench(5, 18); k.lamp(8, 24); k.lamp(36, 24); k.crowd(4, () => [8 + r.f() * 28, 24 + r.f() * 2]); green(k, r, 3, 2, 9, 10, 2); green(k, r, 35, 2, 42, 12, 2); }
    else if (d.sort === 'wood') { green(k, r, 2, 2, 42, 42, 22); for (let i = 0; i < 6; i++) k.bush(r.f() * 42, r.f() * 42); }
    else { const s = root.Places.MAKE[d.sort].size, y = Math.round((G - s[1]) / 2); take(root.Places.make(d.sort, d.seed, X, Y + y, d.form)); }
    for (const p of k.pieces) if (p.b) { p.home = uid; }
    const ground = (x, y, px, py) => { for (const g of grounds) { const c = g(x, y, px, py); if (c >= 0) return c; } const a = x - X, b = y - Y; if (d.sort === 'tree' && b > 22 && b < 27) return earth(x, y); if (d.sort === 'homes' && a > 27 && a < 30 && b > 14 && b < 32) return earth(x, y); return lawn(x, y); };
    return { ...d, X, Y, uid, pieces: P.backs(k.pieces), sprites: k.sprites, lights: k.lights, shades: k.shades, ground, houses };
  }

  const road = (x, y, a, along) => { const e = Math.min(a, 4 - a); return e < .35 ? C('stone', 2) : flags(x, y, 1.5); };
  // blocks: Map "i,j" -> block; `reach`: how many blocks across; the middle of the town is (0, 0).
  const at = (i, j) => i + ',' + j;
  function ground(blocks) {
    return (x, y, px, py) => {
      const i = Math.floor((x + 2) / B), j = Math.floor((y + 2) / B), a = x + 2 - i * B, b = y + 2 - j * B, me = blocks.get(at(i, j));
      if (a >= 4 && b >= 4) return me ? me.ground(x, y, px, py) : wild(x, y);
      const l = blocks.has(at(i - 1, j)), u = blocks.has(at(i, j - 1)), m = !!me, lu = blocks.has(at(i - 1, j - 1));
      if (a < 4 && b < 4 ? m || l || u || lu : a < 4 ? m || l : m || u) return a < 4 && b < 4 ? flags(x, y, 1.5) : road(x, y, a < 4 ? a : b);
      return wild(x, y);
    };
  }
  // Fields and meadows beyond the last street.
  function wild(x, y) {
    const i = Math.floor((x + 2) / 24), j = Math.floor((y + 2) / 24), h = ihash(i, j, 77), a = x + 2 - i * 24, b = y + 2 - j * 24;
    if (h < .2 && a > 2 && b > 2 && a < 22 && b < 22) { const s = Math.floor(h < .1 ? a * 1 : b * 1) % 2; return h < .07 || h > .16 ? C('ochre', s ? 3 : 2) : C('spring', s ? 2 : 1); }
    return lawn(x, y);
  }
  // Trees round the town, thicker away from it.
  function woods(blocks, half, seed = 5) {
    const k = root.Places.kit(0, 0, seed, rng(seed)), r = k.r, n = Math.round((half * 2) ** 2 / 34);
    for (let q = 0; q < n; q++) {
      const x = -half + r.f() * half * 2, y = -half + r.f() * half * 2, i = Math.floor((x + 5) / B), j = Math.floor((y + 5) / B);
      if ([[0, 0], [-5, 0], [0, -5], [5, 0], [0, 5]].some(([a, b]) => blocks.has(at(Math.floor((x + a + 2) / B), Math.floor((y + b + 2) / B))))) continue;
      const p = ihash(Math.floor((x + 2) / 24), Math.floor((y + 2) / 24), 77); if (p < .2 || ihash(Math.floor(x / 15), Math.floor(y / 15), 3) < .42) continue;
      if (r.chance(.35)) k.put({ type: 'tree', kind: 'fir', x, y, z: 0, r: r.int(4, 6), h: 5, seed: q, bias: 1 }); else k.tree(x, y, 3 + r.f() * 2.6);
    }
    return { pieces: k.pieces, sprites: k.sprites };
  }
  // The middle first, then outward: the order in which the town takes new blocks.
  const spiral = n => { const all = []; for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) all.push([i, j]); return all.sort((p, q) => Math.max(Math.abs(p[0] + .5), Math.abs(p[1] + .5)) - Math.max(Math.abs(q[0] + .5), Math.abs(q[1] + .5)) || ihash(...p, 4) - ihash(...q, 4)); };
  root.Village = { B, G, block, ground, wild, woods, spiral, at };
})(this);
