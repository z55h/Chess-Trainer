import { spawn } from 'child_process'; import readline from 'readline'; import { Engine } from '../core.js';
export async function nativeEngine(path = process.env.STOCKFISH || './stockfish') {
  const p = spawn(path), e = new Engine(s => p.stdin.write(s + '\n')); readline.createInterface({ input: p.stdout }).on('line', l => e.line(l));
  await e.start(64); e.quit = () => { p.stdin.write('quit\n'); }; return e;
}
