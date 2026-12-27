'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognize } = require('../web/omr.js');

// Independent interval exercises. All coordinates are in staff spaces,
// with pitch specified in half-spaces above the bottom line.
function page(rows, g = 16) {
  const width = 64 * g, height = 15 * g * rows.length;
  const data = new Uint8ClampedArray(4 * width * height).fill(255);
  const truth = [];
  for (const [staff, row] of rows.entries()) {
    const { end = 62, slope = 0, weight = 0.12, symbols, beam, broken } = row;
    const base = 15 * staff + (row.bottom || 9);
    const shift = x => Math.round((x - width / 2) * slope);
    function paint(left, top, right, bottom, inside) {
      for (let x = Math.ceil(left * g); x <= right * g; x++) {
        for (let y = Math.ceil(top * g); y <= bottom * g; y++) {
          if (inside && !inside(x / g, y / g)) continue;
          const i = 4 * ((y + shift(x)) * width + x);
          data[i] = data[i + 1] = data[i + 2] = 30;
        }
      }
    }
    function line(x1, x2, y) { paint(x1, y - weight / 2, x2, y + weight / 2); }
    for (let j = 0; j < 5; j++) line(2, end, base - j);
    for (const x of [2, end - 2, end]) paint(x - 0.08, base - 4, x + 0.08, base);
    for (const [x, step] of symbols) {
      const y = base - step / 2, sign = step < 4 ? 1 : -1;
      for (let k = -2; k >= step; k -= 2) line(x - 1, x + 1, base - k / 2);
      for (let k = 10; k <= Math.min(step, row.ledgerLimit || 99); k += 2) line(x - 1, x + 1, base - k / 2);
      paint(x - 1, y - 1, x + 1, y + 1, (a, b) => {
        const u = a - x, v = b - y;
        return ((u - 0.28 * v) / 0.61) ** 2 + ((v + 0.28 * u) / 0.46) ** 2 <= 1;
      });
      const sx = x + sign * 0.54;
      if (row.noHighStem && step > 14) continue;
      paint(sx - 0.06, Math.min(y, y - sign * 3), sx + 0.06, Math.max(y, y - sign * 3),
        (_, b) => !broken || Math.abs(b - y + sign * 1.44) > 0.14);
      truth.push({ staff, pitch: 30 + step, x: x * g, y: y * g + shift(x * g) });
    }
    if (beam) paint(beam[0], base - 4.24, beam[1], base - 3.76);
  }
  return { image: { data, width, height }, truth };
}

function check({ image, truth }, advanced) {
  const { notes, staves } = recognize(image, { advanced });
  assert.equal(staves.length, truth.at(-1).staff + 1);
  assert.equal(notes.length, truth.length, 'no false notes from beams, ledger lines or double bars');
  for (const [i, n] of notes.entries()) {
    const target = truth[i];
    assert.equal(n.staff, target.staff);
    assert.equal(n.octave * 7 + 'CDEFGAB'.indexOf(n.step), target.pitch);
    assert.ok(Math.abs(n.x - target.x) <= 3 && Math.abs(n.y - target.y) <= 3);
  }
  return { notes, staves };
}

test('Very high notes require both descending stems and three ledger lines in advanced mode', () => {
  const symbols = [[8, 4], [18, 14], [25, 15], [33, 16], [40, 17], [50, 12], [55, 2]];
  for (const g of [8, 11, 16, 22]) {
    const read = (opts, advanced = true) => {
      const { image } = page([{ symbols, bottom: 10, ...opts }], g);
      return recognize(image, { advanced }).notes.map(n => n.step + n.octave);
    };
    const ordinary = ['B4', 'E6', 'C6', 'G4'];
    assert.deepEqual(read({}), ['B4', 'E6', 'F6', 'G6', 'A6', 'C6', 'G4']);
    assert.deepEqual(read({}, false), ordinary);
    assert.deepEqual(read({ noHighStem: true }), ordinary);
    assert.deepEqual(read({ ledgerLimit: 12 }), ordinary);
    assert.deepEqual(read({ ledgerLimit: 8 }), ordinary);
  }
});

test('Keep both a system whose beam touches a staff line and a short final system', () => {
  const sample = page([
    { symbols: [[7, 2], [17, 2], [27, 2], [39, 7]], beam: [7.5, 27.6] },
    { symbols: [[8, 3], [16, 8], [23, 5]], end: 28 }
  ]);
  check(sample, false);
  const { notes } = check(sample, true);
  assert.deepEqual(notes.map(n => n.type),
    ['eighth', 'eighth', 'eighth', 'quarter', 'quarter', 'quarter', 'quarter']);
});

test('Recover broken stems and multiple ledger lines without adding notes at double bars', () => {
  const sample = page([{ symbols: [[8, -4], [20, 12], [31, -5], [43, 13], [52, 0]],
    weight: 0.26, broken: true }]);
  for (const advanced of [false, true]) {
    assert.ok(check(sample, advanced).notes.every(n => n.type === 'quarter'));
  }
});

test('Compensate for residual perspective on a page and preserve the original overlay positions', () => {
  const sample = page([
    { symbols: [[7, 5], [19, 2], [34, 7], [57, 3]], slope: -0.012, weight: 0.20 },
    { symbols: [[8, 6], [25, 4], [42, 8], [58, 0]], slope: -0.016, weight: 0.20 }
  ]);
  for (const advanced of [false, true]) {
    const { staves } = check(sample, advanced);
    assert.ok(Math.abs(staves[0].slope + 0.012) < 0.002);
    assert.ok(Math.abs(staves[1].slope + 0.016) < 0.002);
  }
});
test('A short loss of ink below one beam end does not halve the rhythmic value of its neighbour', () => {
  const sample=page([{symbols:[[8,2],[12,2],[17,2],[22,2]],beam:[8.5,12.6]}]);
  const {width,data}=sample.image;
  // A missing section of one stem above the third staff line. The other
  // two notes share the same printed lines, but have no beam.
  for(let y=86;y<=93;y++) for(let x=198;x<=203;x++) {
    const p=4*(y*width+x);
    data.fill(255,p,p+3);
  }
  const {notes}=check(sample,true);
  assert.deepEqual(notes.map(n=>n.type),['eighth','eighth','quarter','quarter']);
});
