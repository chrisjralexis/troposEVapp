import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const base = fileURLToPath(new URL('./public/', import.meta.url));
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8','.png':'image/png','.woff2':'font/woff2'};
const headers = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Cache-Control':'no-store',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  // The exported design runtime uses new Function and inline styles. Replace
  // the runtime before implementing a production CSP.
  'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"
};
// Same-origin proxy to the Tropos Core API (keeps CSP connect-src 'self').
const apiBase = () => process.env.TROPOS_API_URL || 'http://127.0.0.1:4000';
async function proxy(req, res, pathname) {
  const target = new URL(pathname.replace(/^\/api/, '') + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''), apiBase());
  const chunks = [];
  for await (const c of req) { chunks.push(c); if (chunks.reduce((a, b) => a + b.length, 0) > 65536) { res.writeHead(413); return res.end(); } }
  try {
    const r = await fetch(target, { method: req.method, headers: { 'content-type': req.headers['content-type'] || 'application/json', ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}), 'x-forwarded-for': req.socket.remoteAddress || '' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    res.writeHead(r.status, { ...headers, 'Content-Type': r.headers.get('content-type') || 'application/json', 'x-correlation-id': r.headers.get('x-correlation-id') || '' });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    res.writeHead(502, { ...headers, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'upstream_unavailable', message: 'Tropos Core API is not reachable', correlationId: 'proxy' } }));
  }
}

export function createServer() {
  return http.createServer(async (req,res) => {
    const reply=(status,type,body,extra={})=>{res.writeHead(status,{...headers,'Content-Type':type,...extra});res.end(req.method==='HEAD'?undefined:body);};
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname.startsWith('/api/') && ['GET','POST'].includes(req.method)) return proxy(req, res, pathname);
    if (!['GET','HEAD'].includes(req.method)) return reply(405,'text/plain','Method not allowed',{Allow:'GET, HEAD'});
    try {
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/healthz') return reply(200,'application/json','{"status":"ok","mode":"simulation"}');
      if(url.pathname==='/live') return reply(302,'text/plain','Live sandbox',{Location:'/live.html'});
      let name=decodeURIComponent(url.pathname);
      if(name==='/') return reply(302,'text/plain','Tropos Operations',{Location:'/operations.dc.html'});
      const file=path.resolve(base,'.'+name);
      if(!file.startsWith(base) || !types[path.extname(file)]) return reply(404,'text/plain','Not found');
      const binary=['.png','.woff2'].includes(path.extname(file));
      const content=await readFile(binary?file+'.b64':file);
      return reply(200,types[path.extname(file)],binary?Buffer.from(content.toString(),'base64'):content);
    }catch(e){return reply(e.code==='ENOENT'?404:400,'text/plain',e.code==='ENOENT'?'Not found':'Bad request');}
  });
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||3000);
  createServer().listen(port,'0.0.0.0',()=>console.log('Tropos Operations demo listening on port '+port));
}
