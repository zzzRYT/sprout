/* Scene compositions shared by the Node driver and index.html: single buildings, contact sheets,
 * packed blocks, the desktop town and the construction animation. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./pixelgen.js'));
  else root.Scenes = factory(root.PixelGen);
})(typeof self !== 'undefined' ? self : this, function (PG) {
  'use strict';
  const { C } = PG;
  let UID = 1;

  // paved lot under a building; -1 = background
  function lotGround(x0, y0, x1, y1) {
    return (x, y) => {
      if (x < x0 || y < y0 || x > x1 || y > y1) return -1;
      const a = Math.floor(x), b = Math.floor(y), h = PG.ihash(a, b, 5);
      const edge = x < x0 + 1 || y < y0 + 1 || x > x1 - 1 || y > y1 - 1;
      return C('path', edge ? 1 : h < 0.2 ? 2 : 3);
    };
  }

  function sceneFor(items, pad, opt = {}) {
    // items: [{b, X, Y, front}] -> fit scene to their pieces
    const pcs = [];
    for (const it of items) {
      it.b.uid = it.b.uid || UID++;
      it.b.lod = it.lod | 0;
      const p = PG.buildPieces(it.b, it.X, it.Y, { front: it.front || 'py', lod: it.lod | 0 });
      it.pieces = p; pcs.push(...p);
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const pc of pcs) { pc.bb = PG.pieceBBox(pc); const s = PG.projectBox(pc.bb, 0, 0); x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[2]); y1 = Math.max(y1, s[3]); }
    const W = opt.W || (x1 - x0 + 2 * pad), H = opt.H || (y1 - y0 + 2 * pad);
    const sc = new PG.Scene(W, H, opt.W ? Math.round(W / 2 - (x0 + x1) / 2) : pad - x0, opt.H ? H - pad - y1 : pad - y0);
    sc.add(pcs);
    return sc;
  }

  function flatten(sc, bg) {
    const rr = PG.render(sc);
    const out = PG.post(sc, rr);
    if (bg !== undefined) for (let i = 0; i < out.length; i++) if (rr.cls[i] === 0) out[i] = bg;
    return { W: sc.w, H: sc.h, buf: out, rr };
  }

  // blit helper for sheets
  function blit(dst, DW, src, SW, SH, x, y) {
    for (let j = 0; j < SH; j++) for (let i = 0; i < SW; i++) {
      const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= DW) continue;
      dst[Y * DW + X] = src[j * SW + i];
    }
  }

  function single(kind, size, seed, opt = {}) {
    const b = PG.genBuilding(kind, size, seed);
    PG.adapt([{ b, x: 0 }]);
    const sc = sceneFor([{ b, X: 0, Y: 0, front: opt.front || 'py' }], 6, opt);
    sc.ground = lotGround(-3, -3, b.w + 4, b.d + 5);
    signSprite(sc, b);
    return flatten(sc, opt.bg);
  }

  function test(outDir, png) {
    const bg = C('pale', 4);
    const cells = [];
    const kinds = ['cottage', 'photo', 'book', 'store', 'smithy', 'clock'];
    for (const k of kinds) for (const s of ['S', 'M', 'L']) cells.push(single(k, s, 3, { W: 96, H: 130, bg }));
    const CW = 96, CH = 130, cols = 6, rows = 3;
    const W = CW * cols, H = CH * rows, buf = new Uint8Array(W * H).fill(bg);
    cells.forEach((c, i) => blit(buf, W, c.buf, c.W, c.H, (Math.floor(i / 3)) * CW, (i % 3) * CH));
    png(outDir + '/test.png', W, H, buf, 3);
  }

  // ---- contact sheet: one kind, rows S/M/L, 8 seeds each
  const LABEL = { cottage: 'COTTAGE', photo: 'PHOTO', book: 'BOOKS', store: 'STORE', smithy: 'SMITHY', clock: 'CLOCK' };
  function sheet(kind, seeds, opt = {}) {
    const bg = opt.bg !== undefined ? opt.bg : C('pale', 4), ink = C('ink', 1);
    const CW = 104, CH = 186, top = 14, cols = seeds.length;
    const W = CW * cols + 8, H = top + CH * 3 + 4, buf = new Uint8Array(W * H).fill(bg);
    PG.text(buf, W, H, 6, 4, LABEL[kind] + '  S/M/L X ' + cols + ' SEEDS', ink);
    ['S', 'M', 'L'].forEach((size, row) => {
      seeds.forEach((seed, col) => {
        const c = single(kind, size, seed, { W: CW, H: CH - 8, bg });
        blit(buf, W, c.buf, c.W, c.H, 4 + col * CW, top + row * CH);
        PG.text(buf, W, H, 4 + col * CW + 4, top + row * CH + CH - 9, size + ' #' + seed, C('stone', 1));
      });
    });
    return { W, H, buf };
  }

  // ---- packed row: the same buildings alone vs wall-to-wall after adapt()
  const MIX = [['cottage', 'S'], ['cottage', 'M'], ['photo', 'M'], ['cottage', 'S'], ['book', 'L'], ['store', 'M'], ['cottage', 'L'], ['clock', 'M'], ['smithy', 'S'], ['cottage', 'M'], ['photo', 'L'], ['book', 'S']];
  function rowSpecs(seed, n) {
    const r = PG.rng(seed * 31 + 7), list = [];
    for (let i = 0; i < n; i++) { const m = MIX[(r.int(0, MIX.length - 1))]; list.push([m[0], m[1], seed * 100 + i]); }
    return list;
  }
  function row(seed, n, packed, opt = {}) {
    const specs = rowSpecs(seed, n);
    const items = [];
    let x = 0;
    const row = specs.map(([k, sz, sd]) => ({ b: PG.genBuilding(k, sz, sd) }));
    if (packed) { row.forEach(it => { it.x = x; x += it.b.w; }); PG.adapt(row, { gh: 24, fh: 19 }); }
    else { row.forEach(it => { it.x = x; x += it.b.w + 6; }); row.forEach(it => PG.adapt([it])); }
    const street = 12;
    row.forEach(it => items.push({ b: it.b, X: it.x, Y: street - it.b.d }));
    const sc = sceneFor(items, 8, opt);
    items.forEach(it => signSprite(sc, it.b));
    sc.ground = (gx, gy) => {
      if (gy > street + 6 || gy < street - 20 || gx < -4 || gx > x + 4) return -1;
      const a = Math.floor(gx), b = Math.floor(gy), h = PG.ihash(a, b, 5);
      if (gy > street) return C('path', h < 0.22 ? 2 : h > 0.9 ? 4 : 3);
      return C('grass', h < 0.1 ? 3 : 2);
    };
    return flatten(sc, opt.bg);
  }

  // Two short streets per block. Reserve the southeast block for the market.
  const TOWN = { Lx:150, Ly:150, rowGap:25, street:6, cross:[44,94], crossW:6,
    plaza:[100,100,149,149], near:382, horizon:-15 };
  function townLayout(seed) {
    const T=TOWN, r=PG.rng(seed*977+3), rows=[], all=[];
    for(let j=0;j<3;j++) for(let i=0;i<3;i++){
      if(i===2 && j===2)continue;
      const turn=(i+j)%2===1, front=turn?'px':'py';
      const start=(turn?j:i)*50, normal=(turn?i:j)*50;
      for(let line=0;line<2;line++){
        const S=normal+19+line*25, items=[], id=rows.length;
        const passage=line===1 && (id===3 || id===9 || id===11 || id===15);
        let x=start;
        for(let n=0;n<4;n++){
          const biz=r.chance(.42), landmark=i===1 && j===1 && line && n===1;
          let kind=biz?r.pick(['book','photo','store','smithy']):'cottage';
          let size=r.pick(['S','S','M','M','L']);
          if(landmark){kind='clock'; size='L';}
          else if(passage && n<2){size='M';kind=n?'photo':'book';}
          const b=PG.genBuilding(kind,size,seed*1000+id*10+n);
          b.uid=1+id*10+n;
          if(x+b.w>start+44)break;
          items.push({b,x,S,front});
          x+=b.w;
          if(!n && passage)x+=10;
        }
        PG.adapt(items,{gh:24,fh:19});
        const last=items.at(-1);
        last.b.corner=true;
        if(passage && items.length>=2){
          const a=items[0], b=items[1];
          // Always attach to the farther owner, built second in the depth order.
          a.b.overAlley=true; a.bridge={width:b.x-a.x-a.b.w, right:b.b.uid};
        }
        for(const it of items){
          it.X=turn?S-it.b.d:it.x; it.Y=turn?it.x:S-it.b.d;
          it.key=it.X+it.Y+(it.b.w+it.b.d)/2;
          all.push(it);
        }
        rows.push({items,S,front,start});
      }
    }
    all.sort((a,b)=>b.key-a.key);
    return {T,all,rows};
  }
  // Open street beneath a timber room. Every voussoir is a solid. No dark decal.
  function bridgePieces(it) {
    const {b,bridge}=it, span=bridge.width, pcs=[];
    function block(x,y,z,X,Y,Z,mat,off=0,top=mat,roof=false){
      const a=b.toWorld(b.w+x,b.d+y,z), c=b.toWorld(b.w+X,b.d+Y,Z);
      const side={t:'mat',mat,off}, cap={t:'mat',mat:top,off};
      const pc=mkBox([...a,...c],{py:side,px:side,pz:cap},b);
      pc.bridge=true; pc.step=b.nf+4; pc.roof=roof;
      pcs.push(pc);
    }
    for(let n=0;n<span*2;n++){
      const x=n/2, dx=(n+.5)/span-1;
      const h=12+Math.round(9*Math.sqrt(1-dx*dx));
      block(x,-5,h,x+.5,0,24,'stone',n%3?0:-1);
      block(x,0,h,x+.5,.5,h+2,'stone',n%2?1:0);
    }
    block(0,-5,24,span,0,38,'cream');
    for(const z of [24,27,36])block(0,0,z,span,.5,z+1,'wood');
    for(const x of [0,span/2,span-.5])block(x,0,24,x+.5,.5,38,'wood');
    for(const x of [2,span-3.5]){
      block(x,0,28,x+2,.5,35,'ink');
      block(x,0,27,x+2.5,1,28,'stone',1);
      block(x+.5,.5,28,x+1,1,35,'wood');
      block(x,.5,32,x+2,1,33,'wood');
    }
    for(let k=0;k<4;k++)block(0,-6+k,38+2*k,span,2-k,40+2*k,'tile2',k%2?-1:0,'tile2',true);
    return pcs;
  }

  function townGround(T, built, seed, time) {
    const horizon = T.horizon;
    return (x, y) => {
      if (x + y < horizon) return -1;
      const a = Math.floor(x), b = Math.floor(y), h = PG.ihash(a, b, 5);
      const inTown = x > -2 && y > -2 && x < T.Lx + 2 && y < T.Ly + 2;
      if (!inTown) {
        // farmland outside the walls: large patches, each with its own crop stripes
        const fx = Math.floor((x + 400) / 22), fy = Math.floor((y + 400) / 18), f = PG.ihash(fx, fy, 31);
        if (f < 0.42 && (x < -8 || y < -8)) {
          const stripe = (f < 0.21 ? Math.floor(x * 1) : Math.floor(y * 1)) % 3 === 0;
          const crop = time === 'dusk' ? 'grass' : f < 0.12 ? 'ochre' : f < 0.27 ? 'sage' : 'grass';
          const edge = ((x + 400) % 22) < 1 || ((y + 400) % 18) < 1;
          if (edge) return C('grass', 1);
          return C(crop, stripe ? (crop === 'grass' ? 1 : 2) : crop === 'ochre' ? 3 : 3);
        }
        return C('grass', h < 0.03 ? 3 : 2);
      }
      const P = T.plaza;
      if (x > P[0] && y > P[1]) { // plaza: big flagstones, lighter centre
        const fx = Math.floor(x / 2), fy = Math.floor(y / 2), joint = x-2*fx < .22 || y-2*fy < .22;
        return C('path', joint ? 2 : PG.ihash(fx, fy, 2) < 0.13 ? 4 : 3);
      }
      const turn=(Math.floor(x/50)+Math.floor(y/50))%2;
      if(x%50>=44 || y%50>=44 || (turn?x:y)%50>=19 && (turn?x:y)%50<25) return cobble(x,y);
      return C('grass', h < 0.04 ? 3 : 2);
    };
  }
  function cobble(x, y) {
    // Stagger the blocks on the world grid. A half-cell here would alias
    // with the 2:1 projection and read as vertical bars on the screen.
    const row=Math.floor(y), u=x+(row&1)*.75;
    const block=Math.floor(u/1.5), h=PG.ihash(block,row,23);
    const joint=u-block*1.5<.22 || y-row<.16;
    return C('path',joint?2:h<.14?4:3);
  }

  function signSprite(sc, b, arr) {
    if (!b.sign || (b.lod | 0) > 0) return;
    const [x, y, z] = b.sign.at;
    (arr || sc.sprites).push({ type: 'grid', x, y, z: z + 4, rows: PG.signRows(b.sign.icon), ax: 5, bias: 7 });
  }
  // One lantern design on the square and along the two street axes.
  function lamp(sc, x, y, sprites) {
    const night = sc.time === 'dusk';
    sprites.push({ type: 'grid', x, y, z: 0, ax: 2, lit: 1, bias: 2,
      rows: ['..k..','.kkk.','kgygk','kgygk','.kkk.','..i..','..i..','..i..','..i..','..i..','.iki.'],
      map: { ...PG.SPRC, g: night ? ['glow',2] : ['ochre',3], y: night ? ['glow',3] : ['cream',4] } });
    if (night) sc.lights.push([x, y, 0, 10]);
  }

  function smokeSprites(sc, b, t, dark) {
    if ((b.lod | 0) >= 2) return;
    // only some hearths are lit at any time (cottages more often): keeps the sky above roofs calm
    if (!b.smokeDark && PG.ihash(b.uid | 0, 17) > (b.kind === 'cottage' ? 0.55 : 0.3)) return;
    for (const s of b.smoke || []) {
      // a short connected column: three overlapping puffs that grow and drift downwind (screen right)
      const near = (b.lod | 0) === 0;
      for (let k = 0; k < 3; k++) {
        const ph = ((t * 0.45 + k / 3 + PG.ihash(b.uid, 0, 2)) % 1);
        const rise = 1.5 + ph * (near ? 11 : 7), drift = ph * ph * (5 + 2 * Math.sin(t + b.uid));
        const dk = dark || b.smokeDark;
        sc.sprites.push({ type: 'puff', x: s[0] + drift * 0.5, y: s[1] - drift * 0.5, z: s[2] + rise, r: (near ? 1.3 : 0.9) + ph * (near ? 1.7 : 1.0), a: ph > 0.75 ? 1 - (ph - 0.75) * 2.4 : 1, c: dk ? C('slate', 2) : C('pale', 3), c2: dk ? C('slate', 1) : C('stone', 3), lit: 1, bias: 3 });
      }
    }
  }

  function addItem(sc, it, T) {
    const near = T.Lx + T.Ly, d = near - (it.X + it.Y + it.b.w + it.b.d);
    it.lod = d < 150 ? 0 : d < 240 ? 1 : 2;
    it.b.uid = it.b.uid || UID++; it.b.lod = it.lod;
    it.pieces = PG.buildPieces(it.b, it.X, it.Y, { front: it.front || 'py', lod: it.lod });
    if(it.bridge) it.pieces.push(...bridgePieces(it));
    sc.add(it.pieces);
    return it;
  }
  // Behind the first fourteen streets a full-size roof would cut through
  // the sky. Build small facades directly, in the same world/depth buffer.
  // The two middle streets keep their addresses. Further blocks form
  // terraces, ten short streets across, receding toward the wall.
  function hillside(sc, it, li, line) {
    const b = it.b, far = li >= 16, scale = far ? .25 : .5;
    const offset = it.x - line.start;
    if (far) {
      // Alternate left and right so the first outlying houses stay
      // clear of the tall roofs in the middle.
      const block = li - 16, pair = Math.floor(block % 10 / 2);
      const column = block % 2 ? 9 - pair : pair, row = Math.floor(block / 10);
      const dx = (column - 4.5) * 24 + .5 * offset;
      const depth = 21 - 10 * row + (offset - 22) * .12;
      it.X = (depth + dx) / 2; it.Y = (depth - dx) / 2;
      it.front = 'py';
    } else {
      it.X = it.x;
      it.Y = line.S + (li === 15 ? 15 : 0);
    }
    it.lod = b.lod = far ? 2 : 1;
    b.w = Math.round(b.w * scale * 2) / 2;
    b.d = Math.round(b.d * scale * 2) / 2;
    it.Y -= b.d;
    b.toWorld = (x, y, z) => [it.X + x, it.Y + y, z];
    const { X, Y } = it, pieces = it.pieces = [];
    function box(x, y, z, w, d, h, material, step) {
      const face = { t: 'mat', mat: material };
      const p = mkBox([X+x,Y+y,z,X+x+w,Y+y+d,z+h], { px:face, py:face, pz:face }, b);
      p.step = step; pieces.push(p);
      return p;
    }
    const fh = far ? 4 : 9, h = fh * b.nf;
    for (let f = 0; f < b.nf; f++) {
      const wall = box(0, 0, f * fh, b.w, b.d, fh, f ? b.wall2 : b.wall, f + 1);
      wall.faces.py = { t: 'distant', mat: f ? b.wall2 : b.wall, fh, left: X };
    }
    const roof = { t: 'mat', mat: b.roofMat }, wall = { t: 'mat', mat: b.wall2 };
    const k = b.k === 2 ? 2 : 3, axis = b.gableFront ? 0 : 1;
    const lo = axis ? Y : X, hi = lo + (axis ? b.d : b.w);
    const ridge = h + k * (hi - lo) / 2;
    pieces.push(PG.makePiece([
      [1,0,0,X+b.w,'px'],[-1,0,0,-X,'nx'],[0,1,0,Y+b.d,'py'],[0,-1,0,-Y,'ny'],[0,0,-1,-h,'nz'],
      [axis ? 0 : k,axis ? k : 0,1,h+k*hi,axis ? 'sy' : 'sx'],
      [axis ? 0 : -k,axis ? -k : 0,1,h-k*lo,'back']
    ], { px:wall, py:wall, sx:roof, sy:roof }, { b, X, Y, step: b.nf + 1 }));
    if (b.chim.n || b.kind === 'smithy') {
      const x = b.w / 2, y = b.d / 2, tip = ridge + (far ? 2 : 4);
      box(x-.5, y-.5, h, 1, 1, tip-h, 'stone', b.nf + 2);
      b.smoke = [b.toWorld(x, y, tip)];
    }
    sc.add(pieces);
  }

  function town(opts = {}) {
    const seed = opts.seed || 7, N = opts.n ?? 120, time = opts.time || 'day', W = opts.W || 512, H = opts.H || 320;
    const L = townLayout(seed), T = L.T;
    const items = L.all.slice(0, N);
    const near = T.Lx + T.Ly;
    const sc = new PG.Scene(W, H, W / 2 - 2 * (T.Lx - T.Ly), T.near - (T.Lx + T.Ly));
    for (const it of items) addItem(sc, it, T);
    sc.time = time; sc.skyH = sc.oy + T.horizon - 20; sc.horizonY = sc.oy + T.horizon;
    sc.clouds = [[W * 0.18, sc.horizonY * 0.3, 26], [W * 0.62, sc.horizonY * 0.18, 34], [W * 0.88, sc.horizonY * 0.42, 20]];
    sc.ground = townGround(T, items, seed, time);
    sc.haze = [near - 150, near - 240];
    // fountain on the plaza (convex pieces): basin + water + column
    const P = T.plaza, fx = P[0] + 12, fy = P[1] + 11;
    const fb = { uid: 0, lod: 0 };
    const add = (bb, faces) => sc.add([mkBox(bb, faces, fb)]);
    add([fx - 4, fy - 4, 0, fx + 4, fy + 4, 3], { px: { t: 'mat', mat: 'stone', off: 0 }, py: { t: 'mat', mat: 'stone', off: 0 }, pz: { t: 'raw', col: C('blue', 2) } });
    add([fx - 0.5, fy - 0.5, 0, fx + 0.5, fy + 0.5, 9], { px: { t: 'mat', mat: 'stone', off: 0 }, py: { t: 'mat', mat: 'stone', off: 1 }, pz: { t: 'mat', mat: 'stone', off: 0 } });
    add([fx - 1.5, fy - 1.5, 8, fx + 1.5, fy + 1.5, 9], { px: { t: 'mat', mat: 'stone', off: -1 }, py: { t: 'mat', mat: 'stone', off: 0 }, pz: { t: 'raw', col: C('blue', 3) } });
    // trees: gardens behind rows and copses in the fields, never on a future lot
    const r = PG.rng(seed + 99), st = [];
    const lot = (x, y) => L.all.some(it => x > it.X - 1 && x < it.X + (it.front==="px"?it.b.d:it.b.w) + 1.5 && y > it.Y - 1 && y < it.Y + (it.front==="px"?it.b.w:it.b.d) + 1.5);
    for (let c = 0; c < 46; c++) {
      const cx = r.int(-40, T.Lx + 30), cy = r.int(-40, T.Ly + 30);
      const inside = cx > 0 && cy > 0 && cx < T.Lx && cy < T.Ly;
      const inStrip = (cx%25<3 || cy%25<3) && !(cx>100 && cy>100);
      if (inside && !inStrip) continue;
      const n = inside ? r.int(1, 3) : r.int(3, 7);
      for (let k = 0; k < n; k++) {
        const x = cx + r.int(-5, 5), y = cy + r.int(-4, 4);
        if (lot(x, y) || x + y < T.horizon + 6) continue;
        st.push({ type: 'tree', x, y, z: 0, r: r.int(3, 5), h: r.int(2, 3), seed: c * 10 + k, kind: !inside && r.chance(0.35) ? 'fir' : 'oak', bias: 1 });
      }
    }
    for (const [tx, ty] of [[P[0] + 4, P[1] + 6], [P[2] - 4, P[1] + 4], [P[0] + 6, P[3] - 5]]) st.push({ type: 'tree', x: tx, y: ty, z: 0, r: 5, h: 4, seed: tx, bias: 1 });
    // Lanterns framing the fountain and joining the front pavements.
    for (const [x, y] of [[102,118], [119,102], [97,140], [140,97]]) lamp(sc, x, y, st);
    // lamps along the streets (light pools at dusk)
    L.rows.forEach(rw => {
      for (let t = rw.start+6; t < rw.start+44; t += 30) {
        const street=rw.S+4, x=rw.front==='py'?t:street, ly=rw.front==='py'?street:t;
        if (x + ly >= 70) lamp(sc, x, ly, st);
      }
    });
    for (const it of items) signSprite(sc, it.b, st);
    sc.staticSprites = st;
    sc.sprites = st.slice();
    for (const it of items) smokeSprites(sc, it.b, opts.t || 0.3);
    return { sc, items, L, T };
  }
  function mkBox(bb, faces, b) {
    const [x0, y0, z0, x1, y1, z1] = bb;
    return PG.makePiece([[1, 0, 0, x1, 'px'], [-1, 0, 0, -x0, 'nx'], [0, 1, 0, y1, 'py'], [0, -1, 0, -y0, 'ny'], [0, 0, 1, z1, 'pz'], [0, 0, -1, -z0, 'nz']], faces, { b, X: 0, Y: 0, swap: false, step: 0 });
  }
  function renderTown(opts) {
    const { sc } = town(opts);
    const rr = PG.render(sc);
    const out = PG.post(sc, rr, { frame: opts.frame | 0 });
    return { W: sc.w, H: sc.h, buf: out, rr, sc };
  }

  // ---------------------------------------------------------------- construction
  // Real-time rule (captain): cottage ~60 s, shop S/M/L 180/240/300 s. Every part still pops in ~0.35 s
  // of wall-clock time, so the tempo feels snappy at any speed; `speed` only compresses the waits.
  const POP = 0.35, DUST = 0.6;
  function duration(b) { return b.kind === 'cottage' ? 60 : { S: 180, M: 240, L: 300 }[b.size]; }
  function makeSite(it, t0, from, starterDuration) {
    const b = it.b, pcs = it.pieces;
    const steps = [...new Set(pcs.map(p => p.step))].sort((a, c) => a - c);
    const dur = starterDuration || duration(b), walk = starterDuration ? 1.2 : Math.min(0.08 * dur, 8);
    const stepT = {};
    steps.forEach((s, k) => { stepT[s] = t0 + walk + (dur * 0.92 - walk) * (steps.length === 1 ? 0 : k / (steps.length - 1)); });
    // anchor per step: bottom centre of that step's pieces
    const anchor = {};
    for (const s of steps) {
      const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (const p of pcs) if (p.step === s) { const q = p.bb || (p.bb = PG.pieceBBox(p)); for (let i = 0; i < 3; i++) { bb[i] = Math.min(bb[i], q[i]); bb[i + 3] = Math.max(bb[i + 3], q[i + 3]); } }
      anchor[s] = bb;
    }
      let top = 0; for (const p of pcs) top = Math.max(top, (p.bb || PG.pieceBBox(p))[5]);
    const to = b.toWorld ? b.toWorld(b.w / 2, b.d + (b.jetty ? 2.5 : 2), 0) : [it.X + b.w / 2, it.Y + b.d + 2, 0];
    return { it, b, pcs, t0, dur, walk, steps, stepT, anchor, top, from: from || [to[0] + 30, to[1], 0], to, end: t0 + dur };
  }
  // Only compress the waits. Short sites need room for the last pop and
  // its neighbouring part, even when a recording requests 30× playback.
  function tempo(site, speed) {
    const interval = (.92 * site.dur - site.walk) / Math.max(1, site.steps.length - 1);
    return { walk: Math.max(1.20, site.walk / speed),
      buildSpeed: Math.min(speed, interval / .40, site.dur * .08 / .36) };
  }

  function popScale(tau) {
    // squash & stretch keyframes: 0 -> 1.24 -> 0.88 -> 1.05 -> 1
    const K = [[0, 0.0], [0.32, 1.24], [0.56, 0.88], [0.78, 1.05], [1, 1]];
    for (let i = 1; i < K.length; i++) if (tau <= K[i][0]) { const [t0, a] = K[i - 1], [t1, c] = K[i]; const f = (tau - t0) / (t1 - t0), e = f * f * (3 - 2 * f); return a + (c - a) * e; }
    return 1;
  }
  // Apply the site state at sim time `t` (seconds) to its pieces and push its sprites. `speed` = sim s per wall s.
  function siteFrame(site, t, speed, sc, still = false) {
    const sp = Math.max(1, speed);
    const done = t >= site.end;
    for (const p of site.pcs) {
      p.anim = null; p.ghost = false; p.hidden = false;
      if (t < site.t0) { p.hidden = true; continue; }
      const tk = site.stepT[p.step];
      if (t < tk) { p.ghost = true; continue; }
      const wall = (t - tk) / sp, tau = wall / POP;
      if (!still && tau < 1) {
        const a = site.anchor[p.step], sz = Math.max(0.02, popScale(tau)), sxy = Math.max(0.84, Math.min(1.18, 1 / Math.sqrt(Math.max(sz, 0.5))));
        p.anim = { ax: (a[0] + a[3]) / 2, ay: (a[1] + a[4]) / 2, az: a[2], sx: sxy, sy: sxy, sz };
      }
    }
    if (t < site.t0) return;
    const spr = sc.sprites;
    // dust puffs ring the base of each part as it lands
    for (const s of site.steps) {
      const wall = (t - site.stepT[s]) / sp; if (still || wall < 0 || wall > DUST) continue;
      const a = site.anchor[s], f = wall / DUST, n = site.b.lod === 2 ? 6 : 10;
      for (let k = 0; k < n; k++) {
        const ang = k / n * Math.PI * 2 + s, cx = (a[0] + a[3]) / 2, cy = (a[1] + a[4]) / 2;
        const rx = (a[3] - a[0]) / 2 + 0.5 + f * 3, ry = (a[4] - a[1]) / 2 + 0.5 + f * 3;
        spr.push({ type: 'puff', x: cx + Math.cos(ang) * rx, y: cy + Math.sin(ang) * ry, z: a[2] + 1 + f * 4, r: (1.6 + f * 2.2) * (n === 6 ? .6 : 1), a: f < 0.5 ? 1 : 1 - (f - 0.5) * 1.8, c: C('cream', 4), c2: C('path', 3), bias: 2 });
      }
    }
    // worker: walk in, then hammer until done; one spark per hit
    if (!done) {
      const wt = (t - site.t0) / Math.max(0.001, site.walk), wall = (t - site.t0) / sp;
      let x, y, fr;
      if (still) { [x, y] = site.to; fr = 2; }
      else if (wt < 1) { x = site.from[0] + (site.to[0] - site.from[0]) * wt; y = site.from[1] + (site.to[1] - site.from[1]) * wt; fr = Math.floor(wall / 0.14) % 2; }
      else { x = site.to[0]; y = site.to[1]; fr = 2 + (Math.floor(wall / 0.22) % 2); }
      spr.push({ type: 'grid', x, y, z: 0, rows: PG.SPR.worker[fr], ax: 2, bias: 2, lit: 1 });
      if (fr === 3) spr.push({ type: 'px', x: x - 0.6, y: y - 1.2, z: 6, col: C('glow', 3), lit: 1, bias: 3 });
    }
    // gauge above the site
    const gw = still ? !done : t < site.end + 0.6 * sp;
    if (gw) {
      const cx = (site.anchor[site.steps[0]][0] + site.anchor[site.steps[0]][3]) / 2, cy = (site.anchor[site.steps[0]][1] + site.anchor[site.steps[0]][4]) / 2;
      const p = Math.min(1, (t - site.t0) / site.dur);
      spr.push({ type: 'gauge', x: cx, y: cy, z: site.top + 10, w: 30, p, ui: 1, done: p >= 1 });
    }
    // finishing sparkle
    const after = (t - site.end) / sp;
    if (!still && after >= 0 && after < 0.6) {
      const cx = (site.anchor[site.steps[0]][0] + site.anchor[site.steps[0]][3]) / 2, cy = (site.anchor[site.steps[0]][1] + site.anchor[site.steps[0]][4]) / 2;
      for (let k = 0; k < 6; k++) {
        const ang = k / 6 * Math.PI * 2 + after * 6, r = 3 + after * 8;
        const bright = Math.abs(after - .10 - (k % 3) * .12) < .11;
        spr.push({ type: 'grid', x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, z: site.top + 2 + after * 6,
          rows: bright ? ['.g.', 'gwg', '.g.'] : ['g'], ax: bright ? 1 : 0, ui: 1 });
      }
    }
  }

  // screen rectangle a site can touch this frame: its pieces, the cast shadow to the right, gauge above
  function siteRegion(sc, site) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const p of site.pcs) { const s = PG.projectBox(p.bb || (p.bb = PG.pieceBBox(p)), sc.ox, sc.oy); x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[2]); y1 = Math.max(y1, s[3]); }
    const h = site.top;
    return [Math.floor(x0 - 12), Math.floor(y0 - 26), Math.ceil(x1 + h * 1.4 + 12), Math.ceil(y1 + 10)];
  }

  // ---- construction demo: a street where new lots fill one after another (sped up)
  function demo(opt = {}) {
    const seed = opt.seed || 11, W = opt.W || 416, H = opt.H || 256;
    const plan = opt.plan || [['cottage', 'M', 0], ['book', 'M', 0], ['cottage', 'S', 0], ['clock', 'S', 0], ['cottage', 'M', 1], ['photo', 'M', 1], ['cottage', 'S', 1], ['smithy', 'M', 1]];
    const row = plan.map(([k, sz], i) => ({ b: PG.genBuilding(k, sz, seed * 100 + i), build: plan[i][2] }));
    let x = 0; row.forEach(it => { it.x = x; x += it.b.w; });
    PG.adapt(row, { gh: 24, fh: 19 });
    const street = 30;
    const sc = new PG.Scene(W, H, 0, 0);
    const items = row.map(it => ({ b: it.b, X: it.x, Y: street - it.b.d, build: it.build }));
    // a finished row behind gives the street context
    const back = rowSpecs(seed + 5, 9).map(([k, sz, sd]) => ({ b: PG.genBuilding(k, sz, sd) }));
    let bx = -6; back.forEach(it => { it.x = bx; bx += it.b.w; });
    PG.adapt(back, { gh: 24, fh: 19 });
    back.forEach(it => items.push({ b: it.b, X: it.x, Y: street - 23 - it.b.d, build: 0 }));
    for (const it of items) { it.b.uid = it.b.seed; it.b.lod = 0; it.pieces = PG.buildPieces(it.b, it.X, it.Y, { front: 'py', lod: 0 }); sc.add(it.pieces); }
    // camera: centre on the lots that will be built
    const nb = row.filter(it => it.build), cx = nb.length ? (nb[0].x + nb[nb.length - 1].x + nb[nb.length - 1].b.w) / 2 : x / 2, cy = street - 6;
    sc.ox = Math.round(W * 0.5 - 2 * (cx - cy)); sc.oy = Math.round(H * 0.7 - (cx + cy));
    sc.ground = (gx, gy) => {
      const a = Math.floor(gx), b = Math.floor(gy), h = PG.ihash(a, b, 5);
      if (gy >= street && gy < street + 6) return cobble(gx, gy);
      if (gy >= street - 23 && gy < street - 18) return cobble(gx, gy);
      if (gy >= street + 6 && gy < street + 7) return C('stone', 2);
      return C('grass', h < 0.04 ? 3 : 2);
    };
    sc.sprites = [];
    const trees = [[x + 4, street - 3], [x + 8, street + 12], [x * 0.55, street + 12], [x * 0.3, street - 11], [x * 0.8, street - 10], [x + 2, street - 9]];
    const sites = [];
    const speed = opt.speed || 30;
    let tStart = 0.6 * speed; // sim seconds
    items.forEach(it => {
      if (!it.build) return;
      const st = makeSite(it, tStart, [x + 14, street + 3, 0]);
      sites.push(st);
      tStart += st.dur * 0.55; // the next order arrives before this one finishes: overlapping sites
    });
    const total = (sites.length ? sites[sites.length - 1].end : 0) / speed + 1.6;
    function frame(w) {
      const t = w * speed;
      sc.sprites = [];
      for (const it of items) if (!it.build) { smokeSprites(sc, it.b, w * 0.5); signSprite(sc, it.b); }
      for (const st of sites) { siteFrame(st, t, speed, sc); if (t > st.end) { smokeSprites(sc, st.b, w * 0.5); signSprite(sc, st.b); } }
      for (const [tx, ty] of trees) sc.sprites.push({ type: 'tree', x: tx, y: ty, z: 0, r: 4, h: 3, seed: tx | 0, bias: 1 });
      sc.frame = Math.floor(w * 8);
      const rr = PG.render(sc);
      return PG.post(sc, rr);
    }
    return { sc, items, sites, frame, total, speed };
  }

  return { tempo, hillside, lamp, bridgePieces, townGround, lotGround, sceneFor, flatten, blit, single, test, sheet, row, rowSpecs, LABEL, town, townLayout, renderTown, smokeSprites, mkBox, duration, makeSite, siteFrame, popScale, POP, demo, cobble, addItem, siteRegion, signSprite };
});
