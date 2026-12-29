const {voiceOverTest:test}=require('@guidepup/playwright');
const {expect}=require('@playwright/test');
test.use({voiceOverStartOptions:{capture:true}});
test('macOS VoiceOver on WebKit at phone width',async({page,voiceOver:v})=>{
  await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  await page.goto('http://127.0.0.1:8765/web/?lang=en&reader=notes&demo=lines');
  await page.locator('#stepNext').waitFor({timeout:6000});
  await page.bringToFront();
  const output=async label=>{
    const log=await v.spokenPhraseLog();
    console.log('VO',label,log.slice(-5).join(' ').slice(-460));return log.join(' ');
  };
  await v.navigateToWebContent();
  await output('web');
  await v.nextHeading();
  const h=await output('heading');
  for(let k=0;k<7;k++){
    if(/Next note/i.test(await v.lastSpokenPhrase()))break;
    await v.next();
    await output('nav');
  }
  const next=await v.lastSpokenPhrase();
  expect(next).toMatch(/Next note/i);
  for(const n of [2,3]){
    const at=(await v.spokenPhraseLog()).length;
    await v.act();
    await expect(page.locator('#simplePosition')).toContainText(new RegExp('note '+n,'i'),{timeout:3500});
    await expect.poll(async()=> (await v.spokenPhraseLog()).slice(at).join(' '),{timeout:6500}).toMatch(new RegExp('note '+n,'i'));
    await output('next '+n);
  }
  expect(h).toMatch(/Bar 1/i);
});