const {webkit}=require('playwright');const assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('node:path').resolve('web/index.html')).href;
(async()=>{const b=await webkit.launch();try{await phoneReading(b)}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1});

async function phoneReading(browser) {
  for(const width of [320,390,430]) {
    const page=await browser.newPage({viewport:{width,height:770},isMobile:true,hasTouch:true,deviceScaleFactor:2,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'});
    page.setDefaultTimeout(5500);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
    const id=x=>page.locator('#'+x);
    const tap=x=>id(x).tap();
    await page.goto(url+'?lang=zh-CN&demo=lines');
    await id('quickNotes').waitFor();
    assert.deepEqual(await page.getByRole('button').evaluateAll(elements=>elements.slice(0,3).map(b=>b.id)),['startHere','quickNotes','import']);
    await tap('quickNotes');
    const live=async pattern=>id('live').filter({hasText:pattern}).waitFor({state:'attached'});
    const pos=()=>id('simplePosition').innerText();
    assert.match(await pos(),/第 1 行.*第 1 小节.*第 1 音/);
    assert.equal(await page.getByRole('heading').count(),1);
    assert.ok(await id('touchIntro').isVisible());
    assert.ok(await id('stepHint').isHidden());
    assert.ok(await id('quickNotes').isHidden());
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
    await tap('stepNext');await live(/第 1 小节.*第 2 音.*四分音符/);
    const target=await id('stepNext').boundingBox();
    for (const i of [3,4]) {
      await tap('stepNext');
      await live(new RegExp('第 1 小节.*本小节第 '+i+' 音'));
      assert.deepEqual(await id('stepNext').boundingBox(),target);
    }
    await tap('stepNext');await live(/第 2 小节.*第 1 音/);
    await tap('stepPrev');await live(/第 1 小节.*第 4 音/);
    await tap('stepRepeat');assert.match(await pos(),/第 1 小节.*第 4 音/);
    await tap('practiceTitle');await tap('savePlace');await live(/已记住.*第 4 音/);
    await id('jumpNumber').fill('6');await tap('jumpNow');
    assert.match(await pos(),/第 3 行.*第 6 小节.*第 1 音/);
    await tap('restorePlace');assert.match(await pos(),/已返回标记.*第 1 行.*第 1 小节.*第 4 音/);
    await tap('backFull');assert.match(await id('now').innerText(),/第 4 音/);
    await page.goto(url+'?lang=en&reader=notes&demo=lines');
    await id('stepNext').waitFor();
    assert.match(await pos(),/Bar 1.*Note 1/i);
    await tap('stepNext');await live(/Bar 1.*Note 2/i);
    assert.equal(await page.getByRole('button',{name:'Scan with camera',exact:true}).count(),1);
    const selected=page.waitForEvent('filechooser');
    await tap('camera');
    const photo=await selected;
    assert.equal(await photo.element().getAttribute('capture'),'environment');
    await photo.setFiles([]);
    assert.match(await pos(),/Bar 1.*Note 2/i);
    await tap('stepMode');assert.equal(await page.getByRole('listitem').count(),4);
    await tap('quickNotes');assert.match(await pos(),/Bar 1.*Note 2/i);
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
