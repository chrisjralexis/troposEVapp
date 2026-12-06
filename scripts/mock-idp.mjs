#!/usr/bin/env node
// Dependency-free MOCK OpenID provider for smoke tests (never for real use). Serves discovery and
// JWKS, and mints RS256 tokens at POST /test/token {sub, amr, email?} so automated tests can sign in.
// Usage: PORT=4210 ISSUER=http://idp:4210 AUDIENCE=tropos-staging-api node scripts/mock-idp.mjs
import { createServer } from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';

const port = Number(process.env.PORT || 4210);
const issuer = process.env.ISSUER || `http://127.0.0.1:${port}`;
const audience = process.env.AUDIENCE || 'tropos-staging-api';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'mock-1', alg: 'RS256', use: 'sig' };
const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

function token(sub, amr, email) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', kid: 'mock-1', typ: 'JWT' });
  // `email` (optional): the invited address; Core binds invitation acceptance to it (C.3 INV-02).
  const body = b64({ iss: issuer, aud: audience, sub, amr, ...(email ? { email, email_verified: true } : {}), iat: now, exp: now + 600 });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
}

createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.url === '/.well-known/openid-configuration') return res.end(JSON.stringify({ issuer, jwks_uri: `${issuer}/jwks`, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token` }));
  if (req.url === '/jwks') return res.end(JSON.stringify({ keys: [jwk] }));
  if (req.url === '/healthz') return res.end('{"status":"ok"}');
  if (req.url === '/test/token' && req.method === 'POST') {
    let b = ''; for await (const c of req) b += c;
    const { sub = 'idp|smoke', amr = ['pwd'], email } = JSON.parse(b || '{}');
    return res.end(JSON.stringify({ id_token: token(sub, amr, email) }));
  }
  res.statusCode = 404; res.end('{}');
}).listen(port, '0.0.0.0', () => console.log(`mock IdP on ${port} (issuer ${issuer}) — TEST ONLY`));
