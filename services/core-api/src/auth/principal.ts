import { SignJWT, jwtVerify, createRemoteJWKSet, type JWTPayload } from 'jose';
import { permissionsFor, type Permission, type Role } from '@tropos/shared';
import type { Config } from '../config';
import type { Db, DbContext } from '../db/db';

export interface Membership { tenantId: string; tenantName: string; role: Role; siteIds: string[] | null }

export interface Principal {
  userId: string;
  email: string;
  displayName: string;
  memberships: Membership[];
  permissions: Set<Permission>;
}

export interface AuthProvider {
  /** Verify a bearer token and return the identity-provider subject / dev user id. */
  verify(token: string): Promise<{ sub: string; kind: 'dev' | 'oidc' }>;
  issueDevToken?(userId: string): Promise<string>;
}

export function createAuthProvider(cfg: Config): AuthProvider {
  if (cfg.AUTH_MODE === 'oidc') {
    // Managed identity (e.g. Supabase Auth, Auth0, Entra). Tokens are verified
    // against the provider's JWKS; Tropos never stores passwords.
    const jwks = createRemoteJWKSet(new URL(cfg.OIDC_JWKS_URL!));
    return {
      async verify(token) {
        const { payload } = await jwtVerify(token, jwks, { issuer: cfg.OIDC_ISSUER, audience: cfg.OIDC_AUDIENCE });
        if (!payload.sub) throw new Error('token without sub');
        return { sub: payload.sub, kind: 'oidc' };
      },
    };
  }
  const key = new TextEncoder().encode(cfg.DEV_AUTH_SECRET);
  return {
    async verify(token) {
      const { payload } = await jwtVerify(token, key, { issuer: 'tropos-dev', audience: 'tropos-api', algorithms: ['HS256'] });
      return { sub: (payload as JWTPayload).sub!, kind: 'dev' };
    },
    async issueDevToken(userId) {
      return new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuer('tropos-dev').setAudience('tropos-api')
        .setIssuedAt().setExpirationTime('8h').sign(key);
    },
  };
}

export async function loadPrincipal(db: Db, sub: string, kind: 'dev' | 'oidc'): Promise<Principal | null> {
  return db.sys(async (q) => {
    const u = (await q.query<{ id: string; email: string; display_name: string; disabled_at: string | null }>(
      kind === 'dev' ? 'SELECT id,email,display_name,disabled_at FROM users WHERE id=$1' : 'SELECT id,email,display_name,disabled_at FROM users WHERE auth_subject=$1', [sub])).rows[0];
    if (!u || u.disabled_at) return null;
    const ms = (await q.query<{ tenant_id: string; name: string; role: Role; site_ids: string[] | null }>(
      'SELECT m.tenant_id, t.name, m.role, m.site_ids FROM memberships m JOIN tenants t ON t.id=m.tenant_id WHERE m.user_id=$1 ORDER BY m.tenant_id, m.role', [u.id])).rows;
    const memberships = ms.map((m) => ({ tenantId: m.tenant_id, tenantName: m.name, role: m.role, siteIds: m.site_ids }));
    return { userId: u.id, email: u.email, displayName: u.display_name, memberships, permissions: permissionsFor(memberships.map((m) => m.role)) };
  });
}

/** Tenants in which the principal holds a role granting `perm`. '*' for platform admins. */
export function tenantsWith(p: Principal | null, perm: Permission): string[] | '*' {
  if (!p) return [];
  if (p.memberships.some((m) => m.role === 'platform_admin') && p.permissions.has(perm)) return '*';
  return [...new Set(p.memberships.filter((m) => permissionsFor([m.role]).has(perm)).map((m) => m.tenantId))];
}

export function hasPerm(p: Principal | null, perm: Permission, tenantId?: string): boolean {
  if (!p) return false;
  const t = tenantsWith(p, perm);
  if (t === '*') return true;
  return tenantId ? t.includes(tenantId) : t.length > 0;
}

/** Site-level narrowing: a membership with site_ids only covers those sites. */
export function siteAllowed(p: Principal, perm: Permission, tenantId: string, siteId: string): boolean {
  if (tenantsWith(p, perm) === '*') return true;
  return p.memberships.some((m) => m.tenantId === tenantId && permissionsFor([m.role]).has(perm) && (m.siteIds == null || m.siteIds.includes(siteId)));
}

export function ctxFor(p: Principal | null, perm?: Permission): DbContext {
  if (!p) return { tenantIds: [], userId: null };
  return { tenantIds: perm ? tenantsWith(p, perm) : [...new Set(p.memberships.map((m) => m.tenantId))], userId: p.userId };
}
