'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognize, toMusicXML } = require('../web/omr.js');

// A small, dependency-free rasterizer. The fixtures are isolated notation
// exercises drawn directly in pixels, independent of the recognition code.
function page(g, systems, { rotate = 0, shaded = false, transparent = false } = {}) {
  const width = Math.round(51 * g), height = Math.round(15 * g * systems.length);
  const data = new Uint8ClampedArray(width * height * 4);
  const ink = new Uint8Array(width * height);
  function paint(x1, y1, x2, y2, inside) {
    for (let y = Math.ceil(y1 * g); y <= y2 * g; y++) {
      for (let x = Math.ceil(x1 * g); x <= x2 * g; x++) {
        if (!inside || inside(x / g, y / g)) ink[y * width + x] = 1;
      }
    }
  }
  function line(x1, y, x2) {
    paint(x1, y - 0.05, x2, y + 0.05);
  }
  for (const [i, symbols] of systems.entries()) {
    const base = i * 15 + 9;
    for (let k = 0; k < 5; k++) line(2, base - k, 49);
    for (const [x, k, type = 'quarter', dir = k >= 4 ? -1 : 1] of symbols) {
      if (type === 'bar') { paint(x - 0.07, base - 4, x + 0.07, base); continue; }
      if (type === 'clef-stroke') { paint(x - 0.08, base - 5.4, x + 0.08, base + 1.45); continue; }
      const y = base - k / 2;
      for (let l = -2; l >= k; l -= 2) line(x - 0.94, base - l / 2, x + 0.94);
      for (let l = 10; l <= k; l += 2) line(x - 0.94, base - l / 2, x + 0.94);
      paint(x - 1, y - 1, x + 1, y + 1, (a, b) => {
        const dx = a - x, dy = b - y;
        const u = dx * Math.cos(-0.30) + dy * Math.sin(-0.30);
        const v = dy * Math.cos(-0.30) - dx * Math.sin(-0.30);
        if (type === 'whole') {
          return (dx / 0.81) ** 2 + (dy / 0.47) ** 2 <= 1 &&
            (dx / 0.33) ** 2 + (dy / 0.32) ** 2 >= 1;
        }
        return (u / 0.60) ** 2 + (v / 0.45) ** 2 <= 1 &&
          (type === 'quarter' || (u / 0.40) ** 2 + (v / 0.24) ** 2 >= 1);
      });
      if (type !== 'whole') {
        const sx = x + dir * 0.54;
        paint(sx - 0.0625, Math.min(y - dir * 3.2, y), sx + 0.0625, Math.max(y - dir * 3.2, y));
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ox = Math.round(x + (y - height / 2) * rotate);
      const oy = Math.round(y - (x - width / 2) * rotate);
      const black = ox >= 0 && ox < width && oy >= 0 && oy < height && ink[oy * width + ox];
      const pos = 4 * (y * width + x);
      const bg = transparent ? 0 : shaded ? 130 + 120 * x / width : 255;
      data[pos] = data[pos + 1] = data[pos + 2] = black ? 12 : bg;
      data[pos + 3] = transparent && !black ? 0 : 255;
    }
  }
  return { data, width, height };
}

const symbols = [[9, -2], [14, 1], [20, 6, 'half'], [26, 0, 'bar'], [33, 8, 'whole']];
const expected = ['C4-quarter', 'F4-quarter', 'D5-half', 'F5-whole'];
const titles = notes => notes.map(n => n.step + n.octave + '-' + n.type);

for (const g of [8, 12, 20, 31]) {
  test('Detect isolated noteheads, ledger lines, both stem directions and barlines at ' + g + ' px spacing', () => {
    const result = recognize(page(g, [symbols]));
    assert.deepEqual(titles(result.notes), expected);
    assert.deepEqual(result.notes.map(n => n.measure), [1, 1, 1, 2]);
    assert.equal(result.staves.length, 1);
    assert.ok(Math.abs(result.staves[0].gap - g) < 0.5);
    assert.match(result.xml, /<measure number="2">/);
    assert.match(result.xml, /<duration>16<\/duration><type>whole<\/type>/);
  });
}
test('Compensate for a mildly skewed and unevenly lit scan', () => {
  const result = recognize(page(20, [symbols], { rotate: 0.027, shaded: true }));
  assert.deepEqual(titles(result.notes), expected);
  assert.ok(Math.abs(result.staves[0].slope - 0.027) < 0.002);
  assert.ok(Math.abs(result.notes[0].y - (200 + (180 - 510) * 0.027)) <= 2);
});
test('Follow diatonic staff positions from three ledger lines below to three above', () => {
  const row = Array.from({ length: 21 }, (_, i) => [5 + i * 2, i - 6, 'quarter']);
  const result = recognize(page(12, [row]));
  assert.equal(result.notes.length, row.length);
  assert.deepEqual(result.notes.map(n => n.octave * 7 + 'CDEFGAB'.indexOf(n.step)),
    row.map((_, i) => 24 + i));
});
test('Skip a treble-clef-like curl, retaining the first head if the clef is cropped out', () => {
  const row = [[3.8, -2, 'half'], [12, 1]];
  assert.deepEqual(titles(recognize(page(20, [row])).notes), ['C4-half', 'F4-quarter']);
  row.unshift([4.35, 0, 'clef-stroke']);
  assert.deepEqual(titles(recognize(page(20, [row])).notes), ['F4-quarter']);
});
test('Read multiple rows in order on a transparent background', () => {
  const image = page(14, [[[10, 0], [23, 3]], [[10, 8], [23, 10]]], { transparent: true });
  const result = recognize(image, { clef: 'F', beats: 2, beatType: 4 });
  assert.deepEqual(titles(result.notes), ['G2-quarter', 'C3-quarter', 'A3-quarter', 'C4-quarter']);
  assert.deepEqual(result.notes.map(n => n.staff), [0, 0, 1, 1]);
  assert.match(result.xml, /<sign>F<\/sign><line>4<\/line>/);
});
test('Warn on a short measure without adding notes', () => {
  const result = recognize(page(14, [[[10, 4], [14, 0, 'bar'], [24, 3, 'half']]]));
  assert.deepEqual(result.notes.map(n => n.measure), [1, 2]);
  assert.ok(result.warnings.some(w => w.includes('时值与拍号不符')));
});
test('Reject empty or invalid inputs', () => {
  const empty = page(14, [[]]);
  assert.throws(() => recognize(empty), /未识别/);
  empty.data.fill(255);
  assert.throws(() => recognize(empty), /谱线/);
  assert.throws(() => recognize({}), /图片/);
  assert.throws(() => toMusicXML([{ step: '<', octave: 4, type: 'whole' }]), /音高/);
  assert.throws(() => toMusicXML([], { beatType: 0 }), /拍号/);
});
test('Encode edited notes, rests and local accidentals in MusicXML order', () => {
  const note = { step: 'C', octave: 4, type: 'eighth', measure: 1 };
  const xml = toMusicXML([
    { ...note, alter: 1 }, { ...note, alter: 1 }, { ...note, alter: 0 },
    { rest: true, type: '16th', measure: 1 }, { ...note, alter: -1 },
    { ...note, measure: 2 }, { ...note, accidental: 'natural', measure: 2 }
  ], { beats: 3, beatType: 8 });
  assert.match(xml, /<rest\/><duration>1<\/duration><type>16th<\/type>/);
  assert.match(xml, /<step>C<\/step><alter>1<\/alter><octave>4<\/octave>/);
  assert.deepEqual(xml.match(/<accidental>\w+/g), [
    '<accidental>sharp', '<accidental>natural', '<accidental>flat', '<accidental>natural'
  ]);
  assert.throws(() => toMusicXML([{ ...note, alter: 9 }]), /音高/);
});
