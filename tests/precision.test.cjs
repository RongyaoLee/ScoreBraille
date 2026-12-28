'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const multi = require('../web/multiscan.js');
const { exercise, measure } = require('../scripts/eval-eighth.cjs');
const { sample } = require('../scripts/eval-dotted-half.cjs');

test('a faint inner beam on a small staff does not create two extra eighths', () => {
  for (const i of [60,85]) {
    const r = measure(exercise(92000003 + 919*i, true), multi);
    assert.equal(r.exact, 1);
    assert.equal(r.out8, r.hit8);
    assert.equal(r.sixteenthHits, r.sixteenth);
  }
});

test('a double beam on a negative control stays distinct from an eighth pair', () => {
  for (const i of [5638, 6048, 6063]) {
    const r = measure(exercise(92000003 + 919*i, true), multi);
    assert.equal(r.controls, 1);
    assert.equal(r.false8Control, 0);
    assert.equal(r.sixteenthHits, r.sixteenth);
  }
});

test('mark uncertain main-voice heads on dense pages without flagging isolated exercises', () => {
  const opts = {advanced:true, beats:3, beatType:4, clef:'G', fifths:-1};
  for (const slope of [-.026, 0]) {
    const strip = sample({g:10,slope});
    const single = multi.recognize(strip, opts).result;
    assert.equal(single.notes.length,4);
    assert.equal(single.sustained.filter(n=>n.type==='half' && n.dots===1).length,6);
    assert.ok(!single.notes.some(n=>n.review));
    const retry = multi.recognize(strip, {...opts, densePage:true}).result;
    assert.deepEqual(retry.notes.filter(n=>n.review).map(n=>[n.x,n.review]),
      slope ? [[50,'missing']] : []);
    const data = new Uint8ClampedArray(strip.data.length*7);
    for(let i=0;i<7;i++) data.set(strip.data,i*strip.data.length);
    const page = {width:strip.width,height:strip.height*7,data};
    const r = multi.recognize(page, opts).result;
    assert.equal(r.staves.length,7);
    assert.equal(r.notes.length,28);
    assert.deepEqual(r.notes.filter(n=>n.review).map(n=>[n.staff,n.x,n.review]),
      slope ? [[3,50,'missing'],[5,320,'missing']] : []);
  }
});

test('a two-pixel tilted stem or a crowded middle head needs independent chord evidence', () => {
  const omr=require('../web/omr.js');
  const options={advanced:true,beats:3,beatType:4,clef:'G',fifths:-1};
  for (const cfg of [{g:22,stretch:1.12},{g:12,stretch:0},{g:12,stretch:1.12},
                     {g:10,stretch:1.12,stableGrid:true}]) {
    const scan = changes=>omr.recognize(sample({...cfg,slope:.037,...changes}),options);
    const r=scan({});
    assert.equal(r.notes.length,4);
    assert.equal(r.sustained?.filter(n=>n.type==='half' && n.duration===3 && n.dots===1).length,6);
    for (const missing of [{dots:false},{missing:true},{solid:true},{hollow:false}])
      assert.equal(scan(missing).sustained?.length || 0,0);
  }
});

test('weak stems need beam or flag evidence and do not displace a clean head', () => {
  for(const i of [10,17,122,160]) {
    const r=measure(exercise(92000003+919*i,true),multi);
    assert.equal(r.out8,r.hit8);
    assert.ok(r.hit8>=3);
    if(i===10 || i===160) assert.equal(r.hit8,r.eighth);
  }
});

test('faint paired beams retain the second stroke on degraded images', () => {
  for(const i of [53502,53525,53749,54959,55040]) {
    const r=measure(exercise(92000003+919*i,true),multi);
    assert.equal(r.out8,r.hit8);
    assert.equal(r.sixteenthHits,r.sixteenth);
  }
});

function page(g,edge=2,shade=255) {
  const width=64*g,height=88*g,data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let i=0;i<7;i++) {
    const y=(11+i*11)*g;
    const dot=(x,v,tone=20)=>{const k=4*((y+v)*width+x);data.fill(tone,k,k+3)};
    for(let x=3*g;x<width-3*g;x++) for(let j=-2;j<=2;j++)
      dot(x,j*g,i===0||i===6||j!==edge||x<15*g?20:shade);
    if(i===3) continue;
    for(let x=10*g;x<width-6*g;x+=10*g){
      if(i===4){for(let a=-Math.floor(.7*g);a<=.7*g;a++)for(let b=0;b<.5*g;b++)dot(x+a,b-g);continue;}
      if(i===5){for(let a=-2*g;a<=2*g;a++)dot(x,a);continue;}
      const center=(i%3-1)*g,dir=center>0?1:-1;
      for(let a=-g;a<=g;a++)for(let b=-g;b<=g;b++)
        if(((a-.31*b)/(.64*g))**2+((b+.31*a)/(.48*g))**2<=1)dot(x+a,b+center);
      for(let b=0;b<3.2*g;b++)dot(x+dir*Math.round(.52*g),center-dir*b);
    }
  }
  return {data,width,height};
}

test('faint outer rulings retain paper order and do not turn rests or bars into notes',()=>{
  for(const shade of [225, 250]) {
    for(const edge of [-2,2]) {
      const {staves,notes}=multi.recognize(page(6,edge,shade),{advanced:true}).result;
      assert.equal(staves.length,7);
      assert.deepEqual(staves.map((_,i)=>notes.filter(n=>n.staff===i).length),[5,5,5,0,0,0,5]);
      for(const i of [1,2]) {
        const part=notes.filter(n=>n.staff===i);
        if (shade >= 250) assert.ok(staves[i].retried);
        const scale = staves[i].gap / 6;
        assert.deepEqual(part.map(n=>Math.round((n.x+0.5)/scale-0.5)),[60,120,180,240,300]);
        assert.ok(part.every(n=>n.step===(i===1?'B':'G') && n.octave===4 &&
          n.type==='quarter' && !n.chord && !n.dots && (shade < 250 || n.review)));
      }
    }
  }
});

test('partial rows respect the selected bass clef and key signature',()=>{
  const opts={advanced:true,clef:'F',fifths:-2};
  const {staves,notes}=multi.recognize(page(6,2,250),opts).result;
  assert.deepEqual(staves.map(s=>!!s.partial),[false,true,true,false,false,false,false]);
  const bass=notes.filter(n=>n.staff===2);
  assert.equal(bass.length,5);
  assert.ok(bass.every(n=>n.step==='B' && n.octave===2 && n.alter===-1 && n.review==='rescan'));
});

test('a stronger ruling outside the fit prevents a whole-space pitch shift',()=>{
  const {fixture}=require('../scripts/eval-staff-recall.cjs');
  for(const k of [288,5139]){
    const {image,labels,g}=fixture(k);
    const {staves,notes}=multi.recognize(image,{advanced:true}).result;
    assert.equal(staves.length,7);
    for(const n of notes.filter(n=>n.staff===5)){
      assert.ok(labels.some(q=>q.row===5 && Math.abs(q.x-n.x)<.67*g &&
        n.step===q.step && n.octave===q.octave));
    }
  }
});
