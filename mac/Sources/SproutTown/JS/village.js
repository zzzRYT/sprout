/* Village: the rules. A day at the computer builds the town by itself: every habit adds to the buildings that are going
 * up, a mixture of them adds the most, and the habit that has come together most decides what comes next. Every building keeps
 * why it was built, and leaves a coin or a few when it is done, which buy what only the shop has. The Mac app and the browser version run this same file; both only tell it what was done and when. */
(function (root) {
  'use strict';
  const P = root.PixelGen, Q = root.Quarters, { rng } = P, { say } = root.Words;

  /* What a habit is worth and how much of it an ordinary day has. Work, typing, clicks and scrolling come in seconds,
   * the rest in times. A minute at the computer is worth 1. */
  const HABITS = {
    working: { title: '업무 시간', worth: 1 / 60, day: 19800, sort: 'sight', kind: 'cottage' },
    typing: { title: '타자', worth: 2.5 / 60, day: 3600, sort: 'factory', kind: 'smithy' },
    clicking: { title: '클릭', worth: 3 / 60, day: 2160, sort: 'shops', kind: 'photo' },
    scrolling: { title: '스크롤', worth: 3 / 60, day: 1800, sort: 'lake', kind: 'book' },
    switching: { title: '화면 전환', worth: 1, day: 90, sort: 'shops', kind: 'clock' },
    copying: { title: '복사', worth: 2.5, day: 45, sort: 'market', kind: 'store' },
    pasting: { title: '붙여넣기', worth: 2, day: 45, sort: 'bigmarket', kind: 'store' },
    capturing: { title: '캡처', worth: 12, day: 8, sort: 'sight', kind: 'photo' },
    resting: { title: '휴식', worth: 25, day: 4, sort: 'tree', kind: 'cottage' }
  };
  const TIMED = ['working', 'typing', 'clicking', 'scrolling'], NAMES = Object.keys(HABITS);
  /// What is done in so many seconds of an ordinary day, for whoever can only tell that somebody was there.
  const usual = seconds => Object.fromEntries(NAMES.filter(h => h !== 'resting').map(h => [h, HABITS[h].day * seconds / HABITS.working.day]));
  /// Seconds or times of a habit in words.
  const amount = (h, n) => {
    if (!TIMED.includes(h)) return say('{0}번', Math.max(1, Math.round(n)));
    const m = Math.max(1, Math.round(n / 60)), hours = Math.floor(m / 60); return !hours ? say('{0}분', m) : m % 60 ? say('{0}시간 {1}분', hours, m % 60) : say('{0}시간', hours);
  };
  // Why a building is there when no habit decided it.
  const CAUSE = { first: '마을에 아직 없던 곳이라서', room: '넓은 땅이 비어 있어서', time: '함께한 시간이 쌓여서', shot: '캡처한 화면을 닮은 집이에요', gift: '마을을 시작할 때 받은 첫 집이에요', bought: '금화를 모아 세웠어요', moved: '예전 마을에서 이사 온 집이에요' };
  const cause = ({ by, n }, now) => {
    const done = now ? ' 짓고 있어요' : ' 들어섰어요';
    return !by ? '' : has(HABITS, by) ? say('{0} {1}이 쌓여서' + done, say(HABITS[by].title), amount(by, n)) : say(CAUSE[by] + (by === 'first' || by === 'room' || by === 'time' ? done : ''));
  };
  // A break is this long away, after this long at work since the last one.
  const PAUSE = 300, STRETCH = 1500, FULL_DAY = 28800;
  // So many buildings go up side by side, and one of them is always a cottage, for the time at work and the breaks.
  const SITES = 3, STEADY = NAMES.filter(h => HABITS[h].kind === 'cottage');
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
  // What the shop has: shop.js. Which of its sizes a thing comes in is told by the script that draws it.
  const { WARES: SHOP, SHELVES } = root.Shop, SOLD = Object.fromEntries(Q.SOLD.flatMap(sort => Object.keys(root.Places.MAKE[sort].forms).map(form => [form, sort])));
  for (const sort of Q.SOLD) { SORT[sort] = sort === 'special' || sort === 'grand' ? '특별한 건물' : '세계 유산'; FORM[sort] = Object.fromEntries(Object.entries(SHOP).filter(([form]) => SOLD[form] === sort).map(([form, { name }]) => [form, name])); }
  // How often the land can grow. The last two rings leave an old town room for all that the shop has.
  const RINGS = 6;
  // Coins lie on this many buildings at most, so that a town left alone does not fill up with them.
  const MARKS = 12;
  const nameOf = d => say(d.heart ? '마을 광장' : d.sort === 'house' ? TAG[d.look && d.look.tag] || HOUSE[d.kind] || '집' : FORM[d.sort][d.form]);

  const kinds = Object.keys(HOUSE), sorts = Object.keys(Q.SIZE), sizes = ['S', 'M', 'L'];
  const number = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi, whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const check = (ok, what) => { if (!ok) throw new Error('not a town: ' + what); };
  const reason = w => check(w && (w.by === undefined || has(HABITS, w.by) || has(CAUSE, w.by)) && (w.n === undefined || number(w.n, 0, 1e9)) && (w.nth === undefined || whole(w.nth, 0, 1e9)) && (w.day === undefined || whole(w.day, 0, 1e6)) && Object.entries(w.mix || {}).every(([h, n]) => has(HABITS, h) && number(n, 0, 1e9)), 'reason');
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
      if (!s.sites || 'site' in s) { s.sites = s.site ? [s.site] : []; delete s.site; } // last kept by a version that built one at a time
      check(s.v === 1 && /^[0-9a-f]{32}$/.test(s.key) && whole(s.rings, 0, RINGS) && whole(s.ids, 0, 1e6) && Array.isArray(s.items) && s.items.length < 2e4 && Array.isArray(s.blocks), 'shape');
      check(number(s.done, 0, 1e9) && Object.values(s.taste).every(v => number(v, 0, 1e12)), 'numbers');
      check(Array.isArray(s.orders) && s.orders.length < 4, 'orders'); for (const o of s.orders) { check(whole(o.seed, 0, 4294967295), 'order'); dress(o); }
      check(Array.isArray(s.sites) && s.sites.length <= SITES && new Set(s.sites.map(o => o.id)).size === s.sites.length, 'sites');
      for (const o of s.sites) { check(number(o.got, 0, 1e9) && number(o.need, 1, 1e9) && o.mix, 'site'); reason(o); }
      if (s.why) { for (const id in s.why) reason(s.why[id]); const ids = new Set(s.items.map(it => String(it.id))); for (const id in s.why) if (!ids.has(id)) delete s.why[id]; }
      else { s.why = {}; s.taste = {}; } // from before the reasons, when a taste was kept for weeks
      s.purse ??= 0; s.coins ??= {}; s.owned ??= []; // from before the shop
      check(whole(s.purse, 0, 1e9) && s.coins && Object.values(s.coins).every(n => whole(n, 1, 1e9)) && Array.isArray(s.owned) && s.owned.every(form => has(SHOP, form)), 'purse');
      { const ids = new Set(s.items.map(it => String(it.id))); for (const id in s.coins) if (!ids.has(id)) delete s.coins[id]; }
    } else s = { v: 1, key, rings: 0, ids: 0, items: [], blocks: [], sites: [], done: 0, shots: 0, orders: [], taste: {}, why: {}, day: null, seen: null, stretch: 0, asked: 0, purse: 0, coins: {}, owned: [] };
    const seed = parseInt(s.key.slice(0, 8), 16) % 100000;
    // Puts everything back on the land, which may have grown since.
    function lay() {
      T = Q.Town(seed, s.rings);
      for (const id of s.blocks) T.open(id);
      for (const it of s.items) { check(whole(it.id, 1, s.ids) && whole(it.X, -1000, 1000) && whole(it.Y, -1000, 1000) && whole(it.k, 0, 3) && !T.items.has(it.id), 'place'); T.put(sound(it.d), it.X, it.Y, it.k, it.id); }
      for (const o of s.sites) { const it = T.items.get(o.id); check(it, 'site'); T.build(it, o.got / o.need); }
      T.log.length = 0; V.town = T;
    }
    const keep = () => { s.items = [...T.items.values()].map(({ id, design, X, Y, k }) => ({ id, d: design, X, Y, k })); s.blocks = T.blocks.slice(); };

    // --- what comes next
    /* `taste` is what came together of each habit since it last decided on a building. The one that is furthest, measured by
     * how much an ordinary day has of it, decides on the next house and begins again. */
    const due = h => (s.taste[h] || 0) / (HABITS[h].worth * HABITS[h].day), furthest = list => list.reduce((a, b) => due(b) > due(a) ? b : a);
    const bring = sort => furthest(NAMES.filter(h => HABITS[h].sort === sort));
    /// Whether the next is a cottage beside these: when none of them is, and there is work or a break to build it for.
    const isCottage = o => { const { sort, kind } = T.items.get(o.id).design; return sort === 'house' && kind === 'cottage'; }, lacking = sites => due(furthest(STEADY)) > 0 && !sites.some(isCottage);
    /// Finds ground for something, with more land laid round the town when there is none left.
    function roomy(find) {
      const it = find(); if (it || s.rings === RINGS) return it;
      keep(); s.rings++; lay(); said.push({ text: say('빈 땅이 없어서 마을이 더 넓어졌어요'), grown: true }); return find();
    }
    /// Begins another building. A cottage leaves the big things and what a capture decided for the one after it.
    function begin(cottage = lacking(s.sites)) {
      const had = {}; for (const { design: d } of T.items.values()) had[d.sort] = (had[d.sort] || 0) + 1;
      let by; const wish = cottage ? null : sort => due(bring(sort)) / (1 + (had[sort] || 0) * 3);
      const style = () => { if (cottage) { by = furthest(STEADY); return { kind: 'cottage' }; } if (s.orders.length) { by = 'shot'; return s.orders.shift(); } by = furthest(NAMES); return { kind: HABITS[by].kind }; };
      const id = s.ids + 1, it = roomy(() => T.next(id, wish, style)); if (!it) return null; // shortcut: the land stops at six rings, about 8,200 buildings; add rings when anybody gets there
      s.ids = id; const { sort } = it.design;
      // The great tree of a square counts, as it does for the choice.
      if (sort !== 'house') by = !had[sort] ? 'first' : due(bring(sort)) > 0 ? bring(sort) : 'room';
      const site = { id: it.id, got: 0, need: need(s.done + s.sites.length, sort), mix: {}, by }; s.sites.push(site); T.build(it, 0);
      if (has(HABITS, by)) { site.n = (s.taste[by] || 0) / HABITS[by].worth; s.taste[by] = 0; }
      return site;
    }
    /* Why a building going up is there and what went into it so far, in seconds and times. Where only the time is known,
     * what is usual in it was a guess, so that only the time is told. */
    function note({ by, n, mix, guess }) {
      const told = NAMES.filter(h => mix[h] && (!guess || h === 'working' || h === 'resting')).map(h => [h, Math.round(mix[h] / HABITS[h].worth), mix[h]]);
      const parts = told.filter(([h, n]) => n >= (TIMED.includes(h) ? 30 : 1)).sort((a, b) => b[2] - a[2]).slice(0, 4).map(([h, n]) => [h, n]);
      return { by: guess && has(HABITS, by) && by !== 'resting' ? 'time' : by, ...(n === undefined ? {} : { n: Math.round(n) }), mix: Object.fromEntries(parts) };
    }
    /// How much of a habit there is today in a second of work. An ordinary half hour counts along, so that a day has a pace from its start.
    const pace = h => { const { habits } = s.day || { habits: {} }; return ((habits[h] || 0) + HABITS[h].day * 1800 / HABITS.working.day) / ((habits.working || 0) + 1800); };
    /// Seconds of work until it is finished at today's pace, as those in front of it make way.
    function wait(site) {
      const left = s.sites.map(o => o.need - o.got); let all = 0;
      for (let i = 0; ; i++) {
        const next = left[i] / share(0); all += next; if (s.sites[i] === site) return all / NAMES.reduce((sum, h) => sum + HABITS[h].worth * pace(h), 0);
        for (let k = i + 1; k < left.length; k++) left[k] = Math.max(0, left[k] - next * share(k - i));
      }
    }
    /* How much of each habit came together since it last decided on a building, and how much it takes to decide on the next: as
     * much as the one in front will have once there is room. For work and breaks that is when no cottage is going up any more. */
    function progress() {
      const waits = s.sites.map(wait), last = Math.max(0, ...waits.filter((_, i) => isCottage(s.sites[i]))), room = s.sites.length < SITES ? 0 : Math.min(...waits.filter(w => w !== last));
      const goal = (list, time) => Math.max(...list.map(h => due(h) + pace(h) * time / HABITS[h].day)), cottage = goal(STEADY, last), other = goal(NAMES, room);
      return Object.fromEntries(NAMES.map(h => [h, { now: due(h) * HABITS[h].day, need: (STEADY.includes(h) ? cottage : other) * HABITS[h].day }]));
    }
    /// The same as how much more there will be of the habit it is built for. Breaks and captures are too few to count down by.
    function left(id) {
      const site = s.sites.find(o => o.id === id); if (!site) return '';
      const { by } = note(site), h = has(HABITS, by) && by !== 'resting' && by !== 'capturing' ? by : 'working'; return say('{0} {1} 더', say(HABITS[h].title), amount(h, wait(site) * pace(h)));
    }
    /// Why it is there, in words.
    function story(id) {
      const now = s.sites.find(o => o.id === id), w = now ? note(now) : s.why[id]; if (!w) return say('이유를 적어 두기 전에 지은 건물이에요.');
      const parts = Object.entries(w.mix || {}).map(([h, n]) => `${say(HABITS[h].title)} ${amount(h, n)}`).join(' · '), left = now && amount('working', wait(now));
      const { design: d } = T.items.get(id); return [bought(d) && say(SHOP[d.form].tale), cause(w, now), !now ? parts && say('짓는 데 {0}이 들었어요', parts) : parts ? say('지금까지 {0}이 들었고, 지금처럼 일하면 {1}쯤 뒤에 완성돼요', parts, left) : say('지금처럼 일하면 {0}쯤 뒤에 완성돼요', left)].filter(Boolean).map(line => say('{0}.', line)).join('\n');
    }
    let said = [];
    function finish(site) {
      const it = T.items.get(site.id), why = s.why[it.id] = { ...note(site), nth: ++s.done, ...(s.day && { day: s.day.day }) }; T.build(it, 1); s.sites = s.sites.filter(o => o !== site); if (s.day) s.day.built++;
      if (undone.length && undone[undone.length - 1][0].id === it.id) undone.pop();
      s.coins[it.id] = it.design.sort === 'house' ? 1 : 3; const [last, next] = Object.keys(s.coins); // the oldest hands its own on, so none is ever lost
      if (Object.keys(s.coins).length > MARKS) { s.coins[next] += s.coins[last]; delete s.coins[last]; }
      said.push({ text: say('{0} 완성!', nameOf(it.design)), id: it.id, why: cause(why) });
    }
    /* Everything that is done goes to all that is going up, most to the one begun first (3 : 2 : 1), so that they are
     * finished one after another. Past half of what a building takes, one habit alone counts half, so that a mixture is
     * worth the most. */
    const share = (i, n = s.sites.length) => 2 * (n - i) / (n * (n + 1));
    function gain(habit, n, guess) {
      let left = n * HABITS[habit].worth; s.taste[habit] = (s.taste[habit] || 0) + left;
      while (left > 1e-9) {
        while (s.sites.length < SITES && (!s.sites.length || due(furthest(NAMES)) > 0) && begin()); // no second one without a reason
        if (!s.sites.length) return;
        for (const [site, some] of s.sites.map((o, i) => [o, left * share(i)])) {
          const own = site.mix[habit] || 0, full = Math.min(some, Math.max(0, site.need / 2 - own)), want = site.need - site.got;
          const use = full >= want ? want : Math.min(some, full + (want - full) * 2), adds = use <= full ? use : full + (use - full) / 2;
          site.mix[habit] = own + use; site.got += adds; left -= use; if (guess) site.guess = true;
          if (site.got >= site.need - 1e-6) finish(site); else T.build(T.items.get(site.id), site.got / site.need);
        }
      }
    }
    const today = day => { if (!s.day || s.day.day !== day) s.day = { day, away: 0, built: 0, habits: {} }; return s.day; };
    const news = () => { const out = said; said = []; return out; };

    const V = {
      seed, key: s.key, left,
      get sites() { return s.sites.map(o => T.items.get(o.id)); }, get done() { return s.done; }, get coins() { return s.coins; },
      /* What was done since the last time: `habits` as { typing: seconds, copying: times, … }, `idle` the seconds since the last
       * touch, `away` seconds nobody was there. `now` is in seconds and `day` a number that changes at midnight. `guess` says that
       * only the time is known and the rest of `habits` is what is usual in it. */
      record({ habits = {}, guess = false, away = 0, idle = 0, now, day }) {
        const d = today(day), work = habits.working || 0;
        if (work > 0) {
          const began = now - Math.max(work, idle);
          if (s.seen !== null && began - s.seen >= PAUSE && s.stretch >= STRETCH) { s.stretch = 0; d.habits.resting = (d.habits.resting || 0) + 1; gain('resting', 1); }
          s.seen = now - idle; s.stretch += work;
        }
        d.away += away;
        for (const h of NAMES) if (h !== 'resting' && number(habits[h], 1e-9, 1e6)) { d.habits[h] = (d.habits[h] || 0) + habits[h]; gain(h, habits[h], guess); }
        return news();
      },
      /* A capture gives a house going up its looks, or the next one when all are too far along. Answers with where its
       * picture should land and a number to correct it by once its text has been read. */
      capture(look) {
        const shot = ++s.shots, style = { kind: look.kind, size: look.size, look: look.look, seed: rng((seed * 31 + shot * 7919) >>> 0).int(1, 1e6), shot };
        if (!s.sites.length) begin(true);
        const site = s.sites.find(o => { const d = T.items.get(o.id).design; return d.sort === 'house' && !d.shot && o.got < o.need / 2; }), now = !!site;
        if (now) { reshape(T.items.get(site.id), style); site.by = 'shot'; delete site.n; } else { s.orders.push(style); s.orders = s.orders.slice(-3); }
        return { shot, id: (site || s.sites[0] || { id: 0 }).id, now, name: nameOf({ sort: 'house', ...style }) };
      },
      settle(shot, { kind, size, look }) {
        const it = V.sites.find(it => it.design.shot === shot), k = s.orders.findIndex(o => o.shot === shot);
        if (k >= 0) { Object.assign(s.orders[k], { kind, size, look }); return true; }
        if (!it) return false;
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
      gift() { if (s.done || s.sites.length) return []; const site = begin(true); site.by = 'gift'; delete site.n; finish(site); return news(); },

      // --- editing. Every change can be taken back, latest first, as long as its ground is still free.
      select(id) { const it = T.items.get(id); return it ? { id, name: nameOf(it.design), sort: it.design.sort === 'house' ? '' : say(SORT[it.design.sort]), fixed: it.fixed, coins: s.coins[id] || 0, bought: bought(it.design), building: s.sites.some(o => o.id === id), story: it.fixed ? '' : story(id), x: it.X + it.W / 2, y: it.Y + it.D / 2 } : null; },
      /// Four other looks for a building.
      offers(id) {
        const it = T.items.get(id); if (!it || it.fixed || bought(it.design)) return [];
        const d = it.design, q = rng((seed + id * 7919 + ++s.asked * 104729) >>> 0), any = list => list.splice(q.int(0, list.length - 1), 1)[0];
        const pool = d.sort === 'house' ? kinds.slice() : Object.keys(root.Places.MAKE[d.sort].forms).filter(f => f !== d.form);
        return [0, 1, 2, 3].map(() => { const one = any(pool), seed = q.int(1, 1e6); return d.sort === 'house' ? { sort: 'house', w: d.w, d: it.d, kind: one, size: q.pick(sizes), seed } : { sort: d.sort, form: one, seed: seed % 9999 + 1 }; }).map(d => ({ design: d, name: nameOf(d) }));
      },
      reshape(id, d) { const it = T.items.get(id); if (!it || it.fixed) return false; sound(d); const [w, deep] = Q.plot(d); if (w > it.w || deep > it.d) return false; remember(it); T.replace(it, d, it.X, it.Y, it.k); return true; },
      /* The spot nearest to where the middle of a building was let go, within a few steps. `what` is its number, or the form of
       * something in store. `free` is false when there is none. What was bought may also stand on streets and on what is built
       * there when no other ground is so near: `falls` are the buildings that would make way, and `note` says so. */
      spot(what, x, y, k) {
        const it = typeof what === 'string' ? stored(what) : T.items.get(what); if (!it) return null;
        k = k === undefined ? it.k : k; const W = k & 1 ? it.d : it.w, D = k & 1 ? it.w : it.d, X = Math.round(x - W / 2), Y = Math.round(y - D / 2); let to, under = [];
        for (const [street, full] of bought(it.design) ? [[false, false], [false, true], [true, true]] : [[false, false]])
          if ((to = NEAR.find(([a, b]) => (under = T.below(X + a, Y + b, W, D, it.id, street)) && (full || !under.length)))) break;
        const kept = to ? under.filter(o => bought(o.design)) : [], lost = to ? under.length - kept.length : 0;
        const note = to ? [lost && say('여기에 지으면 건물 {0}채가 무너져요.', lost), kept.length && say('보관함으로 돌아가는 건물: {0}.', kept.map(o => nameOf(o.design)).join(say(', ')))].filter(Boolean).join(' ')
          : bought(it.design) ? say('광장, 땅 밖, 짓고 있는 건물 위에는 놓을 수 없어요.') : say('그 자리에는 놓을 수 없어요. 빈 땅으로 끌어 주세요.');
        return { ...(it.id ? { id: it.id } : { form: what }), X: X + (to ? to[0] : 0), Y: Y + (to ? to[1] : 0), W, D, k, free: !!to, falls: to ? under.map(o => o.id) : [], note };
      },
      move(id, { X, Y, k }) {
        const it = T.items.get(id), under = it && !it.fixed && way(it, X, Y, k); if (!under) return false;
        remember(it, ...under); under.forEach(clear); const now = T.replace(it, exact(it), X, Y, k); if (bought(now.design)) T.reach(now); return true;
      },
      turn(id) {
        const it = T.items.get(id); if (!it || it.fixed) return false;
        if (bought(it.design)) return V.move(id, { X: it.X, Y: it.Y, k: it.k + 1 & 3 }); // all of them are as wide as they are deep
        const x = it.X + it.W / 2, y = it.Y + it.D / 2; for (const k of [it.k + 1 & 3, it.k + 2 & 3]) { const to = V.spot(id, x, y, k); if (to.free) return V.move(id, to); }
        return false;
      },
      remove(id) { const it = T.items.get(id); if (!it || it.fixed || s.sites.some(o => o.id === id)) return false; V.collect(id); remember(it); T.remove(it); return true; },
      undo() {
        const [was, ...fell] = undone.pop() || []; if (!was) return false;
        const it = T.items.get(was.id), back = o => { const [w, d] = Q.plot(o.d), under = way({ id: o.id, design: o.d, w, d }, o.X, o.Y, o.k); return !!under && !under.length; };
        if (was.d ? !back(was) : !it) return false;
        if (!was.d) T.remove(it); else if (it) T.replace(it, was.d, was.X, was.Y, was.k); else T.put(was.d, was.X, was.Y, was.k, was.id);
        for (const o of fell) if (back(o)) T.put(o.d, o.X, o.Y, o.k, o.id); return was.id;
      },

      // --- coins, and what they are for
      /// Takes the coins lying on a building, or on all of them. Answers with how many there were.
      collect(id) { let n = 0; for (const from of id === undefined ? Object.keys(s.coins) : [id]) if (has(s.coins, String(from))) { n += s.coins[from]; delete s.coins[from]; } s.purse += n; return n; },
      design: form => ({ sort: SOLD[form], form, seed: seed % 9999 + 1 }),
      /// `here` stands in the town; `owned` was paid for once, and is in store while it does not stand anywhere.
      shop() { const here = new Set([...T.items.values()].map(it => it.design.form)); return Object.entries(SHOP).map(([form, it]) => ({ form, ...it, name: say(it.name), tale: say(it.tale), here: here.has(form), owned: s.owned.includes(form), short: Math.max(0, it.price - s.purse) })); },
      /// Pays for one and puts it in store.
      buy(form) { const ware = V.shop().find(w => w.form === form); if (!ware || ware.owned || ware.short) return false; s.purse -= ware.price; s.owned.push(form); return true; },
      /// Puts up something from the store, on top of whatever is there. Answers with its number, or 0 when it can't be.
      place(form, { X, Y, k }) {
        const it = stored(form), under = it && way(it, X, Y, k); if (!under) return 0;
        const id = s.ids + 1; remember({ id }, ...under); under.forEach(clear); s.ids = id; s.why[id] = { by: 'bought', nth: s.done, ...(s.day && { day: s.day.day }) };
        T.reach(T.put(it.design, X, Y, k, id)); return id;
      },

      // --- what others may know and keep
      state(day) {
        const d = s.day && (day === undefined || s.day.day === day) ? s.day : { away: 0, built: 0, habits: {} };
        let homes = 0, big = 0; for (const b of T.items.values()) if (b.part === 1 && !b.fixed) b.design.sort === 'house' ? homes++ : big++;
        // The next one begins when the first of these is done.
        const wait = s.sites.map((o, i) => (o.need - o.got) / share(i)), first = s.sites.length < SITES ? null : s.sites[wait.indexOf(Math.min(...wait))], cottage = lacking(s.sites.filter(o => o !== first));
        const lead = furthest(cottage ? STEADY : NAMES), most = Math.max(...NAMES.map(due)), kind = say(HOUSE[HABITS[lead].kind]);
        return {
          done: s.done, homes, big, people: homes * 2, rings: s.rings, purse: s.purse, coins: Object.values(s.coins).reduce((a, b) => a + b, 0), undo: undone.length, today: { ...d, ripe: Math.min(1, (d.habits.working || 0) / FULL_DAY) },
          sites: s.sites.map(o => ({ id: o.id, name: nameOf(T.items.get(o.id).design), part: o.got / o.need, left: left(o.id) })),
          // What the next house will be as things are, and how far each habit is on the way to deciding it.
          next: !cottage && s.orders.length ? say('캡처한 화면을 닮은 집') : !most ? '' : s.sites.some(o => o.guess) ? kind : say('{0} · {1} 차례', kind, say(HABITS[lead].title)),
          progress: progress()
        };
      },
      /// Every finished building and why it is there, the latest first. Those from before the days were kept have none.
      history() {
        const nth = it => (s.why[it.id] || {}).nth || 0;
        return [...T.items.values()].filter(it => it.part === 1 && !it.fixed).sort((a, b) => nth(b) - nth(a) || b.id - a.id).map(it => ({ id: it.id, name: nameOf(it.design), day: (s.why[it.id] || {}).day, story: story(it.id) }));
      },
      save() { keep(); return JSON.stringify(s); }
    };
    // A capture's own looks on the same lot; a deeper house than fits keeps to the lot.
    function reshape(it, style) { T.build(T.replace(it, { ...exact(it), ...style }, it.X, it.Y, it.k), it.part); }
    // The design as it stands: a house given a deeper lot than it uses must not grow into it when it moves.
    const exact = it => it.design.sort === 'house' ? { ...it.design, d: it.d } : it.design;
    /// Keeps how a building was, or that there was none yet, and what is about to make way for it.
    const remember = (...all) => { undone.push(all.map(it => it.design ? { id: it.id, d: exact(it), X: it.X, Y: it.Y, k: it.k } : { id: it.id })); if (undone.length > 30) undone.shift(); };
    const bought = d => Q.SOLD.includes(d.sort);
    /// Something that was paid for and stands nowhere, or null.
    const stored = form => { if (!s.owned.includes(form) || [...T.items.values()].some(it => it.design.form === form)) return null; const design = V.design(form), [w, d] = Q.plot(design); return { design, w, d, k: 0 }; };
    /// What makes way for a building that is set down there, or null when it can't be: nothing falls but for what was bought.
    const way = (it, X, Y, k) => { const all = T.below(X, Y, k & 1 ? it.d : it.w, k & 1 ? it.w : it.d, it.id, bought(it.design)); return all && (!all.length || bought(it.design)) ? all : null; };
    const clear = it => { V.collect(it.id); T.remove(it); };

    lay();
    if (!T.items.size) {
      T.heart(++s.ids);
      if (was) { // the houses of the old town find new ground in the order they were built
        s.orders = former(was);
        for (let n = 0; s.orders.length && n < 1000; n++) { const site = begin(false); if (!site) break; const it = T.items.get(site.id); T.build(it, 1); s.why[it.id] = { by: it.design.sort === 'house' ? 'moved' : site.by }; s.sites = []; s.done++; }
        s.orders = []; said = [];
      }
      T.log.length = 0;
    }
    return V;
  }
  const NEAR = Array.from({ length: 121 }, (_, i) => [i % 11 - 5, Math.floor(i / 11) - 5]).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

  /// What somebody who does much of this sees more of, for the day's journal.
  const leads = h => `${say(SORT[HABITS[h].sort])} · ${say(HOUSE[HABITS[h].kind])}`;
  root.Village = { open, usual, HABITS, NAMES, SHOP, SHELVES, leads, nameOf, need };
})(this);
