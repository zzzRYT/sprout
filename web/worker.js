/* One town, kept and drawn away from the page, so a slow computer never holds up a click. It only moves when the page asks
 * for a frame: a hidden page asks for none and costs nothing, and the town catches up with the clock on the next one. */
(function (self) {
  'use strict';
  const T = self.SproutTown, Engine = self.SproutEngine;
  const wall = () => Date.now() / 1000 - T.EPOCH;
  // Palette numbers to the bytes of a canvas: red first, whatever the computer's byte order.
  const palette = new Uint32Array(new Uint8Array(Array.from({ length: 256 }, (_, i) => [...(Engine.palette()[i] || [0, 0, 0]), 255]).flat()).buffer);

  let town = null, deliveries = [], look = {}, sky = null, editing = false, highlight = 0, news = '', reply = '', told = '', toldAt = 0;

  // How many frames a second this computer can afford: Pace.swift.
  const STEPS = [60, 30, 20, 15, 10];
  let cost = 0, limit = 60;
  function pace(ms) {
    cost += (Math.min(ms / 1000, 0.1) - cost) * 0.1;
    limit = STEPS.find(rate => cost * rate <= (rate > limit ? 0.15 : 0.2)) || STEPS.at(-1);
  }

  function busy() {
    const now = town.clock, last = T.monuments(town).at(-1);
    return last && now < last.end + 1.2 || deliveries.some(d => now - d.start < 4) || town.buildings.some(b => b.start != null
      && (b.demolition == null ? now < b.end + 1 : now < b.demolition + 1.2)) || T.monuments(town).some(m => m.demolition != null && now < m.demolition + 1.2);
  }

  const milestones = () => JSON.stringify([town.built, T.scheduled(town), T.monuments(town).map(m => m.end <= town.clock),
    town.helper && town.helper.wishes.concat(town.helper.favors).map(x => x.id)]);

  function tick() {
    const before = milestones(), works = T.monuments(town).length, done = T.monuments(town).filter(m => m.end <= town.clock).length, now = wall();
    const newDay = town.journal ? T.record(town, now) : false;
    T.tick(town, now);
    for (let answer; (answer = T.grow(town, T.handoff));) say(answer);
    deliveries = deliveries.filter(d => town.clock - d.start <= 10 || !town.buildings[d.target].done);
    if (!newDay && milestones() === before) return;
    const all = T.monuments(town), last = all.at(-1);
    if (all.length !== works || all.filter(m => m.end <= town.clock).length !== done) {
      news = last.end <= town.clock ? T.landmarkName(last) + ' 완공!' : `이웃 ${last.consumed.length}채를 합쳐 ${T.landmarkName(last)} 공사를 시작했어요.`;
    }
    save();
  }

  function say(answer) {
    if (answer.building != null) deliveries.push({ start: town.clock, count: 3, target: answer.building });
    reply = answer.text + (answer.materials ? `  자재 ${answer.materials > 0 ? '+' : '–'}${Math.abs(answer.materials)}` : '');
  }

  // The time the user spends beside the town is all that makes it grow here. With the browser's leave (IdleDetector: Edge and
  // Chrome) that is the time at the computer, whatever window is in front; without it, the time the town is in sight.
  let seen = true, detector = null, stopper = null, since = wall();
  const present = () => detector ? detector.userState === 'active' && detector.screenState === 'unlocked' : seen;
  function live(idle = 0) {
    const now = wall(), elapsed = now - since;
    since = now;
    // A computer that slept in between was not worked at.
    if (!town || !town.built || !(present() || idle) || !(elapsed > 0 && elapsed < 90)) return;
    T.work(town, elapsed, now, idle);
    tick();
    save();
  }
  self.setInterval(() => live(), 30000);

  function save() {
    self.postMessage({ type: 'save', text: T.save(town) });
    tell(true);
  }

  /// What the papers over the town say, whenever it changed.
  function tell(now) {
    if (!now && performance.now() - toldAt < 500) return;
    toldAt = performance.now();
    const first = town.buildings[0], here = T.land(town), planned = T.scheduled(town);
    const standing = town.buildings.slice(0, planned).filter(b => b.demolition == null && b.mergedInto == null && (b.region || 'valley') === here);
    const cottages = standing.filter(b => b.done && b.design.kind === 'cottage').length, done = standing.filter(b => b.done).length;
    const notes = {
      board: T.board(town), first: !first ? 'none' : first.done || town.built ? 'done' : 'building', reply, news, speed: T.speed(town),
      population: town.population, homes: T.homes(town), shortage: T.shortage(town), seconds: town.journal?.seconds ?? 0, breaks: town.journal?.breaks ?? 0,
      gathered: town.journal?.gathered ?? 0, detecting: !!detector,
      occupied: T.occupied(town), limit: T.LIMIT, cottages, shops: done - cottages, works: standing.length - done, queued: town.buildings.length - planned,
      landmarks: T.monuments(town).filter(m => m.land === here && m.demolition == null).map(m => T.landmarkName(m) + (m.end > town.clock ? ' (공사 중)' : '')),
      land: here, lands: T.openLands(town),
    };
    const text = JSON.stringify(notes);
    if (text !== told) { told = text; self.postMessage({ type: 'notes', notes }); }
  }

  const on = {
    /// Goes on with a saved town, or starts one. A file that is no town leaves everything as it was.
    open({ text, imported }) {
      let next;
      try {
        next = text == null ? T.create([...crypto.getRandomValues(new Uint8Array(16))], wall()) : T.load(text);
        T.tick(next, wall());
        T.fit(next, 1000, 700);
      } catch {
        self.postMessage({ type: 'unreadable', imported });
        return town || on.open({ text: null });
      }
      town = next; deliveries = []; sky = null; news = reply = told = ''; editing = false; highlight = 0;
      self.postMessage({ type: 'opened', imported });
      save();
    },
    look(message) { look = message.look; sky = null; },
    first() {
      tick();
      const delivery = T.startFirstCottage(town, town.clock);
      if (delivery) { deliveries.push(delivery); save(); }
    },
    speed({ rate }) { T.setSpeed(town, rate, wall()); save(); },
    land({ land }) { tick(); if (T.select(town, land)) save(); },
    help({ help }) {
      tick();
      const answer = T.help(town, help, wall());
      if (!answer) return tell(true);
      say(answer);
      save();
    },
    seen({ on }) { live(); seen = on; },
    /// Told only whether someone is at the computer and whether it is locked, five minutes after the last touch.
    async detect({ on }) {
      live();
      stopper?.abort();
      stopper = detector = null;
      if (on) {
        const next = new self.IdleDetector(), stop = new AbortController();
        stopper = stop;
        next.onchange = () => { if (next.userState === 'idle' && next.screenState === 'unlocked') live(300); else since = wall(); };
        try { await next.start({ threshold: 300000, signal: stop.signal }); if (stopper === stop) detector = next; } catch { self.postMessage({ type: 'undetected' }); }
      }
      tell(true);
    },
    edit(message) { editing = message.on; highlight = 0; },
    demolish({ serial, ordered }) {
      tick();
      // The town may have moved on while the question was open.
      const picked = T.selection(town, serial);
      if (picked && picked.ordered === ordered && T.demolish(town, serial, town.clock)) { highlight = 0; save(); }
    },
    /// A pointer over the picture, or a press on it.
    point({ x, y, press }) {
      const picked = T.selection(town, Engine.pick(x, y)), asks = editing ? 0 : Engine.asks(x, y);
      if (editing) highlight = picked ? picked.serial : 0;
      if (press && asks > 0) on.help({ help: ['tend', asks] });
      self.postMessage({ type: 'pointed', press, picked, asks });
    },
    /// `spent` is what the page took to show the last frame. The buffer comes back to be filled again.
    frame({ pw, ph, reduce, spent, buffer }) {
      const began = performance.now();
      tick();
      const now = wall(), { scale, width, height } = T.fit(town, pw, ph), length = width * height;
      // The sky turns over hours; every five seconds is plenty.
      if (!sky || Math.abs(now - sky.at) > 5) sky = { at: now, climate: T.climate(town, now, look) };
      const picture = T.frame(town, { deliveries, now: town.clock, width, height, dusk: T.isDusk(now), reduce, highlight, climate: sky.climate });
      const pixels = buffer && buffer.byteLength === length * 4 ? new Uint32Array(buffer) : new Uint32Array(length);
      for (let i = 0; i < length; i++) pixels[i] = palette[picture[i]];
      tell();
      pace(performance.now() - began + spent);
      const rate = reduce ? 1 : Math.min(busy() ? 60 : 30, limit);
      self.postMessage({ type: 'frame', width, height, scale, rate, cost: cost * 1000, pixels: pixels.buffer }, [pixels.buffer]);
    },
  };
  self.onmessage = ({ data }) => on[data.type](data);
})(this);
