/* Saved landmarks are independent of the adjoining roofs. Only placement
 * and the direction of the street transform their canonical geometry. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes;
  function build(sc, d, line, classic) {
    const street = line(d.lines[0]), swap = street.front === 'px';
    const spec = P.LANDMARKS[d.type];
    const front = Math.max(...d.lines.map(i => line(i).S));
    if (d.version !== 'landmarks-1' && d.version !== 'lanes-1') throw new Error('Unknown landmark art version');
    const look = classic ? null : { type: d.type, ...root.Monuments.plan(d.type, d.seed, -d.serial) };
    const art = P.genLandmark(d.type, d.seed, d.x, front - spec.d, look, root.Monuments);
    const world = (x, y, z) => swap ? [y,x,z] : [x,y,z];
    const [X,Y] = world(art.X,art.Y,0);
    const b = {
      uid: d.serial - 1, seed: d.seed, lod: 0, ...spec, size: d.size, wall: look ? look.stone : 'stone', roofMat: look ? look.roof : 'tile',
      smoke: art.smoke.map(s => world(...s)),
      toWorld: (x,y,z) => world(art.X+x,art.Y+y,z)
    };
    const it = { X, Y, b, pieces: art.pieces, rubble: [], d, flags: [], top: 0 };
    let peak;
    for (const p of it.pieces) {
      if (swap) {
        // Swap the half-space normals and local origins, leaving texture
        // coordinates in the same canonical space as buildPieces().
        for (let i=0; i<p.P.length; i+=4) [p.P[i],p.P[i+1]] = [p.P[i+1],p.P[i]];
        [p.X,p.Y] = [p.Y,p.X];
        p.swap = true;
      }
      p.b = b;
      p.bb = P.pieceBBox(p);
      if (p.bb[5] > it.top) { it.top = p.bb[5]; peak = p.bb; }
      p.hidden = true;
    }
    const flags = art.sprites.length ? art.sprites.map(s => world(s.x,s.y,s.z)) :
      [[(peak[0]+peak[3])/2, (peak[1]+peak[4])/2, it.top+3]];
    const colour = { photoStudio: 'rose', cinema: 'tile', bookstore: 'blue', recordShop: 'sage',
      warehouse: 'ochre', generalStore: 'moss', workshop: 'red', designOffice: 'slate', postOffice: 'tile2' };
    for (const [x,y,z] of flags) it.flags.push({ type:'grid', x,y,z, ax:0, bias:30,
      map: { k:['ink',1], c:[colour[d.identity] || 'red', 2], g:['gold',3] } });
    it.site = S.makeSite(it, d.start, b.toWorld(-2,b.d+2,0), d.end-d.start, true);
    sc.add(it.pieces);
    if (d.demolition != null) { it.rubble = root.Collapse.rubble(it); sc.add(it.rubble); }
    return it;
  }

  function frame(it, sc, o, replaced) {
    const { d, site, b } = it, t = o.now;
    if (d.demolition != null && t >= d.demolition) {
      if (replaced) {
        for (const p of it.pieces.concat(it.rubble)) p.hidden = true;
        return 'reused';
      }
      return root.Collapse.frame(it, o.reduce ? o.collapseDuration : t-d.demolition, sc, o.collapseDuration);
    }
    if (t < d.start) return 'empty';
    site.worker = o.population-1;
    if (t < d.end + 1 || it.key !== 'done') S.siteFrame(site,t,1,sc,o.reduce);
    if (t >= d.end) {
      const phase = o.reduce ? 0 : Math.floor(t*5) % 3;
      const rows = [['kccggcc','kcccgcc','kccgg..'],['kcccgc.','kccggcc','kcccgc.'],['kccgg..','kcccgcc','kccggcc']];
      for (const flag of it.flags) sc.sprites.push({ ...flag, rows:[...rows[phase],'k......','k......','k......'] });
      S.smokeSprites(sc,b,o.reduce ? 0 : t*.5,o.time==='dusk');
      return 'done';
    }
    return it.pieces.some(p => p.anim) ? 't'+t : site.steps.filter(s => site.stepT[s] <= t).join('.');
  }
  root.LandmarkArt = { build, frame };
})(this);
