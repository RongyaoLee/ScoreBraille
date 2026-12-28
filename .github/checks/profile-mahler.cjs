'use strict';
const fs=require('node:fs'),{fromPgm}=require('./bulk-page.cjs'),ref=require('./symphony.cjs');
const page=+process.argv[2];
const [im,high]=process.argv.slice(3,5).map(x=>fromPgm(fs.readFileSync(x)));
const opts={advanced:true,clef:'G',beats:4,beatType:4,fifths:0};
const base=require('../../web/multiscan.js').recognize(im,opts,'auto').result;
const target=ref.read(high).rows;
const alt=ref.halves(null,process.argv.slice(5)).rows;

function agreement(notes,i,reference=target){
  const other=reference.find(v=>Math.abs(v.y-base.staves[i].lines[2]/im.height)<.8*v.gap); if(!other)return [-1,0,0];
  let pos=0,hits=0;
  const seen=new Set();
  for(const n of notes) {
    const j=other.events.findIndex((v,j)=>!seen.has(j)&&Math.abs(v.x-n.x/im.width)<other.gap&&Math.abs(v.y-n.y/im.height)<.65*other.gap);
    if(j>=0){seen.add(j);pos++;if(other.events[j].id===[n.step,n.octave,n.alter||0,n.type,n.dots||0,!!n.chord].join('/'))hits++;}
  }
  return [other.events.length,pos,hits];
}
const scan=require('../../web/probe.cjs');
const rows=base.staves.map((staff,i)=>({staff,notes:base.notes.filter(n=>n.staff===i)}));
const empty=rows.map((r,i)=>i).filter(i=>!base.notes.some(n=>n.staff===i));
const hist={}, features=[];
for(const i of [...empty,...rows.map((r,k)=>k).filter(k=>rows[k].staff.retried&&rows[k].notes.length)]){
 const stat={},g=rows[i].staff.gap,flag=+!!rows[i].notes.length;
 scan.readVacant(im,rows,i,opts,stat);
 const key=[Math.round(g*4)/4,!!stat.passes,flag].join(':');
 hist[key]=(hist[key]||0)+1;
 if(!stat.passes||stat.passes.length!==3)continue;
 const abc=stat.passes;
 for(let t=0;t<2;t++)for(let n of abc[t]){
  const near=abc.map(a=>a.find(p=>Math.abs(p.x-n.x)<.45*g && Math.abs(p.y-n.y)<.4*g && n.type===p.type && n.dir===p.dir && n.step===p.step&&n.octave===p.octave)).filter(Boolean);
  if(near.length<2||t>0&&abc[0].some(p=>Math.abs(p.x-n.x)<g))continue;
  const x=agreement([n],i),y=agreement([n],i,alt);
  const dissent=abc.some(a=>a.some(p=>Math.abs(p.x-n.x)<1.16*g&&!near.includes(p)));
  const f=n.metrics.map((v,i)=>(i===6?Math.max:Math.min)(...near.map(p=>p.metrics[i])));
  features.push([flag,+(n.type==='half'),near.length,+dissent,...f,Math.max(x[1],y[1]),Math.max(x[2],y[2]),Math.min(x[2],y[2])]);
 }
}
console.log('PROFILE',page,JSON.stringify({hist,features}));