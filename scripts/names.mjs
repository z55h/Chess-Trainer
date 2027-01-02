// How reliable are the names given to mistakes? Analyses the same games twice as a phone does, and once as deep as the 12-hour update does, then counts how often the names agree.
//   STOCKFISH=./stockfish node scripts/names.mjs games.pgn            or li:name / cc:name for the latest games of a player
//   STOCKFISH=./stockfish node scripts/names.mjs games.pgn old.js     also names the same mistakes by the rules in an older copy of core.js:  git show <commit>:core.js > old.js
// GAMES: how many (40). DEEP=0 leaves out the deep analysis, which takes nearly all the time: about a minute per game on one core. CORES: engines at the same time.
// An engine with one thread always gives the same answer to the same questions, so the second time the games come in the opposite order: its memory then holds other things, as it would on another day.
import fs from 'fs'; import os from 'os'; import path from 'path'; import { pathToFileURL } from 'url'; import { Chess } from '../vendor/chess.js'; import * as now from '../core.js'; import { nativeEngine } from './native.mjs';
const [from, old] = process.argv.slice(2), MANY = +process.env.GAMES || 40, CORES = +process.env.CORES || os.cpus().length; if (!from) { console.log('games.pgn, li:name or cc:name?'); process.exit(1); }
const RULES = { ...(old && { before: (await import(pathToFileURL(path.resolve(old)))).classify }), now: now.classify };

async function games() {
  const who = /^(li|cc):(.+)$/.exec(from); if (who) return (await now.missing({ [who[1]]: who[2], speed: 'all' }, { have: new Set() }, { first: MANY })).games;
  const out = []; for (const p of fs.readFileSync(from, 'utf8').split(/\n\n(?=\[Event )/)) { if (out.length >= MANY) break; const c = new Chess(); try { c.loadPgn(p.trim()); } catch { continue; } const moves = c.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')); if (moves.length >= now.SHORT && c.history({ verbose: true })[0].before === new Chess().fen()) out.push({ id: 'g' + out.length, t: out.length, me: out.length % 2 ? 'b' : 'w', res: 'D', init: null, inc: 0, clock: [], moves }); } return out;
}
// every mistake with the two looks it was named by, so that several rules can name the same thing
async function analyse(list, set) {
  const todo = [...list], out = new Map(), t = Date.now(); let done = 0;
  await Promise.all(Array.from({ length: Math.min(CORES, todo.length) }, async () => {
    const e = await nativeEngine(undefined, 32), look = e.score.bind(e); let seen; e.score = async (fen, nodes) => { const r = await look(fen, nodes); seen.set(fen, r); return r; };
    while (todo.length) { const g = todo.shift(); seen = new Map(); const r = await now.analyseGame(g, e, set), fens = now.fensOf(g.moves); for (const x of r.errors) { const a = seen.get(x.fen), b = seen.get(fens[x.ply + 1]); out.set(x.id, { ...x, a, b, next: fens[x.ply + 1], names: Object.fromEntries(Object.entries(RULES).map(([k, f]) => [k, f(x.fen, x.mv, a, b, x.ply).kind])) }); } if (process.stderr.isTTY || ++done % 20 === 0) process.stderr.write(`${done} of ${list.length} games\n`); } e.quit();
  })); return { found: out, seconds: (Date.now() - t) / 1000 };
}
const pct = (a, b) => (b ? `${a} of ${b} (${(a / b * 100).toFixed(1)}%)` : 'none');
function names(A, B, rule) {
  let n = 0, same = 0; const swaps = {}; for (const [id, x] of A) { const y = B.get(id); if (!y) continue; n++; const l = [x.names[rule], y.names[rule]].sort(); if (l[0] === l[1]) same++; else swaps[l.join('/')] = (swaps[l.join('/')] || 0) + 1; }
  return `${pct(same, n)}. Swapped: ${Object.entries(swaps).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`;
}
// the one mistake the site would pick, for 500 players who each played 40 of these games (or three quarters of them, when there are fewer)
function tops(list, A, B, rule) {
  let seed = 1, same = 0; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, size = Math.min(40, Math.ceil(list.length * .75)), by = M => { const o = {}; for (const e of M.values()) (o[e.g] ||= []).push({ ...e, kind: e.names[rule] }); return o; }, a = by(A), b = by(B), picks = {};
  const top = (o, l) => now.plan({ games: l, errors: l.flatMap(g => o[g.id] || []), full: true, wide: Infinity }).focus?.kind;
  for (let i = 0; i < 500; i++) { const rest = [...list], l = []; while (l.length < size) l.push(...rest.splice(Math.floor(rnd() * rest.length), 1)); const x = top(a, l), y = top(b, l); if (x === y) same++; picks[x] = (picks[x] || 0) + 1; }
  return `${pct(500 - same, 500)}. Picked: ${Object.entries(picks).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${Math.round(v / 5)}%`).join(', ')}`;
}
// Does the deep analysis bear the name out? It plays ten moves on, and the pieces are counted: how much better the best move ends than the one that was played.
function truth(A, D, rule) {
  const n = { piece: [0, 0], pawn: [0, 0], found: [0, 0] }; for (const [id, x] of A) { const d = D.get(id); if (!d || d.b.mate != null || d.a.mate != null) continue;
    const c = new Chess(x.fen, { skipValidation: true }), me = x.fen.split(' ')[1], s = now.material(c, me); c._makeMove(now.find(c, x.mv)); const more = now.swing(x.fen, d.a.pv, me) - (now.material(c, me) - s + now.swing(x.next, d.b.pv, me)), k = x.names[rule], piece = ['capture', 'tactic', 'missed'].includes(k);
    if (piece) { n.piece[1]++; if (more >= 2) n.piece[0]++; } if (k === 'pawn') { n.pawn[1]++; if (more >= 1) n.pawn[0]++; } if (more >= 2) { n.found[1]++; if (piece) n.found[0]++; } }
  return `a piece or more, true for ${pct(...n.piece)}. A pawn, true for ${pct(...n.pawn)}. Lost or missed pieces that got such a name: ${pct(...n.found)}`;
}
const list = await games(); if (!list.length) { console.log('no games'); process.exit(1); } const PHONE = { quick: 20000, deep: 100000 }, one = await analyse(list, PHONE), two = await analyse([...list].reverse(), PHONE), deep = process.env.DEEP === '0' ? null : await analyse(list, { quick: 200000, deep: 4000000, replies: 1 });
console.log(`${list.length} games. Mistakes: ${one.found.size} the first time, ${two.found.size} the second${deep ? `, ${deep.found.size} in the deep analysis` : ''}. Seconds: ${[one, two, deep].filter(Boolean).map(x => Math.round(x.seconds)).join(', ')}.`);
for (const rule of Object.keys(RULES)) {
  const all = {}; for (const x of one.found.values()) all[x.names[rule]] = (all[x.names[rule]] || 0) + 1; console.log(`\n${rule === 'now' ? 'The rules in core.js' : 'The older rules'}`);
  console.log(`  names given: ${Object.entries(all).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`); console.log(`  same name twice: ${names(one.found, two.found, rule)}`); console.log(`  top mistake changes: ${tops(list, one.found, two.found, rule)}`);
  if (deep) { console.log(`  same name as the deep analysis: ${names(one.found, deep.found, rule)}`); console.log(`  top mistake changes with the deep analysis: ${tops(list, one.found, deep.found, rule)}`); console.log(`  borne out by the deep analysis: ${truth(one.found, deep.found, rule)}`); }
}
