// The engines on this device. The full-size Stockfish is the one to use; the light one stands in while it downloads and on devices that cannot run it.
import { Engine, whyOf } from './core.js'; import { count } from './health.js';
const box = (s => ({ get: k => { try { return s().getItem(k); } catch { return null; } }, set: (k, v) => { try { v == null ? s().removeItem(k) : s().setItem(k, v); } catch { /* ignore */ } } })), mem = box(() => localStorage), tab = box(() => sessionStorage);
export const threaded = () => typeof SharedArrayBuffer !== 'undefined' && self.crossOriginIsolated === true;
export const phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
const cores = navigator.hardwareConcurrency || (phone ? 4 : 2), FULL = 'engine/stockfish-19', KEEP = 'engine-19', where = () => new URL(FULL + '.wasm', location.href).href;
// one copy of the full engine at a time on a phone, a few on a computer: each one holds its whole network in memory
const ROOM = phone ? 1 : (navigator.deviceMemory || 8) < 8 || cores < 6 ? 2 : 5; let used = 0, have = false;

// ---------- which engine: the full one, unless the person chose the light one or this device could not run it ----------
export const strong = () => threaded() && mem.get('ct.full') !== '0' && !mem.get('ct.fullBad'), broken = () => { if (navigator.onLine !== false) mem.set('ct.fullBad', '1'); }, isBroken = () => !!mem.get('ct.fullBad');
// a page that runs out of memory is closed without a word. The mark is still there when it comes back, so the light engine takes over.
const flag = () => tab.set('ct.fullOn', used && document.visibilityState === 'visible' ? '1' : null); if (tab.get('ct.fullOn')) { tab.set('ct.fullOn', null); broken(); count('engine', 'memory'); }
document.addEventListener('visibilitychange', flag); addEventListener('pagehide', () => tab.set('ct.fullOn', null)); export const room = { freed: null }; const take = n => { used += n; flag(); if (n < 0) setTimeout(() => room.freed?.(), 50); };
const TOTAL = 99076105, STEP = 8 << 20, PARTS = Math.ceil(TOTAL / STEP), kept = i => `${where()}?part=${i}`, size = i => Math.min(STEP, TOTAL - i * STEP);      // the service worker puts the parts back together when the engine asks for the file
const shelf = async () => { const c = await caches.open(KEEP), there = new Set((await c.keys()).map(r => r.url)); return { c, whole: there.has(where()), todo: Array.from({ length: PARTS }, (_, i) => i).filter(i => !there.has(kept(i))) }; };
export const haveFull = async () => { try { if (!have) { const s = await shelf(); have = s.whole || !s.todo.length; } return have; } catch { return false; } };
// A one-time download, then it stays on the device. The site has the engine in parts, each a file of its own, and a part that arrived is never asked for again, so a closed page or a lost connection costs at most one of them.
async function getFull(onProgress, signal) {
  const { c, whole, todo } = await shelf(); if (whole) return; let got = TOTAL - todo.reduce((a, i) => a + size(i), 0); onProgress(got / TOTAL);
  for (const i of todo) {
    const r = await fetch(`${FULL}.part${String(i).padStart(2, '0')}`, { signal, cache: 'no-store' }); if (!r.ok) throw new Error('download'); const l = []; let n = 0;
    for (const s = r.body.getReader(); ;) { const { done, value } = await s.read(); if (done) break; l.push(value); n += value.length; onProgress(Math.min(1, (got + n) / TOTAL)); }
    if (n !== size(i)) throw new Error('net'); await c.put(kept(i), new Response(new Blob(l))); got += n;      // no room to keep it: that is a failure, or it would come down again on every visit
  }
  have = true; fetch(FULL + '.js').catch(() => {});
}
let getting = null, stopper = null, hopeless = false; const hear = new Set(); export const isGetting = () => !!stopper;
// true once the full engine is on this device and may be used
export async function prepare(onProgress) {
  if (!strong()) return false; if (await haveFull()) return true; if (hopeless) return false; if (onProgress) hear.add(onProgress);
  getting ??= (async () => { const t = Date.now(); stopper = new AbortController(); try { for (let k = 0, left = PARTS; ; k++) try { await getFull(p => hear.forEach(f => f(p)), stopper.signal); break; } catch (x) { if (whyOf(x) !== 'net') throw x; const now = (await shelf()).todo.length; if (now < left) { left = now; k = 0; } if (k > 3) throw x; await new Promise(f => setTimeout(f, 2000 * 2 ** k)); } count('download', 'ok', Date.now() - t); return true; } catch (x) { count('download', x); hopeless = !['net', 'cancelled'].includes(whyOf(x)); return false; } finally { getting = stopper = null; hear.clear(); } })(); return (await getting) && strong();
}
// trying again after it failed on this device starts from a fresh copy: the one that is here may be damaged. Only then, so nobody else downloads it twice.
export async function choose(full) { if (!full) { mem.set('ct.full', '0'); return stopper?.abort(); } hopeless = false; if (isBroken()) { have = false; await caches.delete(KEEP).catch(() => {}); } mem.set('ct.fullBad', null); mem.set('ct.full', '1'); }

// ---------- engines that answer one question at a time ----------
const wire = (e, w) => new Promise((ok, no) => { w.onmessage = m => String(m.data).split('\n').forEach(l => e.line(l.trim())); w.onerror = () => { e.fail(); no(new Error('engine')); }; });
export async function light() { const w = new Worker('engine/stockfish-19-lite-single.js'), e = new Engine(s => w.postMessage(s)); e.quit = () => w.terminate(); const t = Date.now(); let slow; try { await Promise.race([wire(e, w), e.start(16), new Promise((_, no) => { slow = setTimeout(() => no(new Error('engine')), 60000); })]); count('engine', 'ok', Date.now() - t); return e; } catch (x) { count('engine', x); w.terminate(); throw x; } finally { clearTimeout(slow); } }
// null when there is no room for another one, or when it does not start
export async function heavy(threads) {
  if (!strong() || !(await haveFull()) || used >= ROOM) return null; take(1); const w = new Worker(FULL + '.js'), e = new Engine(s => w.postMessage(s)); let off = false; e.full = true; e.quit = () => { if (!off) { off = true; take(-1); w.terminate(); } };
  let slow; const t = Date.now(); try { await Promise.race([wire(e, w), e.start(32), new Promise((_, no) => { slow = setTimeout(() => no(new Error('engine')), 60000); })]); if (threads > 1) e.send(`setoption name Threads value ${threads}`); count('engine', 'ok', Date.now() - t); return e; } catch (x) { count('engine', x); e.quit(); if (!used) broken(); return null; } finally { clearTimeout(slow); }
}
const spare = phone ? 4 : cores > 4 ? cores - 2 : Math.max(1, cores - 1), HANDS = Math.max(1, Math.min(cores > 8 ? 12 : 6, cores - 2));
// a team for many games: [engine, ...]. quiet: a small one that leaves the device free.
export async function team(quiet = false) {
  if (strong() && await haveFull()) { const all = quiet ? Math.min(3, Math.max(1, spare >> 1)) : spare, hands = phone || quiet ? 1 : Math.max(1, Math.min(4, Math.round(all / 3))), l = (await Promise.all(Array.from({ length: hands }, () => heavy(Math.max(1, Math.floor(all / hands)))))).filter(Boolean); if (l.length) return l; }
  return Promise.all(Array.from({ length: quiet ? Math.min(4, Math.max(1, cores - 3)) : HANDS }, light));
}
export const single = async () => (await heavy(phone ? 4 : Math.min(4, spare))) || light();
// seconds for one game, before this device has shown its own pace
export const pace = () => +mem.get(strong() ? 'ct.paceFull' : 'ct.pace') || (strong() ? 11 / spare : 6 / HANDS), setPace = (e, s) => mem.set(e.full ? 'ct.paceFull' : 'ct.pace', s.toFixed(2));

// ---------- the engine that keeps thinking about the position on the board, deeper and deeper, until it is told to stop ----------
export class Live {
  constructor(onUpdate) { this.onUpdate = onUpdate; this.lines = 3; this.fen = null; this.busy = false; this.on = false; this.ready = null; this.big = false; this.seen = new Map(); this.jobs = []; this.job = null; }
  send(s) { this.w?.postMessage(s); }
  start() {
    return (this.ready ??= (async () => {
      const my = this.turn = {}, big = strong() && await haveFull() && used < ROOM; if (this.turn !== my) throw new Error('quit'); if (big) take(1); this.big = big; const many = threaded(), w = this.w = new Worker(big ? FULL + '.js' : many ? 'engine/stockfish-19-lite.js' : 'engine/stockfish-19-lite-single.js'), mine = () => this.w === w; this.threads = many ? (phone ? 4 : Math.max(1, Math.min(16, cores - 1))) : 1;
      await new Promise((ok, no) => {
        let up = false; this.no = no; const fail = () => { if (!mine()) return; count('engine', 'engine'); const f = this.on && this.fen; if (big) broken(); no(new Error('engine')); this.quit(); if (up && f) this.look(f).catch(() => {}); }, slow = setTimeout(fail, big ? 60000 : 20000); w.onerror = fail;
        w.onmessage = m => { if (!mine()) return; for (const l of String(m.data).split('\n')) {
          if (l === 'uciok') { this.send(`setoption name Threads value ${this.threads}`); this.send(`setoption name Hash value ${phone ? 32 : cores > 6 && many ? 256 : 64}`); this.send(`setoption name MultiPV value ${this.lines}`); this.send('isready'); }
          else if (l === 'readyok') { clearTimeout(slow); up = true; ok(); } else this.read(l); } };
        this.send('uci');
      });
    })());
  }
  read(l) {
    if (l.startsWith('bestmove')) return this.rest();
    if (!l.startsWith('info ') || !l.includes(' pv ')) return; const num = k => +(new RegExp(` ${k} (-?\\d+)`).exec(l)?.[1] || 0), s = / score (cp|mate) (-?\d+)( lowerbound| upperbound)?/.exec(l), n = num('multipv') || 1, pv = l.split(' pv ')[1].trim().split(' '); if (!s) return;
    if (this.job) { if (n === 1 && !(s[3] && this.job.best)) this.job.best = { [s[1]]: +s[2], pv }; return; } if (this.next || s[3] || !this.now) return;
    const x = this.now, side = x.fen.split(' ')[1] === 'w' ? 1 : -1, d = num('depth'); x.pv[n - 1] = { cp: s[1] === 'cp' ? +s[2] * side : null, mate: s[1] === 'mate' ? +s[2] * side : null, depth: d, pv };
    x.nodes = num('nodes'); x.nps = num('nps'); if (n === 1) { x.depth = d; const old = this.seen.get(x.fen); if (!old || old.depth <= d) this.seen.set(x.fen, { ...x.pv[0], depth: d }); } if (this.hold && x.depth < this.hold.depth && Date.now() < this.hold.until) return; this.tell();      // back after a question: no jump to a shallower line
  }
  rest() {                                                         // a search ended: questions first, then the board again
    this.busy = false; const j = this.job; this.job = null; if (j) { j.best ? j.ok({ 1: j.best }) : j.no(new Error('engine')); setTimeout(() => this.busy || this.on_(), 15); return; }
    if (this.jobs.length || this.next) return this.on_(); if (this.on && this.now) { this.now.done = true; this.tell(true); }
  }
  on_() { if (this.busy || !this.w) return; const j = this.jobs.shift(); if (j) { this.job = j; this.busy = true; if (this.multi !== 1) this.send('setoption name MultiPV value 1'); this.multi = 1; this.send(`position fen ${j.fen}`); this.send(`go nodes ${j.nodes}`); return; } const f = this.next || (this.on && this.fen); this.next = null; if (f) this.go(f); }
  // one answer from the same engine, while the board waits for it
  async ask(fen, nodes) { await this.start(); return new Promise((ok, no) => { this.jobs.push({ fen, nodes, ok, no }); if (!this.busy) this.on_(); else if (!this.job) this.send('stop'); }); }
  score = (fen, nodes) => { const e = new Engine(() => {}); e.raw = (f, n) => this.ask(f, n); return e.score(fen, nodes); };
  tell(now) { if (now) { clearTimeout(this.t); this.t = 0; return this.onUpdate(this.now); } this.t ||= setTimeout(() => { this.t = 0; if (this.on && this.now) this.onUpdate(this.now); }, 160); }
  // look at this position from now on. null: rest.
  async look(fen) {
    this.fen = fen; if (!fen) { this.on = false; this.next = null; if (this.busy && !this.job) this.send('stop'); return; }
    this.on = true; await this.start(); if (this.fen !== fen) return; if (this.busy) { this.next = fen; if (!this.job) this.send('stop'); } else this.go(fen);
  }
  go(fen) { if (!this.on) return; if (this.multi !== this.lines) { this.send(`setoption name MultiPV value ${this.lines}`); this.multi = this.lines; } this.busy = true; this.hold = this.now?.fen === fen ? { depth: this.now.depth, until: Date.now() + 1500 } : null; this.now = { fen, pv: [], depth: 0, nodes: 0, nps: 0 }; this.send(`position fen ${fen}`); this.send('go infinite'); }
  quit() { this.turn = null; this.no?.(new Error('quit')); this.no = null; this.w?.terminate(); if (this.big) take(-1); this.big = false; this.w = null; this.ready = null; this.busy = false; this.next = null; this.now = null; this.multi = 0; const l = [this.job, ...this.jobs]; this.job = null; this.jobs = []; for (const j of l) j?.no(new Error('quit')); clearTimeout(this.t); this.t = 0; }
}
// Lichess shares its deepest analysis of common positions with everyone
const known = new Map(); export async function cloud(fen) {
  if (known.has(fen)) return known.get(fen); let x = null; try { const r = await fetch('https://lichess.org/api/cloud-eval?multiPv=3&fen=' + encodeURIComponent(fen)); if (r.status === 429) return null; if (r.ok) { const j = await r.json(); x = { depth: j.depth, pv: j.pvs.map(p => ({ cp: p.cp ?? null, mate: p.mate ?? null, depth: j.depth, pv: p.moves.split(' ') })) }; } } catch { return null; } known.set(fen, x); return x;
}
