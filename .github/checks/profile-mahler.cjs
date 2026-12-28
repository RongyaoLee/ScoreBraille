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
const begin=performance.now();
const test=scan.recognize(im,opts,'auto').result;
const ms=Math.round(performance.now()-begin);
if(base.staves.length!==test.staves.length||base.staves.some((s,i)=>s.lines[2]!==test.staves[i].lines[2]))throw Error('Staff geometry changed');
const out={page,ms,rows:base.staves.length,empty:empty.length,removed:0,remaining:0,newRows:0,notes:0,pos:0,either:0,both:0,first:0,second:0,examples:[]};
for(const note of base.notes)if(!test.notes.some(n=>n.x===note.x&&n.y===note.y&&n.staff===note.staff&&n.type===note.type&&n.step===note.step&&n.octave===note.octave&&n.dots===note.dots))out.removed++;
for(const i of empty){
 const notes=test.notes.filter(n=>n.staff===i);
 if(!notes.length){out.remaining++;continue}
 out.notes+=notes.length;out.newRows++;let pos=0,hits=0;
 for(const n of notes){
   if(n.review!=='rescan'||!test.staves[i].partial)throw Error("Unflagged reread");
   const a=agreement([n],i),b=agreement([n],i,alt);
   out.pos+=Math.max(a[1],b[1]);pos+=Math.max(a[1],b[1]);out.first+=a[2];out.second+=b[2];
   out.either+=Math.max(a[2],b[2]);hits+=Math.max(a[2],b[2]);out.both+=Math.min(a[2],b[2]);
 }
 out.examples.push([i+1,notes.length,pos,hits]);
}
for (let i=0; i<rows.length;i++) {
 const prior=rows[i].notes;
 if(!prior.length)continue;
 const gone=prior.filter(n=>!test.notes.some(p=>p.staff===i&&n.x===p.x&&n.y===p.y&&n.type===p.type&&n.step===p.step&&n.octave===p.octave&&n.dots===p.dots));
 if(gone.length)console.log('EXTRA removed',page,i+1,gone.length,agreement(gone,i),agreement(gone,i,alt));
 const changed=test.notes.filter(n=>n.staff===i&&!prior.some(p=>n.x===p.x&&n.y===p.y&&n.type===p.type&&n.dots===p.dots&&n.step===p.step&&n.octave===p.octave));
 if(changed.length)console.log('EXTRA',page,i+1,changed.length,agreement(changed,i),agreement(changed,i,alt));
}
console.log('VERIFY',JSON.stringify(out));
if(out.removed)throw Error('Existing note changed in the orchestral page set');
