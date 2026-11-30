// Tropos Operations server.
//   /            React/TypeScript application (dist/, built with `npm run build`)
//   /prototype/  original Claude Design prototype + early live console (reference only)
//   /api/*       same-origin proxy to the Tropos Core API
//   /healthz     liveness
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('./', import.meta.url));
const APP = path.join(root, 'dist');
const PROTO = path.join(root, 'prototype');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.map': 'application/json', '.json': 'application/json', '.ico': 'image/x-icon' };
const base = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'X-Frame-Options': 'DENY' };
// The React app needs no eval. Inline *style attributes* remain (ported design), hence style-src 'unsafe-inline'.
const APP_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";
// The generated design runtime evaluates templates with new Function — confined to /prototype/.
const PROTO_CSP = "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors 'none'";

const apiBase = () => process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';
async function proxy(req, res, pathname) {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const target = new URL(pathname.replace(/^\/api/, '') + qs, apiBase());
  const chunks = [];
  let size = 0;
  for await (const c of req) { size += c.length; if (size > 65536) { res.writeHead(413); return res.end(); } chunks.push(c); }
  const fwd = { 'content-type': req.headers['content-type'] || 'application/json', 'x-forwarded-for': req.socket.remoteAddress || '' };
  for (const h of ['authorization', 'x-tropos-tenant', 'x-correlation-id', 'accept']) if (req.headers[h]) fwd[h] = req.headers[h];
  try {
    const r = await fetch(target, { method: req.method, headers: fwd, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const out = { ...base, 'Content-Type': r.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' };
    for (const h of ['x-correlation-id', 'content-disposition']) { const v = r.headers.get(h); if (v) out[h] = v; }
    res.writeHead(r.status, out);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.writeHead(502, { ...base, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable', correlationId: 'proxy' } }));
  }
}

async function file(dir, rel, { b64 = false } = {}) {
  const f = path.resolve(dir, '.' + rel);
  if (!f.startsWith(dir + path.sep) || !types[path.extname(f)]) return null;
  const binary = b64 && ['.png', '.woff2'].includes(path.extname(f));
  try {
    const content = await readFile(binary ? f + '.b64' : f);
    return { body: binary ? Buffer.from(content.toString(), 'base64') : content, type: types[path.extname(f)] };
  } catch { return null; }
}

/** demo = development/test; staging and production disable prototypes and dev shortcuts. */
export function createServer({ env = process.env.TROPOS_ENV || 'development' } = {}) {
  const demo = env === 'development' || env === 'test';
  return http.createServer(async (req, res) => {
    const reply = (status, type, body, extra = {}) => { res.writeHead(status, { ...base, 'Content-Type': type, ...extra }); res.end(req.method === 'HEAD' ? undefined : body); };
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return reply(400, 'text/plain', 'Bad request'); }
    if (pathname.startsWith('/api/') && ['GET', 'POST'].includes(req.method)) return proxy(req, res, pathname);
    if (pathname.split('/').some((seg) => seg.startsWith('.'))) return reply(404, 'text/plain', 'Not found');
    if (!['GET', 'HEAD'].includes(req.method)) return reply(405, 'text/plain', 'Method not allowed', { Allow: 'GET, HEAD' });
    if (pathname === '/healthz') return reply(200, 'application/json', JSON.stringify({ status: 'ok', profile: demo ? 'demo' : env }), { 'Cache-Control': 'no-store' });
    // Prototypes, the legacy console and the demo landing page exist only in the demo profile.
    if (!demo && (pathname === '/live' || pathname === '/start.html' || pathname === '/prototype' || pathname.startsWith('/prototype/'))) return reply(404, 'text/plain', 'Not found');
    if (pathname === '/live') return reply(302, 'text/plain', 'Live console', { Location: '/prototype/live.html' });
    if (pathname === '/prototype' || pathname === '/prototype/') return reply(302, 'text/plain', 'Prototype', { Location: '/prototype/operations.dc.html' });
    if (pathname.startsWith('/prototype/')) {
      const f = await file(PROTO, pathname.slice('/prototype'.length), { b64: true });
      return f ? reply(200, f.type, f.body, { 'Content-Security-Policy': PROTO_CSP, 'Cache-Control': 'no-store' }) : reply(404, 'text/plain', 'Not found');
    }
    // React application with SPA fallback
    const f = (pathname !== '/' && (await file(APP, pathname))) || null;
    if (f) return reply(200, f.type, f.body, { 'Content-Security-Policy': APP_CSP, 'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-store' });
    if (path.extname(pathname) && pathname !== '/') return reply(404, 'text/plain', 'Not found');
    const index = await file(APP, '/index.html');
    if (!index) return reply(503, 'text/plain', 'Operations app not built. Run: npm run build -w tropos-operations');
    return reply(200, index.type, index.body, { 'Content-Security-Policy': APP_CSP, 'Cache-Control': 'no-store' });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '0.0.0.0', () => console.log('Tropos Operations on port ' + port + ' (app /, prototype /prototype/, API proxy /api)'));
}
