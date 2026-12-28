'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const scan = require('../web/multiscan.js');
const hands = require('../web/hands.js');

// Synthetic five-line systems at four pixels per space. The labels come
// from the drawing coordinates, independent of any scan or projection.
function orchestra(n,g,tilt=0,width=g*225,blank=-1) {
  const pitch=g*10,height=pitch*(n+1);
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  const labels=[];
  for(let j=0;j<n;j++){
    const cy=pitch*(j+1);
    const ink=(x,y)=>{
      const i=4*((y+Math.round(tilt*(x/width-.5)))*width+x);
      data.fill(23,i,i+3);
    };
    for(let x=30;x<width-30;x++)for(let k=-2;k<=2;k++)ink(x,cy+k*g);
    if(j===blank)continue;
    for(let pos=0;pos<5;pos++){
      const x=Math.round((.18+.16*pos)*width),k=(pos+j)%5, y=cy+(2-k)*g;
      const up=k<2?1:-1;
      for(let i=-g;i<=g;i++)for(let t=-g;t<=g;t++)
        if(((i-t*.20)/(.59*g))**2+(t/(.46*g))**2<1)ink(x+i,y+t);
      for(let t=0;t<=3*g;t++)ink(x+up*Math.round(.5*g),y-up*t);
      labels.push({staff:j,x,step:'EGBDF'[k],octave:k<3?4:5});
    }
  }
  return {image:{width,height,data},labels};
}

for (const [rows,tilt,width,empty] of [[38,2,900,-1],[48,-3,910,7]]) {
  test('read '+rows+' small staves in paper order, preserving silent positions',()=>{
    const {image,labels}=orchestra(rows,4,tilt,width,empty);
    const before=image.data.slice();
    const {result, image:display, initialRows}=scan.recognize(image,{advanced:true});
    assert.deepEqual(image.data,before);
    assert.equal(display.height,image.height);
    assert.equal(result.staves.length,rows);
    assert.equal(result.notes.length,labels.length);
    assert.equal(scan.layoutRisk(image,result.staves,display.height),false);
    assert.equal(initialRows,0);
    assert.equal(scan.layoutRisk(image,result.staves,display.height,initialRows),true);
    for (const [i,staff] of result.staves.entries())
      assert.ok(Math.abs(staff.lines[2]-40*(i+1))<2,'staff '+(i+1));
    for (const [i,got] of result.notes.entries()) {
      const expected=labels[i];
      assert.equal(got.staff,expected.staff);
      assert.ok(Math.abs(got.x-expected.x)<4);
      assert.equal(got.step,expected.step);
      assert.equal(got.octave,expected.octave);
      assert.equal(got.type,'quarter');
      assert.ok(!got.dots && !got.chord);
    }
    const part=hands.select(result,'part',{groupSize:rows,partRow:rows});
    assert.equal(part.notes.length,5);
    assert.ok(part.notes.every(n=>n.sourceStaff===rows-1 && n.staff===0));
    if (empty>=0) {
      assert.match(result.warnings.join(' '),/第 8 行未识别出音符/);
      assert.throws(()=>hands.select(result,'part',{groupSize:rows,partRow:empty+1}),{code:'HANDS_EMPTY'});
    }
  });
}
test('a full 38-line page cannot be grouped using a nearby size',()=>{
  assert.equal(hands.maxGroupSize,48);
  const page={staves:Array(38).fill({}),notes:[]};
  assert.throws(()=>hands.select(page,'part',{groupSize:37,partRow:2}),{code:'GROUP_ROWS'});
});

test('large disagreements keep the caution even when the final row count looks plausible',()=>{
  const {image}=orchestra(22,6,0,960);
  const staves=Array.from({length:22},(_,i)=>({lines:[0,0,60*(i+1)]}));
  assert.equal(scan.layoutRisk(image,staves,image.height,22),false);
  assert.equal(scan.layoutRisk(image,staves,image.height,21),false);
  assert.equal(scan.layoutRisk(image,staves,image.height,14),true);
});

test('a worn silent row keeps the next instrument at its original position',()=>{
  const {image}=orchestra(16,4,0,900,5);
  const {width,data}=image;
  for(let y=228;y<=252;y++){
    const start=y*width*4;
    data.fill(255,start,start+4*320);
    data.fill(255,start+4*580,start+4*width);
  }
  const {result}=scan.recognize(image,{advanced:true});
  assert.equal(result.staves.length,16);
  assert.equal(result.notes.length,75);
  assert.ok(result.notes.every(n=>n.staff!==5));
  const voice=hands.select(result,'part',{groupSize:16,partRow:7});
  assert.equal(voice.notes.length,5);
  assert.ok(voice.notes.every(n=>n.sourceStaff===6 && Math.abs(n.y-280)<11));
});

test('four horizontal marks between instruments cannot introduce a false staff',()=>{
  const {image}=orchestra(16,6,0,900,5);
  const {width,data}=image;
  data.fill(255,360*width*4,361*width*4);
  const {result}=scan.recognize(image,{advanced:true});
  assert.equal(result.staves.length,15);
  assert.ok(result.staves.every(s=>Math.abs(s.lines[2]-360)>15));
});

test('an isolated gap in regular spacing cannot create a staff without ink',()=>{
  const {image}=orchestra(16,6,0,900,5);
  image.data.fill(255,337*image.width*4,384*image.width*4);
  const {result}=scan.recognize(image,{advanced:true});
  assert.equal(result.staves.length,15);
  assert.equal(result.notes.length,75);
  assert.ok(result.staves.every(s=>Math.abs(s.lines[2]-360)>15));
});
