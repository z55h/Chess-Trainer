// The accounts server as it is, on a database in memory, with a stand-in for GitHub. For tests only.
import http from 'node:http'; import { DatabaseSync } from 'node:sqlite'; import { webcrypto as W } from 'node:crypto'; import worker from '../server/worker.js';
export const ORIGIN = 'https://oneblunder.github.io', OLD = 'https://z55h.github.io', text = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)), b64 = x => Buffer.from(x).toString('base64url');
export async function server(more = {}) {
  const db = new DatabaseSync(':memory:'), run = (q, a = []) => db.prepare(q).all(...(a.length ? [Object.fromEntries(a.map((v, i) => ['?' + (i + 1), v]))] : [])), stmt = (q, a) => ({ q, a, bind: (...x) => stmt(q, x), first: async () => run(q, a)[0] ?? null, all: async () => ({ results: run(q, a) }), run: async () => { run(q, a); } });
  const env = { ORIGIN, RPID: 'oneblunder.github.io', OLD_ORIGIN: OLD, REPO: 'z55h/Chess-Trainer', PAUSE: 0, DB: { prepare: q => stmt(q), batch: async l => { db.exec('BEGIN'); try { const r = l.map(s => run(s.q, s.a)); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } } }, ...more };
  const call = (method, path, body, headers = {}) => worker.fetch(new Request('https://server' + path, { method, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: ORIGIN, ...headers } }), env);
  return { env, run, call, direct: q => worker.fetch(q, env), timer: () => worker.scheduled({}, env) };
}
// what GitHub signs for the update. Returns the note and the answer to "which keys does GitHub use?"
const keys = await W.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
export const jwks = { keys: [{ ...await W.subtle.exportKey('jwk', keys.publicKey), kid: 'test' }] };
export async function pass(change = {}) { const s = `${b64(text({ alg: 'RS256', kid: 'test' }))}.${b64(text({ iss: 'https://token.actions.githubusercontent.com', aud: ORIGIN, exp: 4e9, repository: 'z55h/Chess-Trainer', ref: 'refs/heads/main', ...change }))}`; return `${s}.${b64(await W.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, text(s)))}`; }
// the same over the network, for the update script
export const listen = s => new Promise(ok => { const h = http.createServer(async (q, r) => { const c = []; for await (const x of q) c.push(x); const a = await s.call(q.method, q.url, c.length ? Buffer.concat(c).toString() : null, q.headers.authorization ? { authorization: q.headers.authorization } : {}); r.writeHead(a.status); r.end(await a.text()); }).listen(0, () => ok({ url: `http://localhost:${h.address().port}`, close: () => h.close() })); });
