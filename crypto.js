// Results are sealed for one person: the server only has the public half, so it can write but never read them back.
// ECDH P-256 (fresh key every time) -> HKDF-SHA-256 -> AES-256-GCM, gzip first. Same code on the server and in the browser.
const S = globalThis.crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' }, INFO = new TextEncoder().encode('chess-trainer v1');
export const b64 = b => btoa(Array.from(new Uint8Array(b), c => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
