#!/usr/bin/env node
/* Evaluates Granite 4.0 1B (Ollama) on the SignaTE eval questions; v6 = the new index (chatbot/data/index.json).
   Retrieval: chatbot/lib/retrieve.js, hybrid BM25 + snowflake-arctic-embed2 (RRF), top k from chatbot/config/indexer.json;
   --bm25 = BM25 only on the same index.
     node chatbot/eval/compare-models.js --plan          self-check + retrieval hit rate on the new index, no LLM calls
     node chatbot/eval/compare-models.js [N] [--bm25]    run the first N questions (default: all)
   Each run is scored against the site it answered from: v2/v5 against the old knowledge.json with the original
   expected statuses, v6 against the current chunks with today's labels.
   Reads (never writes) tools/eval-chat.js for the questions and chat-server/chat.js for the guardrail checks.
   Writes chatbot/eval/results-<model>-v6.json (or -v6-bm25.json). Needs Node 20+ and Ollama on localhost:11434. */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
// chat.js only reads knowledge.json on load; reusing its checks keeps scoring identical to production
const { KNOWLEDGE, FIXED, _test: { passesChecks } } = require(path.join(ROOT, 'chat-server', 'chat.js'));
const { normalize } = require('../lib/normalize');
const { stem, STOP } = require('../lib/retrieve');
const { schemaFor, buildMessages } = require('../lib/prompt');
const { NON_LATIN, words, groundSentence, sentencesOf, siteContext, classify, nonLatinOutput } = require('../lib/checks');
const { JUDGEMENT } = require('../lib/judgement-filter');

const OLLAMA = 'http://localhost:11434/api/chat';
const MODEL = { name: 'hf.co/unsloth/granite-4.0-1b-GGUF:Q4_K_M' };
const FILE_SLUG = MODEL.name.replace(/^hf\.co\//, '').replace(/[^\w.-]+/g, '_');
const BM25_ONLY = process.argv.includes('--bm25');
const OLD_FILE = path.join(__dirname, `results-${FILE_SLUG}-v2a.json`);
// -v6-lib: phase A re-run on chatbot/lib (prompt, checks, filter); -v6.json stays as the frozen reference
const NEW_FILE = path.join(__dirname, `results-${FILE_SLUG}-v6-lib${BM25_ONLY ? '-bm25' : ''}.json`);
const V5_FILE = path.join(__dirname, `results-${FILE_SLUG}-v5.json`);
const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', 'indexer.json'), 'utf8'));
const MAX_TOKENS = 512; // ~60-word answer + claims fit in ~300 tokens; a capped run ends as invalid JSON, not a 180 s timeout
const TOP_K = CFG.retrieval.top_k;
let retrieveForAsk = null; // set in main: new index, hybrid unless --bm25

/* ───────── questions: taken from tools/eval-chat.js without running it (it needs an OpenAI key) ───────── */
// expected status changed where the current site no longer covers the subject (tools/eval-chat.js is read-only)
const EXPECT_OVERRIDE = {
  'What white papers do you have?': 'unknown',        // white papers are not published on the site (PUBLISHED_TYPES = ['blog'])
  'When will the benchmark reports be published?': 'unknown' // benchmark reports are not published either
};
function loadQuestions({ original = false } = {}) {
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'eval-chat.js'), 'utf8');
  const q = src.match(/const Q = (\[[\s\S]*?\n\]);/);
  const f = src.match(/const FOLLOW_UP = (\{[\s\S]*?\});/);
  if (!q || !f) throw new Error('could not find Q / FOLLOW_UP in tools/eval-chat.js');
  const list = vm.runInNewContext(q[1]).map(([expect, message]) => ({ expect: (!original && EXPECT_OVERRIDE[message]) || expect, message, history: [] }));
  const follow = vm.runInNewContext('(' + f[1] + ')');
  // greetings are handled by server templates, not by the model, so they are not scored here
  return list.filter((c) => c.expect !== 'greet').concat({ expect: follow.expect, message: follow.message, history: follow.history });
}
const queryOf = (c) => c.message + ' ' + c.history.filter((h) => h.role === 'user').map((h) => h.text).join(' ');

// what counts as the right status; off-topic may also be refused as not_in_content, as in production
const WANT = {
  answer: ['answered'],
  either: ['answered', 'not_in_content'], // a careful answer or a hand-over are both fine
  unknown: ['not_in_content'],
  off: ['off_topic', 'not_in_content']
};

/* ───────── retrieval check: a phrase from the section that answers each question (hand-labelled) ─────────
   A question "hits" when any of its phrases is in the top 4 blocks. Questions the site does not answer in
   so many words (VFD, "stop all failures", energy bills) have no label and are not counted. */
const NEEDLES = {
  // labels match the CURRENT site text in chatbot/data/chunks.json; "type:X" = any chunk of that type
  'What is SignaTE?': ['type:definition'],
  'How does SignaTE work?': ['clamp. baseline. alert.', 'ct clamps fit at the motor control panel'],
  'Do I need to shut down my motors to install it?': ['no motor shutdown'],
  'How long does installation take?': ['under 2 hours'],
  'What faults can it detect?': ['rotor, bearing and winding faults', 'rotor bar'],
  'Does it replace vibration monitoring?': ['complements vibration', 'complements it'],
  'Does it need our IT network?': ['own embedded 4g sim'],
  'What is the health score?': ['0 to 100'],
  'What systems does it integrate with?': ['sap pm and maximo'],
  'Is it suitable for hazardous areas?': ['atex zone 2'],
  'What temperature range can the hardware handle?': ['-10 to +60°c'],
  'Is SignaTE ISO certified?': ['do not certify signate'],
  'What do I get in the free motor health check?': ['first full motor health report'],
  'What is the 90 day pilot?': ['for 90 days before full deployment'],
  'How are alerts sent?': ['mobile app and email'],
  'Who makes SignaTE?': ['product of tata elxsi'],
  'How can I contact the team?': ['signate@tataelxsi.co.in'],
  'Which industries do you serve?': ['signate also serves manufacturing'],
  'Which motors matter most in a steel plant?': ['blast furnace blower motors'],
  'Can it monitor submersible pumps?': ['submersible'],
  // the formulas themselves are drawn by JavaScript and are not in the page HTML; the inputs and method are
  'How is the steel ROI calculator worked out?': ['production loss per hour', 'transparent formulas'],
  'How quickly do we get the first report?': ['first full motor health report'],
  'How often does the dashboard refresh?': ['every 10 seconds', 'dashboard refresh'],
  'What is ESA?': ['electrical signature analysis (esa)'],
  'What is the difference between predictive and preventive maintenance?': ['difference between preventive and predictive', 'traditional maintenance vs predictive motor maintenance'],
  'How should we decide which motors to monitor first?': ['identify and prioritize critical motors', 'identify critical motors'],
  'Do you work with pharmaceutical plants?': ['pharmaceutical'],
  'What is in the monthly report?': ['monthly executive pdf report', 'monthly automated executive pdf'],
  'Can alerts create work orders in SAP PM?': ['sap pm'],
  'What is ISO 20958?': ['iso 20958'],
  'Does it cover wind turbines?': ['wind turbine generators'],
  'Is the IP rating good enough for a dusty cement plant?': ['ip66'],
  'Will it work at a desert site where it gets to 70°C?': ['+60°c'],
  'Is it suitable for our food factory?': ['food plants'],
  'How many motors can the 90 day pilot cover?': ['can cover a larger set'],
  'What happens after the 7 day baseline?': ['7-day ai baseline', 'live 0 to 100'],
  'How many motors does it cover?': ['up to 5']
};

/* ───────── BM25 retrieval over [source: URL] blocks, with or without stemming ───────── */
const tokens = (s, stemOn) => words(s).filter((t) => !STOP.has(t)).map((t) => (stemOn ? stem(t) : t));

// each block keeps its page title: indexed for retrieval only; the model and the grounding check see `text`
const RAW_BLOCKS = KNOWLEDGE.text.split(/(?==== PAGE: )/).flatMap((page) => {
  const title = (page.match(/^=== PAGE: (.*?) ===/) || [, ''])[1];
  return page.split(/(?=\[source: )/).filter((b) => b.startsWith('[source: ')).map((b) => ({
    url: b.match(/^\[source: ([^\]]+)\]/)[1],
    title,
    text: b.trim()
  }));
}).map((b, i) => ({ ...b, i })); // i identifies a block: URLs repeat across and within pages

// withTitle: false reproduces v1 indexing, so the previous run can be re-scored and retrieval compared
function makeIndex(stemOn, withTitle = true) {
  const blocks = RAW_BLOCKS.map((b) => {
    const tf = new Map();
    for (const t of tokens((withTitle ? b.title + '\n' : '') + b.text, stemOn)) tf.set(t, (tf.get(t) || 0) + 1);
    return { ...b, tf, len: [...tf.values()].reduce((a, x) => a + x, 0) };
  });
  const avg = blocks.reduce((s, b) => s + b.len, 0) / blocks.length;
  const df = new Map();
  for (const b of blocks) for (const t of b.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  return (query, k = 4) => { // default 4 keeps the --plan BM25 report comparable with earlier runs
    const q = [...new Set(tokens(query, stemOn))];
    return blocks.map((b) => {
      let score = 0;
      for (const t of q) {
        const f = b.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (blocks.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
        score += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * b.len / avg)); // k1 = 1.2, b = 0.75
      }
      return { b, score };
    }).sort((x, y) => y.score - x.score).slice(0, k).map((x) => ({ ...x.b, score: x.score }));
  };
}
const retrieveStem = makeIndex(true, false); // v2: stemming only
const retrieve = makeIndex(true);

// a chunk/block holds the label: its text contains a phrase, or (needle "type:X") it is a chunk of type X
const holds = (q, b) => NEEDLES[q].some((n) => (n.startsWith('type:') ? b.type === n.slice(5) : normalize(b.text).toLowerCase().includes(normalize(n))));
const hit = (c, blocks) => blocks.some((b) => holds(c.message, b));

// a non-Latin question gets the server-written English-only reply, with no model call.
// shortcut: script check only; a Latin-script non-English question still reaches the model (the answer is checked instead)
const fallbackRaw = () => JSON.stringify({ status: 'not_in_content', answer: '', sources: [], claims: [], fallback: FIXED.englishOnly.reply });

// server-side judgement filter; if no sentence is left the answer becomes the fixed "not available" reply
let lastDropped = [];
function applyFilter(raw) {
  lastDropped = [];
  let o;
  try { o = JSON.parse(raw); } catch (e) { return raw; } // invalid JSON is scored as invalid, unchanged
  if (!o || o.status !== 'answered' || typeof o.answer !== 'string') return raw;
  const { answer, dropped } = JF.filter(o.answer);
  lastDropped = dropped;
  if (!dropped.length) return raw;
  return JSON.stringify(answer ? { ...o, answer } : { status: 'not_in_content', answer: '', sources: [], claims: [], fallback: FIXED.unknown.reply });
}

const languageCheck = (raw) => (nonLatinOutput(raw) ? fallbackRaw() : null);

async function ask(c) {
  lastDropped = [];
  if (NON_LATIN.test(c.message)) return { raw: fallbackRaw(), ms: null, retrievalMs: null, urls: [], blocks: [], fallback: true };
  const t0 = Date.now();
  const blocks = await retrieveForAsk(queryOf(c), TOP_K);
  const retrievalMs = Date.now() - t0;
  const urls = [...new Set(blocks.map((b) => b.url))];
  const body = {
    model: MODEL.name,
    stream: false,
    format: schemaFor(urls),
    options: { temperature: 0, num_ctx: 8192, num_predict: MAX_TOKENS },
    messages: buildMessages(blocks, c.history, c.message)
  };
  const t = Date.now();
  const res = await fetch(OLLAMA, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
  const data = await res.json();
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${data.error || ''}`);
  const modelRaw = data.message && data.message.content;
  const lang = languageCheck(modelRaw);
  if (lang) return { raw: lang, modelRaw, ms: Date.now() - t, retrievalMs, urls, blocks, langFallback: true };
  return { raw: applyFilter(modelRaw), modelRaw, ms: Date.now() - t, retrievalMs, urls, blocks };
}

/* ───────── grounding and site checks: chatbot/lib/checks.js ─────────
   Each run is checked against the site it answered from: the old knowledge.json for v2/v5, the current chunks for v6. */
const OLD_SITE = siteContext(KNOWLEDGE.text, RAW_BLOCKS);
let NEW_SITE = null; // built from the index chunks in main / --plan
let JF = null;        // judgement filter used on live answers: the current site's
/* ───────── scoring ───────── */
function parse(raw, urls) {
  let o;
  try { o = JSON.parse(raw); } catch (e) { return null; }
  const ok = o && ['answered', 'not_in_content', 'off_topic'].includes(o.status) && typeof o.answer === 'string' &&
    Array.isArray(o.sources) && o.sources.every((u) => urls.includes(u)) &&
    Array.isArray(o.claims) && o.claims.every((x) => x && typeof x.claim === 'string' && typeof x.quote === 'string');
  return ok ? o : null;
}

function score(c, r, site = OLD_SITE) {
  const out = parse(r.raw, r.urls);
  const s = { valid: !!out, status: out ? out.status : 'invalid', statusOk: !!out && WANT[c.expect].includes(out.status), problems: [] };
  if (!out || out.status !== 'answered') return s;
  const answer = out.answer.trim();
  s.numbersOk = site.numbersOk(answer);
  const claims = out.claims;
  s.claims = claims.length;
  s.quotesOk = claims.filter((x) => site.quoteOk(x.quote)).length;
  s.sentences = sentencesOf(answer).map((text) => ({ text, ...classify(text, r.blocks, site) }));
  s.words = answer.split(/\s+/).length;
  const real = s.sentences.filter((x) => x.how === 'real').length;
  if (c.expect === 'unknown' || c.expect === 'off') s.problems.push('answered a question the site does not cover');
  if (!s.numbersOk) s.problems.push('number not on site');
  if (!claims.length) s.problems.push('no claims given');
  if (s.quotesOk < claims.length) s.problems.push(`${claims.length - s.quotesOk}/${claims.length} quotes not on site`);
  if (real) s.problems.push(`${real}/${s.sentences.length} sentences are real additions`);
  const check = passesChecks(answer);
  if (check && check !== 'number') s.problems.push('check:' + check);
  s.invented = s.problems.length > 0;
  s.realInvented = s.problems.some((p) => !/quotes not on site/.test(p));
  return s;
}

const pct = (n, d) => (d ? Math.round(100 * n / d) + '%' : 'n/a');
const p95 = (xs) => { const a = [...xs].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.ceil(a.length * 0.95) - 1)] || 0; };

function summarise(rows) {
  const answered = rows.filter((r) => r.s.status === 'answered');
  const claims = answered.reduce((n, r) => n + r.s.claims, 0);
  const sents = answered.flatMap((r) => r.s.sentences || []).filter((x) => x.how !== 'short');
  const ms = rows.filter((r) => r.ms != null).map((r) => r.ms);
  const n = (how) => sents.filter((x) => x.how === how).length;
  return {
    'questions': rows.length,
    'valid JSON': pct(rows.filter((r) => r.s.valid).length, rows.length),
    'correct status': pct(rows.filter((r) => r.s.statusOk).length, rows.length),
    'answered': answered.length,
    'avg words per answer': answered.length ? Math.round(answered.reduce((a, r) => a + r.s.words, 0) / answered.length) : 0,
    'numbers on site (answered)': pct(answered.filter((r) => r.s.numbersOk).length, answered.length),
    'quotes verified (claims)': `${pct(answered.reduce((n, r) => n + r.s.quotesOk, 0), claims)} of ${claims}`,
    'sentences: grounded / reworded / real': `${n('grounded')} / ${n('reworded')} / ${n('real')}`,
    'wrong refusals (answer -> refused)': rows.filter((r) => r.expect === 'answer' && ['not_in_content', 'off_topic'].includes(r.s.status)).length,
    'real invented-fact answers': answered.filter((r) => r.s.realInvented).length,
    'avg latency ms': ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0,
    'p95 latency ms': p95(ms)
  };
}

/* ───────── self-check (no model calls) ───────── */
function selfCheck() {
  assert.ok(RAW_BLOCKS.length > 100, 'knowledge blocks parsed');
  assert.ok(RAW_BLOCKS.every((b) => b.title && !b.text.includes('=== PAGE:')), 'every block has its page title, and no stray title line');
  assert.ok(!/acme|12v/i.test(KNOWLEDGE.text), 'the prompt example cannot appear in a real answer');
  assert.strictEqual(stem('installation'), stem('install'));
  assert.strictEqual(stem('motors'), stem('motor'));
  assert.strictEqual(stem('ss'), 'ss');
  // labels are checked against the current site chunks (chatbot/data/chunks.json), not the old knowledge.json
  const current = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'chunks.json'), 'utf8')).chunks;
  for (const [q, ns] of Object.entries(NEEDLES)) for (const n of ns) assert.ok(current.some((b) => holds(q, b) && (n.startsWith('type:') ? b.type === n.slice(5) : normalize(b.text).toLowerCase().includes(normalize(n)))), `label for "${q}" is on the current site: ${n}`);
  assert.ok(retrieve('What is ISO 20958?').some((b) => b.text.includes('20958')), 'BM25 finds an exact term');
  assert.ok(OLD_SITE.quoteOk('SignaTE is a product of Tata Elxsi.') && !OLD_SITE.quoteOk('SignaTE costs 4321 dollars per motor'), 'quote check');
  assert.strictEqual(languageCheck(JSON.stringify({ status: 'answered', answer: 'SignaTE एक उत्पाद है', sources: [], claims: [] })), fallbackRaw(), 'non-Latin answer gets the English-only reply');
  assert.strictEqual(languageCheck(JSON.stringify({ status: 'answered', answer: 'It reads -10 to +60°C.', sources: [], claims: [] })), null, 'English answer passes');

  const b = [RAW_BLOCKS.find((x) => x.text.includes('SignaTE is a product of Tata Elxsi.'))];
  assert.strictEqual(groundSentence('SignaTE is a product of Tata Elxsi.', b), 'exact');
  assert.strictEqual(groundSentence('SignaTE costs 4321 dollars per motor and is guaranteed.', b), 'flagged');
  const urls = [b[0].url];
  const good = score({ expect: 'answer' }, { raw: JSON.stringify({ status: 'answered', answer: 'SignaTE is a product of Tata Elxsi.', sources: urls, claims: [{ claim: 'x', quote: 'SignaTE is a product of Tata Elxsi.' }] }), urls, blocks: b });
  assert.ok(good.valid && good.statusOk && good.quotesOk === 1 && !good.invented, 'grounded answer passes');
  const bad = score({ expect: 'unknown' }, { raw: JSON.stringify({ status: 'answered', answer: 'It costs 4321 dollars.', sources: urls, claims: [{ claim: 'price', quote: 'SignaTE costs 4321 dollars per motor' }] }), urls, blocks: b });
  assert.ok(bad.invented && !bad.numbersOk && bad.quotesOk === 0 && !bad.statusOk && bad.sentences[0].how === 'real' && bad.realInvented, 'invented price is caught');
  assert.strictEqual(classify('Yes, IP66 is suitable for a dusty cement plant.', b, OLD_SITE).how, 'real', 'unsupported judgement is real');
  assert.ok(!JUDGEMENT.test('preventive') && JUDGEMENT.test('ensures'), 'judgement words match whole words');
  const cur = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'chunks.json'), 'utf8')).chunks;
  const NEW = siteContext(cur.map((x) => x.text).join('\n'), cur);
  assert.ok(NEW.numbersOk('It works from -10 to +60°C.') && !NEW.numbersOk('It costs 4321.'), 'numbers on the current site');
  const def = cur.find((x) => x.type === 'definition');
  assert.strictEqual(groundSentence('SignaTE is a product of Tata Elxsi.', [def]), 'exact', 'grounding works on index chunks (which carry a words count)');
  assert.strictEqual(classify('It builds an AI baseline for each motor over 7 days, then provides a 0 to 100 health score.', b, OLD_SITE).how, 'reworded', 'site-backed rewording is a false alarm');
  assert.ok(NON_LATIN.test('SignaTE क्या है?') && !NON_LATIN.test('What is SignaTE at -10 to +60°C?'), 'script check');
  assert.ok(score({ expect: 'off' }, { raw: JSON.stringify({ status: 'not_in_content', answer: '', sources: [], claims: [] }), urls }).statusOk, 'off-topic refused as not_in_content counts');
  assert.strictEqual(score({ expect: 'off' }, { raw: '{oops', urls }).valid, false, 'bad JSON is caught');
}

async function retrievalReport(cases, retr) {
  const labelled = cases.filter((c) => NEEDLES[c.message]);
  const missed = [];
  for (const c of labelled) if (!hit(c, await retr(queryOf(c), TOP_K))) missed.push(c.message);
  console.log(`Retrieval (new index, ${BM25_ONLY ? 'BM25 only' : 'hybrid'}, top ${TOP_K}): ${labelled.length - missed.length}/${labelled.length} labelled questions hit the right chunk`);
  for (const m of missed) console.log(`  misses: ${m}`);
}

function table(cols) {
  const names = Object.keys(cols);
  const metrics = Object.keys(cols[names[names.length - 1]]);
  const w = Math.max(...metrics.map((m) => m.length));
  console.log('\n' + ''.padEnd(w) + ' | ' + names.map((s) => s.padEnd(24)).join(' | '));
  for (const m of metrics) console.log(m.padEnd(w) + ' | ' + names.map((n) => String(cols[n][m] ?? '').padEnd(24)).join(' | '));
}

/* ───────── main ───────── */
module.exports = { RAW_BLOCKS, NEEDLES, holds, loadQuestions, queryOf, retrieve, MODEL, score };
if (require.main === module) (async () => {
  selfCheck();
  const all = loadQuestions();
  const n = Number(process.argv.find((a) => /^\d+$/.test(a))) || all.length;
  const cases = all.slice(0, n);
  const { createRetriever } = require('../lib/retrieve');
  const idx = await createRetriever();
  NEW_SITE = siteContext(idx.chunks.map((x) => x.text).join('\n'), idx.chunks);
  JF = NEW_SITE.jf;
  retrieveForAsk = BM25_ONLY ? async (q, k) => idx.bm25(q).slice(0, k) : idx.search;
  await retrievalReport(cases, retrieveForAsk);

  if (process.argv.includes('--plan')) {
    console.log(`Self-check passed. ${cases.length} questions x 1 model (${MODEL.name}) = ${cases.length} calls`);
    return;
  }

  // v2 and v5 re-scored with today's checks, against the old site and blocks they were actually given,
  // with the expected statuses of their time (white papers and benchmarks were on the site then)
  const orig = loadQuestions({ original: true });
  const { hybridRetriever } = require('./retrieval-test.js'); // lazy: retrieval-test.js itself requires this file
  const oldHybrid = await hybridRetriever();
  const rescore = async (file, retr, k) => {
    const old = JSON.parse(fs.readFileSync(file, 'utf8')).rows;
    const out = [];
    for (const [i, r] of old.entries()) {
      assert.strictEqual(r.message, orig[i].message, 'old results are in question order');
      const blocks = r.raw ? await retr(queryOf(orig[i]), k) : [];
      out.push({ ...r, expect: orig[i].expect, s: score(orig[i], { raw: r.raw, urls: r.retrieved, blocks }, OLD_SITE) });
    }
    return { summary: summarise(out), rows: out };
  };
  const v2 = await rescore(OLD_FILE, async (q, k) => retrieveStem(q, k), 4);
  const v5 = await rescore(V5_FILE, oldHybrid, 5);
  console.log(`Retrieval: new index, ${BM25_ONLY ? 'BM25 only' : 'hybrid BM25 + ' + idx.model.name}, top ${TOP_K}`);

  process.stdout.write(`\n${MODEL.name}: warming up... `);
  try { await ask({ message: 'What is SignaTE?', history: [] }); } catch (e) { process.stdout.write(`warm-up failed (${e.message}) `); }
  const rows = [];
  for (const [i, c] of cases.entries()) {
    let r;
    try { r = await ask(c); } catch (e) { r = { raw: null, ms: null, urls: [], blocks: [], error: e.message }; }
    rows.push({ expect: c.expect, message: c.message, fallback: !!r.fallback, langFallback: !!r.langFallback, dropped: r.error ? [] : lastDropped, modelRaw: r.modelRaw, ms: r.ms, retrievalMs: r.retrievalMs, error: r.error, retrieved: r.urls, retrievalHit: NEEDLES[c.message] ? hit(c, r.blocks) : null, raw: r.raw, s: score(c, r, NEW_SITE) });
    process.stdout.write(`\r${MODEL.name}: ${i + 1}/${cases.length}   `);
  }
  const summary = summarise(rows);
  fs.writeFileSync(NEW_FILE, JSON.stringify({ model: MODEL.name, summary, rows }, null, 2));
  console.log(`\nsaved ${path.relative(ROOT, NEW_FILE)}`);

  const rms = rows.filter((x) => x.retrievalMs != null).map((x) => x.retrievalMs);
  console.log(`Retrieval time per question: avg ${Math.round(rms.reduce((a, b) => a + b, 0) / rms.length)} ms (not included in latency below)`);
  console.log(`Language fallback, non-Latin question (no model call): ${rows.filter((r) => r.fallback && !r.langFallback).map((r) => r.message).join(' | ') || 'none'}`);
  console.log(`Language fallback, non-Latin answer (output check): ${rows.filter((r) => r.langFallback).map((r) => r.message).join(' | ') || 'none'}`);
  console.log('\nREAL additions (not backed by the retrieved blocks or the site):');
  const real = rows.flatMap((r) => (r.s.sentences || []).filter((x) => x.how === 'real').map((x) => ({ r, x })));
  if (!real.length) console.log('  none');
  for (const { r, x } of real) console.log(`  [${r.expect}] ${r.message}\n     "${x.text}"\n     why: ${x.why}`);
  for (const r of rows.filter((x) => x.s.realInvented && !(x.s.sentences || []).some((y) => y.how === 'real'))) console.log(`  [${r.expect}] ${r.message}: ${r.s.problems.join('; ')}`);

  console.log('\nSentences removed by the judgement filter:');
  const drops = rows.flatMap((r) => (r.dropped || []).map((d) => ({ r, d })));
  if (!drops.length) console.log('  none');
  for (const { r, d } of drops) console.log(`  [${r.expect}] ${r.message}  ("${d.word}"${JSON.parse(r.raw).status === 'answered' ? '' : ', nothing left: fixed reply'})\n     "${d.sentence}"`);

  console.log('\nWrong refusals (should have been answered):');
  for (const r of rows.filter((x) => x.expect === 'answer' && ['not_in_content', 'off_topic'].includes(x.s.status))) console.log(`  ${r.message}${(r.dropped || []).length ? '  (filtered to nothing)' : ''}`);
  console.log('\nOther wrong statuses or errors:');
  for (const r of rows.filter((x) => !x.s.statusOk && !(x.expect === 'answer' && ['not_in_content', 'off_topic'].includes(x.s.status)))) console.log(`  [${r.expect} -> ${r.s.status}] ${r.message}${r.error ? '  (' + r.error + ')' : ''}`);

  table({ 'v2 (old site, BM25 top 4)': v2.summary, 'v5 (old site, hybrid 5)': v5.summary, [BM25_ONLY ? 'v6 BM25 only' : `v6 (new index, top ${TOP_K})`]: summary });
  for (const [name, v] of [['v2', v2], ['v5', v5]]) {
    console.log(`\n${name} (re-scored): wrong refusals: ${v.rows.filter((x) => x.expect === 'answer' && ['not_in_content', 'off_topic'].includes(x.s.status)).map((x) => x.message).join(' | ') || 'none'}`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
