'use strict';
const fs=require('node:fs');
const {read,halves}=require('../../previous/.github/checks/symphony.cjs');
const {fromPgm}=require('./bulk-page.cjs');
const candidate=require('./symphony.cjs');
const [big,small,...high]=process.argv.slice(2);
const inputs=[big,small].map(path=>fromPgm(fs.readFileSync(path)));
const baseline=inputs.map(read);
const reference=baseline.some(r=>r.rows.some(s=>s.placeholder))?halves(null,high):{rows:[]};
function match(row,other) {
  const matched=other.rows.filter(t=>Math.abs(t.y-row.y)<.82*Math.max(t.gap,row.gap));
  return matched.length===1 ? matched[0] : null;
}
function score(row,refs,mode) {
  const used=refs.map(()=>new Set());
  return row.events.filter(e=>refs.some((ref,i)=>{
    if(!ref)return false;
    const g=Math.max(row.gap,ref.gap);
    const j=ref.events.findIndex((q,k)=>!used[i].has(k)&&Math.abs(q.x-e.x)<g&&Math.abs(q.y-e.y)<.6*g&&
      (mode===0||mode===1&&q.id.split('/').slice(0,3).join('/')===e.id.split('/').slice(0,3).join('/')||q.id===e.id));
    if(j<0)return false;
    used[i].add(j);
    return true;
  })).length;
}
const rows=[],stat={old:0,new:0,nonSlot:0,unstable:0,added:0,unmarked:0};
const scans=baseline.map((a,k)=>a.rows.some(r=>r.placeholder||!r.events.length)?candidate.read(inputs[k]):a);
for(const [k,a] of baseline.entries()){
  if(!a.rows.length)continue;
  const b=scans[k];
  stat.old+=a.rows.filter(s=>s.placeholder).length;
  stat.new+=b.rows.filter(s=>s.placeholder).length;
  stat.nonSlot+=a.rows.filter(s=>!s.placeholder&&!s.events.length).length;
  if(b.rows.length!==a.rows.length)stat.unstable++;
  for(const [i,s] of a.rows.entries()){
    const t=b.rows[i];
    if(!t||Math.abs(t.y-s.y)>.79*s.gap){stat.unstable++;continue}
    if(s.events.length){
      if(s.events.length!==t.events.length||score(s,[t],2)!==s.events.length)stat.unstable++;
      continue;
    }
    if(!s.placeholder&&!t.events.length) continue;
    const p=match(s,baseline[1-k]),q=match(s,reference),refs=[p,q];
    const n=t.events.length;
    stat.added+=n;
    stat.unmarked+=t.events.filter(e=>!e.flag).length;
    rows.push([k,i+1,+(s.gap*inputs[k].height).toFixed(2),p?p.events.length:-1,q?q.events.length:-1,
        n,score(t,refs,0),score(t,refs,1),score(t,refs,2),score(t,[q],2),score(t,[p],2),+s.placeholder,score(t,[match(s,scans[1-k])],2)]);
  }
}
console.log(JSON.stringify({...stat,rows}));