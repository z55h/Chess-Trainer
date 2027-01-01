// stands in for the chess sites in update.test.mjs: the name says how the site behaves
import { games, shorts } from './engine.mjs';
const real = fetch; globalThis.fetch = async (u, o) => { u = String(u); if (!u.startsWith('https://lichess.org')) return real(u, o); const n = /user\/(\w+)/.exec(u)[1]; return n === 'gone1' ? new Response('', { status: 404 }) : n === 'down1' ? new Response('', { status: 503 }) : n === 'junk1' ? new Response('{"hidden') : new Response(games(3, n) + (n === 'short1' ? '\n' + shorts(n) : '')); };
