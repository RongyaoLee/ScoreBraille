'use strict';
// Draw the five symbols at 4x resolution and average blocks to simulate
// a dense scan. The decoder only receives the pixels and staff geometry.
function sample(k,solid,dot,g=4){
  const w=Math.round(34*g), h=Math.round(14*g), n=4, width=w*n,height=h*n;
  const ink=new Uint8Array(width*height), labels=[];
  const y0=h/2+(k%4)*.25-.375+(k<16?0:.11);
  function paint(l,t,r,b,cond=null){
    for(let v=Math.max(0,Math.floor((t+.5)*n));v<Math.min(height,(b+.5)*n);v++){
      const y=(v+.5)/n-.5;if(y<t||y>b)continue;
      for(let u=Math.max(0,Math.floor((l+.5)*n));u<Math.min(width,(r+.5)*n);u++){
        const x=(u+.5)/n-.5;
        if(x>=l&&x<=r&&(!cond||cond(x,y)))ink[v*width+u]=1;
      }
    }
  }
  const lines=[-2,-1,0,1,2].map(d=>y0+g*d);
  for(const y of lines)paint(2,y-.275,w-2,y+.275);
  const thick=k<16 ? (k%2 ? .08 : .065) : (k%2 ? .074 : .09);
  for(let i=0;i<5;i++){
    const pitch=(i*2+Math.floor(k/2))%10, x=(11.5+i*3.75)*g+((i+k*3)%5)*.2;
    const y=y0+(4-pitch)*g/2, dir=pitch>4?1:-1, stem=x-dir*.54*g, top=y+3.5*g*dir;
    const tilt=k<16 ? .32 : .18+(k%7)*.043;
    const c=Math.cos(tilt),s=Math.sin(tilt);
    paint(x-3,y-3,x+3,y+3,(a,b)=>{
      const dx=(a-x)/g,dy=(b-y)/g;
      const u=dx*c-dy*s,v=dx*s+dy*c;
      return (u/.62)**2+(v/.46)**2<=1 && (solid||((u/.39)**2+(v/.18)**2>=1));
    });
    paint(stem-thick*g,Math.min(y,top),stem+thick*g,Math.max(y,top));
    if(dot){
      const a=x+g*1.25,b=y+(pitch%2===0?-g/2:0);
      paint(a-1,b-1,a+1,b+1,(u,v)=>(u-a)**2+(v-b)**2<.64);
    }
    labels.push({x,y,dir,type:solid?'quarter':'half',dots:+dot,step:'CDEFGAB'[(30+pitch)%7],octave:Math.floor((30+pitch)/7)});
  }
  const image={width:w,height:12*h,data:new Uint8ClampedArray(w*h*12*4).fill(255)};
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let p=(y*w+x)*4,dark=0;
    for(let j=0;j<n;j++)for(let l=0;l<n;l++)dark+=ink[(y*n+j)*width+x*n+l];
    image.data[p]=image.data[p+1]=image.data[p+2]=255-255*dark/n/n;
  }
  for(let i=1;i<12;i++)image.data.copyWithin(i*h*w*4,0,h*w*4);
  const rows=Array.from({length:12},(_,i)=>({staff:{slope:0,gap:g,lines:lines.map(y=>y+i*h)}}));
  return {image,rows,labels};
}
function check(engine,g=4,count=16) {
  const stats={g,expected:0,correct:0,bad:0,types:{}};
  for(const solid of [false,true])for(const dot of [false,true])for(let k=0;k<count;k++){
    const {image,rows,labels}=sample(k,solid,dot,g);
    stats.expected+=labels.length;
    const notes=engine.readVacant(image,rows,0,{})||[];
    for(const n of notes){
      const j=labels.findIndex(q=>Math.abs(n.x-q.x)<.67*g&&Math.abs(n.y-q.y)<.67*g&&
         q.type===n.type&&q.dots===n.dots&&q.step===n.step&&q.octave===n.octave);
      if(j<0){
        stats.bad++;
        const type=(solid?'quarter':'half')+'-'+Number(dot)+'-'+n.type+'-'+n.dots;
        stats.types[type]=(stats.types[type]||0)+1;
      } else {stats.correct++;labels.splice(j,1);}
    }
  }
  return stats;
}
module.exports={sample,check};
if(require.main===module){
  // Optionally supply a prior web directory for a side-by-side comparison.
  const engines=[require('../web/multiscan.js')];
  if(process.argv[2])engines.unshift(require(require('node:path').resolve(process.argv[2],'multiscan.js')));
  for(const gap of [3.75,4,4.125,4.25])for(const engine of engines)
    console.log('GUARD',JSON.stringify(check(engine,gap,32)));
}
