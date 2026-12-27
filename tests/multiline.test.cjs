'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const StaffOMR = require('../web/omr.js');
const Enhance = require('../web/enhance.js');
const Braille = require('../web/braille.js');
const ScoreReader = require('../web/reader.js');

// Original interval drills. Each number counts half-spaces from the bottom line.
const exercises = [
  [-2, 0, 3, 6, 2, 5, 9, 10],
  [10, 7, 4, 1, 8, 6, 2, -2],
  [1, 4, 0, 2, 5, 8, 6, 3]
];
const top = [250, 482, 722], gap = 17;
const pitches = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5'];
const expected = exercises.flat().map(k => pitches[k + 2]);

// Render all pixels locally, with sloping staves, a header, sparse markings
// between rows and a footer. No image files or external fonts are needed.
function makePage(faded) {
  const width = 1300, height = 1182;
  const data = new Uint8ClampedArray(width * height * 4);
  const slope = -0.012;
  for (let x = 0; x < width; x++) {
    const paper = faded ? 240 - 65 * x / width : 250;
    for (let p = x * 4; p < data.length; p += width * 4) {
      data[p] = data[p + 1] = data[p + 2] = paper;
      data[p + 3] = 255;
    }
  }
  function ink(x, y) {
    const p = 4 * (Math.round(y + slope * (x - width / 2)) * width + x);
    data[p] = data[p + 1] = data[p + 2] = faded ? 216 - 65 * x / width : 22;
  }
  function rect(x, y, w, h) {
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) ink(x + i, y + j);
  }
  function smallPrint(x, y, count) {
    for (let i = 0; i < count; i++, x += 13) {
      rect(x, y, 2, 10);
      rect(x, y + i % 5, 7, 2);
      rect(x + 7, y + 4, 2, 6);
    }
  }
  smallPrint(515, 95, 20);
  smallPrint(995, 153, 16);
  for (let i = 0; i < 5; i++) smallPrint(50 + i * 11, 957 + i * gap, 18);
  for (const [row, y] of top.entries()) {
    for (let line = 0; line < 5; line++) rect(30, y + line * gap, 1211, 2);
    for (const x of [30, 640, 1239]) rect(x, y, 2, 69);
    rect(71, y - 17, 3, 106);
    smallPrint(90, y - 42, 5);
    for (const [i, k] of exercises[row].entries()) {
      const cx = 156 + i * 139, cy = y + 4 * gap - k * gap / 2;
      const up = k < 4;
      if (k < 0 || k > 8) rect(cx - 16, cy, 33, 2);
      rect(cx + (up ? 9 : -10), cy - (up ? 54 : 0), 2, 55);
      for (let u = -11; u <= 11; u++) for (let v = -9; v <= 9; v++) {
        if (((u - 0.29 * v) / 10) ** 2 + ((v + 0.29 * u) / 8) ** 2 <= 1)
          ink(cx + u, cy + v);
      }
      if (i % 3 === 1) rect(cx - 4, y - 36, 9, 2);
      if (i % 2 === 0) smallPrint(cx - 8, y + 121, 3);
    }
  }
  return { width, height, data };
}

function checkRows({ notes, staves, xml }) {
  assert.equal(staves.length, 3, 'only the three musical rows are staves');
  for (const [i, staff] of staves.entries()) {
    assert.ok(staff.slope < 0);
    assert.ok(Math.abs(staff.gap - gap) < 1);
    assert.ok(Math.abs(staff.lines[0] - top[i]) < 3);
    assert.ok(Math.abs(staff.lines[4] - top[i] - 4 * gap) < 3);
  }
  assert.deepEqual(notes.map(n => n.staff), exercises.flatMap((row, i) => row.map(() => i)));
  assert.deepEqual(notes.map(n => n.step + n.octave), expected);
  assert.ok(notes.every(n => n.type === 'quarter' && n.duration === 1 && !n.chord));
  assert.deepEqual(notes.map(n => n.measure), notes.map((_, i) => 1 + Math.floor(i / 4)));
  const braille = Braille.convert(xml);
  assert.equal(braille.measures, 6);
  assert.match(braille.unicode, /[\u2801-\u28ff]/u);
}

test('A slanted page with text and ledger lines yields exactly three rows', () => {
  const page = makePage(false);
  checkRows(StaffOMR.recognize(page, { advanced: true }));
  checkRows(Enhance.recognize(page, { advanced: true }, 'auto').result);
});

test('Recover three faded rows and read every note once, from the top through the last bar', async () => {
  const { result, used } = Enhance.recognize(makePage(true), { advanced: true }, 'auto');
  assert.equal(used, 'enhanced');
  checkRows(result);
  const spoken = [], positions = [];
  const reader = ScoreReader.create({
    speakSegment: async text => { spoken.push(text); },
    onPosition: i => positions.push(i)
  });
  await reader.start(result.notes);
  assert.equal(reader.getState(), 'ended');
  assert.deepEqual(positions, [0, 4, 8, 12, 16, 20]);
  const text = spoken.join('');
  assert.deepEqual(text.match(/第 \d+ 行/g), ['第 1 行', '第 2 行', '第 3 行']);
  assert.deepEqual([...text.matchAll(/第 (\d+) 小节/g)].map(m => +m[1]), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...text.matchAll(/([A-G]) (\d)，四分音符/g)].map(m => m[1] + m[2]), expected);
});
