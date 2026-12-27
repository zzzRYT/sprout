p='js/pixelgen.js'; s=open(p).read()
def sub(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a); s=s.replace(a,b)
# a face made for the dark side also remembers its sunlit colour
sub("if (this.cls === 'R') { this.lit[i] = this.sh[i] = C(m.r, m.d + (off | 0)); }","if (this.cls === 'R') { this.lit[i] = C(m.r, m.l + (off | 0)); this.sh[i] = C(m.r, m.d + (off | 0)); }")
sub("""          const surf = best.faces[fid];
          const fw = best.swap ? (SWAPID[fid] || fid) : fid;
          const fc = FACE_CLASS[fw] || 'R';
          let lx = hx - best.X, ly = hy - best.Y;""","""          const nx = best.P[bf * 4], ny = best.P[bf * 4 + 1];
          const fc = fid === 'tl' ? 'R' : Math.abs(nx) + Math.abs(ny) < 1e-6 ? 'T' : ny > nx ? 'L' : 'R';
          const [face, surf] = facing(best, fid);
          const vx = hx, vy = hy; if (scene.turn) [hx, hy] = unturn(hx, hy, scene.turn); if (best.spin) [hx, hy] = unturn(hx - best.spin[1], hy - best.spin[2], best.spin[0]);
          let lx = hx - best.X, ly = hy - best.Y;""")
sub("const c = shade(best, surf, fid, fc, lx, ly, hz, sh, px, py);","const c = best.skin ? skinned(best, fid, fc, hx, hy, hz, vx, vy, sh) : shade(best, surf, face, fc, lx, ly, hz, sh, px, py);")
sub("const gcol = groundFn(gxw, gyw, px, py, scene);","const g = scene.turn ? unturn(gxw, gyw, scene.turn) : [gxw, gyw], gcol = groundFn(g[0], g[1], px, py, scene);")
sub("R.col = sh ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;","R.col = sh || fc === 'R' ? tx.sh[i] : tx.lit[i]; R.em = tx.em[i]; return R;",2)
sub("v = Math.floor((y - surf.ridge) * (2 + surf.k) + 1e-6); }","v = Math.floor(Math.abs(y - surf.ridge) * (2 + surf.k) + 1e-6); }")
sub("v = Math.floor((x - surf.ridge) * (2 + surf.k) + 1e-6); }","v = Math.floor(Math.abs(x - surf.ridge) * (2 + surf.k) + 1e-6); }")
sub("  // How willingly snow lies here","""  // The town seen from another corner: every solid is turned by quarters, and a point on it is turned back before it is painted.
  const quarter = (x, y, q) => q === 1 ? [-y, x] : q === 2 ? [-x, -y] : q === 3 ? [y, -x] : [x, y];
  const unturn = (x, y, q) => quarter(x, y, (4 - q) % 4);
  function turn(pc, q) {
    const P = pc.P; for (let i = 0; i < P.length; i += 4) [P[i], P[i + 1]] = quarter(P[i], P[i + 1], q);
    pc.bb = null; pc.at = null; pc.turned = q; return pc;
  }
  // One building turned by quarters on its own spot: made at the origin, then set down with its corner at (tx, ty).
  function settle(pc, k, tx, ty) {
    const P = pc.P; for (let i = 0; i < P.length; i += 4) { [P[i], P[i + 1]] = quarter(P[i], P[i + 1], k); P[i + 3] += P[i] * tx + P[i + 1] * ty; }
    pc.bb = null; pc.at = null; pc.spin = [k, tx, ty]; return pc;
  }
  // Where a point of the building's own plan lies once it is set down and the town is turned.
  function seen(pc, x, y) { if (pc.spin) { [x, y] = quarter(x, y, pc.spin[0]); x += pc.spin[1]; y += pc.spin[2]; } return quarter(x, y, pc.turned | 0); }
  // Walls and slopes that nobody could see borrow the picture of the side across.
  const ACROSS = { nx: ['px', 'py'], ny: ['py', 'px'], px: ['nx', 'py'], py: ['ny', 'px'], sxn: ['sx', 'sy'], syn: ['sy', 'sx'], hxn: ['hx', 'sx', 'hy'], hyn: ['hy', 'sy', 'hx'], back: ['sy', 'sx'], q: ['hx', 'hy', 'sy', 'sx'] };
  function facing(pc, fid) {
    if (pc.faces[fid]) return [fid, pc.faces[fid]];
    const known = pc.far || (pc.far = {}); return known[fid] || (known[fid] = across(pc, fid));
  }
  function across(pc, fid) {
    const f = pc.faces, h = pc.b && pc.b.house;
    if (h && /^b[1-4]$/.test(fid)) { // the far leaves of a curb roof: the near ones, mirrored about the house
      const both = f.sx && f.sy, id = fid === 'b1' ? f.sy ? 'sy' : 'sx' : fid === 'b2' ? both ? 'sx' : f.hy ? 'hy' : 'hx' : fid === 'b3' ? 'hy' : 'hx';
      if (f[id]) return [id, { ...f[id], ridge: (f[id].axis === 'x' ? pc.b.d : pc.b.w) - f[id].ridge }];
    }
    if (h && fid === 'n1') for (const id of ['py', 'px']) if (f[id] && f[id].t === 'wall') return [id, f[id]];
    // The far gable of a house whose street gable is a separate stepped wall: plain wall, not eaves board.
    const end = fid === 'ny' ? f.sx && f.py : fid === 'nx' ? f.sy && f.px : null;
    if (h && end && end.t === 'fascia') return [fid, { t: 'mat', mat: h.upper || h.wall }];
    for (const id of ACROSS[fid] || []) if (f[id]) return [id, f[id]];
    if (pc.behind && pc.behind[fid]) return [fid, pc.behind[fid]];
    if (pc.b && pc.b.roofMat && /^(sxn|syn|a1|a2|back|hxn|hyn)$/.test(fid)) return [fid, { t: 'mat', mat: h ? h.roof : pc.b.roofMat, pat: 'rows' }];
    return [fid, f.px || f.py || f.pz];
  }
  // A roof built as two leaves: the far one takes the tiles of the near one, which was laid just before it.
  function backs(pieces) {
    let sy = null, sx = null;
    for (const pc of pieces) {
      if (pc.faces.sy && pc.faces.sy.t === 'roof') sy = pc.faces.sy; if (pc.faces.sx && pc.faces.sx.t === 'roof') sx = pc.faces.sx;
      pc.behind = { syn: sy, sxn: sx, hyn: sy, hxn: sx };
    }
    return pieces;
  }
  // A solid painted by one rule for all its sides: skin(face, x, y, z, round) gives [material, step, light].
  function skinned(pc, fid, fc, x, y, z, vx, vy, sh) {
    const R = SH, o = pc.round; let m, i;
    if (o && fid === 'tl') {
      const [cx, cy] = seen(pc, o.x, o.y), a = vx - vy - cx + cy, f = (a / Math.max(.3, o.r(z) * Math.SQRT2) + 1) / 2;
      const s = pc.skin(fid, x, y, z, { a: Math.floor(2 * a), f, angle: Math.atan2(y - o.y, x - o.x) });
      R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; i = (f < .14 ? m.l : f < .42 ? m.l + 1 : f < .66 ? m.l : f < .86 ? m.d : m.d - 1) + s[1];
    } else {
      const s = pc.skin(fid, x, y, z); R.em = s[2] | 0; if (s[0] === '#') { R.col = s[1]; return R; }
      m = MAT[s[0]]; i = (fc === 'T' ? sh ? m.d : m.l + 1 : fc === 'L' ? sh ? m.d : m.l : m.d) + s[1];
    }
    R.col = C(m.r, i); return R;
  }
  // How willingly snow lies here""")
sub("LANDMARKS, genLandmark, RAMPS,","LANDMARKS, genLandmark, turn, quarter, unturn, settle, backs, RAMPS,")
sub("    puddle: ['3a5678',","    lake: ['1d4f8f', '2f74c4', '4d9be6', '8fd3ff', 'e4f7ff'],\n    puddle: ['3a5678',")
sub("const a = (x - y - surf.cx + surf.cy) * (pc.swap ? -1 : 1), half","let dx = x - surf.cx, dy = y - surf.cy; if (pc.swap) [dx, dy] = [dy, dx]; [dx, dy] = quarter(dx, dy, (pc.turned | 0) + (pc.spin ? pc.spin[0] : 0) & 3);\n      const a = dx - dy, half")
open(p,'w').write(s)
