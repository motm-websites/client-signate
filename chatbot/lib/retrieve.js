/* Query side of the index (chatbot/data/index.json): hybrid BM25 + snowflake-arctic-embed2, fused with RRF.
   Shared by the eval and (later) the API. Questions and chunks both go through lib/normalize.js.
     const r = await createRetriever();  const top = await r.search('How long does installation take?', 5);
   createRetriever() returns { search(q, k), bm25(q), dense(q), chunks }; each result is a chunk from index.json. */
'use strict';

const fs = require('fs');
const path = require('path');
const { normalize } = require('./normalize');

const INDEX = path.join(__dirname, '..', 'data', 'index.json');
const OLLAMA = process.env.OLLAMA_URL || 'http://localhost:11434';
const RRF_K = 60;

/* ---------- embeddings ---------- */
// defaults are the eval/indexer settings; the API passes its own url, keep_alive (-1) and a short timeout
async function embed(model, input, { truncate = false, numCtx = 8192, url = OLLAMA, keepAlive = '30m', timeoutMs = 300000 } = {}) {
  const res = await fetch(`${url}/api/embed`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input, truncate, keep_alive: keepAlive, options: { num_ctx: numCtx } }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Ollama embed: ${data.error || res.status}`);
  return data;
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }; // unit-length vectors

/* ---------- BM25 (k1 1.2, b 0.75) with light stemming; same scheme as the eval ---------- */
const STOP = new Set('a an and are as at be by can do does for from how i in is it its me my of on or our the this to we what when which who will with you your'.split(' '));
// shortcut: crude suffix stripping (install/installation, motor/motors); swap for a real stemmer if recall lags
function stem(w) {
  if (w.length <= 4 || /\d/.test(w)) return w;
  for (const [suf, rep] of [['ations', ''], ['ation', ''], ['ments', ''], ['ment', ''], ['ings', ''], ['ing', ''], ['ies', 'y'], ['ed', '']]) {
    if (w.endsWith(suf) && w.length - suf.length >= 3) return w.slice(0, -suf.length) + rep;
  }
  return w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
}
const terms = (s) => (normalize(s).toLowerCase().match(/[a-z0-9]+/g) || []).filter((t) => !STOP.has(t)).map(stem);

function bm25Index(chunks) {
  const docs = chunks.map((c) => {
    const tf = new Map();
    for (const t of terms(c.text)) tf.set(t, (tf.get(t) || 0) + 1);
    return { tf, len: [...tf.values()].reduce((a, x) => a + x, 0) };
  });
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length;
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
  // returns chunk positions with a positive score, best first
  return (query) => {
    const q = [...new Set(terms(query))];
    return docs.map((d, i) => {
      let s = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (docs.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
        s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.len / avg));
      }
      return { i, s };
    }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.i);
  };
}

function rrf(...rankings) {
  const score = new Map();
  for (const ranked of rankings) ranked.forEach((i, r) => score.set(i, (score.get(i) || 0) + 1 / (RRF_K + r + 1)));
  return [...score].sort((a, b) => b[1] - a[1]).map(([i]) => i);
}

async function createRetriever(file = INDEX, embedOpts = {}) {
  const idx = JSON.parse(fs.readFileSync(file, 'utf8'));
  const { chunks, vectors, model } = idx;
  if (chunks.length !== vectors.length) throw new Error('index.json: chunks and vectors differ in length');
  const bm = bm25Index(chunks);
  const queryVec = async (q) => (await embed(model.name, model.query_prefix + normalize(q).trim(), { ...embedOpts, truncate: true })).embeddings[0];
  const denseRank = (qv) => vectors.map((v, i) => ({ i, s: dot(qv, v) })).sort((a, b) => b.s - a.s).map((x) => x.i);
  return {
    chunks, model, builtAt: idx.builtAt,
    bm25: (q) => bm(q).map((i) => chunks[i]),
    dense: async (q) => denseRank(await queryVec(q)).map((i) => chunks[i]),
    // hybrid: BM25 (positive scores only) + dense, fused with RRF
    search: async (q, k = 5) => (await searchExplained(q, k)).map((h) => h.chunk),
    // the same, with the evidence: each hit's rank in BM25 (null = no term matched) and in dense search, and its cosine
    searchExplained
  };
  async function searchExplained(q, k = 5) {
    const b = bm(q);
    const qv = await queryVec(q);
    const scored = vectors.map((v, i) => ({ i, s: dot(qv, v) })).sort((x, y) => y.s - x.s);
    const d = scored.map((x) => x.i);
    const cos = new Map(scored.map((x) => [x.i, x.s]));
    return rrf(b, d).slice(0, k).map((i) => ({ chunk: chunks[i], bm25Rank: b.indexOf(i) + 1 || null, denseRank: d.indexOf(i) + 1, cos: cos.get(i) }));
  }
}

module.exports = { createRetriever, embed, rrf, stem, terms, STOP, INDEX };
