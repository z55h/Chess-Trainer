import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { Chess } from '../vendor/chess.js'; import { spot } from '../core.js'; import { unfold, parse, plain, tidy, family, START } from '../openings.js';
const data = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8')), names = data('openings'), middles = data('middles'), guides = unfold(data('guides'), middles), rows = data('lines');
const play = l => { const c = new Chess(); for (const m of l.before || []) c.move(m.san); const f = [c.fen()]; for (const m of l.moves) { assert.equal(c.move(m.san).san, m.san, `${l.key} ${m.san}`); f.push(c.fen()); } return f; };
test('every explained line can be played, and every move is explained in both languages', () => {
  const keys = new Set(); for (const g of guides) { for (const k of ['idea', 'you', 'they']) assert.ok(g[k].length === 2 && g[k].every(Boolean), `${g.id} ${k}`);
    for (const l of g.all) { assert.ok(!keys.has(l.key), l.key); keys.add(l.key); const fens = play(l); assert.ok(l.end.length === 2 && /[\u0600-\u06ff]/.test(l.end[1]), l.key); l.moves.forEach((m, k) => { assert.ok(m.why.length === 2 && m.why[0] && /[\u0600-\u06ff]/.test(m.why[1]), `${l.key} ${m.san}`); if (m.bad) assert.notEqual(fens[k].split(' ')[1], l.side, `${l.key}: the player is taught a mistake`); }); } }
});
test('every explained opening goes on into its middlegame, with ideas that can be drawn', () => {
  const ids = guides.flatMap(g => g.lines.filter(l => !l.trap).map(l => `${g.id}/${l.id}`)); assert.deepEqual(Object.keys(middles).sort(), ids.sort());
  for (const l of guides.flatMap(g => g.all).filter(l => l.ideas)) { assert.ok(l.ideas.length > 1 && l.moves.length > 5, l.key); for (const x of l.ideas) { assert.ok(x.why[0] && /[\u0600-\u06ff]/.test(x.why[1]), l.key); for (const [u] of x.arrows) assert.match(u, /^([a-h][1-8])(?!\1)[a-h][1-8]$/, l.key); } }
});
test('explained lines are openings that Lichess names', () => {
  for (const g of guides) for (const l of g.lines) { const n = play(l).map(f => names[spot(f)]).filter(Boolean); assert.ok(n.length > 1, l.key); if (g.id !== 'open') assert.ok(n.some(x => g.of.includes(family(x.slice(4)))), `${l.key}: ${n.at(-1)}`); }
  const fam = new Set(rows.map(r => family(r.split('|')[1]))); for (const g of guides) for (const f of g.of) assert.ok(fam.has(f), f);
});
test('every Lichess line can be played and has a score', () => { assert.ok(rows.length > 3800); for (const r of rows) { const l = parse(r, 'w'); play(l); assert.ok(l.chance >= 0 && l.chance <= 100, r); } assert.equal(new Set(rows.map(r => parse(r, 'w').key)).size, rows.length); });
test('a move nobody wrote about still says what it does', () => {
  assert.match(plain(START, 'e4'), /centre/); const c = new Chess(); for (const m of ['e4', 'd5', 'exd5', 'Qxd5']) c.move(m); assert.match(plain(c.fen(), 'Nc3'), /knight.*Attacks the queen/); assert.equal(tidy('Play O-O, then Bxf7+ or c4.'), 'Play <bdi>O-O</bdi>, then <bdi>Bxf7+</bdi> or <bdi>c4</bdi>.');
});
