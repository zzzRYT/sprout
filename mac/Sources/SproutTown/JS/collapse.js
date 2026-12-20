/* Direct retirement of one completed building. No camera motion or new colours. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, { C } = P;
  const clamp = x => Math.min(1, Math.max(0, x));
  const swap = .45;

  // A permanent, low relief of the original wall, timber and tiles. These
  // boxes share the scene's depth buffer, shadows, palette and night lighting.
  function rubble(it) {
    const b = it.b, rand = P.rng(b.seed ^ 0x4f17);
    const pieces = [], scale = b.lod === 2 ? .25 : b.lod === 1 ? .7 : 1;
    const block = (x, y, w, d, h, mat) => {
      const side = { t: 'mat', mat, off: -1 }, cap = { t: 'mat', mat };
      const p = S.mkBox([...b.toWorld(x, y, 0), ...b.toWorld(x+w, y+d, h)],
        { px: side, py: side, pz: cap }, b);
      p.hidden = true;
      pieces.push(p);
    };
    block(.1*b.w, .1*b.d, .8*b.w, .8*b.d, scale, 'stone');
    for (let k = 0; k < { S:8, M:14, L:20 }[b.size]; k++) {
      const w = scale * rand.int(1, 3), d = scale * rand.int(1, 2);
      const x = rand.f() * Math.max(0, b.w - w), y = rand.f() * Math.max(0, b.d - d);
      block(x, y, w, d, scale * rand.int(2, 5), [b.wall, b.roofMat, 'stone', 'wood'][k % 4]);
    }
    return pieces;
  }

  function frame(it, elapsed, sc, duration) {
    const b = it.b, centre = b.toWorld(b.w/2, b.d/2, 0);
    const fallen = elapsed >= swap;
    if (fallen && it.fallen && elapsed >= duration) return 'ruin';
    it.fallen = fallen;
    for (const r of it.rubble) r.hidden = !fallen;
    const shake = elapsed < .25 ? (Math.floor(elapsed * 20) % 2 ? 1 : -1) : 0;
    for (const p of it.pieces) {
      p.hidden = fallen;
      p.ghost = false;
      if (fallen) { p.anim = null; continue; }
      // A one-pixel translation in projection. Upper courses start falling
      // first. Each contracts toward ground level within its own lot.
      const height = clamp(p.bb[5] / it.top);
      const u = clamp((elapsed - .25 - .07 * (1 - height)) / .14);
      p.anim = { ax: centre[0], ay: centre[1], az: 0, sx: 1, sy: 1,
        sz: 1 - .98 * u*u, dx: shake * .25, dy: -shake * .25 };
    }
    if (elapsed >= duration) return 'ruin';
    const puff = (x, y, z, radius, alpha) => sc.sprites.push({
      type: 'puff', x, y, z, r: radius, a: alpha, c: C('cream', 4), c2: C('path', 3), bias: 3
    });
    const scale = Math.min(1, b.w / 10);
    if (elapsed < .45) {
      for (let k = 0; k < 3; k++) {
        const age = elapsed - k * .065;
        if (age < 0) continue;
        puff(centre[0] + (k-1)*b.w*.28, centre[1], it.top - 4*scale + age*15,
          scale * (1.2 + age*7), clamp(1 - age*2.8));
      }
    }
    if (elapsed >= .25) {
      const swell = 1 - (1 - clamp((elapsed - .25) / .20)) ** 3;
      const fade = clamp((elapsed - .60) / (duration - .60));
      for (let k = 0; k < 14; k++) {
        const a = k * Math.PI / 7, noise = P.ihash(b.seed, k);
        const r = (k % 3 ? .42 : .19) * (swell + fade * .5);
        const [x, y] = b.toWorld(b.w * (.5 + r*Math.cos(a)), b.d * (.5 + r*Math.sin(a)), 0);
        puff(x, y, scale * (1 + swell * (2 + noise * 6) + fade * 11),
          scale * swell * (5 + noise*4) * (1 - fade*.35), 1 - fade);
      }
    }
    return fallen ? 'ruin' : 'fall' + elapsed;
  }

  root.Collapse = { frame, rubble, swap };
})(this);
