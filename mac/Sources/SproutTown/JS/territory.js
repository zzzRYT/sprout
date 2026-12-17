/* Valleys, ferry landings and high pastures. Coordinates are on the
 * original town grid. Clearing a terrace changes the ground, never a lot. */
(function (root) {
  'use strict';
  const P = root.PixelGen, { C, ihash } = P;

  function ground(base, o) {
    const forest = o.clearing[0] === 1, bridge = o.clearing[1] === 1;
    return (x,y) => {
      const depth = x+y;
      if (depth < 7) return -1;
      const a = Math.floor(x), b = Math.floor(y);
      const h = ihash(a,b,7);
      // The millstream follows the width of the road between two blocks.
      if (x < 95 && y >= 44 && y < 50) {
        if (bridge && x >= 43 && x <= 52)
          return C('wood', a === 43 || a === 51 ? 1 : b%2 ? 4 : 3);
        if (b === 44 || b === 49) return C('stone',h < .25 ? 1 : 2);
        return C('sky',h < .12 ? 1 : 0);
      }
      if (o.land === 'river' && (x < -2 || y < -2)) {
        const shore = Math.min(x,y) + 14 + Math.sin(depth/10)*3;
        if (shore < 1) return C(shore > -2 ? 'cream' : 'sky', shore > -2 ? 2 : h < .07 ? 1 : 0);
      }
      if (depth < (bridge ? 7 : forest ? 109 : 156))
        return C('grass',h < .03 ? 3 : h < .2 ? 1 : 2);
      const c = base(x,y);
      if (o.land === 'hill' && P.RAMP.grass.includes(c))
        return C('ochre', h < .17 ? 2 : 3);
      return c;
    };
  }

  function clearing(sc,o,t) {
    const [forest=0,bridge=0] = o.clearing;
    if (forest < 1) {
      for (let i=0; i<58; i++) {
        const f = (i+.5)/58, dx = 222*(f-.5), depth = 117 + 31*ihash(i,16);
        const x=(depth+dx)/2, y=(depth-dx)/2;
        const age = (forest-f)*8, r = 4+Math.floor(4*ihash(i,33));
        if (age < 0) sc.sprites.push({type:'tree',kind:i%4 ? 'fir' : 'oak',x,y,z:0,r,h:5,seed:i,bias:1});
        else if (age < 1 && !o.reduce) {
          sc.sprites.push({type:'grid',x,y,z:0,ax:4,rows:['...uuuuu','..uuhhhn','..uhhhnu','...nnnu.'],
            map:{u:['wood',1],h:['wood',4],n:['wood',2]}});
          sc.sprites.push({type:'puff',x,y,z:3+age*9,r:2+age*4,a:1-age,c:C('cream',3),c2:C('stone',3)});
        }
      }
    }
    if (forest > 0 && forest < 1) {
      const dx = 222*(forest-.5);
      crew(sc,(137+dx)/2,(137-dx)/2,t,forest);
    }
    if (bridge > 0) {
      // Lay cross-planks from the occupied side, then drive the handrail posts.
      for (let i=0; i<12; i++) {
        if ((i+1)/13 > bridge) break;
        const y=49.75-i/2;
        for(let u=0;u<=18;u++) sc.sprites.push({type:'px',x:43+u/2,y,z:1,
          col:C('wood',u===0 || u===18 ? 1 : i%2 ? 4 : 3),bias:2});
        if (i%3===0) for(const x of [43,52]) {
          sc.sprites.push({type:'line',x,y,z:6,len:6,col:C('wood',1),bias:3});
          sc.sprites.push({type:'px',x,y,z:6,col:C('cream',3),bias:3});
        }
      }
      if(bridge < 1) crew(sc,47,51-bridge*7,t,bridge);
    }
  }

  function crew(sc,x,y,t,progress) {
    sc.sprites.push({type:'grid',x,y,z:1,rows:P.SPR.worker[2+(Math.floor(t*5)%2)],ax:2,bias:3,lit:1});
    sc.sprites.push({type:'gauge',x,y,z:30,w:36,p:progress,ui:1});
  }

  // Two small panoramas on the actual far ridges. Each carries the other
  // region's terrain, individual roof seeds and completed landmark skyline.
  function distant(sc,rr,buf,o,neighbours,t) {
    const dark = sc.time === 'dusk';
    neighbours.forEach(({ land, roofs, towers }, index) => {
      const centre = Math.round(sc.w*(index ? .835 : .165));
      const base = sc.horizonY-30, river = land==='river', hill = land==='hill';
      const put = (x,y,c) => {
        x+=centre; y+=base;
        if (x<0 || x>=sc.w || y<0 || y>=sc.horizonY-9) return;
        const i=y*sc.w+x;
        if (!rr.cls[i] && !rr.ghost[i]) buf[i]=c;
      };
      const profile = x => Math.round((hill ? -6 : 0)+.004*x*x + 1.5*Math.sin(x/9));
      for (let x=-59; x<=59; x++) {
        const h = profile(x);
        for(let y=h; y<18; y++) {
          const col = dark ? C('hillDusk',y<h+3 ? 3:1) : C(hill?'ochre':'sage',y<h+2 ? 3:2);
          put(x,y,river && y>=6 && y<11 ? C(dark?'slate':'sky', (x+Math.floor(t*4)+y*11)%19<3 ? 2:1) : col);
        }
      }
      const wall = C(dark?'slate':'pale',dark?2:3), shadow=C(dark?'ink':'slate',dark?1:2);
      function tower(x,w,h,roof,seed) {
        const y=profile(x);
        for(let u=-w;u<=w;u++) {
          for(let v=0;v<h;v++) put(x+u,y-v,u<1 ? wall:shadow);
          const pitch=(w-Math.abs(u))*(h>9?2:1);
          for(let v=0;v<=pitch;v++) put(x+u,y-h-v,u<1?roof:shadow);
        }
        for(let j=2;j<h-1;j+=4) for(const dx of [-1,1])
          put(x+dx,y-j,dark && ihash(seed,dx,j)>.2 ? C('glow',3) : C('ink',2));
      }
      for(let i=0;i<24;i++) {
        const x=Math.floor(-46+92*ihash(i,centre)), h=3+Math.floor(5*ihash(i,31));
        for(let v=0;v<h;v++) for(let dx=-(v>>2);dx<=v>>2;dx++)
          put(x+dx,profile(x)-h+v,C(dark?'ink':'sage',dark?1:1+(dx<0)));
      }
      const completed = towers.filter(tower => tower.end <= o.now);
      for(let i=0;i<roofs.length;i++) {
        const seed=roofs[i], x=(i%2?-1:1)*(9+8*(i>>1));
        tower(x,3,4+seed%4,C(dark?'slate':seed%2?'tile2':'slate',dark?1:2),seed);
      }
      for(let i=0;i<Math.min(3,completed.length);i++) {
        const kind=completed[i].kind,x=[0,20,-20][i],tall=['chapel','cathedral','castle','keep'].includes(kind);
        tower(x,5,tall?13:9,C(hill?'tile':'slate',2),i);
        if(tall) for(const dx of [-5,5]) tower(x+dx,2,14,C('slate',2),i);
      }
      // Landmarks of the landscape remain visible before settlement.
      if(river) {
        for(let x=-12;x<=12;x++) {
          const y=Math.round(6+x*x*.02);
          put(x,y,wall); put(x,y+1,shadow);
          if(x%5===0) for(let v=y+2;v<=11;v++) put(x,v,shadow);
        }
      } else if(hill) {
        tower(-30,3,10,C('tile2',2),0);
        for(let i=0;i<4;i++) for(let j=0;j<7;j++){
          const a=t*.6+i*Math.PI/2;
          put(-30+Math.round(j*Math.cos(a)),profile(-30)-9+Math.round(j*Math.sin(a)),C('cream',4));
        }
      } else {
        for(let x=-25;x<=25;x++) put(x,profile(x)+2,C('path',3));
      }
    });
  }

  root.Territory = { ground, clearing, distant };
})(this);
