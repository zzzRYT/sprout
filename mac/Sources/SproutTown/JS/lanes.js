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
        // Snow fills the furrows and leaves the ears, so the ripe part still shows.
        const cover=sc.climate?sc.climate.cover:0;
        const buried=cover>.2&&(shade<(cover>.65?3:2)||P.ihash(i,7)<cover*.55);
        const c=buried?C('snow',shade+1):C(j<count?'harvest':'crop',shade);
        buf[i]=sc.time==='dusk'?P.NIGHT[c]:c;
      }
    };
  }

  // The woods of the old art: trees strewn evenly over the canvas.
  function scatter(sc, o, road, active, inset) {
    const st=sc.staticSprites;
    const rng=P.rng(o.townSeed+933), trees=[];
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
        wild:1,map:{s:['green',1],v:['grass',3],g:['green',2],w:rng.f()<.8?['cream',4]:['rose',3],y:['glow',3]},bias:1});
    }
    st.push(...trees);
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
    // Asked for every pixel of ground, so it walks one flat list.
    const strips=Float64Array.from(paths.flat());
    const road=(x,y,m=0)=>{
      for(let k=0;k<strips.length;k+=4) if(x>=strips[k]-m&&y>=strips[k+1]-m&&x<strips[k]+strips[k+2]+m&&y<strips[k+1]+strips[k+3]+m) return true;
      return false;
    };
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
    const inset=Math.max(0,398-Math.floor(o.W/2));
    if(o.classic) scatter(sc,o,road,active,inset); else root.Country.lay(sc,o,{road,active,plots,inset});
    // The outermost streets towards us, where nothing stands in front.
    sc.fronts=[...active].flatMap(id=>{ const i=id%5, j=Math.floor(id/5), x=48*i, y=48*j;
      return [i>3||!active.has(id+1)?[[x+48,y],[x+48,y+48]]:0, active.has(id+5)?0:[[x,y+48],[x+48,y+48]]].filter(Boolean); });
    // The old woods have neither bridge nor pasture, and a narrow canvas cuts some of it off: use the front streets then.
    const spots=sc.spots||{};
    sc.spots={};
    ['log','cart','sheep','kitten'].forEach((kind,k)=>{
      const p=spots[kind], X=p&&2*(p[0]-p[1])+sc.ox, [[x,y],[a,b]]=sc.fronts[k%sc.fronts.length];
      sc.spots[kind]=p&&X>16&&X<o.W-22?p:[(x+a)/2+(x===a?1.5:k*3),(y+b)/2+(x===a?k*3:1.5)];
    });
    sc.corners=[[112.5,138.5],[128.5,139.5]];
    return sc;
  }

  function adapt(b,lot) {
    b.w=lot.width;
    b.d=Math.min(16,b.d);
    b.lean=false;
    if (!b.biz) b.timber=true;
    if (b.kind==='book') delete b.feat.oriel;
    if (low(lot)) b.nf=1;
    b.scale=scale(b);
  }
  // The two blocks behind the square stay low, and only some back rows turn their last house to the side street.
  const low=lot=>[1,5].includes(lines[lot.line].id) && !lines[lot.line].row;
  const last=lot=>{ const l=lines[lot.line]; return l.row===1 && l.id%3===0 && lot===lots[l.first+l.count-1]; };
  const scale=b=>b.nf>=4?.42:b.nf===3?.52:b.nf===2?.60:.69;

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
        crowd.push({...root.Folk.person(id,x,y,{pose:o.resting?'rest':pose,back:l.dx+l.dy<0,left:l.dx<l.dy,weather:o.weather}),id});
        break;
      }
    }
    for(const p of crowd.sort((a,b)=>a.x+a.y-b.x-b.y)){
      if(o.resting) sc.sprites.push({type:'grid',x:p.x,y:p.y,z:0,ax:7,bias:1,
        rows:['wwwwwwwwwwwwwww','kkkkkkkkkkkkkkk','wwwwwwwwwwwwwww','kkkkkkkkkkkkkkk','.k...........k.','.k...........k.'],map:{k:['wood',0],w:['wood',4]}});
      sc.sprites.push(p);
      root.Helper.mood(sc,p,o,t);
    }
    // Copied materials wait beside the well as a stack of logs, at most nine: rows of four, three and two.
    for(let n=0;n<Math.min(o.materials,9);n++){
      const row=n<4?0:n<7?1:2;
      sc.sprites.push({type:'grid',x:119,y:137,z:0,ax:10-4*(n-[0,4,7][row])-2*row,ay:-4*row,bias:2,
        rows:['.kkk.','kooyk','koyyk','kwook','.kkk.'],map:{k:['wood',0],w:['wood',1],o:['wood',3],y:['ochre',3]}});
    }
    // The well freezes over once the snow lies thick.
    if(!(sc.climate&&sc.climate.cover>=.5)) for(let i=0;i<6;i++){
      const a=i*Math.PI/3,u=(t*1.05+i*.39)%1;
      sc.sprites.push({type:'px',x:120+Math.cos(a)*3*u,y:128+Math.sin(a)*3*u,z:10+u*(10-17*u),col:C('sky',i%2+1),lit:1,bias:2});
    }
  }

  root.Lanes={lines,lots,plan,mergeSite,landscape,life,adapt,scale,low,last,fields};
})(this);
