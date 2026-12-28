#!/usr/bin/env node
'use strict';
const {exercise}=require('./eval-eighth.cjs');

// Alternate real note rows with negative controls. Keep all labels in
// paper coordinates to catch accidental reassignment to adjacent parts.
function fixture(index,tiny=false) {
  const g=tiny?4:5+index%6, rows=[], labels=[];
  const edge=index%4<2?5:9;
  for(const i of [0,1,5,6]) {
    rows[i]=exercise(3287011+index*9217+i*371,(i===1 || i===5) && Math.floor(index/6)%2===1,
      {gap:g,edge:i===0||i===6?0:edge,fade:[0,.10,.18,.38][Math.floor(index/12)%4]});
  }
  const width=Math.max(...rows.filter(Boolean).map(r=>r.image.width)),height=7*14*g;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  for(let i=0;i<7;i++) {
    const start=14*i*g;
    if (rows[i]) {
      const a=rows[i].image;
      for(let j=0;j<a.height;j++)data.set(a.data.subarray(4*j*a.width,4*(j+1)*a.width),4*width*(start+j));
      for(const n of rows[i].label) labels.push({...n,row:i,y:n.y+start});
      continue;
    }
    const mark=(x,y,gray=22)=>{const p=4*((start+y)*width+x);data.fill(gray,p,p+3)};
    for(let x=g;x<width-g;x++)for(let k=5;k<=9;k++)mark(x,k*g,k===edge&&x>width/4?225:22);
    if (i===2) continue;
    for(let x=4*g;x<width-2*g;x+=6*g) {
      if(i===3) {
        for(let dx=-Math.floor(.7*g);dx<=.7*g;dx++)for(let dy=0;dy<.5*g;dy++)mark(x+dx,6*g+dy);
      } else {
        for(let v=5*g;v<=9*g;v++)mark(x,v);
        if(index%2)for(let v=-g;v<=g;v++)mark(x+2*g+v,8*g+Math.floor(g*.5));
      }
    }
  }
  return {image:{data,width,height},labels,g};
}

function run(start,count,engine,baseline,tiny=false) {
  const stats={pages:0,all:0,hits:0,extra:0,oldHits:0,oldExtra:0,negatives:0,unreadable:0,
    recovered:0,correct:0,partialRecovered:0,partialCorrect:0,
    wrong:0,position:0,pitch:0,wrongTypes:{},changed:0,newNegative:0};
  for(let k=start;k<start+count;k++){
    const {image,labels,g}=fixture(k,tiny);
    stats.pages++;stats.all+=labels.length;
    const scan=reader=>{
      try {return reader.recognize(image,{advanced:true},'auto');}
      catch(e) {if(!/谱线|未识别/.test(e.message))throw e;}
    };
    const old=baseline&&scan(baseline),cur=scan(engine);
    const matches=(n,q)=>n.type===q.type&&(n.dots||0)===(q.dots||0)&&n.step===q.step&&n.octave===q.octave;
    if (old) {
      const osc=old.image.width/image.width, oUsed=new Set();
      const oPaper=staff=>Math.round((staff.lines[2]/osc/g-7)/14);
      for(const n of old.result.notes) {
        const row=oPaper(old.result.staves[n.staff]);
        const q=labels.find(l=>!oUsed.has(l)&&l.row===row&&
          Math.abs((n.x+.5)/osc-.5-l.x)<=.67*g&&Math.abs((n.y+.5)/osc-.5-l.y)<=.67*g&&matches(n,l));
        if(q){stats.oldHits++;oUsed.add(q);} else stats.oldExtra++;
      }
    }
    if (!cur) {stats.unreadable++;if(old)stats.changed+=old.result.notes.length;continue;}
    const scale=cur.image.width/image.width, used=new Set();
    if(old)for(const n of old.result.notes) {
      if(!cur.result.notes.some(p=>p.staff===n.staff&&p.x===n.x&&p.y===n.y&&matches(n,p)))stats.changed++;
    }
    const paper=staff=>Math.round((staff.lines[2]/scale/g-7)/14);
    for(const n of cur.result.notes){
      const s=cur.result.staves[n.staff], row=paper(s);
      const wasEmpty=old&&!old.result.notes.some(p=>p.staff===n.staff);
      const added=old?wasEmpty:s.partial;
      if(s.partial&&!n.review)throw Error('Unflagged recovered note');
      const near=q=>!used.has(q)&&q.row===row&&Math.abs((n.x+.5)/scale-.5-q.x)<=.67*g&&Math.abs((n.y+.5)/scale-.5-q.y)<=.67*g;
      const q=labels.find(l=>near(l)&&matches(n,l));
      const negative=row>=2&&row<=4;
      if(negative)stats.negatives++;
      if(s.partial) {
        stats.partialRecovered++;
        if(q)stats.partialCorrect++;
      }
      if(added) {
        stats.recovered++;
        if(negative)stats.newNegative++;
        if(q)stats.correct++;
        else {
          stats.wrong++;
          const x=labels.find(near);
          if(!x)stats.position++;
          else if(x.step!==n.step||x.octave!==n.octave)stats.pitch++;
          const key=n.type+'-'+(x?x.type:'none');
          stats.wrongTypes[key]=(stats.wrongTypes[key]||0)+1;
        }
      }
      if(q){stats.hits++;used.add(q);}
      else stats.extra++;
    }
  }
  return stats;
}
if (require.main===module) {
  const start=Number(process.argv[2]||0), count=Number(process.argv[3]||48);
  const current=require('../web/multiscan.js');
  const directory=process.argv[4];
  const baseline=directory && !directory.startsWith('--') ?
    require(require('node:path').resolve(directory,'multiscan.js')) : null;
  const tiny=process.argv.includes('--tiny');
  const result=run(start,count,current,baseline,tiny);
  console.log('LABELS',JSON.stringify(result));
  if(process.argv.includes('--check')) {
    if (!baseline) throw Error('Pass the reader update 1 web directory for comparison');
    const curF1 = 2 * result.hits / (result.all + result.hits + result.extra);
    const oldF1 = 2 * result.oldHits / (result.all + result.oldHits + result.oldExtra);
    // Guard all sides of the tradeoff: zero unreadable/negative rows, strict
    // precision on partial-row recoveries, and net hit + F1 gains over baseline.
    if(result.pages!==count || result.unreadable || result.negatives || result.newNegative ||
       !result.partialRecovered || result.partialCorrect < (tiny ? .88 : .96) * result.partialRecovered ||
       result.hits - result.oldHits < .65 * count || curF1 <= oldF1)
      throw Error('Check missing rows, changes to existing notes and false positives');
  }
}
module.exports={fixture,run};
