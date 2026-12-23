/* Block addresses are fixed before the first order. Keep a pair of whole blocks for the two largest
 * landmarks. Their inner alleys close during the merge, so walkers always use the perimeter there. */
(function (root) {
  'use strict';
  const P = root.PixelGen, S = root.Scenes, { C, ihash } = P;
  const blocks = [12,11,7,13,17,6,8,16,18,10,2,14,22,5,1,9,21,3,15,19,23];
  const lines = [], lots = [];
  for (const id of blocks) {
    const i = id % 5, j = Math.floor(id / 5);
    const full = id === 11 || id === 7;
    const turn = (i+j)%2 && !full;
    const a = 48*(turn ? j : i), b = 48*(turn ? i : j);
    for (let row = 0; row < 2; row++) {
      const wide = full || (!row && [12,13,17,6,8,16,18].includes(id));
      const widths = id === 12 && row ? [9,9] : wide ? [19,19] : [13,14,13];
      const line = lines.length;
      lines.push({ i,j,id,full,wide,row,start:a,front:turn?'px':'py',S:b+(id===12 && !row ? 20 : 21.5)+24*row,
        first:lots.length, count:widths.length });
      let x = a + (wide ? 5 : 4);
      for (const width of widths) {
        lots.push({ line, width, x });
        x += width + (id === 12 && row ? 15 : 0);
      }
    }
  }

  const siteX = (l, type) => l.start+(48-P.LANDMARKS[type].w)/2;

  /* Where each saved lot stands. Lots normally take the addresses in order. Landmarks merged on the streets of 0.4
   * move to the first blocks that fit, together with the lots they stand on; lots beyond the block's width go to the
   * far end. The save itself never changes. null when the town cannot be laid out here. */
  function plan(count, monuments) {
    if (count > lots.length) return null;
    const slots = Array(count).fill(-1), used = new Set(), moved = {};
    const spare = lots.map((_,i)=>i);
    const settle = (lot,slot) => { slots[lot] = slot; used.add(slot); };
    const extras = [];
    for (const m of monuments) {
      if (m.version !== 'landmarks-1') continue;
      const large = m.size === 'L', width = large ? 4 : 2;
      let li;
      if (m.lots.some(n => slots[n] >= 0 || extras.includes(n))) {
        // Rebuilt after a demolition: only on exactly the block of its predecessor.
        li = lots[Math.max(0,slots[m.lots[0]])].line;
        const block = [...slots.keys()].filter(n => slots[n] >= lines[li].first && slots[n] < lines[li].first+width);
        if (lines[li].full !== large || !block.length || !block.every(n => m.lots.includes(n))) return null;
      } else {
        li = lines.findIndex(l => l.wide && !l.row && l.full === large && !used.has(l.first));
        if (li < 0) return null;
        for (let i=0; i<width; i++) used.add(lines[li].first+i);
        m.lots.slice(0,width).forEach((n,i) => settle(n,lines[li].first+i));
        extras.push(...m.lots.slice(width));
      }
      moved[m.serial] = { lines: large ? [li,li+1] : [li], x: siteX(lines[li],m.type) };
    }
    for (const n of extras) settle(n, spare.findLast(i => !used.has(i)));
    let next = 0;
    for (let n=0; n<count; n++) if (slots[n] < 0) {
      while (used.has(next)) next++;
      slots[n] = next++;
    }
    return JSON.stringify({ slots, moved, far: extras });
  }

  function mergeSite(input, kinds) {
    for (const { type, size } of kinds) {
      const large = size === 'L';
      for (const any of [false,true]) for (const [li, l] of lines.entries()) {
        if (!l.wide || l.full !== large || l.row) continue;
        // Vacant addresses are holes in the list, which every() alone would pass over.
        const row = Array.from({length:large ? 4 : 2},(_,i) => input[l.first+i]);
        if (!row.every(d => d && d.ready && (large || any || d.cottage))) continue;
        return JSON.stringify({ version:'lanes-1', type, lines:large ? [li,li+1] : [li],
          x:siteX(l,type), consumed:row.map(d=>d.serial) });
      }
    }
    return null;
  }

  // Seven shades per crop, from furrow shadow to sunlit rim. Order the ears across each slope.
  const plots = [[58,101,44,18,2],[104,82,44,18,6],[150,101,44,18,4],[210,85,34,14,0],
    [606,89,47,18,5],[652,107,39,15,1],[711,82,36,14,3],[752,100,41,17,7]];
  function fields(sc) {
    const crops = [];
    // Both slopes move in from the sides of a narrow canvas.
    const inset = Math.max(0,398-Math.floor(sc.w/2));
    plots.forEach(([cx,cy,w,h,rank],k)=>{
      for(let y=-h;y<=h;y++) for(let x=-w;x<=w;x++) {
        const u=x/w+y/h, v=x/w-y/h, edge=(1-Math.max(Math.abs(u),Math.abs(v)))*h;
        if(edge<0) continue;
        const across=k%2?u:v, along=k%2?v:u, row=Math.floor((1+across)*h), furrow=row%5;
        const grain=(Math.floor((1+along)*w)+5*Math.floor(row/5)+k*3)%13;
        let shade=[0,1,2,3,2][furrow];
        if((furrow===1&&grain<3)||(furrow===2&&grain>=2&&grain<5)) shade=4;
        if(furrow===3&&grain===4) shade=1;
        if(edge<1.4) shade=y>0?5:6;
        const i=(sc.horizonY-64+cy+y)*sc.w+Math.round(sc.ox)-398+cx+x+(cx<398?inset:-inset);
        crops.push({i,order:rank+(across+1)*.5,shade});
      }
    });
    crops.sort((a,b)=>a.order-b.order);
    return (rr,buf,ripeness)=>{
      const count=Math.round(ripeness*crops.length);
      for (let j=0;j<crops.length;j++) {
        const {i,shade}=crops[j];
        if(rr.cls[i]===2 || rr.ghost[i]) continue;
        const c=C(j<count?'harvest':'crop',shade);
        buf[i]=sc.time==='dusk'?P.NIGHT[c]:c;
      }
    };
  }

  function landscape(o, monuments, active) {
    // Height to spare goes to the sky first, so the town never hangs at the top over an empty wood.
    const sc = new P.Scene(o.W,o.H,Math.round(o.W/2),40+Math.max(0,Math.round((o.H-o.canvas[1])*2/3)));
    sc.horizonY = sc.oy+24;
    sc.time = o.time;
    sc.haze = [85,40];
    sc.staticSprites = [];
    sc.clouds = [[o.W*.18,sc.horizonY*.38,26],[o.W*.62,sc.horizonY*.29,34],[o.W*.88,sc.horizonY*.5,20]];
    root.TownLife.landscape(sc,o.townSeed);
    sc.fields = fields(sc);
    const paths = [], st = sc.staticSprites;
    const closed = new Set(monuments.filter(d=>d.lines.length===2 && d.demolition==null).map(d=>lines[d.lines[0]].id));
    sc.routes = [[[112,137],[112,119],[140,119],[112,119]]];
    for (const l of lines) {
      if(l.row || !active.has(l.id)) continue;
      const x=l.i*48, y=l.j*48;
      paths.push([x-2.5,y-2.5,53,5],[x-2.5,y+45.5,53,5],[x-2.5,y-2.5,5,53],[x+45.5,y-2.5,5,53]);
      sc.routes.push([[x,y],[x+48,y],[x+48,y+48],[x,y+48]]);
      if (l.id===12 || closed.has(l.id)) continue;
      const turn=l.front==='px';
      paths.push(turn?[x+21.5,y,5,48]:[x,y+21.5,48,5]);
      if(!l.full) sc.routes.push(turn?[[x,y],[x+24,y],[x+24,y+48],[x,y+48]]:
        [[x,y],[x+48,y],[x+48,y+24],[x,y+24]]);
    }
    paths.push([98.5,116,43,5.5],[109,121.5,22,20]);
    const road=(x,y,m=0)=>paths.some(([a,b,w,h])=>x>=a-m&&y>=b-m&&x<a+w+m&&y<b+h+m);
    sc.ground=(x,y)=>{
      if(x+y<24) return -1;
      if(road(x,y)) return S.cobble(x,y);
      const h=ihash(Math.floor(x),Math.floor(y),9);
      return C('grass',h<.045?3:h>.99?1:2);
    };
    const stone={t:'mat',mat:'stone',off:0};
    const block=(bb,pz=stone)=>sc.add([S.mkBox(bb,{px:stone,py:{...stone,off:1},pz},{uid:0,lod:0})]);
    block([115,123,0,125,133,2]);
    block([116,124,2,124,132,2.2],{t:'raw',col:C('sky',0)});
    block([119,127,2,121,129,9]);
    block([117.5,125.5,8,122.5,130.5,10],{t:'raw',col:C('sky',1)});
    for(const x of [109,131]) S.lamp(sc,x,121,st);
    for(let x=48;x<=192;x+=48) for(let y=48;y<=192;y+=48) if(road(x,y)) S.lamp(sc,x-3,y+3,st);
    const rng=P.rng(o.townSeed+933), trees=[], inset=Math.max(0,398-Math.floor(o.W/2));
    // Scattered over the canvas, not over a square of ground, whose corners show on very wide displays.
    const anywhere=()=>{ const u=rng.int(-o.W/4-6,o.W/4+6), v=rng.int(24,o.H-sc.oy+12); return [Math.round((u+v)/2),Math.round((v-u)/2)]; };
    const tries=k=>Math.round((o.W/2+12)*(o.H-sc.oy)/2*k);
    for(let t=0,n=tries(.0152);t<n;t++){
      const [x,y]=anywhere();
      if(x+y<52 || road(x,y,2) || trees.some(p=>Math.hypot(p.x-x,p.y-y)<6)) continue;
      if(plots.some(([a,b,w,h])=>Math.abs(398+2*(x-y)-a-(a<398?inset:-inset))/(w+10)+Math.abs(40+x+y-b-8)/(h+12)<1.1)) continue;
      if([...active].some(id=>Math.abs(x-48*(id%5)-24)<24 && Math.abs(y-48*Math.floor(id/5)-24)<24)) continue;
      const r=rng.int(4,8);
      trees.push({type:'tree',x,y,z:0,r,h:Math.floor(r*.66)+1,kind:x+y<82||rng.f()<.4?'fir':'oak',bias:1,seed:t});
    }
    for(let k=0,n=tries(.0217);k<n;k++){
      const [x,y]=anywhere();
      if(x+y<88 || road(x,y,1)) continue;
      st.push({type:'grid',x,y,z:0,ax:2,rows:rng.f()<.36?['.wy..','..g.v','.vss.']:['..v.','vg.g'],
        map:{s:['green',1],v:['grass',3],g:['green',2],w:rng.f()<.8?['cream',4]:['rose',3],y:['glow',3]},bias:1});
    }
    st.push(...trees);
    return sc;
  }

  function adapt(b,lot) {
    b.w=lot.width;
    b.d=Math.min(16,b.d);
    b.lean=false;
    if (!b.biz) b.timber=true;
    if (b.kind==='book') delete b.feat.oriel;
    if ([1,5].includes(lines[lot.line].id) && !lines[lot.line].row) b.nf=1;
    b.scale=scale(b);
  }
  const scale=b=>b.nf>=4?.42:b.nf===3?.52:b.nf===2?.60:.69;

  const caps=[
   ['...kkkkk...','..khhhhbk..','.khhwhhhbk.','.kbbbbbbbbk','..kkkkkkkk.'],
   ['....www....','...kkkkk...','..kwhhhbk..','..khhhhbbk.','..kbbbbbbk.'],
   ['...kkkkk...','..kwhhhbk..','..khhhhbk..','kkkkkkkkkkk','kbhhhhhhhbk'],
   ['....kkk....','...kbhbk...','..kbhhhbk..','.kbhhhhwk..','.kkkkkkkkk.']
  ]
  const face=['..krrssssk.','..krsksksk.','..krsssssk.','...kksskk..']
  const hair=['..krrrrrrk.','..krrrrrrk.','..krrrrrrk.','...krrrrk..']
  const bodies=[
   ['..kcccddk..','..ksccwck..','..ksccwck..','...kdddk...','...kk.kk...','..kk..kk...'],
   ['...kcccdk..','..kcccwcck.','.ksdccwcsk.','..kkdddkk..','..kk..kk...','.kk....kk..'],
   ['...kcccdk..','...kdccck..','...kdcssk..','...kdddkk..','....kkk....','....kkk....'],
   ['..kcccdk...','..kdccwck..','..kdccwcsk.','..kkdddkk..','...kk..kk..','..kk...kk..']
  ]
  const coats=['blue','red','cream','sage','rose','green','ochre','slate'];
  // Residents stop where they are while the user rests, and hurry for two seconds after each app switch.
  let lag=0, seen=0, hurry=-1, switches=null;
  function travelled(o,t) {
    const dt=Math.max(0,t-seen);
    if (o.resting) lag+=dt; else if (t<hurry) lag-=dt;
    seen=t;
    if (switches!=null && o.switches>switches) hurry=t+2;
    switches=o.switches;
    return t-lag;
  }
  function life(sc,o,t,busy) {
    const crowd=[], count=o.everyone?o.population:Math.min(48,o.population), travel=o.reduce?0:travelled(o,t);
    for(let id=0;id<count;id++){
      if(busy.has(id)) continue;
      const path=sc.routes[id%sc.routes.length];
      const pace=5.1+((id*17)%9)*.37;
      const legs=path.map(([x,y],i)=>{
        const [X,Y]=path[(i+1)%path.length], dx=X-x, dy=Y-y;
        return {x,y,dx,dy,duration:Math.hypot(dx,dy)/pace, wait:(i+id)%3===0?.7+id%5*.25:0};
      });
      const period=legs.reduce((sum,l)=>sum+l.duration+l.wait,0);
      let clock=(travel+ihash(id,o.townSeed,16)*period)%period;
      if(clock<0) clock+=period;
      for(const l of legs){
        if(clock>=l.duration+l.wait){clock-=l.duration+l.wait; continue;}
        const u=Math.min(1,clock/l.duration), x=l.x+u*l.dx,y=l.y+u*l.dy;
        const pose=o.resting||u===1?0:Math.floor(clock*8)%4;
        const map={k:['ink',0],w:['cream',4],r:['wood',id%3+1],s:[id%3?'cream':'ochre',3],
          h:[coats[(id+3)%8],3],b:[coats[(id+3)%8],1],c:[coats[id%8],3],d:[coats[id%8],1]};
        let rows=caps[(id+Math.floor(id/8))%4].concat(l.dx+l.dy<0?hair:face,bodies[pose]);
        if(l.dx<l.dy) rows=rows.map(row=>row.split('').reverse().join(''));
        if(o.resting) rows=rows.slice(0,-3).concat(['wwdddddddww','.kk.kk.kk..']);
        crowd.push({type:'grid',x,y,z:pose===2?-1:0,ax:5,rows,map,bias:1,lit:1,upright:true});
        break;
      }
    }
    for(const p of crowd.sort((a,b)=>a.x+a.y-b.x-b.y)){
      if(o.resting) sc.sprites.push({type:'grid',x:p.x,y:p.y,z:0,ax:7,bias:1,
        rows:['wwwwwwwwwwwwwww','kkkkkkkkkkkkkkk','wwwwwwwwwwwwwww','kkkkkkkkkkkkkkk','.k...........k.','.k...........k.'],map:{k:['wood',0],w:['wood',4]}});
      sc.sprites.push(p);
    }
    // Copied materials wait beside the well as a stack of logs, at most nine: rows of four, three and two.
    for(let n=0;n<Math.min(o.materials,9);n++){
      const row=n<4?0:n<7?1:2;
      sc.sprites.push({type:'grid',x:119,y:137,z:0,ax:10-4*(n-[0,4,7][row])-2*row,ay:-4*row,bias:2,
        rows:['.kkk.','kooyk','koyyk','kwook','.kkk.'],map:{k:['wood',0],w:['wood',1],o:['wood',3],y:['ochre',3]}});
    }
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3,u=(t*1.05+i*.39)%1;
      sc.sprites.push({type:'px',x:120+Math.cos(a)*3*u,y:128+Math.sin(a)*3*u,z:10+u*(10-17*u),col:C('sky',i%2+1),lit:1,bias:2});
    }
  }

  root.Lanes={lines,lots,plan,mergeSite,landscape,life,adapt,scale,fields};
})(this);
