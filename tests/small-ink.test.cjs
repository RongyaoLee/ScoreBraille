'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {recognize,enhance}=require('../web/enhance.js');

// A single uneven strip, with a hollow head between two filled ones.
function strip(gap,pitch,offset,steps=5) {
  const width=672,height=gap*12;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let x=14;x<width-14;x++){
    const shift=x>250 && x<340 ? offset : 0;
    const ink=y=>{
      const p=4*(x+(y+shift)*width);
      data.fill(18,p,p+3);
    };
    for(let j=0;j<5;j++) ink((4+j)*gap+(j>=steps?-shift:0));
    for(const cx of [95,260,445]){
      const yy=Math.round(gap*(8-pitch/2)), d=pitch<4?1:-1;
      if(x===cx+d*Math.round(.52*gap)) for(let j=0;j<=3*gap;j++) ink(yy-d*j);
      for(let j=-gap;j<=gap;j++){
        const u=(x-cx-.31*j)/gap,v=(j+.31*(x-cx))/gap;
        if((u/.64)**2+(v/.48)**2<=1 && (cx!==260 || (u/.42)**2+(v/.24)**2>1)) ink(yy+j);
      }
    }
  }
  return {data,width,height};
}

test('one-pixel staff steps preserve hollow heads after enlargement',()=>{
  for (const gap of [5,6]) for(const offset of [-1,1]) {
    for(const [pitch,name] of [[1,'F4'],[3,'A4'],[5,'C5'],[7,'E5']]){
      const image=strip(gap,pitch,offset);
      const before=image.data.slice();
      const {notes}=recognize(image,{advanced:true},'enhanced').result;
      assert.deepEqual(notes.map(n=>n.step+n.octave),[name,name,name]);
      assert.deepEqual(notes.map(n=>n.type),['quarter','half','quarter']);
      assert.deepEqual(image.data,before);
    }
  }
});

test('auto recovers a shifted half note and a two-line disturbance cannot shift the staff',()=>{
  const {notes}=recognize(strip(5,3,1),{advanced:true}).result;
  assert.deepEqual(notes.map(n=>n.type),['quarter','half','quarter']);
  const {image,metrics}=enhance(strip(5,3,1,2));
  const x=300*metrics.scale;
  const level=y=>image.data[4*(x+y*metrics.scale*image.width)];
  assert.ok(level(21)<60 && level(20)>180);
  assert.ok(level(40)<60 && level(39)>180);
});
