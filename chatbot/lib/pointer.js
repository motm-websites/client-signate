/* "Page pointer": when the model refuses but retrieval clearly hit one page, the visitor gets a server-written sentence
   (texts.json pagePointer) and a link to that page instead of "not available". No model text, so nothing invented.
     const { pointerFeatures, pointerFor } = require('./pointer');
     pointerFor(question, hits, chunks, { minCos, coverage })  ->  { url, features } | null
   hits = retriever.searchExplained(question) (best first); chunks = all chunks of the index. A pointer needs ALL of:
     1. BM25's #1 chunk and dense search's #1 chunk are on the SAME page (both among the hits),
     2. the question's content words (stop and filler words removed) appear in that page's headings: page title,
        section paths and "#" heading lines of all its chunks; share >= coverage (1 = every word),
     3. dense #1's cosine >= minCos.
   The link is the page itself (no #anchor). Thresholds: config/indexer.json chat.pointer, tuned with
   eval/pointer-tune.js (2026-12-14: coverage 1, min_cos 0.30 -> 0 pointers on off-topic/unknown questions). */
'use strict';

const { terms, stem } = require('./retrieve');

// words that say how something is asked, not what about (stemmed like the index)
const FILLER = new Set('tell about work need there any much many long often should could would please know explain give list show use used using get have has offer provide help type kind more info information detail details something thing things doe'.split(' ').map(stem));

const pageOf = (url) => url.split('#')[0];
const headings = new WeakMap(); // chunks array -> Map(page -> Set of heading stems)
function pageHeadings(chunks) {
  if (!headings.has(chunks)) {
    const m = new Map();
    for (const c of chunks) {
      const s = m.get(pageOf(c.url)) || new Set();
      for (const t of terms([c.title || '', ...(c.section || []), ...(c.text.match(/^#+ .+$/gm) || [])].join(' '))) s.add(t);
      m.set(pageOf(c.url), s);
    }
    headings.set(chunks, m);
  }
  return headings.get(chunks);
}

function pointerFeatures(question, hits, chunks) {
  const words = [...new Set(terms(question))].filter((t) => !FILLER.has(t));
  const b = hits.find((h) => h.bm25Rank === 1);
  const d = hits.find((h) => h.denseRank === 1);
  const page = d ? pageOf(d.chunk.url) : null;
  const samePage = !!(b && d && pageOf(b.chunk.url) === page);
  const H = page ? pageHeadings(chunks).get(page) || new Set() : new Set();
  const covered = words.filter((t) => H.has(t));
  return { words, missing: words.filter((t) => !H.has(t)), samePage, coverage: words.length ? covered.length / words.length : 0, cos: d ? d.cos : 0, url: page };
}

function pointerFor(question, hits, chunks, rule) {
  const f = pointerFeatures(question, hits, chunks);
  const ok = f.samePage && f.words.length > 0 && f.coverage >= rule.coverage && f.cos >= rule.minCos;
  return ok ? { url: f.url, features: f } : null;
}

module.exports = { pointerFeatures, pointerFor, FILLER };

if (require.main === module) { // node chatbot/lib/pointer.js
  const assert = require('assert');
  const a = { title: 'Motor Monitoring for Steel & Metals Plants', section: [], text: '## Keep Every Critical Drive Running\nbody', url: '/industries/steel-metals/' };
  const b = { title: 'Motor Monitoring for Steel & Metals Plants', section: ['Steel & Metals: Frequently Asked Questions'], text: 'Q: ...', url: '/industries/steel-metals/#faq' };
  const other = { title: 'Contact', section: [], text: '## Contact', url: '/#contact' };
  const chunks = [a, b, other];
  const hits = (o = {}) => [{ chunk: a, bm25Rank: o.bm ?? 2, denseRank: 1, cos: o.cos ?? 0.5 }, { chunk: o.bmChunk || b, bm25Rank: 1, denseRank: 3, cos: 0.4 }];
  const rule = { minCos: 0.3, coverage: 1 };
  const p = pointerFor('Tell me about steel plants', hits(), chunks, rule);
  assert.ok(p && p.url === '/industries/steel-metals/', 'same page, all words in its headings, link without #');
  assert.ok(pointerFor('steel critical drive questions', hits(), chunks, rule), 'headings of all chunks of the page count');
  assert.ok(!pointerFor('steel prices', hits(), chunks, rule), 'a word not in the headings');
  assert.ok(!pointerFor('steel', hits({ bmChunk: other }), chunks, rule), 'BM25 and dense #1 on different pages');
  assert.ok(!pointerFor('steel', hits({ cos: 0.2 }), chunks, rule), 'cosine too low');
  assert.ok(!pointerFor('what is it', hits(), chunks, rule), 'no content words');
  console.log('pointer: ok');
}
