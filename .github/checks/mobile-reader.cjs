'use strict';
// Mobile browser engines / native markup. Speech and assistive gestures need
// separate device tests. Never simulate a screen reader with synthetic swipes.
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');
const pw=require('playwright-core');
const file=pathToFileURL(resolve('web/index.html')).href;
async function exercise(browser, width) {
  const page=await browser.newPage({viewport:{width,height:720},hasTouch:true,isMobile:true});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(()=>{
    window.speechCalls=0;
    Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{
      getVoices:()=>[],cancel(){},speak(){window.speechCalls++;}
    }});
  });
  const el=id=>page.locator('#'+id);
  const read=id=>el(id).textContent();
  const tap=label=>page.getByRole('button',{name:label,exact:true}).first().tap();
  const focused=async id=>assert.equal(await page.evaluate(()=>document.activeElement.id),id);
  const hear=async pattern=>{
    await el('live').filter({hasText:pattern}).waitFor({state:'attached'});
    return read('live');
  };
  await page.goto(file+'?lang=zh-CN&demo=lines');
  await tap('从当前音练习');
  await focused('simplePosition');
  assert.equal(await page.getByRole('heading').count(),1);
  assert.equal(await page.getByRole('button',{name:'朗读本音'}).count(),0);
  assert.equal(await page.getByRole('status').count(),1);
  assert.match(await read('simplePosition'),/第 1 行.*第 1 小节.*第 1 音/);
  await tap('上一音'); await hear(/已到开头/); await focused('stepPrev');
  for(const n of [2,3,4]){
    await tap('下一音');
    const message=await hear('本小节第 '+n+' 音');
    assert.doesNotMatch(message,/第 1 行/);
    assert.match(message,/四分音符/);
    await focused('stepNext');
  }
  await tap('下一音');await hear(/第 2 小节.*本小节第 1 音/);
  await tap('当前位置');await hear(/第 1 行.*第 2 小节/);await focused('stepRepeat');
  await el('simpleDotsTitle').tap();
  assert.match(await read('simpleCell'),/第 1 方.*点/);
  const first=await read('simpleCell');
  await tap('下一方'); await hear(/第 2 方.*点/);await focused('dotNext');
  await tap('上一方');await hear(/第 1 方.*点/);
  assert.equal(await read('simpleCell'),first);
  await tap('上一方'); await hear(/已到开头.*第 1 方/);
  await tap('返回当前音');await focused('simplePosition');
  assert.match(await read('simplePosition'),/第 2 小节.*第 1 音/);
  await tap('打开跳转和书签');await focused('jumpNumber');
  await el('jumpNumber').fill('7');
  await tap('跳至小节');await focused('jumpError');
  assert.match(await read('jumpError'),/位置未变/);
  await el('jumpNumber').fill('6');
  await tap('跳至小节');await focused('simplePosition');
  await tap('下一音');await hear(/本小节第 2 音/);
  await tap('记住此音');await hear(/已记住.*第 6 小节.*第 2 音/);
  await tap('上一小节');await tap('返回标记');await focused('simplePosition');
  assert.match(await read('simplePosition'),/已返回标记.*第 6 小节.*第 2 音/);
  await tap('下一音');await hear(/第 3 音/);
  await tap('下一音');await hear(/已到末尾/);await focused('stepNext');
  await tap('大字');
  for(const lang of ['fr','ja','ko','ru','en','zh-CN']){
    await el('language').selectOption(lang);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+lang);
    for(const id of ['stepNext','stepPrev','stepJump','stepRepeat','simpleDotsTitle']){
      const box=await el(id).boundingBox();
      assert.ok(box.width>=48 && box.height>=48,id+' small at '+width);
    }
    if(!['ja','zh-CN'].includes(lang)) assert.doesNotMatch(await read('simpleDotsTitle'),/[\u4e00-\u9fff]/);
  }
  await tap('返回完整版');await focused('spot');
  assert.match(await read('now'),/第 21 音/);
  assert.equal(await page.evaluate(()=>window.speechCalls),0);
  assert.deepEqual(errors,[]);
  console.log(browser.browserType().name(),width,'touch, focus, live text, dot navigation, recovery, bookmark and six large-text layouts passed');
  await page.close();
}
(async()=>{
  const engine=process.argv[2]||'chromium';
  const browser=await pw[engine].launch(engine==='chromium'?{executablePath:process.env.CHROME}:{});
  try { for(const width of [320,390]) await exercise(browser,width); }
  finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });
