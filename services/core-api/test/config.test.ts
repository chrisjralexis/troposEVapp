import { describe, expect, it } from 'vitest';
import { loadConfig, profileOf } from '../src/config';

const strong = 'x'.repeat(40);
const oidc = { AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks' };

describe('environment profiles', () => {
  it('demo allows dev sign-in and embedded PGlite', () => {
    const c = loadConfig({} as never);
    expect(profileOf(c)).toBe('demo');
    expect(c.AUTH_MODE).toBe('dev');
  });
  it('staging refuses dev sign-in, weak session secrets, PGlite and per-instance rate limits', () => {
    expect(() => loadConfig({ TROPOS_ENV: 'staging', AUTH_MODE: 'dev', DEV_AUTH_SECRET: strong } as never)).toThrow(/AUTH_MODE=dev is not allowed in staging/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc } as never)).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db' } as never)).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db', SESSION_SECRET: strong } as never)).toThrow(/RATE_LIMIT_STORE/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres', AUTH_RATE_LIMIT_PER_MIN: '1000' } as never)).toThrow(/AUTH_RATE_LIMIT_PER_MIN/);
    const ok = loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres' } as never);
    expect(profileOf(ok)).toBe('staging');
    expect(ok.SIMULATION).toBe('on'); // staging stays simulated
  });
  it('production additionally refuses simulation, seeding and a default webhook secret', () => {
    const base = { TROPOS_ENV: 'production', ...oidc, DATABASE_URL: 'postgres://db', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres' };
    expect(() => loadConfig(base as never)).toThrow(/SIMULATION/);
    expect(() => loadConfig({ ...base, SIMULATION: 'off' } as never)).toThrow(/UPLOAD_SCANNER/);
    expect(() => loadConfig({ ...base, SIMULATION: 'off', UPLOAD_SCANNER: 'clamav' } as never)).toThrow(/AUTO_SEED/);
    expect(() => loadConfig({ ...base, SIMULATION: 'off', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' } as never)).toThrow(/PAYMENT_WEBHOOK_SECRET/);
    expect(profileOf(loadConfig({ ...base, SIMULATION: 'off', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', PAYMENT_WEBHOOK_SECRET: strong } as never))).toBe('production');
    // A weak previous session secret is refused too.
    expect(() => loadConfig({ ...base, SIMULATION: 'off', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', PAYMENT_WEBHOOK_SECRET: strong, SESSION_SECRET_PREVIOUS: 'short' } as never)).toThrow(/SESSION_SECRET_PREVIOUS/);
  });
});
