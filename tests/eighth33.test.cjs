'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognize } = require('../web/omr.js');

// A short repeated-note exercise. Place a staff line in the narrow space
// between two beams. At lower resolution the three strokes touch.
function exercise(g, dir, { brokenTip = false, detached = false } = {}) {
  const width = 44 * g, height = 14 * g;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  function paint(x0, y0, x1, y1, accept = () => true) {
    for (let y = Math.ceil(y0 * g); y <= y1 * g; y++) {
      for (let x = Math.ceil(x0 * g); x <= x1 * g; x++) {
        if (accept(x / g, y / g)) {
          const i = (y * width + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 28;
        }
      }
    }
  }
  for (let y = 5; y <= 9; y++) paint(1, y - 0.10, 43, y + 0.10);
  const base = dir > 0 ? 9 : 5;
  const stem = x => x + dir * 0.54;
  for (const x of [5, 9, 15, 20, 26, 32, 39]) {
    paint(x - 1, base - 1, x + 1, base + 1, (u, v) => {
      const a = u - x, b = v - base;
      return ((a - 0.31 * b) / 0.62) ** 2 + ((b + 0.31 * a) / 0.47) ** 2 <= 1;
    });
    const tip = base - dir * (x === 39 && brokenTip ? 2.62 : 3.38);
    paint(stem(x) - 0.064, Math.min(base, tip), stem(x) + 0.064, Math.max(base, tip));
  }
  for (const [x1, x2, depth] of [[5, 9, 2], [15, 20, 1], [26, 32, 2]]) {
    const z = detached && x1 === 26 ? 5.1 : 3.38;
    for (let k = 0; k < depth; k++) {
      const center = base - dir * (z - k * 0.76);
      paint(stem(x1), center - 0.25, stem(x2), center + 0.25);
    }
  }
  if (brokenTip) {
    // A tapered arc with a short white break near the stem's far end.
    // Measure the shoulder from the flag, not from the interrupted stem.
    for (let k = 0; k <= 4 * g; k++) {
      const t = k / (4 * g);
      const x = stem(39) + 0.93 * Math.sin(2.38 * t);
      const y = base - dir * (3.56 - 2.03 * t);
      const r = 0.23 - 0.15 * t;
      paint(x - r, y - r, x + r, y + r, (u, v) => (u - x) ** 2 + (v - y) ** 2 < r * r);
    }
  }
  return { data, width, height };
}

for (const dir of [-1, 1]) {
  test('Distinguish double beams across staff lines from singles and quarters, stem ' + dir, () => {
    for (const g of [10, 14, 20]) {
      const { notes, xml } = recognize(exercise(g, dir), { advanced: true, beats: 6 });
      assert.deepEqual(notes.map(n => n.duration), [0.25, 0.25, 0.5, 0.5, 0.25, 0.25, 1]);
      assert.deepEqual(notes.map(n => n.beams.length), [2, 2, 1, 1, 2, 2, 0]);
      assert.equal(xml.match(/<beam number="2">begin/g).length, 2);
    }
  });
}

test('Detached parallel strokes above two quarters cannot create sixteenths', () => {
  const { notes } = recognize(exercise(14, 1, { detached: true }), { advanced: true });
  assert.deepEqual(notes.slice(-3).map(n => n.type), ['quarter', 'quarter', 'quarter']);
});

test('A short break below a curved flag does not erase it or create a false beam', () => {
  for (const dir of [-1, 1]) {
    const { notes } = recognize(exercise(14, dir, { brokenTip: true }), { advanced: true });
    const last = notes[notes.length - 1];
    assert.equal(last.type, 'eighth');
    assert.deepEqual(last.beams, []);
    assert.equal(last.duration, 0.5);
  }
});
