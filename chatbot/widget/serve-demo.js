#!/usr/bin/env node
/* Local demo of the recommended setup: the site and the API on one origin, the API under /chat-api/.
     node chatbot/widget/serve-demo.js            -> http://localhost:8080/demo.html   (hostile demo page)
     node chatbot/widget/serve-demo.js --site     -> http://localhost:8080/            (site preview)
   Site preview: the repo's real site files, read-only, with the widget's <script> tag added to every HTML response and
   the old widget's tag (/assets/js/chatbot.js) removed, in memory only: nothing on disk changes. Only web file types
   are served; chatbot/, chat-server/, tools/, api/, partials/ and dot-files never are.
   Env: DEMO_PORT (8080), API_URL (http://127.0.0.1:8798).
   - /chat-api/*  is proxied to the API (prefix removed, X-Forwarded-For added, as a real reverse proxy would).
   - /stub-api/<case>/chat  is a fake API for the error tests (cases below); /stub-api/<case>/config proxies the real one
     (except case "noconfig"). /stub-api/_last returns what the last stub request carried (cookie, body).
   - /t/<anything>?data-x=..  serves demo.html with the widget's data- attributes replaced (attribute tests).
   - Every other .html or /folder/ path serves demo.html, so answer links (/platform/ ...) land on a page with the widget.
   HTML responses set a cookie, so the tests can prove the widget never sends one. Listens on 127.0.0.1 only. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.DEMO_PORT || 8080);
const API = new URL(process.env.API_URL || 'http://127.0.0.1:8798');
const DIR = __dirname;
const SITE = process.argv.includes('--site');
const REPO = path.resolve(__dirname, '..', '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const PRIVATE = new Set(['chatbot', 'chat-server', 'tools', 'api', 'partials', 'node_modules']);
const WIDGET_TAG = '<script src="/chat-api/widget.js" defer data-api="/chat-api"></script>';
let last = null; // last stub request, for the tests
let flaky = 0;

const ATTRS = ['api', 'title', 'launcher', 'position', 'primary', 'header', 'site', 'nonce', 'open'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function page(res, query) {
  let html = fs.readFileSync(path.join(DIR, 'demo.html'), 'utf8');
  if (query) {
    const attrs = ATTRS.filter((a) => query.has('data-' + a)).map((a) => ` data-${a}="${esc(query.get('data-' + a))}"`).join('');
    html = html.replace(/ data-api="\/chat-api"/g, attrs);
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'demo_session=visitor-cookie-123; Path=/; SameSite=Lax', 'Cache-Control': 'no-store' });
  res.end(html);
}

function proxy(req, res, target) {
  const headers = { ...req.headers, host: API.host, 'x-forwarded-for': req.socket.remoteAddress };
  const up = http.request({ hostname: API.hostname, port: API.port, path: target, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, r.headers);
    r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) { res.writeHead(502, { 'Content-Type': 'application/json' }); } res.end('{"error":"bad-gateway"}'); });
  req.pipe(up);
}

const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(body)); };

function stub(req, res, kase, rest) {
  if (kase === '_last') return json(res, 200, last);
  if (rest === '/config') return kase === 'noconfig' ? json(res, 404, { error: 'not-found' }) : proxy(req, res, '/config');
  if (rest !== '/chat' || req.method !== 'POST') return json(res, 404, { error: 'not-found' });
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    let parsed = null;
    try { parsed = JSON.parse(body); } catch { /* keep null */ }
    last = { cookie: req.headers.cookie || null, origin: req.headers.origin || null, credentials: req.headers.authorization || null, body: parsed };
    const codes = { 429: 429, 503: 503, 500: 500, 413: 413, 403: 403 };
    if (codes[kase]) return json(res, codes[kase], { error: 'stub' });
    if (kase === 'down') return req.socket.destroy();
    if (kase === 'hang') return; // never answers: the widget's 30 s timeout must fire
    if (kase === 'flaky') return (flaky++ % 2 === 0) ? json(res, 503, { error: 'unavailable' }) : json(res, 200, { reply: 'Recovered after a retry.', links: [] });
    if (kase === 'hostile') {
      return json(res, 200, {
        reply: 'Here is <img src=x onerror="window.__pwned=1"> and <script>window.__pwned=2</script> **bold** [x](javascript:alert(1))\n\n- item one\n- item two',
        links: [
          { label: 'Good page', href: '/platform/' },
          { label: 'Email', href: 'mailto:signate@tataelxsi.co.in' },
          { label: 'JS link', href: 'javascript:window.__pwned=3' },
          { label: 'Protocol-relative', href: '//evil.example/x' },
          { label: 'Absolute', href: 'https://evil.example/' },
          { label: 'Data', href: 'data:text/html,<script>alert(1)</script>' },
          { label: 'Backslash', href: '/\\evil.example' },
          { label: '<b>html label</b>', href: '/resources/' }
        ]
      });
    }
    if (kase === 'echo') {
      const b = parsed || {};
      const h = Array.isArray(b.history) ? b.history : [];
      return json(res, 200, { reply: `Echo: history ${h.length}, roles ${[...new Set(h.map((x) => x.role))].join('/') || '-'}`, links: [{ label: 'Platform', href: '/platform/' }] });
    }
    if (kase === 'slow') return setTimeout(() => json(res, 200, { reply: 'Slow answer.', links: [] }), 1500);
    json(res, 404, { error: 'no-such-case' });
  });
}

// site preview: a file under the repo root, or null (not found / not allowed)
function siteFile(pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return null; }
  const parts = rel.split('/').filter(Boolean);
  if (rel.includes('\0') || rel.includes('\\') || rel.includes(':') ||
    // Windows ignores case and trailing dots/spaces: "/Chatbot./" must not reach chatbot/
    parts.some((x) => x === '..' || x.startsWith('.') || /[. ]$/.test(x)) || (parts[0] && PRIVATE.has(parts[0].toLowerCase()))) return null;
  let file = path.join(REPO, ...parts);
  if (!file.startsWith(REPO + path.sep) && file !== REPO) return null;
  let st;
  try { st = fs.statSync(file); } catch { return null; }
  if (st.isDirectory()) {
    if (!pathname.endsWith('/')) return { redirect: pathname + '/' };
    file = path.join(file, 'index.html');
    try { fs.statSync(file); } catch { return null; }
  }
  const type = TYPES[path.extname(file).toLowerCase()];
  return type ? { file, type } : null;
}
function serveSite(req, res, u) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  const f = siteFile(u.pathname);
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
  if (f.redirect) { res.writeHead(301, { Location: f.redirect + u.search }); return res.end(); }
  let body = fs.readFileSync(f.file);
  if (f.type.startsWith('text/html')) {
    let html = body.toString('utf8').replace(/<script[^>]*src="\/assets\/js\/chatbot\.js"[^>]*><\/script>\s*/g, '');
    html = /<\/body>/i.test(html) ? html.replace(/<\/body>/i, WIDGET_TAG + '\n</body>') : html + WIDGET_TAG;
    body = Buffer.from(html);
  }
  res.writeHead(200, { 'Content-Type': f.type, 'Cache-Control': 'no-store' });
  res.end(req.method === 'HEAD' ? undefined : body);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  if (p.startsWith('/chat-api/')) return proxy(req, res, p.slice('/chat-api'.length) + u.search);
  if (SITE) return serveSite(req, res, u);
  const m = p.match(/^\/stub-api\/([\w]+)(\/.*)?$/);
  if (m) return stub(req, res, m[1], m[2] || '');
  if (p === '/demo.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end(fs.readFileSync(path.join(DIR, 'demo.css'))); }
  if (p.startsWith('/t/')) return page(res, u.searchParams);
  if (req.method === 'GET' && (p.endsWith('/') || p.endsWith('.html'))) return page(res, null);
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('not found');
});
server.listen(PORT, '127.0.0.1', () => console.log(SITE
  ? `demo on http://localhost:${PORT}/  (site preview from ${REPO}, read-only; API ${API.origin} under /chat-api/)`
  : `demo on http://localhost:${PORT}/demo.html  (API ${API.origin} under /chat-api/)`));
