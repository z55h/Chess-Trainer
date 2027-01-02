import { Chess } from './vendor/chess.js';
import { Board } from './board.js';
import { Engine, KINDS, WINDOW, ENOUGH, SURE, SPEEDS, rates, plan, rival, find, exchange, explain, poisoned, takesBack, chance, goodName, findPlayer, missing, lastOf, analyseGame, keyOf, versus, fensOf, openingOf, spot, unpack, wide, SHORT, LEAST, MOST, USUAL } from './core.js';
import * as store from './store.js';
import * as A from './account.js';
import { T, dress, switchLang } from './text.js';
import * as study from './study.js';
import * as E from './live.js';
import * as endgame from './endgame.js';
import { count, counting } from './health.js';
import { moved } from './config.js';
import { playThrough } from './play.js';
import * as O from './openings.js';
const { answer, today } = store;

const $ = id => document.getElementById(id), n2 = x => x.toFixed(2), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), mv = s => `<bdi>${esc(s)}</bdi>`;
const KIND = T.kind, SPEED = T.speed, games = T.games, wm = p => mv(p + '%');
const day = new Intl.DateTimeFormat(T.date, { day: 'numeric', month: 'long' }), dayYear = new Intl.DateTimeFormat(T.date, { day: 'numeric', month: 'long', year: 'numeric' }), when = t => { const d = new Date(t * 1000); return (d.getFullYear() === new Date().getFullYear() ? day : dayYear).format(d); };
const at = fen => new Chess(fen, { skipValidation: true }), legal = c => c.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));
const san = (fen, u) => { const c = at(fen); return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; }, after = (fen, u) => { const c = at(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };
let me = null, db = null, puzzles = {}, job = 0;
dress();

// ---------- engines on this device, loaded only when needed ----------
let one = null; const local = () => (one ??= E.single().catch(e => { one = null; throw e; })), free = () => { one?.then(e => e.quit()).catch(() => {}); one = null; line = Promise.resolve(); };      // for training. A phone holds one full engine, so it is let go when another page needs it.

// ---------- home: one player's mistake ----------
// once: a saved result, which is one stretch of games looked at by itself. Every analysis of a chosen number of games is kept as one.
let once = null; const within = s => db.games.filter(g => g.t >= s.from && g.t <= s.to), cur = () => (once ? { ...db, games: within(once), start: undefined, full: true, wide: Infinity } : db), show = id => { once = id && store.progress.saved[id] ? { id, ...store.progress.saved[id] } : null; store.setView(once && id); };
const topOf = (games, d = db) => plan({ ...d, games, start: undefined, full: true, wide: Infinity }).focus;
function keep(n) {                                                // n: how many were asked for, Infinity for all
  const l = n === Infinity ? db.games : db.games.slice(-n), S = store.progress.saved, s = { n: n === Infinity ? 0 : n, from: l[0].t, to: l.at(-1).t, count: l.length, at: Date.now() }, same = Object.keys(S).find(k => !S[k].gone && S[k].from === s.from && S[k].to === s.to && !S[k].n === !s.n), id = same || String(s.at);
  S[id] = s; const f = topOf(l); if (f) s.kind = f.kind; store.saveProgress(); return id;
}
function savedList() {
  const S = store.progress.saved, l = Object.keys(S).filter(k => !S[k].gone).sort((a, b) => S[b].at - S[a].at); $('savedSec').hidden = !l.length;
  $('saved').innerHTML = l.map(k => { const s = S[k]; return `<div class="sv"><button class="row2" data-id="${k}" aria-current="${once?.id === k}"><b>${s.n ? T.svLast(s.count) : T.svAll(s.count)}</b><small>${T.svSpan(when(s.from), when(s.to))}${s.kind ? `<br>${T.svTop(KIND[s.kind][0])}` : ''}</small></button><button class="link" data-del="${k}">${T.del}</button></div>`; }).join('');
}
const peek = new Board($('peekBoard'), () => {}); let peekItem;
function home() {
  const db = cur(), s = plan(db), f = s.focus, vs = versus(db); $('nOnce').hidden = $('nEnd').hidden = !once || !!job; if (once) $('nOnce').textContent = (once.n ? T.nOnce : T.nOnceAll)(db.games.length, when(once.to)); savedList(); keepBox(); $('start-train').hidden = !f; for (const e of document.querySelectorAll('[data-full]')) e.hidden = !f;
  if (!f) { $('fName').textContent = T.wait; $('fWhat').textContent = T.waitText(ENOUGH); $('fLead').textContent = ''; $('peek').hidden = $('fTie').hidden = true; return; }
  $('fLead').textContent = T.lead;
  const kind = f.kind, last = rates(db, WINDOW), now = last.of[kind].rate, all = rates(db, wide(db)), since = db.games.length - f.at;
  $('fName').textContent = KIND[kind][0]; $('fWhat').textContent = KIND[kind][1]; const tie = db.games.length >= SURE && rival(db, f, s.done); $('fTie').hidden = !tie; $('fTie').textContent = tie ? T.tie(KIND[tie][0]) : ''; $('fNow').textContent = n2(now); $('fFoe').hidden = !vs; if (vs) $('fFoe').innerHTML = T.fFoe(mv(n2(vs.of[kind].me)), mv(n2(vs.of[kind].foe)), vs.n); $('fSpan').textContent = T.span(last.games);
  $('fBar').style.width = Math.max(2, Math.min(100, (f.base - now) / (f.base - f.goal) * 100)) + '%'; $('fBase').innerHTML = T.base(mv(n2(f.base))); $('fGoal').innerHTML = T.goal(mv(n2(f.goal)));
  if (!job) $('status').textContent = once ? '' : db.games.length < SURE ? T.early(db.games.length, SURE) : since >= WINDOW ? T.reach : T.left(WINDOW - since);
  const mine = db.errors.filter(e => e.kind === kind && e.p0 >= 50 && e.p0 - e.p1 >= 20 && e.why !== 'exchange' && e.reply.length).sort((a, b) => a.t - b.t).slice(-12); peekItem = mine[new Date().getDate() % mine.length];
  if (peekItem) { const e = peekItem, c = after(e.fen, e.mv); peek.orient(e.fen.split(' ')[1]); peek.show(c, { instant: true }); peek.arrows([[e.mv, 'you'], [e.reply[0], 'opp']]); $('peekText').innerHTML = T.peek(when(e.t), mv(san(e.fen, e.mv)), mv(san(c.fen(), e.reply[0])), wm(e.p0), wm(e.p1)); }
  $('peek').hidden = !peekItem;
  chart(kind, f.goal);
  $('vTitle').hidden = $('vText').hidden = !vs; if (vs) { const out = KINDS.filter(k => vs.of[k].z > 2).sort((a, b) => vs.of[b].z - vs.of[a].z).slice(0, 2), up = KINDS.filter(k => vs.of[k].z < -2).sort((a, b) => vs.of[a].z - vs.of[b].z).slice(0, 2), say = k => `${KIND[k][0]} (${mv(n2(vs.of[k].me))} ${T.vs} ${mv(n2(vs.of[k].foe))})`; $('vText').innerHTML = `${T.vText(vs.n)} ${out.length ? T.vMore(out.map(say).join(T.and)) : T.vNone}${up.length ? ' ' + T.vLess(up.map(say).join(T.and)) : ''}${vs.n < 150 ? ' ' + T.vEarly : ''}`; }
  const top = Math.max(...KINDS.map(k => all.of[k].cost));
  $('queue').innerHTML = KINDS.filter(k => k !== kind && all.of[k].n).sort((a, b) => all.of[b].cost - all.of[a].cost).map(k => `<button data-k="${k}"><b>${KIND[k][0]}</b><span>${s.done.some(x => x.kind === k) ? T.solved : vs ? T.vRow(mv(n2(vs.of[k].me)), mv(n2(vs.of[k].foe))) : T.rate(mv(n2(all.of[k].rate)))}</span><small>${KIND[k][1]}</small><span class="bar"><i style="width:${all.of[k].cost / top * 100}%"></i></span></button>`).join('');
  const by = {}; for (const e of db.errors) (by[e.g] ||= []).push(e);
  $('recent').innerHTML = db.games.slice(-8).reverse().map(g => `<div class="g"><span class="r ${g.res}">${T.res[g.res]}</span><div>${when(g.t)}${me.speed === 'all' && g.speed ? `${T.comma}${SPEED[g.speed]}` : ''} ${T.vs} ${mv(g.opp ?? '?')}${worst(by[g.id] || []).map(e => `<button class="link" data-e="${esc(e.id)}">${T.move((e.ply >> 1) + 1, KIND[e.kind][0])}</button>`).join('') + (by[g.id]?.length > 3 ? `<button class="link" data-g="${esc(g.id)}">${T.more(by[g.id].length - 3)}</button>` : '') || `<br><small>${T.clean}</small>`}</div><button class="link" data-g="${esc(g.id)}">${T.openIt}</button></div>`).join('');
  const d = store.progress.days[today()]; $('foot').innerHTML = T.foot(when(db.updated || db.games.at(-1).t), mv(db.games.length)) + (d ? T.solvedToday(mv(d[0]), mv(d[1])) : '');
}
const worst = l => l.slice().sort((a, b) => (b.p0 - b.p1) - (a.p0 - a.p1)).slice(0, 3).sort((a, b) => a.ply - b.ply);
const [near, far] = T.dir === 'ltr' ? ['start', 'end'] : ['end', 'start'];
let drawn; function chart(kind, goal) {
  const db = cur(), g = db.games, hit = new Map(); for (const e of db.errors) if (e.kind === kind) hit.set(e.g, (hit.get(e.g) || 0) + 1);
  const y = []; let sum = 0; g.forEach((x, i) => { sum += hit.get(x.id) || 0; if (i >= WINDOW) sum -= hit.get(g[i - WINDOW].id) || 0; if (i >= WINDOW - 1) y.push(sum / WINDOW); });
  $('chart').closest('section').hidden = y.length < 2; if (y.length < 2) return; const a = y[0], b = y.at(-1), change = (b - a) / a;
  $('cTitle').textContent = T[Math.abs(change) < .12 ? 'flat' : change < 0 ? 'down' : 'up'](n2(a), n2(b));
  drawn = () => { const s = $('chart'), W = s.clientWidth, H = 210, L = 38, R = 14, T = 16, B = 30, m = Math.max(...y, goal) * 1.12, X = i => L + i / (y.length - 1) * (W - L - R), Y = v => T + (1 - v / m) * (H - T - B); if (!W) return;
    s.innerHTML = `<g direction="ltr">${[0, .5, 1].filter(v => v < m).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join('')}<line x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--ok)" stroke-width="2" stroke-dasharray="6 6"/><text x="${L + 6}" y="${Y(goal) - 7}" text-anchor="start" style="fill:var(--ok);font-weight:600">${n2(goal)}</text><path d="M${y.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="var(--red)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(y.length - 1)}" cy="${Y(b)}" r="6" fill="var(--red)"/></g><text x="${L}" y="${H - 6}" text-anchor="${near}">${when(g[WINDOW - 1].t)}</text><text x="${W - R}" y="${H - 6}" text-anchor="${far}">${when(g.at(-1).t)}</text>`; }; drawn();
}
new ResizeObserver(() => drawn?.()).observe($('chart'));

// ---------- "analyse now": fetch this player's new games and score them here, several at a time ----------
const say = t => $('status').textContent = t, scanText = n => $('scan').textContent = job ? T.stopScan : n ? T.scanNew(n) : T.scan;
// Short games were left out before, so the first look on each device goes back over the latest games for them. d.blank: short games without a mistake, so they are not looked at again.
async function look(n) { const p = me, d = db, t = Date.now(), last = lastOf(d.games), back = Math.min(wide(d), d.games.length), again = d.full && !n && !d.short, r = await missing(p, { have: new Set([...d.games.map(g => g.id), ...Object.keys(d.blank || {})]), full: d.full && !n && !again, last }, { first: n || (again ? Math.max(USUAL, back) : USUAL) }).catch(x => { count('import', x); throw x; }), l = again ? r.games.filter(g => g.moves.length < SHORT || g.t > (last[g.id.slice(0, 2)] || 0)) : r.games; l.all = !r.partial && (d.short || (n || Math.max(USUAL, back)) >= back); if (r.failed.length) r.failed.forEach(x => count('import', x)); else count('import', 'ok', Date.now() - t); if (!l.length && l.all && !d.short && d.full && !job) { d.short = true; await store.saveDb(p, d); } if (p === me && !job) scanText(l.length); return l; }
const narrow = (n, d) => n && d.games.length && (d.games.length > n || d.games.length > 400);      // does this choice show something the usual page would not?
// positions looked at for every move, and again for every suspected mistake. mark: how good this analysis is, so a better one of the same game wins
const NODES = e => ({ quick: 20000, deep: 100000, mark: e.full ? 300 : 150 });
// several cores need the page to load once more, the first time. What was asked for is already noted, so it carries on by itself.
async function isolate() {
  const sw = navigator.serviceWorker; if (E.threaded() || !sw || !/github\.io$|^localhost$/.test(location.hostname) || +sessionStorage.getItem('ct.iso') > 1) return;
  const there = async () => !!(sw.controller || (await sw.getRegistration())?.active); if (!(await there())) await Promise.race([new Promise(ok => sw.addEventListener('controllerchange', ok, { once: true })), pause(15000)]); if (!(await there())) return; sessionStorage.setItem('ct.iso', +sessionStorage.getItem('ct.iso') + 1); location.reload(); await new Promise(() => {});
}
// after a number of games was chosen: all of them, not only the ones that were new
function ready(d, id, fresh) {
  const s = store.progress.saved[id], l = d.games.filter(g => g.t >= s.from && g.t <= s.to), ids = new Set(l.map(g => g.id)), now = l.filter(g => fresh.has(g.id)).length, k = s.kind, m = T.mistakes(d.errors.filter(e => ids.has(e.g)).length);
  return now === l.length ? T.finished(games(now), m, k && KIND[k][0]) : T.ready(games(l.length), now, l.length - now, m, k && KIND[k][0]);
}
async function scan(n) {
  if (job) return; const my = job = Date.now(), p = me, d = db, want = n || (d.want === 0 ? Infinity : d.want) || null, first = !d.full || !!want; if (want) { d.want = want === Infinity ? 0 : want; await store.saveDb(p, d); } $('nOnce').hidden = $('nEnd').hidden = true; scanText(0); $('nOpen').hidden = true; countBox(false); let pool = [], awake = null, stopped = false; hush(); free(); study.rest();
  try {
    say(T.fetching); const todo = await look(want); if (!todo.length) { d.full = true; d.short ||= todo.all; delete d.want; await store.saveDb(p, d); if (n && d.games.length) { const id = keep(n); if (narrow(n, d)) { job = 0; show(id); home(); } say(ready(d, id, new Set())); return; } say(d.games.length ? T.none(when(d.games.at(-1).t)) : T.empty(p.speed === 'all' ? '' : SPEED[p.speed])); return; }
    const total = todo.length, fresh = new Set(); let blank = 0, done = 0, bad = 0, next = 0; $('runBox').hidden = false; $('run').style.width = '0'; say(T.working(games(total))); if (total > 20) awake = await navigator.wakeLock?.request('screen').catch(() => null);      // a sleeping phone stops the engine
    await isolate(); let swap = false, part = ''; if (E.strong() && !(await E.haveFull())) { $('useLight').hidden = false; E.prepare(x => { if (job === my) { part = ' ' + T.sGetting(Math.round(x * 100)); tellDone(); } }).then(yes => { if (job !== my) return; $('useLight').hidden = true; part = ''; swap = yes; }); }      // the light engine starts at once, and the full one takes over when it is here
    const tellDone = () => say((done ? T.progress(done, total, first) : T.working(games(total))) + part), start = Date.now(); pool = await E.team(); let usual = pool[0];
    const work = async e => { while (next < total && job === my && !(swap && !e.full)) { const g = todo[next++], t = Date.now(); let r; try { r = await analyseGame(g, e, NODES(e)); } catch (x) { if (job === my) count('game', x); if (!e.full || job !== my) throw x; e.quit(); E.broken(); e = await E.light(); pool.push(e); r = await analyseGame(g, e, NODES(e)); } if (job !== my) return; count('game', 'ok', Date.now() - t); if (r.blank) { (d.blank ||= {})[g.id] = g.t; blank++; } else { store.addLocal(d, r); fresh.add(g.id); } d.updated = Math.floor(Date.now() / 1000); bad += r.errors.length; done++; $('run').style.width = done / total * 100 + '%'; tellDone(); if (done % Math.max(5, Math.round(d.games.length / 40)) === 0 || done === total) { await store.saveDb(p, d); if (me === p && !$('home').hidden) home(); } } };
    await Promise.all(pool.slice().map(work)); if (swap && next < total && job === my) { pool.forEach(e => e.quit()); usual = null; pool = await E.team(); swap = pool[0].full; await Promise.all(pool.slice().map(work)); }
    if (job !== my) { stopped = true; return; } count('analysis', 'ok', Date.now() - start); if (usual && total >= 10) E.setPace(usual, (Date.now() - start) / 1000 / total);
    d.full = true; d.short ||= todo.all; delete d.want; await store.saveDb(p, d); scanText(0); job = 0; let id = null; if (me === p && want && d.games.length) { id = keep(want); if (narrow(want, d)) show(id); } if (me === p && !$('home').hidden) home(); const k = plan(me === p ? cur() : d).focus?.kind, tail = blank ? ' ' + T.blank(blank) : ''; say(((id ? ready(d, id, fresh) : fresh.size ? T.finished(games(fresh.size), T.mistakes(bad), k && KIND[k][0]) : '') + tail).trim());
  } catch (x) { if (job === my) count('analysis', x); say(x.message === 'engine' ? T.noEngine : T.noSites); } finally { $('useLight').hidden = true; pool.forEach(e => e.quit()); awake?.release?.().catch(() => {}); if (job === my || !job) { job = 0; scanText(0); $('nOpen').hidden = false; $('runBox').hidden = true; } if (me === p && !stopped) catchUp().catch(() => {}); }
}
// quietly afterwards: the moves of older games, and the same count of mistakes for the people on the other side of the board
let quiet = null; const tried = new WeakSet(), hush = () => { const q = quiet; quiet = null; q?.pool.forEach(e => e.quit()); };
async function catchUp() {
  const away = () => !$('study').hidden || !$('train').hidden; if (quiet || job || !db || away()) return; const p = me, d = db, q = quiet = { pool: [] }, ok = () => quiet === q && me === p && db === d && !job;
  let moved = false; const told = () => { if (moved && ok()) say(T.renamed); };
  try {
    const was = plan(cur()).focus?.kind, renamed = await store.renew(d, ok);
    if (renamed) { for (const s of Object.values(store.progress.saved)) if (!s.gone && me === p) s.kind = topOf(within(s), d)?.kind || s.kind; await store.saveDb(p, d); if (me === p) { store.saveProgress(); moved = was && plan(cur()).focus?.kind !== was; if (!$('home').hidden) home(); } } if (!ok()) return;
    if (d.games.some(g => !g.m) && !tried.has(d)) { tried.add(d); const l = (await missing(p, { have: new Set(), full: false }, { first: Math.max(100, d.games.length) })).games, by = new Map(l.map(g => [g.id, g.moves.join(' ')])); for (const g of d.games) if (!g.m && by.has(g.id)) g.m = by.get(g.id); await store.saveDb(p, d); if (me === p && !$('openings').hidden) openings(); }
    const todo = d.games.slice(-100).filter(g => g.m && !g.f).reverse(), total = todo.length; let done = 0; if (!total || !ok()) return told();
    const team = await E.team(true); if (!ok()) return team.forEach(e => e.quit()); q.pool = team;
    await Promise.all(team.map(async e => { while (todo.length && ok()) { const g = todo.shift(), r = await analyseGame({ ...g, moves: g.m.split(' ') }, e, { quick: 20000, deep: 100000, mine: false, foe: true }); if (!ok()) return; g.f = r.game.f; if (!g.ev) g.ev = r.game.ev; done++; if (!job && db.games.length >= ENOUGH) say(T.vFill(done, total)); if (done % 10 === 0 || done === total) { await store.saveDb(p, d); if (!$('home').hidden) home(); if (done < total) say(T.vFill(done, total)); } } })); told();
  } finally { q.pool.forEach(e => e.quit()); if (quiet === q) quiet = null; }
}

// ---------- training ----------
const board = new Board($('board'), u => move?.(u)); let move = null, session = 0;
const ask = (t, p = '', m = '', tone = '') => { $('qT').innerHTML = t; $('qT').className = tone; $('qP').innerHTML = p; $('qM').innerHTML = m; };
const buttons = list => { $('act').innerHTML = list.map(([t, , c], i) => `<button data-i="${i}" class="${c || ''}">${t}</button>`).join(''); $('act').onclick = e => { const b = e.target.closest('button'); if (b) list[b.dataset.i][1](); }; };
const next = (t = T.go) => new Promise(ok => { buttons([[t, ok]]); $('act').firstChild.focus({ preventScroll: true }); });
const played = (extra = []) => new Promise(ok => { const end = v => { move = null; $('act').innerHTML = ''; ok(v); }; move = end; buttons(extra.map(([t, v]) => [t, () => end(v), 'alt'])); });
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const facts = e => T.facts(when(e.t), e.left != null && mv(clock(e.left)), e.spent != null && mv(e.spent));
const pause = ms => new Promise(f => setTimeout(f, ms)), stay = my => (my === session ? null : new Promise(() => {}));   // stops here if the player left meanwhile
let line = Promise.resolve(); const score = (fen, nodes = 200000) => study.answers()?.(fen, nodes) ?? (line = line.catch(() => {}).then(async () => (await Promise.race([local(), pause(20000).then(() => { throw new Error('engine'); })])).score(fen, nodes)));
const white = fen => fen.split(' ')[1] === 'w';
// how good is this move next to the best one? null when the engine does not answer
async function judge(fen, u, best) { try { const w = white(fen), a = await score(after(fen, u).fen()), b = await score(after(fen, best).fen()), pu = Math.round(chance(a, w)), pb = Math.round(chance(b, w)); return { a, pu, pb, mate: b.mate != null && b.mate > 0 === w, ok: pu >= pb - 8 }; } catch { return null; } }
function because(fen, u, x) {                                      // the reason in words
  const next = after(fen, u).fen(), m = x.reply && mv(san(next, x.reply)), who = (x.on || []).map(p => T.yours[p]), one = x.at && T.on(who[0], mv(x.at)), cost = x.lost ? ' ' + T.cost(x.lost) : '';
  switch (x.why) {
    case 'poison': return T.why.poison(one, m, mv(san(after(next, x.reply).fen(), x.back)), x.then, x.how);
    case 'into': return T.into(who[0], m) + (x.back ? ' ' + T.loseMore : x.got ? ' ' + T.onlyGot(T.piece[x.got]) : '');
    case 'ignored': case 'guard': case 'opened': case 'open': return T.why[x.why](one, m);
    case 'fork': case 'pin': return T.why[x.why](m, who[0], who[1]) + cost;
    case 'discovered': case 'attack': return T.why[x.why](m, who[0]) + cost;
    case 'more': return T.why.more(one, m) + cost;
    case 'missed': return T.why.missed(x.lost);
    case 'exchange': case 'quiet': return T.why[x.why](m) + cost;
    default: return T.why[x.why](m);
  }
}
const FOLLOW = ['poison', 'more', 'mate', 'fork', 'pin', 'discovered', 'attack', 'exchange', 'quiet', 'weaker', 'worse'], QUIET = ['stalemate', 'missed', 'missedMate', 'missedMore'];
// a wrong move: say so, say why, and let the player choose between another try and the answer
async function wrong(title, text, meta = '', follow = null) {
  const my = session; let run = 0; ask(title, text, meta, 'bad');
  const out = await new Promise(ok => buttons([[T.tryAgain, () => ok('again')], ...(follow ? [[T.playOut, async () => { const me = ++run; let f = follow.fen, said = []; board.show(at(f)); for (const u of follow.line) { await pause(said.length ? 900 : 350); if (me !== run || my !== session) return; said.push(san(f, u)); f = after(f, u).fen(); board.show(at(f), { last: u }); $('qM').innerHTML = mv(said.join(' ')); } }, 'alt']] : []), [T.showAnswer, () => ok('show'), 'alt']]));
  run++; return out;
}
async function reason(fen, u, best, after1, hadMate) {
  const x = explain(fen, u, best, after1, hadMate), next = after(fen, u).fen();
  if (x.why === 'more' && x.back) { const f = after(after(next, x.reply).fen(), x.back).fen(), then = await score(f).catch(() => null), how = then && poisoned(fen, u, x, then); if (how) { x.why = 'poison'; x.how = how; x.then = mv(san(f, then.pv[0])); x.line = [x.reply, x.back, ...then.pv.slice(0, how === 'mate' ? 5 : 3)]; } }
  return { x, next, text: because(fen, u, x) };
}
async function explained(fen, u, best, after1, hadMate) {
  const my = session; ask(T.checking); const { x, next, text } = await reason(fen, u, best, after1, hadMate); await stay(my);
  board.show(at(next), { last: u }); if (x.reply && !QUIET.includes(x.why)) board.arrows([[x.reply, 'opp']]); return { text, follow: FOLLOW.includes(x.why) && x.line.length > 1 ? { fen: next, line: x.line } : null };
}

async function reply(e, safe) {                                  // look at the opponent's answer first
  const my = session, me = e.fen.split(' ')[1], opp = me === 'w' ? 'b' : 'w', c = after(e.fen, e.mv), fen = c.fen(), name = mv(san(e.fen, e.mv)), catching = safe || e.kind === 'capture'; board.orient(me); board.show(at(e.fen), { instant: true }); await pause(350);
  for (let first = true; ; first = false) {
    await stay(my); board.show(c, { legal: legal(c), side: opp, last: e.mv }); board.arrows([[e.mv, 'you']]);
    ask(catching ? T.askCapture(name) : e.kind === 'mate' ? T.askMate(name) : T.askReply(name), catching ? T.moveOrNone : T.moveTheirs);
    const u = await played([...(catching ? [[T.safe, null]] : []), ...(first ? [] : [[T.showAnswer, 'show']])]), told = u === 'show', m = u && !told ? at(fen) : null, t = m && find(m, u); let ok = false, why = '', p1 = e.p1; if (m) board.show(after(fen, u), { last: u });
    if (safe) {
      if (!u || told) { ask(told ? T.safeIs : T.safeYes, T.safeYesText, '', told ? '' : 'good'); await next(); return first && !told; }
      const r = t.captured && takesBack(m, t); if (r) board.arrows([[r, 'you']]); why = !t.captured ? T.noCapture : r ? T.takeBack(mv(san(fen, u)), mv(san(after(fen, u).fen(), r))) : T.safeNoText;
      if (await wrong(t.captured ? T.safeNo : T.wrong, why) === 'show') { board.show(c, { last: e.mv }); ask(T.safeIs, T.safeYesText); await next(); return false; } continue;
    }
    const r = e.reply[0]; let show = r;
    if (!told) {
      if (!u) why = T.notSafeText;
      else if (u === r || (catching && u.slice(2, 4) === r.slice(2, 4)) || (catching && t.captured && exchange(m, t) >= 2) || (e.kind === 'mate' && after(fen, u).isCheckmate())) ok = true;
      else if (catching && !t.captured) why = T.noCapture;
      else {
        ask(T.checking); const s = await score(after(fen, u).fen()).catch(() => null); await stay(my); const p = s && Math.round(chance(s, me === 'w')), back = catching && t.captured && exchange(at(fen), find(at(fen), u)) <= 0 && takesBack(at(fen), find(at(fen), u));
        if (s && p <= e.p1 + 8) { ok = true; p1 = Math.min(p, e.p0); } else if (back) { board.arrows([[back, 'you']]); why = T.takeBack(mv(san(fen, u)), mv(san(after(fen, u).fen(), back))); } else if (s?.pv[0]) { board.arrows([[s.pv[0], 'you']]); why = T.youAnswer(mv(san(after(fen, u).fen(), s.pv[0])), wm(p)); } else why = T.stronger;
      }
      if (ok) show = u; else if (await wrong(u ? T.wrong : T.notSafe, why) === 'again') continue;
    }
    board.show(after(fen, show), { last: show }); board.arrows([[show, 'opp']]); const taken = c.get(show.slice(2, 4));
    ask(ok ? T.right : T.theirMove, T.drop(mv(san(fen, show)), e.kind === 'mate' ? T.mates : taken ? T.takes(T.piece[taken.type]) : T.best, wm(e.p0), wm(p1)), facts(e), ok ? 'good' : ''); await next(T.playBetter); return ok && first;
  }
}
async function better(e, title, hint = '') {                     // then play something that holds
  const my = session, me = e.fen.split(' ')[1], c = at(e.fen), best = e.best[0]; board.orient(me);
  for (let first = true; ; first = false) {
    board.show(c, { legal: legal(c), side: me }); ask(title, hint); const u = await played(first ? [] : [[T.showAnswer, 'show']]);
    let act = u;
    if (u !== 'show') {
      board.show(after(e.fen, u), { last: u }); let j = null, ok = e.ok.includes(u);
      if (!ok && u !== e.mv) { ask(T.checking); j = await judge(e.fen, u, best); await stay(my); ok = !!j?.ok || after(e.fen, u).isCheckmate(); }
      if (ok) { ask(T.great, u === best ? T.strongest : T.good(mv(san(e.fen, best))), facts(e), 'good'); await next(T.next); return first; }
      const mine = u === e.mv, name = mv(san(e.fen, u));
      if (!mine && !j) act = await wrong(T.notSure, T.notSureText);
      else { const x = mine ? await explained(e.fen, u, e.best, { pv: e.reply, mate: e.kind === 'mate' ? (me === 'w' ? -1 : 1) * (+e.why || 2) : null }, e.kind === 'missed' && e.why === 'mate') : await explained(e.fen, u, e.best, j.a, j.mate); act = await wrong(T.mistake(name), `${x.text} ${mine ? T.fell(wm(e.p0), wm(e.p1)) : T.falls(wm(j.pb), wm(j.pu))}`, mine ? `${T.sameMove} ${facts(e)}` : '', x.follow); }
      if (act === 'again') continue;
    }
    board.show(c); board.arrows([[best, 'best']]); ask(T.answer, T.bestWas(mv(san(e.fen, best))), facts(e)); await next(T.next); return false;
  }
}
async function puzzle([id, fen, moves]) {
  const my = session, m = moves.split(' '), c = at(fen), side = white(fen) ? 'b' : 'w'; board.orient(side); board.show(c, { instant: true }); await pause(400); await stay(my); let ok = true, f = after(fen, m[0]).fen(); board.show(at(f), { last: m[0] });
  const end = m.reduce((x, u) => after(x, u).fen(), fen), mates = at(end).isCheckmate();
  for (let i = 1; i < m.length; i += 2) for (let first = true; ; first = false) {
    const p = at(f); board.show(p, { legal: legal(p), side, last: m[i - 1] }); ask(i > 1 ? T.goOn : mates ? T.mateHere : T.winHere, T.puzzleNote); const u = await played(first ? [] : [[T.showAnswer, 'show']]);
    if (u === m[i] || (u !== 'show' && after(f, u).isCheckmate())) { f = after(f, u).fen(); board.show(at(f), { last: u }); if (m[i + 1]) { await pause(450); await stay(my); f = after(f, m[i + 1]).fen(); } break; }
    ok = false; let act = u;
    if (u !== 'show') { board.show(after(f, u), { last: u }); ask(T.checking); const j = await judge(f, u, m[i]); await stay(my); const x = j && await explained(f, u, m.slice(i), j.a, mates); act = await wrong(T.wrong, x ? x.text + (j.pb - j.pu > 2 ? ' ' + T.falls(wm(j.pb), wm(j.pu)) : '') : T.notSolution, '', x?.follow); }
    if (act === 'again') continue;
    board.show(p); board.arrows([[m[i], 'best']]); ask(T.answer, T.solution(mv(san(f, m[i])))); await next(T.next); return false;
  }
  ask(T.right, T.puzzleDone, '', 'good'); await next(T.next); return ok;
}
async function solve(x) {
  if (x.puz) return puzzle(x.puz); if (x.safe) return reply(x.safe, true); if (x.end) return endgame.solve(x.end); const e = x.err;
  if (['capture', 'tactic', 'mate'].includes(e.kind) && e.reply.length) { const a = await reply(e), b = await better(e, T.nowBetter, T.nowBetterText); return a && b; }
  if (e.kind === 'missed') return better(e, e.why === 'mate' ? T.mateHere : T.winHere, T.yourGame);
  return better(e, T.whatBetter(mv(san(e.fen, e.mv))), T.fell(wm(e.p0), wm(e.p1)));
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const due = (list, id) => { const now = Date.now(), C = store.progress.cards; return [...list.filter(x => C[id(x)]?.due <= now).sort((a, b) => C[id(a)].due - C[id(b)].due), ...shuffle(list.filter(x => !C[id(x)]).sort((a, b) => (b.t / 86400 + (b.p0 - b.p1) / 4 || 0) - (a.t / 86400 + (a.p0 - a.p1) / 4 || 0)).slice(0, 40)), ...shuffle(list.filter(x => C[id(x)]?.due > now))]; };
function build(kind) {
  const list = cur(), seen = once && new Set(list.games.map(g => g.id)), db = { errors: list.errors.filter(e => !seen || seen.has(e.g)), safe: list.safe.filter(e => !seen || seen.has(e.g)) };
  const own = due(db.errors.filter(e => e.kind === kind && e.p0 >= 30), e => e.id).map(e => ({ id: e.id, err: e }));
  if (kind === 'capture') return shuffle([...own.slice(0, 7), ...due(db.safe, s => s.id).slice(0, 3).map(s => ({ id: s.id, safe: s }))]);
  const pz = { missed: ['free', 'fork', 'pin', 'discovered', 'trap'], mate: ['mate'] }[kind];
  if (pz) return shuffle([...own.slice(0, 6), ...due(pz.flatMap(k => puzzles[k] || []), p => 'pz' + p[0]).slice(0, 4).map(p => ({ id: 'pz' + p[0], puz: p }))]);
  return own.slice(0, 10);
}
let current;
let ret = 'home'; async function train(kind, items = build(kind), from = 'home') { ret = from;
  const my = ++session; current = kind; view('train'); $('play').hidden = false; $('done').hidden = true; local().catch(() => {}); let good = 0; const marks = items.map(() => ''); const dots = i => $('dots').innerHTML = marks.map((m, j) => `<i class="${m || (j === i ? 'c' : '')}"></i>`).join('');
  for (const [i, x] of items.entries()) { dots(i); const ok = await solve(x); if (my !== session) return; answer(x.id, ok); marks[i] = ok ? 'y' : 'n'; if (ok) good++; }
  dots(-1); $('play').hidden = true; $('done').hidden = false; $('again').hidden = !kind; $('back').textContent = ret === 'home' ? T.back : T.go; $('dN').innerHTML = mv(`${good}/${items.length}`); $('dT').textContent = good === items.length ? T.all : good >= items.length * .7 ? T.nice : T.retry; $('dP').textContent = kind === 'capture' ? T.endCapture : T.endOther; store.sync().catch(() => {});
}
// The browser's Back goes to the page before, not out of the site.
let here = null, popped = false; function trail(v) { if (v === here) return; if (!here) count('load', 'ok', performance.now()); const s = { v }; if (!here || popped) history.replaceState(s, ''); else history.pushState(s, ''); here = v; }
addEventListener('popstate', e => {
  const open = document.querySelector('dialog[open]'); if (open) { history.pushState({ v: here }, ''); return; }
  let v = e.state?.v; if (!v) return; if (v === 'train') v = ret; if (!['start', 'openings', 'endings'].includes(v) && !db && !(v === 'study' && study.isOpen())) v = 'start'; if (v === 'study' && !study.isOpen()) v = 'games';
  popped = true; try { if (v === 'start') startPage(); else { view(v); if (v === 'study') study.resume(); } } finally { popped = false; }
});
function view(v) {
  if (v === 'games' && !db) return startPage(); trail(v);
  if (v === 'study' || v === 'train') hush(); if (v === 'study' && E.phone) free();
  if (v !== 'study') study.leave(); for (const k of ['start', 'home', 'games', 'study', 'openings', 'endings', 'me', 'train']) $(k).hidden = k !== v; $('bar').hidden = v === 'train' || v === 'start' || !db; $('sList').textContent = db ? T.sList : T.back; for (const [b, l] of [['toHome', 'home'], ['toGames', 'games study'], ['toOpen', 'openings'], ['toEnd', 'endings'], ['toMe', 'me']]) $(b).className = 'link' + (l.split(' ').includes(v) ? ' on' : ''); scrollTo(0, 0);
  if (v !== 'train') { session++; move = null; } if (v === 'home') home(); if (v === 'me') account(); if (v === 'games') gamesPage(); if (v === 'openings') openings(); if (v === 'endings') endgame.page(); if (!job && db && ['home', 'games', 'openings', 'endings'].includes(v)) { clearTimeout(view.t); view.t = setTimeout(() => catchUp().catch(() => {}), 2500); }
}

// ---------- your games ----------
let shown = 30, filter = 'all'; const badOf = () => { const n = {}; for (const e of db.errors) n[e.g] = (n[e.g] || 0) + 1; return n; };
function gamesPage() {
  const n = badOf(), F = { all: () => true, L: g => g.res === 'L', W: g => g.res === 'W', worst: () => true }; $('gMsg').textContent = ''; $('gPick').innerHTML = ['all', 'L', 'W', 'worst'].map(k => `<button type="button" class="alt" data-k="${k}" aria-pressed="${k === filter}">${T.gFilter[k]}</button>`).join('');
  const l = db.games.filter(F[filter]).reverse(); if (filter === 'worst') l.sort((a, b) => (n[b.id] || 0) - (n[a.id] || 0)); $('gMore').hidden = l.length <= shown;
  $('gList').innerHTML = l.slice(0, shown).map(g => `<button class="row" data-g="${esc(g.id)}"><span class="r ${g.res}">${T.res[g.res]}</span><span>${when(g.t)}${g.speed ? T.comma + SPEED[g.speed] : ''} ${T.vs} ${mv(g.opp ?? '?')}</span><span>${n[g.id] ? T.mistakes(n[g.id]) : ''}</span>${g.o ? `<small>${esc(g.o.slice(4))}</small>` : ''}</button>`).join('') || `<p>${T.gNone}</p>`; nameGames().then(x => x && !$('games').hidden && gamesPage());
}
// opening names, worked out once per game and kept with it
let naming = false; async function nameGames() {
  const d = db, todo = d.games.filter(g => g.m && g.o == null); if (!todo.length || naming) return false; naming = true; try { const names = await study.openingNames(); for (const [i, g] of todo.entries()) { const o = openingOf(fensOf(g.m.split(' ').slice(0, 36)), names); g.o = o ? `${o.eco} ${o.name}` : ''; if (i % 25 === 24) await pause(0); } await store.saveDb(me, d); return d === db; } finally { naming = false; }
}

// ---------- your openings ----------
let side = 'w', tab = 'learn'; function openings() {
  const mine = tab === 'mine' && !!db; $('oBack').hidden = !!db; $('oTab').hidden = !db; $('oText').textContent = mine ? T.oText : T.lText; $('oLearn').hidden = mine; $('oList').hidden = !mine; $('oMsg').textContent = ''; $('oPick').innerHTML = ['w', 'b'].map(k => `<button type="button" class="alt" data-k="${k}" aria-pressed="${k === side}">${T.oSide[k]}</button>`).join('');
  $('oTab').innerHTML = ['learn', 'mine'].map(k => `<button type="button" class="alt" data-k="${k}" aria-pressed="${(k === 'mine') === mine}">${T.lTab[k]}</button>`).join(''); if (mine) results(); else lessons();
}
function results() {
  const early = {}; for (const e of db.errors) if (e.ply < 30) (early[e.g] ||= []).push(e);
  const by = new Map(); for (const g of db.games) if (g.me === side && g.o) { const name = g.o.slice(4), fam = name.split(':')[0]; if (!by.has(fam)) by.set(fam, []); by.get(fam).push(g); }
  const pts = l => l.reduce((a, g) => a + (g.res === 'W' ? 1 : g.res === 'D' ? .5 : 0), 0), L = [...by].map(([fam, l]) => ({ fam, l, s: pts(l) / l.length, bad: l.flatMap(g => early[g.id] || []), mid: l.filter(g => g.ev?.length > 24).map(g => chance(unpack(g.ev[24]), side === 'w')) })); const N = Math.max(1, L.reduce((a, x) => a + x.l.length, 0)), avg = L.reduce((a, x) => a + x.s * x.l.length, 0) / N, usual = L.reduce((a, x) => a + x.bad.length, 0) / N, cost = x => x.l.length * (avg - x.s) + (x.bad.length - usual * x.l.length) / 4; L.sort((a, b) => cost(b) - cost(a));
  const many = L.filter(x => x.l.length >= 3), few = L.filter(x => x.l.length < 3), left = db.games.some(g => g.o == null); $('oMsg').textContent = L.length ? '' : left ? T.oWait : T.gNone;
  const row = x => { const c = k => x.l.filter(g => g.res === k).length, v = new Map(); for (const g of x.l) { const n = g.o.slice(4); if (!v.has(n)) v.set(n, []); v.get(n).push(g); } return `<details class="op"><summary><b>${esc(x.fam)}</b><span>${T.oScore(mv(Math.round(x.s * 100) + '%'), games(x.l.length))}</span><small>${T.oBad(mv(n2(x.bad.length / x.l.length)))}${x.mid.length ? ' ' + T.oMid(mv(Math.round(x.mid.reduce((a, b) => a + b, 0) / x.mid.length) + '%')) : ''}</small><span class="wdl">${['W', 'D', 'L'].map(k => (c(k) ? `<i class="${k}" style="flex:${c(k)}"></i>` : '')).join('')}</span></summary>${v.size > 1 ? `<ul>${[...v].sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([n, l]) => `<li>${esc(n.includes(':') ? n.slice(n.indexOf(':') + 2) : T.oMain)}: ${T.oScore(mv(Math.round(pts(l) / l.length * 100) + '%'), games(l.length))}</li>`).join('')}</ul>` : ''}<div class="act">${x.bad.length ? `<button data-fam="${esc(x.fam)}">${T.oTrain(T.mistakes(x.bad.length))}</button>` : ''}${guideOf(x.fam) ? `<button class="alt" data-learn="${esc(guideOf(x.fam))}">${T.lThis}</button>` : ''}<button class="alt" data-g="${esc(x.l.at(-1).id)}">${T.oLast}</button></div></details>`; };
  $('oList').innerHTML = many.map(row).join('') + (few.length ? `<details class="op"><summary><b>${T.oFew}</b><span>${games(few.reduce((a, x) => a + x.l.length, 0))}</span></summary>${few.map(row).join('')}</details>` : ''); openings.of = Object.fromEntries(L.map(x => [x.fam, x.bad])); if (left) nameGames().then(x => x && !$('openings').hidden && openings());
}

// ---------- learning an opening ----------
let book = null, shownLines = 40; const opened = new Set(), guideOf = fam => book?.guides.find(g => g.side === side && g.of.includes(fam))?.id, cardOf = l => store.progress.cards[l.key], isDue = l => { const c = cardOf(l); return !!c && c.due <= Date.now(); };
const state = l => { const c = cardOf(l); return !c ? `<span>${T.lNew}</span>` : isDue(l) ? `<span class="due">${T.lAgainDue}</span>` : `<span class="ok">${T.lOk}</span>`; };
async function lessons() {
  if (!book) { $('oLearn').hidden = true; $('oMsg').textContent = T.moment; try { book = await O.load(); } catch (x) { count('openings', x); if (!$('openings').hidden) $('oMsg').textContent = T.lBad; return; } if (!$('openings').hidden) openings(); return; }
  const late = dueLines(); $('lDueBox').hidden = !late.length; $('lDue').textContent = T.lDue(late.length);
  $('lList').innerHTML = book.guides.filter(g => g.side === side).map(g => `<details class="op" data-id="${g.id}"${opened.has(g.id) ? ' open' : ''}><summary><b><bdi>${esc(g.name)}</bdi></b><span>${T.lKnown(mv(g.all.filter(l => cardOf(l)?.box > 0).length), mv(g.all.length))}</span><small>${O.tidy(g.idea[O.here])}</small></summary><p><b>${T.lPlanYou}</b>${O.tidy(g.you[O.here])}</p><p><b>${T.lPlanThey}</b>${O.tidy(g.they[O.here])}</p><div style="margin-bottom:18px">${g.lines.map(l => `<button class="ln" data-l="${esc(l.key)}"><b><bdi>${esc(l.name)}</bdi></b>${state(l)}${l.trap ? `<small>${T.lTrap}</small>` : ''}</button>${l.mid ? `<button class="ln mid" data-l="${esc(l.mid.key)}"><b>${T.lMid}</b>${state(l.mid)}<small>${T.lMidText}</small></button>` : ''}`).join('')}</div></details>`).join(''); library();
}
const dueLines = () => [...book.guides.flatMap(g => g.all), ...book.lines.w, ...book.lines.b].filter(isDue).sort((a, b) => cardOf(a).due - cardOf(b).due);
const row = (l, whole) => `<button class="ln" data-l="${esc(l.key)}"><b><bdi>${esc(whole ? l.name : O.rest(l.name) || T.lMain)}</bdi></b>${state(l)}<small><bdi>${esc(l.text)}</bdi>${l.chance == null ? '' : `<br>${T.lEnd(mv(l.chance + '%'))}`}</small></button>`;
function library() {
  const q = $('lFind').value.trim().toLowerCase().replace(/\d+\.+\s*/g, '').replace(/\s+/g, ' '), L = book.lines[side]; let more = false;
  if (q.length > 1) { const w = q.split(' '), l = L.filter(x => x.text.toLowerCase().startsWith(q) || w.every(k => x.name.toLowerCase().includes(k))); more = l.length > shownLines; $('lRest').innerHTML = l.slice(0, shownLines).map(x => row(x, true)).join('') || `<p>${T.lNone}</p>`; }
  else { const by = new Map(); for (const l of L) { const f = O.family(l.name); by.set(f, (by.get(f) || 0) + 1); } const l = [...by].sort((a, b) => b[1] - a[1]); more = l.length > shownLines; $('lRest').innerHTML = l.slice(0, shownLines).map(([f, k]) => `<details class="op" data-fam="${esc(f)}"${opened.has(f) ? ' open' : ''}><summary><b><bdi>${esc(f)}</bdi></b><span>${T.lLines(k)}</span></summary><div>${opened.has(f) ? linesOf(f) : ''}</div></details>`).join(''); }
  $('lMore').hidden = !more;
}
const family = f => book.lines[side].filter(l => O.family(l.name) === f), linesOf = f => family(f).map(l => row(l)).join('');
// a line, played through: first with every move shown, then from memory. list: what comes after it
async function learn(l, list, show = !(cardOf(l)?.box > 0)) {
  ret = 'openings'; const my = ++session; view('train'); $('play').hidden = false; $('done').hidden = true; $('dots').innerHTML = ''; ask(T.moment); buttons([]); local().catch(() => {}); const names = await study.openingNames(); await stay(my);
  const u = [], from = new Chess(); for (const m of l.before || []) from.move(m.san); const start = from.fen(); { const c = new Chess(start); for (const m of l.moves) { const x = c.move(m.san); u.push(x.from + x.to + (x.promotion || '')); } } const marks = l.moves.map((m, k) => k).filter(k => (k % 2 === 0) === (l.side === from.turn())).map(() => ''), dots = i => $('dots').innerHTML = marks.map((m, j) => `<i class="${m || (j === i ? 'c' : '')}"></i>`).join(''); let n = 0; dots(0);
  const page = { board, ask, played, wrong, pause, at, after, legal, san, mv, stay: () => stay(my) }, o = { fen: start, side: l.side, show, idea: l.before ? mv(l.name) : '',
    step: (fen, k) => { if (k >= u.length) return null; const x = names[spot(fen)]; if (x && !l.before) o.idea = mv(x.slice(4)); return { u: u[k], why: book.why(l.side, fen, l.moves[k].san), k }; },
    at: (k, slip) => { marks[n++] = slip ? 'n' : 'y'; dots(n); },
    check: async (fen, v, s) => { const name = mv(san(fen, v)), x = names[spot(after(fen, v).fen())]; if (x) return { note: T.lNamed(name, mv(x.slice(4))) }; ask(T.checking); const j = await judge(fen, v, s.u); await stay(my); if (!j) return { note: T.lOther(name) }; if (j.ok) return { note: T.lGood(name) }; const e = await explained(fen, v, u.slice(s.k), j.a, j.mate); return { title: T.mistake(name), text: `${e.text} ${T.falls(wm(j.pb), wm(j.pu))}`, follow: e.follow }; } };
  if (l.ideas && show) for (const [i, x] of l.ideas.entries()) { board.orient(l.side); board.show(from, { instant: true }); board.arrows(x.arrows); ask(T.lIdea(i + 1, l.ideas.length), O.tidy(x.why[O.here]), mv(l.name)); await next(i < l.ideas.length - 1 ? T.next : T.lPlan); await stay(my); }
  const r = await playThrough(page, o); if (!show) answer(l.key, !r.slips); const i = list.indexOf(l), then = list[i + 1], last = names[spot(r.fen)];
  ask(show ? T.lSeen : r.slips ? T.lSlips(r.slips) : T.lDone, [l.end?.[O.here] && O.tidy(l.end[O.here]), !show && r.slips && T.lSlipText].filter(Boolean).join(' '), mv(last && !l.before ? last.slice(4) : l.name), show || r.slips ? '' : 'good'); if (!show) store.sync().catch(() => {});
  const memory = [T.lMemory, () => learn(l, list, false)], after1 = then && [then.before === l.moves ? T.lToMid : T.lNext, () => learn(then, list)], study1 = [T.lStudy, () => { const all = [...(l.before || []), ...l.moves]; study.openText(all.map((x, k) => (k % 2 ? '' : k / 2 + 1 + '. ') + x.san).join(' '), { side: l.side, ply: all.length }); }];
  buttons([...(show ? [memory] : r.slips ? [[T.tryAgain, () => learn(l, list, false)]] : []), ...(after1 ? [after1] : []), ...(show ? [] : [[T.lSee, () => learn(l, list, true)]]), study1, [T.lBack, () => view('openings')]].map(([t, f], k) => [t, f, k ? 'alt' : '']));
}
$('oTab').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.k; openings(); } }; $('oBack').onclick = () => startPage(); $('aLearn').onclick = () => view('openings'); $('lDue').onclick = () => { const l = dueLines(); if (l.length) learn(l[0], l, false); };
const find1 = key => [...book.guides.flatMap(g => g.all), ...book.lines[side]].find(l => l.key === key);
$('oLearn').onclick = e => { const b = e.target.closest('[data-l]'); if (!b) return; const l = find1(b.dataset.l); learn(l, l.list || family(O.family(l.name))); };
$('oLearn').addEventListener('toggle', e => { const d = e.target, k = d.dataset.id || d.dataset.fam; if (!k) return; if (d.open) opened.add(k); else opened.delete(k); const box = d.dataset.fam && d.lastElementChild; if (box && d.open && !box.firstChild) box.innerHTML = linesOf(k); }, true);
$('lFind').oninput = () => { shownLines = 40; library(); }; $('lMore').onclick = () => { shownLines += 60; library(); };

// ---------- start: which site, which name ----------
let found = null; const tell = t => $('startMsg').textContent = t;
function startPage() {
  view('start'); found = null; $('toIn').hidden = !A.can || A.signedIn(); $('form').hidden = false; $('confirm').hidden = true; tell(''); const l = store.players(); $('knownBox').hidden = !l.length;
  $('known').innerHTML = l.map((p, i) => `<button type="button" data-i="${i}">${mv(p.name)}${T.comma}${SPEED[p.speed]}</button>`).join(''); $('known').onclick = e => { const b = e.target.closest('button'); if (b) open({ ...l[b.dataset.i] }); };
}
async function check() {
  const cc = $('inCc').value.trim().replace(/^@/, ''), li = $('inLi').value.trim().replace(/^@/, ''); if (!cc && !li) return tell(T.needName);
  for (const [u, s] of [[cc, 'Chess.com'], [li, 'Lichess']]) if (u && !goodName(u)) return tell(T.badName(s));
  $('check').disabled = true; tell(T.looking); const t0 = Date.now(); const speeds = {}, names = {};
  try {
    for (const [k, u, s] of [['cc', cc, 'Chess.com'], ['li', li, 'Lichess']]) { if (!u) continue; const r = await findPlayer(k, u); if (!r) return tell(T.notFound(u, s)); names[k] = r.name; for (const [q, v] of Object.entries(r.speeds)) (speeds[q] ||= []).push([s, v]); } count('player', 'ok', Date.now() - t0);
  } catch (x) { count('player', x); const p = { name: cc || li, ...(cc && { cc }), ...(li && { li }), speed: 'all' }; if (!store.live && (await fetch(`data/seed/${keyOf(p)}.json`).catch(() => ({}))).ok) return open(p); return tell(/ 429$/.test(x.message) ? T.busySite : T.noSites); } finally { $('check').disabled = false; }
  const l = SPEEDS.filter(q => speeds[q]); if (!l.length) return tell(T.noGames);
  const total = l.reduce((a, q) => a + speeds[q].reduce((x, y) => x + y[1].games, 0), 0); found = { name: names.cc || names.li, ...(names.cc && { cc: names.cc }), ...(names.li && { li: names.li }), speed: 'all' }; tell('');
  $('form').hidden = true; $('confirm').hidden = false; { const join = A.can && !A.signedIn(); $('begin').textContent = join ? T.beginNew : T.begin; $('guest').hidden = $('joinNote').hidden = !join; } $('knownBox').hidden = true; $('cfText').innerHTML = T.found(mv(found.name));
  const draw = () => { $('speeds').innerHTML = ['all', ...l].map(q => `<button type="button" data-q="${q}" aria-pressed="${q === found.speed}">${SPEED[q]}<small>${q === 'all' ? games(total) : speeds[q].map(([s, v]) => `${s} ${mv(v.rating)}`).join('<br>')}</small></button>`).join(''); }; draw(); $('speeds').onclick = e => { const b = e.target.closest('button'); if (b) { found.speed = b.dataset.q; draw(); many(); } };
  amount = USUAL; const many = () => { const have = found.speed === 'all' ? total : speeds[found.speed].reduce((x, y) => x + y[1].games, 0); counts($('n0'), amount, n => { amount = n; many(); }, have); $('n0Text').textContent = minutes(Math.min(amount, have)); }; many(); $('begin').focus();
}
// how many games this time: ready numbers, or one you type. Used once and not kept.
let amount = USUAL; const minutes = n => { const m = Math.round(n * E.pace() / 60); return m < 90 ? T.nTime(m) : T.nHours((m / 60).toFixed(1).replace('.0', '')); };
function counts(el, now, pick, have = Infinity) {
  const list = [50, 100, 200, 500, 1000].filter(n => n < have), whole = now >= have || now === Infinity, own = !whole && !list.includes(now);
  el.innerHTML = [...list.map(n => [n, n, !whole && n === now]), [Infinity, T.nAll(have), whole]].map(([n, l, on]) => `<button type="button" class="alt" data-n="${n}" aria-pressed="${on}">${l}</button>`).join('') + `<input type="number" inputmode="numeric" min="${LEAST}" max="${MOST}" placeholder="${T.nOther}" aria-label="${T.nOther}" value="${own ? now : ''}">`;
  el.onclick = e => { const b = e.target.closest('button'); if (b) pick(+b.dataset.n); }; el.querySelector('input').onchange = e => { const v = Math.round(+e.target.value); if (e.target.value !== '' && Number.isFinite(v)) pick(Math.max(LEAST, Math.min(MOST, v))); };
}
let sizes = {}; async function sizeOf(p) { if (sizes[p.key]) return sizes[p.key]; let n = 0; for (const [k, u] of [['cc', p.cc], ['li', p.li]]) if (u) { const r = await findPlayer(k, u); for (const [q, v] of Object.entries(r?.speeds || {})) if (p.speed === 'all' || p.speed === q) n += v.games; } return (sizes[p.key] = n); }
function countBox(show) { $('nBox').hidden = !show; $('nOpen').setAttribute('aria-expanded', !!show); if (!show) return; const p = me, have = sizes[p.key] || Infinity, n = Math.min(amount, have), add = n - db.games.length; counts($('n1'), amount, n => { amount = n; countBox(true); }, have); $('n1Text').textContent = n === Infinity ? '' : add > 0 ? minutes(add) : T.nReady; $('nGo').textContent = amount >= have || amount === Infinity ? T.nGoAll : T.nGo(amount);
  if (!sizes[p.key]) sizeOf(p).then(n => n && me === p && !$('nBox').hidden && countBox(true)).catch(() => {}); }
async function open(p, page = 'home', n = null) {
  hush(); once = null; countBox(false); job = 0; scanText(0); $('nOpen').hidden = false; $('runBox').hidden = true; say(''); me = await store.remember(p); db = await store.openDb(me); await store.openProgress(me); const v = !n && store.lastView(); if (v && within(store.progress.saved[v]).length) show(v); $('whoName').innerHTML = `${mv(me.name)}${T.comma}${SPEED[me.speed]}`; view(page); const mine = me;
  if (A.signedIn()) {                                             // first what the account already has, then what is new
    const empty = !db.games.length; if (empty) { $('fName').textContent = T.opening; $('fWhat').textContent = ''; }
    try { const r = await store.sync(); if (me !== mine) return; if (r.news) { if (!n && !once) { const v = store.lastView(); if (v) show(v); } redraw(); } } catch (e) { if (me !== mine) return; if (!$('home').hidden) home(); if (empty && !n && !e.status) return say(T.noServer); }
    if (!$('home').hidden) home(); store.auto(me).catch(() => {});
  }
  if (n || !db.full || db.want != null) scan(n); else { look().catch(() => {}); catchUp().catch(() => {}); }
}
const redraw = () => { if (!$('home').hidden) home(); if (!$('games').hidden) gamesPage(); if (!$('openings').hidden) openings(); if (!$('endings').hidden) endgame.page(); if (!$('me').hidden) account(); };

// ---------- my account ----------
const REASON = e => (e.name === 'NotAllowedError' || e.name === 'AbortError' ? T.noKey : e.name === 'InvalidStateError' ? T.hasKey : e.status === 0 ? T.noServer : e.status === 404 ? T.noAccount : e.status === 429 ? T.tooMany : e.message === 'code' ? T.badCode : e.status === 503 ? T.noRoom : T.failed);
const doing = async (out, f) => { $(out).textContent = T.moment; try { await f(); count('account'); if ($(out).textContent === T.moment) $(out).textContent = ''; } catch (e) { count('account', e); $(out).textContent = REASON(e); } };
function account() {
  $('health').hidden = !counting; $('meName').innerHTML = mv(me.name); $('meWhat').innerHTML = [me.cc && mv(`Chess.com: ${me.cc}`), me.li && mv(`Lichess: ${me.li}`), ].filter(Boolean).join('<br>');
  $('types').innerHTML = SPEEDS.map(q => `<button type="button" class="alt" data-q="${q}" aria-pressed="${q === me.speed}">${SPEED[q]}</button>`).join(''); for (const k of ['accMsg', 'autoMsg', 'inviteMsg', 'wipeMsg']) $(k).textContent = '';
  const on = A.signedIn(), old = A.expired(); $('accSec').hidden = !A.can; $('accText').textContent = old ? T.accOld : on ? T.accOn : T.accOff; $('accNote').textContent = on && !old && store.savedAt ? T.savedAt(clockOf(store.savedAt)) : ''; $('accNew').hidden = on; $('accIn').hidden = on && !old; $('accKey').hidden = $('accCode').hidden = $('accOut').hidden = !on || old; $('accKey').className = A.info()?.bare ? '' : 'alt';
  $('autoSec').hidden = !on || old; $('wipe').hidden = on; $('accDel').hidden = !on || old; if (on && !old) { const mine = me; $('autoText').textContent = T.moment; $('auto').hidden = $('autoNow').hidden = true; store.auto(me).then(showAuto).catch(() => { if (me === mine) $('autoText').textContent = T.noServer; }); }
}
const clockOf = t => new Intl.DateTimeFormat(T.date, { hour: 'numeric', minute: '2-digit' }).format(new Date(t));
let autoOn = false; function showAuto(r) { autoOn = r.on; $('auto').hidden = false; $('autoNow').hidden = !r.on || !r.now; $('autoText').textContent = r.on ? `${r.updated ? T.autoOn(when(r.updated)) : T.autoFirst}${r.now ? ' ' + T.autoTimes(clockOf(Date.UTC(2027, 0, 1, 1)), clockOf(Date.UTC(2027, 0, 1, 13))) : ''}` : T.autoOff; $('auto').textContent = r.on ? T.stop : T.start; $('auto').className = r.on ? 'alt' : ''; }
// the line on the main page for someone whose results are only on this device
function keepBox() { const old = A.expired(); $('keepSec').hidden = !A.can || (A.signedIn() && !old) || !!job; $('keepText').textContent = old ? T.accOld : T.keepText; $('keepNew').hidden = old; }
// a new account takes in what is already on this device; the recovery code is shown once
async function signUp(name) { const code = await A.register(name); showCode(code); store.later(0); store.auto(me).catch(() => {}); }
let codeDone = null; function showCode(code) { $('code').textContent = code; $('codeMsg').textContent = ''; $('codeBox').showModal(); return new Promise(ok => { codeDone = ok; }); }
$('codeBox').onclose = () => { $('code').textContent = ''; codeDone?.(); codeDone = null; };
let finishIn = null; function signInBox() { finishIn = null; $('inMsg').textContent = ''; $('inCode').value = ''; $('inForm').hidden = true; $('inKey').hidden = $('inOther').hidden = false; $('inText').textContent = T.inText; $('inBox').showModal(); }
const askCode = t => { $('inText').textContent = t; $('inForm').hidden = false; $('inKey').hidden = $('inOther').hidden = true; $('inMsg').textContent = ''; $('inCode').focus(); };
async function entered() {                                        // signed in: what this device had joins the account only if the person wants it
  $('inBox').close(); const here = store.players(); let theirs = new Set(); try { theirs = new Set((await A.get('profile')).players.map(p => p.key)); } catch (e) { if (e.status !== 404) return tell(T.noServer); }
  const extra = here.filter(p => !theirs.has(p.key)); if (extra.length && theirs.size) { $('joinText').innerHTML = T.joinText(extra.map(p => mv(p.name) + T.comma + SPEED[p.speed]).join(T.and)); $('joinBox').showModal(); const add = await new Promise(ok => { $('joinYes').onclick = () => ok(true); $('joinNo').onclick = () => ok(false); $('joinBox').oncancel = e => e.preventDefault(); }); $('joinBox').close(); if (!add) for (const p of extra) await store.wipe(p); }
  me = null; startPage(); tell(T.opening); try { await store.sync(); } catch { return tell(T.noServer); } const p = store.active(); if (p) await open({ ...p }); else tell(T.inNew);
}
async function share(text, url, out, msg, secret) { if (!secret) try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(url); $(out).textContent = msg; } catch { $(out).innerHTML = `<bdi style="overflow-wrap:anywhere;user-select:all">${esc(url)}</bdi>`; } }
// ---------- wiring ----------
$('form').onsubmit = e => { e.preventDefault(); check(); }; $('begin').onclick = async () => { if (!found) return; const p = found, n = amount; if (A.can && !A.signedIn()) { $('begin').disabled = true; tell(T.moment); try { const code = await A.register(p.name); count('account'); tell(''); await showCode(code); } catch (e) { count('account', e); return tell(REASON(e)); } finally { $('begin').disabled = false; } } open(p, 'home', n); }; $('guest').onclick = () => found && open(found, 'home', amount); $('nOpen').onclick = () => { const show = $('nBox').hidden; if (show) amount = USUAL; countBox(show); };
$('useLight').onclick = () => E.choose(false); $('nGo').onclick = () => { const n = amount; countBox(false); show(null); job = 0; home(); scan(n); }; $('nEnd').onclick = () => { show(null); home(); scrollTo(0, 0); };
$('saved').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.del) { const id = b.dataset.del; if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = T.delSure; setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.textContent = T.del; } }, 5000); return; } store.progress.saved[id] = { gone: 1 }; store.saveProgress(); if (once?.id === id) show(null); return home(); } if (job) return; show(b.dataset.id); home(); scrollTo(0, 0); }; $('redo').onclick = () => startPage();
$('change').onclick = () => startPage(); $('types').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.q !== me.speed) open({ name: me.name, ...(me.cc && { cc: me.cc }), ...(me.li && { li: me.li }), speed: b.dataset.q }); }; $('toMe').onclick = () => view('me'); $('toHome').onclick = () => view('home'); $('toGames').onclick = () => view('games'); $('toOpen').onclick = () => view('openings'); $('toEnd').onclick = () => view('endings');
$('gPick').onclick = e => { const b = e.target.closest('button'); if (b) { filter = b.dataset.k; shown = 30; gamesPage(); } }; $('gMore').onclick = () => { shown += 50; gamesPage(); }; $('gList').onclick = e => { const b = e.target.closest('[data-g]'); if (b) study.openGame(db.games.find(g => g.id === b.dataset.g)); };
const paste = (box, msg) => () => { const ok = study.openText($(box).value); if ($(box).value.trim()) count('paste', ok ? 'ok' : 'unreadable'); $(msg).textContent = ok ? '' : T.gBad; }; $('gGo').onclick = paste('gPaste', 'gMsg'); $('aGo').onclick = paste('aPaste', 'aMsg'); $('aEmpty').onclick = () => study.openEmpty(); $('gEmpty').onclick = () => study.openEmpty();
$('oPick').onclick = e => { const b = e.target.closest('button'); if (b) { side = b.dataset.k; shownLines = 40; openings(); } }; $('oList').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.g) return study.openGame(db.games.find(g => g.id === b.dataset.g)); if (b.dataset.learn) { tab = 'learn'; opened.add(b.dataset.learn); openings(); return document.querySelector(`#lList [data-id="${b.dataset.learn}"]`)?.scrollIntoView(); } train(null, due(openings.of[b.dataset.fam], x => x.id).slice(0, 10).map(x => ({ id: x.id, err: x })), 'openings'); };
$('start-train').onclick = () => train(plan(cur()).focus.kind); $('scan').onclick = async () => { if (!job) { show(null); return scan(); } const d = db, p = me; job = 0; delete d.want; if (d.games.length) d.full = true; await store.saveDb(p, d); if (me !== p) return; scanText(0); $('nOpen').hidden = false; $('runBox').hidden = true; home(); if (d.games.length < ENOUGH) say(T.stopped); }; $('quit').onclick = $('back').onclick = () => view(ret); $('again').onclick = () => train(current);
$('peek').onclick = () => train(peekItem.kind, [{ id: peekItem.id, err: peekItem }]);
$('queue').onclick = e => { const b = e.target.closest('button'); if (b) train(b.dataset.k); };
$('recent').onclick = e => { const b = e.target.closest('[data-e]'), o = e.target.closest('[data-g]'); if (o) return study.openGame(db.games.find(g => g.id === o.dataset.g)); if (b) { const x = db.errors.find(x => x.id === b.dataset.e); train(x.kind, [{ id: x.id, err: x }]); } };
$('autoNow').onclick = () => doing('autoMsg', async () => { try { await A.call('POST', '/update', {}); $('autoMsg').textContent = T.autoAsked; } catch (e) { if (e.status !== 429) throw e; $('autoMsg').textContent = T.autoWait; } });
$('auto').onclick = () => doing('autoMsg', async () => showAuto(await store.auto(me, !autoOn)));
$('accNew').onclick = () => doing('accMsg', async () => { await signUp(me.name); account(); }); $('keepNew').onclick = () => doing('keepMsg', async () => { await signUp(me.name); home(); });
for (const k of ['accIn', 'keepIn', 'toIn']) $(k).onclick = signInBox; $('inClose').onclick = () => $('inBox').close(); $('inOther').onclick = () => askCode(T.inCodeText);
$('inKey').onclick = () => doing('inMsg', async () => { const r = await A.login(); if (r === true) return entered(); finishIn = r; askCode(T.inNeedCode); });
$('inForm').onsubmit = e => { e.preventDefault(); doing('inMsg', async () => { await (finishIn || A.recover)($('inCode').value); $('inCode').value = ''; await entered(); if (A.info()?.bare && me) { view('me'); $('accMsg').textContent = T.movedKey; } }); };
$('accKey').onclick = () => doing('accMsg', async () => { await A.addPasskey(me.name); account(); $('accMsg').textContent = T.keyAdded; }); $('accCode').onclick = () => doing('accMsg', async () => { showCode(await A.freshCode()); });
$('codeCopy').onclick = async () => { try { await navigator.clipboard.writeText($('code').textContent); $('codeMsg').textContent = T.copied; } catch { $('codeMsg').textContent = T.copyBad; } }; $('codeOk').onclick = () => { $('codeBox').close(); $('code').textContent = ''; };
{ let forced = false; $('accOut').onclick = () => doing('accMsg', async () => { job = 0; if (!forced) try { await store.sync(true); } catch { forced = true; $('accMsg').textContent = T.outBad; $('accOut').textContent = T.outAnyway; return; } forced = false; $('accOut').textContent = T.signOut; await A.logout(); await store.wipeAll(); me = db = null; startPage(); }); }
$('invite').onclick = () => share(T.inviteShare, store.siteLink(), 'inviteMsg', T.inviteCopied);
for (const [b, t, f] of [['wipe', 'wipe', async () => { await store.wipe(me); }], ['accDel', 'accDel', async () => { await A.remove(); await store.wipeAll(); }]]) { let sure = 0; $(b).onclick = () => { if (!sure) { sure = setTimeout(() => { sure = 0; $(b).textContent = T[t]; }, 6000); $(b).textContent = b === 'wipe' ? T.sure : T.delAll; return; } clearTimeout(sure); sure = 0; $(b).textContent = T[t]; doing('wipeMsg', async () => { job = 0; await f(); me = db = null; startPage(); }); }; }
addEventListener('keydown', e => { if (!$('train').hidden && (e.key === 'Enter' || e.key === ' ') && e.target === document.body) { e.preventDefault(); $('act').querySelector('button:not(.alt)')?.click(); } });
for (const b of document.querySelectorAll('[data-lang]')) { b.textContent = T.other; b.onclick = switchLang; }
if (store.sourceLink) for (const k of ['source', 'source2']) { $(k).href = store.sourceLink; $(k).hidden = false; }
{ const b = new Board($('startBoard'), () => {}); b.show(new Chess('rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'), { instant: true }); b.arrows([['d1h5', 'you'], ['f6h5', 'opp']]); }
study.setup({ at, legal, san, after, mv, when, score, reason, pause, view, me: () => me, save: () => store.saveDb(me, db), speed: q => SPEED[q] || '', errors: id => db.errors.filter(e => e.g === id), train: e => train(null, [{ id: e.id, err: e }], 'study') });
const stage = () => { const my = session; return { board, ask, played, wrong, pause, at, after, san, legal, mv, stay: () => stay(my) }; };
endgame.setup({ db: () => db, cards: () => store.progress.cards, train: items => train(null, items, 'endings'), playThrough: o => playThrough(stage(), o), score: fen => score(fen, 400000), arrow: u => board.arrows([[u, 'opp']]), leave: () => view('endings'), ask, next, at, after, san, mv, when });
$('aEnd').onclick = () => view('endings'); $('eBack').onclick = () => startPage();
(async () => {
  if (moved && await (await import('./moved.js')).start({ say: showCode, doing })) return;
  const sent = /^#(in|in-ar|ar)$/.exec(location.hash)?.[1]; if (sent) history.replaceState(history.state, '', location.pathname);      // sent here by the old address
  fetch('data/puzzles.json').then(r => r.json()).then(x => { puzzles = x; }).catch(() => {});
  const p = store.active(); if (p) await open({ ...p }); else { startPage(); if (A.signedIn()) entered(); }
  if (/^in/.test(sent || '') && A.can && !A.signedIn()) { signInBox(); askCode(T.inCodeText); }
  if ('serviceWorker' in navigator && /github\.io$|^localhost$/.test(location.hostname)) {
    const ready = navigator.serviceWorker.register('sw.js').catch(() => null);       // once it is in charge, one reload lets the engine use several cores
    const again = () => { const busy = job || document.querySelector('dialog[open]') || !$('study').hidden || !$('train').hidden || (!$('start').hidden && ($('inCc').value || $('inLi').value)); if (self.crossOriginIsolated || +sessionStorage.getItem('ct.iso') > 1 || busy) return; sessionStorage.setItem('ct.iso', +sessionStorage.getItem('ct.iso') + 1); location.reload(); }; if (navigator.serviceWorker.controller) again(); else { navigator.serviceWorker.addEventListener('controllerchange', again); ready.then(r => r?.active && again()); }      // it can be there already without being in charge of this visit
  }
})();
addEventListener('hashchange', () => { if (/^#(me|add)=/.test(location.hash)) location.reload(); });
