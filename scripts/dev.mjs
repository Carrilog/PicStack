import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const children = [
  spawn('node', ['--watch', 'server/src/index.js'], { cwd: root, stdio: 'inherit' }),
  spawn('npm', ['--prefix', 'web', 'run', 'dev'], { cwd: root, stdio: 'inherit' }),
];

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

for (const child of children) {
  child.on('exit', (code) => {
    if (code && code !== 0) shutdown();
  });
}
