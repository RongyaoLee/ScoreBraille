// Cache only the static shell. No user file, blob, or feedback is stored.
const name = 'scorebraille-shell-0.3.11';
const files=['./','./index.html','./app.js?build=0311','./app.css?build=0311','./locale.js?build=0311','./engine-i18n.js','./omr.js','./reader.js','./bar-check.js?build=0311','./enhance.js','./multiscan.js','./hands.js','./model.js','./braille.js','./score.js',
  './icon-192.png','./icon-512.png','./manifest.webmanifest','./icon.svg'];
const paths=new Set(files.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  // A fresh CacheStorage name alone still allows the HTTP cache to return
  // yesterday's scripts alongside today's HTML. Reload the whole shell as
  // one batch, keeping the previous worker active if any fetch fails.
  const cache=await caches.open(name);
  await cache.addAll(Array.from(paths, url=>new Request(url,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys()) if (k.startsWith('scorebraille-shell-') && k!==name) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  url.searchParams.delete('lang');
  url.searchParams.delete('v');
  // The URL still selects a reader and demo in app.js. Both views use
  // the same static HTML, including when a bookmarked demo opens offline.
  url.searchParams.delete('reader');
  url.searchParams.delete('demo');
  if (event.request.method!=='GET' || !paths.has(url.href)) return;
  event.respondWith(caches.open(name).then(async cache=>await cache.match(url.href)||fetch(event.request)));
});
