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
