// How often things work, how often they fail and how long they take, so that failures are seen and speed can be measured.
// Only counts leave the device: no name, no game, no position, nothing that says who it was. Without an accounts server nothing is sent.
import { SERVER } from './config.js';
import { whyOf } from './core.js';
const phone = /iPhone|iPad|iPod|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
export const counting = !!SERVER && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1';
const held = new Map(); let timer = 0;
// what: one of the words the server knows. why: 'ok', a word, or the error itself. ms: how long it took
export function count(what, why = 'ok', ms = 0) {
  if (typeof why !== 'string') why = whyOf(why); if (!counting || why === 'cancelled') return; const k = what + ' ' + why, x = held.get(k) || { what, why, phone, n: 0, ms: 0 };
  x.n++; x.ms += Math.max(0, Math.round(ms)); held.set(k, x); timer ||= setTimeout(send, 30000);
}
function send() {
  clearTimeout(timer); timer = 0; if (!held.size) return; const l = [...held.values()].slice(0, 40); held.clear();
  fetch(SERVER + '/health', { method: 'POST', body: JSON.stringify(l), keepalive: true, headers: { 'content-type': 'text/plain' } }).catch(() => {});      // one try. A count that is lost is not worth a second request.
}
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); }); addEventListener('pagehide', send);
// anything nobody caught: the file and the place in it, never the message, which could hold a name
const spot = (file, line, col) => { const f = /([a-z]+\.js)$/.exec(String(file).split(/[?#]/)[0])?.[1]; return f ? `${f}:${line}:${col}` : 'elsewhere'; };
addEventListener('error', e => { if (e.filename) count('page', spot(e.filename, e.lineno, e.colno)); });
addEventListener('unhandledrejection', e => { const m = /([^\s(]+\.js)[^:\s]*:(\d+):(\d+)/.exec(e.reason?.stack || ''); count('page', m ? spot(m[1], m[2], m[3]) : e.reason ? whyOf(e.reason) : 'elsewhere'); });
