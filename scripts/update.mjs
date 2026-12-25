// Runs on GitHub every 12 hours. For each account that has it on: fetch new games, analyse, lock the result for that person, hand it to the accounts server.
// The repository and its logs are public, so nothing about anyone is written or printed here.
import os from 'os'; import { analyseGame, missing, lastOf, goodName, SPEEDS } from '../core.js'; import { seal, isPub, b64 } from '../crypto.js'; import { SERVER } from '../config.js'; import { nativeEngine } from './native.mjs';
const server = process.env.SERVER || SERVER; if (!server) { console.log('no accounts server'); process.exit(0); }
const FIRST = +process.env.FIRST || 400, PART = 50, stop = Date.now() + (+process.env.MINUTES || 150) * 60000, CORES = +process.env.CORES || os.cpus().length;
const set = (a, b) => ({ quick: +process.env.QUICK || a, deep: +process.env.DEEP || b, foe: true });
// positions the engine looks at: for every move, and again for every suspected mistake. The first time there are hundreds of games, later only the new ones.
const START = set(60000, 600000), AFTER = set(200000, 4000000);
const get = async (u, o = {}) => { for (let i = 0; ; i++) { const r = await fetch(u, { ...o, headers: { 'User-Agent': 'chess-trainer (github.com/' + (process.env.GITHUB_REPOSITORY || 'local') + ')', ...o.headers } }); if (r.status !== 429 || i > 2) return r; await new Promise(f => setTimeout(f, 61000)); } };
// GitHub signs a short note saying which repository this is. The server checks it, so there is no password to keep anywhere.
const site = process.env.ORIGIN || `https://${process.env.GITHUB_REPOSITORY_OWNER}.github.io`.toLowerCase();
const pass = async () => process.env.PASS || (await (await fetch(`${process.env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=${encodeURIComponent(site)}`, { headers: { Authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } })).json()).value;
const call = async (method, path, body) => { for (let i = 0; ; i++) { const r = await fetch(server + path, { method, body, headers: { Authorization: 'Bearer ' + await pass() } }).catch(e => ({ ok: false, status: 0 })); if (r.ok || i > 2 || [401, 403, 404, 413].includes(r.status)) { if (!r.ok) throw new Error('server ' + r.status); return r.json(); } await new Promise(f => setTimeout(f, 5000)); } };
const all = await call('GET', '/jobs').catch(e => { console.log(e.message); process.exit(0); });      // the site is still published when the accounts server is away
const pool = [], jobs = all.jobs.map(j => ({ ...j, ix: { part: 0, full: false, last: {}, ...JSON.parse(j.state || '{}') } })).filter(m => isPub(m.pub) && (m.cc || m.li) && (!m.cc || goodName(m.cc)) && (!m.li || goodName(m.li)) && SPEEDS.includes(m.speed));
jobs.sort((a, b) => a.ix.full - b.ix.full || (a.ix.updated || 0) - (b.ix.updated || 0)); let k = 0;
for (const p of jobs) {
  if (Date.now() > stop) break; const ix = p.ix, have = new Set(ix.ids || []), n = ++k, to = `/job?user=${p.user}&id=${p.id}`; let todo;
  try { todo = await missing(p, { have, full: ix.full, last: ix.last }, { first: FIRST, get }); } catch { console.log(`person ${n}: site not reachable`); continue; }
  try {
    const list = todo.games.slice(); let part = [], done = 0;
    const note = () => call('PUT', to, JSON.stringify({ part: ix.part, full: ix.full, last: ix.last, updated: ix.updated, ...(have.size && { ids: [...have] }) }));
    const flush = async () => { const l = part; part = []; if (l.length) await call('PUT', `${to}&part=${++ix.part}`, b64(await seal(p.pub, l))); for (const r of l) have.add(r.game.id); ix.updated = Math.floor(Date.now() / 1000); await note(); };
    while (list.length && Date.now() < stop) {                      // 50 games at a time, so a stop loses little
      const some = list.splice(0, PART); await Promise.all(Array.from({ length: Math.min(CORES, some.length) }, async (_, i) => { const e = (pool[i] ??= await nativeEngine()); while (some.length && Date.now() < stop) { const g = some.shift(); part.push(await analyseGame(g, e, ix.full ? AFTER : START)); done++; } })); await flush();
    }
    if (done === todo.games.length && !todo.partial) { const l = lastOf(todo.games); for (const s in l) ix.last[s] = Math.max(ix.last[s] || 0, l[s]); ix.full = true; have.clear(); } ix.updated = Math.floor(Date.now() / 1000); await note(); console.log(`person ${n}: ok`);
  } catch (e) { console.log(`person ${n}: ${e.message}`); }
}
pool.forEach(e => e.quit());
