'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {fixture}=require('../scripts/eval-staff-recall.cjs');
const omr=require('../web/omr.js');

test('an independently verified staff can be empty without a placeholder flag',()=>{
  // Inject only the failure of the full-page and crop readers. Exercise
  // actual grid confirmation, strip recognition and merging on pixels.
  const {image,labels,g}=fixture(5);
  // Seven complete five-line groups. Blank, whole-rest-like and bar-only
  // controls stay between the four generated exercise lines.
  const staves=Array.from({length:7},(_,i)=>{
    const lines=[5,6,7,8,9].map(y=>(14*i+y)*g);
    for (const y of lines) for(let x=g;x<image.width-g;x++) {
      const p=4*(y*image.width+x);
      image.data.fill(22,p,p+3);
    }
    return {gap:g,lines,slope:0,x1:g,x2:image.width-g};
  });
  const anchor={x:50,y:g*7,step:'E',octave:4,staff:0,type:'quarter',duration:1,measure:1};
  const result={staves,notes:[anchor],warnings:[],sustained:[{...anchor,staff:1,type:'half',dots:1,duration:3}]};
  const selector={recognize(input){
    if(input!==image) throw Error('no crop reading');
    return {image:input,result,quality:'normal',used:'original'};
  }};
  const ctx={Uint8ClampedArray,ScoreEnhance:selector,StaffOMR:omr};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/multiscan.js'),'utf8'),ctx);
  const scan=ctx.ScoreMultiScan;
  assert.equal(scan.recognize(image,{advanced:false},'auto').result,result);
  assert.equal(scan.recognize(image,{advanced:true},'original').result,result);
  const actual=scan.recognize(image,{advanced:true},'auto').result;
  assert.equal(actual.staves.length,7);
  assert.equal(actual.sustained.length,1);
  assert.equal(actual.sustained[0].staff,1);
  assert.equal(actual.notes.filter(n=>n.staff===0).length,1);
  assert.equal(actual.notes.filter(n=>n.staff>=1 && n.staff<=4).length,0);
  const used=new Set();
  for (const row of [5,6]) {
    assert.equal(actual.staves[row].partial,true);
    const notes=actual.notes.filter(n=>n.staff===row);
    assert.ok(notes.length>=2);
    for (const n of notes) {
      assert.equal(n.review,'rescan');
      const q=labels.find(l=>!used.has(l)&&l.row===row&&l.step===n.step&&l.octave===n.octave&&
        l.type===n.type&&(l.dots||0)===(n.dots||0)&&Math.abs(l.x-n.x)<.67*g&&Math.abs(l.y-n.y)<.67*g);
      assert.ok(q,'Unmatched candidate on line '+(row+1));
      used.add(q);
    }
  }
  assert.equal(result.notes.length,1);
  assert.equal(staves.some(s=>s.partial || s.retried),false);
});
