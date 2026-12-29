const {nvdaTest:test}=require('@guidepup/playwright');
const {expect}=require('@playwright/test');
const {pathToFileURL}=require('node:url');
test.use({nvdaStartOptions:{capture:true}});
test('read by keyboard with NVDA',async({page,nvda})=>{
  // Keep Windows NVDA running while the web app has no speech engine.
  await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  await page.goto(pathToFileURL(require('path').resolve('web/index.html')).href+'?lang=zh-CN');
  await page.bringToFront();
  await nvda.press('Control+Home');
  async function key(k) {
    const at=(await nvda.spokenPhraseLog()).length;
    await nvda.press(k,k==='Tab'?{capture:'initial'}:{capture:true});
    const id=await page.evaluate(()=>document.activeElement.id);
    const out=(await nvda.spokenPhraseLog()).slice(at).join(' ');
    console.log('NVDA',k,id,out.slice(0,260));
    return {id,out};
  }
  async function reach(id,max){
    for(let i=1;i<=max;i++) if((await key('Tab')).id===id)return;
    throw Error('Tab did not reach '+id);
  }
  await reach('linesDemo',3);
  const first=await key('Enter');
  await reach('nextLine',1);
  const second=await key('Enter'), third=await key('Enter');
  await reach('locate',8);
  const where=await key('Enter');
  await reach('textScore',9);
  const text=await key('Enter');
  await nvda.perform(nvda.keyboardCommands.moveToNextHeading);
  const six=await nvda.lastSpokenPhrase();
  console.log('NVDA HEADING',six);
  const goBack=await key('Tab');await key('Enter');
  await reach('readHere',18);
  const silent=await key('Enter');
  expect(six).toMatch(/第\s*6\s*小节/);
  expect(silent.out).toMatch(/第\s*5\s*小节.*四分音符/);
  expect(third.out).not.toMatch(/unavailable/i);
  expect(first.id).toBe('spot');
  expect(second.out).toMatch(/第\s*2\s*行.*第\s*3\s*小节/);
  expect(third.out).toMatch(/第\s*3\s*行.*第\s*5\s*小节/);
  expect(where.out).toMatch(/第\s*3\s*行.*第\s*5\s*小节/);
  expect(text.out).toContain('四分音符');
  expect(goBack.id).toBe('returnReader');
});