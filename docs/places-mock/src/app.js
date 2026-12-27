(function (E) {
  'use strict';
  const P = E.PixelGen, V = E.Village, PL = E.Places, B = V.B, N = 3, EDGE = N * B, W = EDGE * 8 + 180, H = EDGE * 4 + 170, OY = H / 2 + 34, $ = id => document.getElementById(id);
  const NAME = { homes: '집', ...PL.NAMES }, FORM = window.FORM_NAMES;
  const PLAN = ('bigmarket:clock:3 homes::4 tree:zelkova:7 homes::5 shops:corner:6 lake:harbour:8 homes::9 market:rows:10 sight:wheel:11 homes::12 factory:saw:13 shops:canal:14 homes::15 homes::16 tree:cherry:17 homes::18 ' +
    'sight:windmill:19 factory:kiln:20 homes::21 lake:island:22 homes::23 shops:lanterns:24 sight:balloon:25 homes::26 market:tents:27 homes::28 factory:clockwork:29 sight:stars:30 homes::31 tree:ginkgo:32 bigmarket:bigtop:33 homes::34 sight:giant:35 homes::36 sight:garden:37 factory:brewery:38').split(' ').map(s => { const [sort, form, seed] = s.split(':'); return { sort, form: form || undefined, seed: +seed }; });
  const CELLS = V.spiral(N), blocks = new Map(), PAL = Uint32Array.from(P.RGB, ([r, g, b]) => (255 << 24 | b << 16 | g << 8 | r) >>> 0);
  let uid = 1000, q = 0, dusk = false, views = [], woods, used = 0, sel = null, mode = 'look', moving = false, hover = null, cam = { x: 0, y: 0, z: 2 }, timer = null, seeds = 100;

  // ------------------------------------------------------------------ the town, one picture per corner
  const copy = (list, t) => list.map(p => { const c = Object.assign(Object.create(Object.getPrototypeOf(p)), p); c.P = p.P.slice(); delete c._i; return P.turn(c, t); });
  const stand = (list, t) => list.map(s => { const [x, y] = P.quarter(s.x, s.y, t); return { ...s, x, y, ...(s.turned ? s.turned(t) : {}), ...(dusk && s.dusk ? { map: { ...s.map, ...s.dusk }, lit: 1 } : {}) }; });
  function shadows(sc, list, t) {
    sc.shade = new Uint8Array(sc.w * sc.h);
    for (const [x, y, rw] of list) { const [a, b] = P.quarter(x, y, t), sx = Math.round(2 * (a - b) + sc.ox + rw * .7), sy = Math.round(a + b + sc.oy), rh = Math.max(1.2, rw * .4);
      for (let j = -Math.ceil(rh); j <= rh; j++) for (let i = -Math.ceil(rw); i <= rw; i++) if ((i / rw) ** 2 + (j / rh) ** 2 <= 1) { const X = sx + i, Y = sy + j; if (X >= 0 && Y >= 0 && X < sc.w && Y < sc.h) sc.shade[Y * sc.w + X] = 1; } }
  }
  const make = (d, [i, j]) => V.block(d, i * B + 2, j * B + 2, uid += 10);
  const cellBox = ([i, j], t) => { // screen box of all a block can cover, with its shadow
    const c = [[-4, -4], [50, -4], [-4, 50], [50, 50]].map(([a, b]) => P.quarter(i * B + a, j * B + b, t)), X = c.map(([a, b]) => 2 * (a - b) + W / 2), Y = c.map(([a, b]) => a + b + OY);
    return [Math.max(0, Math.min(...X) - 30), Math.max(0, Math.min(...Y) - 125), Math.min(W, Math.max(...X) + 130), Math.min(H, Math.max(...Y) + 14)];
  };
  function view(t) {
    const v = views[t] ||= { rr: null, todo: [[0, 0, W, H]] };
    if (!v.todo.length) return v;
    const sc = new P.Scene(W, H, W / 2, OY), list = [...blocks.values()], sprites = [...stand(woods.sprites, t)], shades = [];
    sc.turn = t; sc.time = dusk ? 'dusk' : 'day'; sc.ground = V.ground(blocks);
    for (const b of list) { b.turned ||= []; sc.add(b.turned[t] ||= copy(b.pieces, t)); sprites.push(...stand(b.sprites, t)); shades.push(...b.shades); for (const [x, y, z, r] of b.lights) sc.lights.push([...P.quarter(x, y, t), z, r]); }
    sc.sprites = sprites.sort((a, b) => a.x + a.y - b.x - b.y); shadows(sc, shades, t);
    for (const region of v.todo) { v.rr = P.render(sc, { rr: v.rr, region }); v.buf = P.post(sc, v.rr, { region }); }
    v.todo = [];
    v.pic ||= Object.assign(document.createElement('canvas'), { width: W, height: H });
    const im = new ImageData(W, H), px = new Uint32Array(im.data.buffer); for (let i = 0; i < px.length; i++) px[i] = PAL[v.buf[i]];
    v.pic.getContext('2d').putImageData(im, 0, 0); return v;
  }
  const touch = (...cells) => views.forEach((v, t) => { if (v) for (const c of cells) v.todo.push(cellBox(c, t)); });
  function put(cell, d) { const k = V.at(...cell); if (d) blocks.set(k, Object.assign(make(d, cell), { cell })); else blocks.delete(k); woods = V.woods(blocks, EDGE + 50); touch(cell); }

  // ------------------------------------------------------------------ the camera
  const cv = $('town'), cx = cv.getContext('2d'), dpr = () => Math.max(1, Math.round(devicePixelRatio || 1));
  const toScreen = (x, y) => { const [a, b] = P.quarter(x, y, q); return [2 * (a - b) + W / 2, a + b + OY]; };
  const toGround = (sx, sy) => { const a = (sx - W / 2) / 2, b = sy - OY; return P.unturn((a + b) / 2, (b - a) / 2, q); };
  const pic = e => { const r = cv.getBoundingClientRect(), d = cv.width / r.width; return [((e.clientX - r.left) * d - cv.width / 2) / cam.z + cam.x, ((e.clientY - r.top) * d - cv.height / 2) / cam.z + cam.y]; };
  const within = (at, size, seen) => seen >= size ? size / 2 : Math.max(seen / 2, Math.min(size - seen / 2, at));
  function clampCam() { cam.x = within(cam.x, W, cv.width / cam.z); cam.y = within(cam.y, H, cv.height / cam.z); }
  function diamond(cell, colour, fill) {
    const [i, j] = cell, c = [[2, 2], [46, 2], [46, 46], [2, 46]].map(([a, b]) => toScreen(i * B + a, j * B + b));
    cx.beginPath(); c.forEach(([x, y], n) => cx[n ? 'lineTo' : 'moveTo']((x - cam.x) * cam.z + cv.width / 2, (y - cam.y) * cam.z + cv.height / 2)); cx.closePath();
    if (fill) { cx.fillStyle = fill; cx.fill(); } cx.lineWidth = 2 * dpr(); cx.strokeStyle = colour; cx.stroke();
  }
  const free = c => !blocks.has(V.at(...c)) && Math.max(Math.abs(c[0] + .5), Math.abs(c[1] + .5)) < N && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => blocks.has(V.at(c[0] + a, c[1] + b)));
  let asked = false;
  const draw = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; paint(); }); };
  function paint() {
    const r = cv.getBoundingClientRect(), d = dpr(); if (cv.width !== Math.round(r.width * d)) cv.width = Math.round(r.width * d); if (cv.height !== Math.round(r.height * d)) cv.height = Math.round(r.height * d);
    const v = view(q); clampCam(); cx.imageSmoothingEnabled = false; cx.fillStyle = dusk ? '#3c5a3c' : '#5a9a4a'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(v.pic, Math.round(cv.width / 2 - cam.x * cam.z), Math.round(cv.height / 2 - cam.y * cam.z), W * cam.z, H * cam.z);
    if (mode === 'edit') {
      if (moving) for (const c of CELLS) if (free(c)) diamond(c, 'rgba(255,255,255,.75)', 'rgba(255,255,255,.16)');
      if (hover && (blocks.has(V.at(...hover)) || moving && free(hover)) && !(sel && V.at(...hover) === V.at(...sel))) diamond(hover, '#fff', moving ? 'rgba(255,214,92,.35)' : null);
      if (sel) diamond(sel, '#ffd65c', 'rgba(255,214,92,.18)');
    }
  }
  const zoomTo = (z, at) => { z = Math.max(1, Math.min(4 * dpr(), z)); if (at) { cam.x = at[0] - (at[0] - cam.x) * cam.z / z; cam.y = at[1] - (at[1] - cam.y) * cam.z / z; } cam.z = z; $('zoom').textContent = (z / dpr()).toString().replace(/\.0$/, '') + '배'; draw(); };
  function fit() { // the whole town, as large as whole pixels allow
    const r = cv.getBoundingClientRect(), d = dpr(), xs = [], ys = [];
    for (const { cell: [i, j] } of blocks.values()) for (const [a, b] of [[0, 0], [B, 0], [0, B], [B, B]]) { const [x, y] = toScreen(i * B + a, j * B + b); xs.push(x); ys.push(y, y - 50); }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); cam.x = (x0 + x1) / 2; cam.y = (y0 + y1) / 2;
    zoomTo(Math.floor(Math.min(r.width * d / (x1 - x0 + 10), r.height * d / (y1 - y0 + 10))) || 1);
  }
  function rotate(by) { const at = toGround(cam.x, cam.y); q = (q + by + 4) % 4; [cam.x, cam.y] = toScreen(...at); $('side').textContent = ['남쪽', '서쪽', '북쪽', '동쪽'][q] + '에서 보는 중'; draw(); if (sel) shapes(); }

  // ------------------------------------------------------------------ growing
  const beside = ([i, j]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => blocks.has(V.at(i + a, j + b))).length, ring = ([i, j]) => Math.max(Math.abs(i + .5), Math.abs(j + .5));
  // The nearest ring first, and in it the gap with the most neighbours, so the town stays in one piece.
  const nextCell = () => CELLS.filter(c => !blocks.has(V.at(...c))).reduce((best, c) => !best || ring(c) < ring(best) || ring(c) === ring(best) && beside(c) > beside(best) ? c : best, null);
  function size(n) {
    n = Math.max(1, Math.min(PLAN.length, n));
    while (blocks.size < n) { const c = nextCell(); put(c, PLAN[used++ % PLAN.length]); }
    while (blocks.size > n) { const last = [...blocks.values()].pop(); put(last.cell, null); used--; if (sel && V.at(...sel) === V.at(...last.cell)) pick(null); }
    $('size').value = n; $('count').textContent = `구역 ${n}개 · 집 ${[...blocks.values()].reduce((s, b) => s + b.houses, 0)}채`; draw();
  }
  function stop() { clearInterval(timer); timer = null; $('grow').textContent = '자라는 모습 보기'; }
  $('grow').onclick = () => { if (timer) return stop(); if (blocks.size >= PLAN.length) size(1); const was = cam.z; fit(); if (was < cam.z) zoomTo(was); $('grow').textContent = '멈추기'; timer = setInterval(() => { if (blocks.size >= PLAN.length) return stop(); size(blocks.size + 1); const z = cam.z; fit(); if (cam.z > z) zoomTo(z); }, 650); };
  $('size').oninput = e => { stop(); size(+e.target.value); fit(); };

  // ------------------------------------------------------------------ editing
  function shot(d, w, h, t, up = 26) { // a block by itself, for the little pictures
    const homes = d.sort === 'homes', it = homes ? V.block(d, 0, 0, 90000) : PL.make(d.sort, d.seed, 0, 0, d.form), [a, b] = homes ? [44, 44] : [it.w, it.d], sc = new P.Scene(w, h, 0, 0), [mx, my] = P.quarter(a / 2, b / 2, t);
    sc.ox = Math.round(w / 2 - 2 * (mx - my)); sc.oy = Math.round(h / 2 - mx - my) + up; sc.turn = t; sc.ground = (x, y, px, py) => { const c = it.ground(x, y, px, py); return c < 0 ? V.ground(new Map())(x + 24, y + 24, px, py) && P.C('grass', P.ihash(Math.floor(x), Math.floor(y), 9) < .05 ? 3 : 2) : c; };
    sc.add(P.backs(it.pieces).map(p => P.turn(p, t))); sc.sprites = stand(it.sprites, t).sort((p, r) => p.x + p.y - r.x - r.y); shadows(sc, it.shades, t);
    const rr = P.render(sc), out = P.post(sc, rr), c = Object.assign(document.createElement('canvas'), { width: w, height: h }), im = new ImageData(w, h), px = new Uint32Array(im.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = PAL[out[i]]; c.getContext('2d').putImageData(im, 0, 0); return c;
  }
  const title = d => d.sort === 'homes' ? '집들' : `${NAME[d.sort]} · ${FORM[d.sort][d.form]}`;
  function shapes(fresh) {
    const box = $('shapes'), b = blocks.get(V.at(...sel)); if (!b) return; box.textContent = '';
    if (fresh || !b.offers) { const forms = b.sort === 'homes' ? [] : Object.keys(PL.MAKE[b.sort].forms).sort((x, y) => (x === b.form) - (y === b.form) || P.ihash(P.hashStr(x), seeds) - P.ihash(P.hashStr(y), seeds)); b.offers = [0, 1, 2, 3].map(i => ({ sort: b.sort, form: i ? forms[i - 1] : b.form, seed: seeds += 3 })); }
    for (const d of b.offers) { const el = document.createElement('button'); el.type = 'button'; el.className = 'shape'; el.append(shot(d, 190, 150, q), Object.assign(document.createElement('span'), { textContent: d.sort === 'homes' ? '다른 집들' : FORM[d.sort][d.form] })); el.onclick = () => { const { offers, cell } = b; put(cell, d); blocks.get(V.at(...cell)).offers = offers; pick(cell); }; box.append(el); }
  }
  function pick(cell) {
    sel = cell; moving = false; $('panel').hidden = !cell; $('hint').hidden = !!cell || mode !== 'edit'; $('move').textContent = '옮기기'; $('move').setAttribute('aria-pressed', 'false');
    if (cell) { $('what').textContent = title(blocks.get(V.at(...cell))); shapes(); } draw();
  }
  function drop(to) {
    const a = blocks.get(V.at(...sel)), b = blocks.get(V.at(...to)), from = sel; if (!b && !free(to)) return;
    const plain = x => x && { sort: x.sort, form: x.form, seed: x.seed }; put(to, plain(a)); put(from, plain(b)); pick(to);
  }
  $('edit').onclick = () => { mode = mode === 'edit' ? 'look' : 'edit'; stop(); $('edit').setAttribute('aria-pressed', mode === 'edit'); cv.classList.toggle('editing', mode === 'edit'); hover = null; pick(null); };
  $('move').onclick = () => { moving = !moving; $('move').textContent = moving ? '놓을 곳을 고르세요' : '옮기기'; $('move').setAttribute('aria-pressed', moving); draw(); };
  $('more').onclick = () => shapes(true);

  // ------------------------------------------------------------------ hands
  const cellAt = e => { // what is under the pointer: the building seen there, or the ground
    const [x, y] = pic(e).map(Math.floor), v = views[q]; if (!v || x < 0 || y < 0 || x >= W || y >= H) return null;
    const pc = !moving && v.rr.cls[y * W + x] === 2 && v.rr.pcs[v.rr.pid[y * W + x]]; if (pc && pc.home) for (const b of blocks.values()) if (b.uid === pc.home) return b.cell;
    const [a, b] = toGround(x, y); return [Math.floor(a / B), Math.floor(b / B)];
  };
  let held = null; const fingers = new Map();
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e); held = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, far: false }; };
  cv.onpointermove = e => {
    if (held && fingers.size === 2 && fingers.has(e.pointerId)) { const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }; held.gap ||= gap(); fingers.set(e.pointerId, e); held.far = true; const g = gap(); if (g > held.gap * 1.35) { zoomTo(cam.z + 1); held.gap = g; } else if (g < held.gap / 1.35) { zoomTo(cam.z - 1); held.gap = g; } return; }
    if (held) { const d = cv.width / cv.getBoundingClientRect().width / cam.z, dx = e.clientX - held.x, dy = e.clientY - held.y; if (Math.hypot(dx, dy) > 4) held.far = true; if (held.far) { cam.x = held.cx - dx * d; cam.y = held.cy - dy * d; draw(); } }
    else if (mode === 'edit') { const c = cellAt(e); if (String(c) !== String(hover)) { hover = c; draw(); } }
  };
  cv.onpointerup = cv.onpointercancel = e => { const tap = held && !held.far && e.type === 'pointerup'; fingers.delete(e.pointerId); held = null; if (!tap || mode !== 'edit') return; const c = cellAt(e); if (!c) return; if (moving) drop(c); else pick(blocks.has(V.at(...c)) ? c : null); };
  let roll = 0; const inline = document.documentElement.dataset.inline; cv.addEventListener('wheel', e => { if (inline && !e.ctrlKey) return; e.preventDefault(); roll += e.deltaY; if (Math.abs(roll) > (e.ctrlKey ? 12 : 40)) { const at = pic(e); zoomTo(cam.z + (roll < 0 ? 1 : -1), at); roll = 0; } }, { passive: false });
  $('left').onclick = () => rotate(1); $('right').onclick = () => rotate(-1); $('in').onclick = () => zoomTo(cam.z + 1); $('out').onclick = () => zoomTo(cam.z - 1); $('all').onclick = fit;
  $('night').onclick = () => { dusk = !dusk; $('night').textContent = dusk ? '낮으로' : '밤으로'; views = []; draw(); };
  addEventListener('keydown', e => { if (e.target.matches('input')) return; const f = { q: () => rotate(1), e: () => rotate(-1), '+': () => zoomTo(cam.z + 1), '=': () => zoomTo(cam.z + 1), '-': () => zoomTo(cam.z - 1), Escape: () => moving ? $('move').click() : pick(null) }[e.key]; if (f && !e.metaKey && !e.ctrlKey) f(); });
  cv.onkeydown = e => { const s = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]; if (s) { e.preventDefault(); cam.x += s[0]; cam.y += s[1]; draw(); } };
  new ResizeObserver(draw).observe(cv);

  // ------------------------------------------------------------------ the seven sorts
  const queue = []; const next = () => { const f = queue.shift(); if (f) { f(); setTimeout(next, 0); } };
  function sheet(sort, seed) {
    const row = $('row-' + sort), forms = Object.keys(PL.MAKE[sort].forms), s = PL.MAKE[sort].size, w = Math.max(116, 2 * (s[0] + s[1]) + 16), h = { tree: 142, lake: 124, market: 108, bigmarket: 168, shops: 140, factory: 160, sight: 204 }[sort], up = { tree: 44, lake: 12, market: 20, bigmarket: 32, shops: 22, factory: 36, sight: 52 }[sort];
    forms.forEach((form, i) => queue.push(() => { const c = shot({ sort, form, seed: seed + i }, w, h, 0, up), fig = row.children[i] || row.appendChild(document.createElement('figure')); c.setAttribute('role', 'img'); c.setAttribute('aria-label', `${NAME[sort]}, ${FORM[sort][form]}`); c.style.width = w * (innerWidth > 1000 ? sort === 'tree' ? 1.5 : 2 : innerWidth > 500 || sort === 'tree' ? 1 : 2) + 'px'; fig.replaceChildren(c, Object.assign(document.createElement('figcaption'), { textContent: FORM[sort][form] })); }));
  }
  for (const b of document.querySelectorAll('[data-again]')) b.onclick = () => { const idle = !queue.length; sheet(b.dataset.again, seeds += 17); if (idle) next(); };

  woods = V.woods(blocks, EDGE + 50); size(9); fit();
  requestAnimationFrame(() => requestAnimationFrame(() => { for (const b of document.querySelectorAll('[data-again]')) sheet(b.dataset.again, 1); next(); }));
  window.townMock = { size, rotate, fit, zoomTo, pick, drop, cam, blocks, view, state: () => ({ q, n: blocks.size, sel, moving, mode, queue: queue.length }) };
})(window.ENGINE);
