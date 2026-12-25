// A small chess board: tap or drag, arrows, smooth moves. Works the same with a finger or a mouse.
import { PIECES } from './vendor/pieces.js';
const F = 'abcdefgh', NS = 'http://www.w3.org/2000/svg';
export class Board {
  constructor(el, onMove) {
    this.el = el; this.onMove = onMove; this.flip = false; this.side = null; this.pieces = new Map(); this.sel = null;
    el.dir = 'ltr'; el.className = 'board'; el.innerHTML = '<div class=sqs></div><div class=ps></div>';
    this.sqs = el.firstChild; this.ps = el.lastChild; this.svg = el.appendChild(document.createElementNS(NS, 'svg')); this.svg.setAttribute('viewBox', '0 0 8 8');
    this.cells = {}; for (let i = 0; i < 64; i++) { const d = document.createElement('div'); this.sqs.append(d); }
    el.addEventListener('pointerdown', e => this.down(e)); el.addEventListener('pointermove', e => this.move(e)); el.addEventListener('pointerup', e => this.up(e)); el.addEventListener('pointercancel', () => this.drop());
    this.orient('w');
  }
  orient(c) {
    this.flip = c === 'b'; this.cells = {};
    [...this.sqs.children].forEach((d, i) => { const x = i % 8, y = i >> 3, f = this.flip ? 7 - x : x, r = this.flip ? y : 7 - y, s = F[f] + (r + 1); d.className = (f + r) % 2 ? 'l' : 'd'; d.dataset.f = y === 7 ? F[f] : ''; d.dataset.r = x === 0 ? r + 1 : ''; this.cells[s] = d; });
    for (const [s, p] of this.pieces) this.place(p, s);
  }
  xy(s) { const f = F.indexOf(s[0]), r = +s[1] - 1; return this.flip ? [7 - f, r] : [f, 7 - r]; }
  place(p, s) { const [x, y] = this.xy(s); p.style.transform = `translate(${x * 100}%,${y * 100}%)`; }
  // chess: a chess.js position; moved pieces slide, others stay
  show(chess, { legal = [], side = null, last = null, instant = false } = {}) {
    const want = new Map(); for (const row of chess.board()) for (const q of row) if (q) want.set(q.square, q.color + q.type);
    const free = []; for (const [s, p] of [...this.pieces]) if (want.get(s) !== p.dataset.p) { free.push([s, p]); this.pieces.delete(s); }
    this.ps.classList.toggle('still', instant);
    for (const [s, k] of want) { if (this.pieces.has(s)) continue;
      let i = last && last.slice(2, 4) === s ? free.findIndex(([a]) => a === last.slice(0, 2)) : -1; if (i < 0 || free[i][1].dataset.p !== k) i = free.findIndex(([, p]) => p.dataset.p === k);
      let p = i >= 0 ? free.splice(i, 1)[0][1] : null;
      if (!p) { p = document.createElement('div'); p.className = 'p'; p.dataset.p = k; p.innerHTML = `<svg viewBox="0 0 45 45">${PIECES[k]}</svg>`; this.ps.append(p); }
      this.pieces.set(s, p); this.place(p, s); }
    free.forEach(([, p]) => p.remove());
    this.legal = legal; this.side = side; this.colors = want; this.pick(null); this.arrows([]);
    for (const [s, d] of Object.entries(this.cells)) d.classList.toggle('last', !!last && (last.startsWith(s) || last.slice(2, 4) === s));
    this.el.classList.toggle('live', !!side);
  }
  arrows(list) {
    this.svg.innerHTML = list.map(([u, c]) => { const [a, b] = this.xy(u.slice(0, 2)), [x, y] = this.xy(u.slice(2, 4)), dx = x - a, dy = y - b, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, X = x + .5, Y = y + .5, hx = X - ux * .42, hy = Y - uy * .42;
      return `<g class="${c}"><line x1="${a + .5 + ux * .25}" y1="${b + .5 + uy * .25}" x2="${hx}" y2="${hy}"/><path d="M${X - ux * .04} ${Y - uy * .04}L${hx - uy * .25} ${hy + ux * .25}L${hx + uy * .25} ${hy - ux * .25}Z"/></g>`; }).join('');
  }
  pick(s) { this.sel = s; const to = new Set(s ? this.legal.filter(m => m.startsWith(s)).map(m => m.slice(2, 4)) : []); for (const [k, d] of Object.entries(this.cells)) { d.classList.toggle('sel', k === s); d.classList.toggle('to', to.has(k)); d.classList.toggle('cap', to.has(k) && this.colors.has(k)); } }
  at(e) { const r = this.el.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); if (x < 0 || y < 0 || x > 7 || y > 7) return null; return this.flip ? F[7 - x] + (y + 1) : F[x] + (8 - y); }
  try(a, b) { const m = this.legal.filter(m => m.startsWith(a + b)); if (!m.length) return false; const u = m.find(x => x[4] === 'q') || m[0]; this.pick(null); this.onMove(u); return true; }
  down(e) {
    if (!this.side || e.button) return; const s = this.at(e); if (!s) return; e.preventDefault();
    if (this.sel && this.sel !== s && this.try(this.sel, s)) return;
    if (this.colors.get(s)?.[0] === this.side) { this.was = this.sel === s; this.pick(s); this.drag = { s, x: e.clientX, y: e.clientY, p: this.pieces.get(s) }; this.el.setPointerCapture(e.pointerId); } else this.pick(null);
  }
  move(e) { const d = this.drag; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (!d.on && Math.hypot(dx, dy) < 6) return; d.on = true; d.p.classList.add('drag'); const [x, y] = this.xy(d.s); d.p.style.transform = `translate(calc(${x * 100}% + ${dx}px),calc(${y * 100}% + ${dy}px)) scale(1.12)`; }
  up(e) { const d = this.drag; if (!d) return; const s = this.at(e), on = d.on; this.drop(); if (on) { if (s && s !== d.s) this.try(d.s, s); } else if (this.was) this.pick(null); }
  drop() { const d = this.drag; if (!d) return; d.p.classList.remove('drag'); this.place(d.p, d.s); this.drag = null; }
}
