'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { exercise, check } = require('../scripts/eval-eighth.cjs');
const { recognize } = require('../web/multiscan.js');

function read(seed) {
  const { image, label } = exercise(seed);
  // Keep all the generated symbols in one bar so both ends of a real
  // beam must survive MusicXML export.
  const { result } = recognize(image, { advanced: true, beats: 6, beatType: 4 }, 'auto');
  assert.equal(result.notes.length, label.length);
  const tags = result.xml.match(/<note>[\s\S]*?<\/note>/g);
  assert.equal(tags.length, label.length);
  return label.map((truth, i) => {
    const note = result.notes[i];
    assert.equal(note.step + note.octave, truth.step + truth.octave);
    assert.equal(note.type, truth.type);
    assert.equal(note.dots, truth.dots);
    return { truth, note, xml: tags[i] };
  });
}

for (const seed of [4, 41, 9183]) {
  test('Up and down flags are eighths without invented beams, seed ' + seed, () => {
    const rows = read(seed);
    for (const group of ['up', 'down']) {
      const item = rows.find(r => r.truth.group === group);
      assert.ok(item);
      assert.equal(item.note.type, 'eighth');
      assert.equal(item.note.duration, 0.5);
      assert.deepEqual(item.note.beams, []);
      assert.match(item.xml, /<duration>2<\/duration><type>eighth<\/type>/);
      assert.doesNotMatch(item.xml, /<beam\b|<dot\b/);
    }
    const joined = rows.filter(r => r.truth.group === 'beam');
    assert.equal(joined.length, 2);
    assert.deepEqual(joined.map(r => r.note.beams), [['begin'], ['end']]);
    assert.match(joined[0].xml, /<beam number="1">begin<\/beam>/);
    assert.match(joined[1].xml, /<beam number="1">end<\/beam>/);
  });
}

test('Plain and dotted quarters and sixteenths do not turn into eighths', () => {
  const rows = read(45);
  assert.ok(rows.every(r => r.note.type !== 'eighth'));
  assert.deepEqual(rows.filter(r => r.truth.group === 'quarter').map(r => r.note.duration), [1, 1]);
  const dotted = rows.filter(r => r.truth.group === 'dotted');
  assert.deepEqual(dotted.map(r => r.note.duration), [1.5, 1.5]);
  for (const r of dotted) assert.match(r.xml, /<type>quarter<\/type><dot\/>/);
  const sixteenths = rows.filter(r => r.truth.group === 'sixteenth');
  assert.deepEqual(sixteenths.map(r => r.note.duration), [0.25, 0.25]);
  assert.deepEqual(sixteenths.map(r => r.note.beams), [['begin', 'begin'], ['end', 'end']]);
  for (const r of sixteenths) assert.match(r.xml, /<beam number="2">/);
});

test('Each eighth-note benchmark guard accepts its boundary and rejects a regression', () => {
  const total = { hit8: 95, eighth: 100, out8: 100, upHits: 88, up: 100, downHits: 88, down: 100,
    controls: 72, false8Control: 2, hits: 89, expected: 100, predicted: 100, sixteenthHits: 88, sixteenth: 100 };
  const degraded = { hit8: 90, eighth: 100, out8: 100 };
  assert.doesNotThrow(() => check({ total, degraded }));
  for (const [key, error] of [['hit8', /Eighth-note F1/], ['upHits', /Up-stem/], ['downHits', /Down-stem/],
    ['false8Control', /Control-page/], ['hits', /All-note/], ['sixteenthHits', /Sixteenth-note/]]) {
    const bad = { ...total, [key]: total[key] + (key === 'false8Control' ? 1 : -1) };
    assert.throws(() => check({ total: bad, degraded }), error);
  }
  assert.throws(() => check({ total, degraded: { ...degraded, hit8: 89 } }), /Degraded eighth-note/);
  const more={ ...total, hit8: 994, eighth: 1000, out8: 1000 };
  assert.doesNotThrow(() => check({total:more,degraded}));
  assert.throws(() => check({total:{...more,hit8:993},degraded}), /6 false/);
});

test('additional eighth-note seeds use the same per-batch precision limits', () => {
  const total = { hit8: 5964, eighth: 6000, out8: 6000, upHits: 600, up: 600, downHits: 600, down: 600,
    controls: 432, false8Control: 12, hits: 890, expected: 1000, predicted: 1000, sixteenthHits: 88, sixteenth: 100 };
  const degraded = { hit8: 90, eighth: 100, out8: 100 };
  assert.doesNotThrow(() => check({total, degraded},6));
  assert.throws(() => check({total:{...total,hit8:5963}, degraded},6),/36 false/);
  assert.throws(() => check({total:{...total,false8Control:13}, degraded},6),/Control-page/);
});
