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
const totals={};
for(const i of empty){
 const s=rows[i].staff;
 const stat={i:i+1,g:+s.gap.toFixed(2),raw:[],after:[]};
 const notes=scan.readVacant(im,rows,i,opts,stat)||[];
 if(!stat.stage)continue;
 for(const k of Object.keys(stat.stage[0])){
   const [a,b,c]=stat.stage.map(p=>p[k]);
   const similar=n=>m=>m.octave===n.octave&&m.step===n.step&&m.type===n.type&&m.dots===n.dots&&m.dir===n.dir&&Math.abs(m.x-n.x)<.5*s.gap;
   const pair=a.filter(n=>b.some(similar(n))||c.some(similar(n)));
   const tri=a.filter(n=>b.some(similar(n))&&c.some(similar(n)));
   function measure(nn){
     let x=[+(nn.length>0),nn.length,0,0,0,0,0];
     for(let n of nn){
       const p=agreement([n],i),q=agreement([n],i,alt);
       x[2]+=Math.max(p[1],q[1]);x[3]+=p[2];x[4]+=q[2];x[5]+=Math.max(p[2],q[2]);x[6]+=Math.min(p[2],q[2]);
     }
     return x;
   }
   const stats=[...measure(pair),...measure(tri)];
   totals[k]=stats.map((v,j)=>v+(totals[k]?.[j]||0));
 }
}
console.log('PROFILE',page,JSON.stringify([totals]));