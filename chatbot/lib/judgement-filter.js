/* Server-side judgement-word filter: drops answer sentences that add a conclusion or benefit the site never states.
   A sentence is dropped when it uses a judgement word ("suitable", "ensures", "helps"...) in a phrase the site
   does not contain: no 3-word window around the word appears in the site text.
   No dependencies; reusable in the API:
     const { createJudgementFilter } = require('./lib/judgement-filter');
     const f = createJudgementFilter(knowledge.text);
     f.filter(answer)  ->  { answer: kept text or '', dropped: [{ sentence, word }] }
   An empty answer means nothing was left: the caller sends its fixed reply. */
'use strict';

const JUDGEMENT = /^(suitab\w*|ideal\w*|reliab\w*|improv\w*|reduc\w*|prevent(s|ed|ing)?|ensur\w*|help(s|ed|ing|ful)?|contribut\w*|proactiv\w*|efficien\w*|best|guarant\w*|optimi\w*|lower)$/;
const words = (s) => String(s).toLowerCase().match(/[a-z0-9]+/g) || [];
// sentence ends, and "- " list lines; keeps each sentence's original text
const sentencesOf = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

function createJudgementFilter(siteText) {
  const site = ' ' + words(siteText).join(' ') + ' ';
  const onSite = (ws) => site.includes(' ' + ws.join(' ') + ' ');

  // returns the first judgement word the site never uses in this phrase, or null
  function problem(sentence) {
    const w = words(sentence);
    for (let j = 0; j < w.length; j++) {
      if (!JUDGEMENT.test(w[j])) continue;
      if (![[j - 2, j + 1], [j - 1, j + 2], [j, j + 3]].some(([a, b]) => a >= 0 && b <= w.length && onSite(w.slice(a, b)))) return w[j];
    }
    return null;
  }

  function filter(answer) {
    const kept = [];
    const dropped = [];
    for (const sentence of sentencesOf(answer)) {
      const word = problem(sentence);
      if (word) dropped.push({ sentence, word }); else kept.push(sentence);
    }
    // list items stay on their own lines; prose sentences join with a space
    return { answer: kept.map((s, i) => (i && /^[-•]/.test(s) ? '\n' : i ? ' ' : '') + s).join(''), dropped };
  }

  return { problem, filter, JUDGEMENT };
}

module.exports = { createJudgementFilter, JUDGEMENT };

if (require.main === module) { // self-check: node chatbot/lib/judgement-filter.js
  const assert = require('assert');
  const f = createJudgementFilter('Detect faults before failure. Cut downtime. Extend asset life. It helps maintenance teams plan work.');
  assert.strictEqual(f.problem('Yes, IP66 is suitable for a dusty cement plant.'), 'suitable');
  assert.strictEqual(f.problem('It helps maintenance teams plan work.'), null, 'site phrase is kept');
  assert.strictEqual(f.problem('Preventive maintenance follows a fixed schedule.'), null, 'preventive is not a judgement word');
  const r = f.filter('SignaTE detects faults before failure. This makes it ideal for any plant.');
  assert.deepStrictEqual([r.answer, r.dropped.map((d) => d.word)], ['SignaTE detects faults before failure.', ['ideal']]);
  assert.strictEqual(f.filter('It ensures zero downtime.').answer, '', 'nothing left');
  assert.strictEqual(f.filter('Faults:\n- Rotor faults\n- Bearing faults').answer, 'Faults:\n- Rotor faults\n- Bearing faults', 'lists keep their lines');
  console.log('judgement-filter self-check passed');
}
