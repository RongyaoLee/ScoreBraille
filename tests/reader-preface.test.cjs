'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Hands = require('../web/hands.js');
const Reader = require('../web/reader.js');
const source = name => fs.readFileSync(require.resolve('../web/'+name+'.js'),'utf8');
const app = source('app');
function section(start, end) {
  const i=app.indexOf(start), j=app.indexOf(end,i);
  assert.ok(i>=0 && j>i);
  return app.slice(i,j);
}
const note = staff => ({staff,measure:staff+1,step:'C',octave:4,type:'whole'});

// Take the fifth line from each eight-staff system. The missing line is
// detected geometrically, but contains no recognized note in the chosen part.
function page(missing=[], systems=3) {
  const staves=Array.from({length:systems*8},()=>({}));
  const notes=staves.map((_,i)=>note(i)).filter(n=>!missing.includes(n.staff+1));
  const result=Hands.select({notes,staves},'part',{groupSize:8,partRow:5});
  const rows=result.staves.map((_,i)=>({count:result.notes.filter(n=>n.staff===i).length}));
  return {...result,rows,canvas:{},scan:{layoutRisk:false},index:1};
}

// Use the actual click handlers with a local recording stub in place of TTS.
async function play(state, id, lang) {
  const speech=[], positions=[], actions={};
  const ctx=vm.createContext({
    document:{documentElement:{lang}},TextDecoder,state,
    tr:(zh,en)=>lang==='en'?en:zh,action:(id,fn)=>{actions[id]=fn;},
    announce(){},clearTimeout(){}
  });
  ctx.self=ctx;
  for (const name of ['engine-i18n','score','reader']) vm.runInContext(source(name),ctx);
  ctx.reader=ctx.ScoreReader.create({
    speakSegment:async text=>{speech.push(text);}, onPosition:i=>positions.push(i)
  });
  ctx.stop=()=>ctx.reader.stop();
  vm.runInContext(section('const rowNumber=', 'const rowName=')+
    section('function lineNotice()', 'function overview()')+
    section("action('stop',stop);","action('pauseRead'"),ctx);
  actions[id]();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ctx.reader.getState(),'ended');
  return {speech,positions};
}

for (const lang of ['zh-CN','en']) {
  const en=lang==='en';
  test(lang+' whole page counts precede the selected part, including after recovery from zero',async()=>{
    const state=page();
    state.pageRows=24;
    state.scan={layoutRisk:true,initialRows:0};
    const {speech}=await play(state,'readAll',lang);
    assert.match(speech[0],en?/first scan found 0 staves.*second pass found 24/:/初读 0 行.*检测到 24 行/);
    assert.match(speech[1],en?/^Line 5\./:/^第 5 行/);
  });
  test(lang+' manual continuous reading warns once before either starting point',async()=>{
    const state=page([13]);
    state.scan.layoutRisk=true;
    for (const id of ['readAll','readHere']) {
      const {speech,positions}=await play(state,id,lang);
      assert.match(speech[0],en?/^Some staves.*line 13\./:/^谱行.*第 13 行未识别出音符/);
      assert.deepEqual(positions,id==='readAll'?[0,1]:[1]);
      assert.equal(speech.length,positions.length+1);
      assert.match(speech.at(-1),en?/^Line 21\./:/^第 21 行/);
    }
  });
  test(lang+' announce original paper lines for preserved and rescanned staves exactly once',async()=>{
    const state=page([13]);
    state.staves[1].placeholder=true;
    state.staves[2].retried=true;
    state.staves[2].partial=true;
    for (const id of ['readAll','readHere']) {
      const {speech,positions}=await play(state,id,lang);
      assert.match(speech[0],en?/No notes read on line 13.*Line 21 rescanned/:/第 13 行仅保留位置.*第 21 行经过局部重读/);
      assert.match(speech[0],en?/Bars may be incomplete.*before practice or embossing/:/小节可能不完整.*练习或压印前/);
      assert.equal(speech[0].split('13').length,2);
      assert.deepEqual(positions,id==='readAll'?[0,1]:[1]);
      assert.equal(speech.length,positions.length+1);
    }
  });
  test(lang+' intentional staff selection and MusicXML need no warning',async()=>{
    const selected=page();
    const result=await play(selected,'readAll',lang);
    assert.equal(result.speech.length,3);
    assert.match(result.speech[1],en?/^Line 13\./:/^第 13 行/);
    const xml=await play({notes:[{...note(0),staff:undefined}],canvas:null},'readAll',lang);
    assert.equal(xml.speech.length,1);
    assert.match(xml.speech[0],en?/^Measure 1\./:/^第 1 小节/);
  });
  test(lang+' separate alerts cover a layout risk or many empty selected rows',async()=>{
    const risky=page();
    risky.scan.layoutRisk=true;
    const layout=await play(risky,'readAll',lang);
    assert.match(layout.speech[0],en?/^Some staves/:/^谱行/);
    assert.equal(layout.speech.length,4);
    const sparse=page([5,13,21,29,37,45,53],8);
    const {speech}=await play(sparse,'readAll',lang);
    assert.equal(speech.length,2);
    assert.match(speech[0],en?/7 lines.*5, 13, 21, 29, 37, 45/:/7 行未识别.*5、13、21、29、37、45/);
    assert.doesNotMatch(speech[0],/53/);
  });
}

test('pause replays only the interrupted warning and ignores stale speech callbacks',async()=>{
  const calls=[], positions=[];
  const reader=Reader.create({
    speakSegment:text=>new Promise((finish,fail)=>calls.push({text,finish,fail})),
    onPosition:i=>positions.push(i)
  });
  const first=reader.start([note(0),note(1)],1,'Check lines.');
  reader.pause();
  await first;
  const resumed=reader.resume();
  calls[0].fail(Error('stale'));
  assert.deepEqual(calls.map(c=>c.text),['Check lines.','Check lines.']);
  assert.deepEqual(positions,[]);
  calls[1].finish();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(positions,[1]);
  reader.pause();
  await resumed;
  const last=reader.resume();
  assert.equal(calls[3].text,calls[2].text);
  assert.notEqual(calls[3].text,'Check lines.');
  calls[3].finish();
  await last;
  assert.equal(reader.getState(),'ended');
});

test('stop, replacement and failed warnings never start the wrong notes',async()=>{
  const calls=[], positions=[];
  const reader=Reader.create({
    speakSegment:text=>new Promise((finish,fail)=>calls.push({text,finish,fail})),
    onPosition:i=>positions.push(i)
  });
  const stopped=reader.start([note(0)],0,'Old.');
  reader.stop();
  await stopped;
  calls[0].finish();
  const replaced=reader.start([note(1)],0,'Replaced.');
  const fresh=reader.start([note(2)]);
  await replaced;
  calls[1].finish();
  assert.match(calls[2].text,/^第 3 行/);
  calls[2].finish();
  await fresh;
  const failed=reader.start([note(3)],0,'Failure.');
  calls[3].fail(Error('speech unavailable'));
  await failed;
  assert.deepEqual(positions,[0]);
  assert.equal(reader.getState(),'error');
});
