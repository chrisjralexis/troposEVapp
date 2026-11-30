import { z } from 'zod';

// Environments (docs/20-environments.md):
//   development / test → DEMO: synthetic users and data, simulated equipment, dev sign-in allowed.
//   staging            → invited users via the managed IdP (OIDC), isolated data, simulated equipment
//                        and payments. No dev sign-in, no prototypes, shared rate limits.
//   production         → real users and approved live integrations. Refuses simulation and seeding.
//                        Disabled until REAP formally authorises it.
const Env = z.object({
  TROPOS_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default('0.0.0.0'),
  /** Postgres URL. When absent the API runs on embedded PGlite (demo only). */
  DATABASE_URL: z.string().optional(),
  /** PGlite data directory; omit for in-memory. */
  PGLITE_DIR: z.string().optional(),
  AUTH_MODE: z.enum(['dev', 'oidc']).default('dev'),
  /** HS256 secret for dev tokens (demo only). */
  DEV_AUTH_SECRET: z.string().default('dev-only-insecure-secret-change-me-0000'),
  OIDC_ISSUER: z.string().optional(),
  OIDC_AUDIENCE: z.string().optional(),
  OIDC_JWKS_URL: z.string().optional(),
  /** Public OAuth client id used by the web apps / Driver for authorization-code + PKCE (not a secret). */
  OIDC_CLIENT_ID: z.string().optional(),
  /** HS256 secret for Tropos session (access) tokens. ≥32 random chars outside demo. */
  SESSION_SECRET: z.string().default('dev-only-session-secret-change-me-000000'),
  /** Previous session secret, accepted for verification only while rotating (remove after one access-token TTL). */
  SESSION_SECRET_PREVIOUS: z.string().optional(),
  ACCESS_TOKEN_TTL_S: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:5174,http://localhost:3000,http://localhost:19006,http://127.0.0.1:8081,http://127.0.0.1:19006,http://127.0.0.1:5174'),
  /** Simulated adapters (charging, payments, vehicle). Refused in production. */
  SIMULATION: z.enum(['on', 'off']).default('on'),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().default(300),
  /** Site-host views: below this many sessions in a period, counts/energy/utilisation are suppressed
   *  (provisional default 5 — REAP to approve; docs/19-privacy.md §5). Money owed to the host is not suppressed. */
  HOST_REPORT_MIN_SESSIONS: z.coerce.number().int().min(1).max(50).default(5),
  RATE_LIMIT_PER_USER_PER_MIN: z.coerce.number().int().min(10).default(600),
  /** Credential presentations (sign-in, token exchange, invitation accept) per IP per minute. */
  /** Reverse proxies in front of the API that append X-Forwarded-For (0 = use the socket address;
   *  the header is then ignored, so clients cannot spoof their address to dodge rate limits). */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  AUTH_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(20),
  /** memory = single instance (demo); postgres = shared across instances (staging/production). */
  RATE_LIMIT_STORE: z.enum(['memory', 'postgres']).default('memory'),
  AUTO_SEED: z.enum(['on', 'off']).default('on'),
  /** Background engine (session progression, payment outbox, heartbeats, jobs). */
  ENGINE: z.enum(['on', 'off']).default('on'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  /** Optional HTTPS endpoint receiving error reports (Sentry-compatible relay or webhook). */
  ERROR_REPORT_URL: z.string().optional(),
  /** Optional HTTPS endpoint receiving alerts (health degraded, dead jobs, outbox failures). */
  ALERT_WEBHOOK_URL: z.string().optional(),
  /** Object storage for documents and images. */
  OBJECT_STORAGE: z.enum(['local', 's3']).default('local'),
  OBJECT_STORAGE_DIR: z.string().default('.data/objects'),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  /** Signing secret for payment-provider webhooks (simulator uses a fixed dev value). */
  PAYMENT_WEBHOOK_SECRET: z.string().default('dev-only-webhook-secret-change-me-0000'),
  /** Upload malware scanning: none (documents marked not_scanned) | clamav (clamd INSTREAM). Required in production. */
  UPLOAD_SCANNER: z.enum(['none', 'clamav']).default('none'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().default(3310),
  /** Read-only energy vendor polling. Off by default everywhere; turn on per environment once a
   *  connection's credentials are authorised (docs/06-integrations.md). Never sends commands. */
  ENERGY_CONNECTORS: z.enum(['off', 'on']).default('off'),
  SOLAREDGE_BASE_URL: z.string().url().default('https://monitoringapi.solaredge.com'),
  /** Huawei northbound base URL is region-specific (given with the northbound account); no default host is assumed. */
  HUAWEI_BASE_URL: z.string().url().default('https://huawei-northbound.invalid'),
  /** Allow enabling connectors built to unconfirmed vendor specifications (testing only; refused in production). */
  ALLOW_UNVERIFIED_CONNECTORS: z.enum(['off', 'on']).default('off'),
  /** Charger path: the simulator, or a CSMS (CitrineOS) adapter built to its source but not yet verified live. */
  CHARGING_ADAPTER: z.enum(['sim', 'citrineos']).default('sim'),
  CITRINEOS_BASE_URL: z.string().url().default('http://citrineos.invalid'),
  CITRINEOS_TENANT_ID: z.coerce.number().int().positive().default(1),
  /** Base URL CitrineOS uses to reach Tropos for command callbacks (private network). */
  CSMS_CALLBACK_BASE_URL: z.string().url().optional(),
  ALLOW_UNVERIFIED_CSMS: z.enum(['off', 'on']).default('off'),
});

export type Config = z.infer<typeof Env>;
export type Profile = 'demo' | 'staging' | 'production';
export const profileOf = (c: Pick<Config, 'TROPOS_ENV'>): Profile => (c.TROPOS_ENV === 'staging' ? 'staging' : c.TROPOS_ENV === 'production' ? 'production' : 'demo');

const weak = (s: string) => s.length < 32 || s.startsWith('dev-only');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const c = Env.parse(env);
  const profile = profileOf(c);
  if (profile !== 'demo') {
    // Development sign-in, automatic demo accounts and role switching are demo-only.
    if (c.AUTH_MODE === 'dev') throw new Error(`AUTH_MODE=dev is not allowed in ${c.TROPOS_ENV}: use the managed identity provider (AUTH_MODE=oidc)`);
    if (!c.DATABASE_URL) throw new Error(`DATABASE_URL is required in ${c.TROPOS_ENV} (managed PostgreSQL)`);
    if (weak(c.SESSION_SECRET)) throw new Error(`Set a strong SESSION_SECRET (≥32 random characters) in ${c.TROPOS_ENV}`);
    if (c.SESSION_SECRET_PREVIOUS && weak(c.SESSION_SECRET_PREVIOUS)) throw new Error('SESSION_SECRET_PREVIOUS must also be a strong secret');
    if (c.AUTH_RATE_LIMIT_PER_MIN > 60) throw new Error(`AUTH_RATE_LIMIT_PER_MIN above 60 is only allowed in demo/test (credential stuffing protection)`);
    if (c.RATE_LIMIT_STORE !== 'postgres') throw new Error(`RATE_LIMIT_STORE=postgres is required in ${c.TROPOS_ENV} (shared across instances)`);
    if (c.OBJECT_STORAGE === 's3' && !c.S3_BUCKET) throw new Error('S3_BUCKET is required when OBJECT_STORAGE=s3');
  }
  if (c.CHARGING_ADAPTER === 'citrineos' && c.ALLOW_UNVERIFIED_CSMS !== 'on') throw new Error('CHARGING_ADAPTER=citrineos is not verified against a live CSMS yet: set ALLOW_UNVERIFIED_CSMS=on (staging/test only)');
  if (profile === 'production') {
    if (c.SIMULATION === 'on') throw new Error('SIMULATION=on is not allowed in production');
    if (c.ALLOW_UNVERIFIED_CONNECTORS === 'on') throw new Error('ALLOW_UNVERIFIED_CONNECTORS is not allowed in production');
    if (c.ALLOW_UNVERIFIED_CSMS === 'on') throw new Error('ALLOW_UNVERIFIED_CSMS is not allowed in production');
    if (c.UPLOAD_SCANNER === 'none') throw new Error('UPLOAD_SCANNER=clamav is required in production (uploads must be malware-scanned)');
    if (c.AUTO_SEED === 'on') throw new Error('AUTO_SEED=on is not allowed in production');
    if (weak(c.PAYMENT_WEBHOOK_SECRET)) throw new Error('Set PAYMENT_WEBHOOK_SECRET in production');
  }
  if (c.AUTH_MODE === 'oidc' && (!c.OIDC_ISSUER || !c.OIDC_JWKS_URL)) throw new Error('OIDC_ISSUER and OIDC_JWKS_URL required for AUTH_MODE=oidc');
  return c;
}
