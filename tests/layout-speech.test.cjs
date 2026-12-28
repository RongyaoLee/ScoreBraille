'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = file=>fs.readFileSync(require.resolve('../web/'+file),'utf8');
const app=source('app.js');
function section(a,b) {
  const i=app.indexOf(a),j=app.indexOf(b,i);
  assert.ok(i>=0 && j>i);
  return app.slice(i,j);
}

test('state changes keep the whole-page warning ahead of the reading in both languages',()=>{
  const ui={scanInfo:{textContent:'method'},rangeInfo:{textContent:'range'},now:{textContent:'note'},
    summary:{textContent:'2 bars · 7 notes'},layoutWarning:{hidden:true},autoVoice:{checked:false}};
  const state={canvas:{},staves:[],scan:{layoutRisk:true},priority:'check'};
  const ctx={state,$:id=>ui[id],en:false,reset:true,displayName:()=>'demo',source:'',
    messages:['check'],priority:state.priority,endMark:()=>'. '};
  ctx.tr=(zh,en)=>ctx.en?en:zh;
  ctx.announce=ctx.speak=t=>{ctx.last=t;};
  const code=section('function lineNotice()', "action('orientation'")+
    'function renderTest(){'+section('    const img=!!state.canvas;', "    $('filename').textContent")+
    section("    if (reset && $('autoVoice').checked) speak(overview());",'  function recognize(canvas');
  vm.runInNewContext(code,ctx);
  for (const en of [false,true]) {
    ctx.en=en;
    for(const enabled of [false,true]) {
      ui.autoVoice.checked=enabled;
      ctx.renderTest();
      assert.equal(ui.layoutWarning.hidden,false);
      const msg=ui.layoutWarning.textContent;
      assert.match(msg,en?/^Some staves/:/^谱行/);
      assert.ok(ctx.last.startsWith(msg));
      assert.equal(ctx.last.split(msg).length,2);
      assert.ok(ctx.overview().startsWith(msg));
    }
  }
  state.canvas=null;
  ctx.renderTest();
  assert.equal(ui.layoutWarning.hidden,true);
  assert.equal(ui.layoutWarning.textContent,'');
  assert.equal(ctx.overview().startsWith('range'),true);
  assert.ok(!ctx.last.includes('Some staves'));
  state.canvas={}; state.scan={layoutRisk:false};
  ctx.renderTest();
  assert.equal(ui.layoutWarning.hidden,true);
});

test('the audit precedes staff selection, leaves output intact and does not turn failure into music',()=>{
  const image={height:1024}, canvas={getContext:()=>({getImageData:()=>image})};
  const full={staves:Array(16).fill({})};
  const selected={xml:'fixed-sample',notes:[{sourceStaff:4,review:'pitch'}],staves:[{}]};
  const events=[], state={};
  const ctx={state, $:()=>({value:'auto'}), scanOptions:()=>({layout:'part'}),render(){},
    EngineI18n:{text:x=>x},ScoreHands:{select(){events.push('select');return selected;},suggest:()=>false},
    BrailleMusic:{convert:xml=>({xml})},
    ScoreMultiScan:{recognize:()=>({image:{height:2048},result:full,used:'original'}),
      layoutRisk:(im,staves,h)=>{events.push([im.height,staves.length,h]);return true;}}};
  vm.runInNewContext(section('  function recognize(canvas','  function demo('),ctx);
  ctx.recognize(canvas,'score.png');
  assert.deepEqual(events,[[1024,16,2048],'select']);
  assert.equal(state.scan.layoutRisk,true);
  assert.equal(state.notes,selected.notes);
  assert.equal(state.result.xml,'fixed-sample');
  ctx.ScoreMultiScan.recognize=()=>{throw Error('没有找到五条等距谱线。');};
  assert.throws(()=>ctx.recognize(canvas,'bad.png'),/检测到密集谱线/);
  assert.equal(state.filename,'score.png');
  ctx.ScoreMultiScan.recognize=()=>{throw Error('bad option');};
  assert.throws(()=>ctx.recognize(canvas,'bad.png'),/bad option/);
});
