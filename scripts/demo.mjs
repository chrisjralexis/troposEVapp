// npm run demo — the whole Tropos ecosystem on synthetic data, one command (local or private Replit preview).
//   Core API :4000 · Operations :3000 (Experience Centre at /start.html) · Energy :5174 · Driver (web) :8081
// Flags: --rebuild  re-export the Driver web build (otherwise reused when present).
// Synthetic data only. Never deploy this publicly.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const run = (args, env = {}) => spawnSync('npm', args, { stdio: 'inherit', env: { ...process.env, ...env } });
const driverDir = 'apps/driver/dist-demo-live';
if (run(['run', 'build', '-w', 'tropos-operations']).status !== 0) { console.error('Operations build failed'); process.exit(1); }
if (process.argv.includes('--rebuild') || !existsSync(`${driverDir}/index.html`)) {
  console.log('Exporting Tropos Driver for the web (first run takes a minute)…');
  const r = run(['run', 'export:web', '-w', 'tropos-driver', '--', '--clear', '--output-dir', 'dist-demo-live'], { EXPO_PUBLIC_TROPOS_API_URL: '/api' });
  if (r.status !== 0) { console.error('Driver export failed'); process.exit(1); }
}
const env = { TROPOS_ENV: 'development', AUTH_MODE: 'dev', SIMULATION: 'on', ...process.env };
const procs = [
  ['api', 'npm', ['run', 'dev', '-w', '@tropos/core-api']],
  ['energy', 'npm', ['run', 'dev', '-w', '@tropos/energy']],
  ['ops', 'npm', ['run', 'start', '-w', 'tropos-operations']],
  ['driver', 'node', ['scripts/driver-server.mjs', driverDir, '8081']],
];
const kids = procs.map(([name, cmd, args]) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], env });
  const tag = (d) => process.stdout.write(String(d).split('\n').filter(Boolean).map((l) => `[${name}] ${l}`).join('\n') + '\n');
  p.stdout.on('data', tag); p.stderr.on('data', tag);
  p.on('exit', (code) => console.log(`[${name}] exited ${code}`));
  return p;
});
const stop = () => { for (const k of kids) k.kill('SIGTERM'); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
console.log('\n  Tropos Experience Centre → http://localhost:3000/start.html\n  Operations :3000 · Energy :5174 · Driver :8081 · Core API :4000 (synthetic data only)\n');
