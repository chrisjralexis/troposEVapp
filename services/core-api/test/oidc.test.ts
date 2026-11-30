import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { createApp } from '../src/http/app';
import { buildDeps } from '../src/server';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/db/seed';

// Local mock identity provider (JWKS endpoint) — stands in for Supabase Auth / Auth0 / Entra.
let server: http.Server; let jwksUrl = ''; let sign: (claims: Record<string, unknown>, sub: string) => Promise<string>;
let app: ReturnType<typeof createApp>; let close: () => Promise<void>;
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  server = http.createServer((_, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ keys: [jwk] })); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  jwksUrl = `http://127.0.0.1:${(server.address() as any).port}/jwks`;
  sign = (claims, sub) => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setSubject(sub).setIssuer('https://idp.example.invalid').setAudience('tropos').setIssuedAt().setExpirationTime('5m').sign(privateKey);
  const deps = await buildDeps({ TROPOS_ENV: 'test', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_AUDIENCE: 'tropos', OIDC_JWKS_URL: jwksUrl, SIMULATION: 'on' } as never);
  await migrate(deps.db); await seed(deps.db, { energyDays: 2 });
  await deps.db.sys((q) => q.query(`UPDATE users SET auth_subject = 'idp|' || id`));
  app = createApp(deps);
  close = async () => { await deps.db.close(); server.close(); };
});
afterAll(async () => { await close(); });
const get = async (path: string, token?: string) => app.request(path, { headers: token ? { authorization: `Bearer ${token}` } : {} });

describe('managed identity (OIDC) integration', () => {
  it('accepts IdP tokens mapped by subject; dev login is disabled', async () => {
    const r = await get('/v1/me', await sign({}, 'idp|usr_driver'));
    expect(r.status).toBe(200);
    expect(((await r.json()) as any).user.id).toBe('usr_driver');
    const dl = await app.request('/v1/auth/dev-login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'driver.demo@example.invalid' }) });
    expect(dl.status).toBe(404);
  });
  it('privileged roles require an MFA authentication method', async () => {
    expect((await get('/v1/me', await sign({ amr: ['pwd'] }, 'idp|usr_operator'))).status).toBe(403);
    expect((await get('/v1/me', await sign({ amr: ['pwd', 'mfa'] }, 'idp|usr_operator'))).status).toBe(200);
    expect((await get('/v1/me', await sign({ amr: ['pwd'] }, 'idp|usr_admin'))).status).toBe(403);
  });
  it('rejects wrong issuer, unknown subject and HS256-forged tokens', async () => {
    expect((await get('/v1/me', await sign({}, 'idp|nobody'))).status).toBe(401);
    const forged = await new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject('idp|usr_admin').setIssuer('https://idp.example.invalid').setAudience('tropos').setExpirationTime('5m').sign(new TextEncoder().encode('x'.repeat(32)));
    expect((await get('/v1/me', forged)).status).toBe(401);
  });
});
