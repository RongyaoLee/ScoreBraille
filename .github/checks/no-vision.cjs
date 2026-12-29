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
    await checkReaderUpgrade(browser);
    await checkPractice(browser);
    await checkTouch(browser);
    await phoneReading(browser);
    for(const width of [320,390])await checkSimple(browser,width);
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

// Plain reading must work without a TTS engine and without a live region.
async function checkSimple(browser, width) {
  const page=await browser.newPage({viewport:{width,height:740}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  const press=async key=>{
    await page.keyboard.press(key);
    return page.evaluate(()=>document.activeElement.id);
  };
  const read=id=>page.locator('#'+id).innerText();
  const focus=async id=>page.locator('#'+id+':focus').waitFor({timeout:4000});
  const pick=async(name,xml)=>{
    // Install the file chooser interceptor before sending the key. A raw
    // keydown can race Playwright's asynchronous interception on Chromium.
    const opened=page.waitForEvent('filechooser',{timeout:8000});
    const button=page.locator('button:focus');
    assert.match(await button.getAttribute('id',{timeout:2000}),/^(import|retryImport)$/);
    await button.press('Enter',{timeout:2500});
    const chooser=await opened;
    await chooser.setFiles({name,mimeType:'application/xml',buffer:Buffer.from(xml)});
  };
  const chooseImport=async()=>{
    // Start from the score heading and navigate backwards to the import button.
    await press('Alt+Shift+L');
    await focus('simplePosition');
    for(let i=0;i<12;i++) if(await press('Shift+Tab')==='import') return;
    assert.fail('Import unreachable');
  };
  await page.goto(url+'?lang=zh-CN&reader=1&demo=lines');
  await page.bringToFront();
  assert.equal(await page.getByRole('heading').count(),1);
  assert.equal(await page.getByRole('button',{name:'朗读本音'}).count(),0);
  assert.equal(await press('Tab'),'startHere');
  assert.equal(await press('Enter'),'simplePosition');
  assert.match(await read('simplePosition'),/第 1 行.*共 3 行.*第 1 小节/);
  assert.match(await read('simpleSource'),/6 小节.*21 个音符/);
  assert.equal(await page.getByRole('listitem').count(),4);
  assert.match(await read('simpleNotes'),/四分音符/);
  for(let n=2;n<=6;n++){
    assert.equal(await press('Tab'),'barForward');
    assert.equal(await press('Enter'),'simplePosition');
    assert.ok((await read('simplePosition')).includes('第 '+n+' 小节'));
    assert.equal(await read('live'),'');
    assert.equal(await page.locator('#simpleNotes [aria-current=true]').count(),1);
  }
  await press('Tab');await press('Enter');
  assert.match(await read('simplePosition'),/已到末尾.*第 3 行.*第 6 小节/);
  for(let i=0;i<4;i++)await press('Tab');
  assert.equal(await press('Enter'),'simplePosition');
  assert.match(await read('simplePosition'),/第 2 行.*第 3 小节/);
  for(const lang of ['fr','ru','ko','ja','en','zh-CN']){
    await page.locator('#language').selectOption(lang);
    const heading=await read('simplePosition');
    assert.match(heading,/2.*3/);
    if(['fr','ru','ko','en'].includes(lang))assert.doesNotMatch(await read('simplePage'),/[\u4e00-\u9fff]/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+width+' '+lang);
  }
  await chooseImport();
  await pick('bad.xml','<broken>');
  await focus('problem');
  assert.match(await read('problem'),/导入失败/);
  assert.ok(await page.locator('#simplePage').isHidden());
  assert.equal(await press('Tab'),'retryImport');
  assert.equal(await press('Tab'),'resume');
  assert.equal(await press('Enter'),'simplePosition');
  assert.match(await read('simplePosition'),/已恢复.*第 2 行.*第 3 小节/);
  await chooseImport();
  await pick('bad.xml','<broken>');
  await focus('problem');
  assert.equal(await press('Tab'),'retryImport');
  const note='<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type></note>';
  const xml='<score-partwise><part-list><score-part id="P1"><part-name>Test</part-name></score-part></part-list><part id="P1"><measure number="17A"><attributes><divisions>2</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>'+note.repeat(4)+'</measure><measure number="18"/><measure number="19"><note><rest measure="yes"/><duration>4</duration></note></measure></part></score-partwise>';
  await pick('practice.musicxml',xml);
  await focus('simplePosition');
  assert.match(await read('simplePosition'),/第 1 小节.*原谱编号 17A/);
  assert.ok(await page.locator('#problem').isHidden());
  assert.equal(await page.getByRole('listitem').count(),4);
  assert.equal(await press('Alt+Shift+J'),'jumpNumber');
  for (const input of ['2','1.5','999','']) {
    await page.locator('#jumpNumber').fill(input);
    assert.equal(await press('Enter'),'jumpError');
    assert.match(await read('jumpError'),/位置未变.*第 1 小节.*17A/);
    if(input==='2') assert.match(await read('jumpError'),/没有这个小节/);
    assert.equal(await press('Tab'),'jumpNumber');
  }
  assert.equal(await press('Escape'),'simplePosition');
  assert.equal(await press('Tab'),'barForward');
  await press('Enter');
  assert.match(await read('simplePosition'),/1 个小节没有可读音符.*第 3 小节.*原谱编号 19/);
  assert.match(await read('simpleNotes'),/休止符/);
  await press('Tab');await press('Tab');await press('Enter');
  await press('Tab');await press('Tab');await press('Tab');
  assert.equal(await press('Tab'),'stepMode');
  assert.equal(await press('Tab'),'practiceTitle');
  assert.equal(await press('Tab'),'backFull');
  assert.equal(await press('Enter'),'spot');
  assert.match(await read('spot'),/第 1 小节.*原谱编号 17A/);
  assert.equal(await press('Alt+Shift+M'),'checkHeading');
  const labels=await page.locator('#checkNotes button').evaluateAll(items=>items.map(b=>b.getAttribute('aria-label')));
  assert.equal(new Set(labels).size,4);
  assert.match(labels[2],/第 1 小节.*原谱编号 17A.*本小节第 3 音.*八分音符/);
  for(let i=0;i<4;i++)await press('Tab');
  await press('Enter');
  await page.locator('#live').filter({hasText:/本小节第 3 音/}).waitFor({state:'attached',timeout:3000});
  assert.equal(await read('voiceNotice'),'');
  assert.match(await read('now'),/第 3 音/);
  assert.deepEqual(errors,[]);
  console.log('Verified bar-only reader, six languages, keyboard retry, recovery, empty bars, repeated notes at',width);
  await page.close();
}

// Uses touch events and native roles. Does not simulate a mobile screen reader.
async function checkTouch(browser) {
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:360,height:760}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[],cancel(){},speak(){throw Error('Unexpected page speech');}
    }});
  });
  await page.goto(url+'?lang=zh-CN&reader=1&demo=lines');
  const tap=async name=>page.getByRole('button',{name,exact:true}).first().tap({timeout:3500});
  const position=async name=>assert.ok(await page.getByRole('heading',{name,level:1}).isVisible());
  await tap('直接读谱');
  await position(/第 1 行.*第 1 小节/);
  await tap('下一行');await tap('下一行');await tap('下一小节');
  await position(/第 3 行.*第 6 小节/);
  assert.equal(await page.getByRole('listitem').count(),3);
  await tap('返回完整版');
  assert.match(await page.locator('#spot:focus').innerText(),/第 3 行.*第 6 小节/);
  await tap('下一小节');
  await page.locator('#live').filter({hasText:/已到末尾.*第 6 小节/}).waitFor({state:'attached',timeout:3000});
  await tap('下一音');await tap('读屏简版');
  await position(/第 3 行.*第 6 小节/);
  assert.equal(await page.locator('#simpleNotes li').nth(1).getAttribute('aria-current'),'true');
  await tap('重读本小节');await tap('返回完整版');
  assert.match(await page.locator('#now').innerText(),/第 20 音/);
  assert.deepEqual(errors,[]);
  console.log('Verified touch by role, end of score and round trip at note 20');
  await page.close();
}

// Reproduce the first visit with a stale offline shell, then go offline.
// Only the static files under web/ are served on an ephemeral loopback port.
async function checkReaderUpgrade(browser) {
  const http=require('node:http');
  const assets=new Set(await fs.readdir('web'));
  const types={js:'text/javascript',css:'text/css',html:'text/html',webmanifest:'application/manifest+json',png:'image/png',svg:'image/svg+xml'};
  const server=http.createServer(async(req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(path==='setup'){
      res.writeHead(200,{'Content-Type':'text/html'});
      return res.end('<title>Existing reader</title>');
    }
    if(path==='old.js'){
      res.writeHead(200,{'Content-Type':'text/javascript'});
      return res.end("self.addEventListener('activate',e=>e.waitUntil(clients.claim()));"+
        "self.addEventListener('fetch',e=>{const u=new URL(e.request.url);u.searchParams.delete('v');"+
        "if(!u.search && ['/app.js','/locale.js','/bar-check.js','/app.css'].includes(u.pathname))"+
        "e.respondWith(Promise.resolve(new Response('',{status:410})));});");
    }
    if(!assets.has(path)) {res.writeHead(404);return res.end();}
    try {
      const bytes=await fs.readFile('web/'+path);
      res.writeHead(200,{'Content-Type':types[path.split('.').pop()]||'application/octet-stream'});
      res.end(bytes);
    } catch {res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port+'/';
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  try {
    await page.goto(base+'setup');
    const install=async name=>{
      await page.evaluate(file=>navigator.serviceWorker.register(file).then(()=>true),name);
      await page.evaluate(file=>new Promise((resolve,reject)=>{
        const sw=navigator.serviceWorker;
        const timer=setTimeout(()=>reject(Error('Worker did not activate: '+file)),8000);
        function ready(){
          if(!sw.controller?.scriptURL.endsWith('/'+file)) return;
          sw.removeEventListener('controllerchange',ready);
          clearTimeout(timer);
          resolve(true);
        }
        sw.addEventListener('controllerchange',ready);
        ready();
      }),name);
    };
    await install('old.js');
    const demo=base+'?lang=zh-CN&demo=lines&reader=1&v=0.3.10';
    const start=page.getByRole('heading',{name:/第 1 行.*第 1 小节/,level:1});
    await page.goto(demo);
    await start.waitFor({timeout:5000});
    assert.equal(await page.getByRole('heading').count(),1);
    await install('sw.js');
    await page.context().setOffline(true);
    await page.reload();
    await start.waitFor({timeout:5000});
    await page.getByRole('button',{name:'下一小节',exact:true}).press('Enter',{timeout:3000});
    assert.match(await page.locator('#simplePosition:focus').innerText(),/第 2 小节/);
    assert.deepEqual(errors,[]);
    console.log('Verified first visit with the old worker and offline reader after cache upgrade');
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
  }
}

async function checkPractice(browser) {
  const page=await browser.newPage({viewport:{width:320,height:680}});
  page.setDefaultTimeout(4500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  await page.goto(url+'?lang=zh-CN&reader=1&demo=lines');
  const by=id=>page.locator('#'+id);
  const read=id=>by(id).innerText();
  const press=k=>page.keyboard.press(k);
  const activate=id=>by(id).press('Enter');
  const focused=async id=>assert.equal(await page.evaluate(()=>document.activeElement.id),id);
  const jump=async value=>{
    await press('Alt+Shift+J');
    await focused('jumpNumber');
    await page.keyboard.type(String(value));
    await press('Enter');
    await focused('simplePosition');
  };
  await press('Tab');await press('Enter');
  await jump(6);
  assert.match(await read('simplePosition'),/第 3 行.*第 6 小节/);
  await activate('stepMode');
  await press('Tab');await focused('stepNext');
  await press('Enter');await focused('stepNext');
  assert.match(await read('simplePosition'),/本小节第 2 音.*二分音符/);
  assert.match(await read('markTarget'),/第 6 小节.*本小节第 2 音.*二分音符/);
  await activate('savePlace');
  assert.match(await read('savedPlace'),/已记住.*第 6 小节.*第 2 音/);
  for(const lang of ['fr','ru','ko','ja','en','zh-CN']){
    await by('language').selectOption(lang);
    assert.match(await read('savedPlace'),/6.*2/);
    if(!['ja','zh-CN'].includes(lang))assert.doesNotMatch(await read('simplePage'),/[\u4e00-\u9fff]/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'practice overflow '+lang);
  }
  await jump(1);
  assert.match(await read('simplePosition'),/第 1 行.*第 1 小节.*第 1 音/);
  await activate('restorePlace');await focused('simplePosition');
  assert.match(await read('simplePosition'),/已返回标记.*第 3 行.*第 6 小节.*本小节第 2 音.*二分音符/);
  await activate('backFull');
  assert.match(await read('now'),/第 20 音/);
  await activate('simpleHere');await focused('simplePosition');
  assert.match(await read('simplePosition'),/第 6 小节.*本小节第 2 音/);
  const repeated='<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>32nd</type></note>';
  const xml='<score-partwise><part-list><score-part id="p"><part-name>Test</part-name></score-part></part-list><part id="p"><measure number="1"><attributes><divisions>8</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>'+repeated.repeat(32)+'</measure></part></score-partwise>';
  await by('file').setInputFiles({name:'dense.musicxml',mimeType:'application/xml',buffer:Buffer.from(xml)});
  await by('simpleSource').filter({hasText:/32/}).waitFor();
  assert.equal(await by('practice').evaluate(d=>d.open),false);
  assert.ok(await by('restorePlace').isHidden());
  assert.equal(await by('savedPlace').textContent(),'');
  assert.equal(await page.getByRole('listitem').count(),32);
  await activate('repeatBar');await focused('simpleReadback');
  const full=await read('simpleReadback');
  assert.ok(full.length>170);
  assert.equal((full.match(/C\s*4/g)||[]).length,32);
  await activate('stepMode');await press('Tab');
  for(const n of [2,3,4]){
    await press('Enter');await focused('stepNext');
    await by('live').filter({hasText:'本小节第 '+n+' 音'}).waitFor({state:'attached'});
    assert.match(await read('simplePosition'),/共 32 音.*C\s*4/);
  }
  await activate('stepPrev');await focused('stepPrev');
  assert.match(await read('simplePosition'),/本小节第 3 音/);
  assert.deepEqual(errors,[]);
  console.log('Verified six-language bookmark at note 20, direct jump, full 32-note readback and repeated note announcements');
  await page.close();
}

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
