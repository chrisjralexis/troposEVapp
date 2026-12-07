// Backend-for-frontend helpers shared by the Operations and Energy web servers.
//
// Browser session architecture (staging/production, managed IdP):
//   • The Tropos REFRESH token never reaches JavaScript. It lives in an HttpOnly, SameSite=Strict
//     cookie set by this server (`__Host-tropos_rt`, Secure, Path=/ — or `tropos_rt` on plain-HTTP
//     demo hosts). The ACCESS token (15 min) is returned to the page and kept in memory only.
//   • POST /bff/session  {idToken}  → exchanges at Core /v1/auth/session, sets the cookie.
//     POST /bff/refresh             → rotates the refresh token via Core /v1/auth/refresh.
//     POST /bff/logout              → revokes the session at Core and clears the cookie.
//   • CSRF: every /bff call must carry `x-tropos-csrf: 1` (a custom header cannot be sent cross-site
//     without a CORS preflight, which this server never grants) and, when present, an Origin equal
//     to the request host. SameSite=Strict is the second layer.
//   • /api/* is a same-origin proxy to Core (bearer token from memory); bodies ≤ 64 KB, except the
//     document upload route (15 MB) and the energy CSV import (8 MB, the Core API's limit).
const MAX_BODY = 64 * 1024;
/** Append this hop to X-Forwarded-For (Core trusts the rightmost TRUSTED_PROXY_HOPS entries). */
const forwardedFor = (req) => [req.headers['x-forwarded-for'], req.socket.remoteAddress].filter(Boolean).join(', ');
const MAX_UPLOAD = 15 * 1024 * 1024;
/** Energy CSV import: a year of 15-minute data with all channels is ~3 MB; 8 MB covers MAX_IMPORT_ROWS. Same limit as the Core API. */
const MAX_IMPORT = 8 * 1024 * 1024;
const IMPORT_PATH = /^\/api\/v1\/energy\/sites\/[^/]+\/import$/;
/** Transition CSV submissions and previews: 2 MB of CSV in JSON; same 4 MB transport limit as the Core API (C.4.3 GOV-01). */
const MAX_TRANSITION = 4 * 1024 * 1024;
const TRANSITION_PATH = /^\/api\/v1\/transition\/submissions(\/preview)?$/;

export const securityHeaders = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin' };

/** HSTS only when the deployment terminates TLS in front of this server (HSTS=on). */
export const hsts = () => (process.env.HSTS === 'on' ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {});

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) return null; chunks.push(c); }
  return Buffer.concat(chunks);
}

export async function proxyApi(req, res, pathname, apiBase) {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  let target;
  try {
    const upstream = new URL(apiBase);
    const relative = pathname.replace(/^\/api/, '');
    // Decoded //host and /\host paths are URL authorities, not API paths.
    // Validate before reading a body or attaching credentials.
    if (!pathname.startsWith('/api/') || !/^\/(?!\/)/.test(relative) ||
        /[\\\u0000-\u0020\u007f]/.test(relative) ||
        !['http:', 'https:'].includes(upstream.protocol) || upstream.username || upstream.password) throw new Error('invalid target');
    target = new URL(relative + qs, upstream);
    if (target.origin !== upstream.origin || target.username || target.password) throw new Error('foreign target');
  } catch {
    req.resume();
    res.writeHead(400, { ...securityHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ error: { code: 'bad_request', message: 'Invalid API path', correlationId: 'proxy' } }));
  }
  const body = await readBody(req, pathname === '/api/v1/documents/upload' ? MAX_UPLOAD : IMPORT_PATH.test(pathname) ? MAX_IMPORT : TRANSITION_PATH.test(pathname) ? MAX_TRANSITION : MAX_BODY);
  if (body === null) {
    // Close the connection: the client may still be sending, so this socket cannot be reused for keep-alive.
    res.writeHead(413, { ...securityHeaders, 'Content-Type': 'application/json', Connection: 'close' });
    return res.end(JSON.stringify({ error: { code: 'payload_too_large', message: IMPORT_PATH.test(pathname) ? 'CSV file larger than 8 MB; split it by period' : TRANSITION_PATH.test(pathname) ? 'CSV file larger than 2 MB; split it by period or agency' : 'request body too large', correlationId: 'proxy' } }));
  }
  const fwd = { 'content-type': req.headers['content-type'] || 'application/json', 'x-forwarded-for': forwardedFor(req) };
  for (const h of ['authorization', 'x-tropos-tenant', 'x-correlation-id', 'accept', 'x-filename']) if (req.headers[h]) fwd[h] = req.headers[h];
  try {
    // No redirect may carry a bearer token or request body to another destination.
    const r = await fetch(target, { method: req.method, headers: fwd, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, redirect: 'error' });
    const out = { ...securityHeaders, ...hsts(), 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' };
    // x-report-sha256: the digest a client acknowledges a report against (must survive the proxy).
    for (const h of ['x-correlation-id', 'content-disposition', 'content-security-policy', 'x-report-sha256']) { const v = r.headers.get(h); if (v) out[h] = v; }
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.writeHead(502, { ...securityHeaders, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable', correlationId: 'proxy' } }));
  }
}

const parseCookies = (h = '') => Object.fromEntries(h.split(';').map((p) => p.trim().split('=')).filter((x) => x.length === 2).map(([k, v]) => [k, decodeURIComponent(v)]));

export function cookieSettings(secure) {
  return secure ? { name: '__Host-tropos_rt', attrs: 'Path=/; HttpOnly; Secure; SameSite=Strict' } : { name: 'tropos_rt', attrs: 'Path=/bff; HttpOnly; SameSite=Strict' };
}

/**
 * Handle /bff/* routes. Returns true when the request was handled.
 * @param {{ apiBase: string, secureCookies: boolean }} opts
 */
export async function handleBff(req, res, pathname, opts) {
  if (!pathname.startsWith('/bff/')) return false;
  const send = (status, obj, extra = {}) => { res.writeHead(status, { ...securityHeaders, ...hsts(), 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(obj)); };
  if (req.method !== 'POST') { send(405, { error: { code: 'method_not_allowed' } }, { Allow: 'POST' }); return true; }
  if (req.headers['x-tropos-csrf'] !== '1') { send(403, { error: { code: 'forbidden', message: 'missing CSRF header' } }); return true; }
  const origin = req.headers.origin;
  if (origin) {
    let host = null;
    try { host = new URL(origin).host; } catch { /* malformed */ }
    if (host !== req.headers.host) { send(403, { error: { code: 'forbidden', message: 'cross-site request refused' } }); return true; }
  }
  const { name, attrs } = cookieSettings(opts.secureCookies);
  const setCookie = (token, maxAgeS) => `${name}=${encodeURIComponent(token)}; ${attrs}; Max-Age=${maxAgeS}`;
  const clearCookie = `${name}=; ${attrs}; Max-Age=0`;
  const core = (path, init) => fetch(new URL(path, opts.apiBase), { ...init, redirect: 'error', headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor(req), ...(init.headers || {}) } });
  const maxAge = (s) => Math.max(60, Math.floor((Date.parse(s.refreshExpiresAt) - Date.now()) / 1000));
  const body = await readBody(req, 16 * 1024);
  if (body === null) { send(413, { error: { code: 'bad_request' } }); return true; }
  try {
    if (pathname === '/bff/session') {
      let idToken;
      try { idToken = JSON.parse(body.toString() || '{}').idToken; } catch { /* invalid */ }
      if (typeof idToken !== 'string' || idToken.length < 20) { send(400, { error: { code: 'bad_request', message: 'idToken required' } }); return true; }
      const r = await core('/v1/auth/session', { method: 'POST', body: JSON.stringify({ idToken }) });
      const j = await r.json();
      if (!r.ok) { send(r.status, j); return true; }
      send(200, { accessToken: j.accessToken, expiresIn: j.expiresIn, sessionId: j.sessionId }, { 'Set-Cookie': setCookie(j.refreshToken, maxAge(j)) });
      return true;
    }
    if (pathname === '/bff/refresh') {
      const rt = parseCookies(req.headers.cookie)[name];
      if (!rt) { send(401, { error: { code: 'unauthenticated', message: 'no session' } }); return true; }
      const r = await core('/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: rt }) });
      const j = await r.json();
      if (!r.ok) { send(r.status, j, { 'Set-Cookie': clearCookie }); return true; }
      send(200, { accessToken: j.accessToken, expiresIn: j.expiresIn, sessionId: j.sessionId }, { 'Set-Cookie': setCookie(j.refreshToken, maxAge(j)) });
      return true;
    }
    if (pathname === '/bff/logout') {
      if (req.headers.authorization) await core('/v1/auth/logout', { method: 'POST', body: '{}', headers: { authorization: req.headers.authorization } }).catch(() => null);
      send(200, { signedOut: true }, { 'Set-Cookie': clearCookie });
      return true;
    }
    send(404, { error: { code: 'not_found' } });
  } catch {
    send(502, { error: { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable' } });
  }
  return true;
}
