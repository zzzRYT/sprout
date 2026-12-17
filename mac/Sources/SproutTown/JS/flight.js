/* Sprout | Transport study. The same clock drives the inline preview and exports.
 * No input files. Counts here select a presentation fixture only.
 * Mac port: plans and paints take the canvas size and launch point (plan.from); a plan with `from` skips the
 * study's Dock vignette; only the original square preview uses recipe-sized bundles. */
(function(root,make){
  if(typeof module==='object' && module.exports) module.exports=make(require('./pixelgen.js'),require('./scenes.js'),require('./life.js'));
  else root.Flight=make(root.PixelGen,root.Scenes,root.TownLife);
})(typeof self!=='undefined'?self:this,function(P,S,Life){
  'use strict';
  const {C}=P, W=512, H=320, source=[487,297], center=[256,160];
  const variants={
    comet:{name:'별빛 궤적', duration:1.56, delay:.14, note:'별 하나가 지붕 위로 길을 내고 재료가 꼬리를 따라옵니다.'},
    shower:{name:'가운데서 사뿐히', duration:2.96, delay:.14, note:'화면 한가운데에서 잠시 모였다가 잎사귀처럼 떨어집니다.'},
    magnet:{name:'자석 마당', duration:1.18, delay:.08, note:'아래쪽에서 살짝 흩어졌다가 빈터로 빠르게 모입니다.'},
    post:{name:'종이비행기 우편', duration:2.38, delay:.19, note:'종이 날개가 짐을 싣고 내려와 마당 위에서 풀어 줍니다.'}
  };
  const recipes={
    cottage:['wood','stone','tile'], photo:['glass','wood','tile','stone'],
    book:['paper','wood','tile','stone'], store:['wood','iron','stone','tile'],
    smithy:['iron','stone','wood'], clock:['brass','stone','glass','tile']
  };
  const names={wood:'목재',tile:'기와',stone:'돌',glass:'유리',paper:'종이',iron:'철',brass:'황동'};
  const pal={k:C('ink',0),i:C('ink',1),s:C('slate',2),v:C('slate',3),a:C('slate',4),w:C('pale',4),
    b:C('blue',1),c:C('sky',0),l:C('sky',1),m:C('sky',2),r:C('tile',2),t:C('tile',3),
    o:C('tile2',3),u:C('wood',1),n:C('wood',2),h:C('wood',4),e:C('cream',3),g:C('gold',2),y:C('gold',3),
    d:C('sage',1),f:C('grass',3),p:C('rose',3),q:C('dusk',3)};
  const sprites={
    wood:['.......kkk..','.....kkhhuk.','...kkhehunk.','.kkhehnnguk.','kehenngnukk.','kheungguk...','kenunukk....','.kukk.......'],
    stone:['...kkkkkk..','.kkwaaaavk.','kwwaaavvvvk','kavvvvvvssk','kvvvvsssisk','ksssssiiik.','.kkkkkkkk..'],
    tile:['....kkkkkk..','..kkyoookrk.','.kotttrrkrk.','ktttrrrkruk.','krrrukkrtk..','.kkktttruk..','..krrruuk...','...kkkkk....'],
    glass:['....kkkkk.','..kkwmllck','kkwwmlwlck','kwmlwwlcbk','klmwwlccbk','klwwlccbbk','kwmlccbbkk','klccbbkk..','kbbbkk....','.kkk......'],
    paper:['..kkkkkkkk.','.kwwwwwwwek','kwweeeweesk','kwwwwwwwesk','keeeeeeewik','kiikkkkiik.','kkkkkkkkk..'],
    iron:['...kkkkkkk..','..kwwwaavsk.','.kavaavvssk.','kaavvvssisk.','kvvvsssiik..','ksssiiikk...','.kkkkkk.....'],
    brass:['...kkk...','.kkgygkk.','.kyyyyok.','kgykuuyok','kyyuuugok','kogguogok','.koyggnk.','.kkogokk.','...kkk...'],
    plane:['..............kkkkk','...........kkkwwwk.','.......kkkkwwwwak..','...kkkkwwwwaaawk...','kkkwwwwaaawwwwk....','.kkkaaiiiwwwwk.....','....kssivvwwk......','.....kisviivk......','.....kvik.kik......','.....kk....kk......'],
    bin:['....iiiiiiii...','..iiwwwwwwwai..','.iwaavvvvvaawi.','.iwisiiiisivwi.','.iaaaaaaaaavvi.','..iwvavavavsi..','..iwvavavavsi..','..iwvavavavsi..','..iwvavavavsi..','..iavavavavsi..','..iavavavavsi..','...ivvvvvvsi...','...iaaaaaasi...','....iiiiiii....']
  };
  const mix=(a,b,u)=>a+(b-a)*u, limit=u=>Math.max(0,Math.min(1,u)), smooth=t=>t*t*(3-2*t);
  const pi=Math.PI, arc=t=>4*t*(1-t);
  const at=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
  function painter(buf,w=W,h=H){
    function px(x,y,c){
      x=Math.round(x);y=Math.round(y);
      if(x>=0 && y>=0 && x<w && y<h)buf[y*w+x]=pal[c];
    }
    function line(x,y,X,Y,c){
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(x-X),Math.abs(y-Y))));
      for(let j=0;j<=n;j++)px(mix(x,X,j/n),mix(y,Y,j/n),c);
    }
    function stamp(key,x,y,flip=false){
      const rows=sprites[key];
      const x0=Math.round(x)-(rows[0].length>>1), y0=Math.round(y)-(rows.length>>1);
      for(let i=0;i<rows.length;i++) for(let j=0;j<rows[i].length;j++){
        const c=rows[i][j];
        if(c!=='.')px(x0+(flip?rows[i].length-1-j:j),y0+i,c);
      }
    }
    function star(x,y,r,c='y'){
      for(let d=1;d<=r;d++){
        px(x-d,y,c);px(x+d,y,c);px(x,y-d,c);px(x,y+d,c);
      }
      if(r>2){px(x-1,y-1,'w');px(x+1,y-1,'w');px(x-1,y+1,'w');px(x+1,y+1,'w');}
      px(x,y,'w');
    }
    return {px,line,stamp,star};
  }
  // A fixture places the future shop and the walk on an open square.
  function square({kind='photo',size='M',seed=7,time='dusk',width=W,height=H}={}){
    const sc=new P.Scene(width,height,Math.round(width/2),81+Math.round((height-H)/2)), st=[], built=[];
    sc.time=time; sc.horizonY=sc.oy+17; sc.haze=[145,92];
    sc.clouds=[[width*.17,sc.horizonY*.37,24],[width*.79,sc.horizonY*.52,35],[width*.65,sc.horizonY*.29,14]];
    Life.landscape(sc,seed);
    const grass=S.townGround({Lx:155,Ly:155,plaza:[61,73],horizon:17},[],seed,time);
    sc.ground=(x,y)=>{
      if(x+y>211 && x+y<228){
        const h=P.ihash(Math.floor(x-y),Math.floor(x+y),13);
        if(x-y>2 && x-y<20)return C('wood',Math.floor(x+y)%3?4:2);
        if(x+y<213 || x+y>226)return C('stone',h<.5?2:3);
        return h>.92?C('sky',1):C('blue',h<.58?1:2);
      }
      if(x+y>228)return C('grass',P.ihash(x|0,y|0,4)<.06?3:2);
      if(x+y>17 && x+y<49){
        const v=Math.floor((x-y)*.11);
        return C('sage',P.ihash(v,Math.floor((x+y)/7),73)<.25?2:1);
      }
      if(x+y>17 && ((y>92 && y<100)||(x>94 && x<101)))return S.cobble(x,y);
      return grass(x,y);
    };
    function add(it,lod){
      const b=it.b; b.lod=lod;
      it.pieces=P.buildPieces(b,it.X,it.Y,{front:it.front,lod});
      if(it.bridge)it.pieces.push(...S.bridgePieces(it));
      sc.add(it.pieces); S.signSprite(sc,b,st); built.push(it);
    }
    function row(front,S0,start,plan,lod=0,gap=0){
      let x=start;
      const items=plan.map(([k,sz,n],j)=>{
        const b=P.genBuilding(k,sz,seed*101+n);
        b.uid=1000+n;
        const it={b,x,front};
        x+=b.w+(j===0?gap:0); return it;
      });
      P.adapt(items,{gh:24,fh:19}); items.at(-1).b.corner=true;
      if(gap){items[0].b.overAlley=true;items[0].bridge={width:gap};}
      for(const it of items){
        it.X=front==='py'?it.x:S0-it.b.d; it.Y=front==='py'?S0-it.b.d:it.x; add(it,lod);
      }
    }
    row('py',43,1,[['cottage','S',1],['cottage','M',2],['book','S',3],['cottage','S',4],['cottage','S',5]],2);
    row('py',66,-1,[['cottage','M',6],['photo','S',7],['clock','M',8],['cottage','S',9],['cottage','M',10]],1);
    row('px',92,-4,[['cottage','S',11],['store','M',12],['cottage','M',13],['book','S',14],['cottage','S',15]],1);
    row('py',92,4,[['book','M',16],['cottage','M',17],['photo','S',18]],0,11);
    row('px',119,11,[['cottage','S',19],['smithy','M',20],['cottage','M',21],['book','S',22]]);
    const r=P.rng(seed*5+13);
    // Rhythmic line of firs hides the seam between the meadow and the far hills.
    for(let i=-128;i<128;i+=3+r.int(0,5)){
      const h=22+r.int(0,16);
      st.push({type:'tree',x:(h+i)/2,y:(h-i)/2,z:0,r:r.int(2,4),h:r.int(2,4),seed:i+128,kind:'fir',bias:1});
    }
    for(const [a,b] of [[0,107],[24,111],[37,128],[98,62],[113,77],[129,51],[117,5],[51,96],[56,71],[36,140]]){
      for(let i=0;i<5;i++){
        const x=a+r.int(-5,5),y=b+r.int(-5,5);
        st.push({type:'tree',x,y,z:0,r:r.int(4,6),h:r.int(3,6),seed:Math.floor(x*2+y),kind:i%3?'oak':'fir',bias:1});
      }
    }
    for(const [x,y] of [[45,99],[63,107],[91,77],[114,77],[102,102],[116,108],[25,98]]){
      S.lamp(sc,x,y,st);
    }
    const b=P.genBuilding(kind,size,seed); b.uid=2001; P.adapt([{b,x:0}]); b.corner=true;
    const it={b,X:70-b.w/2,Y:92-b.d,front:'py'};
    it.pieces=P.buildPieces(b,it.X,it.Y,{lod:0,front:'py'});sc.add(it.pieces);
    const site=S.makeSite(it,0,[95,98,0]);
    site.to=[70,97,0];
    const target=[sc.ox+2*(77-98),sc.oy+77+98-3];
    for(const pc of it.pieces)pc.hidden=true;
    const rr=P.render(sc); P.post(sc,rr,{sprites:false});
    const region=S.siteRegion(sc,site);
    let previous='hidden';
    function townFrame(w,t,speed){
      sc.sprites=st.slice();sc.frame=Math.floor(w*8);
      for(const obj of built)S.smokeSprites(sc,obj.b,w*.5,time==='dusk');
      Life.walk(sc,seed,w,7,new Set(),true);
      S.siteFrame(site,t,speed,sc);
      if(t>=site.end){ S.signSprite(sc,b); S.smokeSprites(sc,b,w*.5,time==='dusk'); }
      const key=t<0?'hidden':it.pieces.some(p=>p.anim)?'t'+t:site.steps.filter(s=>site.stepT[s]<=t).join('.');
      if(key!==previous){
        P.render(sc,{rr,region});P.post(sc,rr,{region,sprites:false});previous=key;
      }
      const buf=rr.final.slice();Life.ambience(sc,rr,buf,w);Life.canal(sc,rr,buf,w);P.overlay(sc,rr,buf);return buf;
    }
    return {site,sc,target,townFrame};
  }
  // Wall time only for flights. Reuse the last landing point as the pile on the ground.
  function plan(variant,kind,count,target,from){
    const cfg=variants[variant], r=recipes[kind], n=from ? count : Math.min(5,Math.max(r.length,count));
    const items=Array.from({length:n},(_,i)=>{
      const launch=.22+i*cfg.delay, land=launch+cfg.duration;
      return {i,from,material:r[i%r.length],launch,land,to:[target[0]+(i%3)*9-5,target[1]+(i%3)*4-7*Math.floor(i/3)]};
    });
    const last=items.at(-1).land;
    return {items,last,handoff:last+.26,variant,count,from};
  }
  function position(variant,item,u){
    const {i,to}=item, a=item.from||source, b=to, side=i%2?1:-1;
    u=limit(u);
    if(variant==='comet'){
      const t=.38*u+.62*smooth(u);
      // The study arc stays intact for the square. For far lots, limit
      // its lift to keep the lead and the broken end of its tail on screen.
      // min((mix(y0,y1,t)-margin) / (4t(1-t))) occurs at the root ratio.
      const lift = (Math.sqrt(Math.max(0,a[1]-18))+Math.sqrt(Math.max(0,b[1]-18)))**2 / 4;
      const bend = Math.min(32, Math.max(0,(a[0]-b[0])*.25));
      return [mix(a[0],b[0],t)+bend*arc(t),mix(a[1],b[1],t)-(Math.min(217,lift)-i*3)*arc(t)];
    }
    if(variant==='shower'){
      const t=u*variants.shower.duration;
      if(t<.94){const v=1-(1-t/.94)**2;return [mix(a[0],center[0],v),mix(a[1],center[1],v)-28*arc(v)];}
      if(t<=1.14)return center.slice();
      const v=(t-1.14)/1.82;
      return [mix(center[0],b[0],smooth(v))+side*Math.sin(v*3*pi)*arc(v)*(14+i*3),mix(center[1],b[1],v**1.36)];
    }
    if(variant==='magnet'){
      const launch=[a[0]-32-i*12,254-i%3*16];
      if(u<.36){const t=u/.36;const [x,y]=at(a,launch,1-(1-t)**2);return [x,y-12*arc(t)];}
      const v=(u-.36)/.64,t=v*v*(2-v);
      return [mix(launch[0],b[0],t),mix(launch[1],b[1],t)-arc(t)*(12+side*16)];
    }
    // Folded paper gliders carry each piece over the canal, then release.
    const p=[b[0]+8,b[1]-41];
    if(u<.8){
      const v=u/.8;
      return [mix(a[0],p[0],v)+16*Math.sin(pi*v),mix(a[1],p[1],v)-arc(v)*(87+i%2*13)+Math.sin(4*pi*v)*13];
    }
    const v=(u-.8)*5;
    return [mix(p[0],b[0],v),mix(p[1],b[1],v*v)];
  }
  function paint(buf,plan,w,used,size=[W,H]){
    const {items,variant,count}=plan, cfg=variants[variant], {px,line,star,stamp}=painter(buf,...size), a=plan.from||source;
    // Dock vignette (never rendered by the wallpaper port).
    if(!plan.from){
    for(let y=293;y<319;y++){
      const pad=(y<295 || y>316)?3:0;
      line(444+pad,y,506-pad,y,y===293?'v':y===318?'k':'i');
    }
    for(let j=0;j<2;j++){
      const x=455+j*12;
      for(let y=302;y<312;y++)line(x-4,y,x+4,y,j?'d':'b');
      if(j)star(x,306,2,'f');else{line(x-2,304,x+2,304,'m');line(x-2,307,x+1,307,'a');}
    }
    line(475,298,475,314,'s'); stamp('bin',487,306);
    if(count===30){line(449,291,469,291,'k');for(let j=283;j<291;j++)line(449,j,469,j,'i');P.text(buf,W,H,452,285,'X30',pal.y);}
    }
    if(w<items.at(-1).launch+.22)star(a[0],a[1],Math.round(3*Math.sin(pi*limit(w/(items.at(-1).launch+.22)))),'y');
    if(variant==='shower' && w>=1 && w<items.at(-1).launch+1.45){
      for(let k=0;k<8;k++){
        const a=k*pi/4+w*1.8,r=14+3*Math.sin(9*w);
        star(256+r*Math.cos(a),160+r*.6*Math.sin(a),k%2,'l');
      }
    }
    if(variant==='magnet' && w>.37 && w<plan.last){
      for(let j=0;j<2;j++){
        const r=5+((1-(w*2+j/2)%1)*24);
        for(let k=0;k<22;k++){
          const a=k*2*pi/22;px(217+Math.cos(a)*r,256+Math.sin(a)*r/2,'m');
        }
      }
    }
    if(variant==='comet'){
      const lead=items[0],u=(w-lead.launch)/cfg.duration;
      if(u>0 && u<1.49){
        let prev;
        for(let j=130;j>=0;j--){
          const q=u+.033-j*.004;
          if(q<0 || q>1)continue;
          const [x,y]=position(variant,lead,q);
          if(prev && j<80){
            if(j<47)line(x,y+1,prev[0],prev[1]+1,'o');
            line(x,y,...prev,j<25?'w':j<50?'y':'g');
          }
          if(j%3===0){
            const dist=(P.ihash(j,2,4)-.5)*(3+j*.11);
            star(x+dist,y+dist*(j%2?1:-1),j%21===0?1:0,j>80?'p':'y');
          }
          prev=[x,y];
        }
        if(u<.967)star(...position(variant,lead,u+.033),4,'y');
      }
    }
    for(const it of items){
      const {i,launch,land,material}=it;
      if(w<launch || i<used)continue;
      const u=limit((w-launch)/cfg.duration), [x,y]=position(variant,it,u);
      if(variant==='post' && u<.95){
        const q=limit((u-.8)/.15), [ax,ay]=position(variant,it,Math.min(u,.8));
        if(!q)line(x,y-9,x,y-3,'e');
        if(u>.012)stamp('plane',ax-q*37,ay-11-q*24);
        if(q<.2)for(let j=1;j<=5;j++)px(ax+10+3*j,ay-15+Math.sin(w*8+j)*2,'w');
      }
      if(variant==='magnet' && u>.4 && u<1)line(x+6,y,x+6+12*u,y,'l');
      if(variant==='shower' && u>0 && u<1)star(x+7,y-5,Math.floor(w*8+i)%3===0?1:0,'m');
      if(u===1)line(x-5,y+4,x+5,y+4,'i');
      if(u<1 && u>0 && variant!=='post'){
        for(const [a,b] of [[0,-5],[-5,2],[4,3]])px(x+a,y+b,variant==='comet'?'y':'m');
      }
      stamp(material,x,y);
      if(count===30 && u<1){line(x-3,y+3,x+3,y+3,'g');px(x,y+3,'w');}
      if(w>=land && w<land+.24){
        const z=(w-land)/.24;star(x+6,y-7-z*5,Math.round((1-z)*2));px(x-6-z*4,y+1,'e');
      }
    }
    return buf;
  }
  // One file, one arc. The three full-size materials are shared by all
  // files. Each shop records a second credit as a pip, never a second launch.
  function stock(buf, [w,h], stock, now, still, ledger, destination) {
    const { line, stamp, px } = painter(buf,w,h), y = h-39;
    const slot = n => [31 + n*14, y];
    const bin = [Math.round(w*.951), Math.round(h*.928)];
    const pending = stock.incoming.filter(f => f.land > now);
    const count = (total, kind, required) => {
      const matching = f => !kind || f.kind === kind;
      const settled = total - pending.filter(matching).length;
      if (!settled) return 0;
      if (settled % required) return settled % required;
      return stock.incoming.some(f => matching(f) && f.land <= now && now < f.land + stock.hold) ? required : 0;
    };
    function tray(x, width) {
      for (let j = -9; j <= 9; j++) {
        const pad = Math.abs(j) === 9 ? 2 : 0;
        line(x+pad,y+j,x+width-pad,y+j,j===-8 || j===7 ? 'u' : j===8 ? 'n' : 'k');
      }
      line(x+2,y-8,x+width-2,y-8,'h');
    }
    // Undispatched materials wait by the launch point. Keep their count
    // separate from the two progress trays, which count only landings.
    if (stock.queued) {
      const label = 'X'+stock.queued, right = w-9, left = right-label.length*4-4;
      const top = y-27;
      for (let j=0; j<11; j++) {
        const inset = j===0 || j===10 ? 2 : 0;
        line(left-22+inset,top+j,right-inset,top+j,j===10 ? 'u' : 'k');
      }
      for (let i=0; i<Math.min(3,stock.queued); i++) {
        stamp(recipes.cottage[(stock.total+i)%3],left-15+i*6,top+(i===1?2:6));
      }
      P.text(buf,w,h,left+2,top+3,label,pal.y);
    }
    const held = count(stock.total, null, 3);
    if (held || pending.length) {
      tray(22,45);
      for (let i=0; i<3; i++) {
        const [x] = slot(i);
        line(x-5,y+5,x+5,y+5,'s');
        if (i < held) stamp(recipes.cottage[i],x,y);
      }
    }
    const labels = { workshop:'TOOL', warehouse:'BOX', designOffice:'ART', cinema:'FILM',
      recordShop:'LP', bookstore:'BOOK', postOffice:'POST', photoStudio:'PIC', generalStore:'ETC' };
    const shopX = kind => 73 + 44*stock.shops.findIndex(s => s.id === kind);
    for (const shop of stock.shops) {
      const n = count(shop.total, shop.id, 10);
      if (!n) continue;
      const x = shopX(shop.id);
      tray(x,41);
      P.text(buf,w,h,x+3,y-6,labels[shop.id],pal.e);
      P.text(buf,w,h,x+20,y-6,n+'/10',pal.y);
      for (let i=0; i<10; i++) {
        const X = x+2+i*4;
        for (let j=1; j<=4; j++) line(X,y+j,X+2,y+j,i<n ? (j===1?'y':'o') : 's');
      }
    }
    if (!still) for (const f of stock.incoming) {
      const i = (f.number-1)%3, elapsed = now - f.land + variants.comet.duration + .22;
      if (elapsed < 0 || now > f.land + .24) continue;
      const route = plan('comet','cottage',1,slot(i),bin);
      route.items[0].to = slot(i);
      route.items[0].material = recipes.cottage[i];
      paint(buf,route,elapsed,0,[w,h]);
    }
    // A filled tray travels a second, shorter arc. The pile at the site
    // remains there through the queue and is consumed as each part pops.
    for (const d of ledger) {
      if (!d.supplied || d.selectable || d.merge != null || d.demolition != null || now < d.ordered-stock.transfer) continue;
      const house = d.kind === 'cottage', n = house ? 3 : 10;
      const { to, used } = destination(d), recipe = recipes[d.kind];
      const time = still ? 1 : limit(1+(now-d.ordered)/stock.transfer);
      for (let i=Math.floor(used*n); i<n; i++) {
        const from = house ? slot(i) : [shopX(d.business)+3+i*4,y+2];
        const target = [to[0]+(i%3)*9-5,to[1]+(i%3)*4-6*Math.floor(i/3)];
        const u = smooth(limit((time - i*.18/n)/.82));
        const [x,Y] = at(from,target,u), z = Y-arc(u)*35;
        if (u<1) { px(x-6,z+4,'y'); px(x+5,z-5,'w'); }
        stamp(recipe[i%recipe.length],x,z);
      }
    }
  }

  function player(options={},stage=square(options)){
    const {kind='photo',speed=30,count=1,variant='comet'}=options;
    const {site,target,sc}=stage, route=plan(variant,kind,count,target,[Math.round(sc.w*.951),Math.round(sc.h*.928)]);
    const {walk,buildSpeed}=S.tempo(site,speed), start=route.handoff+walk;
    const finish=start+(site.dur-site.walk)/buildSpeed;
    function state(w){
      const t=w<route.handoff?-1:w<start?(w-route.handoff)*site.walk/walk:
        w>=finish?site.dur+(w-finish)*buildSpeed:site.walk+(w-start)*buildSpeed;
      const phase=w<.22?'준비':w<route.last?'운반':w<route.handoff?'도착':w<start?'일꾼 이동':w<finish?'공사':'완공';
      return {phase,t,speed:w<start?site.walk/walk:buildSpeed,progress:limit(t/site.dur)};
    }
    function frame(w){
      const s=state(w),buf=stage.townFrame(w,s.t,s.speed);
      const used=site.steps.filter(step=>s.t>=site.stepT[step]+.15*buildSpeed).length;
      return paint(buf,route,w,Math.floor(used*route.items.length/site.steps.length),[sc.w,sc.h]);
    }
    return {route,frame,state,start,finish,walk,total:finish+1.1,stage,buildSpeed};
  }
  return {W,H,variants,recipes,names,source,center,plan,position,square,player,paint,painter,stock};
});
