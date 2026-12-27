'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const multi = require('../web/multiscan.js');
const { sheet, measure } = require('../scripts/eval-lines33.cjs');

// The new --fresh validation set is kept separate from regression tests.
for (const [kind, index] of [['perspective', 2], ['short', 7], ['faded', 4]]) {
  test('Locate individual projected staff angles and preserve overlay coordinates: ' + kind, () => {
    const sample = sheet(kind, index, true);
    const { image, rows, gap } = sample;
    const pixels = image.data.slice();
    assert.equal(multi.bands(image).length, rows.length);
    const scan = multi.recognize(image);
    const { notes, staves, xml } = scan.result;
    assert.equal(staves.length, rows.length);
    assert.equal(scan.image.width, image.width);
    assert.equal(scan.image.height, image.height);
    assert.deepEqual(image.data, pixels);
    for (const [i, s] of staves.entries()) {
      const row = rows[i];
      assert.ok(Math.abs(s.slope - row.slope) < 0.008);
      assert.ok(Math.abs(s.lines[2] - row.center) < gap / 3);
      const local = notes.filter(n => n.staff === i);
      assert.equal(local.length, row.notes.length);
      for (const [j, note] of local.entries()) {
        const target = row.notes[j];
        const expectedY = row.center + (2 - (target.pitch - 30) / 2) * gap +
          (target.x - image.width / 2) * row.slope;
        assert.ok(Math.abs(note.x - target.x) < gap * 0.65);
        assert.ok(Math.abs(note.y - expectedY) < gap * 0.5);
      }
    }
    assert.equal(xml.match(/<note>/g).length, notes.length);
    assert.equal(measure(sample).exact, 1);
  });
}

test('Five rows of aligned but interrupted heading strokes are not an empty staff', () => {
  for (const i of [0, 4, 8]) {
    const sample = sheet('clutter', i, true);
    assert.equal(multi.bands(sample.image).length, 1);
    assert.equal(measure(sample).extra, 0);
    assert.equal(multi.recognize(sample.image).multi, false);
  }
});

test('Recover the last beats of a sparse reading without treating the heading as music', () => {
  const sample = sheet('clutter', 38);
  const { image, rows } = sample;
  assert.equal(multi.bands(image).length, 1);
  const { result } = multi.recognize(image);
  assert.equal(result.staves.length, 1);
  assert.ok(result.notes.every(n => n.staff === 0));
  const expected = rows[0].notes;
  assert.equal(result.notes.length, expected.length);
  for (const [i, n] of result.notes.entries()) {
    assert.equal(n.octave * 7 + 'CDEFGAB'.indexOf(n.step), expected[i].pitch);
    assert.equal(n.type, expected[i].type);
    assert.ok(Math.abs(n.x - expected[i].x) <= 0.67 * sample.gap);
  }
  assert.equal(measure(sample).exact, 1);
});

test('A wide crop can contain two systems, with the second sloping in the opposite direction', () => {
  const width = 1880, height = 405;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const centers = [100, 300], drops = [-31, 23];
  for (let x = 30; x < width - 30; x++) {
    for (const [i, center] of centers.entries()) {
      const offset = Math.round((x / width - 0.5) * drops[i]);
      for (let k = -2; k <= 2; k++) {
        const p = ((center + offset + k * 14) * width + x) * 4;
        data[p] = data[p + 1] = data[p + 2] = 50;
      }
    }
  }
  const bands = multi.bands({ width, height, data });
  assert.deepEqual(bands.map(r => r.mid), centers);
  assert.deepEqual(bands.map(r => Math.round(r.slope * width)), drops);
});
