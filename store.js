// Everything about a player stays on their device: games analysed here, training progress, and the key that opens
// what the server prepared for them. Nobody else's results are ever loaded.
import { addGame, keyOf, SPEEDS } from './core.js';
import { newKey, publicOf, idOf, isKey, isPub, seal, unseal, b64, un64 } from './crypto.js';
export const DAY = 86400000, STEPS = [0, 1, 3, 7, 16, 35];
const opening = new Promise((ok, no) => { const r = indexedDB.open('trainer', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => null), memory = new Map();
const tx = async (mode, f) => { const d = await opening; if (!d) return; return new Promise((ok, no) => { const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const read = async (k, d) => { try { return (await tx('readonly', s => s.get(k))) ?? memory.get(k) ?? d; } catch { return memory.get(k) ?? d; } }, write = async (k, v) => { memory.set(k, v); try { await tx('readwrite', s => s.put(v, k)); } catch { /* private mode: kept until the tab closes */ } }, erase = async k => { memory.delete(k); try { await tx('readwrite', s => s.delete(k)); } catch { /* ignore */ } };
const small = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };
const json = (u, d) => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : d)).catch(() => d), same = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const host = /^([\w-]+)\.github\.io$/.exec(location.hostname), repo = host ? `${host[1]}/${location.pathname.split('/')[1] || host[0]}` : null;
export const onGitHub = !!repo, sourceLink = repo && `https://github.com/${repo}`;

// ----- players used on this device -----
export let progress = { cards: {}, days: {} }; let who;
export const players = () => small.get('ct.players', []), active = () => players()[0] || null;
export async function remember(p) { p.key = keyOf(p); const old = players().find(x => x.key === p.key); p.start ??= old?.start ?? Math.floor(Date.now() / 1000); if (!isKey(p.secret || '')) p.secret = isKey(old?.secret || '') ? old.secret : await newKey(); small.set('ct.players', [p, ...players().filter(x => x.key !== p.key)].slice(0, 8)); navigator.storage?.persist?.().catch(() => {}); return p; }
export async function wipe(p) { await erase('db:' + p.key); await erase('progress:' + p.key); small.set('ct.players', players().filter(x => x.key !== p.key)); }

export async function openDb(p) {
  const db = { games: [], errors: [], safe: [], parts: [], full: false, ...(await read('db:' + p.key, {})) }; db.start = p.start; delete db.state;
  if (!onGitHub && !db.seeded) { const s = await json(`data/seed/${p.key}.json`, null); if (s) { const e = {}, q = {}; for (const x of s.errors) (e[x.g] ||= []).push(x); for (const x of s.safe) q[x.g] = x; for (const g of s.games) if (!db.games.some(y => y.id === g.id)) addGame(db, { game: g, errors: e[g.id] || [], safe: q[g.id] }); db.full = db.seeded = true; db.updated ||= s.updated; } }
  if (!db.games.length) for (const o of players()) {              // same person, other time control: reuse what is already analysed here
    if (o.key === p.key || !same(o.cc, p.cc) || !same(o.li, p.li)) continue; const d = await read('db:' + o.key, null), have = new Set(db.games.map(g => g.id)); if (!d?.games) continue;
    const E = {}, S = {}; for (const e of d.errors) (E[e.g] ||= []).push(e); for (const x of d.safe) S[x.g] = x;
    for (const g of d.games) { const speed = g.speed || o.speed; if (!have.has(g.id) && (p.speed === 'all' || p.speed === speed)) addGame(db, { game: { ...g, speed }, errors: E[g.id] || [], safe: S[g.id] }); }
    if (db.games.length) db.updated = Math.max(db.updated || 0, d.updated || 0);
  }
  return db;
}
export const saveDb = (p, db) => { const { start, ...rest } = db; return write('db:' + p.key, rest); };
export function addLocal(db, r) { const id = r.game.id; if (db.games.some(g => g.id === id)) { db.games = db.games.filter(g => g.id !== id); db.errors = db.errors.filter(e => e.g !== id); db.safe = db.safe.filter(e => e.g !== id); } addGame(db, r); }
export async function openProgress(p) {
  who = p; progress = await read('progress:' + p.key, { cards: {}, days: {} });
  const old = small.get('ct.progress', null); if (old) { merge(progress, old); await write('progress:' + p.key, progress); small.set('ct.progress', null); small.set('ct.local', null); }
}
// what the server analysed for this person since last time; only their key opens it
export async function pull(p, db) {
  if (!onGitHub) return { on: false }; const pub = publicOf(p.secret), on = (await json('data/members.json', [])).some(m => m.pub === pub); if (!on) return { on };
  const dir = `data/u/${await idOf(pub)}/`, ix = await json(dir + 'index.json', null); if (!ix) return { on, waiting: true }; let added = 0;
  for (const n of ix.parts) { if (db.parts.includes(n)) continue; const r = await fetch(`${dir}${n}.box`); if (!r.ok) continue; for (const x of await unseal(p.secret, new Uint8Array(await r.arrayBuffer()))) { addLocal(db, x); added++; } db.parts.push(n); }
  if (ix.full) db.full = true; db.server = ix.updated; if (added) db.updated = Math.max(db.updated || 0, ix.updated); await saveDb(p, db); return { on, updated: ix.updated, added };
}
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function answer(id, right) {
  const c = progress.cards[id] || { box: 0 }; c.box = right ? Math.min(c.box + 1, STEPS.length - 1) : 0; c.at = Date.now(); c.due = right ? c.at + STEPS[c.box] * DAY - DAY / 4 : c.at; progress.cards[id] = c;
  const d = (progress.days[today()] ||= [0, 0]); d[0]++; if (right) d[1]++; write('progress:' + who.key, progress); clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), 8000);
}
let timer;
const merge = (a, b) => { for (const [k, c] of Object.entries(b.cards || {})) if (!a.cards[k] || a.cards[k].at < c.at) a.cards[k] = c; for (const [d, v] of Object.entries(b.days || {})) if (!a.days[d] || a.days[d][0] < v[0]) a.days[d] = v; return a; };

// ----- links -----
const base = () => location.origin + location.pathname, hash = k => { const m = new RegExp(`^#${k}=(.+)$`).exec(location.hash); return m && decodeURIComponent(m[1]); }, clean = () => history.replaceState(null, '', location.pathname + location.search);
export const siteLink = base;
export const privateLink = p => `${base()}#me=${b64(new TextEncoder().encode(JSON.stringify({ name: p.name, cc: p.cc, li: p.li, speed: p.speed, start: p.start, secret: p.secret })))}`;
export const requestLink = p => `${base()}#add=${[p.cc && 'cc:' + p.cc, p.li && 'li:' + p.li, p.speed, 'k:' + publicOf(p.secret)].filter(Boolean).join(',')}`;
const okPlayer = p => { const n = /^[\w-]{2,30}$/; return (p.cc || p.li) && (!p.cc || n.test(p.cc)) && (!p.li || n.test(p.li)) && SPEEDS.includes(p.speed); };
export function readPrivate() { const h = hash('me'); if (!h) return null; clean(); try { const p = JSON.parse(new TextDecoder().decode(un64(h))); return okPlayer(p) && isKey(p.secret) ? { name: String(p.name || p.cc || p.li).slice(0, 30), cc: p.cc, li: p.li, speed: p.speed, start: +p.start || undefined, secret: p.secret } : null; } catch { return null; } }
export function readRequest() { const h = hash('add'); if (!h) return null; clean(); const p = { speed: '' }; for (const x of h.split(',')) { const i = x.indexOf(':'), k = x.slice(0, i), v = x.slice(i + 1); if (i < 0) p.speed = x; else if (k === 'k') p.pub = v; else if (k === 'cc' || k === 'li') p[k] = v; } return okPlayer(p) && isPub(p.pub || '') ? p : null; }

// ----- the site owner's key: turn on the 12-hour update for someone, and carry the owner's own training between devices -----
export const token = () => small.get('ct.token', ''), setToken = t => small.set('ct.token', t || null);
const api = (path, o = {}) => fetch(`https://api.github.com/repos/${repo}/contents/${path}`, { cache: 'no-store', ...o, headers: { Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json' } });
const std = s => s.replace(/\n/g, '').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), pad = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); return s + '='.repeat((4 - s.length % 4) % 4); };
async function edit(path, change, message) {                    // read, change, write back; retried if someone else wrote meanwhile
  for (let i = 0; i < 3; i++) {
    const r = await api(path); if ([401, 403].includes(r.status)) return 'denied'; let sha, old = null; if (r.ok) { const f = await r.json(); sha = f.sha; old = un64(std(f.content)); }
    const next = await change(old); if (!next) return 'ok';
    const w = await api(path, { method: 'PUT', body: JSON.stringify({ message, content: pad(b64(next)), sha }) }); if (w.ok) return 'ok'; if ([401, 403, 404].includes(w.status)) return 'denied';
  }
  return 'busy';
}
export async function sync() {
  if (!repo || !token() || !who) return 'off'; const me = who, pub = publicOf(me.secret);
  return edit(`data/progress/${await idOf(pub)}.box`, async old => { if (old) { try { const o = await unseal(me.secret, old); merge(progress, o); await write('progress:' + me.key, progress); if (JSON.stringify(o) === JSON.stringify(progress)) return null; } catch { /* unreadable: replace it */ } } return seal(pub, progress); }, 'Update');
}
export const checkToken = async () => { const r = await api('data/members.json'); return r.ok ? 'ok' : 'denied'; };
export async function enrol(p, on = true) {
  const pub = p.pub || publicOf(p.secret); return edit('data/members.json', old => { let l = old ? JSON.parse(new TextDecoder().decode(old)) : []; const n = l.filter(m => m.pub !== pub && !(same(m.cc, p.cc) && same(m.li, p.li) && m.speed === p.speed)); if (on) n.push({ ...(p.cc && { cc: p.cc }), ...(p.li && { li: p.li }), speed: p.speed, pub }); return new TextEncoder().encode('[' + n.map(x => JSON.stringify(x)).join(',\n') + ']\n'); }, 'Update');
}
