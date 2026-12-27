'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {select, suggest} = require('../web/hands.js');
const {recognize} = require('../web/multiscan.js');
const {convert} = require('../web/braille.js');

function stave(y) {
  return {gap:10, x1:20, x2:580, lines:[y-20,y-10,y,y+10,y+20], barLengths:[4,4]};
}
function note(staff, measure, extra = {}) {
  return {staff, measure, step:'B', octave:4, type:'whole', x:91, y:53+staff*100, ...extra};
}
function page() {
  return {
    staves:[60,150,310,400].map(stave),
    notes:[note(0,1),note(0,2),note(1,3),note(1,4),note(2,5),note(3,6)],
    warnings:['各行按同一旋律从上到下依次读取。请勿将钢琴双谱表当作单旋律。',
      '第 6 小节的时值与拍号不符。','保留校对提示。']
  };
}
test('paired selection preserves paper coordinates, local corrections and review flags', () => {
  const full = page();
  full.notes[2].alter = 0;
  full.notes[2].accidental = 'natural';
  full.notes[3].review = ['flag'];
  full.notes.splice(4,0,note(1,4,{step:'E',chord:true}));
  const original = JSON.stringify(full);
  const hand = select(full,'lower',{clef:'F',fifths:-2});
  assert.deepEqual(hand.staves.map(s=>s.sourceStaff),[1,3]);
  assert.deepEqual(hand.notes.map(n=>[n.staff,n.sourceStaff,n.measure,n.alter]),
    [[0,1,1,0],[0,1,2,-1],[0,1,2,-1],[1,3,3,-1]]);
  assert.deepEqual(hand.staves[1].lines,full.staves[3].lines);
  assert.equal(hand.notes[3].y,full.notes.at(-1).y);
  assert.deepEqual(hand.notes[1].review,['flag']);
  assert.deepEqual(hand.warnings,['保留校对提示。']);
  assert.match(hand.xml,/<accidental>natural<\/accidental>/);
  assert.match(hand.xml,/<fifths>-2<\/fifths>/);
  assert.match(hand.xml,/<chord\/>/);
  assert.equal(convert(hand.xml).measures,3);
  assert.deepEqual(select(full,'upper').notes.map(n=>n.sourceStaff),[0,0,2]);
  assert.equal(JSON.stringify(full),original);
});

test('empty selected rows retain their slot and original number, meter warnings are renumbered', () => {
  const full = page();
  full.notes = [note(0,1),note(2,3),note(3,4,{type:'quarter',dots:1})];
  full.warnings.push('第 2 行未识别出音符。','No notes were detected on staff 99.');
  const hand = select(full,'lower',{beats:2,beatType:4});
  assert.equal(hand.notes[0].staff,1);
  assert.equal(hand.notes[0].sourceStaff,3);
  assert.equal(hand.notes[0].measure,1);
  assert.equal(hand.staves.length,2);
  assert.deepEqual(hand.warnings,['保留校对提示。','第 2 行未识别出音符。',
    '第 1 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。']);
  assert.deepEqual(select(full,'lower',{beats:3,beatType:8}).warnings.slice(1),['第 2 行未识别出音符。']);
});

test('odd, unreadable, invalid or missing pairs cannot silently omit music', () => {
  assert.throws(()=>select(page(),'left'),{code:'HANDS_INVALID'});
  assert.throws(()=>select({notes:[],staves:[]},'upper'),{code:'HANDS_EMPTY'});
  const full = page();
  full.staves.pop();
  assert.throws(()=>select(full,'lower'),{code:'HANDS_ODD'});
  full.staves.push(stave(400));
  full.notes=[note(1,1),note(3,3)];
  assert.throws(()=>select(full,'upper'),{code:'HANDS_EMPTY'});
  full.notes.pop();
  assert.throws(()=>select(full,'lower'),{code:'HANDS_PAIR_EMPTY',pair:2});
  full.notes.push(note(4,2));
  assert.throws(()=>select(full,'upper'),{code:'HANDS_INVALID'});
});

test('a pair hint needs both repeated spacing contrast and aligned physical bars', () => {
  assert.equal(suggest(page()),true);
  assert.equal(suggest({staves:page().staves.slice(0,2)}),false);
  assert.equal(suggest({staves:[50,150,250,350].map(stave)}),false);
  for (const change of [{x1:85},{barLengths:[4,3]},{barLengths:[]},{gap:15},{sourceStaff:2}]) {
    const full=page();
    Object.assign(full.staves[2],change);
    assert.equal(suggest(full),false);
  }
});

test('browser global localizes errors and keeps selected-line warnings in English', () => {
  const browser=vm.createContext({document:{documentElement:{lang:'en'}}});
  for (const name of ['engine-i18n','omr','hands'])
    vm.runInContext(fs.readFileSync(require.resolve('../web/'+name+'.js'),'utf8'),browser);
  const full=page();
  full.warnings=[];
  full.notes=[note(0,1),note(2,2),note(3,3)];
  const hand=browser.ScoreHands.select(full,'lower');
  assert.equal(hand.warnings[0],'No notes were detected on staff 2.');
  full.staves.pop();
  assert.throws(()=>browser.ScoreHands.select(full,'lower'),/even number of staves/);
});

test('fresh scans of two same-position heads read E4 or G2 exactly once under the chosen clef', () => {
  const width=560, height=330, data=new Uint8ClampedArray(width*height*4).fill(255);
  for (const y0 of [90,245]) {
    for (let y=0;y<height;y++) for (let x=25;x<width-25;x++) {
      const dx=(x-230)/12, dy=(y-y0)/12;
      if ((dy>=-4 && dy<=0 && Number.isInteger(dy)) ||
          (dx/.60)**2+(dy/.45)**2<=1 ||
          (x>=236 && x<=237 && dy<=0 && dy>=-3.2))
        data.fill(0,4*(y*width+x),4*(y*width+x)+3);
    }
  }
  for (const [clef,pitch] of [['G','E4'],['F','G2']]) {
    const opts={clef,beats:1,beatType:4,fifths:-2};
    const full=recognize({width,height,data},opts).result;
    for (const mode of ['upper','lower']) {
      const {notes,xml}=select(full,mode,opts);
      assert.deepEqual(notes.map(n=>n.step+n.octave),[pitch]);
      assert.equal(notes[0].alter,clef==='G'?-1:0);
      assert.ok(xml.includes('<sign>'+clef+'</sign>'));
      assert.equal(convert(xml).measures,1);
    }
  }
});
