#!/usr/bin/env node
/* Retrieval-only test on the labelled questions.
     node chatbot/eval/retrieval-test.js            new index (chatbot/data/index.json): BM25, arctic, hybrid at top 4/5/6,
                                                    plus real Granite prompt size for top 5 on 3 sample questions
     node chatbot/eval/retrieval-test.js --legacy   old comparison of 3 embedding models on knowledge.json blocks
   Labels come from compare-models.js. Writes retrieval-results-index.json (or retrieval-results.json with --legacy).
   Needs Ollama with snowflake-arctic-embed2 (and Granite for the prompt-size check). */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const { RAW_BLOCKS, NEEDLES, loadQuestions, queryOf, retrieve } = require('./compare-models.js');

const EMBED = 'http://localhost:11434/api/embed';
const TOP_K = 4;
const RRF_K = 60;
const FUTURE_CHUNKS = 4000;

// prefixes as documented on each model card; Ollama adds none itself
const MODELS = [
  { name: 'nomic-embed-text', ctx: 2048, query: 'search_query: ', doc: 'search_document: ' },
  { name: 'qwen3-embedding:0.6b', ctx: 8192, query: 'Instruct: Given a web search query, retrieve relevant passages that answer the query\nQuery:', doc: '' },
  { name: 'snowflake-arctic-embed2', ctx: 8192, query: 'query: ', doc: '' }
];
// the six questions retrieval kept missing
const WATCH = ['Who makes SignaTE?', 'What is SignaTE?', 'How long does installation take?', 'How is the steel ROI calculator worked out?', 'What white papers do you have?', 'Will it work at a desert site where it gets to 70°C?'];

async function embed(model, input, truncate = true) {
  const res = await fetch(EMBED, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: model.name, input, truncate, keep_alive: '30m', options: { num_ctx: model.ctx } }),
    signal: AbortSignal.timeout(300000)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0); // Ollama returns unit-length vectors
const docText = (b) => b.title + '\n' + b.text;
const hits = (q, b) => require('./compare-models.js').holds(q, b);

// rank of the first block that holds the labelled section (1-based)
const firstRank = (q, ranked) => ranked.findIndex((b) => hits(q, b)) + 1;

function rrf(...rankings) {
  const score = new Map();
  for (const ranked of rankings) ranked.forEach((b, r) => score.set(b.i, (score.get(b.i) || 0) + 1 / (RRF_K + r + 1)));
  return [...score].sort((x, y) => y[1] - x[1]).map(([i]) => RAW_BLOCKS[i]);
}

// block vectors, cached per model in emb-<model>.json and rebuilt when the blocks change
async function blockVectors(m) {
  const file = path.join(__dirname, `emb-${m.name.replace(/[^\w.-]+/g, '_')}.json`);
  const docs = RAW_BLOCKS.map((b) => m.doc + docText(b));
  const hash = crypto.createHash('sha256').update(JSON.stringify(docs)).digest('hex');
  if (fs.existsSync(file)) {
    const c = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (c.hash === hash) return c.vecs;
  }
  const vecs = [];
  for (let i = 0; i < docs.length; i += 16) vecs.push(...(await embed(m, docs.slice(i, i + 16))).embeddings);
  fs.writeFileSync(file, JSON.stringify({ hash, vecs }));
  return vecs;
}

// the locked setup: BM25 + embedding, fused with RRF; returns (query, k) => top k blocks
async function hybridRetriever(modelName = 'snowflake-arctic-embed2') {
  const m = MODELS.find((x) => x.name === modelName);
  const vecs = await blockVectors(m);
  return async (query, k) => {
    const [qv] = (await embed(m, m.query + query.trim())).embeddings;
    const emb = vecs.map((v, i) => ({ i, s: dot(qv, v) })).sort((x, y) => y.s - x.s).map((x) => RAW_BLOCKS[x.i]);
    return rrf(retrieve(query, Infinity).filter((b) => b.score > 0), emb).slice(0, k);
  };
}

/* ---------- new index ---------- */
const PROMPT_SAMPLES = ['What is SignaTE?', 'How long does installation take?', 'What is in the monthly report?'];

async function indexMain() {
  const { createRetriever } = require('../lib/retrieve');
  const { holds, MODEL } = require('./compare-models.js');
  const { schemaFor, buildMessages } = require('../lib/prompt');
  const qs = loadQuestions().filter((c) => NEEDLES[c.message]);
  assert.strictEqual(qs.length, Object.keys(NEEDLES).length, 'every label matches a question');
  const r = await createRetriever();
  await r.search('warm up', 1); // load the embedding model; not timed

  const KS = [4, 5, 6];
  const rank = (q, list) => list.findIndex((c) => holds(q, c)) + 1; // 0 = not found
  const rows = [];
  const t = Date.now();
  for (const c of qs) {
    const q = queryOf(c);
    const all = r.chunks.length;
    rows.push({ q: c.message, bm25: rank(c.message, r.bm25(q)), dense: rank(c.message, await r.dense(q)), hybrid: rank(c.message, await r.search(q, all)) });
  }
  const avgMs = (Date.now() - t) / qs.length;
  const within = (x, k) => x >= 1 && x <= k;

  console.log(`Index: ${r.chunks.length} chunks, ${r.model.name}; ${qs.length} labelled questions; avg ${avgMs.toFixed(0)} ms per question (3 rankings)\n`);
  console.log('setup   | ' + KS.map((k) => `top ${k}`).join(' | ') + ' | top 1');
  for (const s of ['bm25', 'dense', 'hybrid']) {
    console.log(`${s.padEnd(7)} | ` + KS.map((k) => `${rows.filter((x) => within(x[s], k)).length}/${qs.length}`.padEnd(5)).join(' | ') + ` | ${rows.filter((x) => x[s] === 1).length}/${qs.length}`);
  }
  console.log('\nHybrid misses (rank of the first labelled chunk; 0 = no labelled chunk ranked at all):');
  for (const k of KS) {
    const m = rows.filter((x) => !within(x.hybrid, k));
    console.log(`  top ${k} (${m.length}): ${m.map((x) => `${x.q} [rank ${x.hybrid}]`).join(' | ') || 'none'}`);
  }
  const monthly = rows.find((x) => x.q === 'What is in the monthly report?');
  console.log(`\nMonthly report question: hybrid rank ${monthly.hybrid}, BM25 rank ${monthly.bm25}, arctic rank ${monthly.dense}`);

  // real prompt size: one Granite call per sample with the full eval prompt and top 5 chunks; 1 output token
  console.log('\nPrompt size for top 5 (Granite prompt_eval_count; system rules + 5 chunks + question):');
  const sizes = [];
  for (const q of PROMPT_SAMPLES) {
    const top = await r.search(q, 5);
    const urls = [...new Set(top.map((c) => c.url))];
    const res = await fetch('http://localhost:11434/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL.name, stream: false, format: schemaFor(urls), keep_alive: '30m', options: { temperature: 0, num_ctx: 8192, num_predict: 1 },
        messages: buildMessages(top, [], q) }),
      signal: AbortSignal.timeout(300000)
    });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error || res.status);
    const chunkEst = top.reduce((a, c) => a + c.tokens_est, 0);
    sizes.push({ q, prompt: d.prompt_eval_count, chunkEst, chars: system.length + q.length });
    console.log(`  ${q.padEnd(36)} ${String(d.prompt_eval_count).padStart(5)} tokens  (chunks est. ${chunkEst}; prompt ${system.length + q.length} chars)`);
  }
  fs.writeFileSync(path.join(__dirname, 'retrieval-results-index.json'), JSON.stringify({ chunks: r.chunks.length, rows, sizes }, null, 2));
}

module.exports = { MODELS, embed, rrf, dot, docText, firstRank, blockVectors, hybridRetriever };
if (require.main === module && !process.argv.includes('--legacy')) indexMain().catch((e) => { console.error(e); process.exit(1); });
else if (require.main === module) (async () => {
  const qs = loadQuestions().filter((c) => NEEDLES[c.message]);
  assert.strictEqual(qs.length, Object.keys(NEEDLES).length, 'all labelled questions found');
  assert.ok(RAW_BLOCKS.every((b, i) => b.i === i), 'block ids are positions');

  // BM25: only blocks with a positive score take part in fusion, so zero-score ties add nothing
  const rankings = { 'BM25': qs.map((c) => retrieve(queryOf(c), Infinity)) };
  const bm25Fused = rankings.BM25.map((r) => r.filter((b) => b.score > 0));
  const stats = {};

  for (const m of MODELS) {
    process.stdout.write(`${m.name}: indexing... `);
    await embed(m, m.query + 'warm up'); // load the model; not timed

    let t = Date.now();
    const vecs = [];
    for (let i = 0; i < RAW_BLOCKS.length; i += 16) vecs.push(...(await embed(m, RAW_BLOCKS.slice(i, i + 16).map((b) => m.doc + docText(b)))).embeddings);
    const indexMs = Date.now() - t;

    // truncation: a block longer than the context window is refused when truncate is off
    let truncated = 0;
    let maxTokens = 0;
    for (const b of RAW_BLOCKS) {
      try { maxTokens = Math.max(maxTokens, (await embed(m, m.doc + docText(b), false)).prompt_eval_count || 0); } catch (e) { truncated++; }
    }

    const lat = [];
    const ranked = [];
    for (const c of qs) {
      t = Date.now();
      const [qv] = (await embed(m, m.query + queryOf(c).trim())).embeddings;
      lat.push(Date.now() - t);
      ranked.push(vecs.map((v, i) => ({ i, s: dot(qv, v) })).sort((x, y) => y.s - x.s).map((x) => RAW_BLOCKS[x.i]));
    }
    rankings[m.name] = ranked;
    rankings[`hybrid BM25 + ${m.name}`] = ranked.map((r, k) => rrf(bm25Fused[k], r));
    stats[m.name] = { indexMs, avgQueryMs: Math.round(lat.reduce((a, b) => a + b, 0) / lat.length), truncated, maxTokens };
    console.log(`${indexMs} ms for ${RAW_BLOCKS.length} blocks`);
  }

  const report = {};
  for (const [setup, ranked] of Object.entries(rankings)) {
    const ranks = qs.map((c, k) => firstRank(c.message, ranked[k]));
    report[setup] = {
      top4: ranks.filter((r) => r >= 1 && r <= TOP_K).length,
      top1: ranks.filter((r) => r === 1).length,
      avgRank: +(ranks.reduce((a, r) => a + (r || RAW_BLOCKS.length), 0) / ranks.length).toFixed(1),
      misses: qs.filter((c, k) => !(ranks[k] >= 1 && ranks[k] <= TOP_K)).map((c) => c.message),
      watch: Object.fromEntries(WATCH.map((w) => [w, ranks[qs.findIndex((c) => c.message === w)]]))
    };
  }
  fs.writeFileSync(path.join(__dirname, 'retrieval-results.json'), JSON.stringify({ stats, report }, null, 2));

  const pad = (s, n) => String(s).padEnd(n);
  const W = Math.max(...Object.keys(report).map((s) => s.length));
  console.log(`\n${pad('setup', W)} | top 4 | top 1 | avg rank`);
  for (const [s, r] of Object.entries(report)) console.log(`${pad(s, W)} | ${pad(r.top4 + '/39', 5)} | ${pad(r.top1 + '/39', 5)} | ${r.avgRank}`);

  console.log(`\nRank of the right section for the six watched questions (fixed = 1-4):`);
  console.log(`${pad('setup', W)} | ` + WATCH.map((w, k) => pad('Q' + (k + 1), 3)).join(' | '));
  for (const [s, r] of Object.entries(report)) console.log(`${pad(s, W)} | ` + WATCH.map((w) => pad(r.watch[w], 3)).join(' | '));
  WATCH.forEach((w, k) => console.log(`  Q${k + 1} = ${w}`));

  console.log('\nMisses per setup:');
  for (const [s, r] of Object.entries(report)) console.log(`  ${s} (${r.misses.length}): ${r.misses.join(' | ') || 'none'}`);

  console.log(`\nmodel                   | index 147 blocks | est. ${FUTURE_CHUNKS} chunks | avg query | truncated | longest block (tokens)`);
  for (const [m, s] of Object.entries(stats)) {
    const est = s.indexMs * FUTURE_CHUNKS / RAW_BLOCKS.length / 1000;
    console.log(`${pad(m, 23)} | ${pad((s.indexMs / 1000).toFixed(1) + ' s', 16)} | ${pad(est < 120 ? est.toFixed(0) + ' s' : (est / 60).toFixed(1) + ' min', 16)} | ${pad(s.avgQueryMs + ' ms', 9)} | ${pad(s.truncated, 9)} | ${s.maxTokens}`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
