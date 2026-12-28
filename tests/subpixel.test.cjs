'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {exercise}=require('../scripts/eval-eighth.cjs');
const {readVacant}=require('../web/multiscan.js');

// Exercise one stage only. Supply measured staff positions, not pitches.
// Downsample a seven-pixel practice line with four different alignments.
function shrink(image,k) {
  const {width:w,height:h,data:a}=image;
  const width=Math.floor((w-1)/2), height=h/2-1;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  const dx=k%2, dy=(k>>1)%2;
  for(let i=0;i<height;i++)for(let j=0;j<width;j++){
    const off=4*((2*i+dy)*w+2*j+dx), p=4*(i*width+j);
    data[p]=data[p+1]=data[p+2]=(a[off]+a[off+4]+a[off+4*w]+a[off+4*w+4])/4;
  }
  const staff={gap:3.5,slope:0,lines:[5,6,7,8,9].map(t=>t*3.5-.25-dy/2)};
  return {image:{width,height,data},staff,dx,dy};
}

test('subpixel staff retry keeps durations, dots and row positions',()=>{
  let total=0, hits=0, extra=0;
  for(let k=0;k<128;k++){
    const sheet=exercise(827341+k*3521,false,{gap:7,edge:0,fade:0});
    const {image,staff,dx,dy}=shrink(sheet.image,k);
    const notes=readVacant(image,[{staff}],0,{})||[];
    const used=new Set();
    total+=sheet.label.length;
    for(const n of notes){
      assert.equal(n.review,'rescan');
      const q=sheet.label.find(v=>!used.has(v)&&
        Math.abs(v.x/2-.25-dx/2-n.x)<.6*staff.gap&&
        Math.abs(v.y/2-.25-dy/2-n.y)<.67*staff.gap&&
        v.step===n.step&&v.octave===n.octave&&v.type===n.type&&v.dots===n.dots);
      if(q){used.add(q);hits++;}else extra++;
    }
  }
  console.log('SUBPIXEL',JSON.stringify({total,hits,extra}));
  assert.ok(hits>.75*total);
  assert.equal(extra,0);
});

test('shrinking empty staves, rests and bar lines adds no music',()=>{
  for(const gap of [7,8])for(let k=0;k<4;k++)for(const kind of ['blank','bars','rests']){
    const w=56*gap, h=14*gap, data=new Uint8ClampedArray(4*w*h).fill(255);
    const dot=(x,y)=>data.fill(20,4*(y*w+x),4*(y*w+x)+3);
    for(let x=gap;x<w-gap;x++)for(let j=5;j<=9;j++)dot(x,j*gap);
    for(let x=5*gap;x<w-3*gap;x+=5*gap) {
      if(kind==='bars')for(let y=5*gap;y<=9*gap;y++)dot(x,y);
      if(kind==='rests')for(let a=-4;a<=4;a++)for(let b=0;b<4;b++)dot(x+a,6*gap+b);
    }
    const {image,staff,dy}=shrink({data,width:w,height:h},k);
    staff.gap=gap/2;
    staff.lines=[5,6,7,8,9].map(t=>t*staff.gap-.25-dy/2);
    const rows=Array.from({length:12},(_,i)=>({notes:[],staff:{
      ...staff,lines:staff.lines.map(y=>y+(i-5)*h/2)}}));
    assert.equal((readVacant(image,rows,5,{})||[]).length,0);
  }
});
