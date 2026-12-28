'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs/promises');
const path=require('node:path');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME,headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const click=id=>page.locator('#'+id).click({timeout:7000});
    const read=id=>page.locator('#'+id).textContent({timeout:3000});
    const download=async id=>{
      const [f]=await Promise.all([page.waitForEvent('download',{timeout:8000}),click(id)]);
      return [f.suggestedFilename(),await fs.readFile(await f.path(),'utf8')];
    };
    const url=pathToFileURL(path.resolve('web/index.html')).href;
    await page.goto(url+'?lang=zh-CN');
    await click('blind');
    await click('sustainDemo');
    await click('next');
    assert.match(await read('now'),/第 2 音.*四分音符/);
    await click('switchReading');
    assert.match(await read('now'),/第 1 个起音组.*附点二分音符/);
    assert.equal(await read('speakBar'),'朗读本组');
    assert.equal(await page.locator('#readerTitle:focus').count(),1);
    assert.doesNotMatch(await read('summary'),/0 个八分音符|小节/);
    await click('next');
    await click('language');
    assert.match(await read('now'),/Onset group 1.*same chord.*dotted half note/);
    assert.equal(await read('jumpUnit'),'Onset group number');
    await page.locator('#transcript summary').click();
    const [name,notes]=await download('saveNotes');
    assert.match(name,/dotted-sustains/);
    assert.match(notes,/Group numbers do not indicate bars/);
    assert.match(notes,/Onset group 1/);
    const [,xml]=await download('saveXml');
    assert.equal(xml.match(/<dot\/>/g)?.length,2);
    await click('switchReading');
    assert.match(await read('now'),/Bar 1, note 2.*quarter note/);
    assert.equal(await read('nextBar'),'Next bar');
    const [,primary]=await download('saveXml');
    assert.doesNotMatch(primary,/<dot\/>/);
    await click('language');
    await click('switchReading');
    assert.match(await read('now'),/第 2 音，和弦同奏/);
    await click('demo');
    assert.equal(await read('nextBar'),'下一小节');
    assert.equal(await page.locator('#switchReading').isVisible(),false);
    assert.deepEqual(errors,[]);
    console.log('Verified both locales, onset groups, restored cursor, browser focus, notes and separate MusicXML downloads');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
