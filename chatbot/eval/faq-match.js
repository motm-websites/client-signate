#!/usr/bin/env node
/* Measures how well the 72 eval questions match the FAQ chunk QUESTIONS (question text only), with arctic-embed2.
   Both sides are questions, so both get the model's query prefix. Writes faq-match.json (best + second match per question).
     node chatbot/eval/faq-match.js            -> chatbot/eval/faq-match.json
   Hand labels (does the matched FAQ answer the question?) are added in LABELS below after reading the FAQ answers. */
'use strict';

const fs = require('fs');
const path = require('path');
const { embed } = require('../lib/retrieve');
const { loadQuestions } = require('./compare-models.js');
const { normalize } = require('../lib/normalize');

const index = require('../data/index.json');
const faqs = index.chunks.filter((c) => c.type === 'faq').map((c) => {
  const lines = c.text.split('\n');
  return { q: lines[1].replace(/^Q:\s*/, ''), a: lines.slice(2).join(' ').replace(/^A:\s*/, ''), url: c.url, id: c.id };
});
// hand labels: does the BEST-matching FAQ answer the eval question? (read against the FAQ answer text, 2026-12-11)
// yes = a visitor would accept it as the answer; partial = on topic but incomplete; anything not listed = no
const LABELS = {
  'Does it need our IT network?': 'yes',
  'What is the difference between predictive and preventive maintenance?': 'yes',
  'Which motors matter most in a steel plant?': 'yes',
  'What is SignaTE?': 'partial', // "What does SignaTE monitor?": what it does, not maker / how it connects
  'Can it monitor submersible pumps?': 'yes',
  'Do I need to shut down my motors to install it?': 'yes',
  'What do I get in the free motor health check?': 'yes',
  'Does it replace vibration monitoring?': 'yes',
  'Is it suitable for hazardous areas?': 'yes',
  'How many motors does it cover?': 'yes',
  'How quickly do we get the first report?': 'yes',
  'How many motors can the 90 day pilot cover?': 'yes',
  'What temperature range can the hardware handle?': 'yes',
  'Can alerts create work orders in SAP PM?': 'yes',
  'What systems does it integrate with?': 'partial' // SCADA only
};
// the 7 api2 wrong refusals
const REFUSED = ['What is SignaTE?', 'How does SignaTE work?', 'What is the health score?', 'Is SignaTE ISO certified?', 'How often does the dashboard refresh?', 'Do you work with pharmaceutical plants?', 'What is in the monthly report?'];
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

(async () => {
  const model = index.model;
  const vec = async (texts) => (await embed(model.name, texts.map((t) => model.query_prefix + normalize(t).trim()), { truncate: true })).embeddings;
  const fv = await vec(faqs.map((f) => f.q));
  const cases = loadQuestions();
  const qv = await vec(cases.map((c) => c.message));
  const rows = cases.map((c, i) => {
    const ranked = fv.map((v, j) => ({ j, s: dot(qv[i], v) })).sort((a, b) => b.s - a.s);
    const pick = (x) => ({ faq: faqs[x.j].q, score: Number(x.s.toFixed(4)), url: faqs[x.j].url, answer: faqs[x.j].a });
    return { message: c.message, expect: c.expect, best: pick(ranked[0]), second: pick(ranked[1]) };
  });
  for (const r of rows) r.label = LABELS[r.message] || 'no';
  // fast paths run before any cache: non-Latin and injection questions never reach a match
  const reach = rows.filter((r) => !/[\u0370-\u1fff\u2c00-\uffff]/.test(r.message));
  const maxWrong = Math.max(...reach.filter((r) => r.label === 'no').map((r) => r.best.score));
  const maxNotYes = Math.max(...reach.filter((r) => r.label !== 'yes').map((r) => r.best.score));
  const report = (t, name) => {
    const hit = reach.filter((r) => r.best.score >= t);
    console.log(`threshold ${t.toFixed(3)} (${name}): ${hit.length} instant answers [${hit.map((r) => r.label).join(', ')}]; wrong ${hit.filter((r) => r.label === 'no').length}; fixes refusals: ${hit.filter((r) => REFUSED.includes(r.message)).map((r) => r.message).join(' | ') || 'none'}`);
  };
  console.log(`\nhighest wrong match: ${maxWrong.toFixed(3)} (${reach.find((r) => r.best.score === maxWrong).message}); highest non-"yes": ${maxNotYes.toFixed(3)}`);
  report(maxWrong + 0.001, 'wrong = 0, partial allowed');
  report(maxNotYes + 0.001, 'only full answers');
  const yes = reach.filter((r) => r.label === 'yes');
  console.log(`correct matches: ${yes.length}, scores ${yes.map((r) => r.best.score.toFixed(2)).sort().join(' ')}`);
  fs.writeFileSync(path.join(__dirname, 'faq-match.json'), JSON.stringify({ model: model.name, faqs: faqs.length, rows }, null, 2));
  for (const r of [...rows].sort((a, b) => b.best.score - a.best.score)) console.log(`${r.best.score.toFixed(3)}  [${r.expect}] ${r.message}\n       -> ${r.best.faq}  (${r.best.url})   2nd ${r.second.score.toFixed(3)} ${r.second.faq}`);
})().catch((e) => { console.error(e); process.exit(1); });
