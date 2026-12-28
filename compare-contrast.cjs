'use strict';
const fs=require('node:fs');
const k=process.argv[2],path='./web/omr.js';
const s=fs.readFileSync(path,'utf8');
const penalty=s.replace(/found\.sort\(\(a,b\) => g>12 && a\.faint[\s\S]*?b\.score-a\.score\);/,
  'found.sort((a,b) => b.score-a.score + (g>12 ? .035*(Number(a.faint)-Number(b.faint)) : 0));');
const modes={
  priority:s,
  beamOnly:s.replace('g>12 && e.dots && !e.tip','g>12'),
  penalty,
  strict:penalty.replace('near+far>=.60*g','near+far>=1.02*g'),
  short:penalty.replace('near+far>=.60*g','near+far>=.80*g').replace('g>12 && e.dots && !e.tip','g>12 && (!e.tip || e.dots)'),
  robust:penalty.replace('near+far>=.60*g','near+far>=.85*g').replace('g>12 && e.dots && !e.tip','g>12 && e.dots'),
  vertical:penalty.replace('near>=.25*g && far>=.25*g && near+far>=.60*g','near>=.39*g && far>=.35*g && near+far>=.88*g')
};
fs.writeFileSync(path,modes[k]);
const {exercise,measure}=require('./scripts/eval-eighth.cjs');
const multi=require('./web/multiscan.js');
for(const offset of [0,5000,27000,38100]) {
  const total={}, byType={};
  const bad=[];
  for(let i=offset;i<offset+(offset===0?180:400);i++) {
    const sample=exercise(92000003+919*i,true);
    let scan;
    const m=measure(sample,{recognize(...args){return scan=multi.recognize(...args)}});
    for(const key of Object.keys(m))total[key]=(total[key]||0)+m[key];
    if(m.hit8<m.out8){
      bad.push(i);
      const scale=scan.image.width/sample.image.width;
      for (const n of scan.result.notes.filter(n=>n.type==='eighth')){
        const nearest=sample.label.find(e=>Math.abs(n.x/scale-e.x)<sample.gap*.67 && Math.abs(n.y/scale-e.y)<sample.gap*.67);
        const key=nearest?.group||'unmatched';
        if (!nearest || nearest.type!=='eighth'||n.step!==nearest.step||n.dots!==nearest.dots)byType[key]=(byType[key]||0)+1;
      }
    }
  }
  console.log('CHECK',offset,JSON.stringify({total,byType,bad}));
}