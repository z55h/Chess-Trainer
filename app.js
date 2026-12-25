import { Chess } from './vendor/chess.js';
import { Board } from './board.js';
import { Engine, KINDS, WINDOW, ENOUGH, SURE, SPEEDS, rates, plan, find, exchange, chance, goodName, findPlayer, missing, lastOf, analyseGame, keyOf } from './core.js';
import * as store from './store.js';
const { answer, sync, token, today } = store;

const $ = id => document.getElementById(id), n2 = x => x.toFixed(2), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), mv = s => `<bdi>${esc(s)}</bdi>`;
const KIND = {
  capture: ['أخذة ما شفتها', 'تلعب نقلتك، ثم ياخذ الخصم شي ما حسبت له.'], missed: ['ربح فاتك', 'كان عندك مكسب على الرقعة وما لعبته.'],
  pawn: ['بيدق ضاع', 'نقلة خسّرتك بيدق، أو تركت بيدق كان لك.'], tactic: ['ضربة ما توقعتها', 'الخصم رد بشوكة أو تسمير أو تهديد يكسب قطعة.'],
  mate: ['مات ما انتبهت له', 'نقلتك فتحت للخصم طريق كش مات.'], plan: ['نقلة ضعيفة في الوسط', 'ما خسرت قطعة، لكن موقفك صار أضعف بكثير.'],
  endgame: ['نهايات', 'غلطة حاسمة والقطع قليلة.'], opening: ['افتتاح', 'غلطة في أول 10 نقلات بدون خسارة قطع.'] };
const SPEED = { blitz: 'بليتز', rapid: 'رابد', bullet: 'بلت' };
const day = new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { day: 'numeric', month: 'long' }), when = t => day.format(new Date(t * 1000));
const at = fen => new Chess(fen, { skipValidation: true }), legal = c => c.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));
const san = (fen, u) => { const c = at(fen); return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san; }, after = (fen, u) => { const c = at(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };
const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : `${n} ${n < 11 ? few : many}`), games = n => count(n, 'مباراة وحدة', 'مباراتين', 'مباريات', 'مباراة');
let me = null, db = null, puzzles = {}, job = 0;

// ---------- engines on this device, loaded only when needed ----------
const boot = () => new Promise((ok, no) => { const w = new Worker('engine/stockfish-19-lite-single.js'), e = new Engine(s => w.postMessage(s)); w.onmessage = m => String(m.data).split('\n').forEach(l => e.line(l.trim())); w.onerror = () => no(new Error('engine')); e.quit = () => w.terminate(); e.start(16).then(() => ok(e)); });
let one; const local = () => (one ??= boot().catch(e => { one = null; throw e; }));

// ---------- home: one player's mistake ----------
const peek = new Board($('peekBoard'), () => {}); let peekItem;
function home() {
  const s = plan(db), f = s.focus; $('start-train').hidden = !f; for (const e of document.querySelectorAll('[data-full]')) e.hidden = !f;
  if (!f) { $('fName').textContent = 'نحلل مبارياتك'; $('fWhat').textContent = `غلطتك تطلع بعد أول ${ENOUGH} مباراة.`; $('fLead').textContent = ''; $('peek').hidden = true; return; }
  $('fLead').textContent = 'تشتغل الحين على';
  const kind = f.kind, last = rates(db, WINDOW), now = last.of[kind].rate, all = rates(db, 400), since = db.games.length - f.at;
  $('fName').textContent = KIND[kind][0]; $('fWhat').textContent = KIND[kind][1]; $('fNow').textContent = n2(now); $('fSpan').textContent = `في آخر ${last.games} مباراة`;
  $('fBar').style.width = Math.max(2, Math.min(100, (f.base - now) / (f.base - f.goal) * 100)) + '%'; $('fBase').innerHTML = `البداية ${mv(n2(f.base))}`; $('fGoal').innerHTML = `الهدف ${mv(n2(f.goal))}`;
  if (!job) $('status').textContent = db.games.length < SURE ? `نتيجة أولية من ${games(db.games.length)}. تتأكد بعد ${SURE}.` : since >= WINDOW ? 'إذا وصل المعدل للهدف ننتقل للخطأ اللي بعده.' : `باقي ${games(WINDOW - since)} قبل ما نحكم إنه خف.`;
  const mine = db.errors.filter(e => e.kind === kind && e.p0 >= 50 && e.p0 - e.p1 >= 20 && e.why !== 'exchange' && e.reply.length).sort((a, b) => a.t - b.t).slice(-12); peekItem = mine[new Date().getDate() % mine.length];
  if (peekItem) { const e = peekItem, c = after(e.fen, e.mv); peek.orient(e.fen.split(' ')[1]); peek.show(c, { instant: true }); peek.arrows([[e.mv, 'you'], [e.reply[0], 'opp']]); $('peekText').innerHTML = `${when(e.t)}: النقلة ${mv(san(e.fen, e.mv))} ورد الخصم ${mv(san(c.fen(), e.reply[0]))}، ونزلت فرصة الفوز من ${mv(e.p0 + '%')} إلى ${mv(e.p1 + '%')}.`; }
  $('peek').hidden = !peekItem;
  chart(kind, f.goal);
  const top = Math.max(...KINDS.map(k => all.of[k].cost));
  $('queue').innerHTML = KINDS.filter(k => k !== kind && all.of[k].n).sort((a, b) => all.of[b].cost - all.of[a].cost).map(k => `<button data-k="${k}"><b>${KIND[k][0]}</b><span>${s.done.some(x => x.kind === k) ? 'خلصت منه' : mv(n2(all.of[k].rate)) + ' في المباراة'}</span><small>${KIND[k][1]}</small><span class="bar"><i style="width:${all.of[k].cost / top * 100}%"></i></span></button>`).join('');
  const by = {}; for (const e of db.errors) (by[e.g] ||= []).push(e);
  $('games').innerHTML = db.games.slice(-8).reverse().map(g => `<div class="g"><span class="r ${g.res}">${{ W: 'فوز', L: 'خسر', D: 'تعادل' }[g.res]}</span><div>${when(g.t)} ضد ${mv(g.opp ?? '؟')}${(by[g.id] || []).sort((a, b) => a.ply - b.ply).map(e => `<button class="link" data-e="${esc(e.id)}">نقلة ${(e.ply >> 1) + 1}: ${KIND[e.kind][0]}</button>`).join('') || '<br><small>بدون غلطات كبيرة</small>'}</div><a href="${esc(g.url)}" target="_blank" rel="noopener">المباراة</a></div>`).join('');
  const d = store.progress.days[today()]; $('foot').innerHTML = `آخر تحديث: ${when(db.updated)}. عدد المباريات: ${mv(db.games.length)}.${d ? ` حليت اليوم ${mv(d[0])}، وصح منها ${mv(d[1])}.` : ''}`;
}
let drawn; function chart(kind, goal) {
  const g = db.games, hit = new Map(); for (const e of db.errors) if (e.kind === kind) hit.set(e.g, (hit.get(e.g) || 0) + 1);
  const y = []; let sum = 0; g.forEach((x, i) => { sum += hit.get(x.id) || 0; if (i >= WINDOW) sum -= hit.get(g[i - WINDOW].id) || 0; if (i >= WINDOW - 1) y.push(sum / WINDOW); });
  if (y.length < 2) return; const a = y[0], b = y.at(-1), change = (b - a) / a;
  $('cTitle').textContent = Math.abs(change) < .12 ? `ثابت تقريبًا: من ${n2(a)} إلى ${n2(b)}` : change < 0 ? `نزل من ${n2(a)} إلى ${n2(b)}` : `زاد من ${n2(a)} إلى ${n2(b)}`;
  drawn = () => { const s = $('chart'), W = s.clientWidth, H = 210, L = 38, R = 14, T = 16, B = 30, m = Math.max(...y, goal) * 1.12, X = i => L + i / (y.length - 1) * (W - L - R), Y = v => T + (1 - v / m) * (H - T - B); if (!W) return;
    s.innerHTML = `<g direction="ltr">${[0, .5, 1].filter(v => v < m).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 8}" y="${Y(v) + 5}" text-anchor="end">${v}</text>`).join('')}<line x1="${L}" x2="${W - R}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--ok)" stroke-width="2" stroke-dasharray="6 6"/><text x="${L + 6}" y="${Y(goal) - 7}" text-anchor="start" style="fill:var(--ok);font-weight:600">${n2(goal)}</text><path d="M${y.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L')}" fill="none" stroke="var(--red)" stroke-width="3" stroke-linejoin="round"/><circle cx="${X(y.length - 1)}" cy="${Y(b)}" r="6" fill="var(--red)"/></g><text x="${L}" y="${H - 6}" text-anchor="end">${when(g[WINDOW - 1].t)}</text><text x="${W - R}" y="${H - 6}" text-anchor="start">${when(g.at(-1).t)}</text>`; }; drawn();
}
new ResizeObserver(() => drawn?.()).observe($('chart'));

// ---------- "analyse now": fetch this player's new games and score them here, several at a time ----------
const say = t => $('status').textContent = t, scanText = n => $('scan').textContent = n ? `حلّل ${n === 1 ? 'المباراة الجديدة' : n === 2 ? 'مباراتين جديدة' : `${n} ${n < 11 ? 'مباريات' : 'مباراة'} جديدة`}` : 'حلّل الآن';
async function look() { const p = me, l = (await missing(p, { have: new Set(db.games.map(g => g.id)), full: db.full, last: lastOf(db.games) })).games; if (p === me && !job) scanText(l.length); return l; }
async function scan() {
  if (job) return; const my = job = Date.now(), p = me, d = db, first = !d.games.length; $('scan').disabled = true; const pool = [];
  try {
    say('أسحب المباريات…'); const todo = await look(); if (!todo.length) { d.full = true; await store.saveDb(p, d); say(d.games.length ? `ما فيه مباريات جديدة. آخر مباراة: ${when(d.games.at(-1).t)}.` : `ما لقيت مباريات ${SPEED[p.speed]} في هذا الحساب. غيّر النوع من «حسابي».`); return; }
    const total = todo.length; let done = 0, bad = 0, next = 0; $('runBox').hidden = false; $('run').style.width = '0'; say(`أحلل ${games(total)}…`);
    const work = async e => { while (next < total && job === my) { const r = await analyseGame(todo[next++], e, { quick: 20000, deep: 80000 }); if (job !== my) return; store.addLocal(d, r); d.updated = Math.floor(Date.now() / 1000); bad += r.errors.length; done++; $('run').style.width = done / total * 100 + '%'; say(`حللت ${done} من ${total}. ${first ? 'خل الصفحة مفتوحة لين نخلص.' : ''}`); if (done % 5 === 0 || done === total) { await store.saveDb(p, d); if (me === p && !$('home').hidden) home(); } } };
    const n = Math.min(total, 6, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); await Promise.all(Array.from({ length: n }, async () => { const e = await boot(); pool.push(e); await work(e); }));
    if (job !== my) return; d.full = true; await store.saveDb(p, d); scanText(0); job = 0; if (me === p && !$('home').hidden) home(); const k = plan(d).focus?.kind; say(`خلصنا ${games(total)}، وفيها ${count(bad, 'غلطة وحدة', 'غلطتين', 'غلطات', 'غلطة')}.${k ? ` أكثر شي يخسّرك: ${KIND[k][0]}.` : ` نحتاج مباريات أكثر عشان نحدد غلطة وحدة.`}`);
  } catch (x) { say(x.message === 'engine' ? 'المحرك ما اشتغل في هذا المتصفح.' : 'ما قدرت أوصل لـ Chess.com وLichess من هذا الرابط.'); } finally { pool.forEach(e => e.quit()); if (job === my || !job) { job = 0; $('scan').disabled = false; $('runBox').hidden = true; } }
}

// ---------- training ----------
const board = new Board($('board'), u => move?.(u)); let move = null, session = 0;
const ask = (t, p = '', m = '', tone = '') => { $('qT').innerHTML = t; $('qT').className = tone; $('qP').innerHTML = p; $('qM').innerHTML = m; };
const buttons = list => { $('act').innerHTML = list.map(([t, , c], i) => `<button data-i="${i}" class="${c || ''}">${t}</button>`).join(''); $('act').onclick = e => { const b = e.target.closest('button'); if (b) list[b.dataset.i][1](); }; };
const next = (t = 'كمّل') => new Promise(ok => { buttons([[t, ok]]); $('act').firstChild.focus({ preventScroll: true }); });
const played = extra => new Promise(ok => { move = u => { move = null; $('act').innerHTML = ''; ok(u); }; buttons(extra ? [[extra, () => { move = null; $('act').innerHTML = ''; ok(null); }, 'alt']] : []); });
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const facts = e => `${when(e.t)}${e.left != null ? `، كان باقي لك ${mv(clock(e.left))}` : ''}${e.spent != null ? ` وفكرت ${mv(e.spent)} ثانية` : ''}.`;
async function fair(fen, u, best) { try { const e = await Promise.race([local(), new Promise((_, no) => setTimeout(no, 4000))]), w = fen.split(' ')[1] === 'w'; const [a, b] = [await e.score(after(fen, u).fen(), 60000), await e.score(after(fen, best).fen(), 60000)]; return chance(a, w) >= chance(b, w) - 8; } catch { return false; } }

async function reply(e, safe) {                                  // look at the opponent's answer first
  const me = e.fen.split(' ')[1], opp = me === 'w' ? 'b' : 'w', c = after(e.fen, e.mv), fen = c.fen(), name = mv(san(e.fen, e.mv)); board.orient(me); board.show(at(e.fen), { instant: true }); await new Promise(f => setTimeout(f, 350)); board.show(c, { legal: legal(c), side: opp, last: e.mv }); board.arrows([[e.mv, 'you']]);
  const catching = safe || e.kind === 'capture';
  ask(catching ? `لعبت ${name}. فيه أخذة تكسب للخصم؟` : e.kind === 'mate' ? `لعبت ${name}. وين المات؟` : `لعبت ${name}. وش أقوى رد للخصم؟`, catching ? 'حرّك قطعة الخصم، أو اضغط «ما فيه».' : 'حرّك قطعة الخصم.');
  const u = await played(catching ? 'ما فيه' : null);
  if (safe) { const ok = !u; if (u) board.show(after(fen, u), { last: u }); ask(ok ? 'صح، نقلتك كانت سليمة' : 'لا، هذي ما تكسب', ok ? 'مو كل نقلة فيها فخ. المهم إنك شيّكت.' : 'تقدر ترد عليها وما تخسر شي.', '', ok ? 'good' : 'bad'); await next(); return ok; }
  const r = e.reply[0], x = c.get(r.slice(2, 4)), m = u && at(fen), t = m && find(m, u), ok = !!u && (u === r || (catching && u.slice(2, 4) === r.slice(2, 4)) || (catching && t.captured && exchange(m, t) >= 2) || (e.kind === 'mate' && after(fen, u).isCheckmate()));
  const show = ok ? u : r; board.show(after(fen, show), { last: show }); board.arrows([[show, 'opp']]); const taken = c.get(show.slice(2, 4)) || x;
  ask(ok ? 'صح' : u ? 'مو هذي' : 'فيه', `${mv(san(fen, show))} ${e.kind === 'mate' ? 'تبدأ المات' : taken ? `تاخذ ${{ p: 'البيدق', n: 'الحصان', b: 'الفيل', r: 'القلعة', q: 'الوزير' }[taken.type]}` : 'أقوى رد'}، وفرصة فوزك تنزل من ${mv(e.p0 + '%')} إلى ${mv(e.p1 + '%')}.`, facts(e), ok ? 'good' : 'bad'); await next('العب نقلة أحسن'); return ok;
}
async function better(e, title, hint = '') {                     // then play something that holds
  const me = e.fen.split(' ')[1], c = at(e.fen); board.orient(me); board.show(c, { legal: legal(c), side: me }); ask(title, hint); const u = await played(); board.show(after(e.fen, u), { last: u });
  let ok = e.ok.includes(u); if (!ok && u !== e.mv) { ask('لحظة، أشيّك على نقلتك…'); ok = await fair(e.fen, u, e.best[0]); }
  if (!ok) { board.show(c); board.arrows([[u, 'opp'], [e.best[0], 'best']]); }
  ask(ok ? 'ممتاز' : u === e.mv ? 'هذي نفس نقلتك في المباراة' : 'فيه أحسن منها', ok ? (u === e.best[0] ? 'هذي أقوى نقلة في الموقف.' : `نقلة جيدة. اختيار المحرك كان ${mv(san(e.fen, e.best[0]))}.`) : `الأحسن ${mv(san(e.fen, e.best[0]))}.`, facts(e), ok ? 'good' : 'bad'); await next('اللي بعده'); return ok;
}
async function puzzle([id, fen, line]) {
  const m = line.split(' '), c = at(fen), me = fen.split(' ')[1] === 'w' ? 'b' : 'w'; board.orient(me); board.show(c, { instant: true }); await new Promise(f => setTimeout(f, 400)); let ok = true, f = after(fen, m[0]).fen(); board.show(at(f), { last: m[0] });
  for (let i = 1; i < m.length; i += 2) { const p = at(f); board.show(p, { legal: legal(p), side: me, last: m[i - 1] }); ask('عندك ربح هنا. وينه؟', 'لغز من Lichess بنفس نوع الخطأ.'); const u = await played(); if (u !== m[i] && !after(f, u).isCheckmate()) { ok = false; board.arrows([[u, 'opp'], [m[i], 'best']]); ask('مو هذي', `الحل ${mv(san(f, m[i]))}.`, '', 'bad'); await next('اللي بعده'); return ok; } f = after(f, u).fen(); board.show(at(f), { last: u }); if (m[i + 1]) { await new Promise(r => setTimeout(r, 450)); f = after(f, m[i + 1]).fen(); } }
  ask('صح', 'كملت الضربة للنهاية.', '', 'good'); await next('اللي بعده'); return ok;
}
async function solve(x) {
  if (x.puz) return puzzle(x.puz); if (x.safe) return reply(x.safe, true); const e = x.err;
  if (['capture', 'tactic', 'mate'].includes(e.kind) && e.reply.length) { const a = await reply(e), b = await better(e, 'والحين العب نقلة أحسن', 'نقلة ما تعطيه هالفرصة.'); return a && b; }
  if (e.kind === 'missed') return better(e, e.why === 'mate' ? 'عندك كش مات. وش أول نقلة؟' : 'عندك ربح هنا. وينه؟', 'موقف من مباراتك.');
  return better(e, `هنا لعبت ${mv(san(e.fen, e.mv))}. وش الأحسن؟`, `نزلت فرصة فوزك من ${mv(e.p0 + '%')} إلى ${mv(e.p1 + '%')}.`);
}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const due = (list, id) => { const now = Date.now(), C = store.progress.cards; return [...list.filter(x => C[id(x)]?.due <= now).sort((a, b) => C[id(a)].due - C[id(b)].due), ...shuffle(list.filter(x => !C[id(x)]).sort((a, b) => (b.t / 86400 + (b.p0 - b.p1) / 4 || 0) - (a.t / 86400 + (a.p0 - a.p1) / 4 || 0)).slice(0, 40)), ...shuffle(list.filter(x => C[id(x)]?.due > now))]; };
function build(kind) {
  const own = due(db.errors.filter(e => e.kind === kind && e.p0 >= 30), e => e.id).map(e => ({ id: e.id, err: e }));
  if (kind === 'capture') return shuffle([...own.slice(0, 7), ...due(db.safe, s => s.id).slice(0, 3).map(s => ({ id: s.id, safe: s }))]);
  const pz = { missed: ['free', 'fork', 'pin', 'discovered', 'trap'], mate: ['mate'] }[kind];
  if (pz) return shuffle([...own.slice(0, 6), ...due(pz.flatMap(k => puzzles[k] || []), p => 'pz' + p[0]).slice(0, 4).map(p => ({ id: 'pz' + p[0], puz: p }))]);
  return own.slice(0, 10);
}
let current;
async function train(kind, items = build(kind)) {
  const my = ++session; current = kind; view('train'); $('play').hidden = false; $('done').hidden = true; local().catch(() => {}); let good = 0; const marks = items.map(() => ''); const dots = i => $('dots').innerHTML = marks.map((m, j) => `<i class="${m || (j === i ? 'c' : '')}"></i>`).join('');
  for (const [i, x] of items.entries()) { dots(i); const ok = await solve(x); if (my !== session) return; answer(x.id, ok); marks[i] = ok ? 'y' : 'n'; if (ok) good++; }
  dots(-1); $('play').hidden = true; $('done').hidden = false; $('dN').innerHTML = mv(`${good}/${items.length}`); $('dT').textContent = good === items.length ? 'كلها صح' : good >= items.length * .7 ? 'شغل نظيف' : 'اللي غلطت فيها ترجع لك'; $('dP').textContent = kind === 'capture' ? 'الاختبار الحقيقي في مباراتك الجاية: قبل ما تترك القطعة، اسأل «وش يقدر ياخذ؟».' : 'المواقف اللي غلطت فيها ترجع لك الجلسة الجاية، والصح يرجع بعد أيام.'; sync().catch(() => {});
}
function view(v) {
  for (const k of ['start', 'home', 'me', 'train']) $(k).hidden = k !== v; $('bar').hidden = v === 'train' || v === 'start'; $('toHome').className = 'link' + (v === 'home' ? ' on' : ''); $('toMe').className = 'link' + (v === 'me' ? ' on' : ''); scrollTo(0, 0);
  if (v !== 'train') { session++; move = null; } if (v === 'home') home(); if (v === 'me') account();
}

// ---------- start: which site, which name ----------
let found = null; const tell = t => $('startMsg').textContent = t;
function startPage() {
  view('start'); found = null; $('form').hidden = false; $('confirm').hidden = true; tell(''); const l = store.players(); $('knownBox').hidden = !l.length;
  $('known').innerHTML = l.map((p, i) => `<button type="button" data-i="${i}">${mv(p.name)}، ${SPEED[p.speed]}</button>`).join(''); $('known').onclick = e => { const b = e.target.closest('button'); if (b) open({ ...l[b.dataset.i] }); };
}
async function check() {
  const cc = $('inCc').value.trim().replace(/^@/, ''), li = $('inLi').value.trim().replace(/^@/, ''); if (!cc && !li) return tell('اكتب اسمك في واحد من الموقعين.');
  for (const [u, s] of [[cc, 'Chess.com'], [li, 'Lichess']]) if (u && !goodName(u)) return tell(`اسم ${s} فيه حرف غلط. انسخه مثل ما هو في صفحتك.`);
  $('check').disabled = true; tell('أدوّر على الحساب…'); const speeds = {}, names = {};
  try {
    for (const [k, u, s] of [['cc', cc, 'Chess.com'], ['li', li, 'Lichess']]) { if (!u) continue; const r = await findPlayer(k, u); if (!r) return tell(`ما لقيت «${u}» في ${s}. تأكد من الاسم.`); names[k] = r.name; for (const [q, v] of Object.entries(r.speeds)) (speeds[q] ||= []).push([s, v]); }
  } catch { const p = { name: cc || li, ...(cc && { cc }), ...(li && { li }), speed: 'blitz' }; if (!store.onGitHub && (await fetch(`data/seed/${keyOf(p)}.json`).catch(() => ({}))).ok) return open(p); return tell(store.onGitHub ? 'ما فيه اتصال بالموقع الحين. جرب بعد شوي.' : 'نسخة التجربة ما تقدر تتصل بمواقع الشطرنج. الحسابات الجديدة تشتغل بعد النقل إلى GitHub.'); } finally { $('check').disabled = false; }
  const l = SPEEDS.filter(q => speeds[q]); if (!l.length) return tell('الحساب موجود، لكن ما فيه مباريات بليتز ولا رابد ولا بلت.');
  const n = q => speeds[q].reduce((a, x) => a + x[1].games, 0), last = q => Math.max(0, ...speeds[q].map(x => x[1].last || 0)); l.sort((a, b) => n(b) - n(a)); found = { name: names.cc || names.li, ...(names.cc && { cc: names.cc }), ...(names.li && { li: names.li }), speed: [...l].sort((a, b) => last(b) - last(a))[0] }; tell('');
  $('form').hidden = true; $('confirm').hidden = false; $('knownBox').hidden = true; $('cfText').innerHTML = `لقينا ${mv(found.name)}. على أي نوع تبغى تشتغل؟`;
  const draw = () => { $('speeds').innerHTML = l.map(q => `<button type="button" data-q="${q}" aria-pressed="${q === found.speed}">${SPEED[q]}<small>${speeds[q].map(([s, v]) => `${s} ${mv(v.rating)}`).join('<br>')}</small></button>`).join(''); }; draw(); $('speeds').onclick = e => { const b = e.target.closest('button'); if (b) { found.speed = b.dataset.q; draw(); } }; $('begin').focus();
}
let auto = { on: false };
async function open(p, show = 'home') {
  job = 0; scanText(0); $('scan').disabled = false; $('runBox').hidden = true; say(''); me = await store.remember(p); db = await store.openDb(me); await store.openProgress(me); auto = { on: false }; $('whoName').innerHTML = `${mv(me.name)}، ${SPEED[me.speed]}`; view(show); const mine = me;
  auto = await store.pull(me, db).catch(() => ({ on: false })); if (me !== mine) return; if (auto.added && !$('home').hidden) home(); if (!$('me').hidden) account();
  if (!db.full) scan(); else look().catch(() => {}); sync().then(r => r === 'ok' && me === mine && !$('home').hidden && home()).catch(() => {});
}

// ---------- my account ----------
let asking = null;
function account() {
  $('meName').innerHTML = mv(me.name); $('meWhat').innerHTML = [me.cc && mv(`Chess.com: ${me.cc}`), me.li && mv(`Lichess: ${me.li}`), `النوع: ${SPEED[me.speed]}`].filter(Boolean).join('<br>');
  $('autoText').textContent = !store.onGitHub ? 'يشتغل بعد نقل الموقع إلى GitHub.' : auto.on ? (auto.updated ? `شغال. آخر تحديث من السيرفر: ${when(auto.updated)}.` : 'شغال. أول تحليل على السيرفر ياخذ وقت، ويطلع لك هنا إذا خلص.') : 'مطفي. مبارياتك تتحلل على جهازك لما تفتح الموقع.';
  $('auto').hidden = !store.onGitHub || (auto.on && !token()); $('auto').textContent = auto.on ? 'أوقفه' : token() ? 'شغّله' : 'اطلب تشغيله'; $('auto').className = auto.on ? 'alt' : ''; for (const k of ['autoMsg', 'mineMsg', 'inviteMsg']) $(k).textContent = '';
  $('ask').hidden = !asking; if (asking) $('askText').innerHTML = `${mv(asking.cc || asking.li)} (${SPEED[asking.speed]}) يبغى مبارياته تتحلل كل 12 ساعة. نتيجته مشفّرة وما تقدر تشوفها. اسم حسابه فقط يبان في ملفات الموقع.`;
}
async function share(text, url, out, msg, secret) { if (!secret) try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(url); $(out).textContent = msg; } catch { $(out).innerHTML = `<bdi style="overflow-wrap:anywhere;user-select:all">${esc(url)}</bdi>`; } }
const RESULT = { denied: 'المفتاح ما عنده صلاحية. افتح «لصاحب الموقع» وحطه من جديد.', net: 'ما فيه اتصال بـ GitHub.', busy: 'جرب مرة ثانية بعد شوي.' };

// ---------- wiring ----------
$('form').onsubmit = e => { e.preventDefault(); check(); }; $('begin').onclick = () => found && open(found); $('redo').onclick = () => startPage();
$('change').onclick = () => startPage(); $('toMe').onclick = () => view('me'); $('toHome').onclick = () => view('home');
$('start-train').onclick = () => train(plan(db).focus.kind); $('scan').onclick = scan; $('quit').onclick = $('back').onclick = () => view('home'); $('again').onclick = () => train(current);
$('peek').onclick = () => train(peekItem.kind, [{ id: peekItem.id, err: peekItem }]);
$('queue').onclick = e => { const b = e.target.closest('button'); if (b) train(b.dataset.k); };
$('games').onclick = e => { const b = e.target.closest('[data-e]'); if (b) { const x = db.errors.find(x => x.id === b.dataset.e); train(x.kind, [{ id: x.id, err: x }]); } };
$('auto').onclick = async () => { const o = $('autoMsg'); if (!token()) return share('شغّل لي التحديث التلقائي في «خطأ واحد»', store.requestLink(me), 'autoMsg', 'نسخنا رابط طلبك. أرسله لصاحب الموقع.'); const on = !auto.on; o.textContent = 'لحظة…'; const r = await store.enrol(me, on).catch(() => 'net'); if (r === 'ok') { auto = { on }; account(); } o.textContent = r === 'ok' ? (on ? 'اشتغل. أول تحليل يبدأ الحين على السيرفر.' : 'وقف، وملفاتك على السيرفر تنحذف مع التحديث الجاي.') : RESULT[r]; };
$('askYes').onclick = async () => { $('askMsg').textContent = 'لحظة…'; const r = await store.enrol(asking).catch(() => 'net'); $('askMsg').textContent = r === 'ok' ? 'اشتغل له.' : RESULT[r]; if (r === 'ok') { asking = null; $('askYes').hidden = $('askNo').hidden = true; } };
$('askNo').onclick = () => { asking = null; if (me) account(); else startPage(); };
$('mine').onclick = () => share('', store.privateLink(me), 'mineMsg', 'انتسخ. افتحه في جهازك الثاني فقط.', true);
$('invite').onclick = () => (store.onGitHub ? share('وش أكثر غلطة تخسّرك في الشطرنج؟', store.siteLink(), 'inviteMsg', 'نسخنا الرابط. أرسله لصديقك.') : $('inviteMsg').textContent = 'يشتغل بعد النقل إلى GitHub.');
{ let sure = 0; $('wipe').onclick = async () => { if (!sure) { sure = setTimeout(() => { sure = 0; $('wipe').textContent = 'امسح بياناتي من هذا الجهاز'; }, 5000); $('wipe').textContent = 'اضغط مرة ثانية للتأكيد'; return; } clearTimeout(sure); sure = 0; $('wipe').textContent = 'امسح بياناتي من هذا الجهاز'; job = 0; await store.wipe(me); me = null; startPage(); }; }
addEventListener('keydown', e => { if (!$('train').hidden && (e.key === 'Enter' || e.key === ' ') && e.target === document.body) { e.preventDefault(); $('act').querySelector('button:not(.alt)')?.click(); } });
$('openSync').onclick = () => { $('syncForm').hidden = $('syncSave').hidden = !store.onGitHub; $('syncText').textContent = store.onGitHub ? (token() ? 'هذا الجهاز مربوط: تقدر تشغّل التحديث التلقائي لك ولأصدقائك، وتدريبك يتزامن بين أجهزتك.' : 'لصاحب المستودع فقط. بمفتاح من GitHub تشغّل التحديث التلقائي لك ولأصدقائك. المفتاح ينحفظ في هذا الجهاز، ولا ترسله لأحد.') : 'هذي تشتغل بعد نقل الموقع إلى GitHub.'; $('syncMsg').textContent = ''; $('syncBox').showModal(); };
$('syncClose').onclick = () => $('syncBox').close();
$('syncSave').onclick = async () => { const v = $('token').value.trim(); if (v) store.setToken(v); $('token').value = ''; if (!token()) return $('syncMsg').textContent = 'الصق المفتاح أول.'; $('syncMsg').textContent = 'أجرب الاتصال…'; const r = await store.checkToken().catch(() => 'net'); if (r === 'denied') store.setToken(''); $('syncMsg').textContent = r === 'ok' ? 'تم. هذا الجهاز مربوط.' : r === 'denied' ? 'المفتاح ما عنده صلاحية على هذا المستودع. تأكد من Contents: Read and write.' : RESULT[r]; account(); };
{ const b = new Board($('startBoard'), () => {}); b.show(new Chess('rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3'), { instant: true }); b.arrows([['d1h5', 'you'], ['f6h5', 'opp']]); }
(async () => {
  puzzles = await fetch('data/puzzles.json').then(r => r.json()).catch(() => ({}));
  const link = store.readPrivate(), ask = store.readRequest(), p = link || store.active(); if (ask && token()) asking = ask;
  if (p) await open(p, asking ? 'me' : 'home'); else { startPage(); if (asking) tell('افتح حسابك أول، ثم افتح رابط الطلب مرة ثانية.'); asking = null; }
  if ('serviceWorker' in navigator && /github\.io$|^localhost$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
addEventListener('hashchange', () => { if (/^#(me|add)=/.test(location.hash)) location.reload(); });
