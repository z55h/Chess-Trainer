// Builds data/openings.json (a name for each position) and data/lines.json (the moves of every named line) from the public-domain list of
// openings: https://github.com/lichess-org/chess-openings
// Run: STOCKFISH=/path/to/stockfish node scripts/openings.mjs   (only needed when that list changes). Takes a few minutes, for the scores.
import fs from 'fs'; import os from 'os'; import { Chess } from '../vendor/chess.js'; import { spot, pack } from '../core.js'; import { nativeEngine } from './native.mjs';
const out = {}, lines = [], ends = [];
for (const f of 'abcde') for (const l of (await (await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${f}.tsv`)).text()).split('\n').slice(1)) {
  const [eco, name, pgn] = l.split('\t'); if (!pgn) continue; const c = new Chess(), m = pgn.replace(/\d+\.+/g, ' ').trim().split(/\s+/); for (const s of m) c.move(s);
  const k = spot(c.fen()); if (out[k] && out[k] !== `${eco} ${name}`) console.log('same position twice:', out[k], '/', eco, name); out[k] = `${eco} ${name}`; lines.push(`${eco}|${name}|${m.join(' ')}`); ends.push(c.fen());
}
// how good the last position is for White, so that the site can say which lines are risky
let next = 0; await Promise.all(os.cpus().map(async () => { const e = await nativeEngine(); while (next < ends.length) { const i = next++; lines[i] += '|' + pack(await e.score(ends[i], 250000)); } e.quit(); }));
fs.writeFileSync('data/openings.json', JSON.stringify(out)); fs.writeFileSync('data/lines.json', JSON.stringify(lines).replaceAll('","', '",\n"')); console.log(lines.length, 'lines', Object.keys(out).length, 'positions');
