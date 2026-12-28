'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Reader=require('../web/reader.js');

function score(staffs){
  return staffs.map((staff,i)=>({step:'C',octave:4,type:'quarter',measure:i+1,staff,sourceStaff:2*staff}));
}
test('warn on a gap in the selected part, not on normal spacing between systems',async()=>{
  const said=[], visited=[];
  const r=Reader.create({speakSegment:async t=>said.push(t),
    beforeLine:(a,b)=>{visited.push([a,b]);return b-a>1?'gap. ':'';}});
  await r.start(score([0,0,1,3]));
  assert.deepEqual(visited,[[0,1],[1,3]]);
  assert.deepEqual(said.map(s=>s.startsWith('gap. ')),[false,false,false,true]);
  said.length=0;
  await r.start(score([0,3]),1);
  assert.equal(said.length,1);
  assert.ok(!said[0].includes('gap.'));
});
test('a warning interrupted by pause repeats with its destination and stops cleanly',async()=>{
  let speak=0;
  const r=Reader.create({beforeLine:()=>'gap. ',speakSegment:t=>{
    if(t.startsWith('gap. ') && ++speak===1)return new Promise(()=>{});
  }});
  const pass=r.start(score([0,2]));
  await new Promise(done=>setImmediate(done));
  r.pause();
  await pass;
  assert.equal(speak,1);
  await r.resume();
  assert.equal(speak,2);
  assert.equal(r.getState(),'ended');
});
