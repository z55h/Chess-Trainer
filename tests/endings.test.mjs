import test from 'node:test'; import assert from 'node:assert/strict'; import { Chess } from '../vendor/chess.js'; import { ENDINGS, byId, boardOf, endingOf, episodes, standing, turned, pick, keeps, ending, cardOf, NEED, push } from '../endings.js'; import { both } from '../text.js';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', me = f => f.split(' ')[1], all = ENDINGS.flatMap(e => [...(e.w || []).map(f => [e, f, 'w']), ...(e.h || []).map(f => [e, f, 'h'])]);

test('every start position is legal, and is the endgame it is filed under', () => {
  for (const [e, f, goal] of all) for (const [m, s] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const fen = turned(f, m, s), c = new Chess(fen), x = endingOf(boardOf(fen), me(fen)); assert.ok(c.moves().length, fen); assert.equal(x?.id, e.id, fen); if (x.goal) assert.equal(x.goal, goal, fen);
    const p = new Chess(fen.replace(/ ([wb]) /, (_, t) => (t === 'w' ? ' b ' : ' w ')), { skipValidation: true }); assert.ok(!p.isCheck(), 'the side that is not to move stands in check: ' + fen);
  }
});
test('every endgame has a name and an idea in both languages', () => { for (const T of [both.en, both.ar]) assert.deepEqual(Object.keys(T.end.of).sort(), ENDINGS.map(e => e.id).sort()); });
test('endgames are told apart', () => {
  const of = (f, c) => endingOf(boardOf(f), c)?.id ?? null;
  for (const [f, c, id] of [['4k3/8/8/8/8/8/4P3/4K3', 'w', 'pawn'], ['4k3/8/8/8/8/8/4P3/4K3', 'b', 'pawnHold'], ['4k3/8/8/8/8/8/3PP3/4K3', 'b', null], ['4k2r/8/8/8/8/8/4P3/R3K3', 'w', 'lucena'], ['4k2r/8/8/8/8/8/4P3/R3K3', 'b', 'philidor'], ['4k2r/p7/8/8/8/8/4P3/R3K3', 'b', 'rooks'], ['2b1k3/p7/8/8/8/8/4P3/2B1K3', 'w', 'opposite'], ['2b1k3/p7/8/8/8/8/4P3/4KB2', 'w', 'minor'], ['4k3/8/8/8/8/8/8/2B1K1B1', 'w', null], [START, 'w', null], ['4k2r/p3n3/8/8/8/8/4P3/R3K3', 'w', null]]) assert.equal(of(f, c), id, f + ' ' + c);
});


// always the same "random" numbers
const dice = s => () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
test('the quick board agrees with the chess library, also for castling, en passant and promotion', () => {
  const seen = { k: 0, q: 0, e: 0, p: 0 };
  for (let s = 1; s <= 25; s++) { const c = new Chess(), b = boardOf(START), r = dice(s); for (let i = 0; i < 160 && !c.isGameOver(); i++) { const l = c.moves({ verbose: true }), rare = l.filter(m => /[kqep]/.test(m.flags)), m = (rare.length ? rare : l)[Math.floor(r() * (rare.length || l.length))]; c.move(m); push(b, m.from + m.to + (m.promotion || '')); for (const f of m.flags) if (f in seen) seen[f]++; assert.deepEqual(b, boardOf(c.fen())); } } assert.ok(Object.values(seen).every(Boolean), JSON.stringify(seen));
});
// a real way down to a pawn endgame: everything comes off, then only the kings move
let traded; function trade() {
  for (let s = 1; !traded && s < 400; s++) {
    const c = new Chess(), out = [], r = dice(s), any = l => l[Math.floor(r() * l.length)], go = m => { c.move(m); out.push(m.from + m.to); }; while (out.length < 300 && !c.isGameOver() && c.board().flat().some(p => p && 'rnbq'.includes(p.type))) { const l = c.moves({ verbose: true }).filter(m => !m.promotion); if (!l.length) break; go(any(l.filter(m => 'rnbq'.includes(m.captured)).length ? l.filter(m => 'rnbq'.includes(m.captured)) : l)); }
    if (c.isGameOver() || c.board().flat().some(p => p && 'rnbq'.includes(p.type))) continue; const at = out.length; for (let i = 0; i < 10; i++) { const m = c.moves({ verbose: true }).find(m => m.piece === 'k' && !m.captured); if (!m) break; go(m); } if (out.length === at + 10) traded = { moves: out, at };
  } return traded;
}
const game = (o = {}) => { const { moves, at } = trade(); return { g: { id: 'g1', t: 5, me: 'w', res: 'W', how: 'resigned', m: moves.join(' '), ev: moves.map(() => 0).concat(0).map((_, k) => (k >= at ? 700 : 0)), ...o }, at, moves }; };
test('a pawn endgame is found, and the analysis decides whether it went well', () => {
  const { g, at } = game(), x = episodes(g); assert.equal(x.length, 1); assert.equal(x[0].id, 'pawns'); assert.equal(x[0].goal, 'w'); assert.equal(x[0].ok, true);
  const k = at + (at % 2), slip = { id: 'e', g: 'g1', ply: k, p0: 95, p1: 50 }; assert.equal(episodes(g, [slip])[0].ok, false); assert.equal(episodes(g, [slip])[0].slip, slip); assert.equal(episodes(g, [{ ...slip, ply: 2 }])[0].ok, true, 'a mistake earlier in the game is not an endgame mistake');
  assert.equal(episodes({ ...g, res: 'D', how: 'repetition' })[0].ok, false, 'a win that ended in a draw'); assert.equal(episodes({ ...g, res: 'L', how: 'timeout' }).length, 0, 'lost on time while winning says nothing'); assert.equal(episodes({ ...g, ev: g.ev.map(() => -900) }).length, 0, 'lost all along');
  const slow = g.ev.map((v, i) => (i < at ? 0 : Math.round(60 - (i - at) * 60))); assert.equal(episodes({ ...g, res: 'L', how: 'resigned', ev: slow })[0].ok, false, 'given away in small steps');
  assert.deepEqual(episodes({ ...g, m: undefined }), []); assert.deepEqual(episodes({ ...g, ev: undefined }), []);
});
test('too few endgames is said, not guessed, and the next one follows the list', () => {
  const { g, at } = game(), db = n => ({ games: Array.from({ length: n }, (_, i) => ({ ...g, id: 'g' + i, t: i + 1 })), errors: [] }), of = (d, c) => standing(d, c).list.find(x => x.id === 'pawns');
  assert.equal(of(db(NEED - 1)).state, 'few'); assert.equal(of(db(NEED)).state, 'good'); const d = db(NEED); d.errors = [0, 1].map(i => ({ id: 'e' + i, g: 'g' + i, t: i, ply: at + (at % 2), p0: 95, p1: 40 })); assert.equal(of(d).state, 'weak'); assert.equal(of(d).slips.length, 2);
  assert.equal(standing(db(0)).next, ENDINGS[0].id); const cards = {}, solve = id => [...(byId[id].w || []), ...(byId[id].h || [])].forEach((_, i) => { cards[cardOf(id, i)] = { box: 1, at: 10000, due: 9e15 }; }); solve(ENDINGS[0].id); assert.equal(standing(db(0), cards).next, ENDINGS[1].id);
  solve('pawns'); assert.equal(of(d, cards).state, 'done', 'trained after those games'); d.games.forEach(x => { x.t += 100; }); assert.equal(of(d, cards).state, 'weak', 'it came back in later games');
});
test('a session starts with the textbook, and brings in own slips and Lichess positions', () => {
  const slips = [{ id: 'g1-60', fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', p0: 95, p1: 50, t: 1 }], more = [['abcde', '8/8/8/8/8/8/8/8 w - - 0 1', 1200, 'w']], l = pick('pawn', { slips, more }); assert.deepEqual(l.map(x => x.from), ['book', 'book', 'book', 'book', 'own', 'lichess']); const cards = Object.fromEntries(l.map(x => [x.id, { box: 1, at: 1, due: 9e15 }])); assert.equal(pick('pawn', { slips, more, cards })[0].from, 'book'); assert.equal(new Set(l.map(x => x.id)).size, l.length);
});
test('what counts as keeping the win or the draw', () => {
  assert.equal(keeps('w', 'w', { category: 'loss' }), true); assert.equal(keeps('w', 'w', { category: 'draw' }), false); assert.equal(keeps('w', 'w', { category: 'blessed-loss' }), false, 'the 50-move rule saves them'); assert.equal(keeps('h', 'b', { category: 'draw' }), true); assert.equal(keeps('h', 'b', { category: 'win' }), false); assert.equal(keeps('h', 'b', { category: 'cursed-win' }), true);
  assert.equal(keeps('w', 'b', { score: { cp: -700, mate: null } }), true); assert.equal(keeps('w', 'b', { score: { cp: 0, mate: null } }), false); assert.equal(keeps('w', 'w', { category: 'unknown', score: { cp: null, mate: 4 } }), true); assert.equal(keeps('w', 'w', {}), null);
});
test('when it is over', () => {
  const s = '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1'; assert.equal(ending('pawn', 'w', 'w', s, s, 3, null), null); assert.equal(ending('pawn', 'w', 'w', s, '5Q2/8/4K2k/8/8/8/8/8 w - - 1 9', 8, null).why, 'made'); assert.equal(ending('pawn', 'w', 'w', s, '5Q2/8/4K2k/8/8/8/8/8 b - - 1 9', 8, null), null, 'they may still take it');
  assert.equal(ending('pawn', 'w', 'w', s, s, 3, 'draw').ok, false); assert.equal(ending('pawnHold', 'h', 'b', s, s, 3, 'draw').ok, true); assert.equal(ending('pawnHold', 'h', 'b', s, s, 12, null).why, 'held'); assert.equal(ending('queen', 'w', 'w', s, '7k/6Q1/6K1/8/8/8/8/8 b - - 0 1', 9, 'mate').ok, true); assert.equal(ending('queen', 'w', 'w', s, s, 30, null), null);
  const q = '8/8/8/8/1K6/8/3pk3/7Q w - - 0 1'; assert.equal(ending('queenPawn', 'w', 'w', q, '8/8/8/8/1K6/8/3Qk3/8 w - - 0 1', 9, null).why, 'made');
});
