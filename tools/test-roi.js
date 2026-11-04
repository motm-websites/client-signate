// Checks the ROI calculator maths: node tools/test-roi.js
const assert = require('assert');
const { INDUSTRIES, results } = require('../assets/js/roi.js');

const r = results(100000, 40, 20000);
assert.strictEqual(r.savings, 40000);
assert.strictEqual(r.net, 20000);
assert.strictEqual(r.paybackMonths, 6);
assert.strictEqual(r.roiPct, 100);
assert.strictEqual(results(0, 40, 1000).paybackMonths, null); // no savings, no payback
assert.strictEqual(results(1000, 40, 0).roiPct, null);        // no investment, ROI undefined

const defaults = (k) => Object.fromEntries(INDUSTRIES[k].inputs.map((f) => [f.id, f.value]));
assert.strictEqual(INDUSTRIES['steel-metals'].exposure(defaults('steel-metals')), 4 * 8 * 25000 * 0.6);
assert.strictEqual(INDUSTRIES['oil-gas'].exposure(defaults('oil-gas')), 3 * 12 * 500 * 60);
assert.strictEqual(INDUSTRIES['chemicals'].exposure(defaults('chemicals')), 3 * (1 * 10 * 8000 + 20000));
assert.strictEqual(INDUSTRIES['power-energy'].exposure(defaults('power-energy')), 2 * (100 * 10 * 50 + 40000));
assert.strictEqual(INDUSTRIES['cement-mining'].exposure(defaults('cement-mining')), 3 * (12 * 150 * 60 + 25000));
assert.strictEqual(INDUSTRIES['water-wastewater'].exposure(defaults('water-wastewater')), 4 * (15000 + 24 * 400));
for (const k of Object.keys(INDUSTRIES)) {
  const ids = INDUSTRIES[k].inputs.map((f) => f.id);
  assert.ok(ids.includes('avoid') && ids.includes('invest'), k + ' missing shared inputs');
}
console.log('roi ok');
