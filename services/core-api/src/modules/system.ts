import type { Hono } from 'hono';
import { VENDORS, PLANS, EMISSION_FACTORS, ENERGY_CONTROL_ENABLED } from '@tropos/shared';
import type { Deps, Env } from './common';
import { profileOf } from '../config';

export function registerSystem(app: Hono<Env>, deps: Deps) {
  app.get('/healthz', (c) => c.json({ status: 'ok' }));
  app.get('/readyz', async (c) => {
    try { await deps.db.query('SELECT 1'); return c.json({ status: 'ready', db: deps.db.kind }); }
    catch { return c.json({ status: 'not_ready' }, 503); }
  });
  app.get('/v1/meta', (c) => c.json({
    service: 'tropos-core-api', version: '0.2.0', environment: deps.cfg.TROPOS_ENV,
    database: deps.db.kind, authMode: deps.cfg.AUTH_MODE, profile: profileOf(deps.cfg),
    // Public sign-in configuration for authorization-code + PKCE clients (no secrets).
    auth: deps.cfg.AUTH_MODE === 'oidc' ? { issuer: deps.cfg.OIDC_ISSUER, clientId: deps.cfg.OIDC_CLIENT_ID ?? null, audience: deps.cfg.OIDC_AUDIENCE ?? null } : { devSignIn: true },
    simulation: { charging: deps.charging.simulated, payments: deps.payments.simulated, vehicleTelemetry: true, energyTelemetry: true },
    energyControlEnabled: ENERGY_CONTROL_ENABLED,
    notice: profileOf(deps.cfg) === 'demo' ? 'Demo. Synthetic data only — no real chargers, payments, vehicles or energy systems are connected.'
      : profileOf(deps.cfg) === 'staging' ? 'Staging (closed beta). Invited users; chargers, payments and vendor data are simulated.' : 'Production.',
  }));
  app.get('/v1/integrations/vendors', (c) => c.json({ data: VENDORS }));
  app.get('/v1/plans', (c) => c.json({ data: PLANS }));
  app.get('/v1/emission-factors', (c) => c.json({ data: EMISSION_FACTORS }));
}
