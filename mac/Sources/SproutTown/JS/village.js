/* Village: the rules. A day at the computer builds the town by itself: every habit adds to the building that is going up,
 * a mixture of them adds the most, and what somebody does more than others decides what comes next. Nothing is collected,
 * asked for or paid. The Mac app and the browser version run this same file; both only tell it what was done and when. */
(function (root) {
  'use strict';
  const P = root.PixelGen, Q = root.Quarters, { rng } = P;

  /* What a habit is worth and how much of it an ordinary day has. Work, typing, clicks and scrolling come in seconds,
   * the rest in times. A minute at the computer is worth 1. */
  const HABITS = {
    working: { worth: 1 / 60, day: 19800, sort: 'sight', kind: 'cottage' },
    typing: { worth: 2.5 / 60, day: 3600, sort: 'factory', kind: 'smithy' },
    clicking: { worth: 3 / 60, day: 2160, sort: 'shops', kind: 'photo' },
    scrolling: { worth: 3 / 60, day: 1800, sort: 'lake', kind: 'book' },
    switching: { worth: 1, day: 90, sort: 'shops', kind: 'clock' },
    copying: { worth: 2.5, day: 45, sort: 'market', kind: 'store' },
    pasting: { worth: 2, day: 45, sort: 'bigmarket', kind: 'store' },
    capturing: { worth: 12, day: 8, sort: 'sight', kind: 'photo' },
    resting: { worth: 25, day: 4, sort: 'tree', kind: 'cottage' }
  };
  const NAMES = Object.keys(HABITS), ordinary = NAMES.reduce((sum, h) => sum + HABITS[h].worth * HABITS[h].day, 0);
  /// What is done in so many seconds of an ordinary day, for whoever can only tell that somebody was there.
  const usual = seconds => Object.fromEntries(NAMES.filter(h => h !== 'resting').map(h => [h, HABITS[h].day * seconds / HABITS.working.day]));
  // A break is this long away, after this long at work since the last one.
  const PAUSE = 300, STRETCH = 1500, FULL_DAY = 28800;
  /* What a building takes: the first ones go up in minutes, and by the 25th a house is an hour or so of an ordinary day. */
  const need = (n, sort) => Math.min(110, 12 + 4 * n) * (sort === 'house' ? 1 : 2.5);

  const HOUSE = { cottage: '굴뚝집', book: '서점', store: '창고', smithy: '공방', clock: '설계 사무소', photo: '사진관' };
  const TAG = { buildError: '수리 공방', tutorial: '기술 서고', schedule: '약속 우체국', inventory: '하역장', expenses: '회계소', palette: '색유리 공방' };
  const SORT = { tree: '큰 나무', lake: '호수', market: '장터', bigmarket: '큰 장터', shops: '상점가', factory: '공장', sight: '랜드마크', heart: '광장' };
  const FORM = {
    tree: { zelkova: '느티나무', ginkgo: '은행나무', cherry: '벚나무', pine: '소나무', house: '나무집', willow: '버드나무', ancient: '속이 빈 고목' },
    lake: { island: '정자 섬', harbour: '나루터', lotus: '연못', falls: '폭포', beach: '물놀이터', mill: '물방앗간' },
    market: { rows: '천막 장터', well: '우물가 장', carts: '수레 장', tents: '뾰족 천막 장', flowers: '꽃 시장', fishers: '어시장' },
    bigmarket: { hall: '큰 지붕 장터', bigtop: '대형 천막', clock: '시계탑 광장', glass: '유리 시장', bazaar: '돔 바자르', court: '회랑 안마당' },
    shops: { corner: '모퉁이 상점가', arcade: '유리 지붕 상점가', sails: '차양 상점가', lanterns: '등불 상점가', gallery: '2층 회랑 상점가', canal: '물길 상점가' },
    factory: { saw: '방직 공장', timber: '제재소', kiln: '도자기 공장', brewery: '양조장', iron: '제철소', clockwork: '시계 공장' },
    sight: { wheel: '대관람차', arena: '원형 극장', stars: '천문대', giant: '거인 석상', balloon: '열기구', garden: '하늘 정원', beacon: '등대', windmill: '풍차 언덕', stones: '선돌' }
  };
  const nameOf = d => d.heart ? '마을 광장' : d.sort === 'house' ? TAG[d.look && d.look.tag] || HOUSE[d.kind] || '집' : FORM[d.sort][d.form];

  const kinds = Object.keys(HOUSE), sorts = Object.keys(Q.SIZE), sizes = ['S', 'M', 'L'];
  const number = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const check = (ok, what) => { if (!ok) throw new Error('not a town: ' + what); };
  // Everything below comes out of a file: only what the drawing engine knows may pass.
  const DETAILS = ['code', 'document', 'table', 'chat', 'design', 'media'];
  function dress({ kind, size, look }) {
    check((kind === undefined || kinds.includes(kind)) && (size === undefined || sizes.includes(size)), 'house'); if (!look) return;
    check(has(P.MAT, look.wall) && has(P.MAT, look.wall2) && has(P.MAT, look.roof) && number(look.door, 0, 1) && (!look.tag || has(TAG, look.tag)), 'look');
    check(Array.isArray(look.ornaments) && look.ornaments.length < 9 && look.ornaments.every(o => DETAILS.includes(o)), 'details');
  }
  function sound(d) {
    check(d && whole(d.seed, 0, 4294967295), 'seed');
    if (d.sort === 'house') { check(whole(d.w, 8, 20) && whole(d.d, 8, 20), 'lot'); dress(d); }
    else if (d.sort !== 'heart') check(sorts.includes(d.sort) && has(root.Places.MAKE[d.sort].forms, d.form), 'form');
    return d;
  }

  /* The houses of a town saved before the quarters, in the order they were built, whatever had been made of them since.
   * Cottages from before captures were all ordered small, so their size varies by seed instead. */
  const KIND = { cottage: 'cottage', photoStudio: 'photo', cinema: 'photo', bookstore: 'book', postOffice: 'book', warehouse: 'store', generalStore: 'store', workshop: 'smithy', designOffice: 'clock', recordShop: 'clock' };
  function former(was) {
    const { buildings } = typeof was === 'string' ? JSON.parse(was) : was;
    return (Array.isArray(buildings) ? buildings.slice(0, 5000) : []).flatMap(b => {
      try {
        if (b.demolition != null) return [];
        const d = b.design, l = d.look; check(has(KIND, d.kind) && whole(d.tier, 0, 2) && whole(d.seed, 0, 4294967295), 'building');
        const look = l && { wall: l.wall, wall2: l.wall2 || l.wall, roof: l.roof, door: l.door, tag: l.tag || '', ornaments: l.ornaments || [] };
        const style = { kind: KIND[d.kind], size: d.kind === 'cottage' && !look ? 'SSMML'[d.seed % 5] : sizes[d.tier], seed: d.seed, ...(look ? { look } : {}) }; dress(style); return [style];
      } catch { return []; } // one that can't be read keeps nobody else from moving
    });
  }

  /* One town. `save` is what `save()` gave, or null for a new one; `key` is 32 hex digits that make it unlike any other.
   * `was` is a town saved before the quarters, whose houses move to this one. */
  function open(save, { key, was } = {}) {
    let s = save ? typeof save === 'string' ? JSON.parse(save) : save : null, T; const undone = [];
    if (s) {
      check(s.v === 1 && /^[0-9a-f]{32}$/.test(s.key) && whole(s.rings, 0, 4) && whole(s.ids, 0, 1e6) && Array.isArray(s.items) && s.items.length < 2e4 && Array.isArray(s.blocks), 'shape');
      check(number(s.done, 0, 1e9) && (!s.site || number(s.site.got, 0, 1e9) && number(s.site.need, 1, 1e9)) && Object.values(s.taste).every(v => number(v, 0, 1e12)), 'numbers');
      check(Array.isArray(s.orders) && s.orders.length < 4, 'orders'); for (const o of s.orders) { check(whole(o.seed, 0, 4294967295), 'order'); dress(o); }
    } else s = { v: 1, key, rings: 0, ids: 0, items: [], blocks: [], site: null, done: 0, shots: 0, orders: [], taste: {}, day: null, seen: null, stretch: 0, asked: 0 };
    const seed = parseInt(s.key.slice(0, 8), 16) % 100000;
    // Puts everything back on the land, which may have grown since.
    function lay() {
      T = Q.Town(seed, s.rings);
      for (const id of s.blocks) T.open(id);
      for (const it of s.items) { check(whole(it.id, 1, s.ids) && whole(it.X, -900, 900) && whole(it.Y, -900, 900) && whole(it.k, 0, 3) && !T.items.has(it.id), 'place'); T.put(sound(it.d), it.X, it.Y, it.k, it.id); }
      if (s.site) { const it = T.items.get(s.site.id); check(it, 'site'); T.build(it, s.site.got / s.site.need); }
      T.log.length = 0; V.town = T;
    }
    const keep = () => { s.items = [...T.items.values()].map(({ id, design, X, Y, k }) => ({ id, d: design, X, Y, k })); s.blocks = T.blocks.slice(); };

    // --- what comes next
    const leaning = () => { const all = NAMES.reduce((sum, h) => sum + (s.taste[h] || 0), 0); return h => all < 60 ? 1 : Math.max(.2, Math.min(5, (s.taste[h] || 0) / all / (HABITS[h].worth * HABITS[h].day / ordinary))); };
    const mean = (list, f) => list.length ? list.reduce((sum, v) => sum + f(v), 0) / list.length : 1;
    /// `house` leaves the big things for later.
    function begin(house) {
      const lean = leaning(), count = {}; for (const it of T.items.values()) if (!it.fixed) count[it.design.sort] = (count[it.design.sort] || 0) + 1;
      const wish = house ? null : sort => mean(NAMES.filter(h => HABITS[h].sort === sort), lean) / (1 + (count[sort] || 0) * 3);
      const style = q => house ? { kind: 'cottage' } : s.orders.length ? s.orders.shift() : { kind: q.wpick(kinds.map(kind => [kind, mean(NAMES.filter(h => HABITS[h].kind === kind), lean) * (kind === 'cottage' ? 3 : 1)])) };
      const id = s.ids + 1; let it = T.next(id, wish, style);
      if (!it && s.rings < 4) { keep(); s.rings++; lay(); said.push({ text: '빈 땅이 없어서 마을이 더 넓어졌어요', grown: true }); it = T.next(id, wish, style); }
      if (!it) return null; // shortcut: the land stops at four rings, about 5,200 buildings; add rings when anybody gets there
      s.ids = id;
      s.site = { id: it.id, got: 0, need: need(s.done, it.design.sort), mix: {} }; T.build(it, 0); return it;
    }
    let said = [];
    function finish() {
      const it = T.items.get(s.site.id); T.build(it, 1); s.site = null; s.done++; if (s.day) s.day.built++;
      for (const h in s.taste) s.taste[h] *= .97;
      if (undone.length && undone[undone.length - 1].id === it.id) undone.pop();
      said.push({ text: `${nameOf(it.design)} 완성!`, id: it.id });
    }
    // Past half of what a building takes, one habit alone counts half, so that a mixture is worth the most.
    function gain(habit, amount) {
      let left = amount * HABITS[habit].worth; s.taste[habit] = (s.taste[habit] || 0) + left;
      while (left > 1e-9 && (s.site || begin())) {
        const site = s.site, own = site.mix[habit] || 0, full = Math.min(left, Math.max(0, site.need / 2 - own)), want = site.need - site.got;
        const use = full >= want ? want : Math.min(left, full + (want - full) * 2), adds = use <= full ? use : full + (use - full) / 2;
        site.mix[habit] = own + use; site.got += adds; left -= use;
        if (site.got >= site.need - 1e-6) finish(); else T.build(T.items.get(site.id), site.got / site.need);
      }
    }
    const today = day => { if (!s.day || s.day.day !== day) s.day = { day, away: 0, built: 0, habits: {} }; return s.day; };
    const news = () => { const out = said; said = []; return out; };

    const V = {
      seed, key: s.key,
      get site() { return s.site && T.items.get(s.site.id); }, get done() { return s.done; },
      /* What was done since the last time: `habits` as { typing: seconds, copying: times, … }, `idle` the seconds since the last
       * touch, `away` seconds nobody was there. `now` is in seconds and `day` a number that changes at midnight. */
      record({ habits = {}, away = 0, idle = 0, now, day }) {
        const d = today(day), work = habits.working || 0;
        if (work > 0) {
          const began = now - Math.max(work, idle);
          if (s.seen !== null && began - s.seen >= PAUSE && s.stretch >= STRETCH) { s.stretch = 0; d.habits.resting = (d.habits.resting || 0) + 1; gain('resting', 1); }
          s.seen = now - idle; s.stretch += work;
        }
        d.away += away;
        for (const h of NAMES) if (h !== 'resting' && number(habits[h], 1e-9, 1e6)) { d.habits[h] = (d.habits[h] || 0) + habits[h]; gain(h, habits[h]); }
        return news();
      },
      /* A capture gives the building going up its looks, or the next one when that is too far along. Answers with where its
       * picture should land and a number to correct it by once its text has been read. */
      capture(look) {
        const shot = ++s.shots, style = { kind: look.kind, size: look.size, look: look.look, seed: rng((seed * 31 + shot * 7919) >>> 0).int(1, 1e6), shot };
        if (!s.site) begin(true);
        const it = V.site, now = !!it && it.design.sort === 'house' && !it.design.shot && s.site.got < s.site.need / 2;
        if (now) reshape(it, style); else { s.orders.push(style); s.orders = s.orders.slice(-3); }
        return { shot, id: s.site ? s.site.id : 0, now, name: nameOf({ sort: 'house', ...style }) };
      },
      settle(shot, { kind, size, look }) {
        const it = V.site, k = s.orders.findIndex(o => o.shot === shot);
        if (k >= 0) { Object.assign(s.orders[k], { kind, size, look }); return true; }
        if (!it || it.design.shot !== shot) return false;
        reshape(it, { kind, size, look }); return true;
      },
      /* A whole ordinary day at once, for the example town: eleven half hours and what is usually done in them, with a break
       * after every third. Its clock is its own. */
      example() {
        const day = s.day ? s.day.day + 1 : 0, all = []; let now = (s.seen || 0) + 50000;
        for (let h = 0; h < 11; h++) { now += 1800 + (h % 3 === 2 ? 600 : 0); all.push(...V.record({ habits: usual(1800), now, day })); }
        return all;
      },
      /// The first house of a new town is there for the asking.
      gift() { if (s.done || s.site) return []; begin(true); finish(); return news(); },

      // --- editing. Every change can be taken back, latest first, as long as its ground is still free.
      select(id) { const it = T.items.get(id); return it ? { id, name: nameOf(it.design), sort: it.design.sort === 'house' ? '' : SORT[it.design.sort], fixed: it.fixed, building: !!s.site && s.site.id === id, x: it.X + it.W / 2, y: it.Y + it.D / 2 } : null; },
      /// Four other looks for a building.
      offers(id) {
        const it = T.items.get(id); if (!it || it.fixed) return [];
        const d = it.design, q = rng((seed + id * 7919 + ++s.asked * 104729) >>> 0), any = list => list.splice(q.int(0, list.length - 1), 1)[0];
        const pool = d.sort === 'house' ? kinds.slice() : Object.keys(root.Places.MAKE[d.sort].forms).filter(f => f !== d.form);
        return [0, 1, 2, 3].map(() => { const one = any(pool), seed = q.int(1, 1e6); return d.sort === 'house' ? { sort: 'house', w: d.w, d: it.d, kind: one, size: q.pick(sizes), seed } : { sort: d.sort, form: one, seed: seed % 9999 + 1 }; }).map(d => ({ design: d, name: nameOf(d) }));
      },
      reshape(id, d) { const it = T.items.get(id); if (!it || it.fixed) return false; sound(d); const [w, deep] = Q.plot(d); if (w > it.w || deep > it.d) return false; remember(it); T.replace(it, d, it.X, it.Y, it.k); return true; },
      /// The free spot nearest to where the middle of a building was let go, within a few steps; `free` is false when there is none.
      spot(id, x, y, k) {
        const it = T.items.get(id); if (!it) return null;
        k = k === undefined ? it.k : k; const W = k & 1 ? it.d : it.w, D = k & 1 ? it.w : it.d, X = Math.round(x - W / 2), Y = Math.round(y - D / 2), at = NEAR.find(([a, b]) => T.fits(it, X + a, Y + b, k));
        return { X: X + (at ? at[0] : 0), Y: Y + (at ? at[1] : 0), W, D, k, free: !!at };
      },
      move(id, { X, Y, k }) { const it = T.items.get(id); if (!it || it.fixed || !T.fits(it, X, Y, k)) return false; remember(it); T.replace(it, exact(it), X, Y, k); return true; },
      turn(id) {
        const it = T.items.get(id); if (!it || it.fixed) return false;
        const x = it.X + it.W / 2, y = it.Y + it.D / 2; for (const k of [it.k + 1 & 3, it.k + 2 & 3]) { const to = V.spot(id, x, y, k); if (to.free) return V.move(id, to); }
        return false;
      },
      remove(id) { const it = T.items.get(id); if (!it || it.fixed || s.site && s.site.id === id) return false; remember(it); T.remove(it); return true; },
      undo() {
        const was = undone.pop(); if (!was) return false;
        const it = T.items.get(was.id), [w, d] = Q.plot(was.d); if (!T.fits({ id: was.id, w, d }, was.X, was.Y, was.k)) return false;
        if (it) T.replace(it, was.d, was.X, was.Y, was.k); else T.put(was.d, was.X, was.Y, was.k, was.id); return was.id;
      },

      // --- what others may know and keep
      state(day) {
        const it = V.site, d = s.day && (day === undefined || s.day.day === day) ? s.day : { away: 0, built: 0, habits: {} }; let homes = 0, big = 0; for (const b of T.items.values()) if (b.part === 1 && !b.fixed) b.design.sort === 'house' ? homes++ : big++;
        return { done: s.done, homes, big, people: homes * 2, rings: s.rings, site: it ? { id: it.id, name: nameOf(it.design), part: s.site.got / s.site.need } : null, today: { ...d, ripe: Math.min(1, (d.habits.working || 0) / FULL_DAY) }, undo: undone.length };
      },
      save() { keep(); return JSON.stringify(s); }
    };
    // A capture's own looks on the same lot; a deeper house than fits keeps to the lot.
    function reshape(it, style) { T.build(T.replace(it, { ...exact(it), ...style }, it.X, it.Y, it.k), it.part); }
    // The design as it stands: a house given a deeper lot than it uses must not grow into it when it moves.
    const exact = it => it.design.sort === 'house' ? { ...it.design, d: it.d } : it.design;
    const remember = it => { undone.push({ id: it.id, d: exact(it), X: it.X, Y: it.Y, k: it.k }); if (undone.length > 30) undone.shift(); };

    lay();
    if (!T.items.size) {
      T.heart(++s.ids);
      if (was) { // the houses of the old town find new ground in the order they were built
        s.orders = former(was);
        for (let n = 0; s.orders.length && n < 1000; n++) { if (!begin()) break; T.build(V.site, 1); s.site = null; s.done++; }
        s.orders = []; said = [];
      }
      T.log.length = 0;
    }
    return V;
  }
  const NEAR = Array.from({ length: 121 }, (_, i) => [i % 11 - 5, Math.floor(i / 11) - 5]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

  /// What somebody who does much of this sees more of, for the day's journal.
  const leads = h => HABITS[h].kind === 'cottage' ? SORT[HABITS[h].sort] : `${SORT[HABITS[h].sort]} · ${HOUSE[HABITS[h].kind]}`;
  root.Village = { open, usual, HABITS, NAMES, leads, nameOf, need };
})(this);
