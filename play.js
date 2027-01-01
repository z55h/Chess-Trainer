// Plays someone through a pattern on the board: they make their side's moves, the site answers with the other side's and says what each move is for.
// Nothing here knows about openings or endgames. What to play comes from o.step, so a fixed line and a live engine both fit.
import { T } from './text.js';
// x: the training page (board, ask, played, wrong, pause, stay, at, after, legal, san, mv)
// o.fen, o.side    where it starts, and who the player is ('w' or 'b')
// o.show           true: every move is shown before it is played. false: from memory
// o.step(fen, k)   the move to play here: { u, why, ok }, or null when the pattern is over. why is safe HTML. ok: other moves that count as right
// o.check(fen, u, s)   about a move that is not s.u: { ok } lets it stand and goes on from there, { note } says something and asks again, { title, text, follow } is a wrong move
// o.idea         a line that stays under the text the whole time
// o.at(k, slip)    after each move the player gets right, for a progress bar
// Gives back { slips, fen, moves }. slips: moves that were wrong or had to be shown.
export async function playThrough(x, o) {
  let fen = o.fen, last = null, slips = 0, mine = '', theirs = ''; const stay = x.stay, moves = [], tell = (fen, u, why) => `<span class="said"><b>${x.mv(x.san(fen, u))}</b>${why ? ': ' + why : ''}</span>`;
  x.board.orient(o.side); x.board.show(x.at(fen), { instant: true });
  for (let k = 0; ; k++) {
    const s = await o.step(fen, k); await stay(); if (!s) return { slips, fen, moves };
    let u = s.u; const c = x.at(fen);
    if (c.turn() !== o.side) { await x.pause(k ? 550 : 350); await stay(); theirs = tell(fen, u, s.why); }
    else {
      let shown = o.show, slip = false, note = '';
      for (;;) {
        x.board.show(c, { legal: x.legal(c), side: o.side, last }); if (shown) x.board.arrows([[s.u, 'best']]);
        x.ask(shown ? T.lPlay(x.mv(x.san(fen, s.u))) : T.lYours, (shown ? `<span class="said">${s.why || ''}</span>` : mine) + (theirs && `<span class="they">${T.lThey}</span>${theirs}`), note || o.idea || '');
        u = await x.played(shown ? [] : [[T.lShow, 'show']]); await stay(); if (u === 'show') { slip = shown = true; note = ''; continue; }
        if (u === s.u || s.ok?.includes(u)) break; x.board.show(x.after(fen, u), { last: u });
        const r = await o.check(fen, u, s); await stay(); if (r.ok) break; if (r.note) { note = r.note; continue; }
        slip = true; note = ''; if (await x.wrong(r.title, r.text, '', r.follow) === 'show') shown = true;
      }
      if (slip) slips++; mine = o.show ? '' : tell(fen, u, u === s.u ? s.why : ''); o.at?.(k, slip);
    }
    fen = x.after(fen, u).fen(); moves.push(u); last = u; x.board.show(x.at(fen), { last });
  }
}
