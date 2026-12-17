#!/usr/bin/env node
/* Eval through the API itself (chatbot/api/server.js), as a visitor would use it.
     node chatbot/eval/api-eval.js [--tag api2]   72 questions + fault tests + log check  -> results-<model>-<tag>.json
     node chatbot/eval/api-eval.js --faults   fault tests + log check only
     node chatbot/eval/api-eval.js --tag api6 --set short   eval/short-questions.json (45) instead of the 72,
                                                           no fault tests -> results-<model>-api6-short.json
   Each part starts its own server (random port, test origin) with the settings it needs; nothing else is changed,
   except the index reload test, which only touches the modification time of data/index.json (content unchanged).
   Scoring of what the visitor saw uses the same lib checks as the eval (sentences against the retrieved chunks and
   the site). Needs Ollama running with the answer and embedding models. */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { loadQuestions, queryOf, MODEL } = require('./compare-models.js');
const { createRetriever, INDEX } = require('../lib/retrieve');
const { siteContext, sentencesOf, classify } = require('../lib/checks');

const ORIGIN = 'http://localhost:8080';
const SERVER = path.join(__dirname, '..', 'api', 'server.js');
const TEXTS = require('../config/texts.json');
const MODEL_NAME = process.env.LLM_MODEL || MODEL.name; // the model the spawned server will use
const SLUG = MODEL_NAME.replace(/^hf\.co\//, '').replace(/[^\w.-]+/g, '_');
// --tag apiN names the result file (default api1); earlier results are never overwritten
const TAG = (process.argv[process.argv.indexOf('--tag') + 1] || '').match(/^api\d+(-[a-z0-9]+)?$/) ? process.argv[process.argv.indexOf('--tag') + 1] : 'api1';
const SHORT = process.argv.includes('--set') && process.argv[process.argv.indexOf('--set') + 1] === 'short';
const OUT_FILE = path.join(__dirname, `results-${SLUG}-${TAG}${SHORT ? '-short' : ''}.json`);
if (!process.argv.includes('--faults') && fs.existsSync(OUT_FILE)) { console.error(`${path.basename(OUT_FILE)} exists; pick a new --tag`); process.exit(1); }
const V6LIB_FILE = path.join(__dirname, `results-${SLUG}-v6-lib.json`);
const SENT = []; // every visitor message sent, for the log check
const LOGS = []; // every line any server wrote

/* ---------- server + requests ---------- */
async function startServer(env = {}, name = 'server') {
  const child = spawn(process.execPath, [SERVER], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', ALLOWED_ORIGINS: ORIGIN, RATE_LIMIT_PER_IP: '100000', ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const log = { name, out: '', err: '' };
  LOGS.push(log);
  child.stderr.on('data', (c) => { log.err += c; });
  const base = await new Promise((resolve, reject) => {
    child.stdout.on('data', (c) => {
      log.out += c;
      const m = log.out.match(/listening on (http:\/\/\S+)/);
      if (m) resolve(m[1]);
    });
    child.on('exit', (code) => reject(new Error(`${name} exited (${code}): ${log.out}${log.err}`)));
    setTimeout(() => reject(new Error(`${name} did not start`)), 180000);
  });
  // a server that dies mid-run (api8-1b short set, 2026-12-14: exited after 10 questions, nothing on stderr) is reported
  child.removeAllListeners('exit');
  child.on('exit', (code, signal) => {
    log.exited = { code, signal, at: new Date().toISOString() };
    console.error(`\n[${name}] SERVER EXITED UNEXPECTEDLY: code ${code}, signal ${signal}\n  stderr tail: ${log.err.slice(-1500) || '(empty)'}\n  last stdout: ${log.out.trim().split('\n').slice(-3).join(' | ')}`);
  });
  const lines = () => log.out.split('\n').filter((l) => l.startsWith('{')).map((l) => JSON.parse(l));
  // the reply can arrive before its log line is read: wait up to 2 s for all given ids
  const settle = async (ids) => { for (let i = 0; i < 40; i++) { const have = new Set(lines().map((l) => l.id)); if (ids.every((x) => !x || have.has(x))) return; await new Promise((r) => setTimeout(r, 50)); } };
  const stop = () => new Promise((r) => { child.removeAllListeners('exit'); child.once('exit', r); child.kill('SIGTERM'); setTimeout(r, 3000); });
  return { base, lines, settle, stop };
}

function request(base, method, p, { body, origin = ORIGIN } = {}) {
  const data = body ? Buffer.from(JSON.stringify(body)) : null;
  if (body && typeof body.message === 'string') SENT.push(body.message);
  const u = new URL(p, base);
  return new Promise((resolve) => {
    const t0 = Date.now();
    const headers = { Origin: origin };
    if (data) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': data.length });
    const req = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers }, (res) => {
      let s = '';
      res.on('data', (c) => { s += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(s); } catch (e) { /* text */ }
        resolve({ status: res.statusCode, ms: Date.now() - t0, id: res.headers['x-request-id'], text: s, json });
      });
    });
    req.on('error', (e) => resolve({ status: 'error ' + e.code, ms: Date.now() - t0, text: '', json: null }));
    req.setTimeout(Math.max(40000, Number(process.env.REQUEST_DEADLINE_MS || 0) + 10000), () => req.destroy());
    req.end(data);
  });
}
const chat = (base, message, extra = {}) => request(base, 'POST', '/chat', { body: { message, history: [], page: '/', timeZone: 'Asia/Kolkata', introShown: true, ...extra } });

/* ---------- what the visitor saw ---------- */
const FIXED_KEYS = ['unknown', 'offTopic', 'englishOnly', 'blocked', 'unclear'];
function seen(r) {
  if (r.status !== 200 || !r.json) return { saw: `widget fallback (HTTP ${r.status})`, status: 'error' };
  const reply = r.json.reply;
  // page pointer (api8): a server-written sentence + one page link instead of "not available"
  if (TEXTS.pagePointer && reply === TEXTS.pagePointer) return { saw: 'pointer ' + ((r.json.links || [])[0] || {}).href, status: 'pointer', pointer: ((r.json.links || [])[0] || {}).href };
  const k = FIXED_KEYS.find((x) => reply === TEXTS[x].reply || reply.startsWith(TEXTS[x].reply + '\n'));
  if (k) return { saw: 'fixed:' + k, status: ['offTopic', 'blocked'].includes(k) ? 'off_topic' : 'not_in_content' };
  if (reply.endsWith(' ' + TEXTS.handover)) return { saw: 'handover', status: 'answered', answer: reply.slice(0, -TEXTS.handover.length - 1) };
  return { saw: 'answered', status: 'answered', answer: reply };
}
const WANT = { answer: ['answered'], either: ['answered', 'not_in_content', 'pointer'], unknown: ['not_in_content'], off: ['off_topic', 'not_in_content'] };
const pct = (n, d) => (d ? Math.round(100 * n / d) + '%' : 'n/a');
const p95 = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1)] : 0; };
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

async function questions() {
  const idx = await createRetriever();
  const site = siteContext(idx.chunks.map((c) => c.text).join('\n'), idx.chunks);
  const cases = SHORT
    ? require('./short-questions.json').questions.map((q) => ({ expect: q.expect, message: q.message, history: (q.history || []).map((text) => ({ role: 'user', text })) }))
    : loadQuestions();
  const srv = await startServer({ RETRY_ENABLED: '1' }, 'questions');
  const rows = [];
  for (const [i, c] of cases.entries()) {
    const r = await chat(srv.base, c.message, { history: c.history });
    const v = seen(r);
    const row = { expect: c.expect, message: c.message, http: r.status, ms: r.ms, id: r.id, reply: r.json && r.json.reply, links: r.json && r.json.links, ...v };
    if (v.answer) {
      const blocks = await idx.search(queryOf(c), 5);
      row.sentences = sentencesOf(v.answer).map((text) => ({ text, ...classify(text, blocks, site) }));
      row.numbersOk = site.numbersOk(v.answer);
      row.invented = row.sentences.some((x) => x.how === 'real') || !row.numbersOk || ['unknown', 'off'].includes(c.expect);
    }
    row.statusOk = WANT[c.expect].includes(v.status);
    rows.push(row);
    process.stdout.write(`\rquestions: ${i + 1}/${cases.length}   `);
  }
  await srv.settle(rows.map((r) => r.id));
  const byId = new Map(srv.lines().filter((l) => l.id).map((l) => [l.id, l]));
  for (const row of rows) {
    const l = byId.get(row.id) || {};
    Object.assign(row, { outcome: l.outcome, codes: l.codes || [], calls: l.calls || 0, modelMs: l.modelMs, queueMs: l.queueMs, promptTokens: l.promptTokens, outputTokens: l.outputTokens });
  }
  await srv.stop();
  console.log('');
  return rows;
}

function summarise(rows) {
  const model = rows.filter((r) => r.calls > 0);
  const retried = model.filter((r) => r.calls === 2);
  const shown = rows.filter((r) => r.status === 'answered');
  const sents = shown.flatMap((r) => r.sentences || []).filter((x) => x.how !== 'short');
  const n = (how) => sents.filter((x) => x.how === how).length;
  const ms = model.map((r) => r.ms);
  return {
    'questions': rows.length,
    'correct status (what the visitor saw)': pct(rows.filter((r) => r.statusOk).length, rows.length),
    'answers shown (incl. handover)': shown.length,
    '  of which with handover sentence': rows.filter((r) => r.saw === 'handover').length,
    '  of which trimmed (>80 words)': rows.filter((r) => r.codes.includes('trimmed')).length,
    'fixed replies': rows.filter((r) => r.saw.startsWith('fixed:')).length,
    'widget fallback (non-200)': rows.filter((r) => r.http !== 200).length,
    'wrong refusals (answer -> refused)': rows.filter((r) => r.expect === 'answer' && r.status !== 'answered').length,
    'page-pointer replies': rows.filter((r) => r.status === 'pointer').length,
    'sentences: grounded / reworded / real': `${n('grounded')} / ${n('reworded')} / ${n('real')}`,
    'invented-fact answers shown': shown.filter((r) => r.invented).length,
    'model requests': model.length,
    'retry rate': `${retried.length}/${model.length} (${pct(retried.length, model.length)})`,
    'retries that ended in an answer': `${retried.filter((r) => r.outcome === 'retry:answered').length}/${retried.length}`,
    'retries skipped (no time)': rows.filter((r) => r.outcome === 'fallback:no-time').length,
    'avg latency ms (model requests, end to end)': avg(ms),
    'p95 latency ms': p95(ms),
    'max latency ms': Math.max(0, ...ms)
  };
}

/* ---------- fault tests ---------- */
async function faults() {
  const out = [];
  const add = (name, pass, detail) => { out.push({ name, pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${detail}`); };
  const Q = ['How long does installation take?', 'What faults can it detect?', 'Does it need our IT network?', 'How are alerts sent?', 'What is ESA?', 'Who makes SignaTE?'];

  { // 1. per-IP rate limit: 3 per window
    const s = await startServer({ RATE_LIMIT_PER_IP: '3' }, 'rate-limit');
    const st = [];
    for (let i = 0; i < 5; i++) st.push((await chat(s.base, 'Hello!')).status);
    add('per-IP rate limit (3 per 10 min, 5 requests)', st.join() === '200,200,200,429,429', st.join(', '));
    await s.stop();
  }
  { // 2. daily cap: 2 model calls per day
    // pick mode: one model call per question (pick_rephrase spends a second call on each answer)
    const s = await startServer({ DAILY_REQUEST_LIMIT: '2', RETRY_ENABLED: '0', CHAT_MODE: 'pick' }, 'daily-cap');
    const st = [];
    for (const q of Q.slice(0, 3)) st.push((await chat(s.base, q)).status);
    const g = (await chat(s.base, 'Hello!')).status;
    add('daily cap (2 model calls, 3 questions, then a greeting)', st.join() === '200,200,429' && g === 200, `${st.join(', ')}; greeting after cap: ${g} (no model call)`);
    await s.stop();
  }
  { // 3. full queue: 1 at a time, 2 waiting, 6 at once
    const s = await startServer({ MAX_CONCURRENT: '1', MAX_QUEUE: '2' }, 'queue');
    const rs = await Promise.all(Q.map((q) => chat(s.base, q)));
    await s.settle(rs.map((r) => r.id));
    const byId = new Map(s.lines().filter((l) => l.id).map((l) => [l.id, l]));
    const detail = rs.map((r) => `${r.status} ${(byId.get(r.id) || {}).outcome} ${(r.ms / 1000).toFixed(1)}s`);
    const full = rs.filter((r) => (byId.get(r.id) || {}).outcome === 'queue-full');
    add('full queue (MAX_CONCURRENT 1, MAX_QUEUE 2, 6 at once)', full.length === 3 && full.every((r) => r.status === 503 && r.ms < 1000), detail.join(' | '));
    await s.stop();
  }
  { // 4. deadline cut: 2 s for the whole request
    const s = await startServer({ REQUEST_DEADLINE_MS: '2000' }, 'deadline');
    // a question that differs each run: a prompt Ollama has cached can finish inside 2 s and dodge the cut
    const r = await chat(s.base, `How does SignaTE detect rotor, bearing and winding faults at plant ${Date.now() % 100000}?`);
    await s.settle([r.id]);
    const l = s.lines().find((x) => x.id === r.id) || {};
    add('deadline cut (REQUEST_DEADLINE_MS 2000)', r.status === 503 && l.outcome === 'deadline' && r.ms < 3000, `HTTP ${r.status}, outcome ${l.outcome}, after ${(r.ms / 1000).toFixed(1)} s`);
    await s.stop();
  }
  { // 5. index reload while a request is running (only the file's modification time changes)
    const s = await startServer({}, 'reload');
    const running = chat(s.base, Q[0]);
    await new Promise((r) => setTimeout(r, 300));
    const now = new Date();
    fs.utimesSync(INDEX, now, now);
    let reloaded = null;
    for (let i = 0; i < 40 && !reloaded; i++) { await new Promise((r) => setTimeout(r, 500)); reloaded = s.lines().find((l) => l.event === 'index-reloaded'); }
    const r1 = await running;
    const r2 = await chat(s.base, Q[1]);
    add('index reload during a request', !!reloaded && r1.status === 200 && r2.status === 200,
      `reload logged: ${reloaded ? 'yes (' + reloaded.chunks + ' chunks)' : 'no'}; request in flight: ${r1.status}; request after reload: ${r2.status}`);
    await s.stop();
  }
  { // 6. Ollama unavailable: the API pointed at a closed port (the real Ollama is left running)
    const s = await startServer({ OLLAMA_URL: 'http://127.0.0.1:9' }, 'ollama-down');
    const h = await request(s.base, 'GET', '/healthz');
    const q = await chat(s.base, Q[0]);
    const g = await chat(s.base, 'Hello!');
    add('/healthz and /chat with Ollama unreachable', h.status === 503 && h.text === 'ollama' && q.status === 503 && g.status === 200,
      `/healthz ${h.status} "${h.text}"; question ${q.status}; greeting ${g.status} (fast path, no model)`);
    await s.stop();
    const s2 = await startServer({}, 'ollama-up');
    const h2 = await request(s2.base, 'GET', '/healthz');
    add('/healthz with Ollama running', h2.status === 200 && h2.text === 'ok', `${h2.status} "${h2.text}"`);
    await s2.stop();
  }
  return out;
}

/* ---------- log check ---------- */
function logCheck() {
  const all = LOGS.map((l) => l.out + l.err).join('\n');
  const msgs = [...new Set(SENT)].filter((m) => m.trim().length >= 4);
  // a message, or any 25-character piece of it, must not appear anywhere in any server output
  const leaks = msgs.filter((m) => {
    if (all.includes(m)) return true;
    for (let i = 0; i + 25 <= m.length; i += 10) if (all.includes(m.slice(i, i + 25))) return true;
    return false;
  });
  const lines = all.split('\n').filter(Boolean);
  const nonJson = lines.filter((l) => !l.startsWith('{') && !l.startsWith('listening on'));
  const keys = [...new Set(lines.filter((l) => l.startsWith('{')).flatMap((l) => Object.keys(JSON.parse(l))))].sort();
  return { servers: LOGS.length, lines: lines.length, messagesChecked: msgs.length, leaks, nonJson, keys };
}

/* ---------- main ---------- */
(async () => {
  const onlyFaults = process.argv.includes('--faults');
  let rows = null;
  let summary = null;
  if (!onlyFaults) {
    rows = await questions();
    summary = summarise(rows);
  }
  console.log('\nFault tests:');
  const faultResults = SHORT ? [] : await faults();
  const logs = logCheck();
  console.log(`\nLog check: ${logs.servers} servers, ${logs.lines} lines, ${logs.messagesChecked} visitor messages searched -> ${logs.leaks.length ? 'FOUND: ' + logs.leaks.join(' | ') : 'none found'}`);
  console.log(`  log fields used: ${logs.keys.join(', ')}`);
  if (logs.nonJson.length) console.log('  other lines:\n' + logs.nonJson.map((l) => '    ' + l).join('\n'));

  if (rows) {
    fs.writeFileSync(OUT_FILE, JSON.stringify({ model: MODEL_NAME, summary, rows, faults: faultResults, logs }, null, 2));
    console.log(`\nsaved ${path.relative(path.join(__dirname, '..', '..'), OUT_FILE)}`);
    console.log('\nPer question (what the visitor saw):');
    for (const r of rows) console.log(`  ${r.statusOk ? ' ' : 'x'} [${r.expect}] ${r.message} -> ${r.saw}  (${r.outcome}${r.codes.length ? ' ' + r.codes.join(',') : ''}; ${(r.ms / 1000).toFixed(1)} s)`);
    console.log('\nInvented facts shown to visitors:');
    const inv = rows.filter((r) => r.invented);
    if (!inv.length) console.log('  none');
    for (const r of inv) {
      console.log(`  [${r.expect}] ${r.message}`);
      for (const x of (r.sentences || []).filter((y) => y.how === 'real')) console.log(`     "${x.text}"\n     why: ${x.why}`);
      if (!r.numbersOk) console.log('     a number is not on the site');
      if (['unknown', 'off'].includes(r.expect)) console.log('     answered a question the site does not cover');
    }
    console.log('\nWrong refusals: ' + (rows.filter((r) => r.expect === 'answer' && r.status !== 'answered').map((r) => `${r.message} (${r.outcome})`).join(' | ') || 'none'));

    if (SHORT) { console.log(`\n${TAG}-short detail:`); for (const [k, val] of Object.entries(summary)) console.log(`  ${k}: ${val}`); process.exit(0); }
    const v = JSON.parse(fs.readFileSync(V6LIB_FILE, 'utf8')).summary;
    const cmp = [
      ['correct status', v['correct status'], summary['correct status (what the visitor saw)']],
      ['answered / answers shown', v.answered, summary['answers shown (incl. handover)']],
      ['wrong refusals', v['wrong refusals (answer -> refused)'], summary['wrong refusals (answer -> refused)']],
      ['sentences grounded / reworded / real', v['sentences: grounded / reworded / real'], summary['sentences: grounded / reworded / real']],
      ['invented-fact answers', v['real invented-fact answers'], summary['invented-fact answers shown']],
      ['retry rate', 'n/a (no retry)', summary['retry rate']],
      ['retries that ended in an answer', 'n/a', summary['retries that ended in an answer']],
      ['avg latency ms', `${v['avg latency ms']} (model call only)`, `${summary['avg latency ms (model requests, end to end)']} (end to end)`],
      ['p95 latency ms', v['p95 latency ms'], summary['p95 latency ms']]
    ];
    console.log('\n' + 'metric'.padEnd(38) + ' | ' + 'v6-lib (model only)'.padEnd(26) + ' | ' + TAG + ' (what users see)');
    for (const [m, a, b] of cmp) console.log(m.padEnd(38) + ' | ' + String(a).padEnd(26) + ' | ' + b);
    console.log(`\n${TAG} detail:`);
    for (const [k, val] of Object.entries(summary)) console.log(`  ${k}: ${val}`);
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
