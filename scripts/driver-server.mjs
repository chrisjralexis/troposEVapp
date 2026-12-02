// Serves the exported Tropos Driver web build with a same-origin /api proxy to the Core API, so the
// demo needs no CORS or build-time host. Local / private preview only: never deploy publicly.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { proxyApi, securityHeaders } from '../tools/bff.mjs';

const dir = path.resolve(process.argv[2] ?? 'apps/driver/dist-demo-live');
const port = Number(process.argv[3] ?? process.env.DRIVER_PORT ?? 8081);
const apiBase = process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.ico': 'image/x-icon', '.ttf': 'font/ttf', '.json': 'application/json', '.svg': 'image/svg+xml' };
http.createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (pathname.startsWith('/api/')) return proxyApi(req, res, pathname, apiBase);
  const p = path.join(dir, pathname);
  if (!p.startsWith(dir)) { res.writeHead(403); return res.end(); }
  for (const f of [p, path.join(dir, 'index.html')]) {
    try {
      const b = await readFile(f);
      res.writeHead(200, { ...securityHeaders, 'X-Frame-Options': 'SAMEORIGIN', 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
      return res.end(b);
    } catch { /* next */ }
  }
  res.writeHead(404); res.end();
}).listen(port, '0.0.0.0', () => console.log(`Tropos Driver (web) on port ${port}, API proxy /api`));
