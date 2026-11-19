#!/usr/bin/env node
/* SignaTE chat API. No dependencies; needs Node 20.6 or later.
     node --env-file=chat-server/.env chat-server/server.js
   POST /api/chat  { message, history: [{role, text}], page }  ->  { reply, links }
   GET  /healthz   -> ok
   Settings come from environment variables; see chat-server/.env.example. */
'use strict';

const http = require('http');
const { reply, createClient } = require('./chat');

const env = process.env;
const PORT = Number(env.PORT || 8797);
const HOST = env.HOST || '127.0.0.1';                               // only Caddy on the same machine can reach it
const ALLOWED_ORIGINS = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const PER_IP_LIMIT = Number(env.RATE_LIMIT_PER_IP || 20);           // requests per IP per window
const PER_IP_WINDOW_MS = Number(env.RATE_LIMIT_WINDOW_MIN || 10) * 60000;
const DAILY_LIMIT = Number(env.DAILY_REQUEST_LIMIT || 3000);        // hard cap on OpenAI spend per day
const TRUST_PROXY = env.TRUST_PROXY === '1';                        // set when behind nginx / a load balancer
const VERIFY = env.VERIFY_ANSWERS !== '0';                          // second fact-check call; keep on in production
const LOG_REJECTIONS = env.LOG_REJECTIONS === '1';                  // logs rejected model answers (no visitor text)

if (!ALLOWED_ORIGINS.length) {
  console.error('ALLOWED_ORIGINS is not set. Example: ALLOWED_ORIGINS=https://www.example.com,https://example.com');
  process.exit(1);
}

const client = createClient({ apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || 'gpt-4.1-mini', verifyModel: env.OPENAI_VERIFY_MODEL || 'gpt-4.1' });

/* ───────── rate limiting (in memory; one process) ───────── */
const hits = new Map();
let day = new Date().toISOString().slice(0, 10);
let dayCount = 0;

function allowed(ip) {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) { day = today; dayCount = 0; }
  if (dayCount >= DAILY_LIMIT) return 'daily';
  const list = (hits.get(ip) || []).filter((t) => now - t < PER_IP_WINDOW_MS);
  if (list.length >= PER_IP_LIMIT) { hits.set(ip, list); return 'ip'; }
  list.push(now);
  hits.set(ip, list);
  dayCount++;
  return null;
}
setInterval(() => {
  const now = Date.now();
  for (const [ip, list] of hits) if (!list.some((t) => now - t < PER_IP_WINDOW_MS)) hits.delete(ip);
}, 60000).unref();

function clientIp(req) {
  if (TRUST_PROXY && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

/* ───────── HTTP ───────── */
function send(res, status, body, origin) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin' };
  if (origin) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
  res.writeHead(status, headers).end(body === null ? '' : JSON.stringify(body));
}

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = (req.url || '').split('?')[0];
  if (req.method === 'GET' && url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }).end('ok'); return; }
  if (url !== '/api/chat') { send(res, 404, { error: 'not found' }); return; }

  const origin = String(req.headers.origin || '').replace(/\/$/, '');
  if (!ALLOWED_ORIGINS.includes(origin)) { send(res, 403, { error: 'origin not allowed' }); return; }
  if (req.method === 'OPTIONS') { send(res, 204, null, origin); return; }
  if (req.method !== 'POST') { send(res, 405, { error: 'method not allowed' }, origin); return; }
  if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) { send(res, 415, { error: 'json only' }, origin); return; }

  const limited = allowed(clientIp(req));
  if (limited) { send(res, 429, { error: 'rate limited' }, origin); return; }

  let input;
  try { input = JSON.parse(await readBody(req, 16 * 1024)); } catch (e) { send(res, 400, { error: 'bad request' }, origin); return; }
  if (!input || typeof input !== 'object') { send(res, 400, { error: 'bad request' }, origin); return; }

  try {
    const out = await reply(client, input, {
      verify: VERIFY,
      log: (kind, answer, problems) => {
        // never logs the visitor's message; rejected model answers are site content only
        console.warn(`[chat] rejected: ${kind}` + (LOG_REJECTIONS && answer ? ` | ${answer}` + (problems ? ` | ${JSON.stringify(problems)}` : '') : ''));
      }
    });
    send(res, 200, { reply: out.reply, links: out.links }, origin);
  } catch (e) {
    console.error('[chat] error:', e.message);
    send(res, 502, { error: 'unavailable' }, origin); // browser falls back to its built-in answers
  }
});

server.requestTimeout = 60000;
server.listen(PORT, HOST, () => console.log(`SignaTE chat API on ${HOST}:${PORT} (model ${env.OPENAI_MODEL || 'gpt-4.1-mini'}, fact check ${VERIFY ? env.OPENAI_VERIFY_MODEL || 'gpt-4.1' : 'off'})`));
