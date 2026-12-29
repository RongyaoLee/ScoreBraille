const {voiceOverTest:test}=require('@guidepup/playwright');
const {expect}=require('@playwright/test');

test.use({voiceOverStartOptions:{capture:true}});
test('macOS VoiceOver speaks two new notes without moving off Next note',async({page,voiceOver:vo})=>{
  // Real macOS VoiceOver over WebKit. The viewport is phone-sized, the
  // gesture system is not iOS. No app speech or simulated live region.
  await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  await page.goto('http://127.0.0.1:8765/?lang=en&reader=1&demo=lines');
  await page.getByRole('button',{name:'Practice from this note',exact:true}).click();
  await expect(page.locator('#stepNext')).toBeVisible();
  await page.bringToFront();
  const report=async label=>{
    const log=await vo.spokenPhraseLog();
    console.log('VoiceOver',label,log.slice(-4).join(' ').slice(-450));
    return log.join(' ');
  };
  await vo.navigateToWebContent();
  await vo.nextHeading();
  const heading=await report('heading');
  for(let i=0;i<9;i++){
    if(/Next note/i.test(await vo.lastSpokenPhrase())) break;
    await vo.next();
    await report('focus');
  }
  expect(await vo.lastSpokenPhrase()).toMatch(/Next note/i);
  for(const n of [2,3]){
    const start=(await vo.spokenPhraseLog()).length;
    await vo.act();
    const expected=new RegExp('note '+n+' of 4','i');
    await expect(page.locator('#simplePosition')).toContainText(expected,{timeout:4500});
    const spoken=async()=> (await vo.spokenPhraseLog()).slice(start).join(' ');
    await expect.poll(spoken,{timeout:8000}).toMatch(expected);
    await report('note '+n);
  }
  expect(heading).toMatch(/Bar 1/i);
});
