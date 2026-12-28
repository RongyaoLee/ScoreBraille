'use strict';
const fs=require('node:fs');
const k=process.argv[2];
const path='./web/enhance.js';
let s=fs.readFileSync(path,'utf8');
// Compare smooth local contrast normalization of faint strokes with the unmodified pipeline.
const options={
  baseline: s,
  conservative:s.replace('sd * 0.19 - 1.5','sd * 0.40 - 1.5'),
  narrow:s.replace('sd * 0.19 - 1.5','sd * 0.52 - 1.5'),
  mild:s.replace('sd * 0.19 - 1.5','sd * 0.30 - 1.5'),
  noresize:s.replace('gap < 9 : w < 760','gap < 8 : w < 240'),
  suppress:s.replace('sd * 0.19 - 1.5','sd * 0.30 - 2.5'),
  lessEdge:s.replace('center += 0.55 * flank','center += 0.22 * flank').replace('sd * 0.19 - 1.5','sd * 0.38 - 1.5'),
  smooth:s.replace('const { out, contrast, shading, sharpness, gap } = normalize(gray, w, h);',`const g2 = gray.slice();
    for (let i=w+1;i<w*h-w-1;i++)g2[i]=round((8*gray[i]+gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w])/12);
    const { out, contrast, shading, sharpness, gap } = normalize(g2, w, h);`).replace('sd * 0.19 - 1.5','sd * 0.41 - 1.5')
};
if(!options[k]) throw Error('Invalid trial');
fs.writeFileSync(path,options[k]);
const {exercise,measure}=require('./scripts/eval-eighth.cjs');
const multi=require('./web/multiscan.js');
const totals={};
for(let i=0;i<480;i++){
  const sample=exercise(92000003+919*i,true);
  const m=measure(sample,multi);
  for(const key of ['total',sample.gap<11?'small':'big',i<180?'first':'rest']){
    const z=totals[key]??={};
    for(const f of Object.keys(m))z[f]=(z[f]||0)+m[f];
  }
}
console.log('RESULT',JSON.stringify(totals));
