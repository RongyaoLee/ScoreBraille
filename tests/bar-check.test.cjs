'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {inspect,session,format}=require('../web/bar-check.js');
const three={beats:3,beatType:4};
const note={step:'F',octave:4,measure:1,bar:three,fifths:1,type:'quarter',alter:1};
test('count written dots, tied durations, whole-bar silence, tuplets and chords once',()=>{
  assert.equal(inspect([{...note,type:'half',dots:1,tieStart:true}]).total,3);
  assert.equal(inspect([{...note,rest:true,type:'whole',fullRest:true}]).total,3);
  const group=inspect([{...note,grace:true}, {...note,tieStop:true}, {...note,chord:true},
    ...Array(3).fill({...note,type:'eighth',tuplet:3,ratio:2/3}),{...note,rest:true}]);
  assert.equal(group.uneven,false);
  assert.ok(Math.abs(group.total-3)<1e-6);
  assert.equal(inspect([{...note,type:'half'}]).uneven,true);
  assert.equal(inspect([{...note,type:'half',dots:1,bar:{beats:6,beatType:8}}]).uneven,false);
  assert.equal(inspect([{step:'A',type:'quarter',octave:3}],three).total,1);
});
test('ambiguous bars do not receive a single-voice duration judgment',()=>{
  for(const notes of [
    [{...note,voice:'1'},{...note,voice:'2'}],
    [{...note,bar:{...three,manual:true}}],[{...note,bar:{...three,implicit:true}}],
    [{...note,bar:{}}],[{...note,type:null}],[{...note,ratio:null}],
    [{...note,chord:true}]
  ]) {
    const result=inspect(notes);
    assert.equal(result.total,null);
    assert.equal(result.uneven,false);
  }
});
test('separate octave, voice and bar scope without rewriting MusicXML pitches',()=>{
  const natural={...note,accidental:'natural',alter:0,sign:0};
  const notes=[note,natural,{...note,alter:0},{...note,octave:5},{...note,voice:'2'},note];
  const previous=JSON.stringify(notes);
  assert.deepEqual(inspect(notes).hints,['signature','written','carried','signature','signature','implied']);
  assert.equal(JSON.stringify(notes),previous);
  assert.deepEqual(inspect([note]).hints,['signature']);
  assert.deepEqual(inspect([{...note,across:true,alter:0},note]).hints,['tied','signature']);
  assert.deepEqual(inspect([{...natural,alter:1},{...note,alter:.5}]).hints,['conflict','special']);
});
test('unreadable bars remain visible, manual checks wrap, unchecking reverses progress',()=>{
  const s=session([{measure:4},{measure:4},{measure:6}],{fromBar:3,toBar:7});
  assert.deepEqual(s.missing,[3,5,7]);
  const [a,b]=s.bars;
  assert.equal(s.completed,0);
  assert.equal(s.pending(a).first,2);
  assert.equal(s.pending(b),a);
  for(const item of [a,b]) for(const key of ['rhythm','accidentals','pitch']) s.tick(item,key,true);
  assert.equal(s.completed,2);
  assert.equal(s.pending(b),undefined);
  s.tick(b,'pitch',false);
  assert.equal(s.completed,1);
  assert.equal(s.pending(b),b);
  assert.equal(session([{measure:4}]).completed,0);
});
test('teaching-copy prompts in all six languages',()=>{
  for(const lang of ['zh-CN','en','ko','ja','fr','ru']) {
    const msg=format(lang,'status',1,2,8);
    assert.match(msg,/8/);
    assert.doesNotMatch(msg,/\{/);
    assert.ok(format(lang,'guide').length>20);
  }
});
