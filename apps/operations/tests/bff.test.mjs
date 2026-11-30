import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createServer } from '../server.mjs';

// Fake Core: session exchange, refresh rotation, logout.
let core, ops, opsSecure, base, baseSecure, issued = 0, lastLogoutAuth = null;
const refreshTokens = new Set();
before(async () => {
  core = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const j = body ? JSON.parse(body) : {};
    res.setHeader('content-type', 'application/json');
    const session = () => { const rt = `rt_${'x'.repeat(30)}${++issued}`; refreshTokens.add(rt); return { accessToken: `at_${issued}`, refreshToken: rt, expiresIn: 900, sessionId: 'ses_1', refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString() }; };
    if (req.url === '/v1/auth/session') return j.idToken === 'good-id-token-000000000000' ? res.end(JSON.stringify(session())) : (res.statusCode = 401, res.end('{"error":{"code":"unauthenticated"}}'));
    if (req.url === '/v1/auth/refresh') { if (!refreshTokens.delete(j.refreshToken)) { res.statusCode = 401; return res.end('{"error":{"code":"unauthenticated"}}'); } return res.end(JSON.stringify(session())); }
    if (req.url === '/v1/auth/logout') { lastLogoutAuth = req.headers.authorization; return res.end('{"signedOut":true}'); }
    res.statusCode = 404; res.end('{}');
  });
  await new Promise((r) => core.listen(0, '127.0.0.1', r));
  process.env.TROPOS_API_URL = `http://127.0.0.1:${core.address().port}`;
  ops = createServer(); await new Promise((r) => ops.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${ops.address().port}`;
  opsSecure = createServer({ env: 'staging' }); await new Promise((r) => opsSecure.listen(0, '127.0.0.1', r)); baseSecure = `http://127.0.0.1:${opsSecure.address().port}`;
});
after(async () => { delete process.env.TROPOS_API_URL; for (const s of [ops, opsSecure, core]) await new Promise((r) => s.close(r)); });

const post = (b, path, { body = {}, headers = {} } = {}) => fetch(b + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', ...headers }, body: JSON.stringify(body) });
const cookieOf = (r) => (r.headers.get('set-cookie') ?? '').split(';')[0];

test('CSRF: the custom header is required and cross-site origins are refused', async () => {
  assert.equal((await fetch(base + '/bff/session', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' }, headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(base + '/bff/refresh')).status, 405);
});

test('session: refresh token only in an HttpOnly SameSite=Strict cookie, never in the body', async () => {
  const r = await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.accessToken);
  assert.equal(j.refreshToken, undefined);
  const sc = r.headers.get('set-cookie');
  assert.match(sc, /^tropos_rt=rt_/);
  assert.match(sc, /HttpOnly/); assert.match(sc, /SameSite=Strict/); assert.match(sc, /Path=\/bff/);
  assert.equal((await post(base, '/bff/session', { body: { idToken: 'bad-token-0000000000000000' } })).status, 401);
});

test('refresh rotates the cookie; a replayed cookie is refused and cleared; logout clears and revokes', async () => {
  const s = await post(base, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  const c1 = cookieOf(s);
  const r1 = await post(base, '/bff/refresh', { headers: { cookie: c1 } });
  assert.equal(r1.status, 200);
  const c2 = cookieOf(r1);
  assert.notEqual(c1, c2);
  const replay = await post(base, '/bff/refresh', { headers: { cookie: c1 } });
  assert.equal(replay.status, 401);
  assert.match(replay.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await post(base, '/bff/refresh')).status, 401);
  const out = await post(base, '/bff/logout', { headers: { cookie: c2, authorization: 'Bearer at_x' } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(lastLogoutAuth, 'Bearer at_x');
});

test('outside demo the cookie is __Host- prefixed and Secure', async () => {
  const r = await post(baseSecure, '/bff/session', { body: { idToken: 'good-id-token-000000000000' } });
  assert.match(r.headers.get('set-cookie'), /^__Host-tropos_rt=.*; Path=\/; HttpOnly; Secure; SameSite=Strict/);
});
