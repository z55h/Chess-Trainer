// Never mixes old and new files after an update: the browser's own cache is always checked first.
// Opens instantly and works offline: files come from the cache, analysis data from the network when there is one.
const NAME = 'trainer-10', FILES = ['./', 'index.html', 'app.js', 'text.js', 'core.js', 'board.js', 'store.js', 'crypto.js', 'data/puzzles.json', 'vendor/chess.js', 'vendor/pieces.js', 'engine/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const net = () => fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(NAME).then(x => x.put(e.request, c)); } return r; });
  e.respondWith(/engine\/|fonts\/|vendor\//.test(u.pathname) ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true })));
});
