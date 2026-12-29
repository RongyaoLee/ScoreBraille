const {nvdaTest:test}=require('@guidepup/playwright');
const {expect}=require('@playwright/test');
const {pathToFileURL}=require('node:url');
test.use({nvdaStartOptions:{capture:true}});
test('read by keyboard with NVDA',async({page,nvda})=>{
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
  await reach('linesDemo',15);await key('Enter');
  await reach('nextLine',48);
  await key('Enter');await key('Enter');
  console.log('END',await page.locator('#now').innerText());
});