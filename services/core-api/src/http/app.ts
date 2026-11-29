import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { secureHeaders } from 'hono/secure-headers';
import { bodyLimit } from 'hono/body-limit';
import { randomUUID } from 'node:crypto';
import { ApiError } from './errors';
import { createRateLimiter } from './rate-limit';
import { loadPrincipal } from '../auth/principal';
import type { Deps, Env } from '../modules/common';
import { registerSystem } from '../modules/system';
import { registerAuth } from '../modules/auth';
import { registerSites } from '../modules/sites';
import { registerCharging } from '../modules/charging';
import { registerVehicles } from '../modules/vehicles';
import { registerEnergy } from '../modules/energy';
import { registerReports } from '../modules/reports';
import { registerAdmin } from '../modules/admin';

export function createApp(deps: Deps) {
  const app = new Hono<Env>();
  const limiter = createRateLimiter(deps.cfg.RATE_LIMIT_PER_MIN);
  const authLimiter = createRateLimiter(20); // sign-in attempts per IP per minute
  const origins = deps.cfg.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

  app.use('*', async (c, next) => {
    const inbound = c.req.header('x-correlation-id');
    c.set('cid', inbound && /^[A-Za-z0-9-]{8,64}$/.test(inbound) ? inbound : randomUUID());
    c.set('principal', null);
    await next();
    c.header('x-correlation-id', c.get('cid'));
  });
  app.use('*', secureHeaders({ crossOriginResourcePolicy: 'same-site' }));
  app.use('*', cors({ origin: (o) => (origins.includes(o) ? o : null), allowHeaders: ['authorization', 'content-type', 'x-correlation-id'], allowMethods: ['GET', 'POST', 'OPTIONS'], maxAge: 600 }));
  app.use('/v1/*', bodyLimit({ maxSize: 64 * 1024, onError: () => { throw new ApiError('bad_request', 'request body too large'); } }));
  app.use('/v1/*', async (c, next) => {
    const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const group = c.req.path.startsWith('/v1/auth') ? 'auth' : 'api';
    const r = (group === 'auth' ? authLimiter : limiter)(`${group}:${ip}`);
    c.header('x-ratelimit-remaining', String(r.remaining));
    if (!r.ok) throw new ApiError('rate_limited', 'too many requests');
    await next();
  });
  app.use('/v1/*', async (c, next) => {
    const h = c.req.header('authorization');
    if (h?.startsWith('Bearer ')) {
      let sub: { sub: string; kind: 'dev' | 'oidc' };
      try { sub = await deps.auth.verify(h.slice(7)); } catch { throw new ApiError('unauthenticated', 'invalid or expired token'); }
      const p = await loadPrincipal(deps.db, sub.sub, sub.kind);
      if (!p) throw new ApiError('unauthenticated', 'account not found or disabled');
      c.set('principal', p);
    }
    await next();
  });

  registerSystem(app, deps);
  registerAuth(app, deps);
  registerSites(app, deps);
  registerCharging(app, deps);
  registerVehicles(app, deps);
  registerEnergy(app, deps);
  registerReports(app, deps);
  registerAdmin(app, deps);

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'route not found', correlationId: c.get('cid') } }, 404));
  app.onError((err, c) => {
    const cid = c.get('cid') ?? 'n/a';
    if (err instanceof ApiError) return c.json({ error: { code: err.code, message: err.message, correlationId: cid, details: err.details } }, err.status as 400);
    // Unique-violation on active connector → conflict, not 500.
    if ((err as { code?: string }).code === '23505') return c.json({ error: { code: 'conflict', message: 'conflicting state (already in use)', correlationId: cid } }, 409);
    console.error(JSON.stringify({ level: 'error', cid, msg: (err as Error).message }));
    return c.json({ error: { code: 'internal', message: 'internal error', correlationId: cid } }, 500);
  });
  return app;
}
