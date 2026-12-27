#!/usr/bin/env node
'use strict';
// Independent, synthetic staff-position and note checks. No fonts or scans.
// Pass an older web directory to compare the same images with a prior build.
const path = require('node:path');
const implementations = [require('../web/multiscan.js')];
if (process.argv[2]) implementations.unshift(require(path.resolve(process.argv[2],'multiscan.js')));

function sheet(seed, count, gap) {
  let rng = seed;
  const random = () => ((rng = (Math.imul(1664525,rng)+1013904223)>>>0) / 4294967296);
  const width = Math.floor(gap*(180+50*random())), height = (count+1)*gap*11;
  const data = new Uint8ClampedArray(width*height*4).fill(255);
  const rows = [], labels = [];
  const angle = (random()-.5)*.012;
  for (let i=0;i<count;i++) {
    const cy = Math.round((11*(i+1)+random()-.5)*gap);
    const slope = angle+(random()-.5)*.005;
    const offset = x => Math.round(slope * (x-width/2));
    const tone = 15+Math.floor(random()*115);
    const ink = (x,y) => {
      const p=4*((y+offset(x))*width+x);
      data.fill(tone+Math.round(x*38/width),p,p+3);
    };
    rows.push(cy);
    for (let x=5*gap;x<width-5*gap;x++) {
      for(let k=-2;k<=2;k++) ink(x,cy+k*gap);
    }
    if ((i+seed)%13===0) continue;
    const size = 5+Math.floor(random()*7);
    for (let j=0;j<size;j++) {
      const pitch = Math.floor(random()*9);
      const x = Math.floor((j+.65+.45*random())*width/(size+1));
      const y = Math.round(cy+(2-pitch/2)*gap);
      const up = pitch<4?1:-1;
      const hollow = random()<.27;
      for (let dx=-gap;dx<=gap;dx++) for (let dy=-gap;dy<=gap;dy++) {
        const u = (dx-.31*dy)/gap, v = (dy+.31*dx)/gap;
        if ((u/.64)**2+(v/.48)**2<=1 && !(hollow && (u/.42)**2+(v/.24)**2<=1))
          ink(x+dx,y+dy);
      }
      for (let t=0;t<3.2*gap;t++) ink(x+up*Math.round(.52*gap),y-up*t);
      labels.push({x,y:y+offset(x),row:i,step:'CDEFGAB'[(30+pitch)%7],
        octave:Math.floor((30+pitch)/7),type:hollow?'half':'quarter'});
    }
  }
  return {image:{data,width,height},gap,rows,labels};
}

function assess(reader,{image,gap,rows,labels}) {
  let scan;
  try { scan = reader.recognize(image,{advanced:true},'auto'); }
  catch (e) { if (!/^(没有找到五条等距谱线|找到谱线，但未识别)/.test(e.message)) throw e; }
  const {staves,notes} = scan?.result || {staves:[],notes:[]};
  const scale = (scan?.image.width || image.width)/image.width;
  const used = new Set(), matched = new Set();
  let indexHits=0;
  const indices = staves.map((s,i)=>{
    const y=(s.lines[2]+.5)/scale-.5;
    const j=rows.findIndex((v,k)=>!used.has(k)&&Math.abs(v-y)<=.8*gap);
    if (j>=0) { used.add(j); if(i===j) indexHits++; }
    return j;
  });
  for (const n of notes) {
    const j=labels.findIndex((m,i)=>!matched.has(i)&&m.row===indices[n.staff]&&
      Math.abs(m.x-n.x/scale)<.75*gap && Math.abs(m.y-n.y/scale)<.6*gap &&
      m.step===n.step && m.octave===n.octave && m.type===n.type && !n.dots && !n.chord);
    if (j>=0) matched.add(j);
  }
  return {rows:rows.length,detected:staves.length,located:used.size,indexHits,
    expected:labels.length,predictions:notes.length,correct:matched.size};
}

const stats=implementations.map(()=>({}));
for (const count of [16,26,35,38]) for (const gap of [4,5,6]) for (let trial=0;trial<2;trial++) {
  const input=sheet(962190+count*101+gap*11+trial,count,gap);
  for (const [i,reader] of implementations.entries()) {
    const values=assess(reader,input);
    for (const key of [gap,'all']) {
      const sum=stats[i][key] ||= {};
      for (const [name,v] of Object.entries(values)) sum[name]=(sum[name]||0)+v;
    }
  }
}
for (const [i,totals] of stats.entries()) {
  console.log(i===stats.length-1?'Current':'Baseline');
  for (const [gap,s] of Object.entries(totals)) {
    const f1=(200*s.correct/(s.expected+s.predictions)).toFixed(2);
    console.log(gap,JSON.stringify({...s,f1}));
  }
}
