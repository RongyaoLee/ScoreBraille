'use strict';
// Compare the same page at two resolutions. Only scalar diagnostics leave this process.
const fs = require('node:fs');
const {fromPgm} = require('./bulk-page.cjs');
const scan = require('../../web/multiscan.js');
const options = {advanced:true, clef:'G', beats:4, beatType:4, fifths:0};

function read(input,engine=scan) {
  if (!input) return {rows:[], n:0, flags:0, blank:true};
  try {
    const {result:{staves,notes}, image, initialRows} = engine.recognize(input, options, 'auto');
    const rows = staves.map(s => ({y:s.lines[2]/image.height, gap:s.gap/image.height, empty:!!s.placeholder, events:[]}));
    for (const n of notes) {
      rows[n.staff].events.push({x:n.x/image.width, y:n.y/image.height,
        flag:!!n.review,id:[n.step,n.octave,n.alter||0,n.type,n.dots||0,!!n.chord].join('/')});
    }
    return {rows, n:notes.length, flags:notes.filter(n=>n.review).length,
      risk:engine.layoutRisk(input,staves,image.height,initialRows)};
  } catch (e) {
    if (!/^(没有找到五条等距谱线|找到谱线，但未识别出清晰的音符)/.test(e.message||'')) throw e;
    return {rows:[], n:0, flags:0, risk:engine.layoutRisk(input,[],input.height)};
  }
}

function summary(r) {
  return {rows:r.rows.length, placeholders:r.rows.filter(s=>s.empty).length,active:r.rows.filter(s=>s.events.length).length,
    notes:r.n, flags:r.flags, blank:!!r.blank, ...(r.risk==null?{}:{risk:r.risk})};
}

function compare(a,b) {
  // A line must match by physical midline, not just by its index in the output.
  const matches = [], used = new Set();
  let same = 0, shift = 0;
  for (const [i,s] of a.rows.entries()) {
    let j = -1, best = Infinity;
    b.rows.forEach((t,k)=>{
      const d = Math.abs(s.y-t.y)/Math.max(s.gap,t.gap);
      if (!used.has(k) && d<0.8 && d<best) { best=d; j=k; }
    });
    if (j<0) continue;
    matches.push([i,j]);
    used.add(j);
    if (i!==j) shift++;
    const t=b.rows[j], seen=new Set(), g=Math.max(s.gap,t.gap);
    for(const e of s.events) {
      const q=t.events.findIndex((v,k)=>!seen.has(k) && e.id===v.id &&
        Math.abs(e.x-v.x)<g && Math.abs(e.y-v.y)<0.6*g);
      if(q>=0) { seen.add(q); same++; }
    }
  }
  return {large:summary(a),small:summary(b),matched:matches.length,shift,same};
}



const selector=require('../../web/enhance.js');
function diagnose(input) {
  const {result:{staves},image}=scan.recognize(input,options,'auto');
  const list=scan.bands(input);
  scan.completeGrid(input,list);
  const rows=[];
  for(const s of staves.filter(v=>v.placeholder).slice(0,5)){
    const expected=s.lines[2]*input.height/image.height, g=s.gap*input.height/image.height, w=input.width;
    const i=list.findIndex(r=>Math.abs(r.mid-expected)<1.6*g);
    if(i<0) continue;
    const {mid,slope}=list[i];
    const trials=[];
    const lo=i? Math.round((list[i-1].mid+mid)/2):0,hi=i+1<list.length?Math.round((list[i+1].mid+mid)/2):input.height;
    for(const radius of [7]) for(const [factor,delta] of [1,1.4,2,.75].flatMap(f=>[0,-.4,.4,-1.15,1.15].map(v=>[f,v]))) {
      const d=slope+delta*g/w;
      const start=Math.max(Math.round(mid-radius*g),lo),end=Math.min(Math.round(mid+radius*g),hi);
      const crop=scan.strip(input,start,end,d);
      scan.level(crop.data,crop.width,crop.height);
      for(let p=0;p<crop.data.length;p+=4) {
        const val=255-factor*(255-crop.data[p]);
        crop.data[p]=crop.data[p+1]=crop.data[p+2]=val;
      }
      try{
        const segment=selector.recognize(crop,{...options,densePage:true});
        const row=scan.recover(segment,0,w,start,d);
        trials.push([factor,+(d*w).toFixed(2),segment.result.staves.length,+((row.staff.lines[2]-mid)/g).toFixed(2),+(row.staff.gap/g).toFixed(2),row.notes.length,+scan.merit(row).toFixed(2),row.notes.filter(n=>n.review).length]);
      }catch(e){if(factor===1 && !delta) trials.push([String(e.message).slice(0,35)])}
    }
    rows.push({mid,g,w,dy:slope*w,confirmed:!!list[i].confirmed,lo,hi,trials});
  }
  return {size:input.height,rows};
}
console.log(JSON.stringify({sizes:process.argv.slice(2).map(f=>diagnose(fromPgm(fs.readFileSync(f))))}));
