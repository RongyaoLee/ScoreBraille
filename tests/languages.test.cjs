'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=name=>fs.readFileSync(require.resolve('../web/'+name+'.js'),'utf8');
const app=source('app');
function section(a,b){
  const start=app.indexOf(a), end=app.indexOf(b,start);
  assert.ok(start>=0 && end>start,a);
  return app.slice(start,end);
}

function page(language){
  const nodes={};
  const ctx=vm.createContext({TextDecoder,URLSearchParams,document:{
    documentElement:{lang:'zh-CN'},getElementById:id=>nodes[id]??={}
  },location:{search:'?lang='+language},navigator:{language:'en-GB'}});
  ctx.self=ctx.window=ctx;
  for(const file of ['engine-i18n','locale','score','reader']) vm.runInContext(source(file),ctx);
  vm.runInContext('this.L=Locale;Locale.set(Locale.initial());',ctx);
  return ctx;
}

for(const [lang,expected,check] of [
  ['fr','Blanche pointée','à vérifier'],['ja','付点二分音符','要確認'],
  ['ko','점2분음표','확인 필요'],['ru','Половинная с точкой','проверьте']
]){
  test(lang+' local voice, dotted duration, review status and braille dots',()=>{
    const c=page(lang+'-'+(lang==='ja'?'JP':lang.toUpperCase()));
    assert.equal(c.document.documentElement.lang,lang);
    assert.ok(c.L.matchesVoice(lang));
    assert.ok(!c.L.matchesVoice('en-GB') && !c.L.matchesVoice('zh-CN'));
    const n={type:'half',dots:1,step:'B',octave:4,alter:-1,review:'rescan'};
    const a=c.ScoreReader.describe(n);
    assert.ok(a.includes(expected) && a.includes(check),a);
    assert.ok(!c.ScoreReader.describe({...n,reviewed:true}).includes(check));
    assert.match(c.L.dots('⠡'),/1.+6/);
    assert.match(c.L.message('第 17 行未识别出音符。'),/17/);
    assert.notEqual(c.L.message('第 17 行未识别出音符。'),'第 17 行未识别出音符。');
    assert.notEqual(c.L.message('第 1 小节的时值与拍号不符。'),'第 1 小节的时值与拍号不符。');
    assert.equal(c.L.message('user-authored text'),'user-authored text');
    c.L.set('en');
    assert.match(c.ScoreReader.describe(n),/dotted half/);
    c.L.set('zh-CN');
    assert.match(c.ScoreReader.describe(n),/附点二分音符/);
  });
}

test('a pending import cannot unlock exports by changing the language',()=>{
  const ui={language:{value:'ru'}};
  const ctx={document:{documentElement:{lang:'ja'},querySelector:()=>({getAttribute:()=>'true'})},
    $:id=>ui[id],feedback:s=>{ctx.notice=s;},tr:(_,en)=>en};
  vm.runInNewContext(section("  $('language').onchange=","  demo();\n  if (!bridge"),ctx);
  ui.language.onchange();
  assert.equal(ui.language.value,'ja');
  assert.match(ctx.notice,/wait/);
});

test('note-name export preserves missing staff and partial-bar notices exactly once',()=>{
  const ctx={state:{longVoice:false},action:(_,cb)=>{ctx.exportNotes=cb;},
    $:()=>({children:[{textContent:'notes'}]}),layoutWarning:()=>ctx.warning,
    save:(name,data)=>{ctx.content=data;}};
  vm.runInNewContext(section("  action('saveNotes'",'  function dialog('),ctx);
  for(const warning of ['','No notes on line 13. Check incomplete bars. ','第 2 行未读出音符。']){
    ctx.warning=warning;
    ctx.exportNotes();
    assert.equal(ctx.content,warning?warning.trim()+'\r\nnotes':'notes');
  }
});
