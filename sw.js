// Opens instantly and works offline: files come from the cache, analysis data from the network when there is one.
// Never mixes old and new files after an update: the browser's own cache is always checked first.
// It also marks every answer as isolated, which is what lets the engine use several cores (GitHub Pages cannot do that itself).
const NAME = 'trainer-26', KEEP = 'engine-19', PARTS = 12, FILES = ['./', 'index.html', 'app.js', 'study.js', 'live.js', 'text.js', 'core.js', 'board.js', 'store.js', 'account.js', 'config.js', 'crypto.js', 'health.js', 'moved.js', 'play.js', 'openings.js', 'endgame.js', 'endings.js', 'data/puzzles.json', 'data/openings.json', 'data/guides.json', 'data/middles.json', 'data/lines.json', 'data/endgames.json', 'vendor/chess.js', 'vendor/pieces.js', 'engine/stockfish-19-lite-single.js', 'engine/stockfish-19-lite-single.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== NAME && x !== KEEP).map(x => caches.delete(x)))).then(() => self.clients.claim())));
const isolated = r => { if (!r || !r.status || r.type === 'opaque') return r; const h = new Headers(r.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response([101, 204, 205, 304].includes(r.status) ? null : r.body, { status: r.status, statusText: r.statusText, headers: h }); };
// the full engine is kept in the parts it came in (live.js). Here they become one file again, one part in memory at a time.
async function whole(url) {
  const c = await caches.open(KEEP), old = await c.match(url); if (old) return old; const there = new Set((await c.keys()).map(r => r.url)), l = Array.from({ length: PARTS }, (_, i) => `${url}?part=${i}`); if (!l.every(k => there.has(k))) return null;
  let i = 0; return new Response(new ReadableStream({ async pull(s) { if (i === PARTS) return s.close(); s.enqueue(new Uint8Array(await (await c.match(l[i++])).arrayBuffer())); } }, { highWaterMark: 0 }), { headers: { 'Content-Type': 'application/wasm' } });
}
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return; const full = /engine\/stockfish-19\.wasm$/.test(u.pathname), big = full || /engine\/stockfish-19\.part\d+$/.test(u.pathname);
  const net = () => fetch(e.request, { cache: big ? 'no-store' : 'no-cache' }).then(r => { if (r.ok && !big) { const c = r.clone(); caches.open(NAME).then(x => x.put(e.request, c)); } return r; });
  e.respondWith((full ? whole(u.origin + u.pathname).catch(() => null).then(r => r || net()) : big ? net() : /engine\/|fonts\/|vendor\//.test(u.pathname) ? caches.match(e.request).then(r => r || net()) : net().catch(() => caches.match(e.request, { ignoreSearch: true }))).then(isolated));
});
