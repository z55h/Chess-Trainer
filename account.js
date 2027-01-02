// An account without a password: a passkey (face, finger or PIN) opens it, and the same passkey unlocks the results.
// Everything is locked on this device before it is sent, so the server keeps boxes it cannot open.
import { SERVER, moved } from './config.js';
import { b64, un64, random, derive, lock, unlock, nameOf, newCode, readCode } from './crypto.js';

const small = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };
const enc = s => new TextEncoder().encode(s);
let acc = small.get('ct.account', null);                         // { user, token, key, code: false until a code was shown }
const save = o => { acc = o; small.set('ct.account', o); };
export const can = !!SERVER && !!globalThis.PublicKeyCredential && !moved, signedIn = () => !!acc?.key, expired = () => !!acc?.expired, key = () => un64(acc.key), mark = o => acc && save({ ...acc, ...o }), info = () => acc;
export class Refused extends Error { constructor(status, why) { super(why); this.status = status; } }

export async function call(method, path, body, { token = acc?.token, text = false } = {}) {
  let r; try { r = await fetch(SERVER + path, { method, cache: 'no-store', signal: AbortSignal.timeout(30000), headers: { ...(token && { authorization: 'Bearer ' + token }), ...(body != null && { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json' }) }, ...(body != null && { body: typeof body === 'string' ? body : JSON.stringify(body) }) }); } catch { throw new Refused(0, 'net'); }
  if (!r.ok) { if (r.status === 401 && acc && token === acc.token) mark({ expired: true }); throw new Refused(r.status, (await r.json().catch(() => ({}))).error || 'net'); } return text && !/json/.test(r.headers.get('content-type')) ? r.text() : r.json();
}

// ----- passkeys -----
// this text and the salt in crypto.js keep the site's first name for good: change one and no account opens any more
const PRF = async () => ({ prf: { eval: { first: new Uint8Array(await crypto.subtle.digest('SHA-256', enc('one-mistake passkey v1'))) } } });
const secretOf = c => { const s = c.getClientExtensionResults().prf?.results?.first; return s ? derive(new Uint8Array(s), 'passkey') : null; };
async function make(user, name) {                                // a new passkey; its secret locks the account's key
  const { challenge, rp } = await call('POST', '/begin', {}), c = await navigator.credentials.create({ publicKey: { challenge: un64(challenge), rp: { id: rp, name: 'One Blunder' }, user: { id: un64(user), name, displayName: name }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', extensions: await PRF() } });
  let s = await secretOf(c); if (!s && c.getClientExtensionResults().prf?.enabled) try { s = await secretOf(await navigator.credentials.get({ publicKey: { challenge: un64(random(32)), rpId: rp, allowCredentials: [{ type: 'public-key', id: c.rawId }], userVerification: 'required', extensions: await PRF() } })); } catch { /* the recovery code still opens the account */ }
  const r = c.response; return { sent: { id: c.id, client: b64(r.clientDataJSON), data: b64(r.getAuthenticatorData()), spki: b64(r.getPublicKey()), alg: r.getPublicKeyAlgorithm() }, secret: s };
}
const codeParts = async (code, k) => { const b = enc(code); return { rid: b64(await derive(b, 'code id', 16)), rauth: b64(await derive(b, 'code proof')), ...(k && { rwrap: await lock(await derive(b, 'code lock'), 'key', b64(k)) }) }; };

// makes the account and returns its recovery code, the only time it can be read
export async function register(name) {
  const user = random(16), k = crypto.getRandomValues(new Uint8Array(32)), code = newCode(), p = await make(user, name);
  const r = await call('POST', '/register', { user, ...p.sent, ...(p.secret && { wrap: await lock(p.secret, 'key', b64(k)) }), ...await codeParts(readCode(code), k) }, { token: null });
  save({ user, token: r.token, key: b64(k), name }); return code;
}
// true: in. A function: this device's passkey cannot unlock the results, so it needs the recovery code, once.
export async function login() {
  const { challenge, rp } = await call('POST', '/begin', {}), c = await navigator.credentials.get({ publicKey: { challenge: un64(challenge), rpId: rp, userVerification: 'required', extensions: await PRF() } }), s = await secretOf(c), a = c.response; let r;
  try { r = await call('POST', '/login', { id: c.id, client: b64(a.clientDataJSON), data: b64(a.authenticatorData), sig: b64(a.signature) }, { token: null }); } catch (e) { if (e.status === 404) PublicKeyCredential.signalUnknownCredential?.({ rpId: rp, credentialId: c.id }).catch(() => {}); throw e; }
  if (acc?.user === r.user && acc.key) { save({ ...acc, token: r.token, expired: false }); if (!r.wrap && s) call('POST', '/wrap', { id: c.id, wrap: await lock(s, 'key', acc.key) }).catch(() => {}); return true; }      // only the visit had run out
  const k = r.wrap && s && await unlock(s, 'key', r.wrap).catch(() => null); if (k) { save({ user: r.user, token: r.token, key: k }); return true; }
  return async code => { const k = await opened(code); if (k.user !== r.user) throw new Refused(403, 'code'); save({ user: r.user, token: r.token, key: k.key }); if (s && !r.wrap) call('POST', '/wrap', { id: c.id, wrap: await lock(s, 'key', k.key) }).catch(() => {}); };
}
async function opened(typed) { const code = readCode(typed); if (!code) throw new Refused(400, 'code'); const r = await call('POST', '/recover', await codeParts(code), { token: null }); return { user: r.user, token: r.token, key: await unlock(await derive(enc(code), 'code lock'), 'key', r.wrap) }; }
export async function recover(code) { const k = await opened(code); save({ user: k.user, token: k.token, key: k.key, bare: true }); }      // bare: this device has no passkey for the account yet
export async function addPasskey(name) { const p = await make(acc.user, name); await call('POST', '/key', { ...p.sent, ...(p.secret && { wrap: await lock(p.secret, 'key', acc.key) }) }); mark({ bare: false }); }
export async function freshCode() { const code = newCode(); await call('POST', '/code', await codeParts(readCode(code), key())); return code; }
export async function logout() { await call('POST', '/logout', {}).catch(() => {}); save(null); }
export async function remove() { await call('DELETE', '/me'); save(null); }

// ----- boxes -----
export const boxes = async () => new Map((await call('GET', '/boxes')).boxes.map(b => [b.name, b.at])), playerBox = k => nameOf(key(), k);
export const get = async name => unlock(key(), name, await raw(name)), raw = name => call('GET', '/box?name=' + encodeURIComponent(name), null, { text: true });
export const put = async (name, value, was = 0) => (await call('PUT', `/box?name=${encodeURIComponent(name)}&was=${was}`, await lock(key(), name, value))).at;
export const drop = name => call('DELETE', '/box?name=' + encodeURIComponent(name));
