// Starts the Core API, Tropos Energy and Tropos Operations together (Replit / local).
// The Driver mobile app runs separately with Expo (see docs/08-setup.md).
import { spawn } from 'node:child_process';
const procs = [
  ['api', 'npm', ['run', 'dev', '-w', '@tropos/core-api']],
  ['energy', 'npm', ['run', 'dev', '-w', '@tropos/energy']],
  ['ops', 'npm', ['run', 'start', '-w', 'tropos-operations']],
];
const kids = procs.map(([name, cmd, args]) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
  const tag = (d) => process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n');
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  p.on('exit', (code) => console.log(`[${name}] exited ${code}`));
  return p;
});
const stop = () => { for (const k of kids) k.kill('SIGTERM'); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log('Core API :4000 · Energy :5174 · Operations :3000 (/live for the API console)');
