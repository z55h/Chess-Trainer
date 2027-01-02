// The analysis shared by the server (scripts/update.mjs) and the browser ("analyse now").
// One copy of the rules, so both always agree on what counts as which mistake.
import { Chess } from './vendor/chess.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const NEAR = 3;                       // and from 3 points on it is worth a better look
export const THRESHOLD = 10;          // a move that costs 10+ points of winning chance is a mistake
export const WINDOW = 50;             // games used for "how often now"
export const KINDS = ['capture', 'missed', 'pawn', 'tactic', 'mate', 'plan', 'endgame', 'opening'];

const other = c => (c === 'w' ? 'b' : 'w');
export const sq = i => 'abcdefgh'[i & 7] + (8 - (i >> 4));
export const idx = s => (8 - +s[1]) * 16 + s.charCodeAt(0) - 97;
const legal = c => c._moves({ legal: true });
const uciOf = m => sq(m.from) + sq(m.to) + (m.promotion || '');
export const find = (c, uci) => legal(c).find(m => uciOf(m) === uci);
const isCap = m => !!m.captured;
// only the captures (and, when asked, new queens). The same moves as in legal(), without trying out all the others
const takes = (c, queens) => { const me = c._turn; return c._moves({ legal: false }).filter(m => { if (!m.captured && !(queens && m.promotion === 'q')) return false; c._makeMove(m); const ok = !c._isKingAttacked(me); c._undoMove(); return ok; }); };

// winning chance (0-100) for one side, from an engine score given for White
export function chance(score, white) {
  if (!score) return null;
  let p;
  if (score.mate != null) p = score.mate > 0 ? 100 : 0;
  else if (score.cp == null) return null;
  else p = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, score.cp)))) - 1);
  return white ? p : 100 - p;
}
export function material(c, color) {
  let s = 0;
  for (let i = 0; i < 120; i++) { if (i & 0x88) continue; const p = c._board[i]; if (p) s += VALUE[p.type] * (p.color === color ? 1 : -1); }
  return s;
}
// what a capture really wins once both sides have finished taking back on that square
export function exchange(c, m) {
  const got = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
  c._makeMove(m);
  let back = 0, best = null;
  for (const r of takes(c)) if (r.to === m.to && (!best || (VALUE[r.piece] || 100) < (VALUE[best.piece] || 100))) best = r;
  if (best) back = Math.max(0, exchange(c, best));
  c._undoMove();
  return got - back;
}
// plays out captures so a line that stops in the middle of a trade is finished properly
function settle(c, al, be, depth) {
  const me = c._turn, still = material(c, me);
  if (!depth) return still;
  const check = c.isCheck();
  let list;
  if (check) {
    list = legal(c);
    if (!list.length) return -99;
    if (list.length > 12 || depth < 3) list = list.filter(isCap);
    if (!list.length) return still;
  } else {
    if (still >= be) return still;
    al = Math.max(al, still);
    list = takes(c, true).filter(m => !m.captured || exchange(c, m) >= 0);
  }
  let best = check ? -99 : still;
  list.sort((a, b) => (b.captured ? VALUE[b.captured] : 9) - (a.captured ? VALUE[a.captured] : 9));
  for (const m of list) {
    c._makeMove(m); const v = -settle(c, -be, -al, depth - 1); c._undoMove();
    if (v > best) best = v; if (v > al) al = v; if (al >= be) break;
  }
  return best;
}
export function swing(fen, line, color) {
  const c = new Chess(fen, { skipValidation: true }), start = material(c, color);
  for (const u of line.slice(0, 10)) { const m = find(c, u); if (!m) break; c._makeMove(m); }
  const v = settle(c, -200, 200, 8);
  return (c._turn === color ? v : -v) - start;
}

const STEP = { n: [-33, -31, -18, -14, 14, 18, 31, 33], k: [-17, -16, -15, -1, 1, 15, 16, 17], b: [-17, -15, 15, 17], r: [-16, -1, 1, 16], q: [-17, -16, -15, -1, 1, 15, 16, 17] };
function reach(board, from) {
  const p = board[from], out = [];
  if (p.type === 'p') { for (const d of p.color === 'w' ? [-17, -15] : [15, 17]) if (!((from + d) & 0x88)) out.push(from + d); return out; }
  for (const d of STEP[p.type]) for (let t = from + d; !(t & 0x88); t += d) { out.push(t); if (board[t] || p.type === 'n' || p.type === 'k') break; }
  return out;
}
const guarded = (c, color, i) => c._attacked(color, i);
function forks(c, m) {                     // the pieces hit by a double attack, or null
  const me = c._turn, w = VALUE[m.piece]; c._makeMove(m); const hit = [];
  for (const t of reach(c._board, m.to)) { const p = c._board[t]; if (p && p.color !== me && (p.type === 'k' || VALUE[p.type] > w || (VALUE[p.type] >= 3 && !guarded(c, other(me), t)))) hit.push(p.type); }
  c._undoMove(); return hit.length >= 2 ? hit.sort((a, b) => (VALUE[b] || 99) - (VALUE[a] || 99)) : null;
}
// why the opponent's reply works, and which pieces it is about
function motif(c, m, victim) {
  const two = forks(c, m); if (two) return { why: 'fork', on: two };
  const opp = other(victim), before = c._board.slice();
  c._makeMove(m);
  try {
    const B = c._board;
    for (let s = 0; s < 120; s++) {
      if (s & 0x88 || !B[s] || B[s].color !== opp || !'brq'.includes(B[s].type) || s === m.to) continue;
      const old = before[s] ? reach(before, s) : [];
      for (const t of reach(B, s)) { const q = B[t]; if (old.includes(t) || !q || q.color !== victim) continue; if (q.type === 'k' || VALUE[q.type] >= 5 || (VALUE[q.type] >= 3 && !guarded(c, victim, t))) return { why: 'discovered', on: [q.type] }; }
    }
    const p = B[m.to];
    if (p && 'brq'.includes(p.type)) for (const t of reach(B, m.to)) {
      const q = B[t]; if (!q || q.color !== victim) continue;
      const X = B.slice(); X[t] = undefined; const seen = reach(B, m.to);
      for (const z of reach(X, m.to)) { const y = B[z]; if (seen.includes(z) || !y || y.color !== victim) continue; if ((y.type === 'k' || VALUE[y.type] >= 5 || VALUE[q.type] >= 5) && VALUE[q.type] >= 3) return { why: 'pin', on: [q.type, y.type] }; }
    }
    if (m.captured) return { why: 'exchange', on: [] };
    for (let s = 0; s < 120; s++) {
      const q = s & 0x88 ? null : B[s]; if (!q || q.color !== victim || VALUE[q.type] < 3) continue;
      const by = c.attackers(sq(s), opp); if (!by.length) continue;
      if (!guarded(c, victim, s) || VALUE[q.type] > Math.min(...by.map(a => VALUE[B[idx(a)].type] || 99))) return { why: 'attack', on: [q.type] };
    }
    return { why: 'quiet', on: [] };
  } finally { c._undoMove(); }
}
function passTurn(fen) { const f = fen.split(' '); f[1] = other(f[1]); f[3] = '-'; return f.join(' '); }

// What the side to move surely wins in material by playing the first move of this line, whatever the other side answers: at once, and, with `far`, at the latest with its second move.
// Every answer is tried on the board here. The rest of an engine's line is only one of many ways to go on, and it changes from one look to the next, so nothing may hang on it.
function surely(fen, line, far) {
  const c = new Chess(fen, { skipValidation: true }), me = c._turn, start = material(c, me); let most = 0;
  for (let k = 0; k <= (far ? 2 : 0); k++) {
    const m = line[k] && find(c, line[k]); if (!m) break; c._makeMove(m); if (k % 2) continue;
    const key = a => (a.captured ? 10 + VALUE[a.captured] - (VALUE[a.piece] || 10) / 10 : a.to === m.to || a.promotion ? 5 : VALUE[a.piece] >= 3 ? 1 : 0), all = legal(c).sort((a, b) => key(b) - key(a));      // the likely ways out first
    let worst = all.length ? 200 : c.isCheck() ? start + 99 : start;
    for (const a of all) { c._makeMove(a); worst = Math.min(worst, settle(c, start + most, worst, 6)); c._undoMove(); if (worst <= start + most) break; }
    most = Math.max(most, worst - start);
  }
  return most;
}
export const NAMES = 2;               // goes up when the rules below change, so that games named by older rules get their names again. See rename()
// before / after: { mate, pv } seen from White, for the position before and after the move. Only the first three moves of each pv count, and those are saved with every mistake.
// A lost pawn or piece counts when it falls by their second move. A win counts when it was there by your second move for a piece, and at once for a pawn.
export function classify(fen, uci, before, after, ply) {
  const start = new Chess(fen, { skipValidation: true }), c = new Chess(fen, { skipValidation: true }), me = c._turn, w = me === 'w', mv = find(c, uci), check = c.isCheck();
  const sign = m => (m == null ? null : w ? m : -m), m0 = sign(before.mate), m1 = sign(after.mate);
  let heavy = 0; for (let i = 0; i < 120; i++) if (!(i & 0x88) && start._board[i] && !'pk'.includes(start._board[i].type)) heavy += VALUE[start._board[i].type];
  const phase = heavy <= 20 ? 'endgame' : ply < 20 ? 'opening' : 'middle';
  const out = (kind, why = '') => ({ kind, why, phase });
  if (m1 != null && m1 < 0 && !(m0 != null && m0 < 0)) return out('mate', String(-m1));
  if (m0 != null && m0 > 0 && m0 <= 5 && !(m1 != null && m1 > 0)) return out('missed', 'mate');
  c._makeMove(mv); const next = c.fen(), reply = after.pv[0] ? find(c, after.pv[0]) : null, got = (mv.captured ? VALUE[mv.captured] : 0) + (mv.promotion ? VALUE[mv.promotion] - 1 : 0);
  const net = got - surely(next, after.pv, true), gain = surely(fen, before.pv, true);
  if (net <= -2 && gain - net >= 2) {
    if (reply.captured && exchange(c, reply) >= 2) {
      if (reply.to === mv.to) return out('capture', 'moved_into');
      let old = false;
      if (!check) { const p = new Chess(passTurn(fen), { skipValidation: true }); old = legal(p).some(m => m.to === reply.to && m.captured && exchange(p, m) >= 2); }
      return out('capture', old ? 'ignored' : 'unguarded');
    }
    const why = motif(c, reply, me).why;
    return why === 'exchange' || (reply.captured && got - surely(next, after.pv, false) <= -2) ? out('capture', 'exchange') : out('tactic', why);
  }
  if (gain - net >= 2) { const b = find(start, before.pv[0]); return out('missed', b && b.captured && exchange(start, b) >= 2 ? 'free' : 'tactic'); }
  if (surely(fen, before.pv, false) - net >= 1) return out('pawn');
  if (ply < 20) return out('opening');
  return out(heavy <= 20 ? 'endgame' : 'plan');
}
// The name of a saved mistake by the rules of today. What was saved with it is all it takes: no engine, and the same answer as a new analysis would give for these lines.
// A name that came from a mate stays: only the engine's score can tell that, and it is not kept.
export const rename = e => (e.kind === 'mate' || (e.kind === 'missed' && e.why === 'mate') ? { kind: e.kind, why: e.why, phase: e.phase } : classify(e.fen, e.mv, { mate: null, pv: e.best }, { mate: null, pv: e.reply }, e.ply));

// Why a move is wrong, from the engine's answer to it. Says nothing about what the right move was.
// best: the line that should have been played. after: { mate, pv } seen from White once the move is on the board.
export function explain(fen, uci, best, after, hadMate = false) {
  const was = new Chess(fen, { skipValidation: true }), c = new Chess(fen, { skipValidation: true }), me = c._turn, foe = other(me), mv = find(c, uci), got = mv.captured || null, check = c.isCheck();
  const base = (got ? VALUE[got] : 0) + (mv.promotion ? VALUE[mv.promotion] - 1 : 0); c._makeMove(mv); const next = c.fen(), reply = after.pv[0] ? find(c, after.pv[0]) : null;
  if (!reply) return { why: 'stalemate', line: [] };
  const out = { reply: after.pv[0], line: after.pv.slice(0, 8), got: null }, m1 = after.mate == null ? null : me === 'w' ? after.mate : -after.mate;
  if (m1 != null && m1 < 0) return { ...out, why: m1 === -1 ? 'mate1' : 'mate' };
  const net = base + swing(next, after.pv, me), gain = best.length ? swing(fen, best, me) : 0;
  if (net <= -1 && gain - net >= 1 && !hadMate) {
    const lost = -net, start = material(c, me), run = new Chess(next, { skipValidation: true }); let k = 0;
    for (const u of out.line) { const m = find(run, u); if (!m) break; run._makeMove(m); k++; if (material(run, me) - start + base <= net && !(out.line[k] && isCap(find(run, out.line[k]) || {}))) break; } out.line = out.line.slice(0, k);
    if (reply.captured && exchange(c, reply) >= Math.max(1, Math.min(3, lost - 1))) {
      const at = sq(reply.to), from = sq(reply.from), hit = { ...out, on: [reply.captured], at, line: out.line.slice(0, 2) };
      if (reply.to === mv.to) return { ...hit, why: 'into', got, back: after.pv[1]?.slice(2, 4) === at };
      if (!was._board[reply.to]) return { ...hit, why: 'open' };                                              // en passant
      if (!check && legal(new Chess(passTurn(fen), { skipValidation: true })).some(m => m.to === reply.to && m.captured && exchange(new Chess(passTurn(fen), { skipValidation: true }), m) >= 1)) return { ...hit, why: 'ignored' };
      if (was.attackers(at, me).includes(sq(mv.from)) && !c.attackers(at, me).includes(sq(mv.to))) return { ...hit, why: 'guard' };
      return { ...hit, why: !was.attackers(at, foe).includes(from) ? 'opened' : 'open' };
    }
    const why = motif(c, reply, me), at = sq(reply.to), retaken = after.pv[1]?.slice(2, 4) === at; if (!reply.captured) return { ...out, ...why, lost };
    if (retaken) return { ...out, why: 'exchange', on: [], lost }; if (['fork', 'discovered'].includes(why.why)) return { ...out, ...why, lost };
    return { ...out, why: 'more', on: [reply.captured], at, back: takesBack(c, reply), lost };      // back: you could take back, but the engine does not. See poisoned()
  }
  if (hadMate) return { ...out, why: 'missedMate' };
  if (gain - net >= 1) return { ...out, why: net > 0 ? 'missedMore' : 'missed', lost: gain - net };
  return { ...out, why: net === 0 ? 'weaker' : 'worse', line: out.line.slice(0, 5) };
}
// They took a piece and taking back does not work. `then` is the engine's answer to taking back; returns how that ends, or null if it was fine after all.
export function poisoned(fen, uci, x, then) {
  const c = new Chess(fen, { skipValidation: true }), me = c._turn, start = material(c, me); for (const u of [uci, x.reply, x.back]) c._makeMove(find(c, u));
  const m = then.mate == null ? null : me === 'w' ? then.mate : -then.mate; if (!then.pv.length) return null; if (m != null && m < 0) return 'mate';
  const total = material(c, me) + swing(c.fen(), then.pv, me) - start; return total < -x.lost ? 'more' : total === -x.lost ? 'back' : null;
}
// what the player takes back with when a capture wins nothing
export function takesBack(c, m) { c._makeMove(m); let best = null; for (const r of legal(c)) if (r.to === m.to && r.captured && (!best || (VALUE[r.piece] || 100) < (VALUE[best.piece] || 100))) best = r; c._undoMove(); return best && uciOf(best); }

// ---------- engine: the same UCI conversation with a native binary or a web worker ----------
export class Engine {
  constructor(send) { this.send = send; this.wait = null; this.multi = 1; }
  fail() { this.dead = true; const w = this.wait; this.wait = null; w?.no(new Error('engine')); }
  line(l) {
    const w = this.wait; if (!w) return;
    if (l.startsWith('info ') && l.includes(' pv ') && l.includes(' score ')) {
      const n = +(/ multipv (\d+)/.exec(l)?.[1] || 1), s = / score (cp|mate) (-?\d+)( lowerbound| upperbound)?/.exec(l);
      if (s && !(s[3] && w.best[n])) w.best[n] = { [s[1]]: +s[2], pv: l.split(' pv ')[1].trim().split(' ') };
    } else if (l.startsWith('bestmove') && w.kind === 'go') { this.wait = null; w.done(w.best); }
    else if (l === w.kind) { this.wait = null; w.done(); }
  }
  ask(cmd, kind) { return new Promise((done, no) => { if (this.dead) return no(new Error('engine')); this.wait = { kind, done, no, best: {} }; this.send(cmd); }); }
  async start(hash = 32) { await this.ask('uci', 'uciok'); this.send(`setoption name Hash value ${hash}`); await this.ask('isready', 'readyok'); }
  async raw(fen, nodes, multi) {
    if (multi !== this.multi) { this.send(`setoption name MultiPV value ${multi}`); this.multi = multi; }
    this.send(`position fen ${fen}`); return this.ask(`go nodes ${nodes}`, 'go');
  }
  async score(fen, nodes) {
    const c = new Chess(fen, { skipValidation: true });
    if (!legal(c).length) return { cp: c.isCheck() ? null : 0, mate: c.isCheck() ? (c._turn === 'w' ? -1 : 1) : null, pv: [], over: true };
    const b = (await this.raw(fen, nodes, 1))[1], k = c._turn === 'w' ? 1 : -1;
    return { cp: b.cp == null ? null : b.cp * k, mate: b.mate == null ? null : b.mate * k, pv: b.pv };
  }
  // every reply that keeps (almost) all of the winning chance
  async good(fen, nodes, slack = 6) {
    const w = fen.split(' ')[1] === 'w', k = w ? 1 : -1, r = await this.raw(fen, nodes, 8);
    const l = Object.values(r).map(b => [b.pv[0], chance({ cp: b.cp == null ? null : b.cp * k, mate: b.mate == null ? null : b.mate * k }, w)]);
    const top = Math.max(...l.map(x => x[1])); return l.filter(x => x[1] >= top - slack).map(x => x[0]);
  }
}

// ---------- players and games ----------
export const SPEEDS = ['all', 'bullet', 'blitz', 'rapid', 'classical', 'daily'];
const LICHESS = { all: 'ultraBullet,bullet,blitz,rapid,classical,correspondence', daily: 'correspondence' };   // chess.com calls it daily, Lichess correspondence
export const goodName = u => /^[\w-]{2,30}$/.test(u);
export const keyOf = p => `${p.cc ? 'cc-' + p.cc : 'li-' + p.li}${p.speed === 'blitz' ? '' : '-' + p.speed}`.toLowerCase();
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', same = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const moveList = c => c.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));

// an error in one word. Never its message: that can hold a name or a piece of an answer, and these words end up in public logs.
export function whyOf(e) {
  const m = String(e?.message || ''), s = e?.status || +(/^(?:cc|li|server) (\d+)$/.exec(m)?.[1] || 0); if (s) return s === 429 ? 'busy' : s === 404 || s === 410 ? 'gone' : 'http-' + s;
  if (m === 'engine' || m === 'download') return m; if (m === 'quit' || e?.name === 'AbortError' || e?.name === 'NotAllowedError') return 'cancelled'; if (e?.name === 'TimeoutError') return 'timeout'; if (e?.name === 'QuotaExceededError') return 'full';
  return m === 'net' || m === 'server 0' || /fetch|load failed|network/i.test(m) ? 'net' : e instanceof SyntaxError ? 'answer' : 'bug';
}
// does this account exist, and what does it play? null = no such player
export async function findPlayer(site, user, get = fetch) {
  const r = await get(site === 'cc' ? `https://api.chess.com/pub/player/${user.toLowerCase()}` : `https://lichess.org/api/user/${user}`);
  if (r.status === 404 || r.status === 410) return null; if (!r.ok) throw new Error(site + ' ' + r.status);
  const d = await r.json(), out = {}; if (d.disabled || d.closed) return null;
  if (site === 'li') { for (const s of SPEEDS.slice(1)) { const x = d.perfs?.[s === 'daily' ? 'correspondence' : s]; if (x?.games) out[s] = { rating: x.rating, games: x.games }; } return { name: d.username, speeds: out }; }
  const q = await get(`https://api.chess.com/pub/player/${user.toLowerCase()}/stats`); if (!q.ok) throw new Error('cc ' + q.status); const st = await q.json();
  for (const s of SPEEDS.slice(1)) { const x = st['chess_' + s]; if (x?.last) out[s] = { rating: x.last.rating, games: x.record.win + x.record.loss + x.record.draw, last: x.last.date }; }
  return { name: d.url?.split('/').pop() || d.username, speeds: out };
}
// newest first, at most `max`, only games after `since`
export async function chesscomGames(user, { since = 0, speed = 'all', max = 100, get = fetch } = {}) {
  const r = await get(`https://api.chess.com/pub/player/${user.toLowerCase()}/games/archives`); if (!r.ok) throw new Error('cc ' + r.status);
  const out = [], from = new Date(since * 1000).toISOString().slice(0, 7).replace('-', '/');
  for (const url of (await r.json()).archives.reverse()) {
    if (url.slice(-7) < from || out.length >= max) break;
    const month = await get(url); if (!month.ok) throw new Error('cc ' + month.status);
    for (const g of (await month.json()).games.reverse()) {
      if (out.length >= max || g.end_time <= since) break;
      if ((speed !== 'all' && g.time_class !== speed) || g.rules !== 'chess' || !g.pgn || (g.initial_setup && g.initial_setup !== START)) continue;
      const c = new Chess(); try { c.loadPgn(g.pgn); } catch { continue; }
      const white = same(g.white.username, user), a = white ? g.white : g.black, b = white ? g.black : g.white;
      const daily = g.time_class === 'daily', clock = daily ? [] : [...g.pgn.matchAll(/%clk (\d+):(\d+):([\d.]+)/g)].map(m => +m[1] * 3600 + +m[2] * 60 + +m[3]), [init, inc] = daily ? [null, 0] : g.time_control.split('+').map(Number);
      out.push({ id: 'cc' + g.url.split('/').pop(), url: g.url, t: g.end_time, speed: g.time_class, me: white ? 'w' : 'b', my: a.rating, opp: b.rating, res: a.result === 'win' ? 'W' : b.result === 'win' ? 'L' : 'D', how: a.result === 'win' ? b.result : a.result, init, inc: inc || 0, moves: moveList(c), clock });
    }
  }
  return out;
}
export async function lichessGames(user, { since = 0, speed = 'all', max = 100, get = fetch } = {}) {
  const r = await get(`https://lichess.org/api/games/user/${user}?perfType=${LICHESS[speed] || speed}&clocks=true${max < 1e6 ? '&max=' + max : ''}${since ? `&since=${since * 1000 + 1000}` : ''}`, { headers: { Accept: 'application/x-ndjson' } }); if (!r.ok) throw new Error('li ' + r.status);
  const out = [];
  for (const l of (await r.text()).split('\n')) {
    if (!l) continue; const g = JSON.parse(l); if (g.variant !== 'standard' || !g.moves) continue;
    const c = new Chess(), white = same(g.players.white.user?.name, user), P = g.players, a = white ? P.white : P.black, b = white ? P.black : P.white; for (const s of g.moves.split(' ')) c.move(s);
    out.push({ id: 'li' + g.id, url: 'https://lichess.org/' + g.id, t: Math.floor(g.createdAt / 1000), speed: g.speed === 'correspondence' ? 'daily' : g.speed === 'ultraBullet' ? 'bullet' : g.speed, me: white ? 'w' : 'b', my: a.rating, opp: b.rating, res: !g.winner ? 'D' : (g.winner === 'white') === white ? 'W' : 'L', how: g.status, init: g.clock?.initial ?? null, inc: g.clock?.increment ?? 0, moves: moveList(c), clock: (g.clocks || []).map(x => x / 100) });
  }
  return out;
}
// how many of the latest games to analyse at once: at least, the most one can type, and when nothing was chosen. Infinity: all of them.
export const LEAST = 20, MOST = 9999, USUAL = 100;
// how many of the latest games the choice of a mistake looks back on
export const wide = db => db.wide || 400;
// A game shorter than this many half-moves counts only when somebody made a mistake in it: a quick mate teaches a lot, a game someone walked away from teaches nothing and would only make the averages look better.
export const SHORT = 10;
// games of this player that are not in `have` yet. The first time (not `full`): the latest `first` games.
export async function missing(p, { have, full, last = {} }, { first = 100, get = fetch } = {}) {
  const jobs = [], since = s => (full ? last[s] || 0 : 0);
  if (p.cc) jobs.push(chesscomGames(p.cc, { since: since('cc'), speed: p.speed, max: first, get })); if (p.li) jobs.push(lichessGames(p.li, { since: since('li'), speed: p.speed, max: first, get }));
  const r = await Promise.allSettled(jobs); if (r.every(x => x.status === 'rejected')) throw r[0].reason;
  const failed = r.filter(x => x.status === 'rejected').map(x => x.reason);
  return { partial: failed.length > 0, failed, games: r.flatMap(x => x.value || []).sort((a, b) => b.t - a.t).slice(0, first).filter(g => g.moves.length >= 2 && !have.has(g.id)) };
}
export const lastOf = games => { const o = {}; for (const g of games) { const s = g.id.slice(0, 2); o[s] = Math.max(o[s] || 0, g.t); } return o; };
export function addGame(db, r) {
  let i = db.games.length; while (i && db.games[i - 1].t > r.game.t) i--; db.games.splice(i, 0, r.game); db.errors.push(...r.errors); if (r.safe) db.safe.push(r.safe);
}
export const emptyDb = () => ({ games: [], errors: [], safe: [] });

export const fensOf = moves => { const c = new Chess(), f = [c.fen()]; for (const u of moves) { c._makeMove(find(c, u)); f.push(c.fen()); } return f; };
// one number per position, seen from White: centipawns, or 10000 minus the moves to mate
export const pack = s => (s.mate == null ? Math.max(-3000, Math.min(3000, s.cp)) : s.mate === 0 ? 0 : Math.sign(s.mate) * (10000 - Math.abs(s.mate)));
export const unpack = v => (Math.abs(v) > 9000 ? { cp: null, mate: Math.sign(v) * (10000 - Math.abs(v)) } : { cp: v, mate: null });
// scores every position, re-checks each suspected mistake deeper, then names it
// foe: also count the opponent's mistakes, by the same rules, to compare with. mine: false does only that.
// Three looks, so that time goes where it matters: a glance at every position, a better look where a move seems to cost something, and a deep one before calling it a mistake.
// blank in the answer: a short game without a mistake on either side, which is not kept.
// From the last move to the first: what the engine learns about a position is then still in its memory for the one before it, which makes the glance as good as a much longer look.
export async function analyseGame(g, engine, { quick = 20000, deep = 100000, glance = Math.round(quick / 4), replies = Math.round(deep * .4), foe = false, mine = true, mark = Math.round(deep / 1000) } = {}) {
  const fens = fensOf(g.moves), seen = {}, had = {}, errors = [], f = {}, traps = [], short = mine && g.moves.length < SHORT; foe ||= short; let safe = null, n = 0;
  const at = async (k, nodes) => { if (!((had[k] || 0) >= nodes)) { seen[k] = await engine.score(fens[k], nodes); had[k] = nodes; } return seen[k]; }, choice = k => legal(new Chess(fens[k], { skipValidation: true })).length > 1;
  const known = !mine && g.ev?.length === fens.length; for (let k = fens.length - 1; k >= 0; k--) if (known) { seen[k] = { ...unpack(g.ev[k]), pv: [] }; had[k] = 1; } else await at(k, glance);      // the opponent's side of a game that was analysed before: the glance is already there
  for (const side of [mine && g.me, foe && other(g.me)]) for (let k = side === 'w' ? 0 : 1; side && k < g.moves.length; k += 2) {
    const own = side === g.me, white = side === 'w', cost = () => chance(seen[k], white) - chance(seen[k + 1], white), best = () => seen[k].pv[0] === g.moves[k]; if (own) n++;
    if (!choice(k)) continue;
    if (cost() >= NEAR && cost() < THRESHOLD * 2.5 && !best()) { await at(k + 1, quick); await at(k, quick); }
    if (cost() < THRESHOLD || best()) { if (own && k >= 14 && cost() < 3 && chance(seen[k + 1], white) > 25 && quietTrap(fens[k + 1], seen[k + 1], g.me)) traps.push(k); continue; }
    const b2 = await at(k + 1, deep), a2 = await at(k, deep), p0 = chance(a2, white), p1 = chance(b2, white);
    if (p0 - p1 < THRESHOLD || best() || (b2.over && b2.mate != null)) continue;
    const kind = classify(fens[k], g.moves[k], a2, b2, k); if (!own) { const x = (f[kind.kind] ||= [0, 0]); x[0]++; x[1] += Math.round(p0) - Math.round(p1); continue; }
    const left = g.clock?.[k] ?? null, prev = k >= 2 ? g.clock?.[k - 2] : g.init;
    errors.push({ id: g.id + '-' + k, g: g.id, t: g.t, ply: k, fen: fens[k], mv: g.moves[k], best: a2.pv.slice(0, 6), reply: b2.pv.slice(0, 6), p0: Math.round(p0), p1: Math.round(p1), ...kind, left: left == null ? null : Math.round(left), spent: left == null || prev == null ? null : +Math.max(0, prev - left + g.inc).toFixed(1), ok: await engine.good(fens[k], replies) });
  }
  for (let tries = 0; traps.length && !safe && tries < 3; tries++) { const [k] = traps.splice(Math.floor(Math.random() * traps.length), 1), b = await at(k + 1, quick); if (quietTrap(fens[k + 1], b, g.me) && chance(b, g.me === 'w') > 25) safe = { fen: fens[k], mv: g.moves[k] }; }      // one quiet moment to practise on, looked at again before it is used
  const { moves, clock, init, inc, ...keep } = g, ev = []; let v = 20; for (let k = 0; k < fens.length; k++) { if (seen[k]) v = seen[k].over && seen[k].mate != null ? Math.sign(seen[k].mate) * 9999 : pack(seen[k]); ev.push(v); }
  return { blank: short && !errors.length && !Object.keys(f).length, game: { ...keep, d: mark, v: NAMES, ...(mine && { n }), m: moves.join(' '), ev, ...(foe && { f }) }, errors, safe: safe && { id: g.id + '-safe', g: g.id, t: g.t, ...safe } };
}
// the moves of one game we only have the result of
export async function movesOf(p, g, get = fetch) {
  if (g.id.startsWith('li')) { const r = await get(`https://lichess.org/game/export/${g.id.slice(2)}?clocks=false&evals=false&opening=false`, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('li ' + r.status); const c = new Chess(); for (const s of (await r.json()).moves.split(' ')) c.move(s); return moveList(c); }
  const d = new Date(g.t * 1000), r = await get(`https://api.chess.com/pub/player/${p.cc.toLowerCase()}/games/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`); if (!r.ok) throw new Error('cc ' + r.status);
  const x = (await r.json()).games.find(x => 'cc' + x.url.split('/').pop() === g.id); if (!x) return null; const c = new Chess(); c.loadPgn(x.pgn); return moveList(c);
}
// you against the people you played, over the same games: how often each mistake happens to both
export function versus(db, last = wide(db)) {
  const G = db.games.filter(g => g.f).slice(-last), n = G.length; if (n < 30) return null; const mine = new Map(G.map(g => [g.id, {}])); for (const e of db.errors) { const x = mine.get(e.g); if (x) x[e.kind] = (x[e.kind] || 0) + 1; }
  const of = {}; for (const k of KINDS) { const d = G.map(g => (mine.get(g.id)[k] || 0) - (g.f[k]?.[0] || 0)), m = d.reduce((a, b) => a + b, 0) / n, se = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / n / (n - 1)); of[k] = { me: G.reduce((a, g) => a + (mine.get(g.id)[k] || 0), 0) / n, foe: G.reduce((a, g) => a + (g.f[k]?.[0] || 0), 0) / n, z: se ? m / se : 0 }; }
  return { n, of };
}
// how well a side played, 0 to 100, from the winning chance each move gave away (the formula Lichess publishes)
export function accuracy(ev, white) { let s = 0, n = 0; for (let k = white ? 0 : 1; k + 1 < ev.length; k += 2) { const d = Math.max(0, chance(unpack(ev[k]), white) - chance(unpack(ev[k + 1]), white)); s += Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669)); n++; } return n ? s / n : null; }
// a short stable name for a position, whatever the move order that led to it
export function spot(fen) { let h = 0x811c9dc5, g = 5381; for (const c of fen.split(' ').slice(0, 3).join(' ')) { h = Math.imul(h ^ c.charCodeAt(0), 0x01000193); g = (Math.imul(g, 33) + c.charCodeAt(0)) | 0; } return (h >>> 0).toString(36) + ((g >>> 0) % 1296).toString(36); }
export function openingOf(fens, names) { for (let k = Math.min(fens.length - 1, 36); k > 0; k--) { const x = names[spot(fens[k])]; if (x) return { eco: x.slice(0, 3), name: x.slice(4), ply: k }; } return null; }
// the opponent has captures here, but none of them wins anything
export function quietTrap(fen, after, me) {
  const c = new Chess(fen, { skipValidation: true }), caps = legal(c).filter(isCap);
  return caps.length >= 2 && caps.every(m => exchange(c, m) <= 0) && swing(fen, after.pv, me) >= 0;
}

// ---------- which mistake to work on ----------
export function rates(db, last = Infinity, upTo = Infinity) {
  const games = db.games.filter(g => g.t <= upTo).slice(-last), ids = new Set(games.map(g => g.id)), out = {};
  for (const k of KINDS) out[k] = { n: 0, cost: 0 };
  for (const e of db.errors) if (ids.has(e.g)) { out[e.kind].n++; out[e.kind].cost += e.p0 - e.p1; }
  for (const k of KINDS) { out[k].rate = out[k].n / Math.max(1, games.length); out[k].cost /= Math.max(1, games.length); }
  return { games: games.length, of: out };
}
export const ENOUGH = 20, SURE = 60;      // games before we name a mistake / before that choice is solid
// Worked out from the games themselves, so a phone and a PC with the same games always agree.
// db.start: when this person began. The first choice uses the games before it; after that every game counts.
export function plan(db) {
  const G = db.games, n = G.length, out = { focus: null, done: [] }; if (n < (db.full ? 5 : ENOUGH)) return out;
  const at = new Map(G.map((g, i) => [g.id, i + 1])), N = {}, C = {}; for (const k of KINDS) { N[k] = new Float64Array(n + 1); C[k] = new Float64Array(n + 1); }
  for (const e of db.errors) { const i = at.get(e.g); if (i) { N[e.kind][i]++; C[e.kind][i] += e.p0 - e.p1; } }
  for (const k of KINDS) for (let i = 1; i <= n; i++) { N[k][i] += N[k][i - 1]; C[k][i] += C[k][i - 1]; }
  const per = (A, a, b) => (A[b] - A[a]) / (b - a), two = x => +x.toFixed(2);
  const pick = j => { const a = Math.max(0, j - wide(db)), k = KINDS.filter(k => N[k][j] > N[k][a] && !out.done.some(d => d.kind === k)).sort((x, y) => per(C[y], a, j) - per(C[x], a, j))[0]; if (!k) return null; const base = two(per(N[k], a, j)); return { kind: k, at: j, base, goal: two(base / 2) }; };
  let i = G.findIndex(g => g.t > (db.start ?? Infinity)); if (i < 0) i = n; i = Math.min(n, Math.max(i, ENOUGH)); out.focus = pick(i);
  for (let j = i + 1; j <= n; j++) {
    const a = Math.max(0, j - WINDOW); out.done = out.done.filter(d => per(N[d.kind], a, j) <= d.base * .8);      // it came back
    const f = out.focus; if (!f) out.focus = pick(j); else if (j - f.at >= WINDOW && per(N[f.kind], a, j) <= f.goal) { out.done.push({ kind: f.kind, base: f.base }); out.focus = pick(j); }
  }
  return out;
}
// The next mistake in line, when it costs so nearly the same that the games behind the choice cannot tell them apart.
export function rival(db, f, done = []) {
  const G = db.games.slice(Math.max(0, f.at - wide(db)), f.at), n = G.length, at = new Map(G.map((g, i) => [g.id, i])), C = {}; for (const k of KINDS) C[k] = new Float64Array(n);
  for (const e of db.errors) { const i = at.get(e.g); if (i != null) C[e.kind][i] += e.p0 - e.p1; }
  const sum = a => a.reduce((x, y) => x + y, 0), k = KINDS.filter(k => k !== f.kind && !done.some(d => d.kind === k)).sort((x, y) => sum(C[y]) - sum(C[x]))[0]; if (!k || !sum(C[k])) return null;
  const d = C[f.kind].map((x, i) => x - C[k][i]), m = sum(d) / n, se = Math.sqrt(sum(d.map(x => (x - m) ** 2)) / n / Math.max(1, n - 1)); return m < se ? k : null;
}
