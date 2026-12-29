'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('offline reader links use only the cached shell, with no new score cache keys',async()=>{
  const scope='https://example.org/ScoreBraille/web/';
  const listeners={};
  const self={registration:{scope},addEventListener:(name,fn)=>{listeners[name]=fn;}};
  const caches={open:async()=>({match:async key=>key})};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/sw.js'),'utf8'),{self,caches,URL});
  function route(path,method='GET'){
    let response;
    listeners.fetch({request:{url:new URL(path,scope).href,method},respondWith:promise=>{response=promise;}});
    return response;
  }
  const page=fs.readFileSync(require.resolve('../web/index.html'),'utf8');
  const refs=Array.from(page.matchAll(/(?:src|href)="([^"]+\.(?:js|css)(?:\?[^"]+)?)"/g),m=>m[1]);
  assert.ok(refs.includes('app.js?build=0311') && refs.includes('app.css?build=0311'));
  for(const ref of refs) assert.equal(await route(ref),scope+ref);
  assert.equal(await route('?reader=1&demo=lines&lang=zh-CN&v=0.3.11'),scope);
  assert.equal(await route('index.html?lang=ko&reader=1'),scope+'index.html');
  assert.equal(await route('?lang=zh-CN&reader=notes&demo=lines&v=0.3.11'),scope);
  for(const path of ['private.musicxml','?score=private&reader=1','https://other.example/?reader=1']){
    assert.equal(route(path),undefined);
  }
  assert.equal(route('?reader=1','POST'),undefined);
});
