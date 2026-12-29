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
  await reach('nextBar',5);
  const end=await key('Enter');
  await reach('locate',3);
  const where=await key('Enter');
  const position=await page.locator('h3:focus').textContent();
  console.log('POSITION HEADING ALONE',position);
  await reach('simpleHere',10);
  const compact=await key('Enter');
  await reach('barForward',1);
  const edge=await key('Enter');
  await reach('barBack',2);
  const fifth=await key('Enter');
  await reach('barForward',1);
  const sixth=await key('Enter');
  expect(compact.out).not.toMatch(/ideographic period/i);
  expect(first.id).toBe('spot');
  expect(second.out).toMatch(/第\s*2\s*行.*第\s*3\s*小节/);
  expect(third.out).toMatch(/第\s*3\s*行.*第\s*5\s*小节/);
  expect(end.out).toMatch(/第\s*6\s*小节/);
  expect(end.out).not.toMatch(/unavailable/i);
  expect(where.out).toMatch(/第\s*6\s*小节/);
  expect(position).toMatch(/第\s*3\s*行.*第\s*6\s*小节/);
  expect(position).not.toMatch(/第\s*5\s*小节/);
  expect(compact.id).toBe('simplePosition');
  expect(compact.out).toMatch(/第\s*6\s*小节.*四分音符/);
  expect(edge.out).toContain('末尾');
  expect(fifth.out).toMatch(/第\s*5\s*小节/);
  expect(sixth.out).toMatch(/第\s*6\s*小节/);
});
