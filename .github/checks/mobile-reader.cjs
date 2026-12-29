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
  try { for(const width of [320,390,430]) await exercise(browser,width); await phoneReading(browser); }
  finally { await browser.close(); }
})().catch(e=>{ console.error(e); process.exitCode=1; });

async function phoneReading(browser) {
  const url=file;
  for(const width of [320,390,430]) {
    const page=await browser.newPage({viewport:{width,height:770},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'});
    page.setDefaultTimeout(5500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
    const id=x=>page.locator('#'+x);
    const tap=x=>id(x).tap();
    await page.goto(url+'?lang=zh-CN&demo=lines');
    await id('quickPractice').waitFor();
    assert.deepEqual(await page.getByRole('button').evaluateAll(elements=>elements.slice(0,3).map(b=>b.id)),['startHere','quickPractice','import']);
    await tap('quickPractice');
    const live=async pattern=>id('live').filter({hasText:pattern}).waitFor({state:'attached'});
    const pos=()=>id('simplePosition').innerText();
    assert.match(await pos(),/第 1 行.*第 1 小节.*第 1 音/);
    assert.equal(await page.getByRole('heading').count(),1);
    assert.ok(await id('touchIntro').isVisible());
    assert.ok(await id('stepHint').isHidden());
    assert.ok(await id('quickPractice').isHidden());
    for(const lang of ['en','ru','ja','ko','fr','zh-CN']) {
      await id('language').selectOption(lang);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+lang+' '+width);
      assert.equal(await id('touchIntro').isVisible(),true);
      if(!['ja','zh-CN'].includes(lang)) assert.doesNotMatch(await id('simplePage').innerText(),/[\u4e00-\u9fff]/);
      for(const key of ['stepNext','stepPrev','stepRepeat','practiceTitle']){
        const box=await id(key).boundingBox();
        assert.ok(box.width>=44 && box.height>=44,lang+' '+key+' '+JSON.stringify(box));
      }
    }
    await tap('stepNext');await live(/第 2 音.*四分音符/);
    const target=await id('stepNext').boundingBox();
    for (const i of [3,4]) {
      await tap('stepNext');
      await live(new RegExp('本小节第 '+i+' 音'));
      assert.deepEqual(await id('stepNext').boundingBox(),target);
    }
    await tap('stepNext');await live(/第 2 小节.*第 1 音/);
    await tap('stepPrev');await live(/第 1 小节.*第 4 音/);
    await tap('stepRepeat');await live(/第 1 小节.*第 4 音/);assert.match(await pos(),/第 1 小节.*第 4 音/);
    await tap('practiceTitle');await tap('savePlace');await live(/已记住.*第 4 音/);
    await id('jumpNumber').fill('6');await tap('jumpNow');
    assert.match(await pos(),/第 3 行.*第 6 小节.*第 1 音/);
    await tap('restorePlace');assert.match(await pos(),/已返回标记.*第 1 行.*第 1 小节.*第 4 音/);
    await tap('backFull');assert.match(await id('now').innerText(),/第 4 音/);
    await page.goto(url+'?lang=en&reader=notes&demo=lines');
    await id('stepNext').waitFor();
    assert.match(await pos(),/Bar 1.*Note 1/i);
    await tap('stepNext');await live(/Note 2/i);
    assert.equal(await page.getByRole('button',{name:'Scan with camera',exact:true}).count(),1);
    const selected=page.waitForEvent('filechooser');
    await tap('camera');
    const photo=await selected;
    assert.equal(await photo.element().getAttribute('capture'),'environment');
    await photo.setFiles([]);
    assert.match(await pos(),/Bar 1.*Note 2/i);
    await tap('stepMode');assert.equal(await page.getByRole('listitem').count(),4);
    await tap('quickPractice');assert.match(await pos(),/Bar 1.*Note 2/i);
    const item='<note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>32nd</type></note>';
    const xml='<score-partwise><part-list><score-part id="a"><part-name>Scale</part-name></score-part></part-list><part id="a"><measure number="1"><attributes><divisions>8</divisions></attributes>'+item.repeat(32)+'</measure></part></score-partwise>';
    await id('file').setInputFiles({name:'practice.musicxml',mimeType:'application/xml',buffer:Buffer.from(xml)});
    await id('simpleSource').filter({hasText:/32/}).waitFor();
    assert.match(await pos(),/note 1 of 32/i);
    assert.equal(await page.getByRole('listitem').count(),0);
    await tap('stepNext');await live(/note 2 of 32/i);
    await tap('stepMode');
    assert.equal(await id('simplePosition').getAttribute('aria-describedby'),null);
    const picks=page.locator('#simpleNotes button');
    assert.equal(await picks.count(),32);
    await tap('skipNotes');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'barForward');
    await picks.nth(16).tap();
    assert.match(await pos(),/note 17 of 32/i);
    await tap('practiceTitle');await tap('savePlace');await live(/bookmarked.*note 17 of 32/i);
    await tap('stepNext');await live(/note 18 of 32/i);
    await tap('restorePlace');assert.match(await pos(),/note 17 of 32/i);
    await tap('openOutput');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'outputTitle');
    await tap('inspectDots');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'currentDot');
    await tap('after');await live(/cell 2/i);
    await tap('returnSimple');assert.match(await pos(),/note 17 of 32/i);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'simplePosition');
    assert.deepEqual(errors,[]);
    console.log('Verified touch entry, six locales, focus targets, repeat, bar crossing, jump and exact bookmark at',width);
    await page.close();
  }
}
