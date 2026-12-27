/* Sprout Mac town engine. Swift owns the rules, the clock and the saved town; this file lays the saved
 * buildings (kind, size, seed, lot, start) onto the lanes (lanes.js), or onto the original streets below when a
 * saved town does not fit them, and returns palette-index frames.
 * pixelgen.js, scenes.js and flight.js come from the art study (np-sprout-pixelgen2); see flight.js for its patch. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, F = root.Flight, Life = root.TownLife, Weather = root.Weather;
  const LINE = 44, PASSAGES = [3, 9, 11, 15], PLAZA = [120, 120, 0];
  const lanes = root.Lanes;
  // `classic` keeps the houses as they were drawn before house.js.
  let legacy = false, classic = false, slots = [], far = new Set();
  const addresses = n => slots.slice(0,n).map(s => lanes.lots[s]);
  const streetAt = n => legacy ? line(n) : lanes.lines[n];
  const FLIGHT = 'comet';

  // The original streets, nearest first. The first 16 are the art study's town square (same ids, so arches and lamps
  // match); after those the town grows back toward the horizon one diagonal of blocks (i + j = -1, -2, ...) at a
  // time, keeping to blocks the 512 px canvas shows across (|i - j| <= 2).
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
      out.push({ line: li, x, width: b.w });
      x += b.w;
      if (!count && line(li).passage && b.nf > 1) x += 10;
      count++;
    }
    return out;
  }

  // Use the actual 1.5x frontages and the first generation on each lot.
  // Never reserve speculative space at the open end of a street.
  function mergeSite(old, lots, kinds) {
    if (!old) {
      const at = [];
      lots.forEach(d => { at[d.slot] = d; });
      return lanes.mergeSite(at,kinds);
    }
    const rows = Array.from({length: 14}, () => []), placed = place(lots);
    placed.forEach(({line: li, x, width}, i) => {
      if (li < rows.length) rows[li].push({ ...lots[i], x, width });
    });
    // Use half-blocks with an alley on the opposite street first. Keep
    // intact pairs of streets available for a future two-row landmark.
    const order = [2,3,8,12,11,13,6,9,4,7];
    for (const { type, size } of kinds) {
      const spec = P.LANDMARKS[type];
      if (size === 'L') {
        for (let a = 0; a < rows.length; a++) {
          const A = line(a);
          if (A.passage) continue;
          const b = rows.findIndex((_, i) => i !== a && line(i).i === A.i && line(i).j === A.j);
          if (b < a || line(b).passage || !rows[a].length || !rows[b].length ||
              placed.at(-1).line <= b) continue;
          const block = rows[a].concat(rows[b]);
          if (block.every(d => d.ready)) return JSON.stringify({
            type, lines: [a,b], x: A.start + (LINE-spec.w)/2, consumed: block.map(d => d.serial)
          });
        }
        continue;
      }
      // Neighbouring cottages first. A town of captures has few of them, so any finished neighbours will do.
      for (const any of [false, true]) for (const li of order) {
        const row = rows[li];
        for (let i = 0; i < row.length; i++) {
          const consumed = [];
          let width = 0;
          for (const d of row.slice(i)) {
            if (!d.ready || !(any || d.cottage)) break;
            width += d.width;
            consumed.push(d.serial);
            if (width >= spec.w && consumed.length >= 2) return JSON.stringify({
              type, lines: [li], x: row[i].x + (width-spec.w)/2, consumed
            });
          }
        }
      }
    }
    return null;
  }

  let E = null;

  function region(pcs, top) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of pcs) { const s = P.projectBox(p.bb || (p.bb = P.pieceBBox(p)), E.sc.ox, E.sc.oy); x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[2]); y1 = Math.max(y1, s[3]); }
    return [Math.floor(x0 - 12), Math.floor(y0 - 26), Math.ceil(x1 + top * 1.4 + 12), Math.ceil(y1 + 10)];
  }
  function redraw(reg) {
    P.render(E.sc, { rr: E.rr, region: reg });
    // A puddle shows what stands up to 25 pixels above it.
    P.post(E.sc, E.rr, { region: E.sc.climate && E.sc.climate.wet ? [reg[0], reg[1], reg[2], reg[3] + 26] : reg, sprites: false });
    E.rr.eaves = null;
  }
  // How a piece was last drawn; a moving one never counts as drawn.
  function settle(p) {
    p.shown = p.hidden ? 0 : p.ghost ? 1 : p.anim ? NaN : 2;
    if (p.shown === 0) p.drawn = null; else { P.place(p, E.sc); p.drawn = p.reach; }
  }
  // Redraws only the pieces of a building that changed, where they were and where they are.
  function update(it) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const add = r => { x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2]); y1 = Math.max(y1, r[3]); };
    for (const pcs of [it.pieces, it.rubble || []]) for (const p of pcs) {
      if (p.shown === (p.hidden ? 0 : p.ghost ? 1 : p.anim ? NaN : 2)) continue;
      if (p.drawn) add(p.drawn);
      settle(p);
      if (p.drawn) add(p.drawn);
    }
    if (x0 < x1) redraw([Math.floor(x0 - 4), Math.floor(y0 - 4), Math.ceil(x1 + 4), Math.ceil(y1 + 4)]);
  }

  // Dresses the scene for the season. A change of weather repaints the picture in sixteen bands, one a frame, so the
  // town never stops for it.
  const BANDS = 16;
  function season(o) {
    const { sc } = E, steps = Weather.steps(o.climate), key = JSON.stringify(steps || null);
    if (E.climate === key) return;
    E.climate = key;
    sc.climate = steps;
    sc.dress = steps ? Weather.dress(sc, steps) : null;
    sc.wear = steps ? e => Weather.sprite(sc, e) : null;
    E.pixels = null;
    E.band = 0;
  }
  function repaint(now) {
    const { sc, rr } = E, slow = !(now - E.seen < .3), tall = slow ? sc.h : Math.ceil(sc.h / BANDS);
    E.seen = now;
    if (E.band == null) return;
    P.post(sc, rr, { region: [0, E.band * tall, sc.w, (E.band + 1) * tall], sprites: false });
    E.band = (E.band + 1) * tall < sc.h ? E.band + 1 : null;
  }

  // Reuse the first occupant's street frontage. Vary the massing as
  // well as the seed: a different seed alone can still draw the same roof.
  function lotDesign(d) {
    const seen = new Set();
    let b, width, previous;
    for (const design of d.history) {
      b = P.genBuilding(design.kind, design.size, design.seed, design.look);
      width ??= b.w;
      b.w = width;
      const key = () => [b.d, b.nf, b.knee || 0, b.gableFront, b.roofType, b.chim.side, b.chim.n, b.k].join('/');
      // Keep depth inside the same street's envelope. First seek a
      // visibly different height or depth, even for distant silhouettes.
      const depth = b.d;
      for (let i = 0; i < 15 && (seen.has(key()) ||
          (previous && b.nf === previous.nf && Math.abs(b.d - previous.d) < 2)); i++) {
        b.d = 9 + ((Math.round(depth * 2) + i * 7) % 15) / 2;
      }
      // After repeated rebuilds the ordinary depth choices can be
      // exhausted. Add a knee wall instead of accepting a repeated form.
      while (seen.has(key())) b.knee = (b.knee || 0) + 2;
      seen.add(key());
      previous = b;
    }
    return b;
  }

  // A house knows its lot and what stood there before, and nothing of its neighbours.
  function houseAt(n, d, L) {
    const lot = lanes.lots[slots[n]];
    let b, before;
    for (const h of d.history) {
      if (d.through && !(h.serial <= d.through && (h === d.history[0] || (h.start != null && h.start <= d.frozen)))) continue;
      b = P.genBuilding(h.kind, h.size, h.seed, h.look);
      b.w = lot.width;
      root.House.plan(b, { before, low: lanes.low(lot), corner: lanes.last(lot) });
      before = b.house.form;
    }
    b.uid = n + 1;
    return { n, b, x: lot.x, front: L.front };
  }

  // Adapt a private copy of the row for each address. The generator can
  // change both sides of a shared roof, so keep only the requested house.
  // The saved ledger cut reconstructs the row even after demolition/reuse.
  function designAt(n, members, list, L) {
    if (!classic && !legacy) return houseAt(n, list[n], L);
    const d = list[n], row = [];
    for (const m of members) {
      let history = list[m].history;
      if (d.through) {
        history = history.filter((h, i) => h.serial <= d.through &&
          (!i || (h.start != null && h.start <= d.frozen)));
      }
      if (!history.length) continue;
      const other = history.at(-1);
      if (m !== n && (d.through ? other.demolition != null && other.demolition <= d.frozen : list[m].gone)) continue;
      const b = lotDesign({history});
      if (!legacy) lanes.adapt(b,E.placed[m]);
      b.uid = m + 1;
      row.push({ n: m, b, x: E.placed[m].x, front: L.front });
    }
    P.adapt(row, { gh: 24, fh: 19 });
    const end = lanes.lines[E.placed[n].line];
    // In the lanes only some back rows turn their last house to the side street.
    row.at(-1).b.corner = legacy || (end.row === 1 && end.id % 3 === 0);
    const [a, b] = row;
    if (L.passage && b && a.n === members[0] && b.n === members[1] &&
        b.x > a.x + a.b.w && a.b.nf > 1) {
      a.b.overAlley = true;
      a.bridge = { width: b.x - a.x - a.b.w };
    }
    return row.find(it => it.n === n);
  }

  function bake(li, members, list) {
    const L = streetAt(li), old = E.lines[li], items = members.map(n => designAt(n, members, list, L));
    const gone = new Set(old ? old.items.flatMap(it => it.pieces.concat(it.rubble)) : []);
    E.sc.pieces = E.sc.pieces.filter(p => !gone.has(p));
    if (E.rr) for (const p of gone) E.rr.pcs[p._i] = null;
    for (const it of items) {
      it.X = L.front === 'px' ? L.S - it.b.d : it.x;
      it.Y = L.front === 'px' ? it.x : L.S - it.b.d;
      if (!legacy) {
        it.b.lod = it.lod = 0;
        it.pieces = it.b.house ? root.House.build(it.b,it.X,it.Y,it.front) : P.buildPieces(it.b,it.X,it.Y,{front:it.front,lod:0});
        // The old art squeezes tall houses, and a dedicated building settles its storeys only now.
        if (!it.b.house) {
          if (it.b.tag) it.b.scale = lanes.scale(it.b);
          for (const p of it.pieces) p.scale = it.b.scale;
        }
        E.sc.add(it.pieces);
      } else if (li >= 14) S.hillside(E.sc, it, li, L);
      else S.addItem(E.sc, it, E.T);
      it.rubble = [];
      if (list[it.n].demolition != null || list[it.n].merge != null) {
        it.top = Math.max(...it.pieces.map(p => (p.bb ??= P.pieceBBox(p))[5]));
        if (list[it.n].merge == null) it.rubble = root.Collapse.rubble(it);
        E.sc.add(it.rubble);
      }
      E.items[it.n] = it;
      E.sites[it.n] = null;
      E.keys[it.n] = null;
    }
    E.lines[li] = { items, sig: sig(members, list) };
    return [...gone, ...items.flatMap(it => it.pieces)];
  }

  // Blocks with a building on them. An emptied lot beyond the end of its landmark's block opens no street of its own.
  function openBlocks(o) {
    const ids = new Set([12]);
    addresses(o.buildings.length).forEach((p,n) => {
      if (!far.has(n) || o.buildings[n].merge == null) ids.add(lanes.lines[p.line].id);
    });
    return ids;
  }

  function sceneKey(o) {
    const blocks = legacy ? '' : [...openBlocks(o)].join();
    return [legacy,classic,blocks,o.W,o.H,o.time,o.townSeed,o.land,o.clearing.filter(v=>v===1).length,JSON.stringify(landmarks)].join('|');
  }

  function originalScene(o) {
    const { sc, T } = S.town({ seed: o.townSeed, n: 0, time: o.time, W: o.W, H: o.H });
    // Keep the square and its two approach roads in view on a 320px canvas.
    sc.oy = 72 + Math.round((o.H - 320) / 2);
    sc.horizonY = sc.oy + 7;
    sc.clouds = [[o.W*.18,sc.horizonY*.38,26], [o.W*.62,sc.horizonY*.29,34], [o.W*.88,sc.horizonY*.5,20]];
    sc.ground = root.Territory.ground(S.townGround({ ...T, horizon:7 }, [], o.townSeed, o.time),o);
    Life.landscape(sc, o.townSeed);
    // The near edge of the forest winds through the fields below the wall.
    const rnd = P.rng(o.townSeed + 19);
    for (let dx = -o.W / 4; dx < o.W / 4; dx += rnd.int(3, 7)) {
      const depth = rnd.int(16, 25) + Math.round(Math.sin(dx / 11) * 4);
      sc.staticSprites.push({ type: 'tree', x: (depth + dx) / 2, y: (depth - dx) / 2, z: 0,
        r: rnd.int(2, 4), h: rnd.int(2, 4), kind: 'fir', bias: 1 });
    }
    sc.fields = lanes.fields(sc);
    return { sc, T };
  }
  function setup(o) {
    const { sc, T } = legacy ? originalScene(o) : { sc:lanes.landscape(o,landmarks,openBlocks(o)) };
    E = { landmarks: landmarks.map(d => { const it = root.LandmarkArt.build(sc,d,streetAt,classic); it.b.glaze = !classic; return it; }), key: sceneKey(o), sc, T, rr: null, lines: [], items: [], sites: [], keys: [], placed: [], flights: new Map(),
      trees: sc.staticSprites.filter(s => s.type === 'tree' && s.x + s.y > 12),
      fixed: sc.staticSprites.filter(s => s.type !== 'tree'), lamps: sc.staticSprites.filter(s => s.lamp) };
    season(o);
  }

  const signature = d => [d.kind, d.size, d.seed, d.look ? d.look.wall + d.look.wall2 + d.look.roof + d.look.door + d.look.ornaments + d.look.tag : '', d.draft ? d.draft.seed + '@' + d.draft.until : '', d.through, d.frozen, d.demolition, d.gone].join(':');
  const sig = (members, list) => members.map(n => signature(list[n])).join(',');

  // Applies the saved list: rebakes changed lines, then the whole canvas once on a fresh setup.
  function sync(o) {
    const list = o.buildings;
    // a shorter list (a reset town) would leave stale lines behind, so it starts over too
    const fresh = !E || E.key !== sceneKey(o) || list.length < E.placed.length;
    if (fresh) setup(o);
    const layout = list.map(signature).join(',');
    if (!fresh && E.layout === layout) return;
    E.layout = layout;
    E.placed = legacy ? place(list.map(d => d.history[0])) : addresses(list.length);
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
    E.pixels = null;
    // A simultaneous order on another street must not swallow this
    // street's animation invalidation before the per-frame pass.
    for (let n = 0; n < list.length; n++) if (E.keys[n] == null) state(n, list[n], o);
    if (fresh) {
      // Landmarks take their state first, or each one is baked again right after the whole canvas.
      for (const it of E.landmarks) landmarkState(it, list, o);
      E.rr = P.render(E.sc); P.post(E.sc, E.rr, { sprites: false }); E.band = null;
      E.sc.pieces.forEach(settle);
      return;
    }
    for (const pcs of touched) { redraw(region(pcs, 60)); pcs.forEach(settle); }
  }

  // Sets this building's pieces for time `now` and returns whether its picture changed since the last bake.
  function state(n, d, { now, replay, reduce: still, collapseDuration }) {
    const it = E.items[n];
    if (d.merge != null && now >= d.merge) {
      E.sites[n] = null;
      const age = still ? collapseDuration : now-d.merge;
      return change(n, root.Collapse.frame(it, age, E.sc, collapseDuration));
    }
    if (d.demolition != null && now >= d.demolition) {
      E.sites[n] = null;
      const age = still ? collapseDuration : now - d.demolition;
      return change(n, root.Collapse.frame(it, age, E.sc, collapseDuration));
    }
    if (d.start === null) {
      E.sites[n] = null;
      for (const p of it.pieces) p.hidden = true;
      return change(n, 'queued');
    }
    let site = E.sites[n];
    if (!site || site.orderedStart !== d.start || site.replaySpeed !== replay?.speed) {
      site = E.sites[n] = S.makeSite(it, d.start, undefined, d.duration, d.starter);
      site.orderedStart = d.start;
      site.worker = d.worker;
      site.replaySpeed = replay?.speed;
      if (replay && d.start >= replay.start) {
        // A synthetic recording has its own clock. Do not start the next
        // job until its worker has finished the current one in the video.
        const { walk, buildSpeed } = S.tempo(site, replay.speed);
        const t0 = Math.max(replay.start + (d.start - replay.start) / replay.speed, replay.free[d.worker] || 0);
        for (const s of site.steps) site.stepT[s] = t0 + walk + (site.stepT[s] - d.start - site.walk) / buildSpeed;
        site.dur = walk + (site.dur - site.walk) / buildSpeed;
        site.t0 = t0;
        site.walk = walk;
        site.end = t0 + site.dur;
      }
      // Enter from the cross street nearest this door. The old diagonal
      // from the plaza would send workers through a whole block of houses.
      const along = it.front === 'py' ? 0 : 1;
      const street = streetAt(E.placed[n].line);
      site.from = site.to.slice();
      site.from[along] = it.lod === 2 ? site.to[along] + 10 :
        street.start + (site.to[along] < street.start + 22 ? -2 : 47);
    }
    if (replay) replay.free[d.worker] = site.end;
    if (now >= site.end + 1) {
      if (E.keys[n] === 'done') return false;
      for (const p of it.pieces) { p.anim = null; p.ghost = false; p.hidden = false; }
      return change(n, 'done');
    }
    S.siteFrame(site, now, 1, E.sc, still);
    const key = now < site.t0 ? 'hidden' : it.pieces.some(p => p.anim) ? 't' + now : site.steps.filter(s => site.stepT[s] <= now).join('.');
    return change(n, key);
  }
  function landmarkState(it, list, o) {
    const d = it.d, replaced = d.demolition != null && !d.consumed.every(id => list.some(b => b.serial === id));
    const key = root.LandmarkArt.frame(it, E.sc, o, replaced), changed = it.key !== key;
    it.key = key;
    return changed;
  }
  function change(n, key) {
    if (E.keys[n] === key) return false;
    E.keys[n] = key;
    return true;
  }

  // Pick a visible patch of pavement or grass near the door. The pile
  // occupies three columns and up to two rows, and is painted above the town.
  function landing(x, y) {
    const { W, H, cls } = E.rr;
    let best = Infinity, point;
    for (const side of [-1, 1]) for (let distance = 20; distance <= 52; distance += 8) {
      for (let dy = -9; dy <= 27; dy += 6) {
        const cx = Math.max(12, Math.min(W - 20, Math.round(x + side * distance - 4)));
        const cy = Math.max(14, Math.min(H - 14, Math.round(y + dy)));
        let cost = distance + Math.abs(dy - 3);
        for (let i = -6; i <= 14; i += 5) for (let j = -6; j <= 6; j += 4) {
          if (cls[(cy + j) * W + cx + i] !== 1) cost += 6;
        }
        if (cost < best) { best = cost; point = [cx, cy]; }
      }
    }
    return point;
  }

  const door = n => { const { b } = E.items[n]; return b.toWorld(b.w / 2, b.d + (b.jetty ? 2.5 : 2), 0); };
  // Where the materials for lot `n` land on the canvas as of the last frame; the plaza when the lot is not in it.
  function landingAt(n) {
    if (!E) return null;
    const it = n >= 0 ? E.items[n] : null, s = it && E.sites[n];
    // a queued lot keeps its pile until its turn comes
    const to = s ? s.to : it ? door(n) : PLAZA;
    return landing(E.sc.ox + 2 * (to[0] - to[1]), E.sc.oy + to[0] + to[1]);
  }

  function flightFrame(buf, f, { now, reduce }) {
    const it = f.target >= 0 ? E.items[f.target] : null, site = it && E.sites[f.target];
    let route = E.flights.get(f.start);
    if (!route) {
      const target = landingAt(f.target);
      // The starter cottage's materials leave the bottom-right corner.
      route = F.plan(FLIGHT, f.kind || (it ? it.b.kind : 'cottage'), f.count, target, [Math.round(E.sc.w * 0.951), Math.round(E.sc.h * 0.928)]);
      E.flights.set(f.start, route);
    }
    const w = now - f.start;
    // A capture's picture is carried to the lot above the desktop; its materials are simply there when it arrives.
    if (f.quiet && w < route.handoff) return;
    const used = site && now >= site.t0 ? site.steps.filter(s => now >= site.stepT[s] + 0.15).length : 0;
    F.paint(buf, route, reduce ? Math.max(w, route.last + 1) : w, site ? Math.floor(used * route.items.length / site.steps.length) : 0, [E.sc.w, E.sc.h]);
  }

  // Retain the old rubble through delivery and any construction queue.
  // The ledger is chronological, the geometry is indexed by stable lot.
  function occupants(ledger, now, reduce) {
    const lots = [];
    for (const d of ledger) {
      const prev = lots[d.lot];
      if (prev && (d.start == null || now < d.start)) continue;
      d.history = prev ? prev.history : [];
      // A design corrected while under construction is two occupants of the lot: the draft fixes the frontage
      // and stays what neighbours finished before the correction stand beside; later ones see the final design.
      if (d.draft) d.history.push({ ...d.draft, serial: d.serial, start: d.start });
      d.history.push({ kind: d.kind, size: d.size, seed: d.seed, look: d.look, serial: d.serial,
        start: d.draft && d.start != null ? Math.max(d.start, d.draft.until) : d.start, demolition: d.demolition });
      d.gone = d.demolition != null && now >= d.demolition && (reduce || now - d.demolition >= root.Collapse.swap);
      lots[d.lot] = d;
    }
    return lots;
  }

  function pick(x, y) {
    if (!E || x < 0 || x >= E.rr.W || y < 0 || y >= E.rr.H) return 0;
    if (x>=E.width || y>=E.height) return 0;
    const i = Math.floor((y+.5)*E.scale)*E.rr.W + Math.floor((x+.5)*E.scale);
    if (E.rr.ghost[i]) return 0;
    const id = E.rr.bid[i];
    if (id < -1) return E.landmarks.find(it => it.b.uid === id && it.selectable)?.d.serial || 0;
    return E.selectable[id - 1] || 0;
  }

  // Id of the favor drawn at this pixel, -1 on a resident with a wish, 0 on neither.
  function asks(x, y) {
    if (!E || !E.sc.hits) return 0;
    const X = (x + .5) * E.scale, Y = (y + .5) * E.scale, hits = E.sc.hits.filter(({ box: [a, b, c, d] }) => X >= a && X < c && Y >= b && Y < d);
    return hits.length ? Math.max(...hits.map(h => h.id)) : 0;
  }

  function standing(sc, stage) {
    const all = sc.wear ? E.static.concat(Weather.decor(sc, E.lamps)).map(sc.wear) : E.static;
    return stage ? all.concat(root.Helper.dress(sc, stage, E.lamps)).sort((a, b) => a.x + a.y - b.x - b.y) : all;
  }

  function highlight(buf, serial) {
    const it = serial < 0 ? E.landmarks.find(it => it.selectable && it.d.serial === serial) : E.items[E.selectable.indexOf(serial)];
    if (!it) return;
    const { W, H, bid } = E.rr, box = region(it.pieces, 0);
    for (let y = Math.max(0, box[1]); y < Math.min(H, box[3]); y++) {
      for (let x = Math.max(0, box[0]); x < Math.min(W, box[2]); x++) {
        const i = y*W+x, id = it.b.uid;
        if (bid[i] !== id) continue;
        if (bid[i-1] !== id || bid[i+1] !== id || bid[i-W] !== id || bid[i+W] !== id)
          buf[i] = P.C('gold', 3);
        else if (bid[i-2] !== id || bid[i+2] !== id || bid[i-2*W] !== id || bid[i+2*W] !== id)
          buf[i] = P.C('cream', 4);
      }
    }
  }

  function sprite(serial) {
    const it = serial < 0 ? E.landmarks.find(it => it.d.serial === serial) : E.items[E.selectable.indexOf(serial)];
    const centre = it.b.toWorld(it.b.w/2, it.b.d/2, 0);
    const scene = new P.Scene(160, 192, Math.round(80 - 2*(centre[0]-centre[1])), Math.round(158-centre[0]-centre[1]));
    scene.add(it.pieces);
    const rr = P.render(scene);
    P.post(scene, rr, { sprites: false });
    for (let i = 0; i < rr.final.length; i++) if (rr.bid[i] !== it.b.uid) rr.final[i] = P.C('sky', 3);
    return rr.final;
  }

  // One buffer for every frame of a size: the host copies the picture out before it asks for the next one.
  const buffers = {};
  const buffer = (name, length) => buffers[name] && buffers[name].length === length ? buffers[name] : buffers[name] = new Uint8Array(length);

  let ledger = [], landmarks = [], neighbours = [];
  function frame(json) {
    const o = JSON.parse(json), now = o.now;
    const scale = Math.max(1,o.canvas[0]/o.W,o.canvas[1]/o.H), width=o.W,height=o.H;
    o.W=Math.ceil(o.W*scale); o.H=Math.ceil(o.H*scale);
    if (o.buildings) { legacy = o.legacy; slots = o.slots; far = new Set(o.far); ledger = o.buildings; landmarks = o.landmarks; neighbours = o.neighbours; }
    const list = o.buildings = occupants(ledger, now, o.reduce);
    classic = !!o.classic;
    o.townSeed += {valley:0,river:5923,hill:10331}[o.land];
    if (o.replay) o.replay.free = [];
    sync(o);
    season(o);
    repaint(now);
    E.scale=scale; E.width=width; E.height=height;
    E.selectable = list.map(d => d.selectable ? d.serial : 0);
    const sc = E.sc;
    const t = o.reduce ? 0 : Math.max(0, now);
    sc.sprites = [];
    sc.hits = [];
    const stage = o.helper ? o.helper.stage : 0;
    if (E.stage !== stage) { E.stage = stage; E.pixels = null; }
    const climate = o.climate;
    o.weather = sc.weather = climate ? { umbrella: climate.rain > .15, scarf: climate.cover > .3 || (climate.mix > .5 ? climate.to : climate.from) === 'winter' } : {};
    sc.frame = Math.floor(t * 8);
    const busy = new Set();
    for (let n = 0; n < list.length; n++) {
      if (state(n, list[n], o)) update(E.items[n]);
      const site = E.sites[n];
      if (!site || now < site.t0) continue;
      if (now < site.end) busy.add(list[n].worker);
      else {
        S.signSprite(sc, site.b);
        S.smokeSprites(sc, site.b, t * .5, o.time === 'dusk');
      }
    }
    for (const it of E.landmarks) {
      const d = it.d;
      it.selectable = d.demolition == null && now >= d.end;
      if (landmarkState(it,list,o)) update(it);
      if (now >= d.start && now < d.end) busy.add(o.population-1);
    }
    if (legacy) {
      root.Territory.clearing(sc,o,t);
      Life.walk(sc,o.townSeed,t,o.everyone?o.population:Math.min(48,o.population),busy,o.weather);
      Life.fountain(sc,t);
    } else {
      if (sc.brook) root.Country.live(sc,t);
      lanes.life(sc,o,t,busy);
      root.Helper.live(sc,o,t);
    }
    Life.gauges(sc);
    const buf = buffer('full', E.rr.final.length);
    buf.set(E.rr.final);
    Life.ambience(sc, E.rr, buf, t);
    if (sc.brook) root.Country.flow(sc, E.rr, buf, t);
    sc.fields(E.rr,buf,o.ripeness);
    if (legacy) root.Territory.distant(sc,E.rr,buf,o,neighbours,t);
    P.paintFixed(E.pixels ??= P.fixedPixels(sc, E.rr, standing(sc, stage)), E.rr, buf);
    P.overlay(sc, E.rr, buf);
    if (climate) {
      if (climate.rain > .04) E.rr.eaves ??= Weather.eaves(E.rr);
      Weather.paint(sc, E.rr, buf, climate, t, o.reduce);
    }
    if (o.highlight) highlight(buf, o.highlight);
    for (const f of o.flights) flightFrame(buf, f, o);
    if (o.speed) {
      const { line, px } = F.painter(buf, sc.w, sc.h);
      const x = 10, y = 18;
      for (let j = -5; j <= 5; j++) {
        const inset = Math.abs(j) === 5 ? 2 : 0;
        line(x+inset, y+j, x+21-inset, y+j, j === 5 ? 's' : 'i');
      }
      for (const dx of [3,7]) for (let j = -2; j <= 2; j++)
        px(x+dx+2-Math.abs(j), y+j, o.speed > 1 ? 'y' : 'a');
      P.text(buf, sc.w, sc.h, x+12, y-2, o.speed+'X', P.C('cream', 4));
    }
    for (const k of E.flights.keys()) if (!o.flights.some(f => f.start === k)) E.flights.delete(k);
    if (scale===1) return buf;
    const small=buffer('small',width*height);
    for(let y=0;y<height;y++) for(let x=0;x<width;x++)
      small[y*width+x]=buf[Math.floor((y+.5)*scale)*o.W+Math.floor((x+.5)*scale)];
    return small;
  }

  // Same seed, square, lot and build clock as the 30× construction study.
  // A recording fixture only. No orders or deliveries enter the town.
  let preview;
  function squareFrame(seconds, width, height, duration) {
    if (!preview || preview.stage.sc.w !== width || preview.stage.sc.h !== height) {
      preview = F.player({ seed: 7, kind: 'photo', size: 'M', time: 'dusk', speed: 30, width, height, duration });
    }
    return preview.frame(seconds % preview.total);
  }

  function palette() { return P.RGB; }
  function handoff(kind, count) { return F.plan(FLIGHT, kind, count, [0, 0], [0, 0]).handoff; }

  root.SproutEngine = { mergeSite, frame, sprite, pick, asks, door, scales: () => E.items.map(it => it.b.scale), site: n => landingAt(n).map(v=>Math.floor(v/E.scale)), squareFrame, palette, handoff,
    place: (list,at) => at ? at.map(s => lanes.lots[s]) : place(list), plan: lanes.plan,
    line: (n,old) => old ? line(n) : lanes.lines[n] };
})(this);
