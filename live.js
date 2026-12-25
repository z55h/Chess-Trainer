// The engine that keeps thinking about the position on the board, deeper and deeper, until it is told to stop.
// Uses several cores when the browser allows it, and one when it does not.
export const threaded = () => typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated === true;
const cores = navigator.hardwareConcurrency || 2, FULL = 'engine/stockfish-19';
export class Live {
  constructor(onUpdate) { this.onUpdate = onUpdate; this.lines = 3; this.full = false; this.fen = null; this.busy = false; this.on = false; this.ready = null; this.seen = new Map(); }
  file() { return threaded() ? (this.full ? FULL + '.js' : 'engine/stockfish-19-lite.js') : 'engine/stockfish-19-lite-single.js'; }
  send(s) { this.w?.postMessage(s); }
  start() {
    return (this.ready ??= new Promise((ok, no) => {
      const w = this.w = new Worker(this.file()), mine = () => this.w === w; this.threads = threaded() ? Math.max(1, Math.min(16, cores - 1)) : 1; const fail = () => { if (mine()) { this.quit(); no(new Error('engine')); } }, slow = setTimeout(fail, this.full ? 90000 : 20000);
      w.onerror = fail; w.onmessage = m => { if (!mine()) return; for (const l of String(m.data).split('\n')) {
        if (l === 'uciok') { this.send(`setoption name Threads value ${this.threads}`); this.send(`setoption name Hash value ${cores > 6 && this.threads > 1 ? 256 : 64}`); this.send(`setoption name MultiPV value ${this.lines}`); this.send('isready'); }
        else if (l === 'readyok') { clearTimeout(slow); ok(); } else this.read(l); } };
      this.send('uci');
    }));
  }
  read(l) {
    if (l.startsWith('bestmove')) { this.busy = false; if (this.next) { const f = this.next; this.next = null; this.go(f); } else if (this.on && this.now) { this.now.done = true; this.tell(true); } return; }
    if (!l.startsWith('info ') || !l.includes(' pv ') || this.next) return;
    const num = k => +(new RegExp(` ${k} (-?\\d+)`).exec(l)?.[1] || 0), s = / score (cp|mate) (-?\d+)( lowerbound| upperbound)?/.exec(l), n = num('multipv') || 1; if (!s || s[3]) return;
    const x = this.now, side = x.fen.split(' ')[1] === 'w' ? 1 : -1, d = num('depth'); x.pv[n - 1] = { cp: s[1] === 'cp' ? +s[2] * side : null, mate: s[1] === 'mate' ? +s[2] * side : null, depth: d, pv: l.split(' pv ')[1].trim().split(' ') };
    x.nodes = num('nodes'); x.nps = num('nps'); if (n === 1) { x.depth = d; const old = this.seen.get(x.fen); if (!old || old.depth <= d) this.seen.set(x.fen, { ...x.pv[0], depth: d }); } this.tell();
  }
  tell(now) { if (now) { clearTimeout(this.t); this.t = 0; return this.onUpdate(this.now); } this.t ||= setTimeout(() => { this.t = 0; if (this.on && this.now) this.onUpdate(this.now); }, 160); }
  // look at this position from now on. null: rest.
  async look(fen) {
    this.fen = fen; if (!fen) { this.on = false; this.next = null; if (this.busy) this.send('stop'); return; }
    this.on = true; await this.start(); if (this.fen !== fen) return; if (this.busy) { this.next = fen; this.send('stop'); } else this.go(fen);
  }
  go(fen) { if (!this.on) return; this.busy = true; this.now = { fen, pv: [], depth: 0, nodes: 0, nps: 0 }; this.send(`position fen ${fen}`); this.send('go infinite'); }
  quit() { this.w?.terminate(); this.w = null; this.ready = null; this.busy = false; this.next = null; this.now = null; clearTimeout(this.t); this.t = 0; }
}
// ---------- the full-size engine: a one-time download, then it stays on the device ----------
const KEEP = 'engine-19'; export const haveFull = async () => { try { return !!(await (await caches.open(KEEP)).match(new URL(FULL + '.wasm', location.href).href)); } catch { return false; } };
export async function getFull(onProgress) {
  const url = new URL(FULL + '.wasm', location.href).href, r = await fetch(url); if (!r.ok) throw new Error('download'); const total = +r.headers.get('content-length') || 99076105, parts = []; let got = 0;
  for (const s = r.body.getReader(); ;) { const { done, value } = await s.read(); if (done) break; parts.push(value); got += value.length; onProgress(Math.min(1, got / total)); }
  await (await caches.open(KEEP)).put(url, new Response(new Blob(parts, { type: 'application/wasm' }), { headers: { 'Content-Type': 'application/wasm' } }));
}
// Lichess shares its deepest analysis of common positions with everyone
const known = new Map(); export async function cloud(fen) {
  if (known.has(fen)) return known.get(fen); let x = null; try { const r = await fetch('https://lichess.org/api/cloud-eval?multiPv=3&fen=' + encodeURIComponent(fen)); if (r.status === 429) return null; if (r.ok) { const j = await r.json(); x = { depth: j.depth, pv: j.pvs.map(p => ({ cp: p.cp ?? null, mate: p.mate ?? null, depth: j.depth, pv: p.moves.split(' ') })) }; } } catch { return null; } known.set(fen, x); return x;
}
