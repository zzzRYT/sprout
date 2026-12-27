/* One look per resident. Whoever walks the lanes, builds a house or clears a field is drawn here,
 * from the resident's number alone, so a person never changes clothes with the job. */
(function (root) {
  'use strict';
  const { ihash }=root.PixelGen;
  const caps=[
   ['...kkkkk...','..khhhhbk..','.khhwhhhbk.','.kbbbbbbbbk','..kkkkkkkk.'],
   ['....www....','...kkkkk...','..kwhhhbk..','..khhhhbbk.','..kbbbbbbk.'],
   ['...kkkkk...','..kwhhhbk..','..khhhhbk..','kkkkkkkkkkk','kbhhhhhhhbk'],
   ['....kkk....','...kbhbk...','..kbhhhbk..','.kbhhhhwk..','.kkkkkkkkk.']
  ];
  const umbrella=['......k......','...kkhhhkk...','.kkhhwhhhbkk.','khhhwhhhhbbbk','kbkkhbkbhkkbk','......k......'];
  const face=['..krrssssk.','..krsksksk.','..krsssssk.','...kksskk..'];
  const hair=['..krrrrrrk.','..krrrrrrk.','..krrrrrrk.','...krrrrk..'];
  const bodies=[
   ['..kcccddk..','..ksccwck..','..ksccwck..','...kdddk...','...kk.kk...','..kk..kk...'],
   ['...kcccdk..','..kcccwcck.','.ksdccwcsk.','..kkdddkk..','..kk..kk...','.kk....kk..'],
   ['...kcccdk..','...kdccck..','...kdcssk..','...kdddkk..','....kkk....','....kkk....'],
   ['..kcccdk...','..kdccwck..','..kdccwcsk.','..kkdddkk..','...kk..kk..','..kk...kk..']
  ];
  // Two strokes of the hammer. The arm is part of the body, the tool stands in three more columns on the right.
  const strokes={
    up:{ body:['..kcccddks.','..kcccwdk..','..ksccwck..','...kdddk...','..kk..kk...','..kk..kk...'],
      tool:['...','...','mmm','mmm','.o.','.o.','.o.','o..','o..','...','...','...','...','...','...'] },
    down:{ body:['..kcccddk..','..kcccwccks','..ksccwkk..','...kdddk...','..kk..kk...','..kk..kk...'],
      tool:['...','...','...','...','...','...','...','...','...','..m','oom','..m','...','...','...'] }
  };
  const coats=['blue','red','cream','sage','rose','green','ochre','slate'];
  const mirror=rows=>rows.map(row=>row.split('').reverse().join(''));
  const wide=rows=>rows.map(row=>'.'+row+'.');

  // pose 0…3 walks, 'up' and 'down' hammer, 'rest' sits. They look right unless `left`, and away from us when `back`.
  function person(id,x,y,{pose=0,left=false,back=false,weather={}}={}) {
    const key=[id,pose,left,back,!!weather.scarf,!!weather.umbrella].join();
    let look=looks.get(key);
    if(!look) {
      if(looks.size>4000) looks.clear();
      looks.set(key,look=dress(id,pose,left,back,weather));
    }
    return {type:'grid',x,y,z:pose===2?-1:0,ax:look.ax,rows:look.rows,map:look.map,bias:1,lit:1,upright:true};
  }
  const looks=new Map();
  function dress(id,pose,left,back,weather) {
    const map={k:['ink',0],w:['cream',4],r:['wood',id%3+1],s:[id%3?'cream':'ochre',3],m:['slate',3],o:['wood',3],
      h:[coats[(id+3)%8],3],b:[coats[(id+3)%8],1],c:[coats[id%8],3],d:[coats[id%8],1],
      a:[coats[(id+5)%8],3],e:[coats[(id+5)%8],2]};
    const stroke=strokes[pose], cap=caps[(id+Math.floor(id/8))%4], head=back?hair:face;
    let body=stroke?stroke.body:bodies[pose]||bodies[0];
    if(weather.scarf) body=[body[0].replace(/[cd]/g,ch=>ch==='c'?'a':'e'),...body.slice(1)];
    // An umbrella hides the hat. Whoever hammers has no hand free for one.
    const covered=weather.umbrella && !stroke && ihash(id,3)<.88;
    let rows=covered?umbrella.concat(wide(head),wide(body)):cap.concat(head,body), ax=covered?6:5;
    if(stroke) rows=rows.map((row,i)=>row+stroke.tool[i]);
    if(left) { rows=mirror(rows); ax=rows[0].length-1-ax; }
    if(pose==='rest') rows=rows.slice(0,-3).concat(covered?['.wwdddddddww.','..kk.kk.kk...']:['wwdddddddww','.kk.kk.kk..']);
    return {ax,rows,map};
  }
  root.Folk={person};
})(this);
