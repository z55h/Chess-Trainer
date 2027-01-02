import test from 'node:test'; import assert from 'node:assert/strict'; import { webcrypto as W, createHash, sign, generateKeyPairSync, randomBytes } from 'node:crypto'; import { server, pass, jwks, ORIGIN, OLD, b64, text } from './server.mjs';
const real = fetch; let github = () => new Response(null, { status: 204 }), asked = []; globalThis.fetch = async (u, o) => (String(u).includes('jwks') ? Response.json(jwks) : String(u).includes('api.github.com') ? (asked.push([String(u), o]), github()) : real(u, o));
const sha = x => createHash('sha256').update(x).digest(), bearer = t => ({ authorization: 'Bearer ' + t });
// a passkey, made the way a browser makes one
function device() {
  const k = generateKeyPairSync('ec', { namedCurve: 'P-256' }), id = randomBytes(16); let n = 0;
  const data = first => Buffer.concat([sha('oneblunder.github.io'), Buffer.from([first ? 0x45 : 5]), (() => { const c = Buffer.alloc(4); c.writeUInt32BE(++n); return c; })(), ...(first ? [Buffer.alloc(16), Buffer.from([0, 16]), id] : [])]), client = (type, challenge, origin = ORIGIN) => text({ type, challenge, origin });
  return {
    async register(s, origin) { const { challenge } = await (await s.call('POST', '/begin', {})).json(); return s.call('POST', '/register', { user: b64(randomBytes(16)), id: b64(id), client: b64(client('webauthn.create', challenge, origin)), data: b64(data(true)), spki: b64(k.publicKey.export({ type: 'spki', format: 'der' })), alg: -7, rid: b64(randomBytes(16)), rauth: b64(randomBytes(32)), rwrap: 'box' }); },
    async login(s, key = k.privateKey) { const { challenge } = await (await s.call('POST', '/begin', {})).json(), c = client('webauthn.get', challenge), d = data(false); return s.call('POST', '/login', { id: b64(id), client: b64(c), data: b64(d), sig: b64(sign('sha256', Buffer.concat([d, sha(c)]), key)) }); },
  };
}
const person = async s => (await (await device().register(s)).json()).token;

test('a passkey makes an account and opens it again', async () => {
  const s = await server(), d = device(); assert.equal((await d.register(s)).status, 200); assert.equal((await d.login(s)).status, 200);
});
test('a wrong key or another site does not get in', async () => {
  const s = await server(), d = device(); await d.register(s); assert.equal((await d.login(s, generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey)).status, 403); assert.equal((await device().register(s, 'https://evil.example')).status, 403);
});
test('each person reaches only their own boxes, and nothing newer is overwritten', async () => {
  const s = await server(), a = bearer(await person(s)), b = bearer(await person(s)); const { at } = await (await s.call('PUT', '/box?name=p&was=0', 'sealed', a)).json();
  assert.equal(await (await s.call('GET', '/box?name=p', null, a)).text(), 'sealed'); assert.equal((await s.call('GET', '/box?name=p', null, b)).status, 404); assert.equal((await s.call('GET', '/boxes')).status, 401);
  assert.equal((await s.call('PUT', '/box?name=p&was=1', 'older', a)).status, 409); assert.equal((await s.call('PUT', `/box?name=p&was=${at}`, 'newer', a)).status, 200);
});
test('from the old address people can save, make a code and leave, and nothing else', async () => {
  const s = await server(), d = device(), from = { origin: OLD }, token = (await (await d.register(s)).json()).token, a = { ...bearer(token), ...from }, put = await s.call('PUT', '/box?name=p&was=0', 'sealed', a); assert.equal(put.status, 200); assert.equal(put.headers.get('access-control-allow-origin'), OLD);
  assert.equal((await s.call('GET', '/boxes', null, a)).status, 200); assert.equal((await s.call('POST', '/code', { rid: 'new', rauth: 'new', rwrap: 'new' }, a)).status, 200); assert.equal((await s.call('POST', '/health', [{ what: 'save', why: 'ok', phone: false, n: 1, ms: 1 }], from)).status, 200);
  for (const [m, p] of [['POST', '/begin'], ['POST', '/register'], ['POST', '/login'], ['POST', '/recover'], ['POST', '/key'], ['PUT', '/auto'], ['DELETE', '/me']]) { const r = await s.call(m, p, m === 'DELETE' ? null : {}, a); assert.equal(r.status, 403, p); assert.equal(r.headers.get('access-control-allow-origin'), ORIGIN); }
  const ask = (m, p) => s.call('OPTIONS', p, null, { ...from, 'access-control-request-method': m }).then(r => r.headers.get('access-control-allow-origin')); assert.equal(await ask('PUT', '/box'), OLD); assert.equal(await ask('POST', '/login'), ORIGIN);
  assert.equal((await device().register(s, OLD)).status, 403, 'a passkey signed at the old address'); assert.equal((await s.call('POST', '/logout', {}, a)).status, 200); assert.equal((await s.call('GET', '/boxes', null, a)).status, 401);
  delete s.env.OLD_ORIGIN; assert.equal((await s.call('GET', '/jobs', null, bearer(await pass({ aud: OLD })))).status, 403, 'once the move is over');
});
test('only this repository may read the jobs', async () => {
  const s = await server(); assert.equal((await s.call('GET', '/jobs', null, bearer(await pass()))).status, 200); assert.equal((await s.call('GET', '/jobs', null, bearer(await pass({ aud: OLD })))).status, 200, 'an update that began before the move'); for (const x of [{ aud: 'https://evil.example' }, { repository: 'someone/else' }, { ref: 'refs/heads/other' }, { exp: 1 }]) assert.equal((await s.call('GET', '/jobs', null, bearer(await pass(x)))).status, 403);
});
test('counts add up, and anything that is not a known word is refused', async () => {
  const s = await server(), send = (x, h) => s.call('POST', '/health', x, h), one = { what: 'game', why: 'ok', phone: true, n: 2, ms: 100 }; assert.equal((await send([one, { ...one, why: 'engine', ms: 0 }])).status, 200); assert.equal((await send([one])).status, 200);
  for (const x of [[{ ...one, why: 'someone' + '@' + 'mail' }], [{ ...one, what: 'name' }], [{ ...one, n: -1 }], [{ ...one, n: 1.5 }], [], {}, [null]]) assert.equal((await send(x)).status, 400); assert.equal((await send([one], { origin: 'https://evil.example' })).status, 403);
  assert.equal((await s.call('GET', '/health')).status, 401); const { rows } = await (await s.call('GET', '/health', null, bearer(await pass()))).json(); assert.deepEqual(rows.find(r => r.why === 'ok'), { what: 'game', why: 'ok', phone: 1, n: 4, ms: 200 }); assert.equal(rows.length, 2);
});
test('"update now" starts the workflow once, only for someone whose update is on', async () => {
  const s = await server({ GITHUB_TOKEN: 'secret' }), a = bearer(await person(s)); asked = []; assert.equal((await s.call('POST', '/update', {}, a)).status, 409); assert.equal((await s.call('POST', '/update', {})).status, 401);
  assert.equal((await s.call('PUT', '/auto', { id: 'x', li: 'someone', speed: 'all', pub: 'A'.repeat(87) }, a)).status, 200); assert.equal((await (await s.call('GET', '/auto', null, a)).json()).now, true); assert.equal((await s.call('POST', '/update', {}, a)).status, 200); assert.equal((await s.call('POST', '/update', {}, a)).status, 429);
  assert.equal(asked.length, 1); assert.equal(asked[0][0], 'https://api.github.com/repos/z55h/Chess-Trainer/actions/workflows/update.yml/dispatches'); assert.deepEqual(JSON.parse(asked[0][1].body), { ref: 'main' });
});
test('without the key there is no button to press', async () => { const s = await server(), a = bearer(await person(s)); assert.equal((await (await s.call('GET', '/auto', null, a)).json()).now, false); assert.equal((await s.call('POST', '/update', {}, a)).status, 503); });
test('the timer counts what happened, also when GitHub refuses', async () => {
  const s = await server({ GITHUB_TOKEN: 'secret' }); await s.timer(); github = () => new Response('', { status: 401 }); asked = []; await s.timer(); assert.equal(asked.length, 3); github = () => new Response(null, { status: 204 });
  assert.deepEqual(s.run('SELECT why, n FROM health ORDER BY why').map(r => ({ ...r })), [{ why: 'http-401', n: 1 }, { why: 'ok', n: 1 }]);
});
