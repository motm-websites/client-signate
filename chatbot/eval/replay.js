#!/usr/bin/env node
/* Replays one conversation through a fresh API server, history sent as the widget sends it, and prints each answer
   with the server's outcome and codes (from its log; the log never has visitor text).
     CHAT_MODE=pick_rephrase node chatbot/eval/replay.js            the built-in conversation
     node chatbot/eval/replay.js "first message" "second message"   any other */
'use strict';
const path = require('path');
const { spawn } = require('child_process');

const ORIGIN = 'http://localhost:8080';
const MESSAGES = process.argv.length > 2 ? process.argv.slice(2) : [
  'what is preventive maintenance', 'what is motor maintenance', 'Traditional Motor Maintenance Methods',
  'explain Motor Maintenance Methods', 'what are methods for motor maintenance', 'what is Chemicals & Petrochemicals ROI Calculator'];

(async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'api', 'server.js')], { env: { ...process.env, HOST: '127.0.0.1', PORT: '0', ALLOWED_ORIGINS: ORIGIN } });
  let out = '';
  child.stderr.on('data', (c) => { out += c; });
  const base = await new Promise((resolve, reject) => {
    child.stdout.on('data', (c) => { out += c; const m = out.match(/listening on (http:\/\/\S+)/); if (m) resolve(m[1]); });
    child.on('exit', (code) => reject(new Error(`server exited (${code}):\n${out}`)));
  });
  const history = [];
  for (const [i, message] of MESSAGES.entries()) {
    const t0 = Date.now();
    const res = await fetch(base + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN }, body: JSON.stringify({ message, history: history.slice(-6), page: '/', introShown: true }) });
    const j = await res.json();
    await new Promise((r) => setTimeout(r, 200));
    const log = out.trim().split('\n').filter((l) => l.startsWith('{') && l.includes('"outcome"')).pop();
    const l = log ? JSON.parse(log) : {};
    console.log(`\n${i + 1}. ${message}\n   ${String(j.reply).replace(/\n/g, ' / ')}\n   links: ${(j.links || []).map((x) => `${x.label} <${x.href}>`).join(', ') || '-'}\n   [${res.status}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ${l.outcome}${(l.codes || []).length ? ' ' + l.codes.join(',') : ''}, calls ${l.calls || 0}]`);
    history.push({ role: 'user', text: message }, { role: 'assistant', text: String(j.reply) });
  }
  child.kill('SIGTERM');
})().catch((e) => { console.error(e.message); process.exit(1); });
