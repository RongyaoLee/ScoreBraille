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
    await page.locator('#language').selectOption('en');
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
    await page.locator('#language').selectOption('zh-CN');
    await click('switchReading');
    assert.match(await read('now'),/第 2 音，和弦同奏/);
    const [,chineseNotes]=await download('saveNotes');
    assert.match(chineseNotes,/组号不代表原谱小节/);
    assert.match(chineseNotes,/第 1 个起音组/);
    const [,chineseXml]=await download('saveXml');
    assert.equal(chineseXml.match(/<dot\/>/g)?.length,2);
    await click('demo');
    assert.equal(await read('nextBar'),'下一小节');
    assert.equal(await page.locator('#switchReading').isVisible(),false);
    await click('next');
    const savedNote=await read('now');
    await click('goPrint');
    await page.waitForSelector('#sheetInfo:focus',{timeout:3000});
    assert.match(await read('sheetInfo'),/左侧留 3 方/);
    await click('backToNote');
    assert.equal(await page.locator('#now:focus').count(),1);
    assert.equal(await read('now'), savedNote);
    await page.keyboard.press('Alt+Shift+P');
    assert.equal(await page.locator('#sheetInfo:focus').count(),1);
    await click('editLayout');
    await page.keyboard.press('Alt+Shift+P');
    assert.equal(await page.locator('#paperCells:focus').count(),1);
    assert.match(await read('sheetInfo'),/正文每行最多 29 方/);
    await page.locator('#gutter').fill('4');
    await page.locator('#gutter').press('Tab');
    const [testName,first]=await download('trialBrf');
    assert.match(testName,/-test-page-1\.brf$/);
    const [,book]=await download('bookBrf');
    assert.equal(first,book.split('\f')[0]);
    assert.ok(first.startsWith(' '.repeat(30)+'#A\r\n\r\n    '));
    const [pdfName,pdf]=await download('bookPdf');
    assert.match(pdfName,/-proof-A4\.pdf$/);
    assert.ok(pdf.startsWith('%PDF-1.4') && pdf.endsWith('%%EOF\n'));
    await fs.writeFile('proof.pdf',pdf);
    await page.locator('#language').selectOption('en');
    assert.equal(await read('bindTitle'),'Printing and binding');
    assert.match(await read('sheetInfo'),/28 music cells per line/);
    assert.equal(await read('backToNote'),'Return to current note');
    await click('duplex');
    assert.match(await read('sheetInfo'),/left of odd pages and right of even pages/);
    await page.locator('#paperLines').fill('0');
    await page.locator('#paperLines').press('Tab');
    assert.ok(await page.locator('#bookBrf').isDisabled());
    assert.match(await read('sheetInfo'),/whole numbers/);
    console.log('Verified first-page BRF, bound BRF, A4 PDF, language switch and invalid size handling');
    // Mark two notes in an otherwise normal local demo to exercise navigation independently of recognition.
    await page.evaluate(()=>{
      const recognize=window.ScoreMultiScan.recognize;
      window.ScoreMultiScan.recognize=(...args)=>{
        const data=recognize(...args);
        for (const i of [1,3]) data.result.notes[i].review='pitch';
        return data;
      };
    });
    await click('demo');
    const origin=await read('now');
    await page.keyboard.press('Alt+Shift+N');
    assert.equal(await page.locator('#now:focus').count(),1);
    const flagged=await read('now');
    assert.notEqual(flagged,origin);
    await click('checkReview');
    await click('goReview');
    assert.notEqual(await read('now'),flagged);
    await click('checkReview');
    await click('returnReview');
    assert.equal(await read('now'),origin);
    await page.keyboard.press('Alt+Shift+N');
    await page.locator('#live').filter({hasText:'No pending flags'}).waitFor({state:'attached',timeout:3000});
    assert.equal(await read('now'),origin);
    console.log('Verified accessible print shortcut, field protection, flagged note round trip and no pending flags');
    await page.evaluate(()=>{
      const recognize=window.ScoreMultiScan.recognize;
      window.ScoreMultiScan.recognize=(...args)=>{
        const data=recognize(...args);
        data.result.staves[0].retried=true;
        data.result.notes[1].review='rescan';
        data.result.staves.push({...data.result.staves[0],retried:false,placeholder:true});
        return data;
      };
    });
    await click('demo');
    assert.match(await read('layoutWarning'),/No notes read on line 2.*Line 1 rescanned/);
    await click('goReview');
    assert.match(await read('now'),/line rescanned/);
    await page.locator('#language').selectOption('zh-CN');
    assert.match(await read('layoutWarning'),/第 2 行仅保留位置.*第 1 行经过局部重读/);
    await click('goPrint');
    await page.locator('#paperLines').fill('25');
    await page.locator('#paperLines').press('Tab');
    assert.match(await read('sheetInfo'),/第 2 行仅保留位置/);
    await click('linesDemo');
    await click('nextBar');
    const braille=await page.locator('#out').inputValue();
    for(const lang of ['fr','ru','ko','ja','en','zh-CN']){
      await page.locator('#language').selectOption(lang);
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal(await page.locator('#out').inputValue(),braille);
      const now=await read('now');
      assert.match(now,/2/);
      assert.match(now,/5/);
      if(['fr','ru','ko'].includes(lang))assert.doesNotMatch(now,/[\u4e00-\u9fff]/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Overflow in '+lang);
      console.log('LANG',lang,now.slice(0,105));
    }
    // The recognition stub already added a placeholder. Also simulate
    // an ordinary detected row with no events. Both gaps must be announced.
    await page.evaluate(()=>{
      const recognize=window.ScoreMultiScan.recognize;
      window.ScoreMultiScan.recognize=(...args)=>{
        const data=recognize(...args);
        const r=data.result;
        r.staves.push({...r.staves[0],retried:false},{...r.staves[0],retried:false});
        for (const n of r.notes) if(n.measure===2)n.staff=3;
        return data;
      };
    });
    await click('demo');
    assert.match(await read('layoutWarning'),/第 3 行未识别出音符/);
    await click('nextLine');
    await page.locator('#live').filter({hasText:/第 2、3 行未识别出音符.*第 4 行/}).waitFor({state:'attached',timeout:3000});
    await click('prevLine');
    await page.locator('#live').filter({hasText:/第 3、2 行未识别出音符.*第 1 行/}).waitFor({state:'attached',timeout:3000});
    await page.locator('#language').selectOption('en');
    await click('nextBar');
    await page.locator('#live').filter({hasText:/No notes detected on lines 2, 3.*Line 4/}).waitFor({state:'attached',timeout:3000});
    await click('next');
    await page.locator('#live').filter({hasText:'note 6'}).waitFor({state:'attached',timeout:3000});
    assert.doesNotMatch(await read('live'),/No notes detected/);
    for(const [lang,expected] of [
      ['fr',/Aucune note.*2, 3.*Ligne 4/],
      ['ja',/2、3行目の音符.*第4行/],
      ['ko',/2, 3번 줄.*4번째 줄/],
      ['ru',/2, 3.*Строка 4/]
    ]) {
      await page.locator('#language').selectOption(lang);
      await click('prevLine');
      await click('nextLine');
      await page.locator('#live').filter({hasText:expected}).waitFor({state:'attached',timeout:3000});
      assert.match(await read('now'),/4/);
    }
    console.log('Verified line and bar navigation across both kinds of empty staff in six languages');
    // Start without the synthetic missing-row hooks above.
    await page.goto(url+'?lang=zh-CN&check=bars');
    await page.locator('#demo').focus();
    await page.keyboard.press('Alt+Shift+M');
    assert.equal(await page.locator('#checkHeading:focus').count(),1);
    assert.match(await read('checkTime'),/合计 4，拍号容量 4/);
    assert.match(await read('checkLimit'),/图片可能漏读/);
    const markAll=async()=>{
      for(const id of ['pitch','rhythm','accidentals']) await page.locator('#check-'+id).check();
    };
    await markAll();
    await click('checkNext');
    assert.match(await read('now'),/第 2 小节/);
    assert.match(await read('barProgress'),/0\/3.*1\/2/);
    await click('prevBar');
    assert.match(await read('barProgress'),/3\/3.*1\/2/);
    await page.locator('#octave').selectOption('5');
    assert.match(await read('barProgress'),/0\/3.*0\/2/);
    await click('sustainDemo');
    await click('switchReading');
    assert.ok(await page.locator('#barCheck').isHidden());
    await click('switchReading');
    // Small, original fixtures. No actual student data or external requests.
    const lesson='<score-partwise><part-list><score-part id="P1"><part-name>Test</part-name></score-part></part-list>'+
      '<part id="P1"><measure number="10" text="10a"><attributes><divisions>2</divisions><key><fifths>1</fifths></key>'+
      '<time><beats>3</beats><beat-type>4</beat-type></time></attributes>'+
      '<note><pitch><step>F</step><alter>0</alter><octave>4</octave></pitch><duration>6</duration><tie type="start"/><type>half</type><dot/><accidental>natural</accidental></note></measure>'+
      '<measure number="11"><note><pitch><step>F</step><octave>4</octave></pitch><duration>2</duration><tie type="stop"/><type>quarter</type><notations><tied type="continue"/></notations></note>'+
      '<note><rest/><duration>2</duration><type>quarter</type></note>'+
      '<note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>2</duration><type>quarter</type></note></measure>'+
      '<measure number="12"/><measure number="13"><attributes><time><beats>2</beats><beat-type>4</beat-type></time></attributes>'+
      '<note><rest measure="yes"/><duration>4</duration></note></measure></part></score-partwise>';
    await page.locator('#file').setInputFiles({name:'lesson.musicxml',mimeType:'application/xml',buffer:Buffer.from(lesson)});
    await page.locator('#filename').filter({hasText:'lesson.musicxml'}).waitFor({timeout:5000});
    assert.match(await read('checkHeading'),/原谱编号 10a/);
    assert.match(await read('checkTime'),/3\/4.*合计 3/);
    assert.match(await read('checkLimit'),/未计入进度.*3/);
    assert.match(await read('checkNotes'),/还原F 4.*附点二分音符.*延至下一音.*谱面明示/);
    const beforeChecks=await page.locator('#out').inputValue();
    await page.locator('#checkDots summary').click();
    const firstCells=await read('barCells');
    assert.ok(firstCells.length>2 && beforeChecks.startsWith(firstCells));
    assert.match(await read('barCellPosition'),/第 1 方/);
    await click('checkAfter');
    assert.match(await read('barCellPosition'),/第 2 方/);
    await markAll();
    await click('checkNext');
    assert.match(await read('barCellPosition'),/第 1 方/);
    assert.notEqual(await read('barCells'),firstCells);
    assert.ok(beforeChecks.includes(await read('barCells')));
    assert.match(await read('checkNotes'),/续前音.*跨小节延音.*四分休止符.*升F 5.*按调号/);
    assert.doesNotMatch(await read('checkNotes'),/延至下一音/);
    await page.locator('#check-pitch').check();
    for(const lang of ['fr','ru','ko','ja','en','zh-CN']){
      await page.locator('#language').selectOption(lang);
      assert.ok(await page.locator('#check-pitch').isChecked());
      assert.equal(await page.locator('#out').inputValue(),beforeChecks);
      if(['fr','ru','en','ko'].includes(lang)) assert.doesNotMatch(await read('barCheck'),/[\u4e00-\u9fff]/);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),'Bar check overflow in '+lang);
    }
    await page.locator('#width').selectOption('40');
    assert.match(await read('barProgress'),/1\/3.*1\/3/);
    await click('checkNext');
    assert.match(await read('checkHeading'),/第 4 小节/);
    assert.match(await read('checkNotes'),/整小节休止符/);
    assert.match(await read('checkTime'),/2\/4.*合计 2/);
    await markAll();
    await click('checkNext');
    assert.match(await read('checkHeading'),/第 2 小节/);
    await markAll();
    assert.equal(await page.locator('#checkNext').getAttribute('aria-disabled'),'true');
    await page.locator('#fromBar').fill('2');
    await page.locator('#toBar').fill('2');
    await click('useRange');
    assert.match(await read('barProgress'),/0\/3.*0\/1/);
    assert.match(await read('checkNotes'),/跨小节延音/);
    assert.equal(await read('checkLimit'),'');
    console.log('Verified six-language teaching copy navigation, progress, reset, original numbering, meter, tied pitch, rest, empty measure and excerpt');
    assert.deepEqual(errors,[]);
    console.log('Verified both locales, onset groups, restored cursor, browser focus, notes and separate MusicXML downloads');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
