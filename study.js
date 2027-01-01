// The analysis page: any game or position, with an engine that keeps going deeper.
import { Chess } from './vendor/chess.js'; import { Board } from './board.js'; import { Live, threaded, strong, isBroken, isGetting, haveFull, prepare, choose, team, phone, room, cloud } from './live.js';
import { chance, fensOf, pack, unpack, accuracy, openingOf, movesOf, THRESHOLD } from './core.js'; import { T, dress } from './text.js'; import { count } from './health.js';
const $ = id => document.getElementById(id), pct = x => Math.round(x) + '%', small = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } } };
let X, S = null, names = null, board, run = 0, reading = 0; const live = new Live(x => show(x)), sure = 18;             // sure: depth at which the live engine's word counts
export const openingNames = async () => (names ??= await fetch('data/openings.json').then(r => r.json()).catch(() => ({})));
export function setup(ctx) {
  X = ctx; board = new Board($('sBoard'), u => play(u)); const on = small.get('ct.engine') !== 'off'; live.wanted = on; haveFull().then(() => options()); room.freed = () => { if (!$('study').hidden && strong() && live.w && !live.big) { live.quit(); think(); } };      // the games are done: the full engine moves here
  $('sFirst').onclick = () => go(0); $('sPrev').onclick = () => go(S.ply - 1); $('sNext').onclick = () => go(S.ply + 1); $('sLast').onclick = () => go(S.path.length); $('sFlip').onclick = () => { S.up = S.up === 'w' ? 'b' : 'w'; if (!S.game) S.me = S.up; board.orient(S.up); draw(); };
  $('sBack').onclick = () => { const k = S.branch; S.path = S.moves; S.branch = null; S.fens = S.main; go(k); }; $('sTrain').onclick = () => X.train(S.err); $('sList').onclick = () => X.view('games');
  $('sOn').onclick = () => { live.wanted = !live.wanted; small.set('ct.engine', live.wanted ? 'on' : 'off'); think(); options(); };
  $('sMoves').onclick = e => { const b = e.target.closest('button'); if (b) go(+b.dataset.k); }; $('sLines').onclick = e => { const b = e.target.closest('button'); if (b) play(b.dataset.u); };
  $('sGraph').onpointerdown = e => { if (S.moves.length < 2) return; const r = $('sGraph').getBoundingClientRect(); if (S.branch != null) { S.path = S.moves; S.fens = S.main; S.branch = null; } go(Math.round((e.clientX - r.left) / r.width * S.moves.length)); };
  $('sFull').onclick = full; addEventListener('keydown', e => { if ($('study').hidden || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); go(S.ply + d); } else if (e.key === 'Home') go(0); else if (e.key === 'End') go(S.path.length); });
  document.addEventListener('visibilitychange', () => { if (!$('study').hidden) think(); }); new ResizeObserver(() => S && graph()).observe($('sGraph'));
}
export function leave() { run++; reading++; live.look(null); if (phone) live.quit(); }      // a phone has room for one full engine, so the next page gets it
export const rest = () => { if ($('study').hidden) live.quit(); };
// answers from the engine on this page. null when it is not here to ask.
export const answers = () => (!$('study').hidden && live.big ? live.score : null);
export const isOpen = () => !!S, resume = () => go(S.ply, true);
// ---------- opening something ----------
export async function openGame(g, ply = 0) {
  const my = ++run; X.view('study'); $('sTitle').textContent = T.sLoading; $('sWhat').textContent = ''; $('sBody').hidden = true;
  let m = g.m?.split(' '); if (!m) { const t = Date.now(); m = await movesOf(X.me(), g).then(m => { count('open', m ? 'ok' : 'gone', Date.now() - t); return m; }, x => { count('open', x); return null; }); if (my !== run) return; if (!m) { $('sTitle').textContent = T.sNoMoves; return; } g.m = m.join(' '); X.save(); }
  start({ moves: m, game: g, me: g.me, up: g.me, ev: g.ev?.length === m.length + 1 ? g.ev.slice() : null }, ply);
}
// Stockfish stops at a position that cannot exist, so those are turned down first
const real = f => { const c = new Chess(f), b = f.split(' ')[0], n = x => b.split(x).length - 1, t = c.turn(), side = l => n(l[0]) + Math.max(0, n(l[1]) - 2) + Math.max(0, n(l[2]) - 2) + Math.max(0, n(l[3]) - 2) + Math.max(0, n(l[4]) - 1) <= 8; return side('PNBRQ') && side('pnbrq') && !c.isAttacked(c.findPiece({ type: 'k', color: t === 'w' ? 'b' : 'w' })[0], t); };
export function openText(text, { side = 'w', ply = 0 } = {}) {                                 // a PGN or a FEN. false when it is neither
  const t = text.trim(); if (!t) return false;
  try { const c = new Chess(t); if (!real(c.fen())) return false; X.view('study'); start({ moves: [], from: c.fen(), me: c.turn(), up: c.turn() }, 0); return true; } catch { /* not a position */ }
  try { const c = new Chess(); c.loadPgn(t); const h = c.history({ verbose: true }), H = c.getHeaders?.() || {}; if (!h.length || !real(h[0].before)) return false; X.view('study'); start({ moves: h.map(m => m.from + m.to + (m.promotion || '')), from: h[0].before, me: side, up: side, title: [H.White, H.Black].every(x => x && x !== '?') ? `${H.White} ${T.vs} ${H.Black}` : '' }, ply); return true; } catch { return false; }
}
export const openEmpty = () => { X.view('study'); start({ moves: [], me: 'w', up: 'w' }, 0); };
function walk(from, moves) { if (!from || from === new Chess().fen()) return fensOf(moves); const c = new Chess(from), f = [c.fen()]; for (const u of moves) { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); f.push(c.fen()); } return f; }
async function start(o, ply) {
  S = { branch: null, ply: 0, ev: null, ...o }; S.main = S.fens = walk(S.from, S.moves); S.path = S.moves; S.san = S.moves.map((u, i) => X.san(S.main[i], u)); $('sBody').hidden = false; board.orient(S.up); if (!S.ev && S.moves.length) S.ev = Array(S.main.length).fill(null); const mine = S;
  const g = S.game; $('sTitle').textContent = g ? `${T.res[g.res]}, ${X.when(g.t)}` : S.title || (S.moves.length ? T.sGame : T.sPosition); $('sWhat').textContent = ''; go(ply, true);
  const o1 = openingOf(S.main, await openingNames()); if (S !== mine) return; S.book = o1?.ply || 0; $('sWhat').textContent = [g && `${[X.speed(g.speed), T.vs].filter(Boolean).join(' ')} ${g.opp ?? '?'}`, o1?.name].filter(Boolean).join(T.comma); draw();
  if (S.ev?.includes(null)) read(mine);
}
// a first quick pass over the whole game, for the graph and the marks
async function read(mine) {
  const t = Date.now(), my = ++reading, todo = mine.main.map((f, k) => k).filter(k => mine.ev[k] == null), total = todo.length; let done = 0, pool = []; const ok = () => my === reading && S === mine, next = async f => { const k = todo.shift(), s = await f(mine.main[k], 60000); if (!ok()) return; mine.ev[k] = s.over && s.mate != null ? Math.sign(s.mate) * 9999 : pack(s); $('sRead').textContent = ++done < total ? T.sReading(done, total) : ''; if (done % 6 === 0 || done === total) draw(); };
  try {
    if (strong() && await haveFull()) { await live.start(); while (ok() && todo.length && live.big) { if (note.busy || (live.on && live.now && live.now.depth < 12 && !live.now.done)) { await X.pause(60); continue; } await Promise.all(todo.slice(0, 8).map(() => next(live.score))); } }      // eight positions, then a moment for the board
    if (ok() && todo.length) { pool = await team(true); await Promise.all(pool.map(async e => { while (ok() && todo.length) { if (note.busy) { await X.pause(120); continue; } await next((f, n) => e.score(f, n)); } })); }
  } catch (x) { if (ok()) { $('sRead').textContent = ''; count('read', x); } } finally { pool.forEach(e => e.quit()); }
  if (ok() && !mine.ev.includes(null)) count('read', 'ok', Date.now() - t); if (ok() && mine.game && !mine.ev.includes(null)) { mine.game.ev = mine.ev.slice(); X.save(); } if (ok()) note();
}
// ---------- moving around ----------
function go(k, instant) {
  note.busy = 0;
  k = Math.max(0, Math.min(S.path.length, k)); if (S.branch != null && k <= S.branch) { S.path = S.moves; S.fens = S.main; S.branch = null; } S.ply = k;
  const c = X.at(S.fens[k]); board.show(c, { legal: X.legal(c), side: c.turn(), last: k ? S.path[k - 1] : null, instant }); $('sBack').hidden = S.branch == null; think(); draw(); note();
}
function play(u) {
  const k = S.ply; if (S.path[k] === u) return go(k + 1); const next = X.after(S.fens[k], u).fen(); if (S.branch == null) S.branch = k; S.path = [...S.path.slice(0, k), u]; S.fens = [...S.fens.slice(0, k + 1), next]; go(k + 1);
}
const value = k => { const l = live.seen.get(S.fens[k]); if (l && (l.depth >= sure || l.mate != null)) return l; const v = S.branch == null || k <= S.branch ? S.ev?.[k] : null; return v == null ? l || null : unpack(v); };
const drop = k => { const a = value(k - 1), b = value(k); if (!a || !b) return null; const w = S.fens[k - 1].split(' ')[1] === 'w'; return chance(a, w) - chance(b, w); };
const grade = d => (d == null ? '' : d >= 15 ? 'blun' : d >= THRESHOLD ? 'mist' : d >= 5 ? 'inac' : ''), MARK = { blun: '??', mist: '?', inac: '?!' };
// ---------- the engine panel ----------
function think() {
  const f = S.fens[S.ply], c = X.at(f), end = !X.legal(c).length; if (end) live.seen.set(f, { cp: c.isCheck() ? null : 0, mate: c.isCheck() ? (c.turn() === 'w' ? -1 : 1) : null, depth: 99, pv: [] });
  const over = end || c.isInsufficientMaterial(), rest = !live.wanted || document.hidden || over; upgrade(); live.look(rest ? null : f).then(() => options()).catch(x => { if (x.message === 'quit') return; if (isBroken() && !think.again) { think.again = true; options(); think(); } else options(T.noEngine); }); if (rest) { $('sLines').innerHTML = over ? `<p>${c.isCheckmate() ? T.sMate : T.sDraw}</p>` : ''; $('sDepth').textContent = live.wanted ? '' : T.sOff; bar(); return; }
  $('sLines').innerHTML = ''; $('sDepth').textContent = T.sThinking; bar(); S.cloud = null; const mine = S; clearTimeout(think.t); think.t = setTimeout(async () => { const x = await cloud(f); if (S === mine && S.fens[S.ply] === f && x) { S.cloud = x; const l = live.seen.get(f); if (!l || l.depth < x.depth) live.seen.set(f, { ...x.pv[0], depth: x.depth }); if (live.now?.fen === f) show(live.now); note(); } }, 700);
}
const label = s => (s.mate != null ? (s.mate < 0 ? '-' : '') + 'M' + Math.abs(s.mate) : (s.cp > 0 ? '+' : s.cp < 0 ? '−' : '') + (Math.abs(s.cp) / 100).toFixed(Math.abs(s.cp) >= 1000 ? 0 : 2));
function show(x) {
  if (!S || $('study').hidden || x.fen !== S.fens[S.ply]) return; const deep = S.cloud && S.cloud.depth > x.depth ? S.cloud : null, src = deep || x, num = n => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : Math.round(n / 1e3) + 'K');
  $('sDepth').textContent = deep ? T.sCloud(deep.depth, x.depth) : T.sDepth(x.depth, num(x.nps), live.threads);
  $('sLines').innerHTML = src.pv.filter(Boolean).slice(0, 3).map(p => { const c = X.at(x.fen), out = []; for (const u of p.pv.slice(0, 10)) { try { const n = c.moveNumber(), w = c.turn() === 'w', m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push((w ? n + '. ' : out.length ? '' : n + '... ') + m.san); } catch { break; } } return `<button type="button" data-u="${p.pv[0]}"><b class="${(p.mate ?? p.cp) >= 0 ? 'w' : 'b'}">${label(p)}</b><bdi>${out.join(' ')}</bdi></button>`; }).join('');
  const b = src.pv[0]?.pv[0]; board.arrows(b ? [[b, 'best']] : []); bar(); if (x.depth === sure || x.depth === 24) { draw(); note(); }
}
function bar() { const v = value(S.ply), c = X.at(S.fens[S.ply]), p = c.isCheckmate() ? (c.turn() === 'w' ? 0 : 100) : v ? chance(v, true) : 50, el = $('sBar').firstChild; el.style.height = p + '%'; $('sBar').className = 'bar8' + (S.up === 'b' ? ' up' : ''); $('sBar').title = v ? label(v) : ''; }
function options(msg = '') {
  const t = threaded(), s = strong(); $('sOn').textContent = live.wanted ? T.sPause : T.sResume; $('sFull').hidden = !t; $('sFull').textContent = s ? T.sLight : T.sFull; if (!msg && isGetting()) return;
  $('sFullText').textContent = msg || (!t ? '' : s ? (live.big ? T.sFullOn : options.have && live.w && live.on ? T.sFullBusy : '') : isBroken() ? T.sFullBad : T.sFullText);
}
// the full engine downloads once, while the light one is already at work, then takes its place
async function upgrade() {
  if (!strong() || live.big || upgrade.on) return; upgrade.on = true; const had = await haveFull(); try { if (had) return void (options.have = true); const yes = await prepare(p => { if (!$('study').hidden) $('sFullText').textContent = T.sGetting(Math.round(p * 100)); }); options.have = yes; options(); if (yes && !$('study').hidden) { live.quit(); think(); } } finally { upgrade.on = false; }
}
async function full() { await choose(!strong()); think.again = false; live.quit(); options(); think(); }
// ---------- what this move did ----------
async function note() {
  const my = ++note.n, k = S.ply, mine = S, fens = S.fens, stale = () => my !== note.n || S !== mine, put = (h, p = '', tone = '', err = null) => { $('sHead').innerHTML = h; $('sHead').className = tone; $('sText').innerHTML = p; S.err = err; $('sTrain').hidden = !err; }; if (!k) return S.moves.length ? summary(put) : put(T.sPosition, T.sPositionText);
  const u = S.path[k - 1], before = fens[k - 1], w = before.split(' ')[1] === 'w', name = `${X.mv(X.san(before, u))}`, d = drop(k), err = S.branch == null && S.game ? X.errors(S.game.id).find(e => e.ply === k - 1) || null : null; if (d == null) return put(name, S.branch == null ? T.sWaitRead : T.sWaitDeep);
  const own = (w ? 'w' : 'b') === S.me, g = grade(d); if (!g) { const b = live.seen.get(before); return put(name, k <= S.book && S.branch == null ? T.grade.book : b && b.pv?.[0] === u ? T.grade.best : T.grade.good, '', err); }
  put(`${name}<span>${MARK[g]}</span>`, `${T.grade[g]}. ${T.sChecking}`, g, err); await X.pause(250); if (stale()) return;
  const get = async f => { const l = live.seen.get(f); if (l && l.depth >= sure && l.pv?.length) return l; const r = await (answers() || X.score)(f, 300000), now = live.seen.get(f); if (!now || now.depth < sure) live.seen.set(f, { ...r, depth: sure }); return r; }; let a, b; note.busy = my; try { a = await get(before); if (stale()) return; b = await get(fens[k]); } catch { if (stale()) return; return put(`${name}<span>${MARK[g]}</span>`, `${T.grade[g]}.`, g, err); } if (stale()) return; if (grade(drop(k)) !== g && !note.twice) { note.twice = true; note.busy = 0; draw(); return note().finally(() => { note.twice = false; }); }      // the closer look says otherwise: mark the move again
  const p0 = pct(chance(a, w)), p1 = pct(chance(b, w)), best = a.pv[0], better = best && best !== u ? ' ' + T.sBetter(X.mv(X.san(before, best))) : ''; let text;
  if (own) text = (await X.reason(before, u, a.pv, b, a.mate != null && a.mate > 0 === w).catch(() => null))?.text || ''; else text = b.pv[0] ? T.sAnswer(X.mv(X.san(fens[k], b.pv[0]))) : ''; if (stale()) return;
  note.busy = 0; put(`${name}<span>${MARK[g]}</span>`, `${T.grade[g]}. ${text}${better} ${own ? T.falls(X.mv(p0), X.mv(p1)) : T.sTheirs(X.mv(pct(100 - chance(a, w))), X.mv(pct(100 - chance(b, w))))}`, g, err);
}
note.n = 0; note.busy = 0;
function summary(put) {
  if (!S.ev || S.ev.includes(null)) return put(T.sSummary, T.sWaitRead); const w = S.me === 'w', rows = [w, !w].map(side => { const n = { inac: 0, mist: 0, blun: 0 }; for (let k = side ? 1 : 2; k < S.main.length; k += 2) { const x = grade(chance(unpack(S.ev[k - 1]), side) - chance(unpack(S.ev[k]), side)); if (x) n[x]++; } return { acc: accuracy(S.ev, side), ...n }; });
  const who = S.game ? [T.sYou, T.sThem] : w ? [T.sWhite, T.sBlack] : [T.sBlack, T.sWhite]; put(T.sSummary, `<table><tr><td></td><th>${who[0]}</th><th>${who[1]}</th></tr>${[['acc', T.sAcc], ['inac', T.sMany.inac], ['mist', T.sMany.mist], ['blun', T.sMany.blun]].map(([k, l]) => `<tr><th>${l}</th>${rows.map(r => `<td>${k === 'acc' ? pct(r.acc) : r[k]}</td>`).join('')}</tr>`).join('')}</table>`);
}
// ---------- moves and graph ----------
function draw() {
  const main = S.branch == null, san = main ? S.san : S.path.map((u, i) => (i < S.branch ? S.san[i] : X.san(S.fens[i], u))), first = S.fens[0].split(' '), n0 = +first[5], black = first[1] === 'b'; let h = '';
  san.forEach((s, i) => { const j = i + (black ? 1 : 0); if (j % 2 === 0 || i === 0) h += `<i>${n0 + (j >> 1)}.${j % 2 ? '..' : ''}</i>`; const g = grade(drop(i + 1)); h += `<button type="button" data-k="${i + 1}" class="${g}${i + 1 === S.ply ? ' on' : ''}${!main && i >= S.branch ? ' alt' : ''}">${s}${g ? `<b>${MARK[g]}</b>` : ''}</button>`; }); $('sMoves').innerHTML = h; $('sMoves').hidden = !san.length;
  const on = $('sMoves').querySelector('.on'); if (on) { const m = $('sMoves'); m.scrollTop = on.offsetTop - m.clientHeight / 2; m.scrollLeft = on.offsetLeft - m.clientWidth / 2; } graph(); bar();
}
function graph() {
  const s = $('sGraph'), W = s.clientWidth, H = 96, N = S.moves.length; s.parentNode.hidden = N < 2; if (!W || N < 2 || !S.ev) return; const w = S.me === 'w', x = k => k / N * W, pts = S.ev.map((v, k) => (v == null ? null : [x(k), H - chance(unpack(v), w) / 100 * H])).filter(Boolean); if (pts.length < 2) { s.innerHTML = ''; return; }
  const P = pts.map(p => p.map(z => z.toFixed(1)).join(' ')).join('L'), at = Math.min(S.branch ?? S.ply, N); let dots = ''; for (let k = 1; k <= N; k++) { if (S.ev[k] == null || S.ev[k - 1] == null) continue; const side = S.main[k - 1].split(' ')[1] === 'w', d = chance(unpack(S.ev[k - 1]), side) - chance(unpack(S.ev[k]), side); if (d >= THRESHOLD && side === w) dots += `<circle cx="${x(k).toFixed(1)}" cy="${(H - chance(unpack(S.ev[k]), w) / 100 * H).toFixed(1)}" r="4.5" class="${grade(d)}"/>`; }
  s.innerHTML = `<rect width="${W}" height="${H}" class="bg"/><path d="M${pts[0][0]} ${H}L${P}L${pts.at(-1)[0].toFixed(1)} ${H}Z" class="fill"/><path d="M${P}" class="ln"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="mid"/>${dots}<line x1="${x(at)}" x2="${x(at)}" y1="0" y2="${H}" class="now"/>`;
}
export { live };
