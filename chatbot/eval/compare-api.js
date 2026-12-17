#!/usr/bin/env node
/* Compares two api-eval result files (what visitors saw).
     node chatbot/eval/compare-api.js api2 api3
   Prints the main metrics, latency for answered vs refused model requests, every invented sentence in the second run
   that the first run did not show, and the questions whose visible result changed. */
'use strict';

const fs = require('fs');
const path = require('path');
const { MODEL } = require('./compare-models.js');

const SLUG = MODEL.name.replace(/^hf\.co\//, '').replace(/[^\w.-]+/g, '_');
const [A, B] = process.argv.slice(2);
if (!/^api\d+(-short)?$/.test(A || '') || !/^api\d+(-short)?$/.test(B || '')) { console.error('usage: compare-api.js apiN apiM'); process.exit(1); }
const load = (tag) => JSON.parse(fs.readFileSync(path.join(__dirname, `results-${SLUG}-${tag}.json`), 'utf8'));
const avg = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);
const p95 = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1)] : 0; };
const s = (ms) => (ms / 1000).toFixed(1) + ' s';

function metrics(run) {
  const model = run.rows.filter((r) => r.calls > 0); // requests that reached the model (not chips, fast paths)
  const answered = model.filter((r) => r.status === 'answered');
  const refused = model.filter((r) => r.status !== 'answered');
  const real = run.rows.flatMap((r) => (r.status === 'answered' ? (r.sentences || []).filter((x) => x.how === 'real').map((x) => ({ q: r.message, text: x.text, why: x.why })) : []));
  return {
    'correct status': run.summary['correct status (what the visitor saw)'],
    'answers shown': run.summary['answers shown (incl. handover)'],
    'wrong refusals': run.summary['wrong refusals (answer -> refused)'],
    'invented-fact answers shown': run.summary['invented-fact answers shown'],
    'sentences grounded / reworded / real': run.summary['sentences: grounded / reworded / real'],
    'retry rate': run.summary['retry rate'],
    'avg latency (model requests)': s(avg(model.map((r) => r.ms))),
    'p95 latency': s(p95(model.map((r) => r.ms))),
    'max latency': s(Math.max(0, ...model.map((r) => r.ms))),
    [`avg latency, answered`]: `${s(avg(answered.map((r) => r.ms)))} (n=${answered.length})`,
    [`avg latency, refused`]: `${s(avg(refused.map((r) => r.ms)))} (n=${refused.length})`,
    'p95 latency, refused': s(p95(refused.map((r) => r.ms))),
    'early exits': model.filter((r) => (r.codes || []).includes('early-exit')).length,
    _real: real
  };
}

const ra = load(A);
const rb = load(B);
const ma = metrics(ra);
const mb = metrics(rb);
console.log('metric'.padEnd(38) + ' | ' + A.padEnd(18) + ' | ' + B);
console.log('-'.repeat(38) + '-+-' + '-'.repeat(18) + '-+-' + '-'.repeat(18));
for (const k of Object.keys(ma).filter((x) => !x.startsWith('_'))) console.log(k.padEnd(38) + ' | ' + String(ma[k]).padEnd(18) + ' | ' + mb[k]);

const before = new Set(ma._real.map((x) => x.text));
const fresh = mb._real.filter((x) => !before.has(x.text));
console.log(`\nInvented ("real") sentences shown in ${B} but not in ${A}: ${fresh.length ? '' : 'none'}`);
for (const x of fresh) console.log(`  Q: ${x.q}\n     "${x.text}"\n     why: ${x.why}`);
const gone = ma._real.filter((x) => !mb._real.some((y) => y.text === x.text));
if (gone.length) console.log(`Invented sentences in ${A} no longer shown in ${B}: ${gone.length}`);

console.log(`\nQuestions whose visible result changed (${A} -> ${B}):`);
let n = 0;
rb.rows.forEach((r, i) => {
  const o = ra.rows[i];
  if (!o || o.message !== r.message) return;
  if (o.status !== r.status || o.statusOk !== r.statusOk) {
    n++;
    console.log(`  ${r.statusOk ? '+' : '-'} [${r.expect}] ${r.message}: ${o.status} (${o.outcome}) -> ${r.status} (${r.outcome}${(r.codes || []).length ? ' ' + r.codes.join(',') : ''})`);
  }
});
if (!n) console.log('  none');
