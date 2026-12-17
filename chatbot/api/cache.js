/* Verified-answer cache (API.md 3.8): exact match on the normalized question, no similarity matching.
   Holds only sha256 keys and the {reply, links} that were sent, never question text. LRU by Map insertion order.
     const c = createCache(500);  c.get(message, builtAt) -> {reply, links} | null;  c.set(message, builtAt, body);  c.clear() */
'use strict';

const crypto = require('crypto');
const { normalize } = require('../lib/normalize');

// "What is ESA?", "what is esa", " What is ESA ?? " -> one key
const keyOf = (message) => crypto.createHash('sha256')
  .update(normalize(String(message)).toLowerCase().replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim())
  .digest('hex');

function createCache(maxEntries) {
  const map = new Map();
  return {
    get(message, builtAt) {
      const k = keyOf(message);
      const e = map.get(k);
      if (!e || e.builtAt !== builtAt) return null; // an entry from another index build is never served
      map.delete(k); map.set(k, e); // most recently used goes last
      return JSON.parse(e.body);
    },
    set(message, builtAt, body) {
      const k = keyOf(message);
      map.delete(k);
      map.set(k, { builtAt, body: JSON.stringify(body) });
      while (map.size > maxEntries) map.delete(map.keys().next().value);
    },
    clear() { const n = map.size; map.clear(); return n; },
    get size() { return map.size; }
  };
}

module.exports = { createCache, keyOf };

if (require.main === module) { // self-check: node chatbot/api/cache.js
  const assert = require('assert');
  assert.strictEqual(keyOf('What is ESA?'), keyOf(' what is  esa ?? '));
  assert.notStrictEqual(keyOf('What is ESA?'), keyOf('What is MCSA?'));
  const c = createCache(2);
  c.set('a?', 't1', { reply: 'A', links: [] });
  assert.deepStrictEqual(c.get('A', 't1'), { reply: 'A', links: [] });
  assert.strictEqual(c.get('a', 't2'), null, 'other index build');
  c.set('b', 't1', { reply: 'B', links: [] });
  c.get('a', 't1'); // a is now most recent
  c.set('c', 't1', { reply: 'C', links: [] });
  assert.ok(c.get('a', 't1') && !c.get('b', 't1') && c.get('c', 't1'), 'least recently used is evicted');
  const got = c.get('a', 't1'); got.reply = 'changed';
  assert.strictEqual(c.get('a', 't1').reply, 'A', 'callers get a copy');
  assert.strictEqual(c.clear(), 2);
  console.log('cache: ok');
}
