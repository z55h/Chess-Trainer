import { spawn } from 'child_process'; import readline from 'readline'; import { Engine } from '../core.js';
export async function nativeEngine(path = process.env.STOCKFISH || './stockfish', hash = 64) {
  const p = spawn(path), e = new Engine(s => p.stdin.write(s + '\n')); readline.createInterface({ input: p.stdout }).on('line', l => e.line(l));
  p.on('error', () => e.fail()); p.on('exit', () => e.fail()); p.stdin.on('error', () => {});      // an engine that dies must fail its question, not leave it open for ever
  await e.start(hash); e.quit = () => { p.stdin.write('quit\n'); }; return e;
}
