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
    const page={...image,height:7*image.height,data:new Uint8ClampedArray(7*image.data.length)};
    const rows=Array.from({length:7},(_,i)=>{
      page.data.set(image.data,i*image.data.length);
      return {staff:{...staff,lines:staff.lines.map(y=>y+i*image.height)}};
    });
    assert.equal((readVacant(page,rows,3,{})||[]).length,0);
  }
});

test('an isolated head needs local evidence on the dense retry',()=>{
  const {fixture}=require('../scripts/eval-staff-recall.cjs');
  let recovered=0,wrong=0;
  for(let seed=171100;seed<171164;seed++) {
    const {image,labels,g}=fixture(seed,true);
    const rows=Array.from({length:7},(_,i)=>({staff:{
      gap:g,slope:0,lines:[5,6,7,8,9].map(v=>(i*14+v)*g)}}));
    const q=labels.find(v=>v.row===0 && v.x>11*g && v.x<image.width-6*g &&
      (v.type==='quarter'||v.group==='up'||v.group==='down'));
    if(!q)continue;
    // Restore empty ruling everywhere in this row except at one isolated note.
    for(let y=0;y<14*g;y++)for(let x=0;x<image.width;x++){
      if(Math.abs(x-q.x)<2*g)continue;
      const p=4*(y*image.width+x);
      image.data.fill(rows[0].staff.lines.includes(y)?24:255,p,p+3);
    }
    const found=readVacant(image,rows,0,{})||[];
    for(const n of found){
      assert.equal(n.review,'rescan');
      const good=Math.abs(q.x-n.x)<.67*g&&Math.abs(q.y-n.y)<.67*g&&
        q.step===n.step&&q.octave===n.octave&&q.type===n.type&&q.dots===n.dots;
      if(good)recovered++;
      else wrong++;
    }
  }
  console.log('ISOLATED',JSON.stringify({recovered,wrong}));
  assert.ok(recovered>0);
  assert.equal(wrong,0);
});
