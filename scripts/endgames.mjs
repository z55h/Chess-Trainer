// Builds data/endgames.json: positions from the Lichess puzzle database (CC0), sorted into the endgames of endings.js.
//   curl -sL https://database.lichess.org/lichess_db_puzzle.csv.zst | zstd -dc | node scripts/endgames.mjs
// With --check it asks the Lichess tablebase about every textbook position in endings.js instead, one at a time.
import fs from 'node:fs'; import readline from 'node:readline'; import { Chess } from '../vendor/chess.js'; import { ENDINGS, byId, boardOf, endingOf, push } from '../endings.js';
if (process.argv.includes('--check')) {
  let bad = 0; for (const e of ENDINGS) for (const goal of ['w', 'h']) for (const f of e[goal] || []) {
    const r = await fetch(`https://tablebase.lichess.ovh/standard?fen=${f.replace(' ', '_')}_-_-_0_1`); if (r.status === 404 || f.replace(/[^a-z]/gi, '').length > 8) { console.log('too many pieces', e.id, f); continue; } if (!r.ok) throw new Error('tablebase ' + r.status);
    const c = (await r.json()).category, ok = goal === 'w' ? c === 'win' : c === 'draw'; if (!ok) bad++; console.log(ok ? 'ok ' : 'BAD', e.id, goal, c, f); await new Promise(ok => setTimeout(ok, 400));
  } process.exit(bad ? 1 : 0);
}
const EACH = 48, BANDS = [1000, 1400, 1800, 2200], of = {}; let n = 0;      // positions for one endgame, spread over how hard they are
for await (const l of readline.createInterface({ input: process.stdin })) {
  const [id, fen, moves, rating, dev, liked, plays, themes] = l.split(','); if (!/endgame/i.test(themes || '') || +plays < 20) continue; n++;
  const won = /\bcrushing\b/.test(themes), held = /\bequality\b/.test(themes); if (+dev > (held ? 130 : 90) || +liked < (held ? 50 : 85) || (!held && +plays < 300)) continue;      // draws to hold are rarer and played less
  if ((!won && !held) || /\bmateIn[123]\b/.test(themes)) continue;
  const b = boardOf(fen), first = moves.split(' ')[0], me = fen.split(' ')[1] === 'w' ? 'b' : 'w'; push(b, first); const e = endingOf(b, me), goal = won ? 'w' : 'h'; if (!e || (e.goal && e.goal !== goal) || byId[e.id].mate) continue;
  const c = new Chess(fen); c.move({ from: first.slice(0, 2), to: first.slice(2, 4), promotion: first[4] }); (of[e.id] ||= []).push({ id, fen: c.fen(), rating: +rating, goal, good: +liked + Math.min(20, Math.log2(+plays)) });
}
const out = {}; for (const e of ENDINGS) {
  const l = (of[e.id] || []).sort((a, b) => b.good - a.good), take = []; for (const goal of ['w', 'h']) { const g = l.filter(x => x.goal === goal), both = l.some(x => x.goal !== goal), room = EACH / (both ? 2 : 1) / BANDS.length; for (const [i, from] of BANDS.entries()) take.push(...g.filter(x => x.rating >= (i ? from : 0) && x.rating < (BANDS[i + 1] || Infinity)).slice(0, room)); }
  if (take.length) out[e.id] = take.sort((a, b) => a.rating - b.rating).map(x => [x.id, x.fen, x.rating, x.goal]); console.error(e.id, l.length, 'found,', take.length, 'kept');
}
fs.writeFileSync(new URL('../data/endgames.json', import.meta.url), '{\n' + Object.entries(out).map(([k, l]) => `"${k}":[\n${l.map(x => JSON.stringify(x)).join(',\n')}\n]`).join(',\n') + '\n}\n'); console.error(n, 'endgame puzzles read');
