(function (E) {
  'use strict';
  const P = E.PixelGen, PL = E.Places, W = 1280, H = 690, OY = H / 2 + 26, MOST = 140, $ = id => document.getElementById(id);
  const NAME = PL.NAMES, FORM = window.FORM_NAMES, HOUSE = { cottage: '살림집', book: '서점', store: '창고', smithy: '공방', clock: '시계집', photo: '사진관' };
  const PAL = Uint32Array.from(P.RGB, ([r, g, b]) => (255 << 24 | b << 16 | g << 8 | r) >>> 0);
  let T, q = 0, dusk = false, views = [], sel = null, mode = 'look', moving = false, ghost = null, cam = { x: 0, y: 0, z: 2 }, timer = null, seeds = 100;

  // ------------------------------------------------------------------ the town, one picture per corner
  const copy = (list, t) => list.map(p => { const c = Object.assign(Object.create(Object.getPrototypeOf(p)), p); c.P = p.P.slice(); delete c._i; return P.turn(c, t); });
  const stand = (list, t, dark) => list.map(s => { const [x, y] = P.quarter(s.x, s.y, t); return { ...s, x, y, ...(s.turned ? s.turned(t + (s.spin | 0) & 3) : {}), ...(dark && s.dusk ? { map: { ...s.map, ...s.dusk }, lit: 1 } : {}) }; });
  function shadows(sc, list, t) {
    sc.shade = new Uint8Array(sc.w * sc.h);
    for (const [x, y, rw] of list) { const [a, b] = P.quarter(x, y, t), sx = Math.round(2 * (a - b) + sc.ox + rw * .7), sy = Math.round(a + b + sc.oy), rh = Math.max(1.2, rw * .4);
      for (let j = -Math.ceil(rh); j <= rh; j++) for (let i = -Math.ceil(rw); i <= rw; i++) if ((i / rw) ** 2 + (j / rh) ** 2 <= 1) { const X = sx + i, Y = sy + j; if (X >= 0 && Y >= 0 && X < sc.w && Y < sc.h) sc.shade[Y * sc.w + X] = 1; } }
  }
  function sceneOf(town, t, dark, w = W, h = H, ox = W / 2, oy = OY) {
    const sc = new P.Scene(w, h, ox, oy), loose = town.loose(), sprites = stand(loose.sprites, t, dark), shades = [...loose.shades];
    sc.turn = t; sc.time = dark ? 'dusk' : 'day'; sc.ground = town.ground; sc.add(copy(loose.pieces, t)); for (const [x, y, z, r] of loose.lights) sc.lights.push([...P.quarter(x, y, t), z, r]);
    for (const b of town.items.values()) { b.turned ||= []; sc.add(b.turned[t] ||= copy(b.pieces, t)); sprites.push(...stand(b.sprites, t, dark)); shades.push(...b.shades); for (const [x, y, z, r] of b.lights) sc.lights.push([...P.quarter(x, y, t), z, r]); }
    sc.sprites = sprites.sort((a, b) => a.x + a.y - b.x - b.y); shadows(sc, shades, t); return sc;
  }
  const seenBox = ([x, y, w, d], t) => { // screen box of all a building can cover, with its shadow
    const c = [[0, 0], [w, 0], [0, d], [w, d]].map(([a, b]) => P.quarter(x + a, y + b, t)), X = c.map(([a, b]) => 2 * (a - b) + W / 2), Y = c.map(([a, b]) => a + b + OY);
    return [Math.max(0, Math.floor(Math.min(...X)) - 26), Math.max(0, Math.floor(Math.min(...Y)) - 122), Math.min(W, Math.ceil(Math.max(...X)) + 125), Math.min(H, Math.ceil(Math.max(...Y)) + 12)];
  };
  const picture = (buf, w, h, c = document.createElement('canvas')) => { if (c.width !== w) { c.width = w; c.height = h; } const im = new ImageData(w, h), px = new Uint32Array(im.data.buffer); for (let i = 0; i < px.length; i++) px[i] = PAL[buf[i]]; c.getContext('2d').putImageData(im, 0, 0); return c; };
  function view(t) {
    for (const box of T.dirty) views.forEach((v, k) => { if (v) v.todo.push(seenBox(box, k)); }); T.dirty.length = 0;
    const v = views[t] ||= { rr: null, todo: [[0, 0, W, H]] }; if (!v.todo.length) return v;
    const sc = sceneOf(T, t, dusk), one = v.todo.reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]), area = ([a, b, c, d]) => Math.max(0, c - a) * Math.max(0, d - b);
    for (const region of area(one) < v.todo.reduce((s, b) => s + area(b), 0) ? [one] : v.todo) if (area(region)) { v.rr = P.render(sc, { rr: v.rr, region }); v.buf = P.post(sc, v.rr, { region }); }
    v.todo = []; v.pic = picture(v.buf, W, H, v.pic); return v;
  }

  // ------------------------------------------------------------------ the camera
  const cv = $('town'), cx = cv.getContext('2d'), dpr = () => Math.max(1, Math.round(devicePixelRatio || 1));
  const toScreen = (x, y) => { const [a, b] = P.quarter(x, y, q); return [2 * (a - b) + W / 2, a + b + OY]; };
  const toGround = (sx, sy) => { const a = (sx - W / 2) / 2, b = sy - OY; return P.unturn((a + b) / 2, (b - a) / 2, q); };
  const pic = e => { const r = cv.getBoundingClientRect(), d = cv.width / r.width; return [((e.clientX - r.left) * d - cv.width / 2) / cam.z + cam.x, ((e.clientY - r.top) * d - cv.height / 2) / cam.z + cam.y]; };
  const within = (at, size, seen) => seen >= size ? size / 2 : Math.max(seen / 2, Math.min(size - seen / 2, at));
  function clampCam() { cam.x = within(cam.x, W, cv.width / cam.z); cam.y = within(cam.y, H, cv.height / cam.z); }
  function outline([x, y, w, d], colour, fill) {
    cx.beginPath(); [[0, 0], [w, 0], [w, d], [0, d]].forEach(([a, b], n) => { const [u, v] = toScreen(x + a, y + b); cx[n ? 'lineTo' : 'moveTo']((u - cam.x) * cam.z + cv.width / 2, (v - cam.y) * cam.z + cv.height / 2); }); cx.closePath();
    if (fill) { cx.fillStyle = fill; cx.fill(); } cx.lineWidth = 2 * dpr(); cx.strokeStyle = colour; cx.stroke();
  }
  let asked = false;
  const draw = () => { if (asked) return; asked = true; requestAnimationFrame(() => { asked = false; paint(); }); };
  function paint() {
    const r = cv.getBoundingClientRect(), d = dpr(); if (cv.width !== Math.round(r.width * d)) cv.width = Math.round(r.width * d); if (cv.height !== Math.round(r.height * d)) cv.height = Math.round(r.height * d);
    const v = view(q); clampCam(); cx.imageSmoothingEnabled = false; cx.fillStyle = dusk ? '#3c5a3c' : '#5a9a4a'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.drawImage(v.pic, Math.round(cv.width / 2 - cam.x * cam.z), Math.round(cv.height / 2 - cam.y * cam.z), W * cam.z, H * cam.z);
    if (sel) outline(T.box(sel), '#ffd65c', 'rgba(255,214,92,.2)');
    if (ghost) outline(ghost.box, ghost.ok ? '#fff' : '#ff6a4d', ghost.ok ? 'rgba(255,255,255,.35)' : 'rgba(255,80,50,.35)');
  }
  const zoomTo = (z, at) => { z = Math.max(1, Math.min(4 * dpr(), z)); if (at) { cam.x = at[0] - (at[0] - cam.x) * cam.z / z; cam.y = at[1] - (at[1] - cam.y) * cam.z / z; } cam.z = z; $('zoom').textContent = (z / dpr()).toString().replace(/\.0$/, '') + '배'; draw(); };
  function fit() { // the whole town, as large as whole pixels allow
    const r = cv.getBoundingClientRect(), d = dpr(), xs = [], ys = [];
    for (const { X, Y, W: w, D: d } of T.items.values()) for (const [a, b] of [[0, 0], [w, 0], [0, d], [w, d]]) { const [x, y] = toScreen(X + a, Y + b); xs.push(x); ys.push(y, y - 40); }
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); cam.x = (x0 + x1) / 2; cam.y = (y0 + y1) / 2;
    zoomTo(Math.max(Math.ceil(Math.max(r.width * d / W, r.height * d / H)), Math.floor(Math.min(r.width * d / (x1 - x0 + 10), r.height * d / (y1 - y0 + 10)))));
  }
  function rotate(by) { const at = toGround(cam.x, cam.y); q = (q + by + 4) % 4; [cam.x, cam.y] = toScreen(...at); $('side').textContent = ['남쪽', '서쪽', '북쪽', '동쪽'][q] + '에서 보는 중'; draw(); if (sel) shapes(); }

  // ------------------------------------------------------------------ growing
  function size(n) {
    n = Math.max(1, Math.min(MOST, n)); let less = false;
    while (T.order.length < n) if (!T.grow()) break;
    while (T.order.length > n) { const gone = T.shrink(); less = true; if (sel && sel.id === gone.id) pick(null); }
    if (less) { T.dirty.length = 0; views = []; } $('size').value = T.order.length; $('count').textContent = `건물 ${T.order.length}곳`; draw();
  }
  function open(seed, n = 90) { stop(); pick(null); T = E.Quarters.Town(seed); views = []; size(n); fit(); }
  function stop() { clearInterval(timer); timer = null; $('grow').textContent = '자라는 모습 보기'; }
  $('grow').onclick = () => { if (timer) return stop(); if (T.order.length >= MOST) size(1); const z = cam.z; fit(); if (z < cam.z) zoomTo(z); $('grow').textContent = '멈추기'; timer = setInterval(() => { const had = T.order.length; if (had >= MOST) return stop(); size(had + 1); if (T.order.length === had) return stop(); const z = cam.z; fit(); if (cam.z > z) zoomTo(z); }, 300); };
  $('size').oninput = e => { stop(); size(+e.target.value); fit(); };
  $('other').onclick = () => open(seeds += 7);

  // ------------------------------------------------------------------ editing, one building at a time
  function shot(d, w, h, t, up = 26) { // a building by itself, for the little pictures
    const it = d.sort === 'house' ? T.make(d) : PL.make(d.sort, d.seed, 0, 0, d.form), sc = new P.Scene(w, h, 0, 0), [mx, my] = P.quarter(it.w / 2, it.d / 2, t), grass = (x, y) => P.C('grass', P.ihash(Math.floor(x), Math.floor(y), 9) < .05 ? 3 : 2);
    sc.ox = Math.round(w / 2 - 2 * (mx - my)); sc.oy = Math.round(h / 2 - mx - my) + up; sc.turn = t; sc.ground = (x, y, px, py) => { const c = it.ground ? it.ground(x, y, px, py) : -1; return c < 0 ? grass(x, y) : c; };
    sc.add(P.backs(it.pieces).map(p => P.turn(p, t))); sc.sprites = stand(it.sprites, t).sort((p, r) => p.x + p.y - r.x - r.y); shadows(sc, it.shades, t); return picture(P.post(sc, P.render(sc)), w, h);
  }
  const title = d => d.sort === 'house' ? '집' : `${NAME[d.sort]} · ${FORM[d.sort][d.form]}`;
  function shapes(fresh) {
    const box = $('shapes'), b = sel; if (!b) return; box.textContent = '';
    if (fresh || !b.offers) { const d = b.design, forms = d.sort === 'house' ? [] : Object.keys(PL.MAKE[d.sort].forms).sort((x, y) => (x === d.form) - (y === d.form) || P.ihash(P.hashStr(x), seeds) - P.ihash(P.hashStr(y), seeds)), kinds = Object.keys(HOUSE);
      b.offers = [0, 1, 2, 3].map(i => d.sort === 'house' ? { ...d, d: b.d, kind: kinds[(seeds + i) % kinds.length], size: 'SML'[(seeds + i) % 3], low: false, seed: seeds += 3 } : { ...d, form: i ? forms[i - 1] : d.form, seed: seeds += 3 }); }
    for (const d of b.offers) { const house = d.sort === 'house', el = document.createElement('button'); el.type = 'button'; el.className = 'shape'; el.append(shot(d, house ? 140 : 200, house ? 112 : 158, q + b.k & 3, house ? 27 : 28), Object.assign(document.createElement('span'), { textContent: house ? HOUSE[d.kind] : FORM[d.sort][d.form] })); el.onclick = () => { const next = T.replace(b, d, b.X, b.Y, b.k); next.offers = b.offers; pick(next); }; box.append(el); }
  }
  function pick(it) {
    sel = it && !it.fixed ? it : null; moving = false; ghost = null; $('panel').hidden = !sel; $('hint').hidden = !!sel || mode !== 'edit'; $('move').textContent = '옮기기'; $('move').setAttribute('aria-pressed', 'false');
    if (sel) { $('what').textContent = title(sel.design); shapes(); } if (T) draw();
  }
  // The steps round a spot, nearest first: a building let go close to free land settles on it.
  const NEAR = Array.from({ length: 121 }, (_, i) => [i % 11 - 5, Math.floor(i / 11) - 5]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const over = (at, k = sel.k) => { const w = k & 1 ? sel.d : sel.w, d = k & 1 ? sel.w : sel.d, X = Math.round(at[0] - w / 2), Y = Math.round(at[1] - d / 2), spot = NEAR.find(([a, b]) => T.fits(sel, X + a, Y + b, k)); return { box: spot ? [X + spot[0], Y + spot[1], w, d] : [X, Y, w, d], ok: !!spot, k }; };
  const redo = (it, X, Y, k) => { const d = it.design.sort === 'house' ? { ...it.design, d: it.d } : it.design, next = T.replace(it, d, X, Y, k); next.offers = it.offers; pick(next); };
  function drop(at) { const g = over(at); if (g.ok) redo(sel, g.box[0], g.box[1], g.k); else { ghost = g; draw(); } }
  function spin() { // turns it where it stands, nudged a little when a wall is in the way
    const mid = [sel.X + sel.W / 2, sel.Y + sel.D / 2], k = sel.k + 1 & 3; for (let r = 0; r < 7; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r) { const g = over([mid[0] + a, mid[1] + b], k); if (g.ok) return redo(sel, g.box[0], g.box[1], k); }
    ghost = over(mid, k); draw(); setTimeout(() => { ghost = null; draw(); }, 700);
  }
  $('edit').onclick = () => { mode = mode === 'edit' ? 'look' : 'edit'; stop(); $('edit').setAttribute('aria-pressed', mode === 'edit'); cv.classList.toggle('editing', mode === 'edit'); pick(null); };
  $('move').onclick = () => { moving = !moving; ghost = null; $('move').textContent = moving ? '놓을 곳을 누르세요' : '옮기기'; $('move').setAttribute('aria-pressed', moving); draw(); };
  $('spin').onclick = spin; $('more').onclick = () => shapes(true);

  // ------------------------------------------------------------------ hands
  const groundAt = e => toGround(...pic(e));
  const itemAt = e => { // the building seen under the pointer, or the one on that ground
    const [x, y] = pic(e).map(Math.floor), v = views[q]; if (!v || x < 0 || y < 0 || x >= W || y >= H) return null;
    const pc = v.rr.cls[y * W + x] === 2 && v.rr.pcs[v.rr.pid[y * W + x]]; return pc && pc.home && T.items.get(pc.home) || T.under(...toGround(x, y));
  };
  let held = null; const fingers = new Map();
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, e); held = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, far: false }; };
  cv.onpointermove = e => {
    if (held && fingers.size === 2 && fingers.has(e.pointerId)) { const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); }; held.gap ||= gap(); fingers.set(e.pointerId, e); held.far = true; const g = gap(); if (g > held.gap * 1.35) { zoomTo(cam.z + 1); held.gap = g; } else if (g < held.gap / 1.35) { zoomTo(cam.z - 1); held.gap = g; } return; }
    if (held) { const d = cv.width / cv.getBoundingClientRect().width / cam.z, dx = e.clientX - held.x, dy = e.clientY - held.y; if (Math.hypot(dx, dy) > 4) held.far = true; if (held.far) { cam.x = held.cx - dx * d; cam.y = held.cy - dy * d; draw(); } }
    else if (moving) { const g = over(groundAt(e)); if (!ghost || String(g.box) !== String(ghost.box)) { ghost = g; draw(); } }
  };
  cv.onpointerup = cv.onpointercancel = e => { const tap = held && !held.far && e.type === 'pointerup'; fingers.delete(e.pointerId); held = null; if (!tap || mode !== 'edit') return; if (moving) drop(groundAt(e)); else pick(itemAt(e)); };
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

  // ------------------------------------------------------------------ other people's towns, drawn a strip at a time
  function neighbours() {
    for (const seed of [2, 3, 4, 5, 6, 8]) queue.push(() => {
      const town = E.Quarters.Town(seed), w = 812, h = 470; for (let n = 0; n < 105; n++) if (!town.grow()) break;
      const xs = [], ys = []; for (const b of town.items.values()) { xs.push(2 * (b.X - b.Y)); ys.push(b.X + b.Y); } const mid = l => (Math.min(...l) + Math.max(...l)) / 2;
      const sc = sceneOf(town, 0, false, w, h, Math.round(w / 2 - mid(xs)), Math.round(h / 2 - mid(ys)) + 14); let rr = null, y = 0;
      const el = document.createElement('button'); el.type = 'button'; el.className = 'town'; el.setAttribute('aria-label', '이 마을 크게 보기'); el.onclick = () => { open(seed, 105); cv.scrollIntoView({ block: 'center' }); }; $('towns').append(el);
      const strip = () => { rr = P.render(sc, { rr, region: [0, y, w, y += 80] }); if (y < h) queue.unshift(strip); else el.append(picture(P.post(sc, rr), w, h)); }; queue.unshift(strip);
    });
  }

  open(1, innerWidth < 900 ? 55 : 90);
  requestAnimationFrame(() => requestAnimationFrame(() => { neighbours(); for (const b of document.querySelectorAll('[data-again]')) sheet(b.dataset.again, 1); next(); }));
  window.townMock = { size, rotate, fit, zoomTo, pick, drop, spin, open, view, cam, toScreen, get town() { return T; }, state: () => ({ q, n: T.order.length, sel: sel && [sel.id, sel.design.sort, sel.X, sel.Y, sel.k], moving, mode, queue: queue.length }) };
})(window.ENGINE);
