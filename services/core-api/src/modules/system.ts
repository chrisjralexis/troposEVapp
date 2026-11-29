import type { Hono } from 'hono';
import { VENDORS, PLANS, EMISSION_FACTORS, ENERGY_CONTROL_ENABLED } from '@tropos/shared';
import type { Deps, Env } from './common';

export function registerSystem(app: Hono<Env>, deps: Deps) {
  app.get('/healthz', (c) => c.json({ status: 'ok' }));
  app.get('/readyz', async (c) => {
    try { await deps.db.query('SELECT 1'); return c.json({ status: 'ready', db: deps.db.kind }); }
    catch { return c.json({ status: 'not_ready' }, 503); }
  });
  app.get('/v1/meta', (c) => c.json({
    service: 'tropos-core-api', version: '0.2.0', environment: deps.cfg.TROPOS_ENV,
    database: deps.db.kind, authMode: deps.cfg.AUTH_MODE,
    simulation: { charging: deps.charging.simulated, payments: deps.payments.simulated, vehicleTelemetry: true, energyTelemetry: true },
    energyControlEnabled: ENERGY_CONTROL_ENABLED,
    notice: 'Development sandbox. Synthetic data only — no real chargers, payments, vehicles or energy systems are connected.',
  }));
  app.get('/v1/integrations/vendors', (c) => c.json({ data: VENDORS }));
  app.get('/v1/plans', (c) => c.json({ data: PLANS }));
  app.get('/v1/emission-factors', (c) => c.json({ data: EMISSION_FACTORS }));
}
