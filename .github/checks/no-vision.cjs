'use strict';
// Exercise the reader from a fresh profile without page speech, mouse,
// visual positions or DOM focus shortcuts. The fixture stays on this device.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const url=require('node:url').pathToFileURL(require('node:path').resolve('web/index.html')).href;

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME});
  try {
    for(const blind of [false,true]){
      const page=await browser.newPage({viewport:{width:390,height:844}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
      await page.goto(url+'?lang=zh-CN');
      const id=()=>page.evaluate(()=>document.activeElement.id);
      const press=async key=>{await page.keyboard.press(key);return id();};
      const reach=async(goal,max)=>{
        const visited=[];
        for(let n=0;n<max;n++){
          visited.push(await press('Tab'));
          if(visited.at(-1)===goal) return;
        }
        assert.fail('Expected '+goal+' via Tab, reached '+visited.join(' '));
      };
      const expectLive=async pattern=>page.locator('#live').filter({hasText:pattern})
        .waitFor({state:'attached',timeout:3500});
      assert.equal(await press('Tab'),'startHere');
      assert.equal(await press('Enter'),'spot');
      assert.equal(await press('Tab'),'next');
      await press('Enter');
      await expectLive(/第 2 音.*四分音符/);
      assert.equal(await press('Tab'),'nextBar');
      await press('Enter');
      await expectLive(/第 2 小节.*第 5 音/);
      await page.goto(url+'?lang=zh-CN&exercise=rows');
      assert.equal(await press('Tab'),'startHere');
      assert.equal(await press('Tab'),'import');
      assert.equal(await press('Tab'),'linesDemo');
      if(blind){
        assert.equal(await press('Tab'),'blind');
        await press('Enter');
        assert.equal(await press('Shift+Tab'),'linesDemo');
      }
      assert.equal(await press('Enter'),'spot');
      assert.match(await page.locator('#spot').innerText(),/第 1 行.*共 3 行.*第 1 小节/);
      await reach('nextLine',1);
      assert.equal(await press('Enter'),'nextLine');
      await expectLive(/第 2 行.*共 3 行.*第 3 小节/);
      assert.equal(await press('Enter'),'nextLine');
      await expectLive(/第 3 行.*共 3 行.*第 5 小节.*最后/);
      assert.equal(await press('Alt+Shift+L'),'spot');
      assert.match(await page.locator('#spot').innerText(),/第 3 行.*第 5 小节/);
      const current=await page.locator('#now').innerText();
      await reach('textScore',9);
      await press('Enter');
      assert.match(await page.locator('h4:focus').innerText(),/第 3 行.*第 5 小节/);
      assert.equal(await page.locator('#allNotes h4').count(),6);
      assert.equal(await press('Tab'),'returnReader');
      assert.equal(await press('Enter'),'spot');
      assert.equal(await page.locator('#now').innerText(),current);
      await reach('readHere',18);
      await press('Enter');
      await page.locator('#allNotes h4:focus').waitFor({timeout:3000});
      assert.match(await page.locator('h4:focus').innerText(),/第 5 小节/);
      assert.match(await page.locator('h4:focus').getAttribute('aria-describedby'),/voiceNotice notes-/);
      await reach('saveNotes',2);
      const [file]=await Promise.all([page.waitForEvent('download',{timeout:4000}),press('Enter')]);
      const contents=await fs.readFile(await file.path(),'utf8');
      assert.equal((contents.match(/第 \d+ 小节/g)||[]).length,6);
      assert.equal((contents.match(/第 \d+ 行/g)||[]).length,3);
      for(const lang of ['fr','ko','ja','ru','en','zh-CN']){
        await page.locator('#language').selectOption(lang);
        const heading=await page.locator('#spot').innerText();
        assert.match(heading,/3.*5/);
        if(['en','ru','ko','fr'].includes(lang)) assert.doesNotMatch(heading,/[\u4e00-\u9fff]/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+lang);
      }
      assert.deepEqual(errors,[]);
      console.log('Verified first action, one Tab to Next line, bar 5, text fallback and export, blind mode',blind);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
