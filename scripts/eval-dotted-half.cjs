#!/usr/bin/env node
'use strict';
// Run: node scripts/eval-dotted-half.cjs [--check]
// Evaluate the raw advanced reader directly, before automatic enhancement.
// No recordings, downloaded images or external fonts are required.
const omr = require('../web/omr.js');
const { exercise } = require('./eval-eighth.cjs');
const opts = {advanced:true,beats:3,beatType:4,clef:'G',fifths:-1};

// Independent synthetic symbols, measured in staff spaces. Draw thin hollow
// rims, a common stem, detached dots and arcs entering the heads.
function sample({g=16,slope=0,parallel=true,dots=true,ledgers=false,lower=false,
                 hollow=true,stretch=0,missing=false,solid=false,stableGrid=false}={}) {
  const width=37*g,height=19*g;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  const draw=(x,y)=>{
    const p=4*(x+width*(y+Math.round((x-width/2)*slope)));
    data.fill(24,p,p+3);
  };
  function rect(a,b,c,d,fn=()=>true) {
    for (let x=Math.ceil(a*g);x<=c*g;x++) for (let y=Math.ceil(b*g);y<=d*g;y++)
      if (fn(x/g,y/g)) draw(x,y);
  }
  for(let line=5;line<=9;line++)rect(1,line-.05,36,line+.05);
  function head(x,y,open) {
    rect(x-1,y-1,x+1,y+1,(a,b)=>{
      const u=.9*(a-x)-.43*(b-y),v=.43*(a-x)+.9*(b-y);
      return (u/.65)**2+(v/.47)**2<=1 && (!open || (u/.54)**2+(v/.245)**2>1);
    });
  }
  function quarter(x,y) {
    head(x,y,false);
    rect(x+.51,y-3.1,x+.61,y);
  }
  quarter(5,8.5);
  for (const x of [12,24]) {
    if (parallel) quarter(x,5.5);
    const xx=x+stretch;
    const heads=lower?[9.5,13]:[7.5,8.5,9.5];
    if (ledgers) for(let j=10;j<=13;j++)rect(xx-1,j-.06,xx+1,j+.06);
    // Keep the original test intact. An exactly integral left edge can
    // round up when multiplied by g, erasing a one-pixel stem at g=10.
    if (!missing) rect(xx-.62-(stableGrid?1e-9:0),heads[0],xx-.53,heads.at(-1)+2.8);
    for (const y of heads) {
      if (hollow) head(xx,y, !solid);
      if (dots) {
        const cy=Number.isInteger(y)?y-.5:y;
        rect(xx+1,cy-.3,xx+1.75,cy+.3,(a,b)=>(a-xx-1.36)**2+(b-cy)**2<.17**2);
      }
      rect(xx-5,y-.45,xx-.6,y+.45,(a,b)=>Math.abs(b-y-.067*(xx-a))<.07);
    }
  }
  quarter(32,7.5);
  return {width,height,data};
}

function tally() {
  return {pages:0,expected:0,emitted:0,matched:0,missed:0,extra:0,exactPages:0,unreadable:0};
}

function record(stats,image,expected,gap) {
  stats.pages++;
  stats.expected+=expected.length;
  let held;
  try {
    held=omr.recognize(image,opts).sustained || [];
  } catch (err) {
    // Keep failed detections in the denominator. Programming errors must
    // still fail the run, and an unreadable negative is not a clean pass.
    if (!/^(没有找到五条等距谱线|找到谱线，但未识别)/.test(err.message)) throw err;
    stats.unreadable++;
    stats.missed+=expected.length;
    return;
  }
  stats.emitted+=held.length;
  const remaining=expected.slice();
  for (const n of held) {
    if (n.type!=='half' || n.dots!==1 || n.duration!==3 || n.octave!==4 ||
        n.staff!==0 || (n.alter || 0)!==0) continue;
    const i=remaining.findIndex(t=>t.step===n.step &&
      Math.abs(t.x-n.x/gap)<.35 && Math.abs(t.y-n.y/gap)<.35);
    if (i>=0) remaining.splice(i,1);
  }
  const hits=expected.length-remaining.length;
  stats.matched+=hits;
  stats.missed+=remaining.length;
  stats.extra+=held.length-hits;
  if (!remaining.length && hits===held.length) stats.exactPages++;
}

function run(extended=false,stableGrid=false) {
  // Additional spacings and steeper tilts use the same rendering code.
  const gaps=extended ? [10,12,15,16,18,19,21,22,24] : [9,11,13,14,17,20,23];
  const slopes=extended ? [-.033,-.026,-.014,.013,.021,.029,.037] : [.006,.018,-.019,-.010];
  const report={};
  const cases={secondary:{},noDot:{dots:false},noStem:{missing:true},
    noHeads:{hollow:false},filled:{solid:true}};
  for (const [name,options] of Object.entries(cases)) {
    const stats=report[name]=tally();
    for(const g of gaps) {
      for(const slope of slopes) {
        for(const stretch of [0,extended?1.12:1.15]) {
          const image=sample({g,slope,stretch,stableGrid,...options});
          // Use the intended geometry of the two written chords. Compare
          // each head once. This does not score the timings between voices.
          const expected=name==='secondary' ? [12,24].flatMap(x=>
            [7.5,8.5,9.5].map((y,i)=>({
              x:x+stretch,y:y+slope*(x+stretch-18.5),step:'AFD'[i]
            }))) : [];
          record(stats,image,expected,g);
        }
      }
    }
  }
  if (extended) return report;
  // Additional negative controls from the eighth-note fixture generator.
  // Use exactly the clean seeds 0..359, not the mixed eval-eighth suite.
  const plain=report.singleVoice=tally();
  for(let seed=0;seed<360;seed++) record(plain,exercise(seed,false).image,[],1);
  return report;
}

function check(report,extended=false,stableGrid=false) {
  const p=report.secondary, pages=extended?126:56;
  if (p.pages!==pages || p.expected!==pages*6 || p.matched<(extended?(stableGrid?756:735):336))
    throw new Error('Dotted half-note recovery fell below the regression target.');
  for (const [name,s] of Object.entries(report)) {
    if (s.extra || s.unreadable || s.pages!==(name==='singleVoice'?360:pages))
      throw new Error('Unexpected secondary notes or incomplete input in '+name);
  }
}

module.exports={sample,run,check};
if (require.main===module) {
  const extended=process.argv.includes('--extended');
  const report=run(extended,process.argv.includes('--stable-grid'));
  console.log(JSON.stringify(report,null,2));
  if(process.argv.includes('--check')) check(report,extended,process.argv.includes('--stable-grid'));
}
