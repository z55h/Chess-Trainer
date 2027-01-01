// What there is to learn about openings: guides written for the popular ones (data/guides.json), and every named line Lichess publishes (data/lines.json).
import { Chess } from './vendor/chess.js'; import { spot, chance, unpack } from './core.js'; import { T, lang } from './text.js';
export const START = new Chess().fen(), here = lang === 'ar' ? 1 : 0;
const json = f => fetch(f).then(r => { if (!r.ok) throw new Error('server ' + r.status); return r.json(); });
// moves stay left to right inside Arabic text
export const tidy = s => s.replace(/\b(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8])(?:[+#]|\b)/g, m => `<bdi>${m}</bdi>`);
// A guide's line may go on from another one: from: [line, moves kept]. A move is "san|English|Arabic", and san? marks their mistake.
export function unfold(guides) {
  for (const g of guides) { const by = {}; for (const l of g.lines) { const own = l.moves.map(x => { const [s, ...why] = x.split('|'); return { san: s.replace('?', ''), bad: s.endsWith('?'), why }; }); l.moves = by[l.id] = [...(l.from ? by[l.from[0]].slice(0, l.from[1]) : []), ...own]; l.side = g.side; l.key = `og:${g.id}/${l.id}`; l.list = g.lines; } } return guides;
}
// one of Lichess's lines: "eco|name|moves|score of the last position"
export const parse = (row, side) => { const [eco, name, moves, cp] = row.split('|'); return { eco, name, side, moves: moves.split(' ').map(san => ({ san })), text: moves, end: null, chance: cp == null ? null : Math.round(chance(unpack(+cp), side === 'w')), key: `ol:${side}:${moves.replaceAll(' ', '')}` }; };
export const family = name => name.split(':')[0], rest = name => (name.includes(':') ? name.slice(name.indexOf(':') + 2) : '');
let all = null; export function load() {
  return (all ??= Promise.all([json('data/guides.json'), json('data/lines.json')]).then(([g, rows]) => { const guides = unfold(g), said = new Map(); for (const x of guides) for (const l of x.lines) { const c = new Chess(); for (const m of l.moves) { said.set(l.side + spot(c.fen()) + m.san, m.why); c.move(m.san); } }
    const lines = { w: rows.map(r => parse(r, 'w')), b: rows.map(r => parse(r, 'b')).filter(l => l.moves.length > 1) }; return { guides, lines, why: (side, fen, san) => { const w = said.get(side + spot(fen) + san); return w ? tidy(w[here]) : plain(fen, san); } }; }).catch(e => { all = null; throw e; }));
}
// what a move does, read from the position itself, for lines nobody wrote about
const HOME = { w: { n: ['b1', 'g1'], b: ['c1', 'f1'] }, b: { n: ['b8', 'g8'], b: ['c8', 'f8'] } }, WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export function plain(fen, san) {
  const c = new Chess(fen, { skipValidation: true }), m = c.move(san), W = T.lWhy, opp = m.color === 'w' ? 'b' : 'w'; if (c.isCheckmate()) return W.mate; if (/^O-O/.test(m.san)) return W.castle; const out = [];
  if (c.isCheck()) out.push(W.check); if (m.captured) out.push(W.takes(T.piece[m.captured]));
  const hit = c.board().flat().filter(q => q && q.color === opp && q.type !== 'k' && c.attackers(q.square, m.color).includes(m.to)).sort((a, b) => WORTH[b.type] - WORTH[a.type]), prey = hit.find(q => WORTH[q.type] > WORTH[m.piece] || (q.type !== 'p' && !c.attackers(q.square, opp).length)) || (m.piece !== 'q' && hit.find(q => q.type === 'p' && 'cdef'.includes(q.square[0]) && '45'.includes(q.square[1])));
  if (!m.captured && !out.length) { if (m.piece === 'p' && /^[c-f][45]$/.test(m.to)) out.push(W.centre); else if (HOME[m.color][m.piece]?.includes(m.from)) out.push(W.out(T.piece[m.piece])); else if (m.piece === 'p' && 'bdeg'.includes(m.from[0]) && HOME[m.color].b.some(s => c.get(s)?.type === 'b' && c.get(s).color === m.color && Math.abs(s.charCodeAt(0) - m.from.charCodeAt(0)) === 1) && (m.from[0] !== m.to[0] ? false : '27'.includes(m.from[1]))) out.push(W.room); }
  if (prey && out.length < 2) out.push(W.hits(T.piece[prey.type], `<bdi>${prey.square}</bdi>`)); return out.join(' ');
}
