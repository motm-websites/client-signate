/* Answer checks (frozen at eval v6), shared by the eval and the API. No model calls.
     const site = siteContext(allChunkText, chunks);   // build once per index
     site.numbersOk(answer)  site.quoteOk(quote)  site.jf.filter(answer)
     classify(sentence, retrievedChunks, site)  ->  { how: grounded | reworded | real | short, why? }
     nonLatinOutput(raw)  ->  true when the reply must become the fixed English-only reply
   Numbers: every number in the text exists on the site. Quotes: on the site exactly, or as an unbroken run of 80% of
   their words. Sentences: backed by the retrieved chunks, else by the site (reworded), else "real" (an addition). */
'use strict';

const { normalize } = require('./normalize');
const { stem, STOP } = require('./retrieve');
const { createJudgementFilter } = require('./judgement-filter');

const KEY_STOP = new Set([...STOP, 'also', 'not', 'no', 'yes', 'there', 'their', 'they', 'has', 'have', 'been', 'into', 'than', 'then', 'that', 'these', 'those', 'such', 'so', 'each', 'any', 'all', 'more', 'most', 'other', 'only', 'one', 'up', 'out', 'about', 'via', 'per', 'over', 'signate']);
const NUM = /\d+(?:[.,]\d+)*/g;
const NON_LATIN = /[\u0370-\u1fff\u2c00-\uffff]/; // same ranges chat-server/chat.js uses on answers
// calibrated on the 30 flagged v3 sentences: rewordings scored 67-79%, additions without judgement words 50% or less
const BLOCK_SHARE = 0.6;

const words = (s) => String(s).toLowerCase().match(/[a-z0-9]+/g) || [];
const keyStems = (sentence) => [...new Set(words(sentence).filter((t) => t.length >= 3 && !KEY_STOP.has(t) && !/^\d/.test(t)).map(stem))];

function sentencesOf(answer) {
  return answer.split(/(?<=[.!?])\s+|\n+/).map((s) => s.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean);
}

// "exact" = the whole sentence is one run in a block; "80%" = 80% of its words as one unbroken run;
// "keywords" = all its numbers and all its content words appear in the blocks; otherwise flagged
const wordCache = new WeakMap(); // index chunks already carry a numeric `words` field
function groundSentence(sentence, blocks) {
  const w = words(sentence);
  if (w.length < 3) return 'short';
  let best = 0;
  for (const b of blocks) {
    const bw = wordCache.get(b) || wordCache.set(b, words(normalize(b.text))).get(b);
    for (let i = 0; i < bw.length; i++) {
      for (let s = 0; s < w.length; s++) {
        let n = 0;
        while (s + n < w.length && bw[i + n] === w[s + n]) n++;
        if (n > best) best = n;
      }
    }
  }
  if (best === w.length) return 'exact';
  if (best >= Math.ceil(w.length * 0.8)) return '80%';
  const text = normalize(blocks.map((b) => b.text).join('\n'));
  const nums = new Set(text.match(NUM) || []);
  const stems = new Set(words(text).map(stem));
  const numsOk = (sentence.match(NUM) || []).every((n) => nums.has(n) || nums.has(n.replace(/,/g, '')));
  const keys = words(sentence).filter((t) => t.length >= 3 && !KEY_STOP.has(t) && !/^\d/.test(t)).map(stem);
  return numsOk && keys.every((k) => stems.has(k)) ? 'keywords' : 'flagged';
}

// everything "on the site" is checked against one context, built once from the site text and its blocks
function siteContext(text, blocks) {
  text = normalize(text);
  const SITE = ' ' + words(text).join(' ') + ' ';
  const onSite = (ws) => SITE.includes(' ' + ws.join(' ') + ' ');
  const nums = new Set(text.match(NUM) || []);
  const runOnSite = (w, share) => {
    for (let L = w.length; L >= Math.ceil(w.length * share); L--) for (let i = 0; i + L <= w.length; i++) if (onSite(w.slice(i, i + L))) return true;
    return false;
  };
  return {
    numbersOk: (s) => (normalize(s).match(NUM) || []).every((n) => nums.has(n) || nums.has(n.replace(/,/g, ''))),
    quoteOk: (q) => { const w = words(normalize(q)); return w.length >= 2 && runOnSite(w, 0.8); },
    runOnSite,
    blockStems: blocks.map((b) => new Set(words(normalize((b.title || '') + ' ' + b.text)).map(stem))),
    jf: createJudgementFilter(text)
  };
}

// null = the site backs it (as an 80% run, or 60% of its content words in one block); else the reason it is "real"
function siteCheck(sentence, site) {
  const w = words(normalize(sentence));
  if (!site.numbersOk(sentence)) return 'number not on site';
  if (site.runOnSite(w, 0.8)) return null;
  const keys = keyStems(normalize(sentence));
  const share = Math.max(...site.blockStems.map((B) => keys.filter((k) => B.has(k)).length / (keys.length || 1)));
  return share >= BLOCK_SHARE ? null : `best site block has only ${Math.round(share * 100)}% of its key words`;
}

// grounded (retrieved blocks) | reworded (site backs it: false alarm) | real (an addition) | short
function classify(sentence, blocks, site) {
  const j = site.jf.problem(sentence);
  if (j) return { how: 'real', why: `judgement word "${j}" not used this way on the site` };
  const g = groundSentence(sentence, blocks);
  if (g === 'short') return { how: 'short' };
  if (g !== 'flagged') return { how: 'grounded' };
  const why = siteCheck(sentence, site);
  return why ? { how: 'real', why } : { how: 'reworded' };
}

// a non-Latin answer, or a reply cut off mid-JSON in a non-Latin script, is never shown
function nonLatinOutput(raw) {
  let o = null;
  try { o = JSON.parse(raw); } catch (e) { /* invalid JSON */ }
  const text = o ? (o.status === 'answered' ? o.answer : '') : String(raw || '');
  return NON_LATIN.test(text);
}

// output format, ported from chat-server/chat.js passesChecks (copied, not imported), without its length limit:
// length is handled by trimAnswer and never causes a retry or refusal. Language and numbers are separate checks
// (nonLatinOutput, site.numbersOk). Returns a problem code or null.
const META = /\b(not (been )?(mentioned|stated|specified|listed|covered|provided)|no (mention|information|details?) (of|on|about)|available information|provided (content|information)|the website (does|doesn't)|website content|knowledge base)\b/i;
function formatProblem(answer, { contactEmail = '' } = {}) {
  if (!answer) return 'empty';
  if (/https?:\/\/|www\.|\]\(|<[a-z/!]|\*\*|^#+\s|`/im.test(answer)) return 'url-or-markup';
  const emails = answer.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
  if (emails.some((e) => e.replace(/\.+$/, '').toLowerCase() !== contactEmail.toLowerCase())) return 'email';
  if (META.test(answer)) return 'meta';
  return null;
}

// answers over maxWords are cut after the last full sentence (or list line) that fits; never mid-sentence.
// If even the first sentence is longer, the answer is kept whole (length never causes a refusal).
function trimAnswer(answer, maxWords) {
  const count = (s) => (s.trim().match(/\S+/g) || []).length;
  if (count(answer) <= maxWords) return answer;
  let cut = 0;
  for (const m of answer.matchAll(/[.!?](?=\s|$)|\n/g)) {
    if (count(answer.slice(0, m.index + 1)) > maxWords) break;
    cut = m.index + 1;
  }
  return cut ? answer.slice(0, cut).trim() : answer;
}

module.exports = { NON_LATIN, words, sentencesOf, groundSentence, siteContext, siteCheck, classify, nonLatinOutput, formatProblem, trimAnswer };

if (require.main === module) { // self-check: node chatbot/lib/checks.js
  const assert = require('assert');
  const block = { url: '/x/', text: 'SignaTE is a product of Tata Elxsi. It builds a 7-day AI baseline for each motor, then a live 0 to 100 health score. It works from -10 to +60°C.' };
  const site = siteContext(block.text, [block]);
  assert.ok(site.numbersOk('It works from -10 to +60 °C.') && !site.numbersOk('It costs 4321.'), 'numbers');
  assert.ok(site.quoteOk('SignaTE is a product of Tata Elxsi.') && !site.quoteOk('SignaTE costs 4321 dollars per motor'), 'quotes');
  assert.strictEqual(groundSentence('SignaTE is a product of Tata Elxsi.', [block]), 'exact');
  assert.strictEqual(classify('SignaTE costs 4321 dollars per motor.', [block], site).how, 'real');
  assert.strictEqual(classify('Yes, it is suitable for a dusty cement plant.', [block], site).how, 'real', 'judgement word');
  assert.strictEqual(classify('Yes, it.', [block], site).how, 'short');
  assert.ok(nonLatinOutput(JSON.stringify({ status: 'answered', answer: 'SignaTE एक उत्पाद है' })) && nonLatinOutput('{"status":"answered","answer":"एक') && !nonLatinOutput(JSON.stringify({ status: 'answered', answer: 'It reads -10 to +60°C.' })), 'language');
  assert.deepStrictEqual(sentencesOf('One. Two!\n- Three'), ['One.', 'Two!', 'Three']);
  const opt = { contactEmail: 'team@example.com' };
  assert.strictEqual(formatProblem('Email team@example.com for details.', opt), null);
  assert.strictEqual(formatProblem('Email sales@other.com.', opt), 'email');
  assert.strictEqual(formatProblem('See https://x.io now.', opt), 'url-or-markup');
  assert.strictEqual(formatProblem('This is **bold**.', opt), 'url-or-markup');
  assert.strictEqual(formatProblem('The price is not mentioned.', opt), 'meta');
  assert.strictEqual(formatProblem(Array(200).fill('word').join(' ') + '.', opt), null, 'length is not a format problem');
  const w = (n) => Array(n).fill('word').join(' ');
  assert.strictEqual(trimAnswer(w(10) + '. ' + w(5) + '.', 80), w(10) + '. ' + w(5) + '.', 'short answer unchanged');
  assert.strictEqual(trimAnswer(w(50) + '. ' + w(25) + '. ' + w(10) + '.', 80), w(50) + '. ' + w(25) + '.', 'cut after the last sentence that fits');
  assert.strictEqual(trimAnswer(w(85) + '. ' + w(5) + '.', 80), w(85) + '. ' + w(5) + '.', 'first sentence too long: kept whole');
  assert.strictEqual(trimAnswer('Faults:\n- ' + w(40) + '\n- ' + w(40) + '\n- ' + w(5), 80), 'Faults:\n- ' + w(40), 'lists cut at a line');
  assert.strictEqual(trimAnswer(w(77) + ' 2.5 kW. ' + w(5) + '.', 80), w(77) + ' 2.5 kW.', 'a decimal point is not a sentence end');
  assert.strictEqual(formatProblem('Installation takes under 2 hours.', opt), null);
  console.log('checks: ok');
}
