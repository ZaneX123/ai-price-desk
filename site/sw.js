const cacheName = 'price-desk-v12';
const shell = ['./', './index.html', './style.css?v=10', './app.js?v=12', './manifest.webmanifest', './icon-192.png', './icon-512.png', './catalog.json',
  './guide.js?v=12', './plans.js?v=12',
  './assets/claude.png',
  './assets/codex.png',
  './assets/cursor.png',
  './assets/deepseek.png',
  './assets/doubao.png',
  './assets/gemini.png',
  './assets/google.png',
  './assets/grok.png',
  './assets/icons.svg',
  './assets/kimi.png',
  './assets/kiro.png',
  './assets/kling.png',
  './assets/midjourney.png',
  './assets/muse.png',
  './assets/notion.png',
  './assets/openai.png',
  './assets/perplexity.png',
  './assets/qwen.png',
  './assets/suno.png',
  './assets/trae.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('price-desk-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  const known = shell.some(path => new URL(path, self.registration.scope).href === request.url);
  if (!known && request.mode !== 'navigate') return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request, {cache:'no-cache'});
      if (!response.ok) throw new Error('页面不可用');
      await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch {
      const saved = await cache.match(request);
      if (saved && request.url.endsWith('/catalog.json')) {
        return new Response(saved.body, {headers:{'Content-Type':'application/json','X-Saved-Prices':'1'}});
      }
      return saved || (request.mode === 'navigate' && await cache.match('./index.html')) || Response.error();
    }
  })());
});

