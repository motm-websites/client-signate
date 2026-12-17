#!/usr/bin/env node
/* SignaTE chat API (chatbot/api/API.md). Node 20+, no dependencies; needs Ollama with the answer and embedding models.
     node chatbot/api/server.js        settings: chatbot/.env (see config/.env.example)
   POST /chat {message, history, page, timeZone, introShown} -> {reply, links};  GET /healthz -> ok | 503 reason.
   Logs one JSON line per request with no visitor text and no IP. */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { loadConfig } = require('../lib/config');
const { createRetriever, INDEX } = require('../lib/retrieve');
const { siteContext } = require('../lib/checks');
const { createPipeline, HttpError } = require('./pipeline');
const { createCache } = require('./cache');

const MAX_BODY = 16 * 1024;
const log = (o) => process.stdout.write(JSON.stringify({ t: new Date().toISOString(), ...o }) + '\n');

let cfg;
try { cfg = loadConfig(); } catch (e) { console.error(e.message + '\nThe server did not start.'); process.exit(1); }

/* ---------- index + site context, swapped whole when the indexer writes a new index.json ---------- */
let state = null;
async function buildState() {
  const retriever = await createRetriever(INDEX, { url: cfg.ollamaUrl, keepAlive: -1, timeoutMs: 10000 });
  if (retriever.model.name !== cfg.embedModel) throw new Error(`index.json was built with ${retriever.model.name}, but EMBED_MODEL is ${cfg.embedModel}`);
  const { chunks } = retriever;
  // page title for links = the title most chunks of that page carry (shared chunks get a neutral parent title)
  const counts = new Map();
  for (const c of chunks) {
    const page = c.url.split('#')[0];
    const m = counts.get(page) || new Map();
    m.set(c.title, (m.get(c.title) || 0) + 1);
    counts.set(page, m);
  }
  const pageTitles = new Map([...counts].map(([p, m]) => [p, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
  // link labels "Page › Section": page title up to " | " or ": ", section = the anchor's section (path, else its "## " heading)
  const sectionOf = new Map();
  for (const c of chunks) {
    if (sectionOf.has(c.url) || !c.url.includes('#')) continue;
    const name = (c.section && c.section[0]) || (c.text.match(/^## (.+)$/m) || [])[1];
    if (name) sectionOf.set(c.url, name);
  }
  const linkLabels = new Map();
  for (const url of new Set(chunks.map((c) => c.url).concat([...pageTitles.keys()]))) {
    const page = (pageTitles.get(url.split('#')[0]) || 'SignaTE').split(/ \| |: /)[0];
    linkLabels.set(url, sectionOf.has(url) ? `${page} › ${sectionOf.get(url)}` : page);
  }
  return { retriever, site: siteContext(chunks.map((c) => c.text).join('\n'), chunks), pageTitles, linkLabels, chunks: chunks.length, builtAt: retriever.builtAt };
}

/* ---------- model calls: queue in front of Ollama, daily cap, per-request deadline ---------- */
const durations = []; // recent first-call durations, for "too little time left" while queued
const median = () => (durations.length ? [...durations].sort((a, b) => a - b)[Math.floor(durations.length / 2)] : 0);
let active = 0;
const waiting = [];
const background = []; // our own warm-up calls: served only when no visitor is waiting
const runningInternal = new Set(); // AbortControllers of warm-up calls in progress
function acquire(deadline, front, low = false) {
  if (active < cfg.maxConcurrent && !waiting.length && !background.length) { active++; return Promise.resolve(); }
  if (!low && !front && waiting.length >= cfg.maxQueue) return Promise.reject(new HttpError(503, 'queue-full'));
  // a visitor never waits for our own warm-up: stop one running warm-up call (the warm-up asks it again later)
  if (!low && runningInternal.size) { const c = runningInternal.values().next().value; runningInternal.delete(c); c.abort('preempted'); }
  const list = low ? background : waiting;
  return new Promise((resolve, reject) => {
    const entry = { resolve, reject, deadline };
    entry.timer = setTimeout(() => { list.splice(list.indexOf(entry), 1); reject(new HttpError(503, 'queue-deadline')); }, Math.max(0, deadline - Date.now()));
    if (front) list.unshift(entry); else list.push(entry);
  });
}
function release() {
  active--;
  while (active < cfg.maxConcurrent && (waiting.length || background.length)) {
    const e = (waiting.length ? waiting : background).shift();
    clearTimeout(e.timer);
    if (e.deadline - Date.now() < median()) { e.reject(new HttpError(503, 'queue-late')); continue; } // could not finish in time
    active++;
    e.resolve();
  }
}

const day = { date: '', count: 0 };
// Ollama streams internally so generation can stop early: abortIf(textSoFar) true -> stop and return the partial
// text with aborted: true (the visitor still gets one complete JSON reply from the pipeline).
async function generate(messages, schema, { deadline, front = false, numPredict = cfg.numPredict, abortIf = null, internal = false }) {
  const today = new Date().toISOString().slice(0, 10);
  if (day.date !== today) Object.assign(day, { date: today, count: 0 });
  if (!internal) { // the daily cap protects against visitors; our own warm-up calls are not counted
    if (day.count >= cfg.dailyLimit) throw new HttpError(429, 'daily-cap');
    day.count++;
  }
  const q0 = Date.now();
  await acquire(deadline, front, internal);
  const queueMs = Date.now() - q0;
  const t0 = Date.now();
  const stop = new AbortController();
  if (internal) runningInternal.add(stop);
  try {
    const left = deadline - t0;
    if (left <= 0) throw new HttpError(503, 'deadline');
    let raw = '';
    let aborted = false;
    let tokens = { prompt: 0, output: 0 };
    try {
      const res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.any([AbortSignal.timeout(left), stop.signal]),
        body: JSON.stringify({ model: cfg.llmModel, stream: true, keep_alive: -1, format: schema, messages, think: cfg.think,
          options: { temperature: 0, num_ctx: cfg.numCtx, num_predict: numPredict } })
      });
      if (!res.ok) throw new HttpError(503, 'ollama');
      const dec = new TextDecoder();
      let buf = '';
      let done = false;
      for await (const bytes of res.body) {
        buf += dec.decode(bytes, { stream: true });
        let nl;
        while (!done && (nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const m = JSON.parse(line);
          if (m.error) throw new HttpError(503, 'ollama');
          raw += (m.message && m.message.content) || '';
          if (abortIf && abortIf(raw)) { aborted = true; done = true; }
          if (m.done) { done = true; tokens = { prompt: m.prompt_eval_count || 0, output: m.eval_count || 0 }; }
        }
        if (done) break;
      }
      if (aborted) stop.abort(); // stops generation on the Ollama side (it sees the connection close)
    } catch (e) {
      if (stop.signal.reason === 'preempted') throw new HttpError(503, 'preempted');
      if (e instanceof HttpError) throw e;
      throw new HttpError(503, e.name === 'TimeoutError' ? 'deadline' : 'ollama');
    }
    const ms = Date.now() - t0;
    if (!front && !aborted) { durations.push(ms); if (durations.length > 50) durations.shift(); }
    return { raw, ms, queueMs, aborted, tokens };
  } finally { runningInternal.delete(stop); stop.abort(); release(); }
}

const cache = createCache(cfg.cacheMaxEntries); // chips always; typed questions only with CACHE_TYPED=1
const pipeline = createPipeline(cfg, () => state, generate, cache);

/* ---------- chips (config/suggested.json): answered at start and after each re-index ----------
   Question chips go through the full pipeline (cached only if they pass every check); reply chips are server-written.
   A longer deadline than visitors get, so a failing first answer always has time for its retry; not counted against
   the daily cap. Each run writes data/warmup-review.md for a human to check. Chip text is ours, so it may be logged. */
const REVIEW = path.join(__dirname, '..', 'data', 'warmup-review.md');
let warmRun = 0;
async function warmChips(reason) {
  if (!cfg.chips.length) return;
  const run = ++warmRun; // a newer re-index stops an older warm-up
  const t0 = Date.now();
  const items = [];
  for (const chip of cfg.chips) {
    if (run !== warmRun) return;
    const c0 = Date.now();
    let r;
    for (let attempt = 1; ; attempt++) { // a visitor may preempt a warm-up call: ask again when the model is free
      try { r = await pipeline.handle({ message: chip.label, history: [], introShown: true }, Date.now() + 120000, { internal: true }); } catch (e) { r = { outcome: e.outcome || 'error', body: null }; }
      if (!/preempted/.test(r.outcome) || attempt >= 10 || run !== warmRun) break;
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    const pass = chip.question ? !!r.verified || r.outcome === 'cache:chip' : !!r.ok;
    items.push({ chip, r, pass, ms: Date.now() - c0 });
  }
  if (run !== warmRun) return;
  writeReview(reason, items, Date.now() - t0);
  log({ event: 'warm-chips', reason, ms: Date.now() - t0, passed: items.filter((x) => x.pass).length, of: items.length,
    failed: items.filter((x) => !x.pass).map((x) => ({ chip: x.chip.label, outcome: x.r.outcome })) });
}

function writeReview(reason, items, ms) {
  const L = [`# Chip warm-up review`, '',
    `Written by the chat API after every warm-up (server start or re-index). Check each answer below; a chip marked FAIL`,
    `shows visitors what is under "Visitors see" (for a question chip: the reply the pipeline gave instead).`, '',
    `- When: ${new Date().toISOString()} (${reason}), took ${(ms / 1000).toFixed(1)} s`,
    `- Index built: ${state.builtAt}, ${state.chunks} chunks; answer model ${cfg.llmModel}`,
    `- Result: ${items.filter((x) => x.pass).length} of ${items.length} chips passed`, ''];
  for (const { chip, r, pass, ms: t } of items) {
    L.push(`## ${pass ? 'PASS' : 'FAIL'}: ${chip.label}`, '');
    L.push(chip.reply ? `- Kind: server-written reply (texts.json \`${chip.reply}\`, links from the listing at \`${chip.links}\`), no model`
      : chip.chunk ? `- Kind: verbatim chunk text (${chip.chunk.type ? 'the ' + chip.chunk.type + ' chunk' : 'the FAQ answer to "' + chip.chunk.faq + '"'}), link \`${chip.link}\`, no model`
        : `- Kind: question, answered by the model: "${chip.question}"`);
    L.push(`- Outcome: \`${r.outcome}\`${r.codes && r.codes.length ? ', checks: ' + r.codes.join(', ') : ''}${r.calls ? `, ${r.calls} model call(s)` : ''}, ${(t / 1000).toFixed(1)} s`);
    L.push(`- Sources: ${(r.sources || []).map((u) => '`' + u + '`').join(', ') || 'none'}`, '', 'Visitors see:', '');
    if (r.body) {
      L.push(...r.body.reply.split('\n').map((x) => '> ' + x));
      if (r.body.links.length) L.push('>', ...r.body.links.map((l) => `> - ${l.label} (${l.href})`));
    } else L.push('> (no reply: HTTP error, the widget shows its built-in answers)');
    for (const [n, d] of (r.drafts || []).entries()) {
      if (pass && n === r.drafts.length - 1) break; // the shown answer is the last draft
      L.push('', `Model draft ${n + 1} (not shown): ` + (d.invalid ? 'invalid JSON: ' + d.invalid : `status \`${d.status}\`: ${d.answer || '(empty)'} — sources ${(d.sources || []).join(', ')}`));
    }
    L.push('');
  }
  const tmp = REVIEW + '.tmp';
  fs.writeFileSync(tmp, L.join('\n'));
  fs.renameSync(tmp, REVIEW);
}

/* ---------- health: index loaded and Ollama answered in the last 60 s ---------- */
let ollamaOkAt = 0;
async function pingOllama() {
  try { if ((await fetch(`${cfg.ollamaUrl}/api/version`, { signal: AbortSignal.timeout(3000) })).ok) ollamaOkAt = Date.now(); } catch (e) { /* stays stale */ }
}

/* ---------- per-IP rate limit (in memory, one process) ---------- */
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < cfg.rateLimitWindowMs);
  list.push(now);
  hits.set(ip, list);
  return list.length > cfg.rateLimitPerIp;
}
setInterval(() => { const now = Date.now(); for (const [ip, l] of hits) if (!l.some((t) => now - t < cfg.rateLimitWindowMs)) hits.delete(ip); }, 60000).unref();

function clientIp(req) {
  // behind the client's load balancer the last X-Forwarded-For entry is the one it added (earlier ones can be forged)
  const xff = cfg.trustProxy && req.headers['x-forwarded-for'];
  return xff ? xff.split(',').pop().trim() : req.socket.remoteAddress;
}

/* ---------- HTTP ---------- */
function send(res, status, body, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (origin) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' });
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const parts = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { req.pause(); reject(new HttpError(413, 'too-large')); return; } // stop reading at the limit
      parts.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(parts).toString('utf8')));
    req.on('error', () => reject(new HttpError(400, 'bad-request')));
  });
}

async function handleChat(req, res, id, t0) {
  const origin = req.headers.origin;
  const allowed = origin && cfg.allowedOrigins.has(origin) ? origin : null;
  const entry = { id, outcome: '', status: 0 };
  try {
    if (!allowed) throw new HttpError(403, 'origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600', Vary: 'Origin' });
      res.end();
      return Object.assign(entry, { status: 204, outcome: 'preflight' });
    }
    if (req.method !== 'POST') throw new HttpError(405, 'method');
    if (rateLimited(clientIp(req))) throw new HttpError(429, 'rate-limit');
    if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'content-type');
    if (Number(req.headers['content-length']) > MAX_BODY) throw new HttpError(413, 'too-large');
    let body;
    try { body = JSON.parse(await readBody(req)); } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(400, 'bad-json'); }
    const r = await pipeline.handle(body, t0 + cfg.deadlineMs);
    send(res, 200, r.body, allowed);
    Object.assign(entry, { status: 200, outcome: r.outcome, codes: r.codes, retrievalMs: r.retrievalMs, modelMs: r.modelMs, queueMs: r.queueMs, calls: r.calls, promptTokens: r.promptTokens, outputTokens: r.outputTokens });
  } catch (e) {
    const err = e instanceof HttpError ? e : new HttpError(503, 'error');
    if (!(e instanceof HttpError)) console.error(`[${id}]`, e && e.stack); // our own errors carry no visitor text
    if (err.status === 413) res.setHeader('Connection', 'close');
    send(res, err.status, { error: err.status === 503 ? 'unavailable' : err.outcome }, allowed);
    if (err.status === 413) res.on('finish', () => req.destroy());
    Object.assign(entry, { status: err.status, outcome: err.outcome });
  }
  return entry;
}

/* ---------- widget support: GET /config and the widget files (public, no visitor data) ---------- */
// what the widget shows, from config/suggested.json + config/texts.json: only chip labels leave the server
function widgetConfig() {
  const T = cfg.texts;
  return {
    v: 1,
    welcome: T.welcome,
    chips: cfg.chips.map((c) => ({ label: c.label })),
    privacy: { text: T.privacyNote, link: T.links.privacy },
    contact: T.links.contact,
    errors: T.errors
  };
}
const WIDGET_DIR = path.join(__dirname, '..', 'widget');
// widget.css is the stylesheet embedded in widget.js (between its css markers): one copy, two ways to load it
function widgetFile(name) {
  let js;
  try { js = fs.readFileSync(path.join(WIDGET_DIR, 'widget.js'), 'utf8'); } catch { return null; }
  if (name === 'widget.js') return { type: 'text/javascript; charset=utf-8', body: js };
  const m = js.match(/\/\* css-begin \*\/ `([^`]*)` \/\* css-end \*\//);
  return m ? { type: 'text/css; charset=utf-8', body: m[1] } : null;
}
function handleStatic(req, res, url) {
  const origin = req.headers.origin;
  // a browser sends no Origin on a same-origin GET; a cross-origin one must be an allowed site
  if (origin && !cfg.allowedOrigins.has(origin)) { send(res, 403, { error: 'origin' }); return { status: 403, outcome: 'origin' }; }
  const cors = origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
  if (url === '/config') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', ...cors });
    res.end(JSON.stringify(widgetConfig()));
    return { status: 200, outcome: 'config' };
  }
  const f = widgetFile(url.slice(1));
  if (!f) { send(res, 404, { error: 'not-found' }); return { status: 404, outcome: 'not-found' }; }
  res.writeHead(200, { 'Content-Type': f.type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', ...cors });
  res.end(f.body);
  return { status: 200, outcome: 'static' };
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  const id = crypto.randomBytes(4).toString('hex');
  res.setHeader('X-Request-Id', id); // ties a reply to its log line (the log has no visitor text)
  const url = (req.url || '').split('?')[0];
  let entry;
  if (url === '/healthz' && req.method === 'GET') {
    const reason = !state ? 'index' : Date.now() - ollamaOkAt > 60000 ? 'ollama' : null;
    res.writeHead(reason ? 503 : 200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    res.end(reason || 'ok');
    return; // not logged: polled by the load balancer
  } else if (url === '/chat') {
    entry = await handleChat(req, res, id, t0);
  } else if (req.method === 'GET' && ['/config', '/widget.js', '/widget.css'].includes(url)) {
    entry = { id, ...handleStatic(req, res, url) };
  } else {
    send(res, 404, { error: 'not-found' });
    entry = { id, status: 404, outcome: 'not-found' };
  }
  log({ ...entry, totalMs: Date.now() - t0 });
});
server.timeout = Math.max(30000, cfg.deadlineMs + 5000); // socket idle: longer than the longest request
server.headersTimeout = 10000;
server.requestTimeout = 15000;   // whole request body must arrive within 15 s
server.keepAliveTimeout = 5000;

/* ---------- start: index, warm-up, then listen ---------- */
(async () => {
  try { state = await buildState(); } catch (e) { console.error('Index problem: ' + e.message + '\nThe server did not start.'); process.exit(1); }
  const w0 = Date.now();
  try {
    await state.retriever.search('warm up', 1); // loads the embedding model
    await generate([{ role: 'user', content: 'Hi' }], undefined, { deadline: Date.now() + 120000, front: true, numPredict: 1 });
    day.count = 0; // the warm-up call is not a visitor's
    await pingOllama();
    log({ event: 'warm-up', ms: Date.now() - w0, chunks: state.chunks });
  } catch (e) {
    log({ event: 'warm-up-failed', reason: e.outcome || e.message }); // still listen: /healthz reports ollama until it answers
  }
  setInterval(pingOllama, 30000).unref();

  fs.watchFile(INDEX, { interval: 5000 }, async (cur, prev) => {
    if (cur.mtimeMs === prev.mtimeMs) return;
    try {
      state = await buildState();
      const cleared = cache.clear(); // any re-index can change an answer
      log({ event: 'index-reloaded', chunks: state.chunks, cacheCleared: cleared });
      warmChips('index-reload');
    } catch (e) { log({ event: 'index-reload-failed', reason: e.message }); }
  });

  server.listen(cfg.port, cfg.host, () => {
    const a = server.address();
    console.log(`listening on http://${a.address}:${a.port}`);
    warmChips('start'); // in the background: the server answers visitors meanwhile
  });
})();

const stop = () => { fs.unwatchFile(INDEX); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
