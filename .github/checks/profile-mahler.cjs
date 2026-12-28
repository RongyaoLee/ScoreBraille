'use strict';
const fs=require('node:fs'),{fromPgm}=require('./bulk-page.cjs'),ref=require('./symphony.cjs');
const page=+process.argv[2];
const [im,high]=process.argv.slice(3).map(x=>fromPgm(fs.readFileSync(x)));
const opts={advanced:true,clef:'G',beats:4,beatType:4,fifths:0};
const base=require('../../web/multiscan.js').recognize(im,opts,'auto').result;
const target=ref.read(high).rows;
function agreement(notes,i){
  const other=target[i]; if(!other)return [-1,0,0];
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
const out=[];
for(const i of empty){
 const s=rows[i].staff;
 const stat={i:i+1,g:+s.gap.toFixed(2),raw:[],after:[]};
 const notes=scan.readVacant(im,rows,i,opts,stat)||[];
 if(!stat.stage)continue;
 const data={i:i+1,reference:target[i].events.length};
 for(const k of Object.keys(stat.stage[0])){
   const [a,b,c]=stat.stage.map(p=>p[k]);
   const similar=n=>m=>m.octave===n.octave&&m.step===n.step&&m.type===n.type&&m.dots===n.dots&&m.dir===n.dir&&Math.abs(m.x-n.x)<.5*s.gap;
   const pair=a.filter(n=>b.some(similar(n))||c.some(similar(n)));
   const tri=a.filter(n=>b.some(similar(n))&&c.some(similar(n)));
   data[k]=[a.length,...agreement(a,i).slice(1),pair.length,...agreement(pair,i).slice(1),tri.length,...agreement(tri,i).slice(1)];
 }
 out.push(data);
}
const totals={};for(const k of Object.keys(out[0]))if(Array.isArray(out[0][k]))totals[k]=out[0][k].map((_,j)=>out.reduce((s,x)=>s+x[k][j],0));console.log('PROFILE',page,JSON.stringify([totals]));
