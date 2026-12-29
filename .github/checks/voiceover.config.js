const {withGuidepup}=require('@guidepup/playwright');
module.exports=withGuidepup({
  timeout:180000,
  retries:0,
  webServer:{cwd:require('node:path').resolve(__dirname,'../..'),command:'python3 -m http.server 8765 --bind 127.0.0.1 --directory web',port:8765},
  projects:[{name:'webkit',use:{browserName:'webkit',viewport:{width:390,height:844}}}]
});
