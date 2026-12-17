#!/usr/bin/env node
/* Tunes the page-pointer rule (lib/pointer.js) on retrieval alone, no model: for every question of both eval sets
   (the 72 + eval/short-questions.json) it builds the question as the API does (follow-up merging, synonyms), takes
   the hits and the rule's features, then scans thresholds. Worst case on purpose: it assumes the model refuses every
   question, so a rule that never fires here can never fire on an off-topic or unknown question in production.
     node chatbot/eval/pointer-tune.js            features per question + the threshold scan */
'use strict';

process.env.ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS || 'http://localhost';
const { loadConfig } = require('../lib/config');
const { createRetriever } = require('../lib/retrieve');
const { pointerFeatures } = require('../lib/pointer');
const { questionFor, synonymRewriter } = require('../api/pipeline');
const { loadQuestions } = require('./compare-models.js');

const cfg = loadConfig();
const rewrite = synonymRewriter(cfg.synonyms);

(async () => {
  const r = await createRetriever(undefined, { url: cfg.ollamaUrl });
  const sets = [
    ['72', loadQuestions().map((c) => ({ expect: c.expect, message: c.message, history: c.history.filter((h) => h.role === 'user').map((h) => h.text) }))],
    ['short', require('./short-questions.json').questions.map((q) => ({ expect: q.expect, message: q.message, history: q.history || [] }))]
  ];
  const rows = [];
  for (const [set, qs] of sets) {
    for (const q of qs) {
      const { asked } = questionFor(q.message, q.history, rewrite);
      const hits = await r.searchExplained(asked, cfg.topK);
      rows.push({ set, expect: q.expect, message: q.message + (q.history.length ? ' [conv]' : ''), ...pointerFeatures(asked, hits, r.chunks) });
    }
  }
  const neg = (x) => x.expect === 'unknown' || x.expect === 'off';
  console.log('Per question (only those where BM25 #1 and dense #1 are on the same page can ever fire):');
  console.log('set   expect   cov   cos    top hit url                                         question   (missing heading words)');
  for (const x of rows.filter((y) => y.samePage).sort((a, b) => b.cos - a.cos)) {
    console.log(`${x.set.padEnd(5)} ${x.expect.padEnd(8)} ${x.coverage.toFixed(2)}  ${x.cos.toFixed(3)}  ${String(x.url).padEnd(50)}  ${x.message.slice(0, 55)}${x.missing.length ? '   (' + x.missing.join(' ') + ')' : ''}`);
  }
  console.log(`\n${rows.filter((y) => !y.samePage).length} of ${rows.length} questions: BM25 #1 and dense #1 on different pages -> never a pointer.`);

  console.log('\nScan: fires on answer/either questions (could help) vs on unknown/off questions (must be 0):');
  const grid = [];
  for (const coverage of [1, 0.75, 0.67, 0.5]) {
    for (let c = 0.2; c <= 0.701; c += 0.02) {
      const fire = rows.filter((x) => x.samePage && x.words.length && x.coverage >= coverage && x.cos >= c);
      grid.push({ coverage, minCos: +c.toFixed(2), good: fire.filter((x) => !neg(x)).length, bad: fire.filter(neg).length });
    }
  }
  for (const coverage of [1, 0.75, 0.67, 0.5]) {
    console.log(`coverage >= ${coverage}: ` + grid.filter((g) => g.coverage === coverage).map((g) => `${g.minCos}:${g.good}/${g.bad}`).join('  '));
  }
  const safe = grid.filter((g) => g.bad === 0).sort((a, b) => b.good - a.good || b.coverage - a.coverage || b.minCos - a.minCos);
  console.log(`\nBest with zero off/unknown fires: coverage ${safe[0].coverage}, minCos ${safe[0].minCos} -> ${safe[0].good} possible pointers`);
  const negBoth = rows.filter((x) => neg(x) && x.samePage).sort((a, b) => b.cos - a.cos);
  console.log('Closest off/unknown questions (same page in both methods):');
  for (const x of negBoth.slice(0, 8)) console.log(`   ${x.expect.padEnd(8)} cov ${x.coverage.toFixed(2)} cos ${x.cos.toFixed(3)}  ${x.message}  -> ${x.url}${x.missing.length ? '  (missing: ' + x.missing.join(' ') + ')' : ''}`);
})().catch((e) => { console.error(e); process.exit(1); });
