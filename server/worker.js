// Accounts for One Blunder: passkeys to get in, and boxes that only their owner can open.
// What arrives here is already sealed on the person's device. This server checks who someone is and hands them their own boxes, nothing more.
const enc = new TextEncoder(), dec = new TextDecoder(), now = () => Math.floor(Date.now() / 1000), DAY = 86400;
const b64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => { if (typeof s !== 'string' || s.length > 8000 || !/^[\w-]*$/.test(s)) throw new Bad(400, 'text'); return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); };
const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? enc.encode(b) : b)), random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
const same = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
class Bad extends Error { constructor(status, why) { super(why); this.status = status; } }
const need = (ok, status, why) => { if (!ok) throw new Bad(status, why); };
const LIMIT = { box: 1400000, total: 16000000, boxes: 900, session: 180 * DAY, users: 300 }, NAME = /^[\w-]{1,48}(\/[\w-]{1,48})?$/, WHO = /^[\w-]{2,30}$/, SPEEDS = ['all', 'bullet', 'blitz', 'rapid', 'classical', 'daily'];

// No e-mail, no password and nothing readable about anyone's results: only passkeys and sealed boxes. Made on first use.
const TABLES = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `INSERT OR IGNORE INTO meta VALUES ('salt', lower(hex(randomblob(16))))`,
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, made INTEGER NOT NULL, rid TEXT UNIQUE NOT NULL, rauth TEXT NOT NULL, rwrap TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS keys (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, spki TEXT NOT NULL, alg INTEGER NOT NULL, count INTEGER NOT NULL, wrap TEXT, made INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS keys_user ON keys(user)`,
  `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, exp INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user)`,
  `CREATE TABLE IF NOT EXISTS boxes (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, at INTEGER NOT NULL, size INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user, name))`,
  `CREATE TABLE IF NOT EXISTS autos (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, cc TEXT, li TEXT, speed TEXT NOT NULL, pub TEXT NOT NULL, state TEXT, PRIMARY KEY (user, id))`,
  `CREATE TABLE IF NOT EXISTS challenges (c TEXT PRIMARY KEY, exp INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS health (day INTEGER NOT NULL, what TEXT NOT NULL, why TEXT NOT NULL, phone INTEGER NOT NULL, n INTEGER NOT NULL, ms INTEGER NOT NULL, PRIMARY KEY (day, what, why, phone))`,
  `CREATE TABLE IF NOT EXISTS hits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)`,
];

async function limit(env, who, most, secs) {                       // so many times in so many seconds
  const t = now(), r = await env.DB.prepare('INSERT INTO hits VALUES (?1, 1, ?2) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN exp < ?3 THEN 1 ELSE n + 1 END, exp = CASE WHEN exp < ?3 THEN ?2 ELSE exp END RETURNING n').bind(who, t + secs, t).first(); need(r.n <= most, 429, 'slow down');
}
async function visitor(req, env) { const s = await env.DB.prepare("SELECT v FROM meta WHERE k = 'salt'").first(); return b64((await sha(s.v + (req.headers.get('cf-connecting-ip') || 'local'))).slice(0, 12)); }      // addresses are never stored as they are
// what the browser signed: right kind, a challenge we gave out and have not seen used, from our own site
async function client(env, text, kind) {
  let c; try { c = JSON.parse(dec.decode(text)); } catch { throw new Bad(400, 'client'); } need(c.type === kind && c.origin === env.ORIGIN && c.crossOrigin !== true, 403, 'origin');
  const r = await env.DB.prepare('DELETE FROM challenges WHERE c = ?1 AND exp > ?2 RETURNING c').bind(String(c.challenge), now()).first(); need(r, 403, 'challenge');
}
async function device(env, a) { need(a.length >= 37 && same(a.slice(0, 32), await sha(env.RPID)), 403, 'site'); need((a[32] & 5) === 5, 403, 'person'); return new DataView(a.buffer, a.byteOffset).getUint32(33); }      // present, and checked by face, finger or PIN
const KIND = { '-7': [{ name: 'ECDSA', namedCurve: 'P-256' }, { name: 'ECDSA', hash: 'SHA-256' }], '-257': [{ name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, { name: 'RSASSA-PKCS1-v1_5' }] };
const opened = (spki, alg) => crypto.subtle.importKey('spki', spki, KIND[alg][0], false, ['verify']).catch(() => { throw new Bad(400, 'key'); });
function plain(der) {                                              // a DER signature as the 64 plain bytes WebCrypto wants
  need(der[0] === 0x30 && der[2] === 2, 403, 'signature'); const n = der[3], r = der.slice(4, 4 + n), m = der[5 + n], s = der.slice(6 + n, 6 + n + m), out = new Uint8Array(64); for (const [x, at] of [[r, 32], [s, 64]]) { const y = x[0] === 0 ? x.slice(1) : x; need(y.length <= 32, 403, 'signature'); out.set(y, at - y.length); } return out;
}
async function session(env, user) { const t = random(32); await env.DB.prepare('INSERT INTO sessions VALUES (?1, ?2, ?3)').bind(b64(await sha(t)), user, now() + LIMIT.session).run(); return t; }
async function who(req, env) { const t = /^Bearer ([\w-]{43})$/.exec(req.headers.get('authorization') || '')?.[1]; need(t, 401, 'sign in'); const r = await env.DB.prepare('SELECT user FROM sessions WHERE id = ?1 AND exp > ?2').bind(b64(await sha(t)), now()).first(); need(r, 401, 'sign in'); return r.user; }
const short = (s, n = 600) => { need(typeof s === 'string' && s.length > 0 && s.length <= n && /^[\w-]+(\.[\w-]+)*$/.test(s), 400, 'text'); return s; };
async function newKey(env, q) {                                    // a passkey someone just made
  need(KIND[q.alg], 400, 'alg'); await client(env, un64(q.client), 'webauthn.create'); const count = await device(env, un64(q.data)), spki = un64(q.spki); await opened(spki, q.alg); const a = un64(q.data), n = (a[53] << 8) | a[54]; need((a[32] & 64) && b64(a.slice(55, 55 + n)) === q.id, 400, 'id'); return [short(q.id, 1400), q.spki, q.alg, count, q.wrap ? short(q.wrap) : null, now()];
}

// what the site may count, and how a failure may be named. Nothing else gets in, so nothing personal can.
const WHAT = ['load', 'player', 'import', 'analysis', 'game', 'engine', 'download', 'open', 'read', 'paste', 'save', 'store', 'account', 'page'], WHY = /^(ok|busy|gone|net|engine|download|timeout|full|answer|bug|memory|unreadable|elsewhere|http-\d{3}|[a-z]{2,12}\.js:\d{1,5}:\d{1,6})$/, KEPT = 90;
const note = (env, day, x) => env.DB.prepare('INSERT INTO health VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(day, what, why, phone) DO UPDATE SET n = n + ?5, ms = ms + ?6').bind(day, x.what, x.why, x.phone ? 1 : 0, x.n, x.ms);
// starts the update on GitHub. Its own timer can be many hours late, so this server's timer does it, or a person who asks.
async function wake(env) {
  const r = await fetch(`https://api.github.com/repos/${env.REPO}/actions/workflows/update.yml/dispatches`, { method: 'POST', headers: { authorization: 'Bearer ' + env.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'one-mistake' }, body: JSON.stringify({ ref: 'main' }) }).catch(() => null); need(r?.ok, 502, r ? 'http-' + r.status : 'net');
}
const ROUTES = {
  async 'POST /health'(req, env) {
    need([env.ORIGIN, env.OLD_ORIGIN].includes(req.headers.get('origin') || ''), 403, 'origin'); await limit(env, 'h' + await visitor(req, env), 120, 3600); const text = await req.text(); need(text.length < 8000, 413, 'big'); const l = JSON.parse(text), day = Math.floor(now() / DAY), whole = (x, most) => Number.isSafeInteger(x) && x >= 0 && x <= most;
    need(Array.isArray(l) && l.length > 0 && l.length <= 40 && l.every(x => x && WHAT.includes(x.what) && typeof x.why === 'string' && WHY.test(x.why) && whole(x.n, 10000) && x.n > 0 && whole(x.ms, 1e9)), 400, 'health'); need((await env.DB.prepare('SELECT count(*) n FROM health WHERE day = ?1').bind(day).first()).n < 1000, 503, 'full');
    await env.DB.batch([env.DB.prepare('DELETE FROM health WHERE day < ?1').bind(day - KEPT), ...l.map(x => note(env, day, x))]); return {};
  },
  async 'POST /begin'(req, env) { await limit(env, 'b' + await visitor(req, env), 60, 600); const c = random(32), t = now(); await env.DB.batch([env.DB.prepare('DELETE FROM challenges WHERE exp < ?1').bind(t), env.DB.prepare('DELETE FROM hits WHERE exp < ?1').bind(t), env.DB.prepare('DELETE FROM sessions WHERE exp < ?1').bind(t), env.DB.prepare('INSERT INTO challenges VALUES (?1, ?2)').bind(c, t + 300)]); return { challenge: c, rp: env.RPID }; },
  async 'POST /register'(req, env) {
    await limit(env, 'r' + await visitor(req, env), 8, DAY); const q = await req.json(), k = await newKey(env, q), user = short(q.user, 22); need((await env.DB.prepare('SELECT count(*) n FROM users').first()).n < LIMIT.users, 503, 'full');
    try { await env.DB.batch([env.DB.prepare('INSERT INTO users VALUES (?1, ?2, ?3, ?4, ?5)').bind(user, now(), short(q.rid, 43), b64(await sha(short(q.rauth, 43))), short(q.rwrap)), env.DB.prepare('INSERT INTO keys VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(k[0], user, ...k.slice(1))]); } catch { throw new Bad(409, 'taken'); } return { token: await session(env, user), user };
  },
  async 'POST /login'(req, env) {
    await limit(env, 'l' + await visitor(req, env), 40, 600); const q = await req.json(), k = await env.DB.prepare('SELECT * FROM keys WHERE id = ?1').bind(short(q.id, 1400)).first(); need(k, 404, 'unknown'); const text = un64(q.client), data = un64(q.data); await client(env, text, 'webauthn.get'); const count = await device(env, data);
    const signed = new Uint8Array([...data, ...await sha(text)]), sig = un64(q.sig), ok = await crypto.subtle.verify(KIND[k.alg][1], await opened(un64(k.spki), k.alg), k.alg === -7 ? plain(sig) : sig, signed); need(ok, 403, 'signature'); need(!(count > 0 && count <= k.count), 403, 'copied key');
    await env.DB.prepare('UPDATE keys SET count = ?2 WHERE id = ?1').bind(k.id, count).run(); return { token: await session(env, k.user), user: k.user, wrap: k.wrap };
  },
  async 'POST /recover'(req, env) { await limit(env, 'c' + await visitor(req, env), 10, 3600); const q = await req.json(), u = await env.DB.prepare('SELECT * FROM users WHERE rid = ?1').bind(short(q.rid, 43)).first(), a = b64(await sha(short(q.rauth, 43))); need(u && same(enc.encode(u.rauth), enc.encode(a)), 403, 'code'); return { token: await session(env, u.id), user: u.id, wrap: u.rwrap }; },
  async 'POST /key'(req, env, u) { need((await env.DB.prepare('SELECT count(*) n FROM keys WHERE user = ?1').bind(u).first()).n < 10, 409, 'many'); const k = await newKey(env, await req.json()); try { await env.DB.prepare('INSERT INTO keys VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(k[0], u, ...k.slice(1)).run(); } catch { throw new Bad(409, 'taken'); } return {}; },
  async 'POST /wrap'(req, env, u) { const q = await req.json(); await env.DB.prepare('UPDATE keys SET wrap = ?3 WHERE id = ?1 AND user = ?2 AND wrap IS NULL').bind(short(q.id, 1400), u, short(q.wrap)).run(); return {}; },
  async 'POST /code'(req, env, u) { const q = await req.json(); try { await env.DB.prepare('UPDATE users SET rid = ?2, rauth = ?3, rwrap = ?4 WHERE id = ?1').bind(u, short(q.rid, 43), b64(await sha(short(q.rauth, 43))), short(q.rwrap)).run(); } catch { throw new Bad(409, 'taken'); } return {}; },
  async 'POST /logout'(req, env, u) { await env.DB.prepare('DELETE FROM sessions WHERE id = ?1').bind(b64(await sha(req.headers.get('authorization').slice(7)))).run(); return {}; },
  async 'DELETE /me'(req, env, u) { await env.DB.batch(['boxes', 'autos', 'keys', 'sessions'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE user = ?1`).bind(u)).concat(env.DB.prepare('DELETE FROM users WHERE id = ?1').bind(u))); return {}; },
  async 'GET /boxes'(req, env, u) { return { boxes: (await env.DB.prepare('SELECT name, at, size FROM boxes WHERE user = ?1').bind(u).all()).results }; },
  async 'GET /box'(req, env, u, url) { const r = await env.DB.prepare('SELECT data FROM boxes WHERE user = ?1 AND name = ?2').bind(u, url.searchParams.get('name') || '').first(); need(r, 404, 'none'); return new Response(r.data); },
  async 'PUT /box'(req, env, u, url) { return keep(env, u, url.searchParams.get('name') || '', await req.text(), url.searchParams.get('was')); },
  async 'DELETE /box'(req, env, u, url) { await env.DB.prepare('DELETE FROM boxes WHERE user = ?1 AND name = ?2').bind(u, url.searchParams.get('name') || '').run(); return {}; },
  async 'GET /auto'(req, env, u) { return { autos: (await env.DB.prepare("SELECT id, json_extract(state, '$.updated') updated FROM autos WHERE user = ?1").bind(u).all()).results, now: !!env.GITHUB_TOKEN }; },
  async 'POST /update'(req, env, u) { need(env.GITHUB_TOKEN, 503, 'not set up'); need(await env.DB.prepare('SELECT 1 FROM autos WHERE user = ?1').bind(u).first(), 409, 'off'); await limit(env, 'u' + u, 1, 1800); await limit(env, 'update', 12, 3600); await wake(env); return {}; },
  async 'PUT /auto'(req, env, u) {                                // the 12-hour update needs the chess names and a key to seal with. Nothing else.
    const q = await req.json(); need((q.cc || q.li) && [q.cc, q.li].every(x => !x || WHO.test(x)) && SPEEDS.includes(q.speed) && /^[\w-]{80,100}$/.test(q.pub), 400, 'auto'); need((await env.DB.prepare('SELECT count(*) n FROM autos WHERE user = ?1 AND id <> ?2').bind(u, short(q.id, 24)).first()).n < 3, 409, 'many');
    await env.DB.prepare('INSERT INTO autos VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL) ON CONFLICT(user, id) DO UPDATE SET cc = ?3, li = ?4, speed = ?5, pub = ?6').bind(u, q.id, q.cc || null, q.li || null, q.speed, q.pub).run(); return {};
  },
  async 'DELETE /auto'(req, env, u, url) { await env.DB.prepare('DELETE FROM autos WHERE user = ?1 AND id = ?2').bind(u, url.searchParams.get('id') || '').run(); return {}; },
  // only for the update that runs on GitHub, which proves itself with GitHub's own signature
  async 'GET /health'(req, env) { await robot(req, env); return { rows: (await env.DB.prepare('SELECT what, why, phone, sum(n) n, sum(ms) ms FROM health WHERE day > ?1 GROUP BY what, why, phone').bind(Math.floor(now() / DAY) - 7).all()).results }; },
  async 'GET /jobs'(req, env) { await robot(req, env); return { jobs: (await env.DB.prepare('SELECT * FROM autos ORDER BY state IS NOT NULL, user').all()).results }; },
  async 'PUT /job'(req, env, u, url) { await robot(req, env); const g = k => url.searchParams.get(k) || '', job = await env.DB.prepare('SELECT 1 FROM autos WHERE user = ?1 AND id = ?2').bind(g('user'), g('id')).first(); need(job, 404, 'gone'); if (g('part')) return keep(env, g('user'), `${g('id')}/s-${g('part')}`, await req.text()); const s = await req.text(); need(s.length < 200000, 413, 'big'); await env.DB.prepare('UPDATE autos SET state = ?3 WHERE user = ?1 AND id = ?2').bind(g('user'), g('id'), s).run(); return {}; },
};
const OPEN = ['POST /begin', 'POST /register', 'POST /login', 'POST /recover', 'GET /jobs', 'PUT /job', 'POST /health', 'GET /health'];
// what a page at the old address may still do: save what is on that device, make a recovery code, and leave
const LEAVING = ['GET /boxes', 'GET /box', 'PUT /box', 'DELETE /box', 'POST /code', 'POST /logout', 'POST /health'];
// was: the version this device last saw. If another device wrote since, nothing is overwritten and this one looks again first.
async function keep(env, u, name, data, was = null) {
  need(NAME.test(name), 400, 'name'); need(data.length > 0 && data.length <= LIMIT.box, 413, 'big'); need(/^[\w-]+$/.test(data), 400, 'data'); const r = await env.DB.prepare('SELECT count(*) n, coalesce(sum(size), 0) s FROM boxes WHERE user = ?1 AND name <> ?2').bind(u, name).first(); need(r.n < LIMIT.boxes && r.s + data.length <= LIMIT.total, 413, 'full');
  const at = Date.now(), done = await env.DB.prepare('INSERT INTO boxes VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user, name) DO UPDATE SET at = ?3, size = ?4, data = ?5 WHERE ?6 IS NULL OR at = ?6 RETURNING at').bind(u, name, at, data.length, data, was == null ? null : +was).first(); need(done, 409, 'changed'); return { at };
}
let jwks; async function robot(req, env) {
  const [h, p, s] = (/^Bearer (.+)$/.exec(req.headers.get('authorization') || '')?.[1] || '').split('.'); need(s, 401, 'token'); let head, body; try { head = JSON.parse(dec.decode(un64(h))); body = JSON.parse(dec.decode(un64(p))); } catch { throw new Bad(401, 'token'); }
  const ISS = 'https://token.actions.githubusercontent.com'; need(head.alg === 'RS256' && body.iss === ISS && (body.aud === env.ORIGIN || (env.OLD_ORIGIN && body.aud === env.OLD_ORIGIN)) && body.exp > now() && body.repository === env.REPO && body.ref === 'refs/heads/main', 403, 'token');
  if (!jwks?.keys.some(k => k.kid === head.kid)) jwks = await (await fetch(ISS + '/.well-known/jwks')).json(); const k = jwks.keys.find(k => k.kid === head.kid); need(k, 403, 'token');
  const key = await crypto.subtle.importKey('jwk', { kty: k.kty, n: k.n, e: k.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']); need(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, un64(s), enc.encode(`${h}.${p}`)), 403, 'token');
}

const ready = async (env, go) => { try { return await go(); } catch (e) { if (!/no such table/.test(e.message)) throw e; await env.DB.batch(TABLES.map(t => env.DB.prepare(t))); return go(); } };
export default {
  // at the times in wrangler.jsonc. Whether it worked is counted with everything else, so the next report shows it.
  async scheduled(event, env) {
    if (!env.GITHUB_TOKEN) return; let why = 'ok'; for (let i = 0; i < 3; i++) { why = await wake(env).then(() => 'ok', e => e.message); if (why === 'ok') break; await new Promise(f => setTimeout(f, env.PAUSE ?? 10000)); }
    await ready(env, () => note(env, Math.floor(now() / DAY), { what: 'update', why, n: 1, ms: 0 }).run());
  },
  async fetch(req, env) {
    const url = new URL(req.url), old = !!env.OLD_ORIGIN && req.headers.get('origin') === env.OLD_ORIGIN, may = !old || LEAVING.includes(`${req.method === 'OPTIONS' ? req.headers.get('access-control-request-method') : req.method} ${url.pathname}`);
    const cors = { 'access-control-allow-origin': old && may ? env.OLD_ORIGIN : env.ORIGIN, 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400', vary: 'Origin', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (body, status = 200, type = 'application/json') => new Response(body, { status, headers: { ...cors, 'content-type': type } });
    try {
      need(may, 403, 'moved'); const name = `${req.method} ${url.pathname}`, run = Object.hasOwn(ROUTES, name) && ROUTES[name]; need(run, 404, 'nothing here'); need(+(req.headers.get('content-length') || 0) <= LIMIT.box, 413, 'big');
      const go = async () => run(req, env, OPEN.includes(name) ? null : await who(req, env), url), out = await ready(env, go);
      return out instanceof Response ? reply(out.body, 200, 'text/plain') : reply(JSON.stringify(out));
    } catch (e) { const s = e instanceof Bad ? e.status : e instanceof SyntaxError ? 400 : 500; if (s === 500) console.error(e.message); return reply(JSON.stringify({ error: s === 500 ? 'try again' : e.message }), s); }
  },
};
