// Stand-in with the agreed shape, until the shared board arrives from the opening thread.
export async function playThrough(x, o) {
  let fen = o.fen, slips = 0, k = 0; const moves = []; x.board.orient(o.side); x.board.show(x.at(fen), { instant: true });
  for (;;) {
    const s = await o.step(fen, k); await x.stay(); if (!s) return { slips, fen, moves }; let u = s.u;
    if (fen.split(' ')[1] !== o.side) await x.pause(350);
    else for (let told = false; ;) {
      x.board.show(x.at(fen), { legal: x.legal(x.at(fen)), side: o.side, last: moves.at(-1) }); if (told) x.board.arrows([[s.u, 'best']]); x.ask(o.title, o.text); const g = await x.played([[x.T.end.hint, 'show']]);
      if (g === 'show') { if (!told) slips++; told = true; continue; } u = g; if (g === s.u) break; x.board.show(x.after(fen, g), { last: g }); x.ask(x.T.checking, o.text); const c = await o.check(fen, g, s); await x.stay(); if (c.ok) break;
      slips++; x.board.show(x.after(fen, g), { last: g }); if (c.reply) x.board.arrows([[c.reply, 'opp']]); if (await x.wrong(c.title, c.text, '', c.follow) === 'show') told = true;
    }
    fen = x.after(fen, u).fen(); moves.push(u); k++; x.board.show(x.at(fen), { last: u });
  }
}
