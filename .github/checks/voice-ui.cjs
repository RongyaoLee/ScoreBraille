'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
  try {
    for (const lang of ['en','zh-CN']) {
      const page=await browser.newPage({viewport:{width:390,height:844}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const url='https://rongyaolee.github.io/ScoreBraille/web/?lang='+lang+'&v=0.3.7';
      const response=await page.goto(url);
      assert.equal(response.status(),200);
      await page.locator('footer').getByText(/0\.3\.7/).waitFor({state:'attached',timeout:8000});
      await page.locator('#blind').click({timeout:5000});
      await page.locator('#demo').click({timeout:8000});
      await page.getByRole('button',{name:lang==='en'?'Next bar':'下一小节',exact:true}).click({timeout:8000});
      const now=await page.locator('#now').textContent();
      assert.match(now,lang==='en'?/bar\s*2/i:/第\s*2\s*小节/);
      assert.ok(await page.getByRole('button',{name:lang==='en'?'Read bar':'朗读本小节',exact:true}).isVisible());
      const omr=await page.request.get(new URL('omr.js',url).href);
      assert.equal((await omr.text()).trim(),fs.readFileSync('web/omr.js','utf8').trim());
      assert.equal(errors.length,0);
      console.log(lang,'Public v0.3.7 demo, second bar, reading control, recognition engine and page errors verified');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(String(e).slice(0,300));process.exitCode=1;});
