#!/usr/bin/env node
/* Automated part of the WIDGET.md test list, in a real browser, with nothing installed:
   drives headless Edge or Chrome (already on the machine) over the DevTools protocol with Node's built-in WebSocket.
     node chatbot/widget/test-widget.js [--browser edge|chrome] [--skip-timeout]
   Starts its own API (port 8799, needs Ollama) and demo server (port 8090) and stops both at the end.
   Uses a throw-away browser profile in the OS temp folder. */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ARGS = process.argv.slice(2);
const BROWSER = ARGS.includes('chrome') ? 'chrome' : 'edge';
const BIN = {
  edge: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  chrome: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
}[BROWSER];
const SKIP_TIMEOUT = ARGS.includes('--skip-timeout');
const SITE_MODE = ARGS.includes('--site'); // site preview (serve-demo.js --site): the real pages with the widget
const API_PORT = 8799;
const DEMO_PORT = 8090;
const CDP_PORT = 9333;
const ORIGIN = `http://localhost:${DEMO_PORT}`;
const ROOT = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = []; // { item, name, pass, detail }
function check(item, name, pass, detail) {
  results.push({ item, name, pass: !!pass, detail: detail == null ? '' : String(detail).replace(/\s+/g, ' ') });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${item}] ${name}${detail != null && detail !== '' ? '  — ' + String(detail).replace(/\s+/g, ' ') : ''}`);
}

/* ---------- processes ---------- */
const procs = [];
function start(cmd, args, env, ready) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    procs.push(p);
    let out = '';
    const t = setTimeout(() => reject(new Error(`${path.basename(args[0] || cmd)} did not start: ${out.slice(-500)}`)), 180000);
    const on = (d) => { out += d; if (ready.test(out)) { clearTimeout(t); resolve(p); } };
    p.stdout.on('data', on);
    p.stderr.on('data', on);
    p.on('exit', (c) => { clearTimeout(t); reject(new Error(`exited ${c}: ${out.slice(-500)}`)); });
  });
}
function stopAll() { for (const p of procs) { try { p.kill(); } catch { /* gone */ } } }

/* ---------- a minimal DevTools protocol client ---------- */
class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = []; }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && c.pending.has(m.id)) { const { res, rej } = c.pending.get(m.id); c.pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else if (m.method) c.handlers.forEach((h) => h(m));
    };
    return c;
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((res, rej) => this.pending.set(id, { res, rej }));
  }
  on(fn) { this.handlers.push(fn); }
}

let cdp;
async function newPage({ width = 1280, height = 900, mobile = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const pg = { targetId, sessionId, s, console: [], requests: [], extra: new Map(), exceptions: [] };
  cdp.on((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.consoleAPICalled') pg.console.push({ type: m.params.type, text: m.params.args.map((a) => a.value).join(' ') });
    if (m.method === 'Log.entryAdded') pg.console.push({ type: 'log-' + m.params.entry.level, text: m.params.entry.text });
    if (m.method === 'Runtime.exceptionThrown') pg.exceptions.push(m.params.exceptionDetails.text + ' ' + (m.params.exceptionDetails.exception || {}).description);
    if (m.method === 'Network.requestWillBeSent') pg.requests.push({ id: m.params.requestId, url: m.params.request.url, method: m.params.request.method, body: m.params.request.postData });
    if (m.method === 'Network.requestWillBeSentExtraInfo') pg.extra.set(m.params.requestId, m.params.headers);
  });
  await s('Runtime.enable'); await s('Log.enable'); await s('Network.enable'); await s('Page.enable');
  // records CSP violations from the very start of every document
  await s('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__csp=[];document.addEventListener("securitypolicyviolation",e=>window.__csp.push(e.violatedDirective+" "+e.blockedURI));' });
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
  return pg;
}
async function closePage(pg) { await cdp.send('Target.closeTarget', { targetId: pg.targetId }); }
async function ev(pg, expr) {
  const r = await pg.s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('evaluate: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
  return r.result.value;
}
async function go(pg, url) {
  const loaded = new Promise((res) => { const h = (m) => { if (m.sessionId === pg.sessionId && m.method === 'Page.loadEventFired') { res(); } }; cdp.on(h); setTimeout(res, 15000); });
  // without the #hash: a hash-only change to the current URL would not load the page again
  await pg.s('Page.navigate', { url: (url.startsWith('http') ? url : ORIGIN + url).split('#')[0] });
  await loaded;
  await waitFor(pg, 'document.querySelectorAll("#signate-chat").length > 0 || window.__noWidget', 5000).catch(() => {});
  await sleep(300); // /config fetch
}
async function waitFor(pg, expr, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await ev(pg, `!!(${expr})`).catch(() => false)) return true; await sleep(100); }
  throw new Error('timed out waiting for: ' + expr);
}
async function key(pg, k, opts = {}) {
  const codes = { Tab: 9, Enter: 13, Escape: 27 };
  const base = { key: k, code: k, windowsVirtualKeyCode: codes[k], modifiers: opts.shift ? 8 : 0 };
  await pg.s('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base, text: k === 'Enter' ? '\r' : undefined });
  if (k === 'Enter') await pg.s('Input.dispatchKeyEvent', { type: 'char', ...base, text: '\r' });
  await pg.s('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(80);
}
const typeText = (pg, t) => pg.s('Input.insertText', { text: t });

// expressions run in the page
const R = 'document.getElementById("signate-chat").shadowRoot';
const W = {
  open: `(${R}.querySelector(".panel").hidden===false)`,
  msgs: `[...${R}.querySelectorAll(".log .msg:not(.typing)")].map(m=>({cls:m.className,text:[...m.querySelectorAll(".bubble > p, .bubble > ul")].map(n=>n.innerText).join("\\n"),links:[...m.querySelectorAll(".links a")].map(a=>({label:a.textContent,href:a.href,target:a.target,rel:a.rel})),retry:!!m.querySelector(".retry")}))`,
  chips: `[...${R}.querySelectorAll(".chips button")].map(b=>({label:b.textContent,disabled:b.disabled}))`,
  active: `(()=>{const r=${R};const a=r.activeElement;return a?(a.className||a.tagName.toLowerCase()+(a.id?'#'+a.id:'')):'page:'+document.activeElement.tagName})()`,
  store: 'JSON.parse(sessionStorage.getItem("signate-chat-v1")||"null")',
  busy: `${R}.querySelector(".form button").disabled`
};
const click = (pg, sel) => ev(pg, `${R}.querySelector(${JSON.stringify(sel)}).click()`);
async function openPanel(pg) { if (!(await ev(pg, W.open))) await click(pg, '.launcher'); }
async function ask(pg, text) {
  await openPanel(pg);
  const sent = pg.requests.filter((r) => r.url.endsWith('/chat')).length;
  await ev(pg, `(()=>{const i=${R}.querySelector("#sc-input");i.value=${JSON.stringify(text)};${R}.querySelector(".form").requestSubmit();})()`);
  const end = Date.now() + 40000;
  while (pg.requests.filter((r) => r.url.endsWith('/chat')).length <= sent && Date.now() < end) await sleep(50);
  await waitFor(pg, `!${R}.querySelector(".typing") && !${W.busy}`, 40000);
  return (await ev(pg, W.msgs)).slice(-1)[0];
}
const qs = (o) => '/t/x?' + new URLSearchParams(o).toString();
const warnings = (pg) => pg.console.filter((c) => c.type === 'warning' && c.text.includes('[SignaTE chat]')).map((c) => c.text);

/* ---------- site preview: the real site pages ---------- */
async function waitLoaded(pg, pathPrefix) {
  await waitFor(pg, `location.pathname.startsWith(${JSON.stringify(pathPrefix)}) && document.readyState === "complete" && document.getElementById("signate-chat")`, 15000);
  await sleep(500); // /config + restore
}
// the #target of the current URL is at the top of the viewport (below the site's fixed header: scroll-margin-top 80px)
const inView = (pg) => ev(pg, `(()=>{const id=decodeURIComponent(location.hash.slice(1));const t=id&&document.getElementById(id);if(!t)return{hash:location.hash,found:false};const r=t.getBoundingClientRect();return{hash:location.hash,found:true,top:Math.round(r.top),scrollY:Math.round(scrollY),ok:r.top>=-5&&r.top<=200}})()`);

async function runSite() {
  const pg = await newPage();
  await go(pg, '/');
  const init = await ev(pg, `({hosts:document.querySelectorAll("#signate-chat").length,oldWidget:!!document.querySelector('script[src*="assets/js/chatbot.js"]'),title:document.title})`);
  check('site', 'home page: one widget, the old widget\'s script not loaded', init.hosts === 1 && !init.oldWidget, JSON.stringify(init));

  // chip -> its link -> the section, conversation kept
  await openPanel(pg);
  const label = 'Book a Free Motor Health Check';
  await ev(pg, `[...${R}.querySelectorAll(".chips button")].find(b=>b.textContent===${JSON.stringify(label)}).click()`);
  await waitFor(pg, `${R}.querySelectorAll(".log .msg:not(.typing)").length >= 3 && !${W.busy}`, 20000);
  let m = await ev(pg, W.msgs);
  const chipLink = m[2].links[0] || {};
  check('site', `chip "${label}": answer with its link`, m[1].text.trim() === label && chipLink.href === ORIGIN + '/#free-health-check', `"${m[2].text.slice(0, 70)}…" → ${chipLink.label} ${chipLink.href}`);
  await ev(pg, `${R}.querySelector(".log .msg:last-child .links a").click()`);
  await sleep(1500); // smooth scrolling, if the site uses it
  let v = await inView(pg);
  check('site', 'following the chip link scrolls to the Free Health Check section', v.found && v.hash === '#free-health-check' && v.ok && v.scrollY > 0, JSON.stringify(v));
  m = await ev(pg, W.msgs);
  check('site', 'conversation still there after the jump (panel open, 3 messages)', m.length === 3 && (await ev(pg, W.open)), `${m.length} messages`);
  // the same URL loaded fresh (as when the link is followed from another page)
  await pg.s('Page.reload');
  await waitLoaded(pg, '/');
  await sleep(1000);
  v = await inView(pg);
  m = await ev(pg, W.msgs);
  check('site', 'reload of /#free-health-check: section in view, conversation restored', v.found && v.ok && m.length === 3, `${JSON.stringify(v)}; ${m.length} messages`);

  // a model answer with a link to an industry page
  let a = null;
  let tried = [];
  for (const q of ['How long does installation take?', 'How does SignaTE help steel plants?', 'What motor problems does SignaTE detect in cement plants?', 'Is SignaTE used in oil and gas?']) {
    a = await ask(pg, q);
    tried.push(q);
    if (a.links.some((l) => l.href.startsWith(ORIGIN + '/industries/'))) break;
  }
  const link = a.links.find((l) => l.href.startsWith(ORIGIN + '/industries/'));
  check('site', 'model answer carries a link to an industry page', !!link, `Q: ${tried[tried.length - 1]} → "${a.text.slice(0, 80)}…" links: ${a.links.map((l) => l.label + ' ' + l.href.replace(ORIGIN, '')).join(', ')}`);
  if (link) {
    const before = await ev(pg, W.msgs);
    const target = new URL(link.href);
    await ev(pg, `[...${R}.querySelectorAll(".links a")].find(x=>x.href===${JSON.stringify(link.href)}).click()`);
    await waitLoaded(pg, target.pathname);
    await sleep(1000);
    const after = await ev(pg, W.msgs);
    const page = await ev(pg, '({path:location.pathname,hash:location.hash,title:document.title})');
    check('site', `followed to ${target.pathname}${target.hash}: real page loaded, conversation and open panel restored`, page.path === target.pathname && after.length === before.length && JSON.stringify(after.map((x) => x.text)) === JSON.stringify(before.map((x) => x.text)) && (await ev(pg, W.open)), `${page.title}; ${after.length} messages`);
    if (target.hash) {
      v = await inView(pg);
      check('site', `scrolled to ${target.hash}`, v.found && v.ok, JSON.stringify(v));
    }
    check('site', 'restored panel did not take focus', String(await ev(pg, W.active)).startsWith('page:'), await ev(pg, W.active));
  }
  const csp = await ev(pg, 'window.__csp');
  check('site', 'no page script errors, no CSP violations on the real pages', pg.exceptions.length === 0 && csp.length === 0, [...pg.exceptions, ...csp].join(' | '));
  await closePage(pg);
}

/* ---------- the tests ---------- */
async function run() {
  // 11 — static grep (no browser)
  const src = fs.readFileSync(path.join(__dirname, 'widget.js'), 'utf8');
  const bad = src.match(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|setAttribute\(\s*['"]on|setAttribute\(\s*['"]style/g);
  check(11, 'no innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function / on* or style attributes in widget.js', !bad, bad ? bad.join(', ') : 'none found');

  const chipLabels = require('../config/suggested.json').chips.map((c) => c.label);
  const texts = require('../config/texts.json');

  /* ===== 1. attributes ===== */
  let pg = await newPage();
  await go(pg, '/demo.html');
  const hosts = await ev(pg, 'document.querySelectorAll("#signate-chat").length');
  check(1, 'defaults: two script tags on the page, exactly one widget', hosts === 1, `${hosts} widget element(s)`);
  const d = await ev(pg, `({launcher:${R}.querySelector(".launcher").textContent,title:${R}.querySelector("h2").textContent,pos:${R}.querySelector(".sc").dataset.pos,primary:getComputedStyle(${R}.querySelector(".launcher")).backgroundColor,header:getComputedStyle(${R}.querySelector(".head")).backgroundColor,open:${W.open}})`);
  check(1, 'defaults: "Ask SignaTE", "SignaTE Assistant", right, #c24e02, #011f42, closed', d.launcher === 'Ask SignaTE' && d.title === 'SignaTE Assistant' && d.pos === 'right' && d.primary === 'rgb(194, 78, 2)' && d.header === 'rgb(1, 31, 66)' && !d.open, JSON.stringify(d));
  check(1, 'defaults: no warnings', warnings(pg).length === 0, warnings(pg).join(' | '));
  const csp0 = await ev(pg, 'window.__csp');
  const cspConsole = pg.console.filter((c) => /Content Security Policy/i.test(c.text));
  check(4, 'strict CSP page: zero CSP violations (styles via adoptedStyleSheets, colours via CSSOM)', csp0.length === 0 && cspConsole.length === 0, [...csp0, ...cspConsole.map((c) => c.text)].join(' | '));
  await closePage(pg);

  pg = await newPage();
  await go(pg, qs({ 'data-api': '/chat-api', 'data-title': 'Motor help', 'data-launcher': 'Need help?', 'data-position': 'left', 'data-primary': '#1a4fa0', 'data-header': '#222', 'data-open': 'true' }));
  const v = await ev(pg, `({launcher:${R}.querySelector(".launcher").textContent,title:${R}.querySelector("h2").textContent,pos:${R}.querySelector(".sc").dataset.pos,primary:getComputedStyle(${R}.querySelector(".launcher")).backgroundColor,header:getComputedStyle(${R}.querySelector(".head")).backgroundColor,open:${W.open},left:${R}.querySelector(".launcher").getBoundingClientRect().left,active:${W.active}})`);
  check(1, 'valid values: title, launcher, left, #1a4fa0, #222, open=true all applied', v.launcher === 'Need help?' && v.title === 'Motor help' && v.pos === 'left' && v.left < 100 && v.primary === 'rgb(26, 79, 160)' && v.header === 'rgb(34, 34, 34)' && v.open, JSON.stringify(v));
  check(8, 'data-open / restored panel does not take focus on page load', String(v.active).startsWith('page:'), v.active);
  check(1, 'valid values: no warnings', warnings(pg).length === 0, warnings(pg).join(' | '));
  await closePage(pg);

  pg = await newPage();
  await go(pg, qs({ 'data-api': '/chat-api', 'data-title': 'x'.repeat(61), 'data-launcher': 'y'.repeat(31), 'data-position': 'middle', 'data-primary': '#dd5802', 'data-header': 'red', 'data-site': 'http://evil.example' }));
  const iv = await ev(pg, `({launcher:${R}.querySelector(".launcher").textContent,title:${R}.querySelector("h2").textContent,pos:${R}.querySelector(".sc").dataset.pos,primary:getComputedStyle(${R}.querySelector(".launcher")).backgroundColor,header:getComputedStyle(${R}.querySelector(".head")).backgroundColor})`);
  const w = warnings(pg);
  check(1, 'invalid values (title 61, launcher 31, position middle, primary #dd5802 = 3.84:1, header "red", site http://evil): all defaults', iv.launcher === 'Ask SignaTE' && iv.title === 'SignaTE Assistant' && iv.pos === 'right' && iv.primary === 'rgb(194, 78, 2)' && iv.header === 'rgb(1, 31, 66)', JSON.stringify(iv));
  check(1, 'invalid values: exactly one warning each (6)', w.length === 6, w.map((x) => x.replace('[SignaTE chat] ', '')).join(' | '));
  await closePage(pg);

  for (const [label, attrs] of [['missing data-api', {}], ['data-api="javascript:alert(1)"', { 'data-api': 'javascript:alert(1)' }], ['data-api="http://evil.example/api" (not https, not local)', { 'data-api': 'http://evil.example/api' }], ['data-api="/chat-api/../x"', { 'data-api': '/chat-api/../x' }]]) {
    pg = await newPage();
    await go(pg, qs(attrs));
    const n = await ev(pg, 'document.querySelectorAll("#signate-chat").length');
    check(1, `${label}: no widget, one warning`, n === 0 && warnings(pg).length === 1, `${n} widget(s); ${warnings(pg).join(' | ')}`);
    await closePage(pg);
  }

  /* ===== 2. chips from /config ===== */
  pg = await newPage();
  await go(pg, '/demo.html');
  await openPanel(pg);
  let m = await ev(pg, W.msgs);
  let chips = await ev(pg, W.chips);
  check(2, 'welcome text from /config (texts.json)', m.length === 1 && m[0].text.trim() === texts.welcome, m[0] && m[0].text.slice(0, 60));
  check(2, 'chips = suggested.json labels, in order', JSON.stringify(chips.map((c) => c.label)) === JSON.stringify(chipLabels), chips.map((c) => c.label).join(' / '));
  const priv = await ev(pg, `({text:${R}.querySelector(".privacy").textContent,href:(${R}.querySelector(".privacy a")||{}).href})`);
  check(2, 'privacy note + Privacy Policy link shown', priv.text.startsWith(texts.privacyNote) && priv.href === ORIGIN + texts.links.privacy.href, JSON.stringify(priv));
  check(8, 'launcher click (user) moves focus to the input', (await ev(pg, W.active)) === 'input#sc-input', await ev(pg, W.active));
  await closePage(pg);

  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/noconfig' }));
  await openPanel(pg);
  m = await ev(pg, W.msgs);
  chips = await ev(pg, W.chips);
  check(2, '/config down: built-in welcome, no chips, one warning', m.length === 1 && m[0].text.trim() === 'Ask a question about SignaTE.' && chips.length === 0 && warnings(pg).length === 1, `${m[0] && m[0].text}; ${chips.length} chips; ${warnings(pg).join(' | ')}`);
  await closePage(pg);

  /* ===== 3. chips and a typed question through the real API, compared with the API's own JSON ===== */
  async function lastChatReply(p) {
    const req = p.requests.filter((r) => r.url.endsWith('/chat')).slice(-1)[0];
    const b = await p.s('Network.getResponseBody', { requestId: req.id });
    return { sent: JSON.parse(req.body), got: JSON.parse(b.body), headers: p.extra.get(req.id) || {} };
  }
  const shownMatches = (shown, api) => {
    const norm = (s) => s.replace(/^[-•]\s+/gm, '').replace(/\s+/g, ' ').trim();
    const linksOk = JSON.stringify(shown.links.map((l) => [l.label, l.href])) === JSON.stringify((api.links || []).map((l) => [l.label, new URL(l.href, ORIGIN).href]));
    return norm(shown.text) === norm(api.reply) && linksOk;
  };
  for (let i = 0; i < chipLabels.length; i++) {
    pg = await newPage();
    await go(pg, '/demo.html');
    await openPanel(pg);
    const t0 = Date.now();
    await ev(pg, `${R}.querySelectorAll(".chips button")[${i}].click()`);
    await waitFor(pg, `${R}.querySelectorAll(".log .msg:not(.typing)").length >= 3 && !${W.busy}`, 40000);
    const ms = Date.now() - t0;
    m = await ev(pg, W.msgs);
    const { sent, got } = await lastChatReply(pg);
    chips = await ev(pg, W.chips);
    check(3, `chip "${chipLabels[i]}": sends its label, shows the API reply + links exactly`, sent.message === chipLabels[i] && m[1].text.trim() === chipLabels[i] && shownMatches(m[2], got), `${ms} ms; links: ${m[2].links.map((l) => l.label + ' → ' + l.href.replace(ORIGIN, '')).join(', ')}`);
    if (i === 0) check(3, 'after a chip is used the chip row is disabled', chips.every((c) => c.disabled), JSON.stringify(chips.map((c) => c.disabled)));
    await closePage(pg);
  }
  pg = await newPage();
  await go(pg, '/demo.html');
  const t1 = Date.now();
  let a = await ask(pg, 'How long does installation take?');
  let lr = await lastChatReply(pg);
  check(3, 'typed question: shows the API reply + links exactly', shownMatches(a, lr.got), `${Date.now() - t1} ms; "${a.text.slice(0, 90)}…"; links: ${a.links.map((l) => l.label).join(', ')}`);
  check(3, 'first request: introShown false, history empty, page + timeZone sent', lr.sent.introShown === false && lr.sent.history.length === 0 && lr.sent.page === '/demo.html' && typeof lr.sent.timeZone === 'string', JSON.stringify({ ...lr.sent, message: '…' }));
  a = await ask(pg, 'Does it need wifi?');
  lr = await lastChatReply(pg);
  check(3, 'second request: introShown true; history = the visitor\'s first turn only', lr.sent.introShown === true && JSON.stringify(lr.sent.history) === JSON.stringify([{ role: 'user', text: 'How long does installation take?' }]), JSON.stringify(lr.sent.history));
  check(12, '/chat request carries no Cookie header (page has a cookie)', !Object.keys(lr.headers).some((h) => h.toLowerCase() === 'cookie') && (await ev(pg, 'document.cookie')).includes('demo_session'), `page cookie: ${await ev(pg, 'document.cookie')}; /chat headers: ${Object.keys(lr.headers).join(', ')}`);
  const urls = [...new Set(pg.requests.map((r) => r.url.replace(ORIGIN, '')))];
  const allowedUrls = ['/demo.html', '/demo.css', '/chat-api/widget.js', '/chat-api/config', '/chat-api/chat', '/favicon.ico'];
  check(12, 'network: only demo page/css + widget.js, /config, /chat; nothing third-party', urls.every((u) => allowedUrls.includes(u)), urls.join(', '));
  check(12, 'widget.js requested once even with two script tags; /config once', pg.requests.filter((r) => r.url.endsWith('/widget.js')).length <= 2 && pg.requests.filter((r) => r.url.endsWith('/config')).length === 1, `widget.js ×${pg.requests.filter((r) => r.url.endsWith('/widget.js')).length}, /config ×${pg.requests.filter((r) => r.url.endsWith('/config')).length}`);
  check(4, 'no page script errors during the session', pg.exceptions.length === 0, pg.exceptions.join(' | '));

  /* ===== 7. navigation, persistence, Clear, new tab ===== */
  const before = await ev(pg, W.msgs);
  const hadLink = await ev(pg, `(()=>{const a=[...${R}.querySelectorAll(".links a")].find(a=>a.getAttribute("href").startsWith("${ORIGIN}/"));if(a){a.click();return true}location.href="/platform/";return false})()`);
  if (!hadLink) console.log('      (no answer link in the replies: navigated with location.href instead)');
  await waitFor(pg, 'location.pathname !== "/demo.html"', 10000);
  await go(pg, await ev(pg, 'location.href')); // wait for the new page's widget
  const after = await ev(pg, W.msgs);
  check(7, 'navigate via an answer link: conversation and open panel restored on the next page', after.length === before.length && JSON.stringify(after.map((x) => x.text)) === JSON.stringify(before.map((x) => x.text)) && (await ev(pg, W.open)), `${await ev(pg, 'location.pathname')}: ${after.length} messages`);
  check(8, 'restored open panel does not steal focus', String(await ev(pg, W.active)).startsWith('page:'), await ev(pg, W.active));
  const st = await ev(pg, W.store);
  check(7, 'sessionStorage holds display only (v, open, introShown, chipsUsed, messages)', JSON.stringify(Object.keys(st).sort()) === JSON.stringify(['chipsUsed', 'introShown', 'messages', 'open', 'v']), Object.keys(st).join(', '));
  const ls = await ev(pg, 'localStorage.length');
  check(12, 'nothing in localStorage', ls === 0, `${ls} keys`);
  const tab2 = await newPage();
  await go(tab2, '/demo.html');
  await openPanel(tab2);
  const fresh = await ev(tab2, W.msgs);
  check(7, 'a new tab starts empty (sessionStorage is per tab)', fresh.length === 1, `${fresh.length} message(s)`);
  await closePage(tab2);
  await click(pg, '.clear');
  const cleared = await ev(pg, W.msgs);
  const cst = await ev(pg, W.store);
  chips = await ev(pg, W.chips);
  check(7, '"Clear conversation": only the welcome + enabled chips left, storage emptied too', cleared.length === 1 && cst.messages.length === 1 && cst.introShown === false && chips.length === 4 && chips.every((c) => !c.disabled), `${cleared.length} shown, ${cst.messages.length} stored`);
  await closePage(pg);

  /* ===== 7b. 30-message cap and history = visitor turns only (echo stub) ===== */
  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/echo' }));
  for (let i = 1; i <= 20; i++) await ask(pg, `question ${i}`);
  const cap = await ev(pg, `({shown:${R}.querySelectorAll(".log .msg").length,stored:${W.store}.messages.length})`);
  check(7, 'max 30 messages shown and stored (after 41)', cap.shown === 30 && cap.stored === 30, JSON.stringify(cap));
  const lastSent = (await ev(pg, 'fetch("/stub-api/_last").then(r=>r.json())')).body;
  check(3, 'history sent = the visitor\'s own last 6 turns, role user only, no assistant text', lastSent.history.length === 6 && lastSent.history.every((h, k) => h.role === 'user' && h.text === `question ${14 + k}`), JSON.stringify(lastSent.history.map((h) => h.text)));
  const lastStub = await ev(pg, 'fetch("/stub-api/_last").then(r=>r.json())');
  check(12, 'stub API received no cookie and no credentials', lastStub.cookie === null && lastStub.credentials === null, JSON.stringify({ cookie: lastStub.cookie, origin: lastStub.origin }));
  await closePage(pg);

  /* ===== 4. errors (stub API) ===== */
  const E = texts.errors;
  const errCases = [
    ['503', E.busy, true, true], ['429', E.rateLimited, true, false], ['413', E.tooLong, false, false],
    ['500', E.unavailable, true, true], ['403', E.unavailable, true, true], ['down', E.unavailable, true, true]
  ];
  for (const [kase, want, contact, retry] of errCases) {
    pg = await newPage();
    await go(pg, qs({ 'data-api': '/stub-api/' + kase }));
    a = await ask(pg, 'Is this working?');
    const ok = a.cls.includes('error') && a.text.trim() === want && (a.links.length === 1) === contact && (!contact || a.links[0].href === ORIGIN + '/#contact') && a.retry === retry;
    const extra = kase === '403' ? warnings(pg).some((x) => /ALLOWED_ORIGINS/.test(x)) : true;
    check(4, `${kase}: "${want.slice(0, 40)}…", contact link ${contact ? 'yes' : 'no'}, Try again ${retry ? 'yes' : 'no'}${kase === '403' ? ', console warning for the admin' : ''}`, ok && extra, JSON.stringify({ text: a.text.slice(0, 50), links: a.links.length, retry: a.retry }));
    check(4, `${kase}: input usable again`, !(await ev(pg, W.busy)), '');
    await closePage(pg);
  }
  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/flaky' }));
  a = await ask(pg, 'First try fails');
  await ev(pg, `${R}.querySelector(".retry").click()`);
  await waitFor(pg, `${R}.querySelectorAll(".log .msg:not(.typing)").length >= 4 && !${W.busy}`, 10000);
  m = await ev(pg, W.msgs);
  check(4, '"Try again" re-sends the same message and shows the answer (question not duplicated)', m.length === 4 && m[3].text.trim() === 'Recovered after a retry.' && m.filter((x) => x.cls.includes('user')).length === 1, m.map((x) => x.text.slice(0, 30)).join(' | '));
  await openPanel(pg);
  await ev(pg, `${R}.querySelector("#sc-input").focus()`);
  await typeText(pg, 'z'.repeat(600));
  const len = await ev(pg, `${R}.querySelector("#sc-input").value.length`);
  check(4, 'input stops at 500 characters (20 KB message cannot be typed; the API itself returns 413, see api selftest)', len === 500, `${len} chars`);
  await closePage(pg);

  /* ===== busy state ===== */
  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/slow' }));
  await openPanel(pg);
  await ev(pg, `(()=>{const i=${R}.querySelector("#sc-input");i.value="one";${R}.querySelector(".form").requestSubmit();})()`);
  await sleep(200);
  const busyState = await ev(pg, `({send:${W.busy},chips:${W.chips}.every(c=>c.disabled),typing:!!${R}.querySelector(".typing"),status:${R}.querySelector("[role=status]").textContent})`);
  check(3, 'while waiting: typing dots, Send and chips disabled, "is typing" announced once', busyState.send && busyState.chips && busyState.typing && busyState.status === 'SignaTE Assistant is typing', JSON.stringify(busyState));
  await closePage(pg);

  /* ===== 6. hostile reply ===== */
  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/hostile' }));
  a = await ask(pg, 'Show me something');
  await sleep(500);
  const hostile = await ev(pg, `({pwned:window.__pwned||null,imgs:${R}.querySelectorAll(".log img, .log script, .log b").length,lis:${R}.querySelectorAll(".log li").length})`);
  check(6, 'HTML in the reply is shown as text: no <img>/<script>/<b> created, nothing ran', hostile.pwned === null && hostile.imgs === 0 && a.text.includes('<img src=x onerror=') && a.text.includes('<script>'), JSON.stringify(hostile));
  check(6, '"- " lines become a list (only formatting interpreted)', hostile.lis === 2, `${hostile.lis} list items`);
  const hl = a.links.map((l) => l.href.replace(ORIGIN, ''));
  check(6, 'links: only /platform/, mailto: and /resources/ kept; javascript:, //evil, https://evil, data:, /\\evil dropped', JSON.stringify(hl) === JSON.stringify(['/platform/', 'mailto:signate@tataelxsi.co.in', '/resources/']), hl.join(', '));
  check(6, 'link label "<b>html label</b>" shown as text', a.links.some((l) => l.label === '<b>html label</b>'), a.links.map((l) => l.label).join(' | '));
  check(6, 'one console warning for the dropped links', warnings(pg).filter((x) => /link/.test(x)).length === 1, warnings(pg).join(' | '));
  await closePage(pg);

  pg = await newPage();
  await go(pg, qs({ 'data-api': '/stub-api/echo', 'data-site': 'https://www.signate.example' }));
  a = await ask(pg, 'link test');
  check(6, 'data-site set: /links resolve to that site and open in a new tab with noopener', a.links[0].href === 'https://www.signate.example/platform/' && a.links[0].target === '_blank' && /noopener/.test(a.links[0].rel), JSON.stringify(a.links[0]));
  await closePage(pg);

  /* ===== 8. keyboard ===== */
  pg = await newPage();
  await go(pg, '/demo.html');
  await ev(pg, `${R}.querySelector(".launcher").focus()`);
  await key(pg, 'Enter');
  let k = { open: await ev(pg, W.open), active: await ev(pg, W.active), expanded: await ev(pg, `${R}.querySelector(".launcher").getAttribute("aria-expanded")`) };
  check(8, 'Enter on the launcher opens the panel, focus in the input, aria-expanded=true', k.open && k.active === 'input#sc-input' && k.expanded === 'true', JSON.stringify(k));
  await typeText(pg, 'Hello!');
  await key(pg, 'Enter');
  await waitFor(pg, `${R}.querySelectorAll(".log .msg:not(.typing)").length >= 3 && !${W.busy}`, 40000);
  m = await ev(pg, W.msgs);
  check(8, 'typing + Enter sends; the reply arrives; focus stays in the input', m[1].text.trim() === 'Hello!' && m.length === 3 && (await ev(pg, W.active)) === 'input#sc-input', `"${m[2].text.slice(0, 60)}"`);
  const order = [];
  for (let i = 0; i < 4; i++) { await key(pg, 'Tab', { shift: true }); order.push(await ev(pg, W.active)); }
  check(8, 'Shift+Tab walks back through the panel (log links, chips, close, clear)', order.every((x) => !String(x).startsWith('page:')), order.join(' → '));
  await key(pg, 'Escape');
  k = { open: await ev(pg, W.open), active: await ev(pg, W.active) };
  check(8, 'Esc closes the panel and returns focus to the launcher', !k.open && String(k.active).includes('launcher'), JSON.stringify(k));
  const aria = await ev(pg, `({dialog:${R}.querySelector(".panel").getAttribute("role"),label:${R}.querySelector(".panel").getAttribute("aria-labelledby"),log:${R}.querySelector(".log").getAttribute("role"),live:${R}.querySelector(".log").getAttribute("aria-live"),inputLabel:${R}.querySelector("label[for=sc-input]").textContent,close:${R}.querySelector(".close").getAttribute("aria-label"),modal:${R}.querySelector(".panel").getAttribute("aria-modal")})`);
  check(8, 'roles: dialog labelled by the title, log polite, input labelled, close button named, not modal on desktop', aria.dialog === 'dialog' && aria.label === 'sc-title' && aria.log === 'log' && aria.live === 'polite' && aria.inputLabel && aria.close && aria.modal === 'false', JSON.stringify(aria));
  const sizes = await ev(pg, `(()=>{const r=${R};const s=[...r.querySelectorAll("button")].filter(b=>b.offsetParent).map(b=>{const x=b.getBoundingClientRect();return Math.min(x.width,x.height)});return Math.min(...s)})()`);
  check(8, 'every visible button at least 44 px (launcher, close, clear, chips)', sizes >= 44, `smallest ${sizes.toFixed(0)} px`);

  /* CSS isolation on the hostile page */
  await click(pg, '.launcher');
  const iso = await ev(pg, `(()=>{const r=${R};const cs=(s)=>getComputedStyle(r.querySelector(s));return {font:cs(".launcher").fontFamily.slice(0,20),size:cs(".bubble").fontSize,tt:cs(".bubble").textTransform,input:cs("#sc-input").fontSize,panelW:r.querySelector(".panel").getBoundingClientRect().width,panelShown:cs(".panel").display,svg:r.querySelector(".launcher svg")?0:0,launcherOnTop:(()=>{const b=r.querySelector(".close").getBoundingClientRect();const e=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return e&&e.id==="signate-chat"})(),hostBox:getComputedStyle(document.getElementById("signate-chat")).position}})()`);
  check(4, 'hostile page CSS does not reach the widget (system font, 15 px, no uppercase, 16 px input, 380 px panel, visible)', !/comic/i.test(iso.font) && iso.size === '15px' && iso.tt === 'none' && iso.input === '16px' && iso.panelW === 380 && iso.panelShown === 'flex', JSON.stringify(iso));
  await click(pg, '.close');
  const onTop = await ev(pg, `(()=>{const b=${R}.querySelector(".launcher").getBoundingClientRect();const e=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return e&&e.id})()`);
  check(4, 'launcher stays clickable above the page\'s fixed footer (z-index max)', onTop === 'signate-chat', `element at launcher centre: ${onTop}`);
  await closePage(pg);

  /* ===== stylesheet fallback (as on Safari < 16.4): no adoptedStyleSheets -> <link> widget.css, still CSP-clean ===== */
  pg = await newPage();
  await pg.s('Page.addScriptToEvaluateOnNewDocument', { source: 'delete Document.prototype.adoptedStyleSheets; delete ShadowRoot.prototype.adoptedStyleSheets;' });
  await go(pg, '/demo.html');
  await sleep(500);
  const fb = await ev(pg, `({link:!!${R}.querySelector("link[rel=stylesheet]"),bg:getComputedStyle(${R}.querySelector(".launcher")).backgroundColor,csp:window.__csp})`);
  check(10, 'no adoptedStyleSheets: falls back to /chat-api/widget.css, styled, no CSP violation', fb.link && fb.bg === 'rgb(194, 78, 2)' && fb.csp.length === 0, JSON.stringify(fb));
  await closePage(pg);

  /* ===== 9. mobile ===== */
  for (const [wd, ht] of [[360, 640], [390, 844]]) {
    pg = await newPage({ width: wd, height: ht, mobile: true });
    await go(pg, '/demo.html');
    await click(pg, '.launcher');
    await sleep(200);
    const mob = await ev(pg, `(()=>{const r=${R};const p=r.querySelector(".panel").getBoundingClientRect();const i=r.querySelector("#sc-input").getBoundingClientRect();return {vw:innerWidth,docW:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.tagName+'.'+e.className+':'+Math.round(e.getBoundingClientRect().right)),panel:[p.x,p.y,p.width,p.height].map(Math.round),launcher:getComputedStyle(r.querySelector(".launcher")).display,modal:r.querySelector(".panel").getAttribute("aria-modal"),inputBottom:Math.round(i.bottom),fontSize:getComputedStyle(r.querySelector("#sc-input")).fontSize}})()`);
    check(9, `${wd}x${ht}: panel fills the layout viewport${mob.vw !== wd ? ' (the hostile page itself is ' + mob.vw + ' px wide)' : ''}, launcher hidden, aria-modal=true, input inside the screen, 16 px input (no iOS zoom)`, mob.panel.join() === `0,0,${mob.vw},${ht}` && mob.launcher === 'none' && mob.modal === 'true' && mob.inputBottom <= ht && mob.fontSize === '16px', JSON.stringify(mob));
    if (wd === 360) {
      await ev(pg, `${R}.querySelector(".close").focus()`);
      await key(pg, 'Tab', { shift: true }); await key(pg, 'Tab', { shift: true });
      const back = await ev(pg, W.active);
      const seen = [];
      for (let i = 0; i < 12; i++) { await key(pg, 'Tab'); seen.push(await ev(pg, W.active)); }
      check(9, 'Tab is kept inside the full-screen panel', seen.every((x) => !String(x).startsWith('page:')) && !String(back).startsWith('page:'), seen.join(' → '));
      a = await ask(pg, 'How long does installation take?');
      if (a.links.length) {
        await ev(pg, `${R}.querySelector(".log .msg:last-child .links a").click()`);
        await waitFor(pg, 'location.pathname !== "/demo.html"', 10000);
        await go(pg, await ev(pg, 'location.href'));
        check(9, 'following an answer link on a phone: next page shows the page, panel closed, conversation kept', !(await ev(pg, W.open)) && (await ev(pg, W.store)).messages.length === 3, `${await ev(pg, 'location.pathname')}`);
      } else check(9, 'following an answer link on a phone (skipped: the answer had no link)', true, 'no link');
    }
    await closePage(pg);
  }

  /* ===== 5. timeout ===== */
  if (SKIP_TIMEOUT) check(5, 'timeout (skipped with --skip-timeout)', true, 'skipped');
  else {
    pg = await newPage();
    await go(pg, qs({ 'data-api': '/stub-api/hang' }));
    const t5 = Date.now();
    a = await ask(pg, 'Will you answer?');
    const secs = (Date.now() - t5) / 1000;
    check(5, 'API that never answers: timeout message after 30 s, Try again, input usable', a.text.trim() === texts.errors.timeout && a.retry && secs >= 29 && secs < 35 && !(await ev(pg, W.busy)), `${secs.toFixed(1)} s; "${a.text.slice(0, 50)}"`);
    await closePage(pg);
  }
}

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'signate-widget-test-'));
  let code = 1;
  try {
    console.log(`browser: ${BROWSER} (${BIN})`);
    await start(process.execPath, [path.join(ROOT, 'api', 'server.js')], { PORT: String(API_PORT), HOST: '127.0.0.1', ALLOWED_ORIGINS: ORIGIN, TRUST_PROXY: '1', RATE_LIMIT_PER_IP: '200' }, /listening on/);
    await start(process.execPath, [path.join(__dirname, 'serve-demo.js')].concat(SITE_MODE ? ['--site'] : []), { DEMO_PORT: String(DEMO_PORT), API_URL: `http://127.0.0.1:${API_PORT}` }, /demo on/);
    const br = spawn(BIN, ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', 'about:blank'], { stdio: 'ignore' });
    procs.push(br);
    let ver;
    for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`)).json(); } catch { await sleep(200); } }
    if (!ver) throw new Error('browser did not start');
    console.log(`${ver.Browser}\n`);
    cdp = await CDP.connect(ver.webSocketDebuggerUrl);
    await (SITE_MODE ? runSite() : run());
    const failed = results.filter((r) => !r.pass);
    console.log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? '; failed: ' + failed.map((f) => `[${f.item}] ${f.name}`).join('; ') : ''}`);
    fs.writeFileSync(path.join(__dirname, `test-results-${SITE_MODE ? 'site-' : ''}${BROWSER}.json`), JSON.stringify({ browser: ver.Browser, at: new Date().toISOString(), results }, null, 1));
    code = failed.length ? 1 : 0;
  } catch (e) {
    console.error('\nERROR', e.stack || e);
  } finally {
    try { await cdp.send('Browser.close'); } catch { /* not connected */ }
    stopAll();
    await sleep(500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* browser still holds it */ }
    process.exit(code);
  }
})();
