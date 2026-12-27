'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const multi = require('../web/multiscan.js');
const { fixture } = require('../scripts/eval-texture.cjs');

for (const kind of ['weave', 'grain', 'ruled']) {
  test('Reject non-musical rows before and after enhancement: ' + kind, () => {
    for (const index of [0, 4, 7]) {
      const image = fixture(kind, index, true);
      for (const advanced of [false, true]) {
        assert.throws(() => multi.recognize(image, { advanced }), /谱线|未识别|staff/i);
      }
    }
  });
}

for (const kind of ['single', 'faded', 'narrow']) {
  test('A single note is sufficient on a real five-line staff: ' + kind, () => {
    for (const index of [0, 4, 7]) {
      const image = fixture(kind, index, true);
      const before = image.data.slice();
      for (const advanced of [false, true]) {
        const { result } = multi.recognize(image, { advanced });
        assert.equal(result.staves.length, 1);
        assert.deepEqual(result.notes.map(n => [n.step, n.octave, n.duration]), [['G', 4, 1]]);
      }
      assert.deepEqual(image.data, before);
    }
  });
}
