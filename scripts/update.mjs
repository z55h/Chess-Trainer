// Runs on GitHub every 12 hours. For each account that has it on: fetch new games, analyse, lock the result for that person, hand it to the accounts server.
// The repository and its logs are public, so nothing about anyone is written or printed here.
import os from 'os'; import fs from 'fs'; import { analyseGame, whyOf, missing, lastOf, goodName, SPEEDS } from '../core.js'; import { seal, isPub, b64 } from '../crypto.js'; import { SERVER } from '../config.js'; import { nativeEngine } from './native.mjs';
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
// Everything that goes wrong is counted here, in one word each, and makes the run fail, so that GitHub shows it in red. An account that no longer exists is only noted.
const bad = {}, notes = {}, tally = (o, k) => { o[k] = (o[k] || 0) + 1; }, t0 = Date.now(); let people = 0, fine = 0, done = 0;
async function report() {
  const l = ['## Update', '', `${fine} of ${people} players updated, ${done} games analysed in ${Math.round((Date.now() - t0) / 60000)} minutes.`, '']; for (const [k, n] of Object.entries(bad)) l.push(`- **Failed:** ${k}, ${n}×`); for (const [k, n] of Object.entries(notes)) l.push(`- ${k}, ${n}×`);
  try { const { rows } = await call('GET', '/health'); l.push('', ...site7(rows)); } catch (e) { const w = whyOf(e); l.push('', w === 'gone' ? 'The accounts server does not count failures on the site yet: it needs to be deployed again.' : `Failures on the site could not be read: ${w}.`); if (w !== 'gone' && !bad['accounts server: ' + w]) tally(bad, 'failures on the site could not be read: ' + w); }
  const text = l.join('\n') + '\n'; console.log(text); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text); for (const k in bad) console.log(`::error::${k}, ${bad[k]}×`); if (Object.keys(bad).length) process.exitCode = 1;
}
const RARE = ['page', 'store'];                                     // only counted when they fail
function site7(rows) {                                             // what happened on people's devices over the last 7 days
  const by = {}; for (const r of rows) { const x = (by[r.what] ||= { n: 0, ok: 0, ms: 0, why: {} }); x.n += r.n; if (r.why === 'ok') { x.ok += r.n; x.ms += r.ms; } else x.why[r.why] = (x.why[r.why] || 0) + r.n; } const l = ['## The site, last 7 days', '']; if (!rows.length) return [...l, 'Nothing counted yet.'];
  l.push('| What | Times | Failed | Usual time | Why it failed |', '| --- | ---: | ---: | ---: | --- |'); for (const [k, x] of Object.entries(by).sort(([, a], [, b]) => (b.n - b.ok) - (a.n - a.ok))) { const f = x.n - x.ok; l.push(`| ${k} | ${x.n} | ${RARE.includes(k) ? f : `${f} (${Math.round(f / x.n * 100)}%)`} | ${x.ms ? (x.ms / x.ok / 1000).toFixed(1) + ' s' : ''} | ${Object.entries(x.why).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([w, n]) => `${w} ${n}×`).join(', ')} |`); if (!RARE.includes(k) && x.n >= 20 && f / x.n > .1) console.log(`::warning::On the site, "${k}" failed ${f} of ${x.n} times in 7 days`); } return l;
}
const all = await call('GET', '/jobs').catch(e => { tally(bad, 'accounts server: ' + whyOf(e)); return { jobs: [] }; });
const pool = [], jobs = all.jobs.map(j => ({ ...j, ix: { part: 0, full: false, last: {}, ...JSON.parse(j.state || '{}') } })).filter(m => isPub(m.pub) && (m.cc || m.li) && (!m.cc || goodName(m.cc)) && (!m.li || goodName(m.li)) && SPEEDS.includes(m.speed)); people = all.jobs.length; for (let i = jobs.length; i < people; i++) tally(bad, 'a player with settings that cannot be read');
jobs.sort((a, b) => a.ix.full - b.ix.full || (a.ix.updated || 0) - (b.ix.updated || 0)); let k = 0;
for (const p of jobs) {
  if (Date.now() > stop) { tally(notes, 'Out of time, left for the next run'); k++; continue; } const ix = p.ix, have = new Set(ix.ids || []), n = ++k, to = `/job?user=${p.user}&id=${p.id}`; let todo;
  try { todo = await missing(p, { have, full: ix.full, last: ix.last }, { first: FIRST, get }); } catch (e) { const w = whyOf(e); w === 'gone' ? tally(notes, 'Chess account not found') : tally(bad, 'getting games: ' + w); console.log(`person ${n}: ${w}`); continue; }
  for (const e of todo.failed) { const w = whyOf(e); w === 'gone' ? tally(notes, 'Chess account not found') : tally(bad, 'getting games: ' + w); }
  try {
    const list = todo.games.slice(); let part = [], ready = 0, miss = 0;
    const note = () => call('PUT', to, JSON.stringify({ part: ix.part, full: ix.full, last: ix.last, updated: ix.updated, ...(have.size && { ids: [...have] }) }));
    const flush = async () => { const l = part; part = []; if (l.length) await call('PUT', `${to}&part=${++ix.part}`, b64(await seal(p.pub, l))); for (const r of l) have.add(r.game.id); ix.updated = Math.floor(Date.now() / 1000); await note(); };
    while (list.length && Date.now() < stop) {                      // 50 games at a time, so a stop loses little
      const some = list.splice(0, PART); await Promise.all(Array.from({ length: Math.min(CORES, some.length) }, async (_, i) => { let e = (pool[i] ??= await nativeEngine()); while (some.length && Date.now() < stop) { const g = some.shift(); try { const r = await analyseGame(g, e, ix.full ? AFTER : START); if (r.blank) have.add(g.id); else part.push(r); ready++; done++; } catch (x) { miss++; tally(bad, 'analysing a game: ' + whyOf(x)); if (e.dead) e = pool[i] = await nativeEngine(); } } })); await flush();
    }
    if (ready === todo.games.length && !todo.partial) { const l = lastOf(todo.games); for (const s in l) ix.last[s] = Math.max(ix.last[s] || 0, l[s]); ix.full = true; have.clear(); } ix.updated = Math.floor(Date.now() / 1000); await note(); if (!miss && !todo.failed.some(e => whyOf(e) !== 'gone')) fine++; console.log(`person ${n}: ${miss ? 'some games failed' : 'ok'}`);
  } catch (e) { const w = whyOf(e); if (w === 'gone') tally(notes, 'Player turned the update off meanwhile'); else tally(bad, 'saving or engine: ' + w); console.log(`person ${n}: ${w}`); }
}
pool.forEach(e => e?.quit()); await report();
