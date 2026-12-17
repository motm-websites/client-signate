#!/usr/bin/env node
/* Indexer phase 2: embed chatbot/data/chunks.json into chatbot/data/index.json (snowflake-arctic-embed2 via Ollama).
     node chatbot/indexer/chunk.js && node chatbot/indexer/index.js
   Incremental: a chunk is re-embedded only when its text changes (key = model + sha256 of the embedded text).
   Deleted chunks drop out. The new index is written to a temp file and renamed over the old one, so a reader
   never sees a half-written index. Needs Ollama on localhost:11434 with snowflake-arctic-embed2 pulled. */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');
const { normalize } = require('../lib/normalize');
const { embed } = require('../lib/retrieve');

const DATA = path.join(__dirname, '..', 'data');
const CHUNKS = path.join(DATA, 'chunks.json');
const OUT = path.join(DATA, 'index.json');
// arctic-embed2: queries get "query: ", documents no prefix (model card, config_sentence_transformers.json)
const MODEL = { name: 'snowflake-arctic-embed2', query_prefix: 'query: ', doc_prefix: '', num_ctx: 8192 };
const BATCH = 16;

const docInput = (c) => MODEL.doc_prefix + normalize(c.text);
const keyOf = (c) => crypto.createHash('sha256').update(MODEL.name + '\n' + docInput(c)).digest('hex');

async function main() {
  const t0 = Date.now();
  const { chunks } = JSON.parse(fs.readFileSync(CHUNKS, 'utf8'));
  assert.ok(chunks.length && new Set(chunks.map((c) => c.id)).size === chunks.length, 'chunk ids are unique');

  // vectors from the previous index, by embedding key
  const cache = new Map();
  let prevKeys = [];
  if (fs.existsSync(OUT)) {
    const prev = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    prevKeys = prev.keys;
    if (prev.model && prev.model.name === MODEL.name) prev.chunks.forEach((c, i) => cache.set(prev.keys[i], prev.vectors[i]));
  }

  const keys = chunks.map(keyOf);
  const todo = [...new Set(keys.filter((k) => !cache.has(k)))];
  const inputOf = new Map(chunks.map((c, i) => [keys[i], docInput(c)]));
  let maxTokens = 0;
  const te = Date.now();
  for (let i = 0; i < todo.length; i += BATCH) {
    const batch = todo.slice(i, i + BATCH);
    // truncate off: a chunk longer than the context window fails loudly instead of being cut silently
    const r = await embed(MODEL.name, batch.map((k) => inputOf.get(k)), { truncate: false, numCtx: MODEL.num_ctx });
    r.embeddings.forEach((v, j) => cache.set(batch[j], v));
    maxTokens = Math.max(maxTokens, r.prompt_eval_count || 0);
    process.stdout.write(`\rembedded ${Math.min(i + BATCH, todo.length)}/${todo.length}`);
  }
  if (todo.length) process.stdout.write('\n');
  const embedMs = Date.now() - te;

  const vectors = keys.map((k) => cache.get(k));
  assert.ok(vectors.every((v) => Array.isArray(v) && v.length === vectors[0].length), 'every chunk has a vector of the same size');
  const index = { builtBy: 'chatbot/indexer/index.js', builtAt: new Date().toISOString(), model: { ...MODEL, dims: vectors[0].length }, chunks, keys, vectors };
  const tmp = OUT + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(index));
  fs.renameSync(tmp, OUT); // atomic replace on the same volume

  const reused = chunks.length - todo.length;
  const now = new Set(keys);
  const removed = prevKeys.filter((k) => !now.has(k)).length;
  console.log(`${chunks.length} chunks: ${todo.length} embedded (${(embedMs / 1000).toFixed(1)} s), ${reused} reused, ${removed} removed (no longer in chunks.json)`);
  console.log(`dims ${vectors[0].length}${todo.length ? `, largest batch ${maxTokens} tokens` : ''}; total ${((Date.now() - t0) / 1000).toFixed(1)} s; wrote ${path.relative(path.join(DATA, '..', '..'), OUT)} (${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB)`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
