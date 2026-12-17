#!/usr/bin/env node
/* Chips + verified-answer cache test (API.md 3.8), through the API, with the default CACHE_TYPED=0:
   1. start the server, wait for the chip warm-up (config/suggested.json), report its time and result;
   2. click every chip twice (send its label): question chips must come from the cache, reply chips are server-written;
   3. a typed question asked twice is NOT cached (CACHE_TYPED=0); a chip label with an earlier user turn is not a chip;
   4. index reload (only the modification time of data/index.json changes): cache cleared, chips warmed again and hit.
     node chatbot/eval/cache-test.js        (needs Ollama) */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { INDEX } = require('../lib/retrieve');

const ORIGIN = 'http://localhost:8080';
const CHIPS = require('../config/suggested.json').chips;
const TYPED = 'What faults can it detect?';

function post(base, message, history = []) {
  const data = Buffer.from(JSON.stringify({ message, history, page: '/', timeZone: 'Asia/Kolkata', introShown: true }));
  const u = new URL('/chat', base);
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const req = http.request({ hostname: u.hostname, port: u.port, path: '/chat', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, Origin: ORIGIN } }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => resolve({ status: res.statusCode, ms: Number(process.hrtime.bigint() - t0) / 1e6, id: res.headers['x-request-id'], body: s }));
    });
    req.on('error', (e) => resolve({ status: 'error ' + e.code, ms: 0, body: '' }));
    req.end(data);
  });
}

(async () => {
  let failed = 0;
  const check = (ok, what) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); };
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'api', 'server.js')], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', ALLOWED_ORIGINS: ORIGIN, RATE_LIMIT_PER_IP: '100000', CACHE_TYPED: '0' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let out = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { out += c; });
  const lines = () => out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  const waitFor = async (pred, ms) => { for (let i = 0; i < ms / 200; i++) { const l = lines().filter(pred); if (l.length) return l[l.length - 1]; await new Promise((r) => setTimeout(r, 200)); } return null; };
  const ask = async (q, history) => {
    const r = await post(base, q, history);
    const l = await waitFor((x) => x.id === r.id, 3000) || {};
    return { ...r, outcome: l.outcome };
  };

  const t0 = Date.now();
  const base = await new Promise((resolve, reject) => {
    const iv = setInterval(() => { const m = out.match(/listening on (http:\/\/\S+)/); if (m) { clearInterval(iv); resolve(m[1]); } }, 50);
    child.on('exit', (c) => reject(new Error('server exited ' + c + '\n' + out)));
  });
  console.log(`server listening after ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  const warm = await waitFor((l) => l.event === 'warm-chips', 300000);
  console.log(`warm-up (start): ${(warm.ms / 1000).toFixed(1)} s, ${warm.passed}/${warm.of} chips passed${warm.failed.length ? '; failed: ' + warm.failed.map((f) => `${f.chip} (${f.outcome})`).join(', ') : ''}`);
  const failedChips = new Set(warm.failed.map((f) => f.chip));

  console.log('\nchip | 1st: outcome, ms | 2nd: outcome, ms');
  const hit = [];
  for (const c of CHIPS) {
    const a = await ask(c.label);
    const b = await ask(c.label);
    console.log(`${c.label} | ${a.status} ${a.outcome}, ${a.ms.toFixed(1)} | ${b.status} ${b.outcome}, ${b.ms.toFixed(1)}`);
    hit.push(a.ms, b.ms);
    const want = c.question ? 'cache:chip' : c.reply ? 'chip:reply' : 'chip:chunk';
    if (!failedChips.has(c.label)) check(a.outcome === want && b.outcome === want && a.body === b.body && a.ms < 100 && b.ms < 100, `"${c.label}": ${want} both times, same reply, under 100 ms`);
  }
  console.log(`chip latency: avg ${(hit.reduce((x, y) => x + y, 0) / hit.length).toFixed(1)} ms, max ${Math.max(...hit).toFixed(1)} ms (end to end over localhost)`);

  const t1 = await ask(TYPED);
  const t2 = await ask(TYPED);
  check(t1.outcome !== 'cache' && t2.outcome !== 'cache', `typed "${TYPED}" twice, not cached with CACHE_TYPED=0: ${t1.outcome} ${(t1.ms / 1000).toFixed(1)} s, ${t2.outcome} ${(t2.ms / 1000).toFixed(1)} s`);
  try { const j = JSON.parse(t1.body); console.log(`   reply: ${j.reply}\n   links: ${j.links.map((l) => `${l.label} <${l.href}>`).join(', ')}`); } catch (e) { /* */ }
  const f = await ask(CHIPS[0].label, [{ role: 'user', text: 'We run a cement plant.' }]);
  check(!/^(cache|chip)/.test(f.outcome || ''), `chip label after an earlier user turn is a normal question (${f.outcome})`);

  const now = new Date();
  fs.utimesSync(INDEX, now, now); // index reload with unchanged content
  const rel = await waitFor((l) => l.event === 'index-reloaded', 20000);
  check(!!rel, `index reload logged, cache cleared (${rel ? rel.cacheCleared : '?'} entries)`);
  const warm2 = await waitFor((l) => l.event === 'warm-chips' && l.reason === 'index-reload', 300000);
  check(!!warm2, `re-warmed after reload: ${warm2 ? `${(warm2.ms / 1000).toFixed(1)} s, ${warm2.passed}/${warm2.of} passed` : 'no'}`);
  for (const c of CHIPS.filter((x) => !failedChips.has(x.label))) { const r = await ask(c.label); check(/^(cache:chip|chip:)/.test(r.outcome), `after reload "${c.label}": ${r.outcome} (${r.ms.toFixed(1)} ms)`); }

  child.kill('SIGTERM');
  check(![TYPED, 'We run a cement plant.'].some((m) => out.includes(m)), 'no visitor text in the server log (chip text is ours and is logged by design)');
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
