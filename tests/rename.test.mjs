// An account made while the site was still called One Mistake, at z55h.github.io. Everything in before.mjs was written by the code of that time:
// if this test fails, real accounts can no longer be opened.
import test from 'node:test'; import assert from 'node:assert/strict'; import { createHash, generateKeyPairSync, sign } from 'node:crypto'; import { server, b64, text } from './server.mjs'; import { SERVER, HOME } from '../config.js'; import { unseal, un64, nameOf } from '../crypto.js'; import { BEFORE, settle } from './before.mjs';
const sha = x => createHash('sha256').update(x).digest(), pair = generateKeyPairSync('ec', { namedCurve: 'P-256' }), spki = pair.publicKey.export({ type: 'spki', format: 'der' }), host = new URL(HOME).host;
const s = await server(); await settle(s);
// a browser at the new address, with a passkey that gives the same secret as then, if it is asked the same thing as then
const kept = new Map(); globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: k => kept.delete(k) }; globalThis.PublicKeyCredential = class {};
const real = fetch; globalThis.fetch = (u, o = {}) => (String(u).startsWith(SERVER) ? s.call(o.method, String(u).slice(SERVER.length), o.body, o.headers) : real(u, o));
let named = null; const id = Buffer.alloc(16, 7), data = first => Buffer.concat([sha(host), Buffer.from([first ? 0x45 : 5]), Buffer.alloc(4), ...(first ? [Buffer.alloc(16), Buffer.from([0, 16]), id] : [])]), client = (type, c) => text({ type, challenge: b64(c), origin: HOME });
const secret = q => ({ getClientExtensionResults: () => ({ prf: { enabled: true, results: { first: b64(q.extensions.prf.eval.first) === BEFORE.asked ? un64(BEFORE.prf).buffer : Buffer.alloc(32, 9) } } }) });
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { credentials: {
  async create({ publicKey: q }) { named = q.rp; return { id: b64(id), rawId: id, ...secret(q), response: { clientDataJSON: client('webauthn.create', q.challenge), getAuthenticatorData: () => data(true), getPublicKey: () => spki, getPublicKeyAlgorithm: () => -7 } }; },
  async get({ publicKey: q }) { const c = client('webauthn.get', q.challenge), d = data(false); return { id: b64(id), ...secret(q), response: { clientDataJSON: c, authenticatorData: d, signature: sign('sha256', Buffer.concat([d, sha(c)]), pair.privateKey) } }; } } } });
const A = await import('../account.js');
const opens = async () => { assert.equal(A.info().key, BEFORE.key); assert.equal(A.info().user, BEFORE.user); assert.ok((await A.boxes()).has(BEFORE.box)); assert.deepEqual(await A.get(BEFORE.box), { cards: { a: { box: 3 } } }); };

test('the recovery code from before the rename opens the account, with everything in it', async () => {
  await A.recover(BEFORE.code); await opens(); assert.equal(await nameOf(un64(BEFORE.key), BEFORE.player) + '/p', BEFORE.box); assert.deepEqual(await unseal(BEFORE.secret, un64(BEFORE.sealed)), [{ game: { id: 'li1' } }]);
});
test('a new passkey at the new address then opens it by itself', async () => {
  await A.addPasskey('tester'); assert.deepEqual(named, { id: 'oneblunder.github.io', name: 'One Blunder' }); await A.logout(); assert.equal(A.signedIn(), false); assert.equal(await A.login(), true); await opens(); await A.logout();
});
test('what a passkey locked before the rename still opens', async () => {
  s.run('UPDATE keys SET wrap = ?1', [BEFORE.wrap]); assert.equal(await A.login(), true); await opens(); await A.logout();
});
