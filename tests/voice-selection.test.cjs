'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const Score=require('../web/score.js');
const StaffOMR=require('../web/omr.js');
const BrailleMusic=require('../web/braille.js');
const Hands=require('../web/hands.js');
const scanner=require('../web/multiscan.js');
const options={advanced:true,beats:3,beatType:4,clef:'G',fifths:0};
const example=()=>scanner.recognize(Score.sustainImage(),options).result;

test('the built-in 3/4 image reads independently as three beats or one dotted dyad',()=>{
  const r=example();
  assert.equal(r.notes.length,3);
  assert.deepEqual(r.notes.map(n=>n.duration),[1,1,1]);
  assert.deepEqual(r.sustained.map(n=>[n.type,n.dots,n.chord]),[['half',1,false],['half',1,true]]);
  assert.doesNotMatch(r.xml,/<dot\/>/);
  const aux=StaffOMR.toMusicXML(r.sustained,options);
  assert.equal(aux.match(/<dot\/>/g).length,2);
  assert.equal(aux.match(/<chord\/>/g).length,1);
  assert.notEqual(BrailleMusic.convert(r.xml).unicode,BrailleMusic.convert(aux).unicode);
});

test('staff filters keep the matching sustained voice only and renumber groups',()=>{
  const base=example();
  const staves=Array.from({length:4},()=>base.staves[0]);
  const expand=a=>staves.flatMap((_,staff)=>a.map(n=>({...n,staff,measure:staff+1})));
  const full={staves,notes:expand(base.notes),sustained:expand(base.sustained)};
  for(const mode of ['lower','part']) {
    const r=Hands.select(full,mode,{...options,groupSize:2,partRow:2});
    assert.deepEqual(r.sustained.map(n=>n.sourceStaff),[1,1,3,3]);
    assert.deepEqual(r.sustained.map(n=>n.staff),[0,0,1,1]);
    assert.deepEqual(r.sustained.map(n=>n.measure),[1,1,2,2]);
    assert.equal(r.notes.length,6);
  }
  full.sustained=full.sustained.filter(n=>n.staff%2===0);
  assert.equal(Hands.select(full,'lower',options).sustained,undefined);
});

test('switching voices preserves independent edits, position, bookmark and exports',()=>{
  const page=example(), actions={}, spoken=[];
  const state={canvas:{},notes:page.notes,xml:page.xml,options,index:2,mark:1,undo:[1],warnings:['main'],
    otherVoice:{notes:page.sustained,index:0,mark:null,undo:[],warnings:[]}};
  const src=fs.readFileSync(require.resolve('../web/app.js'),'utf8');
  const ctx={state,StaffOMR,BrailleMusic,action:(k,f)=>{actions[k]=f;},
    error:e=>{throw e;},render:()=>{},feedback:t=>spoken.push(t),withLayoutWarning:t=>t,
    $:id=>({value:'32',textContent:id,focus(){}})};
  vm.runInNewContext(src.slice(src.indexOf('  function switchReading()'),src.indexOf('  function playbackWarning()')),ctx);
  actions.switchReading();
  assert.ok(state.longVoice);
  assert.equal(state.index,0);
  assert.equal(state.mark,null);
  assert.match(state.xml,/<dot\/>/);
  state.index=1; state.undo.push(2); state.notes[0].reviewed=true;
  actions.switchReading();
  assert.equal(state.longVoice,false);
  assert.deepEqual(state.undo,[1]);
  assert.equal(state.index,2);
  assert.equal(state.mark,1);
  assert.equal(state.xml,page.xml);
  actions.switchReading();
  assert.equal(state.index,1);
  assert.equal(state.notes[0].reviewed,true);
  assert.equal(state.undo[0],2);
  assert.equal(spoken.length,3);
});

test('continuous reading distinguishes onset groups from actual measures',async()=>{
  const Reader=require('../web/reader.js'), speech=[];
  let groups=true;
  const r=Reader.create({
    speakSegment:async text=>speech.push(text),
    measureLabel:n=>groups?'起音组 '+n:''
  });
  const voice=example().sustained.map(n=>({...n,sourceStaff:5}));
  await r.start(voice);
  assert.equal(speech.length,1);
  assert.match(speech[0],/第 6 行。起音组 1。/);
  assert.doesNotMatch(speech[0],/小节/);
  groups=false;
  await r.start(example().notes);
  assert.match(speech[1],/第 1 行。第 1 小节。/);
});
