// The endgames page, and playing an endgame through against the site. endings.js knows which endgames there are and judges the player; this file shows it and plays.
// With 7 pieces or fewer the Lichess tablebase knows the truth about every move. Without an answer from it, or with more pieces, the engine on this device decides.
import { byId, standing, pick, keeps, ending } from './endings.js';
import { chance } from './core.js';
import { T } from './text.js';
const $ = id => document.getElementById(id), E = T.end, name = id => E.of[id][0], idea = id => E.of[id][1];
let app, puzzles = null, now = null; export const setup = o => { app = o; $('aEndT').textContent = E.title; $('aEndP').textContent = E.startText; $('aEnd').textContent = E.open; };
const book = () => (puzzles ??= fetch('data/endgames.json').then(r => (r.ok ? r.json() : Promise.reject(new Error('net')))).catch(() => { puzzles = null; return {}; }));

// ---------- the page ----------
export function page() {
  for (const [k, t] of [['eTitle', 'title'], ['eText', 'text'], ['eLead', 'lead'], ['eGo', 'go'], ['eAll', 'all'], ['eListTitle', 'listTitle']]) $(k).textContent = E[t];
  const guest = !app.db(), db = app.db() || { games: [], errors: [] }, cards = app.cards(), s = now = standing(db, cards), good = s.list.filter(x => x.state === 'good'), weak = s.list.filter(x => x.state === 'weak'), found = s.list.reduce((a, x) => a + x.n, 0);
  $('eGood').textContent = good.length || weak.length ? [good.length && E.good(good.map(x => name(x.id)).join(T.and)), weak.length && E.weak(weak.map(x => name(x.id)).join(T.and))].filter(Boolean).join(' ') : E.tooFew(found, s.read);
  $('eLeft').textContent = s.read < s.games ? E.left(s.games - s.read) : ''; const n = s.list.find(x => x.id === s.next); $('eNext').hidden = !n; $('eAll').hidden = !!n; $('eBack').hidden = !guest;
  if (n) { $('eName').textContent = name(n.id); $('eWhy').textContent = n.state === 'weak' ? E.nextWeak(n.ok, n.n) : E.nextFew(n.n); $('eIdea').textContent = idea(n.id); $('eGo').onclick = () => start(n.id); }
  $('eList').innerHTML = s.list.map((x, i) => `<li><details class="op"${x.id === s.next ? ' data-next' : ''}><summary><b>${i + 1}. ${name(x.id)}</b><span class="tag ${x.state}">${x.id === s.next ? E.next : E.state[x.state]}</span><small>${x.state === 'few' ? E.few(x.n) : x.n ? E.went(x.ok, x.n) : E.few(0)}${x.solved ? ' ' + E.solved(x.solved, x.total) : ''}</small></summary><p>${idea(x.id)}</p><div class="act"><button type="button" data-end="${x.id}">${E.play}</button></div></details></li>`).join('');
  $('eList').onclick = e => { const b = e.target.closest('[data-end]'); if (b) start(b.dataset.end); };
}
async function start(id) { const more = (await book())[id] || [], x = now.list.find(x => x.id === id); app.train(pick(id, { cards: app.cards(), slips: x.slips, more }).map(p => ({ id: p.id, end: { ...p, of: id } }))); }

// ---------- what is true about a position ----------
const men = fen => fen.split(' ')[0].replace(/[^a-z]/gi, '').length, plain = fen => fen.split(' ').slice(0, 4).join(' ') + ' 0 1';
const known = new Map(); let rest = 0;                              // after a failure the tablebase is left alone for a while. Lichess asks for that when it is busy.
async function table(fen) {
  const k = plain(fen); if (known.has(k)) return known.get(k); if (men(fen) > 7 || Date.now() < rest) return null;
  try { const r = await fetch('https://tablebase.lichess.ovh/standard?fen=' + k.replaceAll(' ', '_'), { signal: AbortSignal.timeout(4000) }); if (!r.ok) { rest = Date.now() + (r.status === 429 ? 60000 : 20000); return null; } const x = await r.json(); if (!x.category || x.category === 'unknown') return null; known.set(k, x); return x; } catch { rest = Date.now() + 20000; return null; }
}
async function best(fen, trying) {                                  // trying: the side to move wants more than the tablebase gives it, so the engine picks the move that asks the most, among those that give nothing away
  const t = await table(fen); if (t && !(trying && t.category === 'draw')) return t.moves[0].uci; const u = (await app.score(fen)).pv[0]; if (!t) return u;
  return t.moves.find(m => m.uci === u)?.category === t.moves[0].category ? u : t.moves[0].uci;
}

// ---------- one endgame, move by move ----------
export async function solve(x) {
  const me = x.fen.split(' ')[1], path = []; let end = null, left = 0;
  const over = (fen, c) => (c.isCheckmate() ? 'mate' : c.isStalemate() || c.isInsufficientMaterial() || +fen.split(' ')[4] >= 100 || path.filter(p => p === path.at(-1)).length > 2 ? 'draw' : null);
  const goal = x.goal === 'w' ? E.win : E.hold, from = x.from === 'own' ? E.fromOwn(app.when(x.t)) : x.from === 'lichess' ? E.fromLichess(x.rating) : E.fromBook;
  let r; try {
    r = await app.playThrough({
      fen: x.fen, side: me, show: false, idea: `<b>${goal}</b> ${from} ${idea(x.of)}`,
      async step(fen, k) {
        path.length = k; path.push(fen.split(' ').slice(0, 4).join(' ')); const mine = fen.split(' ')[1] === me; left = mine ? (k + 1) >> 1 : left; end = ending(x.of, x.goal, me, x.fen, fen, left, over(fen, app.at(fen)), x.from === 'book'); if (end) return null;
        return { u: await best(fen, !mine && x.goal === 'h'), why: '' };
      },
      async check(fen, u, s) {
        const c = app.after(fen, u), f = c.fen(); if (c.isCheckmate()) return { ok: true }; const name = app.mv(app.san(fen, u)), title = T.mistake(name);
        if (c.isStalemate() || c.isInsufficientMaterial()) return x.goal === 'h' ? { ok: true } : { title, text: c.isStalemate() ? T.why.stalemate() : E.bare };
        const t = await table(f), score = t ? null : await app.score(f), ok = keeps(x.goal, me, { category: t?.category, score }, byId[x.of].cut); if (ok !== false) return { ok: true };
        if (score) { const w = me === 'w', top = await app.score(app.after(fen, s.u).fen()); if (chance(top, w) - chance(score, w) < 8) return { ok: true }; }      // the engine here does not see the win in its own move either, so it cannot say that this one lost it
        app.ask(T.checking); const u2 = t ? t.moves[0].uci : score.pv[0], line = t ? [u2] : score.pv.slice(0, 7); app.arrow(u2); return { title, text: (x.goal === 'w' ? E.lostWin : E.lostDraw)(app.mv(app.san(f, u2))), follow: line.length > 1 ? { fen: f, line } : null };
      },
    });
  } catch (x) { console.error(x); app.ask(T.noEngine); await app.next(T.go); app.leave(); return new Promise(() => {}); }      // not the player's fault, so nothing is noted
  const ok = !!end?.ok && !r.slips; app.ask(end.ok ? E.over[end.why] : E.drawn, end.ok ? (r.slips ? E.again : E.clean) : E.drawnText, x.from === 'lichess' ? `<a class="link" href="https://lichess.org/training/${x.url}" target="_blank" rel="noopener">${E.source}</a>` : '', end.ok ? 'good' : 'bad'); await app.next(T.next);
  return ok;
}
