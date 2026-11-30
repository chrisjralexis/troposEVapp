import { z } from 'zod';

const Env = z.object({
  TROPOS_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  /** Postgres URL. When absent the API runs on embedded PGlite (dev/demo only). */
  DATABASE_URL: z.string().optional(),
  /** PGlite data directory; omit for in-memory. */
  PGLITE_DIR: z.string().optional(),
  AUTH_MODE: z.enum(['dev', 'oidc']).default('dev'),
  /** HS256 secret for dev tokens. Must be ≥32 chars outside development/test. */
  DEV_AUTH_SECRET: z.string().default('dev-only-insecure-secret-change-me-0000'),
  OIDC_ISSUER: z.string().optional(),
  OIDC_AUDIENCE: z.string().optional(),
  OIDC_JWKS_URL: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:5174,http://localhost:3000,http://localhost:19006,http://127.0.0.1:8081,http://127.0.0.1:19006,http://127.0.0.1:5174'),
  /** Simulated adapters (charging, payments, vehicle). Refused in production. */
  SIMULATION: z.enum(['on', 'off']).default('on'),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().default(300),
  AUTO_SEED: z.enum(['on', 'off']).default('on'),
  /** Background engine (session progression, payment outbox, heartbeats). One instance only. */
  ENGINE: z.enum(['on', 'off']).default('on'),
});

export type Config = z.infer<typeof Env>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  if (c.TROPOS_ENV === 'production') {
    if (c.AUTH_MODE === 'dev') throw new Error('AUTH_MODE=dev is not allowed in production');
    if (c.SIMULATION === 'on') throw new Error('SIMULATION=on is not allowed in production');
    if (!c.DATABASE_URL) throw new Error('DATABASE_URL is required in production');
  }
  if (!['development', 'test'].includes(c.TROPOS_ENV) && c.AUTH_MODE === 'dev') {
    if (c.DEV_AUTH_SECRET.length < 32 || c.DEV_AUTH_SECRET.startsWith('dev-only')) {
      throw new Error('Set a strong DEV_AUTH_SECRET for staging dev-auth (invite-only beta).');
    }
  }
  if (c.AUTH_MODE === 'oidc' && (!c.OIDC_ISSUER || !c.OIDC_JWKS_URL)) throw new Error('OIDC_ISSUER and OIDC_JWKS_URL required for AUTH_MODE=oidc');
  return c;
}
