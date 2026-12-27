'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {suggestFlats,suggestSharps,suggestions,toMusicXML,keyAlter}=require('../web/omr.js');
const {convert}=require('../web/braille.js');
test('Suggestions use repeated physical bar lengths, not the default bar capacity',()=>{
  const rows=[{flats:2,barLengths:[4.5,4.5]}, {barLengths:[4.5,4.5]}];
  assert.deepEqual(suggestions(rows,{}),{fifths:-2,meter:'9/8'});
  assert.deepEqual(suggestions([{sharps:3},{sharps:3}],{}),{fifths:3});
  assert.deepEqual(suggestions([{sharps:3},{sharps:2}],{}),{});
  assert.deepEqual(suggestions([{sharps:3,flats:2}],{}),{});
  assert.deepEqual(suggestions(rows,{fifths:-2,beats:9,beatType:8}),{});
  assert.deepEqual(suggestions([{barLengths:[3,3,3,3]}],{}),{});
  assert.deepEqual(suggestions([{barLengths:[4.5,4.5]}],{}),{});
  assert.deepEqual(suggestions([{flats:2},{flats:3}],{}),{});
  assert.deepEqual(suggestions([{}, {flats:3}],{}),{});
});
test('Signature, explicit naturals and bar-local changes survive MusicXML and BRF',()=>{
  const base={step:'B',octave:4,measure:1,type:'quarter'};
  const xml=toMusicXML([base,{...base,alter:0},{...base,octave:5},base,
    {...base,measure:2},{...base,measure:2,step:'E'}],{fifths:-2});
  assert.match(xml,/<fifths>-2<\/fifths>/);
  assert.equal(xml.match(/<alter>-1<\/alter>/g).length,5);
  assert.deepEqual(xml.match(/<accidental>\w+/g),['<accidental>natural','<accidental>flat']);
  assert.ok(convert(xml).brf.includes('<<'));
  assert.ok(convert(xml).brf.includes('*'));
  assert.equal(keyAlter('F',1),1);
  assert.equal(keyAlter('C',1),0);
  assert.throws(()=>toMusicXML([base],{fifths:-8}),/调号/);
});
function sheet(g, count, {style='flat',spacing=1.28,shift=0,weight=.11}={}){
  const width=29*g,height=12*g,ink=new Uint8Array(width*height);
  function paint(x1,y1,x2,y2,check=()=>true) {
    for(let x=Math.round(x1*g);x<=Math.round(x2*g);x++) for(let y=Math.round(y1*g);y<=Math.round(y2*g);y++)
      if(check(x/g,y/g))ink[y*width+x]=1;
  }
  const rows=Array.from({length:5},(_,j)=>{
    const y=4+j;paint(1,y-weight/2,28,y+weight/2);
    return {y:y*g,start:Math.round((y-weight/2)*g),end:Math.round((y+weight/2)*g)};
  });
  const positions = style==='sharp' ? [0,1.5,-.5,1,2.5,.5,2] : [2,.5,2.5,1,3,1.5,3.5];
  for(let i=0;i<count;i++) {
    const x=5.5+i*spacing+shift,y=4+positions[i];
    if(style==='sharp'){
      paint(x-.24,y-1.15,x-.14,y+1.15);
      paint(x+.14,y-1.15,x+.24,y+1.15);
      paint(x-.44,y-.55,x+.44,y-.22,(a,b)=>Math.abs((b-(y-.38))+.22*(a-x))<.14);
      paint(x-.44,y+.22,x+.44,y+.55,(a,b)=>Math.abs((b-(y+.38))+.22*(a-x))<.14);
    }else if(style==='meter'){
      for(const cy of [5,7]) {
        paint(x-.53,cy-.9,x+.53,cy+.9,(a,b)=>{
          const f=((a-x)/.5)**2+((b-cy)/.87)**2;
          return f<1 && f>.4;
        });
      }
    }else if(style==='flat'){
      paint(x-.07,y-2.05,x+.07,y+.56);
      paint(x,y-.66,x+.87,y+.60,(a,b)=>{
        const u=a-x, v=b-y;
        const outside=((u-.37)/.44)**2+((v+.52*(u-.37))/.5)**2;
        const inside=((u-.30)/.24)**2+((v+.52*(u-.30))/.35)**2;
        return outside<=1&&inside>=1;
      });
    }else{
      const sign=style==='down'?-1:1;
      paint(x-.62,y-.49,x+.62,y+.49,(a,b)=>{
        const d=((a-x)/.61)**2+((b-y)/.46)**2;
        return d<=1 && (style!=='half' || d>.44);
      });
      const sx=x+sign*.53, tip=y-sign*3.3;
      paint(sx-.07,Math.min(y,tip),sx+.07,Math.max(y,tip));
    }
  }
  return [ink,width,height,{g,rows,x1:g,x2:28*g}];
}
test('Treble signature two to seven flats, no suggestion for single or bass',()=>{
  for(const g of [10,14,18,22]) for(let n=1;n<=7;n++) {
    const args=sheet(g,n);
    assert.equal(suggestFlats(...args,'G'),n===1?0:n,'g='+g+' n='+n);
    assert.equal(suggestFlats(...args,'F'),0);
  }
});
test('Do not count numbers, consecutive quarters or half notes as a signature',()=>{
  for(const style of ['up','down','half','meter']) for(const g of [8,10,14,17,21,25]) {
    for(const spacing of [1.15,1.36,1.56,1.83,2.5,3.5]){
      const args=sheet(g,6,{style,spacing});
      assert.equal(suggestFlats(...args,'G'),0,JSON.stringify({style,g,spacing}));
    }
  }
});
test('Uncertain shapes can be skipped without reporting a wrong flat count',()=>{
  let read=0,total=0;
  for(const g of [9,10,11,12,13,14,15,16,17,18,19,20,21,22,24,27]) {
    for(let n=2;n<=7;n++) for(const spacing of [1.11,1.29,1.46,1.61]) {
      for(const weight of [.08,.13,.18]) {
        const hint=suggestFlats(...sheet(g,n,{spacing,weight,shift:.13}),'G');
        assert.ok(!hint||hint===n,JSON.stringify({g,n,spacing,weight,hint}));
        read+=+(hint>0);
        total++;
      }
    }
  }
  assert.ok(read/total>.90);
});
test('Treble signature two to seven sharps, no false positives on notes, flats or bass',()=>{
  for(const g of [10,14,18,22]) for(let n=1;n<=7;n++) {
    const args=sheet(g,n,{style:'sharp'});
    assert.equal(suggestSharps(...args,'G'),n===1?0:n,'g='+g+' n='+n);
    assert.equal(suggestSharps(...args,'F'),0);
    assert.equal(suggestFlats(...args,'G'),0);
  }
  for(const style of ['up','down','half','meter','flat']) for(const g of [10,14,18,22]) {
    for(const spacing of [1.15,1.4,1.8]) {
      assert.equal(suggestSharps(...sheet(g,5,{style,spacing}),'G'),0,JSON.stringify({style,g,spacing}));
    }
  }
});
