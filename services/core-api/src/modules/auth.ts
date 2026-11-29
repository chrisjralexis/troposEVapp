import type { Hono } from 'hono';
import { DevLoginRequest, type Me } from '@tropos/shared';
import type { Deps, Env } from './common';
import { audit, body, requireAuth } from './common';
import { ApiError } from '../http/errors';

export function registerAuth(app: Hono<Env>, deps: Deps) {
  // Development / invite-only beta sign-in for SYNTHETIC fixture accounts.
  // Disabled when AUTH_MODE=oidc; config refuses dev auth in production.
  app.post('/v1/auth/dev-login', async (c) => {
    if (deps.cfg.AUTH_MODE !== 'dev' || !deps.auth.issueDevToken) throw new ApiError('not_found', 'route not found');
    const { email } = await body(c, DevLoginRequest);
    const u = (await deps.db.sys((q) => q.query<{ id: string }>('SELECT id FROM users WHERE lower(email)=lower($1) AND disabled_at IS NULL', [email]))).rows[0];
    if (!u || !email.endsWith('@example.invalid')) throw new ApiError('unauthenticated', 'unknown development account');
    const token = await deps.auth.issueDevToken(u.id);
    await deps.db.sys((q) => audit(q, c, { tenantId: null, action: 'auth.dev_login', category: 'auth', targetType: 'user', targetId: u.id }));
    return c.json({ token, tokenType: 'Bearer', expiresIn: 8 * 3600 });
  });

  app.get('/v1/me', (c) => {
    const p = requireAuth(c);
    const me: Me = {
      user: { id: p.userId, email: p.email, displayName: p.displayName },
      memberships: p.memberships,
      permissions: [...p.permissions].sort(),
    };
    return c.json(me);
  });
}
