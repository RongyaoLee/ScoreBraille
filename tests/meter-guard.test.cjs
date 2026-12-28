'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognize } = require('../web/omr.js');

// Draw stacked numerals without a font dependency. Coordinates use one
// staff space per unit, with y=0 on the top line.
function exercise(g, meter, { cx=7, slope=0, clef=true, chord=[], whole=false }={}) {
  const width=27*g, height=12*g;
  const data=new Uint8ClampedArray(width*height*4).fill(255);
  function digit(n,x,y) {
    if (Math.abs(x)>.8 || y<0 || y>2) return false;
    const z=Math.min(y,2-y);
    if (n==='3') {
      const curve=(x/.78)**2+((z-.52)/.54)**2<=1 && ((x+.19)/.52)**2+((z-.51)/.32)**2>1;
      return (curve && (x>-.28 || z<.47)) || (x+.46)**2+(z-.4)**2<.27**2;
    }
    if (n==='4') return Math.abs(x-.27)<.30 || (y>.94 && y<1.35) ||
      (Math.abs(x+.78*y-.29)<.17 && y<1.04) || (y>1.84 && Math.abs(x-.30)<.38);
    if (n==='8') {
      const r=(x/.76)**2+((z-.52)/.55)**2;
      return r<1 && r>.23;
    }
    return false;
  }
  function note(x,y,hollow=false) {
    if (hollow) return (x/.81)**2+(y/.47)**2<=1 && (x/.33)**2+(y/.32)**2>=1;
    return ((x-.28*y)/.61)**2+((y+.28*x)/.46)**2<=1 ||
      (Math.abs(x-.54)<.065 && y<=0 && y>=-3);
  }
  for (let i=g;i<width-g;i++) for (let j=2*g;j<=10*g;j++) {
    const x=i/g, y=j/g-4;
    const staff=y>=-.05 && y<=4.05 && Math.abs(y-Math.round(y))<.052;
    const stem=clef && Math.abs(x-2.4)<.07 && y>=-1.45 && y<=5.45;
    if (staff || stem || digit(meter[0],x-cx,y) || digit(meter[1],x-cx,y-2) ||
        chord.some(v=>note(x-cx,y-v,whole)) || note(x-13,y-2.5) || note(x-19,y-1.5)) {
      const p=4*((j+Math.round((i-width/2)*slope))*width+i);
      data.fill(0,p,p+3);
    }
  }
  return {width,height,data};
}

test('opening 3/4 and 3/8 marks do not add phantom tones or move the first measure',()=>{
  for (const g of [8,12,16,19,22]) for (const meter of ['34','38']) {
    const image=exercise(g,meter);
    const opts={advanced:true, beats:3, beatType:Number(meter[1])};
    const result=recognize(image,opts);
    const clean=recognize(exercise(g,''),opts);
    assert.equal(result.notes.length,2);
    assert.deepEqual(result.notes,clean.notes);
    assert.equal(result.xml,clean.xml);
  }
});

test('a tilted header can move horizontally without a fixed left crop',()=>{
  for (const cx of [3.5,7,10.5]) for (const slope of [-.022,.023]) {
    const opts={cx,slope,clef:false};
    const read=meter=>recognize(exercise(16,meter,opts),{advanced:true}).notes;
    assert.deepEqual(read('34'),read(''));
  }
});

test('keep an early pickup, a stemmed chord and four stacked whole notes without a meter',()=>{
  for (const [cx,chord,whole] of [[2.5,[3.5],false],[7,[3.5,2.5,1.5],false],
    [7,[.5,1.5,2.5,3.5],true]]) {
    const result=recognize(exercise(16,'',{clef:false,cx,chord,whole}),{advanced:true});
    const start=result.notes.filter(n=>n.x<12*16);
    assert.equal(start.length,chord.length);
    assert.deepEqual(start.map(n=>n.chord),chord.map((_,i)=>i>0));
    assert.ok(start.every(n=>n.type===(whole?'whole':'quarter')));
  }
});

test('common-time C at the start of a staff is suppressed while a symmetric whole-note dyad is kept', () => {
  function drawC(g, commonTime) {
    const width = 26 * g, height = 12 * g;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    const paint = (x, y) => { const p = 4 * (y * width + x); data.fill(0, p, p + 3); };
    for (let i = g; i < width - g; i++) for (let j = 2 * g; j <= 10 * g; j++) {
      const x = i / g, y = j / g - 4;
      const staff = y >= -.05 && y <= 4.05 && Math.abs(y - Math.round(y)) < .052;
      let glyph = false;
      if (commonTime) {
        const dx = x - 6.0, dy = y - 2.0;
        const r = (dx / 0.85) ** 2 + (dy / 1.0) ** 2;
        const inner = ((dx - 0.14) / 0.44) ** 2 + (dy / 0.72) ** 2;
        const openRight = dx > 0.18 && dy > -0.10 && dy < 0.55;
        const finial = (dx - 0.48) ** 2 + (dy + 0.42) ** 2 < 0.25 ** 2;
        glyph = (r <= 1 && inner >= 1 && !openRight) || finial;
      } else {
        glyph = [1.5, 2.5].some(cy => ((x - 6.0) / 0.81) ** 2 + ((y - cy) / 0.47) ** 2 <= 1 &&
          ((x - 6.0) / 0.33) ** 2 + ((y - cy) / 0.32) ** 2 >= 1);
      }
      const n1 = ((x - 14 - 0.28 * (y - 2.5)) / 0.61) ** 2 + (((y - 2.5) + 0.28 * (x - 14)) / 0.46) ** 2 <= 1 ||
        (Math.abs(x - 14.54) < 0.065 && y <= 2.5 && y >= -0.5);
      if (staff || glyph || n1) paint(i, j);
    }
    return { width, height, data };
  }
  for (const g of [12, 16]) {
    const cRes = recognize(drawC(g, true), { advanced: true }).notes;
    assert.equal(cRes.filter(n => n.type === 'whole').length, 0);
    assert.equal(cRes.length, 1);
    const wRes = recognize(drawC(g, false), { advanced: true }).notes;
    assert.equal(wRes.filter(n => n.type === 'whole').length, 2);
  }
});
