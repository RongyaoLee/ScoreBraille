'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {bands, layoutRisk} = require('../web/multiscan.js');

function layout(n, gap=7, tilt=0) {
  const width=680, height=Math.max(420,(n+1)*gap*9);
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  const staves=[];
  for(let j=1;j<=n;j++) {
    const lines=[-2,-1,0,1,2].map(k=>(9*j+k)*gap);
    staves.push({lines});
    for(const cy of lines) for(let x=38;x<width-38;x++) {
      const y=cy+Math.round((x/width-.5)*tilt),i=(y*width+x)*4;
      data.fill(25,i,i+3);
    }
  }
  return {image:{data,width,height},staves};
}

test('layout audit uses source coordinates even after enlargement and beyond 24 staves',()=>{
  for(const [n,gap,d] of [[16,8,6],[38,4,-4],[35,7,2]]) {
    const {image,staves}=layout(n,gap,d);
    const full=staves.map(s=>({lines:s.lines.map(y=>y*2)}));
    const original=JSON.stringify(full);
    assert.equal(layoutRisk(image,full,image.height*2),false);
    assert.equal(JSON.stringify(full),original);
    assert.equal(layoutRisk(image,full.slice(2),image.height*2),true);
    assert.equal(layoutRisk(image,[],image.height),true);
  }
});
test('matching totals do not mask missing positions or a shifted fixed part',()=>{
  const {image,staves}=layout(16);
  const rows=staves.slice(2);
  rows.push({lines:[0,1,2,3,4]},{lines:[4,5,6,7,8]});
  assert.equal(rows.length,staves.length);
  assert.equal(layoutRisk(image,rows,image.height),true);
});
test('short exercises, blank images, and ruled paper do not trigger the dense warning',()=>{
  const {image,staves}=layout(4);
  assert.equal(layoutRisk(image,staves.slice(0,1),image.height),false);
  image.data.fill(255);
  assert.equal(layoutRisk(image,[],image.height),false);
  for(let y=5;y<image.height;y+=5) {
    for(let x=0;x<image.width;x++) {
      const p=4*(image.width*y+x);
      image.data.fill(0,p,p+3);
    }
  }
  assert.equal(layoutRisk(image,[],image.height),false);
});
test('multiscan bands recover dense 28-staff pages including when gap approaches page-scaled radius',()=>{
  const {image}=layout(28, 7, 0);
  assert.equal(bands(image).length, 28);
});
