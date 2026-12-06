import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { proxyApi, handleBff } from '../../tools/bff.mjs';
import { apiProxyPlugin } from '../../tools/vite-api-proxy.mjs';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}

for (const mode of ['built-app', 'configureServer', 'configurePreviewServer']) {
test(`${mode}: API and session proxies never send credentials outside the configured upstream`, async (t) => {
  const leaked = [];
  const foreign = http.createServer((req, res) => {
    leaked.push({ url: req.url, authorization: req.headers.authorization });
    res.setHeader('content-type', 'application/json');
    res.end('{}');
  });
  const foreignBase = await listen(foreign);
  const received = [];
  const core = http.createServer((req, res) => {
    received.push(req.url);
    if (req.url.includes('redirect') || req.url === '/v1/auth/session') {
      res.writeHead(307, { location: `${foreignBase}/collect` });
      return res.end();
    }
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ path: req.url }));
  });
  const coreBase = await listen(core);
  const handler = async (req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://local').pathname); }
    catch { res.writeHead(400); return res.end(); }
    if (pathname.startsWith('/api/')) return proxyApi(req, res, pathname, coreBase);
    if (await handleBff(req, res, pathname, { apiBase: coreBase, secureCookies: false })) return;
    res.writeHead(404); res.end();
  };
  let middleware;
  if (mode !== 'built-app') {
    const postHook = apiProxyPlugin(coreBase)[mode]({ middlewares: { use(fn) { middleware = fn; return this; } } });
    assert.equal(postHook, undefined, 'installation must not return a Connect middleware as a Vite post-hook');
  }
  const web = http.createServer((req, res) => middleware ? middleware(req, res, () => handler(req, res)) : handler(req, res));
  const webBase = await listen(web);
  t.after(async () => {
    for (const server of [web, core, foreign]) server.closeAllConnections();
    await Promise.all([web, core, foreign].map((server) => new Promise((resolve) => server.close(resolve))));
  });
  await t.test('ordinary API paths retain their query and reach Core', async () => {
    const r = await fetch(`${webBase}/api/v1/me?q=a%2Fb`, { headers: { authorization: 'Bearer synthetic-test-token' } });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).path, '/v1/me?q=a%2Fb');
  });
  for (const suffix of [
    `//127.0.0.1:${foreign.address().port}/collect`,
    `/%2f127.0.0.1:${foreign.address().port}/collect`,
    `/%5c127.0.0.1:${foreign.address().port}/collect`,
    `//synthetic:password@127.0.0.1:${foreign.address().port}/collect`,
  ]) {
    await t.test(`refuses an origin-changing path ${suffix}`, async () => {
      const before = leaked.length;
      const r = await fetch(`${webBase}/api${suffix}`, { headers: { authorization: 'Bearer synthetic-test-token' } });
      await r.text();
      assert.equal(r.status, 400);
      assert.equal(leaked.length, before, 'no request may reach a foreign origin');
    });
  }
  await t.test('API redirects are refused rather than followed', async () => {
    const before = leaked.length;
    const r = await fetch(`${webBase}/api/v1/redirect`, { headers: { authorization: 'Bearer synthetic-test-token' } });
    await r.text();
    assert.equal(r.status, 502);
    assert.equal(leaked.length, before);
  });
  await t.test('session exchanges cannot redirect identity tokens', async () => {
    const before = leaked.length;
    const r = await fetch(`${webBase}/bff/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' },
      body: JSON.stringify({ idToken: 'synthetic-test-identity-token' }),
    });
    await r.text();
    assert.equal(r.status, 502);
    assert.equal(leaked.length, before);
  });
  assert.ok(received.includes('/v1/me?q=a%2Fb'));
});
}
