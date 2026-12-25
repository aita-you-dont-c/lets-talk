import { spawn } from 'node:child_process';
import path from 'node:path';

const port = process.env.PORT || '8080';
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');

console.log(`Starting Let's Talk on http://localhost:${port}`);

const child = spawn(nextBin, ['start', '-H', host, '-p', port], {
  stdio: 'inherit',
  env: process.env,
});

child.on('exit', (code) => {
  process.exit(code ?? 0);
});
