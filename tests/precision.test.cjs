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

test('mark only unconfirmed main-voice heads when a one-pixel stem path is used', () => {
  const opts = {advanced:true, beats:3, beatType:4, clef:'G', fifths:-1};
  for (const slope of [-.026, .037, 0]) {
    const r = multi.recognize(sample({g:10,slope}),opts).result;
    assert.equal(r.notes.length,4);
    assert.deepEqual(r.notes.filter(n=>n.review).map(n=>[n.x,n.review]),
      slope === -.026 ? [[50,'missing']] : []);
    assert.equal(r.sustained.filter(n=>n.type==='half' && n.dots===1).length,6);
  }
});
