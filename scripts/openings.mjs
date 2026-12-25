// Builds data/openings.json from the public-domain list of opening names: https://github.com/lichess-org/chess-openings
// Run: node scripts/openings.mjs   (only needed when that list changes)
import fs from 'fs'; import { Chess } from '../vendor/chess.js'; import { spot } from '../core.js';
const out = {}; let lines = 0;
for (const f of 'abcde') for (const l of (await (await fetch(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${f}.tsv`)).text()).split('\n').slice(1)) {
  const [eco, name, pgn] = l.split('\t'); if (!pgn) continue; const c = new Chess(); for (const s of pgn.replace(/\d+\.+/g, ' ').trim().split(/\s+/)) c.move(s);
  const k = spot(c.fen()); if (out[k] && out[k] !== `${eco} ${name}`) console.log('same position twice:', out[k], '/', eco, name); out[k] = `${eco} ${name}`; lines++;
}
fs.writeFileSync('data/openings.json', JSON.stringify(out)); console.log(lines, 'lines', Object.keys(out).length, 'positions');
