'use strict';
// Compare the same page at two resolutions. Only scalar diagnostics leave this process.
const fs = require('node:fs');
const {fromPgm} = require('./bulk-page.cjs');
const scan = require('../../web/multiscan.js');
const options = {advanced:true, clef:'G', beats:4, beatType:4, fifths:0};

function read(input, reader=scan) {
  if (!input) return {rows:[], n:0, flags:0, blank:true};
  try {
    const {result:{staves,notes}, image, initialRows} = reader.recognize(input, options, 'auto');
    const rows = staves.map(s => ({y:s.lines[2]/image.height, gap:s.gap/image.height, events:[]}));
    for (const n of notes) {
      rows[n.staff].events.push({x:n.x/image.width, y:n.y/image.height,
        flag:!!n.review,id:[n.step,n.octave,n.alter||0,n.type,n.dots||0,!!n.chord].join('/')});
    }
    return {rows, n:notes.length, flags:notes.filter(n=>n.review).length,
      risk:scan.layoutRisk(input,staves,image.height,initialRows)};
  } catch (e) {
    if (!/^(没有找到五条等距谱线|找到谱线，但未识别出清晰的音符)/.test(e.message||'')) throw e;
    return {rows:[], n:0, flags:0, risk:scan.layoutRisk(input,[],input.height)};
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

// Re-scan overlapping halves of the *same* small raster. Use the middle line
// to assign a staff to one half. The overlap supplies context, not new pixels.
function halves(input,high) {
  if (!input && !high) return read(input);
  const {width,height,data}=high ? {height:3600} : input;
  const out={rows:[],n:0,flags:0};
  for (let half=0;half<2;half++) {
    const start=half?Math.floor(0.42*height):0;
    const end=half?height:Math.ceil(0.58*height);
    const crop=read(high ? fromPgm(fs.readFileSync(high[half]))
                         : {width,height:end-start,data:data.slice(start*width*4,end*width*4)});
    const mapY=y=>(start+y*(end-start))/height;
    for (const row of crop.rows) {
      row.y=mapY(row.y);
      if (Number(row.y>=0.5)!==half) continue;
      row.gap*=(end-start)/height;
      for (const e of row.events) e.y=mapY(e.y);
      out.rows.push(row);
      out.n+=row.events.length;
      out.flags+=row.events.filter(e=>e.flag).length;
    }
  }
  return out;
}

// For manual staff counts, pool darkness over the central 60% of each scan
// line. Collapse the horizontal axis entirely. No note positions are retained.
// This diagnostic does not use any output from the app or change its input.
function profile({data,width:w,height:h}) {
  let best=0, values;
  for (let d=-24;d<=24;d++) {
    const row=new Float64Array(h);
    let count=0;
    for (let x=Math.floor(w*.2);x<w*.8;x+=4) {
      const dy=Math.round((x/w-.5)*d);
      for(let y=Math.max(0,-dy);y<Math.min(h,h-dy);y++)
        row[y]+=255-data[((y+dy)*w+x)*4];
      count++;
    }
    const weight=row.reduce((s,v)=>s+v*v,0);
    if (weight>best) {
      best=weight;
      values=Array.from(row,v=>Math.round(100*v/(255*count)));
    }
  }
  return values;
}

if (require.main === module) {
  const [big,small,inspect,...high]=process.argv.slice(2);
  const input=fromPgm(fs.readFileSync(big)), low=fromPgm(fs.readFileSync(small));
  const old=read(input,require('../../previous/web/multiscan.js'));
  const current=read(input);
  const alt=[read(low),halves(null,high),halves(input)];
  const events=s=>s.rows.flatMap(r=>r.events.map(e=>({...e,g:r.gap})));
  const compareTo=events(old), indices=alt.map(events);
  function paired(e,other) {
    let bestIndex=-1, best=Infinity;
    other.forEach((v,i)=>{
      if(v.id!==e.id) return;
      const g=Math.max(e.g,v.g);
      const dx=Math.abs(e.x-v.x)/g,dy=Math.abs(e.y-v.y)/g;
      if(dx<1 && dy<.6 && dx+dy<best) {bestIndex=i;best=dx+dy;}
    });
    if(bestIndex<0)return false;
    other.splice(bestIndex,1);
    return true;
  }
  const unique=events(current).filter(e=>!paired(e,compareTo));
  const check=indices.map(other=>unique.filter(e=>paired(e,other)).length);
  process.stdout.write(JSON.stringify({total:current.n,flags:current.flags,added:unique.length,removed:compareTo.length,
    flagged:unique.filter(e=>e.flag).length,at1536:check[0],at3600:check[1],split2700:check[2]}));
}
