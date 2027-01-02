// Results are sealed for one person: the server only has the public half, so it can write but never read them back.
// ECDH P-256 (fresh key every time) -> HKDF-SHA-256 -> AES-256-GCM, gzip first. Same code on the server and in the browser.
const S = globalThis.crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' }, INFO = new TextEncoder().encode('chess-trainer v1');
export const b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const join = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// a person's key, as text: 32 secret bytes + 64 public bytes
export async function newKey() { const k = await S.generateKey(EC, true, ['deriveBits']), j = await S.exportKey('jwk', k.privateKey); return b64(join(un64(j.d), un64(j.x), un64(j.y))); }
export const publicOf = key => b64(join(new Uint8Array([4]), un64(key).slice(32)));
export async function idOf(pub) { return b64((await S.digest('SHA-256', un64(pub))).slice(0, 12)).replace(/[-_]/g, '0'); }
export const isKey = k => /^[\w-]{128}$/.test(k), isPub = p => /^B[\w-]{86}$/.test(p);

async function aes(secret, eph, pub, use) {
  const k = await S.importKey('raw', secret, 'HKDF', false, ['deriveKey']); return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: join(eph, pub), info: INFO }, k, { name: 'AES-GCM', length: 256 }, false, [use]);
}
export async function seal(pub, value) {
  const to = un64(pub), pk = await S.importKey('raw', to, EC, false, []), e = await S.generateKey(EC, true, ['deriveBits']), eph = new Uint8Array(await S.exportKey('raw', e.publicKey));
  const k = await aes(await S.deriveBits({ name: 'ECDH', public: pk }, e.privateKey, 256), eph, to, 'encrypt'), iv = crypto.getRandomValues(new Uint8Array(12)), text = await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('gzip'));
  return join(new Uint8Array([1]), eph, iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv }, k, text)));
}
export async function unseal(key, box) {
  const raw = un64(key), eph = box.slice(1, 66), iv = box.slice(66, 78), pub = un64(publicOf(key)); if (box[0] !== 1) throw new Error('version');
  const sk = await S.importKey('jwk', { kty: 'EC', crv: 'P-256', d: b64(raw.slice(0, 32)), x: b64(raw.slice(32, 64)), y: b64(raw.slice(64)) }, EC, false, ['deriveBits']), pk = await S.importKey('raw', eph, EC, false, []);
  const k = await aes(await S.deriveBits({ name: 'ECDH', public: pk }, sk, 256), eph, pub, 'decrypt'), text = await S.decrypt({ name: 'AES-GCM', iv }, k, box.slice(78)); return JSON.parse(new TextDecoder().decode(await pipe(text, new DecompressionStream('gzip'))));
}

// ----- an account: one random key locks everything, and that key itself is kept locked by the passkey and by the recovery code -----
export const random = n => b64(crypto.getRandomValues(new Uint8Array(n)));
// the salt is the site's first name. It stays, or no account opens any more
export async function derive(secret, use, size = 32) { const k = await S.importKey('raw', secret, 'HKDF', false, ['deriveBits']); return new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: new TextEncoder().encode('one-mistake'), info: new TextEncoder().encode(use) }, k, size * 8)); }
const own = (key, use) => S.importKey('raw', key, 'AES-GCM', false, [use]), text = s => new TextEncoder().encode(s);
// name: what the box is. It is part of the seal, so one box cannot be passed off as another.
export async function lock(key, name, value) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(join(iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: text(name) }, await own(key, 'encrypt'), await pipe(text(JSON.stringify(value)), new CompressionStream('gzip')))))); }
export async function unlock(key, name, box) { const b = un64(box); return JSON.parse(new TextDecoder().decode(await pipe(await S.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: text(name) }, await own(key, 'decrypt'), b.slice(12)), new DecompressionStream('gzip')))); }
// what a player's boxes are called: only the account itself can work it out
export async function nameOf(key, player) { const k = await S.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64((await S.sign('HMAC', k, text(player))).slice(0, 12)); }
// the recovery code: 24 letters and digits, without the ones that look alike
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b, i) => (i && i % 4 === 0 ? '-' : '') + ABC[b & 31]).join('');
export const readCode = s => { const c = String(s).toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''); return c.length === 24 && [...c].every(x => ABC.includes(x)) ? c : null; };
