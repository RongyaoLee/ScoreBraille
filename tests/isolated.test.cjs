'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../web/multiscan.js');
const {check}=require('../scripts/eval-isolated.cjs');

test('small staff retries distinguish half notes from quarters and keep augmentation dots',()=>{
  for(const gap of [3.75,4,4.125,4.25]) {
    const result=check(engine,gap,32);
    assert.equal(result.expected,640);
    // An empty result would have no false positives. Check coverage too.
    assert.ok(result.correct>=200 && result.bad<=4,JSON.stringify(result));
  }
});
