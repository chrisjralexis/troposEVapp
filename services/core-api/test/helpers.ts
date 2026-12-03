import { createApp } from '../src/http/app';
import { createChargingService } from '../src/services/charging';
import { buildDeps } from '../src/server';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';
import type { Deps } from '../src/modules/common';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const T0 = new Date('2026-11-20T15:00:00Z');

export async function harness(env: Record<string, string> = {}) {
  let now = new Date(T0);
  // TEST_DATABASE_URL runs the suite against real PostgreSQL (CI); otherwise embedded PGlite.
  const pgUrl = process.env.TEST_DATABASE_URL;
  const deps: Deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on', RATE_LIMIT_PER_MIN: '10000', RATE_LIMIT_PER_USER_PER_MIN: '100000', OBJECT_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'tropos-objects-')), ...(pgUrl ? { DATABASE_URL: pgUrl } : {}), ...env } as NodeJS.ProcessEnv, { now: () => new Date(now) });
  if (pgUrl) await deps.db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await migrate(deps.db);
  await seed(deps.db, { now: T0, energyDays: 35 });
  const svc = createChargingService(deps);
  const app = createApp(deps, svc);
  const tokens = new Map<string, string>();
  const api = {
    deps,
    svc,
    advance(ms: number) { now = new Date(now.getTime() + ms); },
    async token(email: string) {
      if (!tokens.has(email)) {
        const r = await app.request('/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
        if (r.status !== 200) throw new Error(`login ${email}: ${r.status}`);
        tokens.set(email, ((await r.json()) as { token: string }).token);
      }
      return tokens.get(email)!;
    },
    async req(method: string, path: string, opts: { as?: string; body?: unknown; headers?: Record<string, string>; tenant?: string } = {}) {
      const headers: Record<string, string> = { ...(opts.headers ?? {}) };
      if (opts.as) headers.authorization = `Bearer ${await api.token(opts.as)}`;
      if (opts.tenant) headers['x-tropos-tenant'] = opts.tenant;
      if (opts.body !== undefined) headers['content-type'] = 'application/json';
      const r = await app.request(path, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
      const text = await r.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      return { status: r.status, json, headers: r.headers };
    },
    forget(email: string) { tokens.delete(email); },
    close: () => deps.db.close(),
  };
  return api;
}

export const U = {
  driver: 'driver.demo@example.invalid',
  fleetDriver: 'fleet.driver@example.invalid',
  fleetMgr: 'fleet.manager@example.invalid',
  operator: 'operator@example.invalid',
  greenOp: 'operator.green@example.invalid',
  host: 'host@example.invalid',
  ministry: 'ministry@example.invalid',
  energyMgr: 'energy.manager@example.invalid',
  harbour: 'facilities@example.invalid',
  tech: 'technician@example.invalid',
  admin: 'admin@example.invalid',
  admin2: 'admin2@example.invalid',
  orgAdmin: 'org.admin@example.invalid',
  shuttle: 'shuttle.driver@example.invalid',
  synth1: 'driver1@example.invalid',
};

/** A second, independent application instance (own pool, app and charging service) on the SAME PostgreSQL
 *  database as `h`, as when the API runs on several hosts. PostgreSQL only (PGlite has one connection). */
export async function secondInstance(h: Awaited<ReturnType<typeof harness>>) {
  const pgUrl = process.env.TEST_DATABASE_URL;
  if (!pgUrl) throw new Error('secondInstance needs TEST_DATABASE_URL');
  const deps: Deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'dev', SIMULATION: 'on', RATE_LIMIT_PER_MIN: '10000', RATE_LIMIT_PER_USER_PER_MIN: '100000', OBJECT_STORAGE_DIR: mkdtempSync(path.join(tmpdir(), 'tropos-objects-')), DATABASE_URL: pgUrl } as NodeJS.ProcessEnv, { now: () => h.deps.now() });
  const svc = createChargingService(deps);
  const app = createApp(deps, svc);
  return {
    deps, svc,
    async req(method: string, p: string, opts: { as?: string; body?: unknown; headers?: Record<string, string> } = {}) {
      const headers: Record<string, string> = { ...(opts.headers ?? {}) };
      if (opts.as) headers.authorization = `Bearer ${await h.token(opts.as)}`;
      if (opts.body !== undefined) headers['content-type'] = 'application/json';
      const r = await app.request(p, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
      const text = await r.text();
      let json: any = null;
      try { json = text ? JSON.parse(text) : null; } catch { json = text; }
      return { status: r.status, json };
    },
    close: () => deps.db.close(),
  };
}
