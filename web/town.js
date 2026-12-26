/* The town's rules for every computer that isn't a Mac: mac/Sources/SproutTown (Town, Journal, Helper, Territory,
 * Scenery and the input of PixelEngine.frame) line for line. Change both together; parity.json, recorded by the Swift
 * tests and replayed by test.mjs, fails when they part ways.
 *
 * A town is the very object the Mac saves, with every date in seconds since 2001 as in that file, so towns move between
 * the two as they are. Only `perKind` (counts by kind) and `bytes` (the key) are kept in a handier form.
 * What needs the Mac is left out: captures, the clipboard, the Trash, what the hands do. Towns that had them keep all they
 * built, and go on taking after their user. */
(function (root) {
  'use strict';
  const Engine = root.SproutEngine;
  const EPOCH = 978307200; // 2001-01-01 in Unix time
  const unix = date => date == null ? null : date + EPOCH;
  const LIMIT = 100, LOTS = 114;

  const KINDS = {
    cottage: ['cottage', '굴뚝집'], workshop: ['smithy', '조립 공방'], warehouse: ['store', '물류창고'], designOffice: ['clock', '설계 사무소'],
    cinema: ['photo', '영화관'], recordShop: ['clock', '음반점'], bookstore: ['book', '서점'], postOffice: ['book', '우체국'],
    photoStudio: ['photo', '사진관'], generalStore: ['store', '잡화점'],
  };
  const art = kind => KINDS[kind][0];
  const TIERS = ['S', 'M', 'L'];
  const TAGS = { buildError: '수리 공방', tutorial: '기술 서고', schedule: '약속 우체국', inventory: '하역장', expenses: '회계소', palette: '색유리 공방' };
  const LANDS = { valley: '들꽃 골짜기', river: '강 건너 나루', hill: '언덕 너머' };

  const Rules = {
    collapseDuration: 1.2, collapseSpacing: 0.30,
    workAlone: 300, breakReward: 3, pause: 300, streak: 1500, favorReward: 3, cottageCost: 5, shopCost: [8, 12, 16], feastCost: 30,
    favorThanks: 1, wishThanks: 2, feastThanks: 5, newcomerThanks: 15,
    wishes: 3, favors: 2, feastDuration: 1800, farewell: 5,
  };
  /// What a day at the computer is made of: the trade it brings and an ordinary day of it, by the number it is saved under.
  const HABITS = [['쓰기', 'workshop', 2400], ['누르기', 'designOffice', 2400], ['읽기', 'bookstore', 1800], ['보기', 'cinema', 10800], ['옮기기', 'warehouse', 30], ['오가기', 'postOffice', 200]];
  const STAGES = [['꽃길', 10], ['깃발줄', 30], ['봇짐장수', 60], ['등불', 100]];

  // ---- the key and what grows out of it

  const K = [], H0 = [];
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) prime = false;
    if (!prime) continue;
    if (H0.length < 8) H0.push((n ** (1 / 2) % 1) * 2 ** 32 | 0);
    K.push((n ** (1 / 3) % 1) * 2 ** 32 | 0);
  }

  /// First four bytes of SHA-256(key + text). crypto.subtle only answers later, and the rules can't wait.
  function seed(key, text) {
    const words = new TextEncoder().encode(text), length = key.length + words.length;
    const data = new Uint8Array((length + 9 + 63) >> 6 << 6), view = new DataView(data.buffer), w = new Int32Array(64);
    data.set(key); data.set(words, key.length); data[length] = 128;
    view.setUint32(data.length - 4, length * 8);
    const h = H0.slice(), turn = (x, n) => x >>> n | x << 32 - n;
    for (let at = 0; at < data.length; at += 64) {
      for (let i = 0; i < 64; i++) {
        if (i < 16) { w[i] = view.getInt32(at + i * 4); continue; }
        const a = w[i - 15], b = w[i - 2];
        w[i] = w[i - 16] + w[i - 7] + (turn(a, 7) ^ turn(a, 18) ^ a >>> 3) + (turn(b, 17) ^ turn(b, 19) ^ b >>> 10);
      }
      let [a, b, c, d, e, f, g, k] = h;
      for (let i = 0; i < 64; i++) {
        const p = k + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
        const q = (turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + (a & b ^ a & c ^ b & c) | 0;
        k = g; g = f; f = e; e = d + p | 0; d = c; c = b; b = a; a = p + q | 0;
      }
      [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = h[i] + v | 0; });
    }
    return h[0] >>> 0;
  }

  // ---- buildings

  function makeDesign(key, serial, kind, tier, generation, attempt) {
    return { kind, tier, seed: seed(key, `${serial}|${kind}|${TIERS[tier]}|pixelgen-2` + (generation > 0 ? `|rebuild|${generation}|${attempt}` : '')) };
  }
  const designName = d => d.look && d.look.tag ? TAGS[d.look.tag] : KINDS[d.kind][1];
  const size = d => d.kind === 'cottage' && !d.look ? ['S', 'S', 'M', 'M', 'L'][d.seed % 5] : TIERS[d.tier];
  const landOf = b => b.region || 'valley';
  const canDemolish = b => b.done && b.demolition == null && b.mergedInto == null;
  const duration = b => b.isStarter ? 7.2 : b.design.kind === 'cottage' ? 60 : [180, 240, 300][b.design.tier];
  const footprint = b => b.draft ? b.draft.design : b.design;

  function arrivals(built) {
    return [6, 12, 18, 24].includes(built) || built > 24 && (built - 24) % 48 === 0 ? 1 + Math.floor(built / 192) : 0;
  }
  const slots = town => 1 + Math.floor((town.population - 1) / 4);

  // ---- the town and its clock

  function create(key, now) {
    return { bytes: key, accepted: 0, perKind: {}, buildings: [], built: 0, population: 1, clock: now };
  }

  const materials = town => town.stock ?? (town.journal ? town.journal.materials : 0);
  const speed = town => town.selectedSpeed ?? 1;
  const land = town => town.selectedLand || 'valley';
  const monuments = town => town.landmarks || [];

  function tick(town, wall) {
    const previous = town.wallClock ?? town.clock;
    advance(town, town.clock + Math.max(0, wall - previous) * speed(town));
    town.wallClock = Math.max(previous, wall);
  }

  function setSpeed(town, rate, wall) {
    tick(town, wall);
    town.selectedSpeed = rate;
  }

  /// Most recent occupant at each original address.
  function lots(town) {
    const result = [];
    for (const b of town.buildings) result[b.lot] = b;
    return result;
  }

  function availableLots(town) {
    const current = lots(town), here = land(town);
    return {
      free: current.filter(b => {
        if (landOf(b) !== here) return false;
        const date = b.demolition ?? (b.mergedInto == null ? null : monuments(town).find(m => m.serial === b.mergedInto)?.demolition);
        return date != null && town.clock - date >= Rules.collapseDuration;
      }),
      next: current.length,
    };
  }

  /// Reservations count at once. A collapsed building frees its slot once its lot can be reused.
  function occupied(town) {
    const here = land(town), present = date => date == null || town.clock - date < Rules.collapseDuration;
    return town.buildings.filter(b => landOf(b) === here && b.mergedInto == null && present(b.demolition)).length
      + monuments(town).filter(m => m.land === here && present(m.demolition)).length;
  }

  function vacancies(town) {
    const here = land(town), addresses = town.buildings.filter(b => landOf(b) === here && b.generation == null).length;
    return Math.max(0, Math.min(LIMIT - occupied(town), availableLots(town).free.length + Math.max(0, LOTS - addresses)));
  }

  /// A rebuilt lot never repeats a design that stood on it before.
  function newDesign(town, serial, kind, tier, generation, lot) {
    let design = makeDesign(town.bytes, serial, kind, tier, generation, 0);
    if (generation <= 0) return design;
    const history = town.buildings.filter(b => b.lot === lot && b.serial !== serial).map(b => b.design.seed);
    for (let attempt = 1; history.includes(design.seed); attempt++) design = makeDesign(town.bytes, serial, kind, tier, generation, attempt);
    return design;
  }

  function order(town, kind, tier, delivery = 0, starter = false) {
    freezeLegacyBuildings(town);
    const { free, next } = availableLots(town);
    const serial = town.buildings.length + 1, previous = free[0], lot = previous ? previous.lot : next;
    const generation = previous ? (previous.generation ?? 0) + 1 : 0;
    const b = { serial, design: newDesign(town, serial, kind, tier, generation, lot), lot, ordered: town.clock + delivery, done: false,
      region: previous ? landOf(previous) : land(town) };
    if (generation) b.generation = generation;
    if (starter) b.isStarter = true;
    town.buildings.push(b);
  }

  // An older town did not record its historical context: keep the row it showed before its first edit.
  function freezeLegacyBuildings(town) {
    if (town.streetsFrozen) return;
    town.streetsFrozen = true;
    for (const b of town.buildings.slice(0, scheduled(town))) {
      if (b.done && !b.street) b.street = { through: town.buildings.length, time: town.clock };
    }
  }

  /// How many buildings have been assigned. Work is assigned in serial order.
  function scheduled(town) {
    let low = 0, high = town.buildings.length;
    while (low < high) {
      const mid = low + high >> 1;
      if (town.buildings[mid].start == null) high = mid; else low = mid + 1;
    }
    return low;
  }

  /// Buildings under construction, in serial order.
  function workers(town) {
    const result = [];
    let i = scheduled(town), active = i - town.built;
    while (--i >= 0 && result.length < active) if (!town.buildings[i].done) result.push(town.buildings[i]);
    return result.reverse();
  }

  function startQueued(town, t) {
    let i = scheduled(town);
    const count = slots(town);
    if (i >= town.buildings.length || i - town.built >= count) return;
    const busy = new Set(workers(town).filter(b => b.worker != null).map(b => b.worker));
    for (; busy.size < count && i < town.buildings.length; i++) {
      let worker = 0;
      while (busy.has(worker)) worker++;
      if (worker >= town.population) break;
      busy.add(worker);
      const b = town.buildings[i];
      b.start = Math.max(t, b.ordered);
      b.end = b.start + duration(b);
      b.street = { through: town.buildings.length, time: b.start };
      b.worker = worker;
    }
  }

  /// Replays completions in time order. A clock that moved backwards never rewinds progress.
  function advance(town, now) {
    freezeLegacyBuildings(town);
    if (town.population >= 3 && !town.landmarks) develop(town, town.clock);
    startQueued(town, town.clock);
    for (;;) {
      const active = workers(town), merge = monuments(town).at(-1)?.end;
      let t = Infinity;
      for (const b of active) if (b.end != null) t = Math.min(t, b.end);
      if (merge > town.clock) t = Math.min(t, merge);
      if (!(t <= now) || t === Infinity) break;
      for (const b of active) {
        if (b.end !== t) continue;
        b.done = true;
        b.street ||= { through: town.buildings.length, time: t };
        town.built += 1;
        town.population += arrivals(town.built);
      }
      town.clock = Math.max(town.clock, t);
      develop(town, town.clock);
      startQueued(town, t);
    }
    town.clock = Math.max(town.clock, now);
    restock(town);
  }

  /// Only a completed building can be retired. Lifetime completions, residents and materials never rewind.
  function demolish(town, serial, now) {
    advance(town, now);
    const last = Math.max(...town.buildings.concat(monuments(town)).map(b => b.demolition ?? -Infinity));
    const time = Math.max(town.clock, last + Rules.collapseSpacing), here = land(town);
    const it = serial < 0 ? monuments(town).find(m => m.serial === serial && m.land === here && m.end <= town.clock && m.demolition == null)
      : town.buildings.find(b => b.serial === serial && landOf(b) === here && canDemolish(b));
    if (!it) return false;
    it.demolition = time;
    return true;
  }

  // ---- the day

  /// Days since 1970-01-01 in the local time zone.
  function daySerial(wall) {
    const d = new Date((wall + EPOCH) * 1000);
    return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
  }

  /// Opens today's journal. Returns whether a new day began.
  function record(town, wall) {
    const day = daySerial(wall);
    if (town.journal && town.journal.day === day) return false;
    town.stock = materials(town);
    town.journal = { day, seconds: 0, trash: 0, materials: 0, switches: 0, rest: 0, captures: 0 };
    return true;
  }

  /// `elapsed` seconds with the town in sight, up to now. A browser knows nothing else of the day, so they are worth more here.
  /// `idle` since the last touch: the first minutes away still count, but the break began with them.
  function work(town, elapsed, wall, idle = 0) {
    record(town, wall);
    const d = new Date((wall + EPOCH) * 1000), midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()) / 1000 - EPOCH;
    const worked = Math.min(Math.max(0, elapsed), wall - midnight), h = town.helper ||= newHelper(town.clock + 60);
    town.journal.seconds += worked;
    if (h.seen != null && wall - Math.max(worked, idle) - h.seen >= Rules.pause && (h.streak ?? 0) >= Rules.streak) {
      h.streak = 0;
      town.journal.breaks = (town.journal.breaks ?? 0) + 1;
      gather(town, Rules.breakReward);
    }
    h.seen = wall - idle;
    h.streak = (h.streak ?? 0) + worked;
    gather(town, worked / Rules.workAlone);
  }

  /// Materials come whole; the part of the next one is kept.
  function gather(town, share) {
    const h = town.helper ||= newHelper(town.clock + 60), all = (h.spare ?? 0) + share, whole = Math.floor(all);
    h.spare = all - whole;
    town.stock = materials(town) + whole;
    town.journal.gathered = (town.journal.gathered ?? 0) + whole;
  }

  /// Finished cottages, one resident each. Shops and landmarks house no one.
  const homes = town => town.buildings.filter(b => canDemolish(b) && b.design.kind === 'cottage').length;
  const shortage = town => Math.max(0, town.population - homes(town));

  // ---- the helper

  const newHelper = nextFavor => ({ wishes: [], favors: [], thanks: 0, nextFavor, issued: 0 });
  const stage = helper => STAGES.filter(([, thanks]) => helper.thanks >= thanks).length;
  const cost = wish => !wish.kind ? Rules.feastCost : wish.kind === 'cottage' ? Rules.cottageCost : Rules.shopCost[wish.tier];
  const feasting = town => town.helper?.feast != null && town.clock - town.helper.feast < Rules.feastDuration;

  /// The wish the materials are being saved for: the first that has room.
  function current(town) {
    const room = vacancies(town) > 0;
    return town.helper?.wishes.find(w => !w.kind || room);
  }

  /// What gathers by itself is spent by itself: the residents see to the wish in turn once there is enough for it. One building
  /// or feast at a time; whoever shows the town calls this after every tick until null.
  function grow(town, delivery = () => 0) {
    if (!town.helper?.wishes.some(w => materials(town) >= cost(w))) return null;
    const wish = current(town), h = town.helper;
    if (!wish || materials(town) < cost(wish)) return null;
    h.wishes = h.wishes.filter(w => w !== wish);
    town.stock = materials(town) - cost(wish);
    const reply = { text: `${residentName(town, wish.resident)}: 잔치다! 모두 광장으로 모여요.`, materials: -cost(wish) };
    if (wish.kind) {
      order(town, wish.kind, wish.tier, delivery(wish.kind));
      reply.text = `${residentName(town, wish.resident)}: 고마워요! 바로 지으러 갈게요.`;
      reply.building = town.buildings.length - 1;
      town.buildings[reply.building].patron = wish.resident;
      if (wish.kind !== 'cottage') town.perKind[wish.kind] = (town.perKind[wish.kind] ?? 0) + 1;
    } else h.feast = town.clock;
    reply.text += thank(town, wish.kind ? Rules.wishThanks : Rules.feastThanks);
    startQueued(town, town.clock);
    restock(town);
    return reply;
  }

  /// The one way in for the user's help: ['prefer' | 'pass' | 'tend', id]. null when it no longer applies: already done, or no
  /// room. The caller has already ticked the town.
  function help(town, [what, id], wall) {
    const h = town.helper, wish = h?.wishes.find(w => w.id === id), favor = h?.favors.find(f => f.id === id && f.helped == null);
    let reply = null;
    if (what === 'prefer' && wish && (!wish.kind || vacancies(town) > 0)) {
      h.wishes = [wish, ...h.wishes.filter(w => w !== wish)];
      reply = { text: `${residentName(town, wish.resident)}의 부탁부터 들어줄게요.`, materials: 0 };
    }
    if (what === 'pass' && wish) {
      h.wishes = h.wishes.filter(w => w !== wish);
      reply = { text: '괜찮아요. 다른 이웃의 부탁을 들어 볼게요.', materials: 0 };
    }
    if (what === 'tend' && favor) {
      favor.helped = town.clock;
      h.nextFavor = Math.max(h.nextFavor, town.clock + 600);
      record(town, wall);
      town.journal.helped = (town.journal.helped ?? 0) + 1;
      gather(town, Rules.favorReward);
      reply = { text: FAVORS[favor.kind][1] + thank(town, Rules.favorThanks), materials: Rules.favorReward };
    }
    restock(town);
    return reply;
  }

  /// Returns what else to tell about it.
  function thank(town, count) {
    const h = town.helper, before = Math.floor(h.thanks / Rules.newcomerThanks);
    h.thanks += count;
    h.lastThanks = town.clock;
    const came = Math.floor(h.thanks / Rules.newcomerThanks) - before;
    if (!came) return '';
    town.population += came;
    develop(town, town.clock);
    startQueued(town, town.clock);
    return ' 소문을 듣고 새 이웃이 이사 왔어요.';
  }

  /// Residents keep three wishes up, and now and then something goes wrong outside the town.
  function restock(town) {
    if (town.built <= 0) return;
    const h = town.helper ||= newHelper(town.clock + 60);
    while (h.wishes.length < Rules.wishes) h.wishes.push(nextWish(town));
    // A full town can still feast.
    if (h.wishes.every(w => w.kind) && vacancies(town) === 0) h.wishes[Rules.wishes - 1] = feastWish(town);
    if (h.favors.some(f => f.helped != null)) h.favors = h.favors.filter(f => f.helped == null || town.clock - f.helped <= Rules.farewell);
    while (town.clock >= h.nextFavor && h.favors.filter(f => f.helped == null).length < Rules.favors) {
      const free = Object.keys(FAVORS).filter(kind => !h.favors.some(f => f.kind === kind)), id = h.issued += 1;
      h.favors.push({ id, kind: free[pick(town, id, 1) % free.length] });
      h.nextFavor += 1500 + pick(town, id, 2) % 1200;
    }
  }

  function feastWish(town) {
    const id = town.helper.issued += 1;
    return { id, resident: pick(town, id, 3) % town.population, tier: 0 };
  }

  function nextWish(town) {
    const h = town.helper, id = h.issued += 1, wished = h.wishes, first = pick(town, id, 3), wants = kind => wished.some(w => w.kind === kind);
    let resident = 0;
    for (let i = 0; i < town.population; i++) {
      const r = (first + i) % town.population;
      if (!wished.some(w => w.resident === r)) { resident = r; break; }
    }
    if (stage(h) > 0 && pick(town, id, 4) % 7 === 0 && wished.every(w => w.kind)) return { id, resident, tier: 0 };
    if (shortage(town) > 0 && (!wants('cottage') || pick(town, id, 5) % 4 === 0)) return { id, resident, kind: 'cottage', tier: 0 };
    // Trades share the town as the user's day is shared. Before much is known of it, the ones the town has least of come up.
    const standing = {};
    for (const b of town.buildings) if (b.demolition == null && b.mergedInto == null) standing[b.design.kind] = (standing[b.design.kind] ?? 0) + 1;
    const [{ kind }] = HABITS.map(([, kind], i) => ({ kind, claim: (days(h, i) + 1) / ((standing[kind] ?? 0) + 1), chance: pick(town, id, 6, kind) % 1000 }))
      .filter(x => !wants(x.kind)).sort((a, b) => b.claim - a.claim || a.chance - b.chance || (a.kind < b.kind ? -1 : 1));
    return { id, resident, kind, tier: pick(town, id, 7) % 3 };
  }

  /// How many ordinary days' worth of a habit the town has seen.
  const days = (h, i) => (h.habits?.[i] ?? 0) / HABITS[i][2];

  const pick = (town, id, salt, word = '') => seed(town.bytes, `helper/${id}/${salt}/${word}`);

  const NAMES = ['가온', '나래', '다솜', '라온', '마루', '보리', '새봄', '아라', '이든', '하늘', '가람', '누리', '도담', '로아', '미르', '별하',
    '소담', '아람', '예솔', '해솔', '겨울', '노을', '도란', '루다', '바다', '빛찬', '솔이', '아토', '은결', '한결'];
  const residentName = (town, resident) => NAMES[(resident + (town.bytes[0] ?? 0)) % NAMES.length];

  const FAVORS = {
    sheep: ['양 한 마리가 울타리 밖에 있어요', '양을 목장에 데려다줬어요.'],
    log: ['쓰러진 나무가 흙길을 막았어요', '나무를 치우고 목재로 챙겼어요.'],
    cart: ['수레바퀴가 빠졌어요', '바퀴를 끼웠어요. 수레꾼이 자재를 나눠 줬어요.'],
    kitten: ['고양이가 다리 난간에서 못 내려와요', '고양이가 무사히 내려왔어요.'],
  };
  const WORDS = {
    workshop: '공방에서 무언가 만들고 싶어요', warehouse: '물류창고가 있으면 든든하겠어요', designOffice: '설계 사무소를 열고 싶어요',
    cinema: '영화관에서 이야기를 보고 싶어요', bookstore: '서점에서 책을 읽고 싶어요', postOffice: '우체국에서 편지를 부치고 싶어요',
  };
  function words(wish) {
    if (!wish.kind) return '다 함께 잔치를 열고 싶어요';
    if (wish.kind === 'cottage') return '이웃이 살 굴뚝집이 필요해요';
    return ['아담한 ', '', '커다란 '][wish.tier] + (WORDS[wish.kind] || KINDS[wish.kind][1] + '이 있으면 좋겠어요');
  }

  /// The town's side of the game in words and numbers, in the order a screen shows it.
  function board(town) {
    const h = town.helper || newHelper(town.clock), full = vacancies(town) === 0, most = Math.max(...HABITS.map((_, i) => days(h, i))), next = STAGES.find(([, thanks]) => h.thanks < thanks);
    return {
      materials: materials(town), thanks: h.thanks,
      wishes: h.wishes.map(wish => ({
        id: wish.id, who: residentName(town, wish.resident), text: words(wish), cost: cost(wish),
        crowded: !!wish.kind && full,
      })),
      current: h.wishes.find(w => !w.kind || !full)?.id ?? null,
      habit: most > 0 ? HABITS[HABITS.findIndex((_, i) => days(h, i) === most)][0] : null,
      favors: h.favors.filter(f => f.helped == null).map(f => ({ id: f.id, text: FAVORS[f.kind][0] })),
      next: next ? { name: next[0], thanks: next[1] - h.thanks } : null,
      feasting: feasting(town),
    };
  }

  // ---- landmarks and lands

  const LANDMARKS = {
    great: [3, '합벽 큰집', 0], manor: [5, '안뜰 저택', 1], chapel: [7, '교회당', 0], market: [10, '시장 회관', 0], guild: [14, '길드 회관', 0],
    townhall: [19, '시청', 1], keep: [25, '영주 성채', 1], cathedral: [32, '대성당', 2], castle: [44, '성', 2],
  };
  const PREFERENCES = {
    bookstore: ['cathedral', 'chapel', 'townhall', 'guild'], recordShop: ['cathedral', 'chapel', 'townhall', 'guild'],
    photoStudio: ['cathedral', 'guild', 'chapel', 'townhall'], cinema: ['castle', 'townhall', 'market', 'keep'],
    generalStore: ['castle', 'market', 'guild', 'keep'], warehouse: ['castle', 'market', 'guild', 'keep'],
    workshop: ['castle', 'keep', 'guild', 'market'], designOffice: ['castle', 'guild', 'townhall', 'keep'],
    postOffice: ['cathedral', 'townhall', 'market', 'chapel'],
  };
  const landmarkSize = type => TIERS[LANDMARKS[type][2]];
  const landmarkName = m => (m.identity ? KINDS[m.identity][1] + ' 거리의 ' : '') + LANDMARKS[m.type][1];

  function openLands(town) {
    const all = Object.keys(LANDS);
    if (town.preservedTravel != null) return town.preservedTravel ? all : ['valley'];
    if (land(town) !== 'valley' || town.buildings.some(b => landOf(b) !== 'valley')) return all;
    const bridge = (town.clearings || []).at(-1);
    return bridge && bridge.project === 'bridge' && bridge.start + 8 <= town.clock
      && monuments(town).some(m => LANDMARKS[m.type][2] >= 1 && m.end <= town.clock) ? all : ['valley'];
  }

  function select(town, next) {
    if (!openLands(town).includes(next)) return false;
    town.selectedLand = next;
    return true;
  }

  /// The trade most buildings were asked for; none when no trade holds 40% of them.
  function leadingKind(town) {
    let lead = null, sum = 0;
    for (const kind in KINDS) {
      const count = town.perKind[kind] ?? 0;
      sum += count;
      if (count > (lead ? town.perKind[lead] : 0)) lead = kind;
    }
    return lead && town.perKind[lead] * 5 >= sum * 2 ? lead : null;
  }

  // Public works run alongside the ordinary queue.
  function develop(town, t) {
    if (town.population < 3) return;
    town.landmarks ||= [];
    const all = town.landmarks;
    if (all.length && all.at(-1).end > t) return;
    const available = Object.keys(LANDMARKS).filter(type => LANDMARKS[type][0] <= town.population);
    const existing = all.filter(m => m.demolition == null);
    if (existing.length >= available.length) return;
    const identity = leadingKind(town), preferred = PREFERENCES[identity] || [], current = lots(town);
    const kinds = (preferred.length ? preferred.concat('manor', 'great') : available.slice().reverse()).filter(type => {
      if (!available.includes(type) || existing.some(m => m.type === type)) return false;
      // A demolition must not trigger a replacement elsewhere while only part of its lots has been rebuilt.
      const retired = all.findLast(m => m.type === type);
      return !retired || retired.consumed.every(serial => canDemolish(current[town.buildings[serial - 1].lot]));
    });
    if (!kinds.length) return;
    const here = land(town);
    for (const region of [here, ...openLands(town).filter(l => l !== here)]) {
      const site = mergeSite(town, region, kinds);
      if (!site) continue;
      const generation = all.filter(m => m.land === region && String(m.lines) === String(site.lines)).length;
      const serial = -(all.length + 1), artVersion = site.version ?? 'landmarks-1';
      const start = t + Rules.collapseDuration + (site.consumed.length - 1) * Rules.collapseSpacing;
      const m = { serial, type: site.type, seed: seed(town.bytes, `${serial}|${site.type}|${artVersion}` + (generation > 0 ? `|rebuild|${generation}` : '')),
        artVersion, land: region, lines: site.lines, x: site.x, consumed: site.consumed, ordered: t, start,
        end: start + [5.0, 6.5, 8.0][LANDMARKS[site.type][2]], generation };
      if (identity) m.identity = identity;
      for (const id of site.consumed) town.buildings[id - 1].mergedInto = serial;
      all.push(m);
      break;
    }
  }

  function mergeSite(town, region, kinds) {
    const plan = lanePlan(town, region), legacy = !plan, current = lots(town);
    const input = town.buildings.filter(b => landOf(b) === region && b.generation == null).slice(0, legacy ? 57 : LOTS).map((original, i) => {
      const now = current[original.lot], shape = footprint(original);
      return { kind: art(shape.kind), seed: shape.seed, size: size(shape), slot: plan ? plan.slots[i] : i,
        serial: now.serial, ready: canDemolish(now), cottage: now.design.kind === 'cottage' };
    });
    return JSON.parse(Engine.mergeSite(legacy, input, kinds.map(type => ({ type, size: landmarkSize(type) }))) ?? null);
  }

  /// Where the lots of one land stand in the lanes; null when an old town does not fit them and keeps its first streets.
  function lanePlan(town, region) {
    const first = [...town.buildings.keys()].filter(i => landOf(town.buildings[i]) === region && town.buildings[i].generation == null);
    const at = first.map(i => town.buildings[i].lot);
    if (at.length > LOTS) return null;
    const old = monuments(town).filter(m => m.land === region && m.artVersion === 'landmarks-1');
    if (!old.length) {
      // A house stands at the number of its order. Those past the last address take the ones that rebuilt lots left out.
      const taken = new Set(first);
      let spare = 0;
      return { slots: first.map(i => { if (i < LOTS) return i; while (taken.has(spare)) spare++; return spare++; }), moved: {}, far: [] };
    }
    const orders = new Map(at.map((lot, i) => [lot, i]));
    return JSON.parse(Engine.plan(orders.size, old.map(m => ({ serial: m.serial, type: m.type, size: landmarkSize(m.type), version: m.artVersion,
      lots: m.consumed.map(id => orders.get(town.buildings[id - 1].lot)).filter(i => i !== undefined) }))) ?? null);
  }

  // ---- the sky

  const smooth = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

  const M64 = (1n << 64n) - 1n;
  function hash(i, seed) {
    let h = BigInt(i) * 0x9E3779B97F4A7C15n & M64 ^ seed;
    h = (h ^ h >> 30n) * 0xBF58476D1CE4E5B9n & M64;
    h = (h ^ h >> 27n) * 0x94D049BB133111EBn & M64;
    return Number((h ^ h >> 31n) >> 11n) / 2 ** 53;
  }
  function noise(x, seed) {
    const i = Math.floor(x), u = smooth(x - i);
    return hash(i, seed) * (1 - u) + hash(i + 1, seed) * u;
  }

  const SEASONS = ['winter', 'spring', 'summer', 'autumn'];
  const GATE = { spring: 0.65, summer: 0.6, autumn: 0.66, winter: 0.59 };

  /// Season and weather of one moment over one town; null without seasons. `season` and `weather` are the user's choice.
  function climate(town, wall, { season = 'calendar', weather = 'auto' } = {}) {
    if (season === 'off') return null;
    let from = season, to = season, mix = 0;
    if (season === 'calendar') {
      const week = 7 * 86400, d = new Date((wall + EPOCH) * 1000), y = d.getFullYear(), m = d.getMonth() + 1, t = wall + EPOCH;
      const start = new Date(y, m - 1, 1) / 1000, end = new Date(y, m, 1) / 1000, of = month => SEASONS[Math.floor(month % 12 / 3)];
      from = to = of(m);
      if (m % 3 === 0 && t < start + week) { from = of(m - 1); mix = 0.5 + (t - start) / week / 2; }
      else if (m % 3 === 2 && t > end - week) { to = of(m + 1); mix = 0.5 - (end - t) / week / 2; }
    }
    const cold = from === to ? +(from === 'winter') : from === 'winter' ? 1 - mix : to === 'winter' ? mix : 0;
    const ground = 0.4 * smooth(cold), sky = { from, to, mix, rain: 0, snow: 0, cover: 0, wet: 0 };
    if (weather === 'clear') return { ...sky, cover: ground };
    if (weather === 'rain') return { ...sky, rain: 0.8, wet: 1, cover: ground / 2 };
    if (weather === 'snow') return { ...sky, snow: 0.7, cover: 0.8 };
    const threshold = GATE[from] * (1 - mix) + GATE[to] * mix, share = smooth((cold - 0.3) / 0.4), now = (wall + EPOCH) / 3600;
    const key = town.bytes.slice(0, 8).reduce((h, byte) => h << 8n | BigInt(byte), 0n), other = key ^ M64;
    const falling = hour => smooth((noise(hour / 9, key) * 0.72 + noise(hour / 2.6, other) * 0.28 - threshold) / 0.2);
    // What fell over the last hours, fading as it melts or dries.
    const fallen = (hours, step, fade) => {
      let sum = 0;
      for (let ago = step / 2; ago < hours; ago += step) sum += falling(now - ago) * Math.exp(-ago / fade);
      return sum;
    };
    sky.rain = falling(now) * (1 - share);
    sky.snow = falling(now) * share;
    sky.cover = Math.min(0.9, ground + fallen(72, 1, 30) * 0.055) * smooth(cold * 1.6);
    sky.wet = Math.min(1, fallen(10, 0.5, 2.5) * 0.32) * (1 - share);
    if (from === 'winter' && to === 'spring') sky.wet = Math.max(sky.wet, 2 * mix * (1 - mix));
    return sky;
  }

  /// Dusk from 18:00 to 06:00 local time.
  function isDusk(wall) {
    const hour = new Date((wall + EPOCH) * 1000).getHours();
    return hour >= 18 || hour < 6;
  }

  // ---- the picture

  /// The least canvas that shows the whole town, so a small one is seen from closer by.
  function canvas(town) {
    const plan = lanePlan(town, land(town));
    if (!plan) return [512, 320];
    const merged = lots(town).filter(b => landOf(b) === land(town)).map(b => b.mergedInto != null);
    const top = Math.max(0, ...plan.slots.filter((_, i) => !plan.far.includes(i) || !merged[i]));
    return top < 22 ? [500, 385] : top < 42 ? [600, 440] : [748, 484];
  }

  /// The scale that fits the town, and the logical canvas that covers `pw` × `ph` physical pixels. Macs only know whole
  /// scales. On the coarse screens of small laptops those would leave a tiny town on a canvas twice as costly to draw, so
  /// below 3 it goes by quarters. A few rows of the margin may fall off the edge for the sake of a larger scale.
  function fit(town, pw, ph) {
    const [w, h] = canvas(town), room = Math.min(pw / w, ph / h) + 0.08;
    const scale = room >= 3 ? Math.floor(room) : Math.max(1, Math.floor(room * 4) / 4);
    return { scale, width: Math.ceil(pw / scale), height: Math.ceil(ph / scale) };
  }

  let shown = null, addresses = new Map();

  /// One frame of palette numbers, good until the next call. `deliveries` are { start, count, target } with the index of a building.
  function frame(town, o) {
    const t = Math.max(o.now, town.clock), h = town.helper, here = land(town), all = monuments(town), planned = scheduled(town);
    const flight = b => (b.isStarter || b.patron != null || b.design.look) && landOf(b) === here;
    const input = {
      W: o.width, H: o.height, time: o.dusk ? 'dusk' : 'day', now: unix(t), reduce: !!o.reduce, replay: null,
      townSeed: town.bytes.slice(0, 4).reduce((n, byte) => n * 256 + byte, 0) % 100000,
      speed: o.speed ?? 0, population: town.population, highlight: o.highlight ?? 0, everyone: false, resting: false,
      ripeness: town.journal ? Math.min(town.journal.seconds / 28800, 1) : 0, materials: materials(town),
      switches: town.journal ? town.journal.switches : 0, collapseDuration: Rules.collapseDuration, land: here, classic: false,
      climate: o.climate ?? null,
      helper: h ? { stage: stage(h), feast: feasting(town), wishes: h.wishes.map(w => w.resident), cheer: unix(h.lastThanks),
        favors: h.favors.map(f => ({ id: f.id, kind: f.kind, helped: unix(f.helped) })) } : null,
      clearing: (town.clearings || []).map(c => Math.min(1, Math.max(0, (t - c.start) / 8))),
      // The engine would squeeze the picture for the few rows `fit` lets go.
      canvas: canvas(town).map((least, i) => { const given = i ? o.height : o.width; return least < given * 1.1 ? Math.min(least, given) : least; }),
    };
    // Streets rarely change, so the engine keeps them until one of these does. All but the land and the height only ever grow.
    const gone = list => list.reduce((n, b) => n + (b.demolition != null), 0);
    const key = [here, o.height, town.buildings.length, planned, town.built, all.length, gone(town.buildings), gone(all)].join();
    if (!shown || shown.town !== town || shown.key !== key) {
      shown = { town, key };
      describe(input, town, town.buildings.slice(0, planned + 16), o.height);
    }
    input.flights = (o.deliveries || []).filter(d => flight(town.buildings[d.target])).map(d => {
      const b = town.buildings[d.target];
      return { start: unix(d.start), count: d.count, quiet: false, target: addresses.get(b.lot) ?? -1, kind: art(b.design.kind) };
    });
    return Engine.frame(JSON.stringify(input));
  }

  function describe(input, town, ledger, height) {
    const here = land(town), origin = 72 + Math.floor((height - 320 + 1) / 2), bound = 4 * (16 + 10 * Math.max(1, Math.trunc((origin + 39) / 10)));
    addresses = new Map();
    const local = [], collapse = new Map(), landmarks = monuments(town).filter(m => m.land === here), plan = lanePlan(town, here);
    for (const b of ledger) {
      if (landOf(b) !== here) continue;
      if (!addresses.has(b.lot)) {
        if (addresses.size >= bound) continue;
        addresses.set(b.lot, addresses.size);
      }
      local.push(b);
    }
    for (const m of landmarks) m.consumed.forEach((id, i) => collapse.set(id, unix(m.ordered) + i * Rules.collapseSpacing));
    const look = ({ look: l }) => l ? { wall: l.wall, wall2: l.wall2 ?? l.wall, roof: l.roof, door: l.door, tag: l.tag ?? '', ornaments: l.ornaments ?? [] } : null;
    const shape = d => ({ kind: art(d.kind), size: size(d), seed: d.seed, look: look(d) });
    Object.assign(input, {
      legacy: !plan, slots: plan ? plan.slots : [], far: plan ? plan.far : [],
      landmarks: landmarks.map(m => ({ serial: m.serial, type: m.type, size: landmarkSize(m.type), seed: m.seed, version: m.artVersion,
        identity: m.identity ?? '', lines: plan?.moved[m.serial]?.lines ?? m.lines, x: plan?.moved[m.serial]?.x ?? m.x, consumed: m.consumed,
        ordered: unix(m.ordered), start: unix(m.start), end: unix(m.end), demolition: unix(m.demolition) })),
      neighbours: Object.keys(LANDS).filter(l => l !== here).map(other => {
        const built = ledger.filter(b => landOf(b) === other && canDemolish(b));
        return { land: other, count: built.length, roofs: built.slice(0, 10).map(b => b.design.seed),
          towers: monuments(town).filter(m => m.land === other && m.demolition == null).map(m => ({ kind: m.type, end: unix(m.end) })) };
      }),
      buildings: local.map(b => ({
        ...shape(b.design), worker: b.worker ?? -1, duration: duration(b), starter: !!b.isStarter,
        through: b.street ? b.street.through : 0, frozen: b.street ? unix(b.street.time) : 0,
        draft: b.draft ? { ...shape(b.draft.design), until: unix(b.draft.until) } : null,
        lot: addresses.get(b.lot), serial: b.serial, selectable: !!canDemolish(b), merge: collapse.get(b.serial) ?? null,
        demolition: unix(b.demolition), start: unix(b.start),
      })),
    });
  }

  /// One real, short build for a new town.
  function startFirstCottage(town, now) {
    if (town.buildings.length) return null;
    advance(town, now);
    const delivery = { start: town.clock, count: 3, target: 0 };
    order(town, 'cottage', 0, handoff('cottage'), true);
    startQueued(town, town.clock);
    return delivery;
  }

  /// Seconds three bundles of materials take to reach a lot.
  const handoff = kind => Engine.handoff(art(kind), 3);

  /// A picked building or landmark that can be taken down, with the name to show.
  function selection(town, serial) {
    const here = land(town);
    const b = town.buildings.find(b => b.serial === serial && landOf(b) === here && canDemolish(b));
    if (b) return { serial, ordered: b.ordered, name: (b.patron == null ? '' : residentName(town, b.patron) + '의 ') + designName(b.design) };
    const m = monuments(town).find(m => m.serial === serial && m.land === here && m.demolition == null && m.end <= town.clock);
    return m ? { serial, ordered: m.ordered, name: landmarkName(m) } : null;
  }

  // ---- the file

  function save(town) {
    const { bytes, perKind, ...rest } = town;
    return JSON.stringify({ key: btoa(String.fromCharCode(...bytes)), perKind: Object.entries(perKind).flat(), ...rest });
  }

  /// A town from a saved file, or an error for anything the rules could stumble over later: the file may come from anywhere.
  function load(text) {
    const { key, perKind, ...town } = JSON.parse(text);
    const need = (ok, what) => { if (!ok) throw new Error('not a town: ' + what); };
    const number = x => typeof x === 'number' && Number.isFinite(x), whole = x => Number.isSafeInteger(x) && x >= 0;
    const optional = (x, test) => x == null || test(x), listOf = (list, test) => Array.isArray(list) && list.every(x => x && test(x));
    const own = (table, name) => Object.hasOwn(table, name);
    const habits = list => optional(list, l => Array.isArray(l) && l.length === HABITS.length && l.every(x => number(x) && x >= 0));
    const design = d => d && own(KINDS, d.kind) && whole(d.tier) && d.tier < 3 && whole(d.seed)
      && optional(d.look, l => typeof l.wall === 'string' && typeof l.roof === 'string' && number(l.door) && optional(l.wall2, w => typeof w === 'string')
        && optional(l.tag, t => own(TAGS, t)) && optional(l.ornaments, o => listOf(o, x => typeof x === 'string')));
    const region = l => own(LANDS, l);
    need(typeof key === 'string' && Array.isArray(perKind) && perKind.length % 2 === 0, 'key');
    need(number(town.clock) && optional(town.wallClock, number) && whole(town.accepted) && whole(town.built) && whole(town.population) && town.population >= 1
      && town.population < 1e6 && optional(town.stock, whole) && optional(town.selectedSpeed, s => [1, 2, 4].includes(s)) && optional(town.selectedLand, region), 'clock');
    let lotCount = 0;
    need(Array.isArray(town.buildings) && town.buildings.length < 1e5 && town.buildings.every((b, i) => b && b.serial === i + 1 && design(b.design)
      && whole(b.lot) && b.lot <= lotCount && (b.lot < lotCount || ++lotCount) && number(b.ordered) && typeof b.done === 'boolean'
      && [b.start, b.end, b.demolition].every(d => optional(d, number)) && (b.start == null) === (b.end == null) && (!b.done || b.start != null)
      && optional(b.worker, whole) && optional(b.generation, whole) && optional(b.patron, whole) && optional(b.region, region)
      && optional(b.street, s => whole(s.through) && number(s.time)) && optional(b.draft, d => design(d.design) && number(d.until))
      && optional(b.mergedInto, Number.isSafeInteger)), 'buildings');
    need(town.built === town.buildings.filter(b => b.done).length, 'count');
    const count = town.buildings.length, serials = list => listOf(list, id => whole(id) && id >= 1 && id <= count);
    need(optional(town.landmarks, list => listOf(list, m => own(LANDMARKS, m.type) && optional(m.identity, k => own(KINDS, k)) && whole(m.seed) && region(m.land)
      && serials(m.consumed) && Array.isArray(m.lines) && m.lines.every(whole) && number(m.x) && [m.serial, m.ordered, m.start, m.end].every(number)
      && whole(m.generation) && typeof m.artVersion === 'string' && optional(m.demolition, number))), 'landmarks');
    need(optional(town.clearings, list => listOf(list, c => ['forest', 'bridge'].includes(c.project) && number(c.start))), 'clearings');
    need(optional(town.journal, j => Number.isSafeInteger(j.day) && [j.seconds, j.rest].every(number) && [j.trash, j.materials, j.switches, j.captures].every(whole)
      && [j.helped, j.breaks, j.gathered].every(n => optional(n, whole)) && habits(j.habits)), 'journal');
    if (town.helper) delete town.helper.chores; // from when the user wrote down things to do
    need(optional(town.helper, h => listOf(h.wishes, w => whole(w.id) && whole(w.resident) && optional(w.kind, k => own(KINDS, k)) && whole(w.tier) && w.tier < 3)
      && listOf(h.favors, f => whole(f.id) && own(FAVORS, f.kind) && optional(f.helped, number))
      && whole(h.thanks) && whole(h.issued) && number(h.nextFavor) && optional(h.lastThanks, number) && optional(h.feast, number) && optional(h.seen, number)
      && optional(h.streak, number) && optional(h.spare, x => number(x) && x >= 0 && x < 1) && habits(h.habits)), 'helper');
    town.bytes = [...atob(key)].map(c => c.charCodeAt(0));
    town.perKind = {};
    for (let i = 0; i < perKind.length; i += 2) {
      need(own(KINDS, perKind[i]) && whole(perKind[i + 1]), 'counts');
      town.perKind[perKind[i]] = perKind[i + 1];
    }
    // Towns from the Trash era (0.3) keep their buildings, but their tallies counted trashed files, not captures.
    if ('tierBuckets' in town) { delete town.tierBuckets; town.accepted = 0; town.perKind = {}; }
    town.preservedTravel ??= openLands(town).length > 1;
    return town;
  }

  root.SproutTown = {
    EPOCH, LANDS, LIMIT, HABITS, create, load, save, tick, setSpeed, speed, record, work, grow, help, board, demolish, selection, select, openLands, land,
    startFirstCottage, handoff, scheduled, monuments, landmarkName, occupied, vacancies, homes, shortage, climate, isDusk, fit, frame,
  };
})(this);
