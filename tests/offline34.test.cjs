const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function worker(fail=false) {
  const scope='https://example.test/ScoreBraille/web/';
  const events={}, requests=[], removed=[];
  const state={scope,requests,removed,waiting:true};
  const self={registration:{scope},addEventListener:(name,hook)=>{events[name]=hook;},
    skipWaiting(){state.waiting=false;},clients:{claim(){state.claimed=true;}}};
  const cache={
    async addAll(batch) {
      requests.push(...batch);
      if(fail) throw new Error('missing script');
    },
    async match(url){return requests.find(r=>r.url===url)?.url;}
  };
  const caches={open:async name=>{state.name=name;return cache;},
    keys:async()=>[state.name,'scorebraille-shell-old','other-app'],
    delete:async name=>removed.push(name)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/sw.js'),'utf8'), {self,caches,URL,Request});
  state.trigger=(name,request)=>{
    let result;
    const record=p=>{result=p;};
    events[name]({request,waitUntil:record,respondWith:record});
    return result;
  };
  return state;
}

test('offline upgrade reloads every script and stylesheet and leaves unrelated files alone',async()=>{
  const sw=worker();
  await sw.trigger('install');
  assert.equal(sw.waiting,false);
  assert.ok(sw.requests.every(r=>r.cache==='reload' && r.url.startsWith(sw.scope)));
  const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
  for(const [,file] of html.matchAll(/(?:src|href)="([^"]+\.(?:css|js))"/g))
    assert.ok(sw.requests.some(r=>r.url===sw.scope+file),file);
  await sw.trigger('activate');
  assert.deepEqual(sw.removed,['scorebraille-shell-old']);
  assert.ok(sw.claimed);
  assert.equal(await sw.trigger('fetch',new Request(sw.scope+'?lang=en&v=0.3.4')),sw.scope);
  for(const url of ['local.musicxml','app.js?private=1','../app.js'])
    assert.equal(sw.trigger('fetch',new Request(sw.scope+url)),undefined);
  assert.equal(sw.trigger('fetch',new Request(sw.scope,{method:'POST'})),undefined);
});

test('an incomplete update never replaces the active offline app',async()=>{
  const sw=worker(true);
  await assert.rejects(sw.trigger('install'),/missing script/);
  assert.ok(sw.waiting);
  assert.deepEqual(sw.removed,[]);
});
