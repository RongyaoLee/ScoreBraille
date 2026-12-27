'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Hands = require('../web/hands.js');
const Reader = require('../web/reader.js');
const base = {step:'E',octave:4,type:'whole'};
const page = () => ({
  staves:Array.from({length:16},(_,i)=>({lines:[i*70]})),
  notes:Array.from({length:16},(_,staff)=>({...base,measure:staff+1,staff,review:'pitch'}))
});
const selection = {groupSize:8,partRow:5};

test('one fixed part of two eight-staff systems exports just the chosen rows',()=>{
  const out=Hands.select(page(),'part',selection);
  assert.deepEqual(out.notes.map(n=>n.sourceStaff),[4,12]);
  assert.deepEqual(out.notes.map(n=>n.measure),[1,2]);
  assert.equal(out.xml.match(/<note>/g).length,2);
  assert.deepEqual(out.staves.map(s=>s.sourceStaff),[4,12]);
});
test('invalid and incomplete groups are rejected before the output can change',()=>{
  for(const [groupSize,partRow] of [[0,1],[12,0],[8,9],[1,1],[33,1],[2.5,1],[4,2.5]]) {
    assert.throws(()=>Hands.select(page(),'part',{groupSize,partRow}),{code:'GROUP_SIZE'});
  }
  assert.throws(()=>Hands.select(page(),'part',{groupSize:7,partRow:1}),{code:'GROUP_ROWS'});
  const input=page();
  input.notes=input.notes.slice(8);
  assert.throws(()=>Hands.select(input,'part',selection),{code:'GROUP_EMPTY',pair:1});
});
test('reader announces original paper lines and can leave details out of continuous speech',async()=>{
  const notes=Hands.select(page(),'part',selection).notes;
  for(const detailed of [false,true]) {
    const speech=[];
    const reader=Reader.create({detailed:()=>detailed,speakSegment:async text=>{speech.push(text);}});
    await reader.start(notes);
    assert.equal(speech.length,2);
    assert.match(speech[0],/第 5 行/);
    assert.match(speech[1],/第 13 行/);
    assert.equal(speech.every(t=>t.includes('音高不一致')),detailed);
  }
});
test('flag navigation wraps, skips reviewed notes and can move to a different bar',()=>{
  const notes=[{measure:1,review:'pitch'}, {measure:1,review:'rhythm'}, {measure:2},
    {measure:3,review:'gap',reviewed:true}, {measure:4,review:'missing'}].map(n=>({...base,...n}));
  assert.equal(Reader.seekReview(notes,0,1),1);
  assert.equal(Reader.seekReview(notes,0,1,true),4);
  assert.equal(Reader.seekReview(notes,0,-1),4);
  assert.equal(Reader.seekReview(notes,4,1),0);
  assert.match(Reader.describe(notes[1]),/时值不一致/);
  assert.doesNotMatch(Reader.describe(notes[3]),/待核对/);
  notes.forEach(n=>{n.reviewed=true});
  assert.equal(Reader.seekReview(notes,1,-1),-1);
  assert.equal(Reader.seekReview([],0,1),-1);
});
