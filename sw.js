// Opens instantly and works offline: files come from the cache, analysis data from the network when there is one.
// Never mixes old and new files after an update: the browser's own cache is always checked first.
// It also marks every answer as isolated, which is what lets the engine use several cores (GitHub Pages cannot do that itself).
const NAME = 'trainer-23', KEEP = 'engine-19', FILES = ['./', 'index.html', 'app.js', 'study.js', 'live.js', 'text.js', 'core.js', 'board.js', 'store.js', 'account.js', 'config.js', 'crypto.js', 'health.js', 'play.js', 'openings.js', 'endgame.js', 'endings.js', 'data/puzzles.json', 'data/openings.json', 'data/guides.json', 'data/middles.json', 'data/lines.json', 'data/endgames.json', 'vendor/chess.js', 'vendor/pieces.js', 'engine/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME && x !== KEEP).map(x => caches.delete(x)))).then(() => self.clients.claim())));
const isolated = r => { if (!r || !r.status || r.type === 'opaque') return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response([101, 204, 205, 304].includes(r.status) ? null : r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; const big = /engine\/stockfish-19\.wasm$/.test(u.pathname);
  const net = () => fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok && !big) { const c = r.clone(); caches.open(NAME).then(x => x.put(e.request, c)); } return r; });
  e.respondWith((/engine\/|fonts\/|vendor\//.test(u.pathname) ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true }))).then(isolated));
});
