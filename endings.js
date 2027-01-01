// Endgames: which ones there are and in what order to learn them, how to recognise them in a player's games, and how to judge what the player already handles.
// Nothing here touches the page or the engine, so all of it can be tested by itself.
import { chance, unpack, idx } from './core.js';

// In the order to learn them. Every start position has the player to move. `w` is won for the player, `h` is a draw to hold.
// These are textbook positions. data/endgames.json adds positions from the Lichess puzzle database to each one.
// cut: how much winning chance still counts as winning when only the engine can tell. It thinks little of two lone minor pieces, although they win.
export const ENDINGS = [
  { id: 'queen', mate: true, w: ['5k2/8/4K3/8/8/8/1Q6/8 w', '7k/8/8/8/2K5/8/8/1Q6 w', '8/8/8/4k3/8/8/8/3QK3 w'] },
  { id: 'rook', mate: true, w: ['4k3/8/4K3/8/8/8/8/R7 w', '3k4/8/8/3K4/8/8/8/7R w', '8/8/8/3k4/8/8/8/R3K3 w', '8/8/8/4k3/8/8/8/K6R w'] },
  { id: 'pawn', w: ['4k3/8/4K3/4P3/8/8/8/8 w', '6k1/8/6K1/6P1/8/8/8/8 w', '2k5/8/8/1KP5/8/8/8/8 w', '8/8/4k3/8/4K3/8/4P3/8 w', '8/4k3/8/8/4K3/8/4P3/8 w'] },
  { id: 'pawnHold', h: ['7k/8/6KP/8/8/8/8/8 b', '8/8/8/4k3/4P3/4K3/8/8 b', '8/8/4k3/8/3PK3/8/8/8 b', '8/3k4/8/3PK3/8/8/8/8 b', '5k2/8/8/5PK1/8/8/8/8 b'] },
  { id: 'pawns', w: ['8/8/8/p1k5/P1P5/2K5/8/8 w', '8/ppp5/8/PPP5/8/6k1/8/7K w', '8/5p2/4k1p1/8/P3K1P1/5P2/8/8 w', '8/5kpp/8/4KP2/8/8/6PP/8 w', '8/1p3k2/p7/P1K3p1/1P4P1/8/8/8 w'] },
  { id: 'queenPawn', w: ['8/8/8/8/1K6/8/3pk3/7Q w', '8/8/8/6K1/8/8/3pk3/7Q w', 'K7/8/8/8/8/8/1pk5/7Q w', '7K/8/8/8/8/8/3pk3/Q7 w'] },
  { id: 'rookPawn', w: ['R7/8/4K3/8/5pk1/8/8/8 w', '8/8/8/2K5/5pk1/8/8/R7 w', '8/8/8/1K6/3pk3/8/8/7R w', '8/4K3/8/8/3pk3/8/8/R7 w'] },
  { id: 'lucena', w: ['1K6/1P1k4/8/8/8/8/r7/2R5 w', '6K1/4k1P1/8/8/8/8/7r/5R2 w', '2K5/2P1k3/8/8/8/8/1r6/3R4 w', '5K2/3k1P2/8/8/8/8/6r1/4R3 w'] },
  { id: 'philidor', h: ['4k3/7R/r7/3KP3/8/8/8/8 b', '3k4/R7/7r/3K4/3P4/8/8/8 b', '4k3/R7/8/4PK2/8/8/8/1r6 b', '3k4/7R/8/2KP4/8/8/8/r7 b', '5k2/R7/8/5PK1/8/1r6/8/8 b'] },
  { id: 'rooks', h: ['8/5pk1/6p1/7p/r6P/4RPP1/5K2/8 b', 'R7/P4pk1/6p1/7p/7P/6P1/r4PK1/8 b'] },
  { id: 'minor', w: ['8/5p1p/4k1p1/p7/P1K5/1P3B2/5PPP/2n5 w', '8/5p2/4k1p1/3n4/P2K4/5PP1/3N4/8 w', '8/1p3k2/p7/2n5/P1K5/1P6/5B2/8 w', '6k1/5p1p/6p1/3B4/1P6/5P2/4nKPP/8 w'] },
  { id: 'opposite', h: ['8/3b4/4k3/8/3KP3/2B5/8/8 b', '8/5k2/8/3bPK2/3P4/8/1B6/8 b', '8/8/3k4/3p4/3P1KP1/2b5/8/5B2 b', '8/5pk1/3b2p1/7p/P3B2P/5PP1/6K1/8 b', '5k2/8/2b2P2/4P1K1/8/2B5/8/8 b'] },
  { id: 'queens', w: ['8/5pk1/1P4p1/7p/2Q4P/6P1/1q3PK1/8 w', '6k1/5p2/1Q4p1/P6p/7P/q5P1/5PK1/8 w'], h: ['8/5pk1/6p1/7p/1Q5P/6P1/q4PK1/8 b'] },
  { id: 'bishops', mate: true, cut: 50.5, w: ['4k3/8/4K3/8/3BB3/8/8/8 w', '8/8/8/3k4/8/8/8/2B1KB2 w', '8/8/8/8/4k3/8/1K6/5BB1 w'] },
  { id: 'bishopKnight', mate: true, cut: 50.5, w: ['5k2/8/4KN2/5B2/8/8/8/8 w', '7k/5K2/5N2/5B2/8/8/8/8 w', 'k7/8/1K6/8/3BN3/8/8/8 w', '8/8/8/4k3/8/8/8/2B1KN2 w'] },
];
export const byId = Object.fromEntries(ENDINGS.map(e => [e.id, e]));
const other = c => (c === 'w' ? 'b' : 'w'), VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };

// ---------- recognising ----------
// A board here is 120 squares, as in core.js, holding 'wp' and the like.
export function boardOf(fen) {
  const b = Array(120).fill(null); let i = 0;
  for (const ch of fen.split(' ')[0]) { if (ch === '/') i += 8; else if (ch > '0' && ch < '9') i += +ch; else { const l = ch.toLowerCase(); b[i++] = (l === ch ? 'b' : 'w') + l; } }
  return b;
}
// plays a move that is known to be legal. Much quicker than a full chess library, and a player can have thousands of games.
export function push(b, u) {
  const from = idx(u.slice(0, 2)), to = idx(u.slice(2, 4)), p = b[from];
  if (p[1] === 'p' && (to - from) % 16 && !b[to]) b[to > from ? to - 16 : to + 16] = null;       // en passant
  if (p[1] === 'k' && Math.abs(to - from) === 2) { const right = to > from; b[(from + to) / 2] = b[right ? to + 1 : to - 2]; b[right ? to + 1 : to - 2] = null; }
  b[to] = u[4] ? p[0] + u[4] : p; b[from] = null;
}
function count(b) {
  const n = { w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 } }, shade = { w: [], b: [] };
  for (let i = 0; i < 120; i++) if (b[i]) { n[b[i][0]][b[i][1]]++; if (b[i][1] === 'b') shade[b[i][0]].push((i + (i >> 4)) & 1); }
  return { n, shade };
}
const pieces = s => s.n + s.b + s.r + s.q, shape = s => 'qrbn'.split('').map(k => k.repeat(s[k])).join('');
// which endgame this is for the side `me`, or null. goal: the only result that makes sense in it, when there is only one.
export function endingOf(b, me) {
  const { n, shade } = count(b), m = n[me], t = n[other(me)], a = shape(m), z = shape(t);
  if (!z && !t.p) {                                                 // their king is alone
    if (m.q) return { id: 'queen', goal: 'w' }; if (m.r) return { id: 'rook', goal: 'w' }; if (m.p) return !a && m.p === 1 ? { id: 'pawn', goal: 'w' } : null;
    return a === 'bn' ? { id: 'bishopKnight', goal: 'w' } : a === 'bb' && shade[me][0] !== shade[me][1] ? { id: 'bishops', goal: 'w' } : null;
  }
  if (!a && !m.p) return !z && t.p === 1 ? { id: 'pawnHold', goal: 'h' } : null;
  if (!a && !z) return { id: 'pawns' };
  if (!z && !m.p) return a === 'q' && t.p === 1 ? { id: 'queenPawn', goal: 'w' } : a === 'r' ? { id: 'rookPawn', goal: 'w' } : null;
  if (!(m.p + t.p)) return null;
  if (a === 'r' && z === 'r') return m.p + t.p > 1 ? { id: 'rooks' } : m.p ? { id: 'lucena', goal: 'w' } : { id: 'philidor', goal: 'h' };
  if (a === 'q' && z === 'q') return { id: 'queens' };
  if (pieces(m) === 1 && pieces(t) === 1 && 'bn'.includes(a) && 'bn'.includes(z)) return a === 'b' && z === 'b' && shade[me][0] !== shade[other(me)][0] ? { id: 'opposite', goal: 'h' } : { id: 'minor' };
  return null;
}

// ---------- judging ----------
export const LEAST_MOVES = 3, NEED = 5, LATEST = 20, GOOD = .8;     // own moves that make it a real endgame / endgames before we judge / how many of the latest count / the part that must go well
const WINNING = 75, LOST = 25, CLOCK = /^(timeout|outoftime|abandoned|timevsinsufficient)$/;
// Every endgame of one game the player had something to play for: { id, t, ply, goal, ok, slip }.
// bad: this game's mistakes from the analysis. They are checked deeper than the numbers in ev, so they decide what was a slip.
export function episodes(g, bad = []) {
  if (!g.m || !g.ev) return []; const moves = g.m.split(' '), white = g.me === 'w', win = k => chance(unpack(g.ev[k]), white);
  if (g.ev.length !== moves.length + 1) return [];
  const b = boardOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'), runs = []; let left = 32, run = null;
  for (let k = 0; k <= moves.length; k++) {
    if (k) { const u = moves[k - 1], p = b[idx(u.slice(0, 2))]; if (!p) return []; if (b[idx(u.slice(2, 4))] || (p[1] === 'p' && u[0] !== u[2])) left--; push(b, u); }
    const e = left <= 18 ? endingOf(b, g.me) : null; if (run && e?.id === run.id) { run.to = k; continue; }
    run = e && { ...e, from: k, to: k }; if (run) runs.push(run);
  }
  const out = [];
  for (const r of runs) {
    let a = r.from; while (a <= r.to && win(a) < LOST) a++; if (a > r.to) continue;      // lost from the start to the end: nothing to judge
    const goal = win(a) >= WINNING ? 'w' : 'h', end = Math.min(r.to + 1, moves.length), last = end === moves.length, mine = []; if (r.goal && r.goal !== goal) continue;
    for (let k = a; k < end; k++) if (k % 2 === (white ? 0 : 1)) mine.push(k);
    const mated = last && g.res === 'W' && /^(checkmated|mate)$/.test(g.how || ''); if (!mine.length || (mine.length < LEAST_MOVES && !mated)) continue;
    const slip = bad.filter(e => e.ply >= a && e.ply < end).sort((x, y) => (y.p0 - y.p1) - (x.p0 - x.p1))[0] || null, one = { id: r.id, g: g.id, t: g.t, ply: a, goal };
    if (slip) { out.push({ ...one, ok: false, slip }); continue; }
    if (goal === 'w' && last && g.res !== 'W' && CLOCK.test(g.how || '')) continue;      // the clock decided, and it says nothing about the endgame
    out.push({ ...one, ok: win(end) >= (goal === 'w' ? WINNING : LOST) && !(goal === 'w' && last && g.res === 'D'), slip: null });
  }
  return out;
}
export const cardOf = (id, x) => `eg:${id}:${x}`;
// what the player does well, over all their games. cards: training progress.
// state: good, weak, few (the games hold too few to say), or done (the textbook positions are solved, and no later game says otherwise)
export function standing(db, cards = {}) {
  const bad = new Map(), by = Object.fromEntries(ENDINGS.map(e => [e.id, []])); for (const e of db.errors) { if (!bad.has(e.g)) bad.set(e.g, []); bad.get(e.g).push(e); }
  let read = 0; for (const g of db.games) { if (g.m && g.ev) read++; for (const x of episodes(g, bad.get(g.id))) by[x.id].push(x); }
  const list = ENDINGS.map(e => {
    const all = by[e.id].sort((a, b) => a.t - b.t), keys = [...(e.w || []), ...(e.h || [])].map((_, i) => cards[cardOf(e.id, i)]), solved = keys.filter(c => c?.box > 0).length, done = solved === keys.length, since = done ? Math.max(...keys.map(c => c.at)) / 1000 : 0;
    const judge = l => { const x = l.slice(-LATEST), ok = x.filter(y => y.ok).length; return { n: x.length, ok, state: x.length < NEED ? 'few' : ok / x.length >= GOOD ? 'good' : 'weak' }; }, now = judge(all), later = done && judge(all.filter(x => x.t > since));
    return { id: e.id, ...now, ...(done && (later.state === 'few' ? now.state !== 'good' && { state: 'done' } : later)), solved, total: keys.length, slips: all.filter(x => x.slip).map(x => x.slip).reverse() };
  });
  return { list, read, games: db.games.length, next: list.find(x => x.state === 'weak' || x.state === 'few')?.id || null };
}

// ---------- positions to play ----------
// The same position for the other colour, or mirrored left to right. Nothing about it changes, and it keeps the player from learning squares by heart.
const swapCase = s => s.replace(/[a-z]/gi, c => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
export function turned(fen, mirror, swap) {
  let [b, s] = fen.split(' '); if (mirror) b = b.split('/').map(r => [...r].reverse().join('')).join('/');
  if (swap) { b = swapCase(b.split('/').reverse().join('/')); s = other(s); } return `${b} ${s} - - 0 1`;
}
// what to play now: the textbook positions not solved yet, then the player's own slips, then positions from Lichess. more: this endgame's part of data/endgames.json, [id, fen, rating, goal].
export function pick(id, { cards = {}, slips = [], more = [], max = 6, now = Date.now(), random = Math.random } = {}) {
  const e = byId[id], base = [...(e.w || []).map(f => [f, 'w']), ...(e.h || []).map(f => [f, 'h'])].map(([f, goal], i) => ({ id: cardOf(id, i), fen: turned(f, random() < .5, random() < .5), goal, from: 'book' }));
  const own = slips.filter(s => s.p0 >= 80 || (s.p0 >= 40 && s.p0 <= 65)).map(s => ({ id: 'eg:' + s.id, fen: s.fen, goal: s.p0 >= 80 ? 'w' : 'h', from: 'own', t: s.t })), li = more.map(([x, fen, rating, goal]) => ({ id: 'eg:' + x, fen, goal, rating, from: 'lichess', url: x }));
  const due = x => !cards[x.id] || cards[x.id].due <= now || !cards[x.id].box, open = l => l.filter(due), rest = [...base, ...own, ...li].filter(x => !due(x)).sort((a, b) => cards[a.id].due - cards[b.id].due);
  const first = open(base).slice(0, 4), mine = open(own).slice(0, 2), fill = [...open(li), ...open(base).slice(4), ...open(own).slice(2), ...rest];
  return [...first, ...mine, ...fill].slice(0, max);
}

// ---------- playing one through ----------
export const HOLD_MOVES = 12;
// does this answer keep what the player had? x: { category } from the tablebase for the side that moves next, or { score } from the engine, seen from White.
export function keeps(goal, me, x, cut) {
  const c = x.category && x.category !== 'unknown' ? x.category : null;
  if (c) return goal === 'w' ? /^(syzygy-|maybe-)?loss$/.test(c) : !/^(syzygy-|maybe-)?win$/.test(c);
  const p = chance(x.score, me === 'w'); return p == null ? null : goal === 'w' ? p >= (cut || WINNING) : p >= LOST;
}
// Is it over? start and fen: the first position and the one now, moves: how many the player made, over: 'mate' or 'draw' when the game itself has ended.
// Returns null, or { ok, why }: mate, draw, made (the win needs nothing new any more) or held (long enough).
export function ending(id, goal, me, start, fen, moves, over, book = true) {
  if (over === 'mate') return { ok: fen.split(' ')[1] !== me, why: 'mate' }; if (over === 'draw') return { ok: goal === 'h', why: 'draw' };
  if (goal === 'h') return moves >= HOLD_MOVES ? { ok: true, why: 'held' } : null; if (byId[id].mate) return null;
  const was = count(boardOf(start)).n, is = count(boardOf(fen)).n, foe = other(me), worth = (x, c) => Object.entries(VALUE).reduce((a, [k, v]) => a + x[c][k] * v, 0), lead = x => worth(x, me) - worth(x, foe);
  const big = is[me].q + is[me].r > 0, bare = x => !worth(x, foe);
  if (big && fen.split(' ')[1] === me && ((bare(is) && !bare(was)) || (lead(is) >= 4 && lead(is) >= lead(was) + 3))) return { ok: true, why: 'made' };
  return !book && moves >= HOLD_MOVES ? { ok: true, why: 'kept' } : null;
}
