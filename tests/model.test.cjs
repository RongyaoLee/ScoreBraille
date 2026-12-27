'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const training = require('../scripts/train-selector.cjs');
const model = require('../web/model.js');
const selector = require('../web/enhance.js');
const omr = require('../web/omr.js');

test('Synthetic data labels are deterministic with independent training and holdout seeds', () => {
  const { train, trainSeed, holdoutSeed } = training.config;
  assert.ok(trainSeed + train <= holdoutSeed);
  assert.equal(model.samples, train);
  assert.ok(model.pairs > 10 && model.pairs < train);
  const a = training.exercise(trainSeed);
  assert.deepEqual(training.exercise(trainSeed), a);
  assert.notDeepEqual(training.exercise(holdoutSeed).label, a.label);
});

test('Pairwise trainer learns opposite labels and reports false positives', () => {
  const pairs = [-1, -0.3, 0.1, 0.8].map(delta => ({ delta, features: [delta] }));
  const fit = training.fit(pairs);
  assert.ok(training.predict(fit, [1]) > 0);
  assert.ok(training.predict(fit, [-1]) < 0);
  const n = { x: 20, type: 'half', step: 'A', octave: 4 };
  const extra = training.outcome({ notes: [n, n] }, [n], 12, 1);
  assert.equal(extra.exact, 0);
  assert.equal(extra.hits, 1);
  assert.equal(extra.f1, 2 / 3);
});

test('The packaged browser and CommonJS models make the same choices as offline inference', () => {
  const browser = { StaffOMR: omr };
  for (const f of ['model.js', 'enhance.js']) {
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../web', f), 'utf8'), browser);
  }
  const signs = new Set();
  let compared = 0;
  // Fresh seeds, separate from both the fit and the reported benchmark.
  for (let seed = 910430; seed < 910600 && (compared < 4 || signs.size < 2); seed++) {
    const row = training.sample(seed);
    if (!row.features) continue;
    assert.equal(row.features.length, model.dimensions);
    const score = model.predict(row.features);
    assert.ok(Number.isFinite(score));
    assert.equal(browser.ScoreModel.predict(row.features), score);
    const { image } = training.exercise(seed);
    const chosen = selector.recognize(image);
    assert.equal(chosen.used, score > 0 ? 'enhanced' : 'original');
    assert.equal(chosen.disagreement, true);
    assert.equal(browser.ScoreEnhance.recognize(image).result.xml, chosen.result.xml);
    signs.add(chosen.used);
    compared++;
  }
  assert.equal(signs.size, 2);
});
