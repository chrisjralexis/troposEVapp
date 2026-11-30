import { serve } from '@hono/node-server';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config';
import { openDb } from './db/db';
import { migrate } from './db/migrate';
import { seed } from './db/seed';
import { lockSyntheticAccounts } from './db/bootstrap';
import { profileOf } from './config';
import { createAuthProvider } from './auth/principal';
import { createSessionService } from './auth/sessions';
import { createApp } from './http/app';
import { createChargingSimulator } from './integrations/charging/simulator';
import { createPaymentSandbox } from './integrations/payments/sandbox';
import { createChargingService } from './services/charging';
import { startEngine } from './services/engine';
import type { Deps } from './modules/common';

export async function buildDeps(env: NodeJS.ProcessEnv = process.env, overrides: Partial<Deps> = {}): Promise<Deps> {
  const cfg = loadConfig(env);
  const db = await openDb(cfg);
  if (cfg.SIMULATION === 'off') throw new Error('No production charging/payment adapters are implemented yet — SIMULATION must be on (see docs/integrations).');
  const now = overrides.now ?? (() => new Date());
  return { cfg, db, auth: createAuthProvider(cfg), charging: createChargingSimulator({ now }), payments: createPaymentSandbox(), now, sessions: createSessionService(cfg, db, now), ...overrides };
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
  // Outside the demo profile, synthetic fixture accounts are always locked (no demo sign-in).
  if (profileOf(deps.cfg) !== 'demo') console.log(`synthetic accounts locked: ${await lockSyntheticAccounts(deps.db)}`);
  const svc = createChargingService(deps);
  const stopEngine = deps.cfg.ENGINE === 'on' ? startEngine(deps, svc) : () => {};
  const app = createApp(deps, svc);
  const server = serve({ fetch: app.fetch, port: deps.cfg.PORT, hostname: deps.cfg.HOST }, (i) =>
    console.log(`Tropos Core API (${deps.cfg.TROPOS_ENV}, db=${deps.db.kind}, auth=${deps.cfg.AUTH_MODE}, simulation=${deps.cfg.SIMULATION}) on http://${deps.cfg.HOST}:${i.port}`));
  const stop = async () => { stopEngine(); server.close(); await deps.db.close(); process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
