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

export interface VerifiedToken { sub: string; kind: 'dev' | 'oidc'; /** authentication methods (OIDC amr claim) */ amr?: string[]; /** dev tokens: session epoch at issue */ epoch?: number }

export interface AuthProvider {
  /** Verify a bearer token and return the identity-provider subject / dev user id. */
  verify(token: string): Promise<VerifiedToken>;
  issueDevToken?(userId: string, epoch?: number): Promise<string>;
}

/** Roles that must authenticate with MFA when a managed identity provider is used. */
export const PRIVILEGED_ROLES: readonly Role[] = ['platform_admin', 'org_admin', 'charge_operator'];
const MFA_AMR = ['mfa', 'otp', 'hwk', 'swk', 'fido', 'totp', 'sms'];
export function hasMfa(amr?: string[]): boolean { return Boolean(amr?.some((a) => MFA_AMR.includes(a))); }

export function createAuthProvider(cfg: Config): AuthProvider {
  if (cfg.AUTH_MODE === 'oidc') {
    // Managed identity (e.g. Supabase Auth, Auth0, Entra). Tokens are verified
    // against the provider's JWKS; Tropos never stores passwords.
    const jwks = createRemoteJWKSet(new URL(cfg.OIDC_JWKS_URL!));
    return {
      async verify(token) {
        const { payload } = await jwtVerify(token, jwks, { issuer: cfg.OIDC_ISSUER, audience: cfg.OIDC_AUDIENCE, algorithms: ['RS256', 'ES256', 'EdDSA'] });
        if (!payload.sub) throw new Error('token without sub');
        const amr = Array.isArray(payload.amr) ? (payload.amr as string[]) : undefined;
        return { sub: payload.sub, kind: 'oidc', amr };
      },
    };
  }
  const key = new TextEncoder().encode(cfg.DEV_AUTH_SECRET);
  return {
    async verify(token) {
      const { payload } = await jwtVerify(token, key, { issuer: 'tropos-dev', audience: 'tropos-api', algorithms: ['HS256'] });
      return { sub: (payload as JWTPayload).sub!, kind: 'dev', epoch: typeof payload.ep === 'number' ? payload.ep : 0, amr: ['dev'] };
    },
    async issueDevToken(userId, epoch = 0) {
      return new SignJWT({ ep: epoch }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuer('tropos-dev').setAudience('tropos-api')
        .setIssuedAt().setExpirationTime('8h').sign(key);
    },
  };
}

export async function loadPrincipal(db: Db, sub: string, kind: 'dev' | 'oidc' | 'session', epoch?: number): Promise<Principal | null> {
  return db.sys(async (q) => {
    const u = (await q.query<{ id: string; email: string; display_name: string; disabled_at: string | null; session_epoch: number }>(
      kind === 'oidc' ? 'SELECT id,email,display_name,disabled_at,session_epoch FROM users WHERE auth_subject=$1' : 'SELECT id,email,display_name,disabled_at,session_epoch FROM users WHERE id=$1', [sub])).rows[0];
    if (!u || u.disabled_at) return null;
    // Dev tokens issued before "sign out everywhere"/deactivation are rejected.
    if (kind !== 'oidc' && (epoch ?? 0) !== Number(u.session_epoch)) return null;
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

/** Narrow a principal to one organisation (x-tropos-tenant). Platform admins may select any tenant. */
export function narrowToTenant(p: Principal, tenantId: string): Principal | null {
  const own = p.memberships.filter((m) => m.tenantId === tenantId);
  const admin = p.memberships.filter((m) => m.role === 'platform_admin');
  if (!own.length && !admin.length) return null;
  const memberships = own.length ? own : admin;
  return { ...p, memberships, permissions: permissionsFor(memberships.map((m) => m.role)) };
}
