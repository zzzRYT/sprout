/* One town, kept and drawn away from the page, so a slow computer never holds up a click. It only draws when the page asks
 * for a frame: a hidden page asks for none and costs nothing. */
(function (self) {
  'use strict';
  const { Village, Sprout, Sky, PixelGen, Words: { say, speak } } = self;
  const wall = () => Date.now() / 1000;
  /// Days since 1970 on this computer's own calendar.
  const day = now => Math.floor(now / 86400 - new Date(now * 1000).getTimezoneOffset() / 1440);
  // Palette numbers to the bytes of a canvas: red first, whatever the computer's byte order.
  const palette = new Uint32Array(new Uint8Array(Sprout.palette().flatMap(rgb => [...rgb, 255])).buffer);

  let town = null, view = null, cam = { q: 0, x: 0, y: 0, near: 0 }, screen = { pw: 1, ph: 1 }, scale = 1;
  let look = {}, sky = null, news = '', told = '', toldAt = 0, building = 0, touched = 0, kept = '';

  // How many frames a second this computer can afford: Pace.swift.
  const STEPS = [60, 30, 20, 15, 10];
  let cost = 0, limit = 60;
  function pace(ms) {
    cost += (Math.min(ms / 1000, 0.1) - cost) * 0.1;
    limit = STEPS.find(rate => cost * rate <= (rate > limit ? 0.15 : 0.2)) || STEPS.at(-1);
  }

  // ---- growing

  // A browser sees no keys, clicks or copies, so the time beside the town counts as so much of an ordinary day. With the
  // browser's leave (IdleDetector: Edge and Chrome) that is the time at the computer, whatever window is in front; without
  // it, the time the town is in sight.
  let seen = true, detector = null, stopper = null, since = wall();
  const present = () => detector ? detector.userState === 'active' && detector.screenState === 'unlocked' : seen;
  function live(idle = 0) {
    const now = wall(), elapsed = now - since;
    since = now;
    // A computer that slept in between was not worked at.
    if (!town || !town.done || !(present() || idle) || !(elapsed > 0 && elapsed < 90)) return;
    announce(town.record({ habits: Village.usual(elapsed), guess: true, idle, now, day: day(now) }));
    save();
  }
  self.setInterval(() => live(), 30000);

  const announce = list => { if (list.length) news = list.map(n => n.text).join(' · ') + (list.length === 1 && list[0].why ? ` ${list[0].why}` : ''); };

  // ---- what the page keeps and shows

  function save() {
    self.postMessage({ type: 'save', name: 'village', text: town.save() });
    tell(true);
  }

  function tell(now) {
    if (!now && performance.now() - toldAt < 500) return;
    toldAt = performance.now();
    const at = wall(), state = town.state(day(at));
    const notes = {
      first: !state.done && !state.sites.length ? 'none' : at < building ? 'building' : 'done', news, detecting: !!detector, buildings: state.homes + state.big, people: state.people,
      sites: state.sites.map(o => `${o.name} ${Math.floor(o.part * 100)}% ${o.left}`), next: state.next, seconds: state.today.habits.working || 0, breaks: state.today.habits.resting || 0,
      built: state.today.built, editing, chosen, placing: placing && placing.name, message: plan && plan.note || message, undo: state.undo > 0, purse: state.purse, coins: state.coins, shop: shopping ? shelved() : null, shelves: [KEPT, ...Sprout.shelves], shelf, kept: stored().length,
    };
    const text = JSON.stringify(notes);
    if (text !== told) { told = text; self.postMessage({ type: 'notes', notes }); }
  }

  // What was bought waits in store until it is put up somewhere, on a shelf of its own.
  const KEPT = '보관함', stored = () => town.shop().filter(ware => ware.owned && !ware.here), shelved = () => shelf === KEPT ? stored() : town.shop().filter(ware => ware.shelf === shelf);

  // ---- looking around: TownScreen in TownModel.swift

  function aim(change) {
    const held = v => Math.max(-900, Math.min(900, v)), next = { ...cam, ...change }; // the land ends somewhere
    cam = { q: next.q & 3, x: held(next.x), y: held(next.y), near: next.near };
    touched = wall();
  }
  /// Moves the ground by this many pixels of the picture.
  function pan(right, down) {
    const [x, y] = PixelGen.unturn((right / 2 + down) / 2, (down - right / 2) / 2, cam.q);
    aim({ x: cam.x - x, y: cam.y - y });
  }
  function fit() {
    const to = Sprout.fit(town, cam.q, screen.pw, screen.ph, cam.near);
    cam.near = to.near; scale = to.scale;
    return to;
  }

  // ---- changing the town

  let editing = false, shopping = false, shelf = Sprout.shelves[0], chosen = null, offers = [], message = '', plan = null, held = null, placing = null; // `placing` is what a spot is being looked for, as { form, name, k }
  function select(id) {
    plan = placing = null; message = ''; chosen = id ? town.select(id) : null; if (chosen) shopping = false;
    offer();
  }
  function pictured(design) { const { w, h, pixels } = Sprout.sample(design, cam.q); return { w, h, pixels: Uint32Array.from(pixels, c => palette[c]).buffer }; }
  function offer() {
    offers = chosen ? town.offers(chosen.id) : [];
    self.postMessage({ type: 'offers', offers: offers.map(({ design, name }) => ({ name, ...pictured(design) })) });
    tell(true);
  }
  /// What is being put up would stand here, with its middle on this ground.
  function aimed(x, y) { plan = town.spot(placing.form, x, y, placing.k); touched = wall(); tell(true); }
  function collect(id) { const n = town.collect(id); if (!n) return; message = say('금화 {0}닢을 받았어요.', n); save(); }
  /// Puts it up when the hand is on the spot that is shown. A finger, which can't point before it presses, shows it first.
  function put(x, y) {
    if (!(x >= plan.X && y >= plan.Y && x < plan.X + plan.W && y < plan.Y + plan.D)) return aimed(x, y);
    const { form, name } = placing, id = town.place(form, plan); if (!id) return tell(true);
    const fell = plan.falls.length; select(id); message = say('{0} 공사를 시작했어요. 끌어서 옮길 수 있어요.', name) + (fell ? ' ' + say('되돌리기를 누르면 무너진 건물도 돌아와요.') : ''); save();
  }
  function change(failure, make) {
    if (!chosen) return;
    const done = make(chosen.id);
    chosen = town.select(chosen.id);
    message = done ? '' : failure;
    done ? save() : tell(true);
  }

  // ---- the page's words

  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  /// A saved town, one saved before the quarters (from this page or a Mac), or a new one.
  function read(text) {
    if (text == null) return Village.open(null, { key: hex(crypto.getRandomValues(new Uint8Array(16))) });
    const saved = JSON.parse(text);
    if (!saved || !Array.isArray(saved.buildings)) return Village.open(saved || {});
    const key = hex(Uint8Array.from(atob(saved.key), c => c.charCodeAt(0)));
    if (key.length !== 32) throw new Error('not a town: key');
    return Object.assign(Village.open(null, { key, was: saved }), { moved: true });
  }

  const on = {
    /// Goes on with a saved town, or starts one. A file that is no town leaves everything as it was.
    open({ text, camera, imported }) {
      let next;
      try {
        next = read(text);
        Sprout.fit(next, 0, 1000, 700);
      } catch {
        self.postMessage({ type: 'unreadable', imported });
        return town || on.open({ text: null });
      }
      town = next; view = Sprout.View(town); sky = null; news = told = ''; building = 0; editing = shopping = false; held = null; since = wall();
      aim({ q: 0, x: 0, y: 0, near: 0, ...(camera && [camera.q, camera.x, camera.y, camera.near].every(Number.isFinite) ? camera : {}) });
      select(0);
      self.postMessage({ type: 'opened', imported, moved: !!town.moved });
      save();
    },
    speak({ language }) { speak(language); },
    look(message) { look = message.look; sky = null; },
    /// The first house is a present; the picture takes this long to put it up.
    first({ reduce }) { town.gift(); since = wall(); building = reduce ? 0 : since + 8; save(); },
    seen({ on }) { live(); seen = on; },
    /// Told only whether someone is at the computer and whether it is locked, five minutes after the last touch.
    async detect({ on }) {
      live();
      stopper?.abort();
      stopper = detector = null;
      if (on) {
        const next = new self.IdleDetector(), stop = new AbortController();
        stopper = stop;
        next.onchange = () => { if (next.userState === 'idle' && next.screenState === 'unlocked') live(300); else since = wall(); if (view) view.rest(!present(), wall()); };
        try { await next.start({ threshold: 300000, signal: stop.signal }); if (stopper === stop) detector = next; } catch { self.postMessage({ type: 'undetected' }); }
      }
      tell(true);
    },

    turn({ by }) { aim({ q: cam.q + by }); },
    /// `x` and `y` are pixels of the screen from its middle: the ground under them stays where it is.
    zoom({ by, x = 0, y = 0 }) {
      const before = scale;
      aim({ near: cam.near + by }); fit();
      if (scale !== before) pan(x / scale - x / before, y / scale - y / before);
    },
    whole() { aim({ x: 0, y: 0, near: 0 }); },
    /// By the keys: what is being put up keeps to the middle.
    pan({ right, down }) { pan(right, down); if (placing) aimed(cam.x, cam.y); },

    edit(message) { editing = message.on; shopping = false; held = null; select(0); },
    collect() { collect(); },
    /// Only the shelf that is being looked at is drawn.
    shop({ on, shelf: at = shelf }) { shopping = on; shelf = at; if (on) self.postMessage({ type: 'wares', wares: shelved().map(({ form }) => ({ form, ...pictured(town.design(form)) })) }); select(0); },
    buy({ form }) {
      if (!town.buy(form)) return;
      message = say('{0}: 보관함에 넣었어요. 「놓기」를 누르면 자리를 고를 수 있어요.', town.shop().find(w => w.form === form).name); save();
    },
    place({ form }) {
      const ware = stored().find(w => w.form === form); if (!ware) return;
      select(0); shopping = false; placing = { form, name: ware.name, k: 4 - cam.q & 3 }; aimed(cam.x, cam.y); // its front to whoever looks
    },
    put() { if (placing) put(plan.X, plan.Y); },
    more() { offer(); },
    reshape({ which }) { if (offers[which]) change(say('그 모습은 이 땅에 맞지 않아요.'), id => town.reshape(id, offers[which].design)); },
    turnBuilding() { if (placing) { placing.k = placing.k + 1 & 3; return aimed(plan.X + plan.W / 2, plan.Y + plan.D / 2); } change(say('여기서는 돌릴 자리가 없어요. 넓은 곳으로 옮긴 뒤 돌려 보세요.'), id => town.turn(id)); },
    remove() {
      if (!chosen) return;
      const { id, name, bought } = chosen;
      if (!town.remove(id)) { message = say('짓고 있는 건물은 허물 수 없어요.'); return tell(true); }
      select(0); message = bought ? say('{0}: 보관함에 넣었어요. 언제든 다시 놓을 수 있어요.', name) : say('{0} 자리를 비웠어요. 되돌리기로 다시 세울 수 있어요.', name); save();
    },
    undo() {
      if (!town.undo()) { message = say('그 자리에 다른 건물이 있어서 되돌릴 수 없어요.'); return tell(true); }
      select(0); save();
    },

    // The hand on the picture, in pixels of it. It moves the chosen building or else the ground.
    down({ x, y }) {
      const hand = view.ground(x, y), mine = editing && !placing && chosen && !chosen.fixed && view.pick(x, y) === chosen.id;
      held = { x, y, moved: false, carry: mine ? [chosen.x - hand[0], chosen.y - hand[1]] : null };
    },
    drag({ x, y }) {
      if (!held) return;
      if (held.carry) { const [a, b] = view.ground(x, y); plan = town.spot(chosen.id, a + held.carry[0], b + held.carry[1]); touched = wall(); tell(true); } else pan(x - held.x, y - held.y);
      held = { ...held, x, y, moved: true };
    },
    up({ x, y }) {
      const was = held, to = plan; held = null; if (placing) { if (was && !was.moved) put(...view.ground(x, y)); return; }
      plan = null; if (!was) return;
      if (!was.moved) { if (editing) { const id = view.pick(x, y); if (town.coins[id]) collect(id); else select(id); } return; }
      if (to && !to.free) { message = to.note; tell(true); } else if (to) change(say('그 자리에는 놓을 수 없어요.'), id => town.move(id, to));
    },
    /// Taken away by a second finger or by the system: nothing is let go anywhere.
    lost() { held = null; if (!placing) plan = null; },
    over({ x, y }) { if (placing) aimed(...view.ground(x, y)); const id = placing ? 0 : view.pick(x, y), it = id ? town.select(id) : null; self.postMessage({ type: 'pointed', name: it ? it.name : '', story: it ? it.story : '', chosen: !!it && !!chosen && it.id === chosen.id }); },

    /// `spent` is what the page took to show the last frame. The buffer comes back to be filled again.
    frame({ pw, ph, reduce, dots, spent, buffer }) {
      const began = performance.now(), now = wall(), baking = view.baking;
      screen = { pw, ph };
      const { w, h } = fit(), length = w * h;
      // The sky turns over hours; every five seconds is plenty.
      if (!sky || Math.abs(now - sky.at) > 5) sky = { at: now, climate: Sky.climate(town.key, now, look), ripe: town.state(day(now)).today.ripe };
      const resting = !present();
      const picture = view.frame({ w, h, cam, now, dusk: Sky.isDusk(now), reduce, resting, busy: !resting, climate: sky.climate, ripe: sky.ripe, select: chosen ? chosen.id : 0, plan, signs: dots / scale, budget: 12 });
      const pixels = buffer && buffer.byteLength === length * 4 ? new Uint32Array(buffer) : new Uint32Array(length);
      for (let i = 0; i < length; i++) pixels[i] = palette[picture[i]];
      tell();
      if (now - touched > 0.5) { const text = JSON.stringify(cam); if (text !== kept) { kept = text; self.postMessage({ type: 'save', name: 'camera', text }); } }
      if (!baking) pace(performance.now() - began + spent);
      // A picture that is being moved or drawn, or a building going up, runs smoothly. Nobody in the town at rest is faster than about fifteen of its pixels a second.
      const rate = view.baking || now - touched < 0.5 ? 60 : reduce ? 1 : Math.min(view.rising ? 60 : view.asleep ? 10 : 20, limit);
      self.postMessage({ type: 'frame', w, h, scale, rate, cost: cost * 1000, signs: view.signs, pixels: pixels.buffer }, [pixels.buffer]);
    },
  };
  self.onmessage = ({ data }) => on[data.type](data);
})(this);
