/* The sky of the browser version: Climate in Scenery.swift, number for number, so a town that moves keeps its weather.
 * `wall` is in seconds since 1970. */
(function (root) {
  'use strict';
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

  /// Season and weather of one moment over the town with this key; null without seasons. `season` and `weather` are the user's choice.
  function climate(key, wall, { season = 'calendar', weather = 'auto' } = {}) {
    if (season === 'off') return null;
    let from = season, to = season, mix = 0;
    if (season === 'calendar') {
      const week = 7 * 86400, d = new Date(wall * 1000), y = d.getFullYear(), m = d.getMonth() + 1;
      const start = new Date(y, m - 1, 1) / 1000, end = new Date(y, m, 1) / 1000, of = month => SEASONS[Math.floor(month % 12 / 3)];
      from = to = of(m);
      if (m % 3 === 0 && wall < start + week) { from = of(m - 1); mix = 0.5 + (wall - start) / week / 2; }
      else if (m % 3 === 2 && wall > end - week) { to = of(m + 1); mix = 0.5 - (end - wall) / week / 2; }
    }
    const cold = from === to ? +(from === 'winter') : from === 'winter' ? 1 - mix : to === 'winter' ? mix : 0;
    const ground = 0.4 * smooth(cold), sky = { from, to, mix, rain: 0, snow: 0, cover: 0, wet: 0 };
    if (weather === 'clear') return { ...sky, cover: ground };
    if (weather === 'rain') return { ...sky, rain: 0.8, wet: 1, cover: ground / 2 };
    if (weather === 'snow') return { ...sky, snow: 0.7, cover: 0.8 };
    const threshold = GATE[from] * (1 - mix) + GATE[to] * mix, share = smooth((cold - 0.3) / 0.4), now = wall / 3600;
    const seed = BigInt('0x' + key.slice(0, 16)), other = seed ^ M64;
    const falling = hour => smooth((noise(hour / 9, seed) * 0.72 + noise(hour / 2.6, other) * 0.28 - threshold) / 0.2);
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
    const hour = new Date(wall * 1000).getHours();
    return hour >= 18 || hour < 6;
  }

  root.Sky = { climate, isDusk };
})(this);
