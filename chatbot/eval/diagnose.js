#!/usr/bin/env node
/* Diagnosis of refusals: replays questions through the real pipeline (api/pipeline.js, in-process, no HTTP server)
   and prints what the server never logs: the retrieval query, the top chunks with scores, the model's raw reply.
     node chatbot/eval/diagnose.js [--file questions.json] [--only A|B]
   A = each question as a fresh single-turn request; B = all in one conversation, history as the widget sends it
   (the visitor's own earlier turns, last 6). Output goes to this console only. Needs Ollama. */
'use strict';

process.env.ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS || 'http://localhost'; // required by loadConfig, unused here
const { loadConfig } = require('../lib/config');
const { createRetriever, embed, rrf, INDEX } = require('../lib/retrieve');
const { siteContext, sentencesOf, groundSentence, siteCheck } = require('../lib/checks');
const { normalize } = require('../lib/normalize');
const { createPipeline, sanitize } = require('../api/pipeline');
const fs = require('fs');

const ARGS = process.argv.slice(2);
const arg = (k) => (ARGS.includes(k) ? ARGS[ARGS.indexOf(k) + 1] : null);
const DEFAULT_QS = ['what is tata elaxi', 'tata elxsi', 'what is preventive maintenance', 'what is machine health', 'what is motor health check', 'what is Detects Motor Faults Before They Cause Downtime', 'what is continuous motor monitoring', 'who is prime minister of india'];
const QS = arg('--file') ? JSON.parse(fs.readFileSync(arg('--file'), 'utf8')) : DEFAULT_QS;
const ONLY = arg('--only');
// diagnosis only, to separate the two effects of history: 'retrieve-current' = retrieval uses the current question
// alone (the model still gets the history); 'no-model-history' = the model gets no history (retrieval as today)
const VARIANT = arg('--variant');
let currentMsg = '';
// chunks a human would pick for each question (by text), to see where they rank
const WANT = [
  [/elaxi|elxsi/i, /Tata Elxsi/],
  [/preventive/i, /preventive|predictive|maintenance/i],
  [/machine health/i, /health score|motor health/i],
  [/health check/i, /Free Motor Health Check|free health check/i],
  [/Detects Motor Faults/i, /Detects Motor Faults/i],
  [/continuous/i, /continuous(ly)? monitor/i]
];

const cfg = loadConfig();

// same as api/server.js buildState (copied: server.js starts listening when loaded)
async function buildState() {
  const retriever = await createRetriever(INDEX, { url: cfg.ollamaUrl, keepAlive: -1, timeoutMs: 30000 });
  const { chunks } = retriever;
  const counts = new Map();
  for (const c of chunks) {
    const page = c.url.split('#')[0];
    const m = counts.get(page) || new Map();
    m.set(c.title, (m.get(c.title) || 0) + 1);
    counts.set(page, m);
  }
  const pageTitles = new Map([...counts].map(([p, m]) => [p, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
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

// the model call the server makes (same options), recording every raw reply
const calls = [];
async function generate(messages, schema, { numPredict = cfg.numPredict } = {}) {
  const t0 = Date.now();
  if (VARIANT === 'no-model-history') messages = messages.filter((m, k) => m.role === 'system' || k >= messages.length - 1 || (m.role === 'user' && /^Your previous answer/.test(m.content)));
  const res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: cfg.llmModel, stream: false, keep_alive: -1, format: schema, messages, options: { temperature: 0, num_ctx: cfg.numCtx, num_predict: numPredict } })
  });
  const j = await res.json();
  const raw = (j.message && j.message.content) || '';
  calls.push({ raw, messages: messages.length });
  return { raw, ms: Date.now() - t0, queueMs: 0, aborted: false };
}

const heading = (c) => ((c.section && c.section.join(' › ')) || (c.text.match(/^#+ (.+)$/m) || [])[1] || c.text.slice(0, 50)).replace(/\s+/g, ' ');
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

(async () => {
  const st = await buildState();
  const { chunks, model } = st.retriever;
  const vectors = JSON.parse(fs.readFileSync(INDEX, 'utf8')).vectors;
  if (VARIANT === 'retrieve-current') { const s0 = st.retriever.search; st.retriever.search = (q, k) => s0(currentMsg, k); }
  const pipeline = createPipeline(cfg, () => st, generate, null); // no cache: every question reaches the model
  if (VARIANT) console.log(`VARIANT: ${VARIANT}`);
  console.log(`config: claims=${cfg.claims} early_exit=${cfg.earlyExit} topK=${cfg.topK} model=${cfg.llmModel}\n`);

  async function retrievalDetail(query, message) {
    const bmOrder = st.retriever.bm25(query).map((c) => chunks.indexOf(c));
    const qv = (await embed(model.name, model.query_prefix + normalize(query).trim(), { url: cfg.ollamaUrl, truncate: true })).embeddings[0];
    const cos = vectors.map((v) => dot(qv, v));
    const denseOrder = cos.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s).map((x) => x.i);
    const fused = rrf(bmOrder, denseOrder);
    const rrfScore = (i) => (bmOrder.includes(i) ? 1 / (61 + bmOrder.indexOf(i)) : 0) + 1 / (61 + denseOrder.indexOf(i));
    const line = (i, r) => `   ${String(r + 1).padStart(3)}. ${chunks[i].id.padEnd(34)} rrf ${rrfScore(i).toFixed(4)}  bm25#${bmOrder.includes(i) ? bmOrder.indexOf(i) + 1 : '-'}  dense#${denseOrder.indexOf(i) + 1} cos ${cos[i].toFixed(3)}  ${heading(chunks[i]).slice(0, 70)}`;
    const out = fused.slice(0, cfg.topK).map((i, r) => line(i, r));
    // where the chunks a human would want rank
    const want = WANT.find(([q]) => q.test(message));
    if (want) {
      const ids = chunks.map((c, i) => i).filter((i) => want[1].test(chunks[i].text)).sort((a, b) => fused.indexOf(a) - fused.indexOf(b)).slice(0, 3);
      out.push(`   relevant chunks by text /${want[1].source}/ (${chunks.filter((c) => want[1].test(c.text)).length} in index), best ranked:`);
      for (const i of ids) out.push(line(i, fused.indexOf(i)));
    }
    return out.join('\n');
  }

  async function ask(message, history, introShown) {
    const body = { message, history, page: '/', introShown };
    const req = sanitize(body);
    currentMsg = req.message;
    const query = VARIANT === 'retrieve-current' ? req.message : [req.message, ...req.userTurns].join(' ');
    calls.length = 0;
    const r = await pipeline.handle(body, Date.now() + 120000); // long deadline: diagnosis, not timing
    console.log(`Q: ${message}${req.userTurns.length ? `   [history: ${req.userTurns.length} user turns]` : ''}`);
    if (r.outcome && (r.outcome.startsWith('fast') || r.outcome.startsWith('chip'))) {
      console.log(`   no retrieval: outcome ${r.outcome}\n   reply: ${r.body.reply.slice(0, 160)}\n`);
      return r;
    }
    console.log(`   retrieval query: "${query.length > 160 ? query.slice(0, 157) + '...' : query}"`);
    console.log(await retrievalDetail(query, message));
    const blocks = ARGS.includes('--sentences') ? await st.retriever.search(VARIANT === 'retrieve-current' ? req.message : query, cfg.topK) : null;
    calls.forEach((c, k) => {
      let o = null;
      try { o = JSON.parse(c.raw); } catch { /* shown raw */ }
      // --sentences: every sentence of an answer with the grounding verdict the pipeline uses (check 8)
      if (blocks && o && o.answer) {
        console.log(`   model call ${k + 1} full answer: ${JSON.stringify(o.answer)}`);
        for (const x of sentencesOf(o.answer)) {
          const g = groundSentence(x, blocks);
          console.log(`      [${g === 'flagged' && siteCheck(x, st.site) ? 'FLAGGED (not in chunks, not on site)' : g}] ${x}`);
        }
      }
      console.log(`   model call ${k + 1}: ${o ? `status=${o.status} answer=${JSON.stringify(o.answer || '').slice(0, 200)} sources=${JSON.stringify(o.sources)}` : 'raw ' + c.raw.slice(0, 200)}`);
    });
    console.log(`   outcome: ${r.outcome}${r.codes && r.codes.length ? ' codes ' + r.codes.join(',') : ''}  -> "${r.body.reply.slice(0, 140)}"\n`);
    return r;
  }

  const results = { A: [], B: [] };
  if (ONLY !== 'B') {
    console.log('==================== A: each question alone ====================\n');
    for (const q of QS) results.A.push((await ask(q, [], true)).outcome);
  }
  if (ONLY !== 'A') {
    console.log('==================== B: one conversation ====================\n');
    const history = [];
    for (const [k, q] of QS.entries()) {
      results.B.push((await ask(q, history.slice(-6), k > 0)).outcome);
      history.push({ role: 'user', text: q }); // the widget sends the visitor's own turns only
    }
  }
  console.log('==================== summary ====================');
  QS.forEach((q, i) => console.log(`${q.padEnd(58)} A: ${String(results.A[i] || '-').padEnd(22)} B: ${results.B[i] || '-'}`));
})().catch((e) => { console.error(e); process.exit(1); });
