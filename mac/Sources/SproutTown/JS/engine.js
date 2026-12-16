/* Sprout Mac town engine. Swift owns the rules, the clock and the saved town; this file lays the saved
 * buildings (kind, size, seed, lot, start) onto the generator's streets and returns palette-index frames.
 * pixelgen.js, scenes.js and flight.js come from the art study (np-sprout-pixelgen2); see flight.js for its patch. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, F = root.Flight;
  const LINE = 44, PASSAGES = [3, 9, 11, 15], PLAZA = [120, 120, 0];
  // Material run for every cleanup; the bulk choice (A comet vs C magnet) stays open, so it lives only here.
  const FLIGHT = { variant: 'comet', bulkVariant: 'comet' };

  // Street lines nearest first. The first 16 are the art study's town square (same ids, so arches and lamps
  // match); after those the town grows back toward the horizon one diagonal of blocks (i + j = -1, -2, ...) at a
  // time, keeping to blocks the 512 px canvas shows across (|i - j| <= 2).
  // shortcut: the camera is fixed, so from about the third diagonal back (~100 buildings) new lots sit above the top
  // edge; frame a big town (a wider canvas at a smaller integer scale) when towns get there.
  const LINES = [];
  let layers = 0;
  function line(n) {
    for (; LINES.length <= n; layers++) {
      const out = [], blocks = [];
      if (!layers) { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (i !== 2 || j !== 2) blocks.push([i, j]); }
      else for (let i = Math.ceil((-layers - 2) / 2); i <= Math.floor((-layers + 2) / 2); i++) blocks.push([i, -layers - i]);
      for (const [i, j] of blocks) {
        const turn = ((i + j) % 2 + 2) % 2 === 1;
        for (let k = 0; k < 2; k++) {
          const start = (turn ? j : i) * 50, S0 = (turn ? i : j) * 50 + 19 + k * 25, id = LINES.length + out.length;
          out.push({ id, i, j, start, S: S0, front: turn ? 'px' : 'py', passage: !layers && k === 1 && PASSAGES.includes(id) });
        }
      }
      out.sort((a, b) => b.start + b.S - (a.start + a.S) || a.id - b.id);
      LINES.push(...out);
    }
    return LINES[n];
  }

  // Lot n goes on the current line while it fits, so earlier lots never move when a later one is added.
  function place(list) {
    const out = [];
    let li = 0, x = line(0).start, count = 0;
    for (const d of list) {
      const b = P.genBuilding(d.kind, d.size, d.seed);
      while (count && x + b.w > line(li).start + LINE) { li++; x = line(li).start; count = 0; }
      out.push({ line: li, x });
      x += b.w;
      if (!count && line(li).passage && b.nf > 1) x += 10;
      count++;
    }
    return out;
  }

  let E = null;

  function region(pcs, top) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of pcs) { const s = P.projectBox(p.bb || (p.bb = P.pieceBBox(p)), E.sc.ox, E.sc.oy); x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[2]); y1 = Math.max(y1, s[3]); }
    return [Math.floor(x0 - 12), Math.floor(y0 - 26), Math.ceil(x1 + top * 1.4 + 12), Math.ceil(y1 + 10)];
  }
  function redraw(reg) {
    P.render(E.sc, { rr: E.rr, region: reg });
    P.post(E.sc, E.rr, { region: reg, sprites: false });
  }

  // Regenerates one street line from its saved buildings: adapt() changes neighbours, so only this line is rebaked.
  function bake(li, members, list) {
    const L = line(li), old = E.lines[li], items = members.map(n => {
      const d = list[n], b = P.genBuilding(d.kind, d.size, d.seed);
      b.uid = n + 1;
      return { n, b, x: E.placed[n].x, front: L.front };
    });
    P.adapt(items, { gh: 24, fh: 19 });
    items.at(-1).b.corner = true;
    if (L.passage && items.length >= 2 && items[0].b.nf > 1) {
      items[0].b.overAlley = true;
      items[0].bridge = { width: items[1].x - items[0].x - items[0].b.w };
    }
    const gone = new Set(old ? old.items.flatMap(it => it.pieces) : []);
    E.sc.pieces = E.sc.pieces.filter(p => !gone.has(p));
    for (const it of items) {
      it.X = L.front === 'px' ? L.S - it.b.d : it.x;
      it.Y = L.front === 'px' ? it.x : L.S - it.b.d;
      S.addItem(E.sc, it, E.T);
      E.items[it.n] = it;
      E.sites[it.n] = null;
      E.keys[it.n] = null;
    }
    E.lines[li] = { items, sig: sig(members, list) };
    return [...gone, ...items.flatMap(it => it.pieces)];
  }

  function setup(o) {
    const { sc, T } = S.town({ seed: o.townSeed, n: 0, time: o.time, W: o.W, H: o.H });
    // centre the 320 px tall composition on taller canvases
    const dy = Math.round((o.H - 320) / 2);
    sc.oy += dy; sc.skyH += dy; sc.horizonY += dy;
    for (const c of sc.clouds) c[1] += dy;
    E = { key: [o.W, o.H, o.time, o.townSeed].join('|'), sc, T, rr: null, lines: [], items: [], sites: [], keys: [], placed: [], flights: new Map(),
      trees: sc.staticSprites.filter(s => s.type === 'tree'), fixed: sc.staticSprites.filter(s => s.type !== 'tree' && !s.folk),
      folk: sc.staticSprites.filter(s => s.folk) };
  }

  const sig = (members, list) => members.map(n => [list[n].kind, list[n].size, list[n].seed].join(':')).join(',');

  // Applies the saved list: rebakes changed lines, then the whole canvas once on a fresh setup.
  function sync(o) {
    const list = o.buildings;
    // a shorter list (a reset town) would leave stale lines behind, so it starts over too
    const fresh = !E || E.key !== [o.W, o.H, o.time, o.townSeed].join('|') || list.length < E.placed.length;
    if (fresh) setup(o);
    E.placed = place(list);
    const byLine = [];
    E.placed.forEach((p, n) => (byLine[p.line] = byLine[p.line] || []).push(n));
    const touched = [];
    byLine.forEach((members, li) => {
      if (!members || (E.lines[li] && E.lines[li].sig === sig(members, list))) return;
      touched.push(bake(li, members, list));
    });
    if (!touched.length && !fresh) return;
    // no tree inside a placed or reserved lot
    const inLot = s => E.items.some(it => it && s.x > it.X - 1 && s.x < it.X + (it.front === 'px' ? it.b.d : it.b.w) + 1.5
      && s.y > it.Y - 1 && s.y < it.Y + (it.front === 'px' ? it.b.w : it.b.d) + 1.5);
    E.static = E.fixed.concat(E.trees.filter(s => !inLot(s)));
    for (let n = 0; n < list.length; n++) state(n, list[n], o.now);
    if (fresh) { E.rr = P.render(E.sc); P.post(E.sc, E.rr, { sprites: false }); return; }
    for (const pcs of touched) redraw(region(pcs, 60));
  }

  // Sets this building's pieces for time `now` and returns whether its picture changed since the last bake.
  function state(n, d, now) {
    const it = E.items[n];
    if (d.start === null) {
      for (const p of it.pieces) p.hidden = true;
      return change(n, 'queued');
    }
    let site = E.sites[n];
    if (!site || site.t0 !== d.start) site = E.sites[n] = S.makeSite(it, d.start, PLAZA);
    if (now >= site.end + 1) {
      for (const p of it.pieces) { p.anim = null; p.ghost = false; p.hidden = false; }
      return change(n, 'done');
    }
    S.siteFrame(site, now, 1, E.sc);
    const key = now < site.t0 ? 'hidden' : it.pieces.some(p => p.anim) ? 't' + now : site.steps.filter(s => site.stepT[s] <= now).join('.');
    return change(n, key);
  }
  function change(n, key) {
    if (E.keys[n] === key) return false;
    E.keys[n] = key;
    return true;
  }

  function flightFrame(buf, f, now, reduce) {
    const it = f.target >= 0 ? E.items[f.target] : null, site = it && E.sites[f.target];
    let route = E.flights.get(f.start);
    if (!route) {
      // a queued lot keeps its pile until its turn comes
      const to = site ? site.to : it ? it.b.toWorld(it.b.w / 2, it.b.d + (it.b.jetty ? 2.5 : 2), 0) : PLAZA, target = [E.sc.ox + 2 * (to[0] - to[1]), E.sc.oy + to[0] + to[1] - 3];
      const variant = f.count > 1 ? FLIGHT.bulkVariant : FLIGHT.variant;
      route = F.plan(variant, it ? it.b.kind : 'cottage', f.count, target, [Math.round(E.sc.w * 0.951), Math.round(E.sc.h * 0.928)]);
      E.flights.set(f.start, route);
    }
    const w = now - f.start;
    const used = site && now >= site.t0 ? site.steps.filter(s => now >= site.stepT[s] + 0.15).length : 0;
    F.paint(buf, route, reduce ? Math.max(w, route.last + 1) : w, site ? Math.floor(used * route.items.length / site.steps.length) : 0, [E.sc.w, E.sc.h]);
  }

  // o: {W, H, time, townSeed, now (s), reduce, population, buildings: [{kind, size, seed, start|null}], flights: [{start, count, target}]}
  function frame(json) {
    const o = JSON.parse(json), list = o.buildings, now = o.now;
    sync(o);
    const sc = E.sc;
    sc.sprites = E.static.slice();
    sc.frame = Math.floor(now * 8);
    let busy = 0;
    for (let n = 0; n < list.length; n++) {
      if (state(n, list[n], now)) redraw(region(E.items[n].pieces, E.sites[n] ? E.sites[n].top : 60));
      const site = E.sites[n];
      if (site && now >= site.t0 && now < site.end) busy++;
      if (site && now >= site.end) { S.signSprite(sc, E.items[n].b); S.smokeSprites(sc, E.items[n].b, now * 0.5, o.time === 'dusk'); }
    }
    sc.sprites.push(...E.folk.slice(0, Math.max(0, o.population - busy)));
    const buf = E.rr.final.slice();
    P.overlay(sc, E.rr, buf);
    for (const f of o.flights) flightFrame(buf, f, now, o.reduce);
    for (const k of E.flights.keys()) if (!o.flights.some(f => f.start === k)) E.flights.delete(k);
    return buf;
  }

  function palette() { return P.RGB; }
  function handoff(kind, count) { return F.plan(count > 1 ? FLIGHT.bulkVariant : FLIGHT.variant, kind, count, [0, 0], [0, 0]).handoff; }

  root.SproutEngine = { frame, palette, handoff, place, line: n => Object.assign({}, line(n)) };
})(this);
