'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const full = require('../web/enhance.js');
const multi = require('../web/multiscan.js');
const { page, measure } = require('../scripts/eval-multiline.cjs');

// Use development fixtures, not the separate final benchmark sequence.
const fixtures = Array.from({ length: 5 }, (_, i) => page(i, 2));
const target = fixtures[4];

test('rescue a faded and slanted system and keep all notes in photograph coordinates', () => {
  const { image, rows, gap } = target;
  const before = image.data.slice();
  assert.equal(multi.bands(image).length, 3);
  const baseline = measure(target, 'auto');
  const after = measure(target, 'auto', multi);
  assert.ok(after.hits > baseline.hits);
  assert.equal(after.detected, 3);
  assert.equal(after.exact, 1);
  const scan = multi.recognize(image);
  assert.equal(scan.multi, true);
  assert.equal(scan.rows, 3);
  assert.equal(scan.image.width, image.width);
  assert.equal(scan.image.height, image.height);
  assert.deepEqual(image.data, before);
  const {notes, xml, warnings} = scan.result;
  for (const n of notes) {
    assert.ok(n.x >= 0 && n.x < image.width);
    assert.ok(Math.abs(rows[n.staff].center - n.y) < 5 * gap);
  }
  const measures = [...new Set(notes.map(n => n.measure))];
  assert.deepEqual(measures, Array.from({ length: measures.length }, (_, i) => i + 1));
  assert.equal(xml.match(/<measure number=/g).length, measures.length);
  assert.equal(xml.match(/<note>/g).length, notes.length);
  assert.equal(new Set(warnings).size, warnings.length);
  assert.ok(warnings.some(w => w.includes('各行按同一旋律')));
});

test('single rows and forced enhancement modes retain the old recognition result', () => {
  const row = target.rows.find(r => {
    try { return !!full.recognize(r.image); } catch (_) { return false; }
  });
  assert.ok(row);
  assert.ok(multi.bands(row.image).length <= 1);
  for (const mode of ['original', 'enhanced', 'auto']) {
    const input = mode === 'auto' ? row.image : target.image;
    let expected;
    try { expected = full.recognize(input, {}, mode); }
    catch (err) { assert.throws(() => multi.recognize(input, {}, mode), {message:err.message}); continue; }
    const actual = multi.recognize(input, {}, mode);
    assert.equal(actual.multi, false);
    assert.deepEqual(actual.result, expected.result);
    assert.equal(actual.used, expected.used);
  }
});

test('refuse blank pages and preserve invalid-mode errors', () => {
  const image = { width: 256, height: 240, data: new Uint8ClampedArray(256 * 240 * 4).fill(255) };
  assert.deepEqual(multi.bands(image), []);
  assert.throws(() => multi.recognize(image), /谱线|staff/i);
  assert.throws(() => multi.recognize(image, {}, 'unrecognized'), RangeError);
});

test('browser imports preserve the unread middle system and localize the warnings', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const browser = vm.createContext({ Uint8ClampedArray, document: { documentElement: { lang: 'en' } } });
  for (const file of ['engine-i18n', 'omr', 'model', 'enhance', 'multiscan']) {
    vm.runInContext(fs.readFileSync(require.resolve('../web/' + file + '.js'), 'utf8'), browser);
  }
  const { gap, image } = target;
  const { width, height } = image;
  const data = image.data.slice();
  const row = multi.bands(image)[1];
  // Replace the middle line with a blank staff, retaining its photographed tilt.
  for (let x = 0; x < width; x++) {
    const center = Math.round(row.mid + (x - width / 2) * row.slope);
    for (let k = -5 * gap; k < 5 * gap; k++) {
      const ink = k % gap === 0 && Math.abs(k) <= 2 * gap && x > 2 * gap && x < width - 2 * gap;
      const i = 4 * ((center + k) * width + x);
      data[i] = data[i + 1] = data[i + 2] = ink ? 225 : 249;
    }
  }
  const { result } = browser.ScoreMultiScan.recognize({ width, height, data }, { beats: 3, beatType: 4 });
  assert.equal(result.staves.length, 3);
  assert.ok(result.notes.every(n => n.staff !== 1));
  assert.ok(result.notes.some(n => n.staff === 2));
  assert.match(result.xml, /<beats>3<\/beats>/);
  assert.ok(result.warnings.includes('No notes were detected on staff 2.'));
  assert.equal(result.warnings.filter(w => w.startsWith('The duration in measure')).length, 1);
  assert.ok(result.warnings.every(w => !/[\u4e00-\u9fff]/.test(w)));
});
