import { serve } from '@hono/node-server';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config';
import { openDb } from './db/db';
import { migrate } from './db/migrate';
import { seed } from './db/seed';
import { createAuthProvider } from './auth/principal';
import { createApp } from './http/app';
import { createChargingSimulator } from './integrations/charging/simulator';
import { createPaymentSandbox } from './integrations/payments/sandbox';
import { simulatorHeartbeat } from './modules/sites';
import type { Deps } from './modules/common';

export async function buildDeps(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Deps> = {}): Promise<Deps> {
  const cfg = loadConfig(env);
  const db = await openDb(cfg);
  if (cfg.SIMULATION === 'off') throw new Error('No production charging/payment adapters are implemented yet — SIMULATION must be on (see docs/integrations).');
  const now = overrides.now ?? (() => new Date());
  return { cfg, db, auth: createAuthProvider(cfg), charging: createChargingSimulator({ now }), payments: createPaymentSandbox(), now, ...overrides };
}

async function main() {
  const deps = await buildDeps();
  const applied = await migrate(deps.db);
  if (applied.length) console.log(`migrations applied: ${applied.join(', ')}`);
  const empty = (await deps.db.query<{ n: number }>('SELECT count(*)::int n FROM tenants')).rows[0]!.n === 0;
  if (deps.cfg.AUTO_SEED === 'on' && (empty || deps.db.kind === 'pglite')) {
    const r = await seed(deps.db);
    console.log(`synthetic seed loaded (${r.energyIntervals} energy intervals)`);
  }
  const hb = setInterval(() => { simulatorHeartbeat(deps).catch((e) => console.error('heartbeat', e.message)); }, 60_000);
  const app = createApp(deps);
  const server = serve({ fetch: app.fetch, port: deps.cfg.PORT, hostname: deps.cfg.HOST }, (i) =>
    console.log(`Tropos Core API (${deps.cfg.TROPOS_ENV}, db=${deps.db.kind}, auth=${deps.cfg.AUTH_MODE}, simulation=${deps.cfg.SIMULATION}) on http://${deps.cfg.HOST}:${i.port}`));
  const stop = async () => { clearInterval(hb); server.close(); await deps.db.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
