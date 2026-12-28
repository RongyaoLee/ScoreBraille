'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const omr = require('../web/omr.js');
const opts = {advanced:true,beats:3,beatType:4,clef:'G',fifths:-1};

const { sample } = require('../scripts/eval-dotted-half.cjs');

test('opposing dotted half chords are separate from the primary voice and its export',()=>{
  for(const font of [{g:12},{g:19},{g:22},{stretch:1.16},{slope:.015}]) {
    const r = omr.recognize(sample(font),opts);
    assert.equal(r.notes.filter(n=>n.type==='half').length,0);
    assert.equal((r.xml.match(/<note>/g)||[]).length,r.notes.length);
    assert.doesNotMatch(r.xml,/<type>half<\/type>/);
    const held=r.sustained;
    assert.equal(held.length,6);
    assert.deepEqual(held.map(n=>n.step+n.octave),['D4','F4','A4','D4','F4','A4']);
    assert.deepEqual(held.map(n=>n.measure),[1,1,1,2,2,2]);
    assert.deepEqual(held.map(n=>n.chord),[false,true,true,false,true,true]);
    assert.ok(held.every(n=>n.staff===0 && n.duration===3 && n.dots===1 && n.type==='half'));
    const xml=omr.toMusicXML(held,opts);
    assert.equal(xml.match(/<dot\/>/g).length,6);
    assert.equal(xml.match(/<chord\/>/g).length,4);
    for (const n of held) {
      const g=font.g||16;
      assert.ok(Math.abs(n.x/g-(n.measure*12+(font.stretch||0)))<.25);
      const expected=9.5-'DFA'.indexOf(n.step)+(font.slope||0)*(n.x/g-18.5);
      assert.ok(Math.abs(n.y/g-expected)<.25);
    }
  }
});

test('a dotted half chord on its own belongs to the main voice',()=>{
  const r=omr.recognize(sample({parallel:false}),opts);
  assert.equal(r.sustained,undefined);
  assert.equal(r.notes.filter(n=>n.type==='half' && n.dots===1).length,6);
  assert.equal(r.xml.match(/<dot\/>/g).length,6);
});

test('isolated dots, ties, solid heads and missing stems do not invent a sustained voice',()=>{
  for (const o of [{dots:false},{hollow:false},{missing:true},{solid:true}]) {
    const r=omr.recognize(sample(o),opts);
    assert.equal(r.sustained,undefined);
  }
  assert.equal(omr.recognize(sample(),{...opts,advanced:false}).sustained,undefined);
});

test('deep bass candidates need ledger support and preserve the selected key',()=>{
  const read=ledgers=>omr.recognize(sample({lower:true,ledgers}),{...opts,clef:'F',fifths:1});
  const r=read(true);
  assert.deepEqual(r.sustained.map(n=>n.step+n.octave),['F1','F2','F1','F2']);
  assert.ok(r.sustained.every(n=>n.alter===1 && n.duration===3));
  assert.ok(!read(false).sustained?.some(n=>n.octave===1));
});

test('thin stems split by deskew retain both short notes and dotted chords',()=>{
  for (const g of [14,17]) for (const stretch of [0,1.15]) {
    const r=omr.recognize(sample({g,stretch,slope:-.019}),opts);
    assert.deepEqual(r.notes.map(n=>n.step+n.octave),['F4','E5','E5','A4']);
    assert.ok(r.notes.every(n=>n.type==='quarter' && !n.dots));
    assert.equal(r.sustained.length,6);
    assert.ok(r.sustained.every(n=>n.dots===1 && n.duration===3));
  }
});
