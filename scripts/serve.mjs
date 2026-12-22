// Both services use loopback by default. No browser CORS policy changes needed.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
const prod = process.argv.includes('--production');
const apiPort = process.env.ROAM_API_PORT || '8156';
const port = process.env.PORT || '3000';
const python = process.env.ROAM_PYTHON || (existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3');
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill('SIGTERM');
  process.exitCode = code;
}
function start(cmd, args) {
  const child = spawn(cmd, args, { stdio: 'inherit' });
  children.push(child);
  child.once('exit', (code) => stop(code ?? 1));
  child.once('error', (error) => {
    console.error(error);
    stop(1);
  });
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
start(python, ['-m', 'uvicorn', 'backend.api:app', '--host', '127.0.0.1', '--port', apiPort]);
start(process.execPath, [
  'node_modules/next/dist/bin/next',
  prod ? 'start' : 'dev',
  '-H',
  '127.0.0.1',
  '-p',
  port,
]);
