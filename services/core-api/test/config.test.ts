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
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=require' } as never)).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=require', SESSION_SECRET: strong } as never)).toThrow(/RATE_LIMIT_STORE/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=require', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres', AUTH_RATE_LIMIT_PER_MIN: '1000' } as never)).toThrow(/AUTH_RATE_LIMIT_PER_MIN/);
    const ok = loadConfig({ TROPOS_ENV: 'staging', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=require', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres' } as never);
    expect(profileOf(ok)).toBe('staging');
    expect(ok.SIMULATION).toBe('on'); // staging stays simulated
  });
  it('production requires a production profile and refuses simulation and seeding', () => {
    const base = { TROPOS_ENV: 'production', ...oidc, DATABASE_URL: 'postgres://db/tropos?sslmode=require', SESSION_SECRET: strong, RATE_LIMIT_STORE: 'postgres' };
    expect(() => loadConfig(base as never)).toThrow(/DEPLOYMENT_PROFILE is required/);
    const prod = { ...base, DEPLOYMENT_PROFILE: 'energy_production' };
    expect(() => loadConfig({ ...prod, SIMULATION: 'on' } as never)).toThrow(/SIMULATION/);
    expect(() => loadConfig(prod as never)).toThrow(/UPLOAD_SCANNER/);
    expect(() => loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav' } as never)).toThrow(/AUTO_SEED/);
    const ok = loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off' } as never);
    expect(profileOf(ok)).toBe('production');
    expect(ok.SIMULATION).toBe('off');
    // A weak previous session secret is refused too.
    expect(() => loadConfig({ ...prod, UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', SESSION_SECRET_PREVIOUS: 'short' } as never)).toThrow(/SESSION_SECRET_PREVIOUS/);
  });
});

describe('C.9.0.9B: staging and production databases use TLS; only a local rehearsal may skip it', () => {
  const base = { TROPOS_ENV: 'staging', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', SESSION_SECRET: 'q'.repeat(48), RATE_LIMIT_STORE: 'postgres' };
  it('refuses a staging database URL without sslmode, accepts require/verify-full', () => {
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos' } as never)).toThrow(/must use TLS/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=disable' } as never)).toThrow(/must use TLS/);
    expect(loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=require' } as never).TROPOS_ENV).toBe('staging');
    expect(loadConfig({ ...base, DATABASE_URL: 'postgres://u@pg.example.invalid/tropos?sslmode=verify-full' } as never).TROPOS_ENV).toBe('staging');
  });
  it('the rehearsal marker allows a local database in staging only; production refuses the marker', () => {
    expect(loadConfig({ ...base, DATABASE_URL: 'postgres://u@db:5432/tropos', TROPOS_REHEARSAL: 'local' } as never).TROPOS_REHEARSAL).toBe('local');
    expect(() => loadConfig({ ...base, TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DATABASE_URL: 'postgres://u@db/tropos?sslmode=require', TROPOS_REHEARSAL: 'local' } as never)).toThrow(/never production/);
    expect(() => loadConfig({ ...base, DATABASE_URL: 'postgres://u@db/tropos', TROPOS_REHEARSAL: 'yes' } as never)).toThrow();
  });
});
