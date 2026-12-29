'use strict';
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const url=require('node:url').pathToFileURL(require('node:path').resolve('web/index.html')).href;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME});
 try{
 for(const blind of [false,true]){
 const page=await browser.newPage();
 await page.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));
 await page.goto(url+'?lang=zh-CN');
 const key=async k=>{await page.keyboard.press(k);return page.evaluate(()=>document.activeElement.id)};
 const route=async goal=>{let ids=[];for(let i=1;i<=90;i++){const id=await key('Tab');ids.push(id);if(id===goal)break}console.log('TAB',goal,ids.length,ids.join('>'));assert.equal(ids.at(-1),goal)};
 if(blind){await route('blind');await key('Enter');await key('Shift+Tab'); await key('Shift+Tab')}
 await route('linesDemo');console.log('DEMO FOCUS',await key('Enter'));
 await route('nextLine');
 for(let i=2;i<=3;i++){console.log('NEXT LINE FOCUS',await key('Enter'));await page.waitForTimeout(150);console.log('FEEDBACK',await page.locator('#live').textContent())}
 await route('readAll');console.log('NO VOICE',await key('Enter'));await page.waitForTimeout(150);
 console.log('STATUS',await page.evaluate(()=>[document.activeElement.id,document.getElementById('voiceNotice').textContent,document.getElementById('live').textContent]));
 await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
