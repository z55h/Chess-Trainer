// Runs on GitHub every 12 hours. For each person who turned it on: fetch new games, analyse, seal the result for them.
// The repository and its logs are public, so nothing readable about anyone's games is written or printed here.
import fs from 'fs'; import os from 'os'; import { analyseGame, missing, lastOf, goodName, SPEEDS } from '../core.js'; import { seal, isPub, idOf } from '../crypto.js'; import { nativeEngine } from './native.mjs';
const FIRST = +process.env.FIRST || 400, PART = 50, KEEP = 200, stop = Date.now() + (+process.env.MINUTES || 150) * 60000, CORES = +process.env.CORES || os.cpus().length;
const set = (a, b) => ({ quick: +process.env.QUICK || a, deep: +process.env.DEEP || b, foe: true });
// positions the engine looks at: for every move, and again for every suspected mistake. The first time there are hundreds of games, later only the new ones.
const START = set(60000, 600000), AFTER = set(200000, 4000000);
const get = async (u, o = {}) => { for (let i = 0; ; i++) { const r = await fetch(u, { ...o, headers: { 'User-Agent': 'chess-trainer (github.com/' + (process.env.GITHUB_REPOSITORY || 'local') + ')', ...o.headers } }); if (r.status !== 429 || i > 2) return r; await new Promise(f => setTimeout(f, 61000)); } };
fs.mkdirSync('data/u', { recursive: true }); const people = [];
for (const m of JSON.parse(fs.readFileSync('data/members.json'))) if (isPub(m.pub) && (m.cc || m.li) && (!m.cc || goodName(m.cc)) && (!m.li || goodName(m.li)) && SPEEDS.includes(m.speed)) { const id = await idOf(m.pub), f = `data/u/${id}/index.json`; people.push({ ...m, id, dir: `data/u/${id}`, ix: fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : { parts: [], full: false, last: {}, ids: [] } }); }
for (const d of fs.readdirSync('data/u')) if (!people.some(p => p.id === d)) fs.rmSync('data/u/' + d, { recursive: true });      // someone left: their files go too
people.sort((a, b) => a.ix.full - b.ix.full); const pool = []; let k = 0;
for (const p of people) {
  const ix = p.ix, have = new Set(ix.ids || []), n = ++k; let todo;
  try { todo = await missing(p, { have, full: ix.full, last: ix.last }, { first: FIRST, get }); } catch { console.log(`person ${n}: site not reachable`); continue; }
  let part = [], done = 0; fs.mkdirSync(p.dir, { recursive: true });
  const flush = async () => { if (!part.length) return; const no = (ix.parts.at(-1) || 0) + 1; fs.writeFileSync(`${p.dir}/${no}.box`, await seal(p.pub, part)); ix.parts.push(no); part = []; while (ix.parts.length > KEEP) fs.rmSync(`${p.dir}/${ix.parts.shift()}.box`, { force: true }); };
  const list = todo.games.slice(); await Promise.all(Array.from({ length: Math.min(CORES, list.length) }, async (_, i) => { const e = (pool[i] ??= await nativeEngine()); while (list.length && Date.now() < stop) { const g = list.shift(), r = await analyseGame(g, e, ix.full ? AFTER : START); part.push(r); have.add(g.id); done++; const l = lastOf([g]); for (const s in l) ix.last[s] = Math.max(ix.last[s] || 0, l[s]); } }));
  const all = part; for (part = []; all.length;) { part = all.splice(0, PART); await flush(); }
  await flush(); if (done === todo.games.length && !todo.partial) ix.full = true; ix.ids = ix.full ? undefined : [...have]; if (done || !ix.updated) ix.updated = Math.floor(Date.now() / 1000);
  fs.writeFileSync(`${p.dir}/index.json`, JSON.stringify(ix) + '\n'); console.log(`person ${n}: ok`);
}
pool.forEach(e => e.quit());
