#!/usr/bin/env node
// Tropos Systems corporate website: static build (C.9.0.14). Writes dist/ (HTML, CSS, robots.txt, sitemap.xml).
// Independent of the products: no API calls, no cookies, no secrets, no third-party requests (fonts or trackers).
// NOT PUBLISHED. By default every page is `noindex` and robots.txt disallows all crawling. A publication build needs
//   SITE_PUBLISH=yes SITE_URL=https://<approved domain>   (and owner approval: docs/81, OA-09/OA-15)
// Product sign-in links appear only when SITE_APP_URLS is set, e.g. '{"energy":"https://energy.<domain>/"}'.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, SITE, STATUS } from './src/content.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
const publish = process.env.SITE_PUBLISH === 'yes';
const siteUrl = (process.env.SITE_URL ?? '').replace(/\/$/, '');
if (publish && !/^https:\/\/[a-z0-9.-]+$/i.test(siteUrl)) { console.error('SITE_PUBLISH=yes needs SITE_URL=https://<approved domain>'); process.exit(2); }
const apps = (() => { try { return JSON.parse(process.env.SITE_APP_URLS ?? '{}'); } catch { return {}; } })();
const appLinks = Object.entries({ energy: 'Tropos Energy', operations: 'Tropos Operations', transition: 'Tropos Transition', driver: 'Tropos Driver' })
  .filter(([k]) => /^https:\/\//.test(apps[k] ?? '')).map(([k, label]) => [apps[k], label]);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const href = (slug) => (slug === 'index' ? 'index.html' : `${slug}.html`);
const NAV = PAGES.filter((p) => p.slug !== 'index' && !p.footer);

const CSS = `:root{--surface:#F6F5F2;--card:#FFFFFF;--line:#E4E2DD;--text:#14151A;--text2:#54576A;--muted:#5F6270;--brand:#174C4F;--deep:#0E2E30;--accent:#2A6467;--lime:#E3E52C;--onDark:#F6F5F2;--onDarkMuted:#A9C6C5;
--ok:#0A6E55;--okBg:#E6F4F0;--warn:#7A5510;--warnBg:#FCF3E2;--info:#2B4171;--infoBg:#EAEEF7;--plan:#54576A;--planBg:#F3F1EC}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--surface);color:var(--text);font:400 16px/1.6 Archivo,"Helvetica Neue",Arial,sans-serif}
a{color:var(--accent)}a:focus-visible,button:focus-visible{outline:3px solid var(--accent);outline-offset:2px;border-radius:4px}
.skip{position:absolute;left:-9999px}.skip:focus{left:16px;top:8px;background:#fff;padding:8px 12px;z-index:10}
.wrap{max-width:1120px;margin:0 auto;padding:0 16px}
header{background:var(--deep);color:var(--onDark)}
.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;padding:14px 0}
.brand{color:var(--onDark);text-decoration:none;font-weight:700;letter-spacing:.04em;display:flex;align-items:center;gap:10px}
.dot{width:10px;height:10px;border-radius:50%;background:var(--lime);display:inline-block}
nav ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:4px 14px}
nav a{color:var(--onDarkMuted);text-decoration:none;font-size:14px;padding:4px 0;display:inline-block}
nav a[aria-current=page]{color:var(--onDark);border-bottom:2px solid var(--lime)}
.hero{background:var(--deep);color:var(--onDark);padding:40px 0 48px}
.hero h1{font-size:clamp(28px,5vw,44px);line-height:1.15;margin:0 0 14px;max-width:820px}
.hero p{color:var(--onDarkMuted);max-width:760px;margin:0;font-size:18px}
main section{padding:32px 0;border-bottom:1px solid var(--line)}
h2{font-size:22px;margin:0 0 14px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}
.card h3{margin:0 0 6px;font-size:17px}.card p{margin:0 0 8px;color:var(--text2);font-size:15px}
ul.items{list-style:none;margin:0;padding:0;display:grid;gap:10px}
ul.items li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:baseline}
.tag{flex:none;font:500 12px/1.4 "JetBrains Mono",ui-monospace,monospace;border-radius:999px;padding:2px 10px;white-space:nowrap}
.t-live{background:var(--okBg);color:var(--ok)}.t-demo{background:var(--infoBg);color:var(--info)}.t-verify{background:var(--warnBg);color:var(--warn)}.t-planned{background:var(--planBg);color:var(--plan)}
.legend{display:flex;flex-wrap:wrap;gap:8px 18px;font-size:14px;color:var(--muted);margin:0;padding:0;list-style:none}
footer{padding:28px 0 40px;color:var(--muted);font-size:14px}
.notice{background:var(--warnBg);color:var(--warn);border-radius:12px;padding:12px 14px}`;

const legend = `<ul class="legend" aria-label="Status labels">${Object.entries(STATUS).map(([k, s]) => `<li><span class="tag t-${k}">${esc(s.label)}</span> ${esc(s.note)}</li>`).join('')}</ul>`;

function page(p) {
  const canonical = publish ? `<link rel="canonical" href="${esc(`${siteUrl}/${p.slug === 'index' ? '' : href(p.slug)}`)}">` : '';
  const title = p.slug === 'index' ? `${SITE.name} — ${p.title}` : `${p.title} · ${SITE.name}`;
  const body = p.sections.map((s) => `<section aria-labelledby="h-${esc(p.slug)}-${esc(s.h).replace(/\W+/g, '-')}"><div class="wrap">
<h2 id="h-${esc(p.slug)}-${esc(s.h).replace(/\W+/g, '-')}">${esc(s.h)}</h2>
${(s.p ?? []).map((t) => `<p>${esc(t)}</p>`).join('\n')}
${s.cards ? `<div class="cards">${s.cards.map((c) => `<div class="card"><h3>${esc(c.h)}</h3><p>${esc(c.p)}</p><a href="${href(c.link.replace('.html', ''))}">About ${esc(c.h)}<span class="skip"> product page</span></a></div>`).join('')}</div>` : ''}
${s.items ? `<ul class="items">${s.items.map(([st, t]) => `<li><span class="tag t-${st}">${esc(STATUS[st].label)}</span><span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
${s.signin ? (appLinks.length ? `<ul>${appLinks.map(([u, l]) => `<li><a href="${esc(u)}" rel="noopener">${esc(l)} sign-in</a></li>`).join('')}</ul>` : '<p class="notice">Sign-in is not available yet.</p>') : ''}
</div></section>`).join('\n');
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(p.lede)}">
${publish ? '' : '<meta name="robots" content="noindex, nofollow">'}
${canonical}
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(p.lede)}">
<meta property="og:type" content="website">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; style-src 'self'; img-src 'self' data:; script-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="referrer" content="no-referrer">
<link rel="stylesheet" href="styles.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header><div class="wrap bar">
<a class="brand" href="index.html"><span class="dot" aria-hidden="true"></span>TROPOS SYSTEMS</a>
<nav aria-label="Main"><ul>${NAV.map((n) => `<li><a href="${href(n.slug)}"${n.slug === p.slug ? ' aria-current="page"' : ''}>${esc(n.nav)}</a></li>`).join('')}</ul></nav>
</div></header>
<div class="hero"><div class="wrap"><h1>${esc(p.title)}</h1><p>${esc(p.lede)}</p></div></div>
<main id="main">
${body}
<section aria-labelledby="h-status"><div class="wrap"><h2 id="h-status">What the labels mean</h2>${legend}</div></section>
</main>
<footer><div class="wrap">
<p>${esc(SITE.operator)} ${esc(SITE.nameNote)}</p>
<p>This site uses no cookies and no tracking. <a href="${href('privacy')}"${p.slug === 'privacy' ? ' aria-current="page"' : ''}>Privacy</a></p>
</div></footer>
</body>
</html>
`;
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, 'styles.css'), CSS);
for (const p of PAGES) writeFileSync(path.join(out, href(p.slug)), page(p));
writeFileSync(path.join(out, 'robots.txt'), publish ? `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n` : 'User-agent: *\nDisallow: /\n');
if (publish) writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${siteUrl}/${p.slug === 'index' ? '' : href(p.slug)}</loc></url>`).join('\n')}\n</urlset>\n`);
console.log(`website: ${PAGES.length} pages → ${path.relative(process.cwd(), out) || out} (${publish ? `PUBLICATION build for ${siteUrl}` : 'not for publication: noindex, robots disallow'})`);
