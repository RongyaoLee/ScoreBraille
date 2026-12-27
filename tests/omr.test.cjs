'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { recognize, toMusicXML, durationOf } = require('../web/omr.js');

// A small, dependency-free rasterizer. The fixtures are isolated notation
// exercises drawn directly in pixels, independent of the recognition code.
function page(g, systems, { rotate = 0, shaded = false, transparent = false, beams = [], dots = [] } = {}) {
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
    for (const [x0, k0, x1, k1, sign, count] of beams) {
      const left = x0 + sign * 0.54, right = x1 + sign * 0.54;
      for (let j = 0; j < count; j++) {
        const y = base - k0 / 2 - sign * (3.2 - j * 0.79);
        const delta = (k0 - k1) / 2;
        paint(left, y + Math.min(delta, 0) - 0.22, right, y + Math.max(delta, 0) + 0.22,
          (a, b) => Math.abs(b - y - (a - left) * delta / (right - left)) < 0.22);
      }
    }
    for (const [x, k, count] of dots) {
      const cy = base - k / 2 - (k % 2 === 0 ? 0.5 : 0);
      for (let j = 0; j < count; j++) {
        const cx = x + 1.18 + j * 0.57;
        paint(cx - 0.18, cy - 0.18, cx + 0.18, cy + 0.18, (a, b) =>
          (a - cx) ** 2 + (b - cy) ** 2 < 0.18 ** 2);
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
test('Physical staff pitches take the selected signature on every row',()=>{
  const image=page(16,[[[10,0],[17,4],[31,5]],[[12,4],[23,7]]]);
  const r=recognize(image,{advanced:true,fifths:-2});
  assert.deepEqual(r.notes.map(n=>n.alter),[-1,-1,0,-1,-1]);
  assert.equal((r.xml.match(/<alter>-1/g)||[]).length,4);
  assert.doesNotMatch(r.xml,/<accidental>/);
});
test('Deskew works clockwise and counterclockwise well beyond three degrees',()=>{
  for (const rotate of [-.15,.14]) {
    const r=recognize(page(18,[symbols],{rotate,shaded:true}),{advanced:true});
    assert.deepEqual(titles(r.notes),expected);
    assert.ok(Math.abs(r.staves[0].slope-rotate)<.006);
  }
});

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
test('Advanced mode recognizes connected eighths and sixteenths on sloped beams', () => {
  const row = [[8, 0], [12, 1], [16, 2], [22, 7], [26, 6], [30, 4], [41, 4]];
  const beams = [[8, 0, 12, 1, 1, 1], [12, 1, 16, 2, 1, 1],
    [22, 7, 26, 6, -1, 2], [26, 6, 30, 4, -1, 2]];
  for (const g of [12, 20, 29]) {
    const image = page(g, [row], { beams });
    const result = recognize(image, { advanced: true });
    assert.deepEqual(result.notes.map(n => n.type),
      ['eighth', 'eighth', 'eighth', '16th', '16th', '16th', 'quarter']);
    assert.deepEqual(result.notes.map(n => n.beams), [['begin'], ['continue'], ['end'],
      ['begin', 'begin'], ['continue', 'continue'], ['end', 'end'], []]);
    assert.match(result.xml, /<beam number="2">continue<\/beam>/);
    assert.ok(recognize(image).notes.every(n => !['eighth', '16th'].includes(n.type)));
  }
});
test('Advanced mode reads single and double augmentation dots on lines and spaces', () => {
  const row = [[9, 0], [16, 3], [24, 6, 'half'], [31, 4, 'half'], [44, 5]];
  const dots = [[9, 0, 1], [16, 3, 2], [24, 6, 1]];
  for (const g of [12, 20, 31]) {
    const image = page(g, [row], { dots });
    const result = recognize(image, { advanced: true });
    assert.deepEqual(result.notes.map(n => n.dots), [1, 2, 1, 0, 0]);
    assert.deepEqual(result.notes.map(n => n.duration), [1.5, 1.75, 3, 2, 1]);
    assert.match(result.xml, /<duration>7<\/duration><type>quarter<\/type><dot\/><dot\/>/);
    assert.ok(!recognize(image).xml.includes('<dot/>'));
  }
});
test('Advanced mode keeps simultaneous notes together at a measure boundary', () => {
  const row = [[8, 0], [16, 0, 'quarter', 1], [16, 2, 'quarter', 1], [16, 4, 'quarter', 1],
    [26, 5, 'half', -1], [26, 7, 'half', -1]];
  for (const g of [12, 20, 32]) {
    const result = recognize(page(g, [row]), { advanced: true, beats: 2 });
    assert.deepEqual(titles(result.notes), ['E4-quarter', 'E4-quarter', 'G4-quarter',
      'B4-quarter', 'C5-half', 'E5-half']);
    assert.deepEqual(result.notes.map(n => n.chord), [false, false, true, true, false, true]);
    assert.deepEqual(result.notes.map(n => n.measure), [1, 1, 1, 1, 2, 2]);
    assert.equal(result.xml.match(/<chord\/>/g).length, 3);
    assert.ok(!result.warnings.some(w => w.includes('时值与拍号不符')));
  }
});
test('Preserve fractional durations of dotted sixteenths, rests and edited chords', () => {
  const n = { step: 'E', octave: 4, type: '16th', dots: 1, alter: 1 };
  const xml = toMusicXML([n, { ...n, step: 'G', chord: true }, { type: 'eighth', rest: true, dots: 1 }]);
  assert.equal(durationOf(n), 0.375);
  assert.match(xml, /<divisions>8<\/divisions>/);
  assert.match(xml, /<note><chord\/><pitch><step>G<\/step>/);
  assert.match(xml, /<duration>3<\/duration><type>16th<\/type><dot\/><accidental>sharp/);
  assert.match(xml, /<rest\/><duration>6<\/duration><type>eighth<\/type><dot\/>/);
  assert.throws(() => toMusicXML([{ ...n, chord: true }]));
  assert.throws(() => toMusicXML([n, { ...n, chord: true, dots: 0 }]));
  assert.throws(() => toMusicXML([{ ...n, dots: -1 }]));
});
test('Convert a tilted raster with beamed dyads and augmentation dots through to music braille', () => {
  const { convert } = require('../web/braille.js');
  const row = [[8, 0, 'quarter', 1], [8, 2, 'quarter', 1], [12, 1, 'quarter', 1],
    [12, 3, 'quarter', 1], [16, 4, 'quarter', 1], [21, 5, 'quarter', 1],
    [32, 7, 'whole'], [32, 9, 'whole']];
  const image = page(20, [row], {
    rotate: 0.025, beams: [[8, 2, 12, 3, 1, 1]], dots: [[16, 4, 1], [21, 5, 1]]
  });
  const { notes, xml } = recognize(image, { advanced: true });
  assert.deepEqual(notes.map(n => n.chord ? 0 : n.duration), [0.5, 0, 0.5, 0, 1.5, 1.5, 4, 0]);
  const result = convert(xml);
  assert.equal(result.measures, 2);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.brf.split('+').length - 1, 3);
  assert.equal(result.brf.split("'").length - 1, 2);
});

test('Separated chord dots survive wide spacing without reading a vertical bar as dots', () => {
  for (const g of [8,10,12,16,24]) {
    for (const shape of ['dots','bar','one','none']) {
      const chord=[[10,3,'quarter',-1],[10,7,'quarter',-1],[21,1],[26,2,'half']];
      const dots=shape==='dots'?[[10.72,3,1],[10.72,7,1]]:shape==='one'?[[10.72,3,1]]:[];
      const image=page(g,[chord],{dots});
      if (shape==='bar') {
        for (let y=5*g;y<=9*g;y++) for (let x=Math.round(g*11.75);x<Math.round(g*12.05);x++) {
          const pos=(y*image.width+x)*4;
          image.data.fill(0,pos,pos+3);
        }
      }
      const notes=recognize(image,{advanced:true}).notes;
      assert.deepEqual(notes.map(n=>n.type),['quarter','quarter','quarter','half']);
      assert.deepEqual(notes.map(n=>n.dots),shape==='dots'?[1,1,0,0]:[0,0,0,0]);
    }
  }
});

test('A softened piano barline spanning staves does not create hollow noteheads', () => {
  const g=10, image=page(g,[[[10,3,'quarter',-1],[21,1],[26,2,'half']]]);
  const {data,width}=image;
  function black(x,y) {
    const p=4*(y*width+x);
    data.fill(0,p,p+3);
  }
  for (let j=5;j<=9;j++) for (let x=2*g;x<49*g;x++) black(x,j*g+1);
  for (let y=5*g;y<=13*g;y++) for (let dx=0;dx<2;dx++) black(16*g+dx,y);
  // Simulate optical blur near the barline, preserving the true half note.
  const source=data.slice();
  for (let x=13*g;x<=19*g;x++) for (let y=4*g;y<=12*g;y++) {
    let total=0;
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) total+=source[4*((y+j)*width+x+i)];
    const p=4*(y*width+x);
    data.fill(total/9,p,p+3);
  }
  const notes=recognize(image,{advanced:true}).notes;
  assert.deepEqual(notes.map(n=>n.type),['quarter','quarter','half']);
  assert.deepEqual(notes.map(n=>n.measure),[1,2,2]);
});

test('A staff line parallel to one thick beam is not a second beam', () => {
  for (const g of [7,8]) {
    const {data,width,height}=page(g,[[[10,6,'quarter',-1],[14,6,'quarter',-1],[26,2,'half']]]);
    function black(x,y) {
      const p=4*(y*width+x);
      data.fill(0,p,p+3);
    }
    for (let j=5;j<=9;j++) for (let x=2*g;x<49*g;x++) black(x,j*g+1);
    for (let x=Math.round(9.46*g);x<=Math.round(13.46*g);x++) {
      for (let y=Math.round(9.4*g);y<=10*g;y++) black(x,y);
    }
    const notes=recognize({data,width,height},{advanced:true}).notes;
    assert.deepEqual(notes.map(n=>n.type),['eighth','eighth','half']);
  }
});
