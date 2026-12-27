// Cache only the static shell. No user file, blob, or feedback is stored.
const name = 'scorebraille-shell-0.1.0-1';
const files=['./','./index.html','./app.js','./app.css','./omr.js','./braille.js','./score.js',
  './icon-192.png','./icon-512.png','./manifest.webmanifest','./icon.svg'];
const paths=new Set(files.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(
  caches.open(name).then(c=>c.addAll(files)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const k of await caches.keys()) if (k.startsWith('scorebraille-shell-') && k!==name) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if (event.request.method!=='GET' || !paths.has(event.request.url)) return;
  event.respondWith(caches.open(name).then(async cache=>await cache.match(event.request)||fetch(event.request)));
});
