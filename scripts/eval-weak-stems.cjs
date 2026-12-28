#!/usr/bin/env node
'use strict';
// Repeatable post-release regression set. It is no longer a blind test.
// Use the same generator for both versions to make the comparison paired.
const path = require('node:path');
const {exercise, measure} = require('./eval-eighth.cjs');
const args = process.argv.slice(2);
const index = args.indexOf('--baseline');
if (index >= 0 && (!args[index+1] || args[index+1].startsWith('--'))) {
  throw Error('Pass the previous web directory after --baseline');
}
const targets = [['current', require('../web/multiscan.js')]];
if (index >= 0) targets.unshift(['baseline',require(path.resolve(args[index+1], 'multiscan.js'))]);
for (const [name,engine] of targets) {
  const total = {};
  for (let i=71000;i<73400;i++) {
    const result=measure(exercise(92000003+919*i,true),engine);
    for (const [key,value] of Object.entries(result)) total[key]=(total[key]||0)+value;
  }
  const extra=total.predicted-total.hits, extra8=total.out8-total.hit8;
  console.log(name,JSON.stringify({...total,extra,extra8}));
  if (name==='current' && args.includes('--check') &&
      (total.pages!==2400 || total.expected!==18240 || total.eighth!==7680 ||
       total.hits<16489 || extra>356 || total.exact<1546 || total.failures>2 ||
       total.hit8<7067 || extra8>29 || total.false8Control>10 || total.sixteenthHits<4476)) {
    throw Error('Check degraded page precision and recall before packaging.');
  }
}
