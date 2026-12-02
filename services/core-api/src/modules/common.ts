import type { Context } from 'hono';
import type { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import type { Config } from '../config';
import type { Db, Queryable } from '../db/db';
import type { AuthProvider, Principal } from '../auth/principal';
import type { SessionService } from '../auth/sessions';
import type { AlertSink, ErrorReporter, Logger } from '../obs/log';
import type { JobQueue } from '../services/jobs';
import type { ObjectStore } from '../storage/objects';
import type { ChargingAdapter } from '../integrations/charging/types';
import type { PaymentProvider } from '../integrations/payments/types';
import { ApiError } from '../http/errors';

export interface Deps {
  cfg: Config;
  db: Db;
  auth: AuthProvider;
  charging: ChargingAdapter;
  payments: PaymentProvider;
  now: () => Date;
  sessions: SessionService;
  log: Logger;
  errors: ErrorReporter;
  alerts: AlertSink;
  jobs: JobQueue;
  objects: ObjectStore;
  scanner: import('../storage/scanner').MalwareScanner;
  /** Engine liveness (updated each tick; read by health checks). */
  heartbeat: { engineAt: Date | null; draining?: boolean };
}

export type Env = { Variables: { principal: Principal | null; cid: string; sessionId: string | null } };

export function principal(c: Context<Env>): Principal | null { return c.get('principal'); }
export function requireAuth(c: Context<Env>): Principal {
  const p = c.get('principal');
  if (!p) throw new ApiError('unauthenticated', 'sign in required');
  return p;
}

export async function body<S extends z.ZodType>(c: Context<Env>, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try { raw = await c.req.json(); } catch { throw new ApiError('bad_request', 'body must be JSON'); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new ApiError('bad_request', 'validation failed', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

export function queryParams<S extends z.ZodType>(c: Context<Env>, schema: S): z.infer<S> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) throw new ApiError('bad_request', 'invalid query', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

/** Keyset pagination. `cursor` is opaque (base64url JSON of the last row's sort key); pages are stable under
 *  inserts and cost the same at any depth. `limit` defaults per endpoint and is capped. */
export function pageParams(c: Context<Env>, def: number, max: number): { limit: number; after: unknown[] | null } {
  const raw = c.req.query('limit');
  const limit = raw == null ? def : Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) throw new ApiError('bad_request', `limit must be 1–${max}`);
  const cur = c.req.query('cursor');
  if (!cur) return { limit, after: null };
  try {
    const v = JSON.parse(Buffer.from(cur, 'base64url').toString('utf8'));
    if (Array.isArray(v) && v.length <= 4 && v.every((x) => typeof x === 'string' && x.length <= 80)) return { limit, after: v };
  } catch { /* fall through */ }
  throw new ApiError('bad_request', 'invalid cursor');
}
export const encodeCursor = (key: string[]) => Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');

export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

export type AuditCategory = 'auth' | 'money' | 'charger' | 'data_access' | 'config' | 'consent' | 'energy' | 'support';

/** Who performed an action: a request principal, or the system (engine, adapters). */
export interface Actor { userId: string | null; role: string | null; cid: string }
export const systemActor = (cid = `sys-${randomUUID()}`): Actor => ({ userId: null, role: 'system', cid });
export function actorOf(c: Context<Env>): Actor {
  const p = c.get('principal');
  return { userId: p?.userId ?? null, role: p?.memberships[0]?.role ?? null, cid: c.get('cid') };
}

/** Audit entries never contain personal data — ids and coded facts only. */
export async function audit(q: Queryable, who: Context<Env> | Actor, e: { tenantId: string | null; action: string; category: AuditCategory; targetType?: string; targetId?: string; detail?: Record<string, unknown>; role?: string }) {
  const a: Actor = 'get' in who ? actorOf(who) : who;
  await q.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [e.tenantId, a.userId, e.role ?? a.role, e.action, e.category, e.targetType ?? null, e.targetId ?? null, a.cid, JSON.stringify(e.detail ?? {})],
  );
}

/**
 * Idempotent mutation: the same (user, route, key) returns the stored response;
 * reusing a key with a different body is a 409.
 */
export async function idempotent<T>(deps: Deps, p: Principal, route: string, key: string, payload: unknown, fn: () => Promise<{ status: number; body: T }>): Promise<{ status: number; body: T; replayed: boolean }> {
  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const ctx = { tenantIds: [] as string[], userId: p.userId };
  const prior = await deps.db.tx(ctx, (q) => q.query<{ request_hash: string; response: T; status_code: number }>(
    'SELECT request_hash, response, status_code FROM idempotency_keys WHERE user_id=$1 AND route=$2 AND key=$3', [p.userId, route, key]));
  const row = prior.rows[0];
  if (row) {
    if (row.request_hash !== hash) throw new ApiError('conflict', 'idempotency key reused with a different request');
    return { status: row.status_code, body: row.response, replayed: true };
  }
  const out = await fn();
  await deps.db.tx(ctx, (q) => q.query(
    'INSERT INTO idempotency_keys (key,user_id,route,request_hash,response,status_code) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING',
    [key, p.userId, route, hash, JSON.stringify(out.body), out.status]));
  return { ...out, replayed: false };
}

export const num = (v: unknown): number => (v == null ? 0 : Number(v));
export const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());
