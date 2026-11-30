import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from '../server.mjs';
let server, base;
before(async () => { server = createServer(); await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + server.address().port; });
after(() => new Promise((r) => server.close(r)));
const built = existsSync(new URL('../dist/index.html', import.meta.url));

test('health explicitly says simulation', async () => { const r = await fetch(base + '/healthz'); assert.deepEqual(await r.json(), { status: 'ok', mode: 'simulation' }); });
test('React app served at / with strict CSP (no unsafe-eval)', { skip: !built && 'dist not built' }, async () => {
  const r = await fetch(base + '/'); assert.equal(r.status, 200); assert.match(await r.text(), /<div id="root">/);
  const csp = r.headers.get('content-security-policy'); assert.match(csp, /script-src 'self';/); assert.doesNotMatch(csp, /unsafe-eval/);
  assert.equal((await fetch(base + '/fleet/anything')).status, 200, 'SPA fallback');
  assert.equal((await fetch(base + '/assets/reap-mark.png')).status, 200);
});
test('original prototype preserved under /prototype with its runtime', async () => {
  const r = await fetch(base + '/prototype/operations.dc.html'); assert.equal(r.status, 200); assert.match(await r.text(), /Tropos Operations/);
  assert.match(r.headers.get('content-security-policy'), /unsafe-eval/);
  for (const p of ['/prototype/support.js', '/prototype/vendor/react.production.min.js', '/prototype/assets/reap-mark.png', '/prototype/live.html']) assert.equal((await fetch(base + p)).status, 200, p);
});
test('private and traversal paths unavailable', async () => {
  for (const p of ['/prototype/../package.json', '/../server.mjs', '/.env', '/prototype/assets/reap-mark.png.b64', '/prototype/%2e%2e/server.mjs']) assert.equal((await fetch(base + p)).status, 404, p);
});
test('mutating methods refused outside /api', async () => assert.equal((await fetch(base + '/healthz', { method: 'POST' })).status, 405));
test('/live redirects to the console', async () => { const r = await fetch(base + '/live', { redirect: 'manual' }); assert.equal(r.status, 302); });
test('api proxy fails closed when the API is unreachable', async () => {
  process.env.TROPOS_API_URL = 'http://127.0.0.1:9';
  const r = await fetch(base + '/api/healthz'); assert.equal(r.status, 502); assert.equal((await r.json()).error.code, 'upstream_unavailable');
  delete process.env.TROPOS_API_URL;
});
