'use strict';
const fs=require('node:fs'),{fromPgm}=require('./bulk-page.cjs'),ref=require('./symphony.cjs');
const page=+process.argv[2];
const [im,high]=process.argv.slice(3,5).map(x=>fromPgm(fs.readFileSync(x)));
const opts={advanced:true,clef:'G',beats:4,beatType:4,fifths:0};
const base=require('../../web/multiscan.js').recognize(im,opts,'auto').result;
const target=[];
const alt=[];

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
const hist={};
for(let i=0;i<rows.length;i++){
  if(!rows[i].staff.retried)continue;
  const before=rows[i].notes;
  const out=[];
  for(const extra of [{},{noSpot:true},{noBeam:true},{noOpening:true},{noSpot:true,noBeam:true,noOpening:true}]){
    const after=scan.readVacant(im,rows,i,{...opts,...extra})||[];
    const gone=before.filter(n=>!after.some(p=>n.x===p.x&&n.y===p.y&&n.type===p.type&&n.step===p.step&&n.octave===p.octave&&n.dots===p.dots));
    out.push([gone.length,after.length]);
  }
  if(out[0][0])hist[i+1]=out;
}
console.log('EXTRA',page,JSON.stringify(hist));