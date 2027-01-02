// What is kept for a player: analysed games, training progress and saved results. Always on this device, and with an account
// also in locked boxes on the server, so it is there on every device. Nobody else's results are ever loaded.
import { addGame, keyOf, rename, NAMES } from './core.js';
import { newKey, publicOf, isKey, unseal, un64 } from './crypto.js';
import * as A from './account.js'; import { count } from './health.js';
export const DAY = 86400000, STEPS = [0, 1, 3, 7, 16, 35];
const opening = new Promise((ok, no) => { const r = indexedDB.open('trainer', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => null), memory = new Map();
const tx = async (mode, f) => { const d = await opening; if (!d) return; return new Promise((ok, no) => { const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const read = async (k, d) => { try { return (await tx('readonly', s => s.get(k))) ?? memory.get(k) ?? d; } catch { return memory.get(k) ?? d; } }, write = async (k, v) => { memory.set(k, v); try { await tx('readwrite', s => s.put(v, k)); } catch (x) { count('store', x); /* private mode: kept until the tab closes */ } }, erase = async k => { memory.delete(k); try { await tx('readwrite', s => s.delete(k)); } catch { /* ignore */ } };
const small = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } } };
const json = (u, d) => fetch(u, { cache: 'no-cache' }).then(r => (r.ok ? r.json() : d)).catch(() => d), same = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const host = /^([\w-]+)\.github\.io$/.exec(location.hostname), repo = host ? `${host[1]}/${location.pathname.split('/')[1] || host[0]}` : null;
export const live = !!repo, sourceLink = repo && `https://github.com/${repo}`, siteLink = () => location.origin + location.pathname;

// ----- players used on this device -----
const blank = () => ({ cards: {}, days: {}, saved: {} }); // before anyone gave a name, progress waits on the device and joins the first player opened
export let progress = { ...blank(), ...small.get('ct.progress', {}) }; let who, now;
export const players = () => small.get('ct.players', []), active = () => players()[0] || null;
export async function remember(p) {
  p.key = keyOf(p); const l = players(), old = l.find(x => x.key === p.key); p.start ??= old?.start ?? Math.floor(Date.now() / 1000); if (!isKey(p.secret || '')) p.secret = isKey(old?.secret || '') ? old.secret : await newKey();
  p.used = l[0]?.key === p.key && old.used || Date.now(); small.set('ct.players', [p, ...l.filter(x => x.key !== p.key)]); navigator.storage?.persist?.().catch(() => {}); return p;
}
export async function wipe(p) { if (!who || who.key === p.key) { who = null; progress = blank(); small.set('ct.progress', null); } for (const k of ['db:', 'progress:', 'sync:']) await erase(k + p.key); small.set('ct.players', players().filter(x => x.key !== p.key)); }
export async function wipeAll() { clearTimeout(timer); timer = 0; now = null; for (const p of players()) await wipe(p); await erase('sync:'); small.set('ct.view', null); }
// the saved result this device was last looking at
export const lastView = () => { const v = small.get('ct.view', null); return v?.key === who?.key && progress.saved[v.id] && !progress.saved[v.id].gone ? v.id : null; }, setView = id => small.set('ct.view', id && { key: who.key, id });

export async function openDb(p) {
  const db = { games: [], errors: [], safe: [], parts: [], full: false, ...(await read('db:' + p.key, {})) }; db.start = p.start; delete db.state;
  if (!live && !db.seeded) { const s = await json(`data/seed/${p.key}.json`, null); if (s) { const e = {}, q = {}; for (const x of s.errors) (e[x.g] ||= []).push(x); for (const x of s.safe) q[x.g] = x; for (const g of s.games) if (!db.games.some(y => y.id === g.id)) addGame(db, { game: g, errors: e[g.id] || [], safe: q[g.id] }); db.full = db.seeded = true; db.updated ||= s.updated; } }
  if (!db.games.length) for (const o of players()) {              // same person, other time control: reuse what is already analysed here
    if (o.key === p.key || !same(o.cc, p.cc) || !same(o.li, p.li)) continue; const d = await read('db:' + o.key, null), have = new Set(db.games.map(g => g.id)); if (!d?.games) continue;
    const E = {}, S = {}; for (const e of d.errors) (E[e.g] ||= []).push(e); for (const x of d.safe) S[x.g] = x;
    for (const g of d.games) { const speed = g.speed || o.speed; if (!have.has(g.id) && (p.speed === 'all' || p.speed === speed)) addGame(db, { game: { ...g, speed }, errors: E[g.id] || [], safe: S[g.id] }); }
    if (db.games.length) db.updated = Math.max(db.updated || 0, d.updated || 0);
  }
  now = { p, db }; return db;
}
export const saveDb = (p, db) => { const { start, ...rest } = db; later(); return write('db:' + p.key, rest); };
export function addLocal(db, r) { const id = r.game.id; if (db.games.some(g => g.id === id)) { db.games = db.games.filter(g => g.id !== id); db.errors = db.errors.filter(e => e.g !== id); db.safe = db.safe.filter(e => e.g !== id); } addGame(db, r); }
// Games named by older rules get the names of today, all in one go, so the page never counts two kinds of names together. Nothing else about a mistake changes, and training is kept by its id, so no progress is lost.
// The opponent's mistakes were only kept as counts under the old names. Those go, and are counted again by catchUp() in app.js. ok(): still wanted? Returns how many games it was.
const fresh = new WeakMap();
export async function renew(db, ok = () => true) {
  const old = () => new Set(db.games.filter(g => (g.v || 1) < NAMES).map(g => g.id)); let t = Date.now();
  for (;;) {
    const ids = old(), todo = db.errors.filter(e => ids.has(e.g) && !fresh.has(e)); if (!ids.size) return 0;
    if (!todo.length) { for (const e of db.errors) if (ids.has(e.g)) Object.assign(e, fresh.get(e)); for (const g of db.games) if (ids.has(g.id)) { g.v = NAMES; delete g.f; } return ids.size; }
    for (const e of todo) { let x = {}; try { x = rename(e); } catch { /* a mistake that cannot be read keeps its name */ } fresh.set(e, x); if (Date.now() - t > 30) { await new Promise(f => setTimeout(f)); t = Date.now(); if (!ok()) return 0; } }
  }
}
export async function openProgress(p) {
  who = p; progress = { ...blank(), ...await read('progress:' + p.key, {}) };
  const old = small.get('ct.progress', null); if (old) { merge(progress, old); await write('progress:' + p.key, progress); small.set('ct.progress', null); small.set('ct.local', null); }
}
export const saveProgress = () => { if (!who) { small.set('ct.progress', progress); return; } later(); return write('progress:' + who.key, progress); };
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function answer(id, right) {
  const c = progress.cards[id] || { box: 0 }; c.box = right ? Math.min(c.box + 1, STEPS.length - 1) : 0; c.at = Date.now(); c.due = right ? c.at + STEPS[c.box] * DAY - DAY / 4 : c.at; progress.cards[id] = c;
  const d = (progress.days[today()] ||= [0, 0]); d[0]++; if (right) d[1]++; saveProgress();
}
const merge = (a, b) => { for (const [k, c] of Object.entries(b.cards || {})) if (!a.cards[k] || a.cards[k].at < c.at) a.cards[k] = c; for (const [d, v] of Object.entries(b.days || {})) if (!a.days[d] || a.days[d][0] < v[0] || (a.days[d][0] === v[0] && a.days[d][1] < v[1])) a.days[d] = v; for (const [k, v] of Object.entries(b.saved || {})) if (!a.saved[k] || v.gone) a.saved[k] = v; return a; };

// ----- the account: the same results on every device -----
const mark = r => `${r.game.m && r.game.ev ? 1 : 0}|${String(r.game.d || 0).padStart(6, '0')}${r.game.v ? '~' + r.game.v : ''}|${r.game.f ? 1 : 0}|${r.errors.length}|${r.errors.reduce((a, e) => a + e.p1, 0)}|${r.safe ? 1 : 0}`;      // the better analysis of the same game has the larger mark. Equally deep: the one named by the newer rules ('~' sorts after '|')
const hashOf = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }, printOf = l => hashOf(l.map(r => r.game.id + mark(r)).join());
const records = db => { const E = {}, S = {}; for (const e of db.errors) (E[e.g] ||= []).push(e); for (const x of db.safe) S[x.g] = x; return db.games.map(game => ({ game, errors: E[game.id] || [], safe: S[game.id] || null })); };
const order = (a, b) => a.game.t - b.game.t || (a.game.id < b.game.id ? -1 : 1);
export function mix(db, more) {                                   // keeps the better one of every game; returns how many changed
  const all = new Map(records(db).map(r => [r.game.id, r])); let n = 0; for (const r of more) { const o = all.get(r.game.id); if (!o || mark(o) < mark(r)) { all.set(r.game.id, r); n++; } } if (!n) return 0;
  const l = [...all.values()].sort(order); db.games = l.map(r => r.game); db.errors = l.flatMap(r => r.errors); db.safe = l.map(r => r.safe).filter(Boolean); return n;
}
const HOLD = 300; function split(db) {                            // boxes of at most 300 games, by month, so new games only rewrite the last one
  const by = {}, out = new Map(); for (const r of records(db).sort(order)) (by[new Date(r.game.t * 1000).toISOString().slice(0, 7)] ||= []).push(r); for (const [m, l] of Object.entries(by)) for (let i = 0; i * HOLD < l.length; i++) out.set(`g-${m}-${i}`, l.slice(i * HOLD, (i + 1) * HOLD)); return out;
}
const several = async (l, f) => { const q = [...l]; await Promise.all(Array.from({ length: Math.min(6, q.length) }, async () => { while (q.length) await f(q.shift()); })); };
const slim = p => ({ name: p.name, ...(p.cc && { cc: p.cc }), ...(p.li && { li: p.li }), speed: p.speed, start: p.start, secret: p.secret, key: p.key, used: p.used || 0 });
// who this account follows. Any new name on this device joins it.
async function syncPlayers(list) {
  const seen = await read('sync:', {}), at = list.get('profile') || 0; let o = null;
  if (at && at !== seen.at) { o = await A.get('profile'); const l = new Map(players().map(p => [p.key, p])); for (const p of o.players) { const q = l.get(p.key); l.set(p.key, q ? { ...q, ...p, start: Math.min(p.start, q.start), used: Math.max(p.used, q.used || 0) } : p); } small.set('ct.players', [...l.values()].sort((a, b) => (b.used || 0) - (a.used || 0))); if (o.auto != null) A.mark({ auto: o.auto }); }
  const v = { players: players().map(slim).sort((a, b) => (a.key < b.key ? -1 : 1)), auto: A.info().auto ?? null }, print = hashOf(JSON.stringify(v)); if (o ? hashOf(JSON.stringify(o)) === print : seen.print === print && at) { await write('sync:', { at, print }); return; }
  await write('sync:', { at: await A.put('profile', v, at), print });
}
async function syncOne(p, db, prog, list) {
  const box = await A.playerBox(p.key) + '/', seen = await read('sync:' + p.key, {}), used = [], sorted = o => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))), P = () => ({ cards: sorted(prog.cards), days: sorted(prog.days), saved: sorted(prog.saved), full: !!db.full, updated: db.updated || 0 }); let news = 0;
  await several([...list].filter(([n, at]) => n.startsWith(box) && seen[n]?.at !== at), async ([n, at]) => {
    const k = n.slice(box.length);
    if (k === 'p') { const o = await A.get(n), was = JSON.stringify(prog); merge(prog, o); if (JSON.stringify(prog) !== was) news++; db.updated = Math.max(db.updated || 0, o.updated || 0) || undefined; seen[n] = { at, print: hashOf(JSON.stringify(o)), full: o.full }; }
    else if (k[0] === 'g') { const l = await A.get(n); news += mix(db, l); seen[n] = { at, print: printOf(l) }; }
    else if (k[0] === 's') { const l = await unseal(p.secret, un64(await A.raw(n))).catch(() => []); if (mix(db, l)) { news++; db.updated = Math.floor(Date.now() / 1000); } if (l.length) db.full = true; used.push(n); }      // from the 12-hour update
  });
  if (seen[box + 'p']?.full && db.games.length) db.full = true; if (news) { await write('db:' + p.key, (({ start, ...x }) => x)(db)); await write('progress:' + p.key, prog); }
  const out = [...split(db)].map(([k, l]) => [box + k, l, printOf(l)]); if (db.games.length || Object.keys(prog.cards).length) out.push([box + 'p', P(), hashOf(JSON.stringify(P()))]);
  try { await several(out.filter(([n, , print]) => seen[n]?.print !== print), async ([n, v, print]) => { seen[n] = { at: await A.put(n, v, list.get(n) || 0), print, full: v.full }; }); } finally { await write('sync:' + p.key, seen); }
  await several(used, n => A.drop(n)); return news;
}
let timer = 0, busy = null; export let savedAt = 0;
export const later = (ms = 20000) => { if (A.signedIn() && !A.expired() && !timer) timer = setTimeout(() => sync().catch(() => {}), ms); };
export const sync = every => (busy ??= (async () => {             // look, take what is new, add what is missing. Again if another device wrote meanwhile.
  clearTimeout(timer); timer = 0; if (!A.signedIn()) return { on: false }; const t = Date.now(); let news = 0;
  for (let i = 0; ; i++) try {
    const list = await A.boxes(); await syncPlayers(list); if (now) { const { p, db } = now; news += await syncOne(p, db, progress, list); }
    if (every) for (const p of players()) if (p.key !== now?.p.key) { const db = await read('db:' + p.key, null); if (db?.games?.length) await syncOne(p, db, { ...blank(), ...await read('progress:' + p.key, {}) }, list); }
    savedAt = Date.now(); count('save', 'ok', savedAt - t); return { on: true, news };
  } catch (e) { if (e.status !== 409 || i > 3) { count('save', e); throw e; } }
})().finally(() => { busy = null; }));
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) sync().catch(() => {}); });

// ----- the 12-hour update: on for whoever is open, unless the account turned it off -----
export async function auto(p, want) {                             // want: true or false to switch it, nothing to look
  if (!A.signedIn()) return { on: false }; if (want != null) { A.mark({ auto: want }); later(0); } const box = await A.playerBox(p.key), got = await A.call('GET', '/auto'), l = got.autos, it = l.find(a => a.id === box), on = A.info().auto ?? true;
  if (on && !it) { for (const a of l.sort((a, b) => (a.updated || 0) - (b.updated || 0)).slice(0, Math.max(0, l.length - 2))) await A.call('DELETE', '/auto?id=' + a.id); await A.call('PUT', '/auto', { id: box, ...(p.cc && { cc: p.cc }), ...(p.li && { li: p.li }), speed: p.speed, pub: publicOf(p.secret) }); }
  if (!on) for (const a of l) await A.call('DELETE', '/auto?id=' + a.id); return { on, updated: it?.updated, now: !!got.now };
}
