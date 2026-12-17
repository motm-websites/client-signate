#!/usr/bin/env node
/* Hybrid BM25 + snowflake-arctic-embed2 on the new index (chatbot/data/index.json) at top 4, 5, 6 and the
   configured top k, plus the prompt tokens the chunks add for Granite.
     node chatbot/eval/hybrid-topk.js [--show "question|question"]   --show prints the top 6 chunks for those questions
   Token counts use Granite's own tokenizer: a raw prompt-only call (1 token generated, discarded). */
'use strict';

const fs = require('fs');
const path = require('path');
const { NEEDLES, holds, loadQuestions, queryOf, MODEL } = require('./compare-models.js');
const { createRetriever } = require('../lib/retrieve');

const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'indexer.json'), 'utf8'));
const KS = [...new Set([4, 5, 6, CFG.retrieval.top_k])].sort((a, b) => a - b);
const tokenCache = new Map();
async function graniteTokens(text) {
  if (tokenCache.has(text)) return tokenCache.get(text);
  const res = await fetch('http://localhost:11434/api/generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL.name, prompt: text, raw: true, stream: false, keep_alive: '30m', options: { num_predict: 1, num_ctx: 8192 } })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  tokenCache.set(text, data.prompt_eval_count);
  return data.prompt_eval_count;
}

(async () => {
  const qs = loadQuestions().filter((c) => NEEDLES[c.message]);
  const r = await createRetriever();
  const ranked = [];
  for (const c of qs) ranked.push(await r.search(queryOf(c), r.chunks.length));

  if (process.argv.includes('--show')) {
    const show = (process.argv[process.argv.indexOf('--show') + 1] || '').split('|').filter(Boolean);
    for (const q of show) {
      const k = qs.findIndex((c) => c.message === q);
      console.log(`\n=== ${q}  (label: ${JSON.stringify(NEEDLES[q])})`);
      ranked[k].slice(0, 6).forEach((b, i) => console.log(`--- #${i + 1} ${b.url}  [${b.type}]\n${b.text.slice(0, 700)}${b.text.length > 700 ? ' …' : ''}`));
    }
    return;
  }

  const ranks = qs.map((c, k) => ranked[k].findIndex((b) => holds(c.message, b)) + 1);
  console.log(`top k | hits  | still missed   (configured top k = ${CFG.retrieval.top_k})`);
  for (const k of KS) console.log(`${k}     | ${ranks.filter((x) => x >= 1 && x <= k).length}/${qs.length} | ${qs.filter((c, j) => !(ranks[j] >= 1 && ranks[j] <= k)).map((c) => c.message).join(' | ')}`);

  // the model sees each chunk's text (with its title line), as compare-models.js sends it
  const perK = Object.fromEntries(KS.map((k) => [k, []]));
  for (const h of ranked) {
    let total = 0;
    for (let i = 0; i < Math.max(...KS); i++) {
      total += await graniteTokens(h[i].text);
      if (perK[i + 1]) perK[i + 1].push(total);
    }
  }
  const avg = (xs) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length);
  console.log('\ntop k | chunk tokens avg (max) | added vs top 4, avg (max)');
  for (const k of KS) {
    const added = perK[k].map((t, j) => t - perK[4][j]);
    console.log(`${k}     | ${avg(perK[k])} (${Math.max(...perK[k])})`.padEnd(30) + ` | +${avg(added)} (+${Math.max(...added)})`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
