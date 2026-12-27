#!/usr/bin/env node
'use strict';
// Rotate generated practice sheets, pad to preserve all four corners and
// use the same transform on the labels. No external images or scores.
const path = require('node:path');
const { exercise } = require('./train-selector.cjs');
function rotate(seed, degrees, smooth) {
  const { image, label, gap } = exercise(seed);
  const {width:w,height:h,data:src}=image;
  const a=degrees*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
  const width=Math.ceil(w*c+h*Math.abs(s)), height=Math.ceil(h*c+w*Math.abs(s));
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let y=0; y<height; y++) for(let x=0; x<width; x++) {
    const u=c*(x-width/2)+s*(y-height/2)+w/2;
    const v=c*(y-height/2)-s*(x-width/2)+h/2;
    if(u<0 || v<0 || u>=w-1 || v>=h-1) continue;
    const p=4*(y*width+x);
    let lum=src[4*(Math.round(v)*w+Math.round(u))];
    if(smooth) {
      const ix=Math.floor(u), iy=Math.floor(v), j=4*(iy*w+ix), k=j+4*w;
      const f=u-ix, t=v-iy;
      lum=((1-f)*src[j]+f*src[j+4])*(1-t)+((1-f)*src[k]+f*src[k+4])*t;
    }
    data[p]=data[p+1]=data[p+2]=lum;
  }
  const expected=label.map(n=>{
    const x=n.x-w/2, y=n.y-h/2;
    return {...n,x:c*x-s*y+width/2,y:s*x+c*y+height/2};
  });
  return {image:{data,width,height},expected,gap};
}
function evaluate(engine, count=160, seed=0x90e81c39) {
  const rows=Array.from({length:2},()=>({pages:0,nonempty:0,exact:0,hits:0,expected:0,predicted:0}));
  let i=0, j=0;
  const examples=[];
  while (i<count) {
    const n=(seed+Math.imul(++j,0x9e3779b9))>>>0;
    if(n<1000000)continue;
    const degrees=(i%2?-1:1)*(4+7*((j*79)%179)/179);
    const {image,expected,gap}=rotate(n,degrees,!!(i&2));
    if(gap<8) continue;
    const stats=rows[Math.abs(degrees)<7.5?0:1];i++;
    let scan;
    try {scan=engine.recognize(image,{advanced:true},'auto');}
    catch(e) {if(!/谱线|未识别|staff/i.test(e.message))throw e;}
    const notes=scan?.result.notes||[], scale=scan ? scan.image.width/image.width : 1;
    const used=new Set();
    for(const note of notes) {
      const idx=expected.findIndex((n,k)=>!used.has(k)&&n.step===note.step&&n.octave===note.octave&&
        n.type===note.type&&!note.dots&&Math.abs(note.x/scale-n.x)<=.67*gap&&Math.abs(note.y/scale-n.y)<=.67*gap);
      if(idx!==-1) used.add(idx);
    }
    stats.pages++;stats.nonempty+= +!!notes.length;stats.hits+=used.size;
    stats.exact+= +(used.size===expected.length&&used.size===notes.length);
    stats.predicted+=notes.length;stats.expected+=expected.length;
    if(i<=10)examples.push([n,degrees.toFixed(1),gap,used.size,expected.length,notes.length]);
  }
  const all=Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows[0][k]+rows[1][k]]));
  return {rows:[...rows,all].map(r=>({...r,f1:+(200*r.hits/(r.predicted+r.expected)).toFixed(2)})),examples};
}
if(require.main===module){
  const dir=process.argv.find(a=>a.startsWith('--engine='))?.slice(9);
  const {rows}=evaluate(require(dir?path.resolve(dir,'multiscan.js'):'../web/multiscan.js'));
  console.table(rows);
  if(process.argv.includes('--check') && (rows[2].f1<65||rows[2].nonempty<110))process.exitCode=1;
}
module.exports={rotate,evaluate};
