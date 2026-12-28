'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const omr = require('../web/omr.js');
const enhance = require('../web/enhance.js');
const { exercise } = require('../scripts/eval-eighth.cjs');

function staff(mid = 80, extra = {}) {
  return { lines: [-20, -10, 0, 10, 20].map(y => mid + y),
    gap: 10, x1: 5, x2: 315, slope: 0, ...extra };
}
function note(x, step = 'E', extra = {}) {
  return { x, y: 100 - 5 * 'EFGAB'.indexOf(step), step, octave: 4,
    type: 'quarter', duration: 1, measure: 1, staff: 0, ...extra };
}
const read = (notes, ...staves) => ({ notes, staves: staves.length ? staves : [staff()] });
const reasons = result => Array.from(result.notes, n => n.review);

test('Repeated notes remain one-to-one across a deletion and later pitch, rhythm and dot changes', () => {
  const selected = read([35, 65, 95, 130, 180, 224].map(x => note(x)));
  const other = read([note(36), note(94), note(129, 'F'), note(181, 'E', { dots: 1 }),
    note(223, 'G', { type: 'half' })]);
  const original = JSON.stringify(other), xml = omr.toMusicXML(selected.notes, {});
  enhance.reviewNotes(selected, other, 320);
  assert.deepEqual(reasons(selected), [undefined, 'missing', undefined, 'pitch', 'rhythm', 'multiple']);
  assert.equal(JSON.stringify(other), original);
  assert.equal(omr.toMusicXML(selected.notes, {}), xml);
});

test('A gap is anchored once to the closest retained event without inserting a note', () => {
  const selected = read([note(40), note(95), note(190), note(280)]);
  enhance.reviewNotes(selected, read([16, 40, 75, 95, 190, 280, 300].map(x => note(x))), 320);
  assert.deepEqual(reasons(selected), ['gap', 'gap', undefined, 'gap']);
  enhance.reviewNotes(selected, read([note(40), note(95, 'F'), note(190), note(280)]), 320);
  assert.deepEqual(reasons(selected), ['gap', 'multiple', undefined, 'gap']);
});

test('Chord order and small head offsets are immaterial but an unpaired head is localized', () => {
  const chord = (x, step) => note(x, step, { chord: true });
  const selected = read([note(60), chord(60, 'G'), chord(60, 'B'), note(110), chord(110, 'B')]);
  const other = read([note(62, 'B'), chord(61, 'E'), chord(59, 'G'), note(111)]);
  enhance.reviewNotes(selected, other, 320);
  assert.deepEqual(reasons(selected), [undefined, undefined, undefined, undefined, 'missing']);
  enhance.reviewNotes(other, selected, 320);
  assert.deepEqual(reasons(other), [undefined, undefined, undefined, 'gap']);
});

test('Compare only shared crop interiors at equal page coordinates, including tilted 2x scans', () => {
  const p = v => 2 * (v + .5) - .5;
  const selected = read([note(30), note(95), note(125), note(170)], staff(80, { slope: .05 }));
  const other = read([note(p(128), 'E', { y: p(101) }), note(p(171), 'F', { y: p(95) })],
    staff(80, { x1: p(90), x2: p(315), slope: .049, gap: 20, lines: staff().lines.map(p) }));
  enhance.reviewNotes(selected, other, 320, 640);
  assert.deepEqual(reasons(selected), [undefined, undefined, undefined, 'pitch']);
});

test('Empty, ambiguous, divergent and completely displaced rows give no note-level claims', () => {
  for (const other of [read([]), read([note(60, 'G')], staff(80), staff(84)),
    read([note(60, 'G')], staff(80, { slope: -.10 })), read([note(250)])]) {
    const selected = read([note(60), note(120)]);
    enhance.reviewNotes(selected, other, 320);
    assert.deepEqual(reasons(selected), [undefined, undefined]);
  }
  const rows = read([note(60), note(60, 'E', { y: 240, staff: 1 })], staff(), staff(220));
  enhance.reviewNotes(rows, read([note(61, 'G', { y: 230 })], staff(220)), 320);
  assert.deepEqual(reasons(rows), [undefined, 'pitch']);
});

test('A borderline head displacement does not turn into both a gap and a missing note', () => {
  const selected = read([note(60), note(100), note(140)]);
  enhance.reviewNotes(selected, read([note(59), note(109, 'F'), note(139)]), 320);
  assert.deepEqual(reasons(selected), [undefined, undefined, undefined]);
});

test('A blurred synthetic image keeps the chosen MusicXML, scores and unmodified manual modes', () => {
  // A recovered weak stem resolved the former seed's disagreement.
  // Keep that case as a positive check, then exercise a real remaining split.
  const confirmed=enhance.recognize(exercise(92000003, true).image,{advanced:true});
  assert.equal(confirmed.result.notes.length,8);
  assert.equal(confirmed.disagreement,false);
  assert.ok(confirmed.result.notes.every(n=>!n.review));
  const { image } = exercise(92000003 + 919*160, true);
  const scan = enhance.recognize(image, { advanced: true });
  assert.ok(scan.disagreement && scan.result.notes.some(n => n.review));
  for (const mode of ['original', 'enhanced']) {
    const direct = enhance.recognize(image, { advanced: true }, mode);
    assert.ok(direct.result.notes.every(n => !Object.hasOwn(n, 'review')));
    if (mode === scan.used) {
      assert.equal(scan.result.xml, direct.result.xml);
      assert.deepEqual(scan.result.notes.map(({ review, ...n }) => n), direct.result.notes);
    }
  }
});

// Feed controlled full-page and crop readings into the real band detector
// and row selector so both paths can be checked independently of OCR drift.
for (const improved of [true, false]) test('Crop disagreement follows ' + (improved ? 'merged rows' : 'full scan'), () => {
  const width = 480, height = 440, data = new Uint8ClampedArray(width * height * 4).fill(255);
  const mids = [80, 220, 360];
  for (const mid of mids) for (const y of staff(mid).lines) for (let x = 10; x < 470; x++) {
    const i = 4 * (y * width + x);
    data[i] = data[i + 1] = data[i + 2] = 0;
  }
  function recognize(image) {
    const crop = image.height !== height;
    const staves = (crop ? [70] : mids).map(mid => staff(mid, { x2: 470 }));
    const notes = staves.flatMap((s, index) =>
      (crop && improved ? [35, 100, 185, 320] : [35, 100, 185]).map(x => {
        const n = note(x, crop && x === 100 ? 'F' : 'E', { staff: index, measure: index + 1 });
        n.y += s.lines[2] - 80;
        return n;
      }));
    return { image, result: { staves, notes, warnings: [], xml: omr.toMusicXML(notes, {}) },
      used: 'original', quality: 'normal', disagreement: false };
  }
  const context = { Uint8ClampedArray, StaffOMR: omr, ScoreEnhance: { ...enhance, recognize } };
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/multiscan.js'), 'utf8'), context);
  const scan = context.ScoreMultiScan.recognize({ data, width, height });
  assert.equal(scan.multi, improved);
  const expected = [undefined, 'pitch', undefined];
  if (improved) expected.push('missing');
  assert.deepEqual(reasons(scan.result), [...expected, ...expected, ...expected]);
  assert.equal(scan.result.xml, omr.toMusicXML(scan.result.notes, {}));
});
