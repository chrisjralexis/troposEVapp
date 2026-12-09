// C.8.4: the deployment configuration checks catch the defects found in C.8 (public ports, local database, renamed
// variables, unpinned integrations, spoofable proxy hops) and an unsafe managed-database URL. Placeholder values only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { checkCompose, checkEnv, parseEnv } from '../check-deploy.mjs';

const base = () => parse(readFileSync('deploy/compose.staging.yml', 'utf8'), { merge: true });
const routing = () => parse(readFileSync('deploy/compose.dokploy.yml', 'utf8'), { merge: true });

test('the repository staging topology passes', () => {
  assert.deepEqual(checkCompose(base(), routing()), []);
});

test('public ports, a database container and a private service on the edge network fail', () => {
  const b = base();
  b.services.api.ports = ['4000:4000'];
  b.services.db = { image: 'postgres:16' };
  b.services.worker.networks = ['backend', 'edge'];
  const p = checkCompose(b, routing()).join('\n');
  assert.match(p, /api publishes host ports/);
  assert.match(p, /database container/);
  assert.match(p, /worker is on the edge network/);
});

test('a variable the API does not read, or an integration left to its default, fails', () => {
  const b = base();
  b.services.api.environment = { ...b.services.api.environment, S3_ACCESS_KEY_ID: 'x' };
  delete b.services.api.environment.CROSS_PRODUCT_REPORTING;
  b.services.api.environment.AI_PROVIDER = 'anthropic';
  const p = checkCompose(b, routing()).join('\n');
  assert.match(p, /S3_ACCESS_KEY_ID is not read/);
  assert.match(p, /CROSS_PRODUCT_REPORTING must be pinned/);
  assert.match(p, /AI_PROVIDER must be pinned/);
});

test('routing the API directly with two trusted hops fails (spoofable X-Forwarded-For)', () => {
  const r = routing();
  r.services.api = { labels: { 'traefik.http.routers.api.rule': 'Host(`api.example.invalid`)' } };
  const p = checkCompose(base(), r).join('\n');
  assert.match(p, /api has a public router/);
  assert.match(p, /TRUSTED_PROXY_HOPS must be 1/);
});

test('managed database URL: administrator role, local host or no TLS fail; messages never include values', () => {
  const secret = 'q'.repeat(40);
  const ok = { DATABASE_URL: `postgres://tropos_owner:${secret}@pg.provider.example.invalid:5432/tropos?sslmode=require`, SESSION_SECRET: secret, PAYMENT_WEBHOOK_SECRET: secret, OIDC_ISSUER: 'https://idp.example.invalid/' };
  assert.deepEqual(checkEnv(ok), []);
  const bad = checkEnv({ ...ok, DATABASE_URL: `postgres://postgres:${secret}@localhost:5432/tropos`, SESSION_SECRET: 'short', MAIL_PROVIDER: 'log', CROSS_PRODUCT_REPORTING: 'on', AI_PROVIDER: 'openai' });
  const p = bad.join('\n');
  for (const re of [/administrator role/, /local database/, /sslmode/, /SESSION_SECRET/, /MAIL_PROVIDER/, /CROSS_PRODUCT_REPORTING/, /AI_PROVIDER/]) assert.match(p, re);
  assert.ok(!p.includes(secret));
});

test('the env template parses and only its placeholders are reported', () => {
  const env = parseEnv(readFileSync('deploy/staging.env.example', 'utf8'));
  assert.equal(env.TRUSTED_PROXY_HOPS, '2');
  const p = checkEnv(env).join('\n');
  assert.match(p, /DATABASE_URL: missing/); // a placeholder, not a value
  assert.doesNotMatch(p, /MAIL_PROVIDER|CROSS_PRODUCT/);
});

// C.9.0.9B: the resolved configuration (all files merged) is what is actually deployed.
import { checkResolved } from '../check-deploy.mjs';
const okEnv = { TROPOS_ENV: 'staging', DATABASE_URL: 'postgres://o@pg.example.invalid/t?sslmode=require', TRUSTED_PROXY_HOPS: '2', ENERGY_CONNECTORS: 'off', ALLOW_UNVERIFIED_CONNECTORS: 'off', ALLOW_UNVERIFIED_CSMS: 'off', CHARGING_ADAPTER: 'sim', CROSS_PRODUCT_REPORTING: 'off', AI_PROVIDER: 'off', AUTO_SEED: 'off', REPORTS_INCLUDE_SYNTHETIC: 'off', AUTH_MODE: 'oidc', RATE_LIMIT_STORE: 'postgres' };
const resolved = () => ({
  networks: { backend: { name: 'x_backend' }, edge: { name: 'dokploy-network', external: true } },
  services: {
    api: { environment: { ...okEnv, ENGINE: 'off', PORT: '4000' }, networks: { backend: null } },
    worker: { environment: { ...okEnv, ENGINE: 'on' }, networks: { backend: null } },
    migrate: { environment: { ...okEnv }, networks: { backend: null } },
    clamav: { image: 'clamav/clamav:stable', networks: { backend: null } },
    operations: { networks: { backend: null, edge: null }, labels: { 'traefik.http.routers.tropos-ops.rule': 'Host(`o.example.invalid`)' } },
  },
});

test('resolved: a clean staging configuration passes', () => {
  assert.deepEqual(checkResolved(resolved()), []);
});

test('resolved: an override that publishes ports, adds a database, the rehearsal marker or TLS-less DB is refused for staging', () => {
  const c = resolved();
  c.services.api.ports = [{ target: 4000, published: '4000', host_ip: '' }];
  c.services.db = { image: 'postgres:16', networks: { backend: null } };
  c.services.api.environment = { ...c.services.api.environment, TROPOS_REHEARSAL: 'local', DATABASE_URL: 'postgres://o@db/t' };
  c.services.worker.networks = { backend: null, edge: null };
  delete c.services.clamav;
  const p = checkResolved(c).join('\n');
  for (const re of [/api publishes port 4000/, /PostgreSQL container/, /TROPOS_REHEARSAL/, /sslmode/, /worker is on the reverse-proxy network/, /ClamAV/]) assert.match(p, re);
});

test('resolved: a rehearsal may bind to loopback only', () => {
  const c = resolved();
  c.services.api.ports = [{ target: 4000, published: '4000', host_ip: '127.0.0.1' }];
  c.services.api.environment.TROPOS_REHEARSAL = 'local';
  assert.deepEqual(checkResolved(c, 'rehearsal'), []);
  c.services.operations.ports = [{ target: 3000, published: '3000', host_ip: '' }];
  assert.match(checkResolved(c, 'rehearsal').join('\n'), /operations publishes port 3000 on all interfaces/);
});
