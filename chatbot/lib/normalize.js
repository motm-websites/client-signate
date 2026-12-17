/* Text normalisation shared by the indexer and (later) the API, so stored chunks, user questions and
   quote/grounding checks all compare the same characters.
     normalize(text)  unicode minus → "-", NBSP-type spaces → " ", "60 °C" → "60°C"; keeps line breaks */
'use strict';

function normalize(s) {
  return String(s)
    .replace(/[   ]/g, ' ')        // no-break spaces
    .replace(/−/g, '-')                      // unicode minus sign
    .replace(/[ \t]*°[ \t]*([CF])\b/g, '°$1');      // "60 °C" / "60° C" → "60°C"
}

module.exports = { normalize };

if (require.main === module) {
  const assert = require('assert');
  assert.strictEqual(normalize('IP66, −10 to +60 °C'), 'IP66, -10 to +60°C');
  assert.strictEqual(normalize('-10 to +60°C'), '-10 to +60°C');
  assert.strictEqual(normalize('a b c'), 'a b c');
  assert.strictEqual(normalize('line 1\nline 2'), 'line 1\nline 2');
  console.log('normalize: ok');
}
