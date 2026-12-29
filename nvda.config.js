const {withGuidepup}=require('@guidepup/playwright');
module.exports=withGuidepup({timeout:200000, retries:0, projects:[{name:'chromium',use:{browserName:'chromium'}}]});