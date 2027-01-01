import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { Chess } from '../vendor/chess.js'; import { whyOf, missing, analyseGame, Engine, plan, emptyDb, addGame, pack, unpack } from '../core.js'; import { newKey, publicOf, seal, unseal, lock, unlock } from '../crypto.js'; import { both } from '../text.js'; import { engineOf, games, shorts } from './engine.mjs';

test('errors become one word and never carry their message', () => {
  const e = (m, o) => Object.assign(new Error(m), o); for (const [x, w] of [[e('cc 429'), 'busy'], [e('li 404'), 'gone'], [e('server 503'), 'http-503'], [e('server 0'), 'net'], [new TypeError('fetch failed'), 'net'], [new TypeError('Load failed'), 'net'], [e('engine'), 'engine'], [e('x', { name: 'TimeoutError' }), 'timeout'], [e('x', { name: 'AbortError' }), 'cancelled'], [e('x', { status: 413 }), 'http-413'], [new SyntaxError('"bandar" is not JSON'), 'answer'], [new TypeError('bandar is undefined'), 'bug'], [undefined, 'bug']]) assert.equal(whyOf(x), w);
});
test('when one of two sites is down, its failure is passed on and the other still counts', async () => {
  const r = await missing({ cc: 'a', li: 'tester', speed: 'all' }, { have: new Set() }, { get: async u => (u.includes('chess.com') ? new Response('', { status: 503 }) : new Response(games(2))) }); assert.equal(r.games.length, 2); assert.equal(r.partial, true); assert.deepEqual(r.failed.map(whyOf), ['http-503']);
});
test('a busy Chess.com month is a failure, not an empty month', async () => {
  await assert.rejects(missing({ cc: 'a', speed: 'all' }, { have: new Set() }, { get: async u => (u.endsWith('archives') ? Response.json({ archives: ['https://x/2026/12'] }) : new Response('', { status: 429 })) }), /cc 429/);
});
test('a queen left hanging is found and named', async () => {
  const c = new Chess(); for (const m of 'e4 e5 Qh5 Nf6 Nc3 Nc6 d3 d6'.split(' ')) c.move(m); const g = { id: 'li1', t: 1, me: 'w', res: 'L', init: 300, inc: 0, clock: [], moves: c.history({ verbose: true }).map(m => m.from + m.to) };
  const r = await analyseGame(g, engineOf()); assert.ok(r.errors.length, 'a mistake is found'); assert.ok(r.errors.some(e => e.kind === 'capture'), r.errors.map(e => e.kind).join()); assert.equal(r.game.ev.length, 9);
});
test('quiet games are only glanced at, and the other side is not looked at all over again', async () => {
  const c = new Chess(); for (const m of 'e4 e5 Qh5 Nf6 Nc3 Nc6 d3 d6'.split(' ')) c.move(m); const g = { id: 'li1', t: 1, me: 'w', res: 'L', init: 300, inc: 0, clock: [], moves: c.history({ verbose: true }).map(m => m.from + m.to) };
  const e = engineOf(), asked = [], raw = e.raw.bind(e); e.raw = (f, n, m) => { asked.push(n); return raw(f, n, m); }; const r = await analyseGame(g, e, { quick: 20000, deep: 100000 }); assert.ok(asked.filter(n => n === 5000).length === 9, 'one glance for each position'); assert.ok(asked.filter(n => n === 100000).length <= 2 * (r.errors.length + 1), 'deep only around a mistake');
  const plies = r.errors.map(x => x.ply); assert.deepEqual(plies, plies.slice().sort((a, b) => a - b)); asked.length = 0; const o = await analyseGame({ ...r.game, moves: g.moves }, e, { quick: 20000, deep: 100000, mine: false, foe: true }); assert.ok(!asked.includes(5000)); assert.equal(o.errors.length, 0); assert.ok(o.game.f); assert.equal(o.game.n, 8 / 2, 'what was known about the game stays');
});
test('a short game counts when somebody made a mistake in it', async () => {
  const { games: l } = await missing({ li: 'tester', speed: 'all' }, { have: new Set() }, { get: async () => new Response(shorts()) }); assert.deepEqual(l.map(g => g.id), ['lishort0', 'lishort1', 'lishort2']); const [lost, won, left] = await Promise.all(l.map(g => analyseGame(g, engineOf())));
  assert.equal(lost.blank, false); assert.ok(lost.errors.some(e => e.ply === 5), 'the move that allowed mate'); assert.equal(won.blank, false); assert.equal(won.errors.length, 0); assert.ok(Object.keys(won.game.f).length, 'the mistake was the opponent\'s'); assert.equal(left.blank, true);
});
test('one mistake is chosen once there are enough games', () => {
  const db = emptyDb(); for (let i = 0; i < 80; i++) addGame(db, { game: { id: 'g' + i, t: i, n: 30, me: 'w', res: 'L' }, errors: i % 2 ? [{ id: 'e' + i, g: 'g' + i, t: i, ply: 20, kind: 'capture', p0: 60, p1: 20, reply: ['a1a2'], ok: [] }] : [], safe: null }); assert.equal(plan(db).focus.kind, 'capture');
});
test('scores survive being packed', () => { for (const s of [{ cp: 35, mate: null }, { cp: null, mate: 3 }, { cp: null, mate: -1 }]) assert.deepEqual(unpack(pack(s)), s); });
test('only the right key opens a box', async () => {
  const k = await newKey(), box = await seal(publicOf(k), [1, { a: 'x' }]); assert.deepEqual(await unseal(k, box), [1, { a: 'x' }]); await assert.rejects(unseal(await newKey(), box)); const a = new Uint8Array(32).fill(1), l = await lock(a, 'p', { v: 1 }); assert.deepEqual(await unlock(a, 'p', l), { v: 1 }); await assert.rejects(unlock(a, 'other', l));
});
test('every text is there in both languages, and every text the page asks for exists', () => {
  const walk = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? walk(v, p + k + '.') : [p + k])).sort(); assert.deepEqual(walk(both.en), walk(both.ar)); const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'); for (const [, k] of html.matchAll(/data-(?:t|label|place)="(\w+)"/g)) assert.ok(k in both.en, k);
});
test('the offline copy names every file the site loads', () => {
  const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), list = read('sw.js'); for (const f of ['app.js', 'study.js', 'live.js', 'store.js', 'account.js', 'core.js', 'board.js', 'health.js', 'crypto.js']) for (const [, m] of read(f).matchAll(/from '\.\/([\w/.-]+)'/g)) assert.ok(list.includes(`'${m}'`), `${m} is missing from sw.js`);
});
