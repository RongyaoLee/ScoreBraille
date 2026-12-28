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
    const rows = staves.map(s => ({y:s.lines[2]/image.height, gap:s.gap/image.height, events:[]}));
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
  return {rows:r.rows.length, active:r.rows.filter(s=>s.events.length).length,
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



function diagnose(input) {
  const {result:{staves},image,initialRows}=scan.recognize(input,options,'auto');
  const list=scan.bands(input);
  const fixed=list.map(r=>({...r}));
  scan.completeGrid(input,fixed);
  const key=v=>Math.round(v);
  const scale=input.height/image.height;
  return {size:input.height,width:input.width,initialRows,
    rows:staves.map(s=>[key(s.lines[2]*scale),+(s.gap*scale).toFixed(1),+!!s.placeholder]),
    raw:list.map(r=>key(r.mid)),fixed:fixed.map(r=>key(r.mid)),
    gaps:fixed.map(r=>r.gap),grid:[[.2,.8],[.17,.83],[.15,.48],[.52,.85]].map(bounds=>scan.gridPeaks(input,...bounds).map(r=>key(r.mid)).sort((a,b)=>a-b)),
    risk:scan.layoutRisk(input,staves,image.height,initialRows)};
}
console.log(JSON.stringify({sizes:process.argv.slice(2).map(f=>diagnose(fromPgm(fs.readFileSync(f))))}));
