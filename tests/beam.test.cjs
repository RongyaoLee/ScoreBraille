'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { recognize } = require('../web/omr.js');

// Original repeated-note drills. Simulate a scan that lost the tops of
// some stems between the first two staff lines, leaving the beam intact.
function drill(g, groups, broken = [], stub = false) {
  const width = 36 * g, height = 13 * g;
  const data = new Uint8ClampedArray(4 * width * height).fill(255);
  function paint(x1, y1, x2, y2, shape) {
    for (let y = Math.ceil(y1 * g); y <= y2 * g; y++) {
      for (let x = Math.ceil(x1 * g); x <= x2 * g; x++) {
        if (shape && !shape(x / g, y / g)) continue;
        const i = (y * width + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 20;
      }
    }
  }
  for (let y = 4; y <= 8; y++) paint(1, y - 0.04, 35, y + 0.04);
  for (const group of groups) {
    for (const cx of group) {
      paint(cx - 1, 7, cx + 1, 9, (x, y) => {
        const dx = x - cx, dy = y - 8;
        return ((dx - dy * 0.32) / 0.62) ** 2 + ((dy + dx * 0.32) / 0.48) ** 2 <= 1;
      });
      paint(cx + 0.48, broken.includes(cx) ? 5 : 4.2, cx + 0.61, 8);
    }
    if (group.length > 1) paint(group[0] + 0.53, 4.03, group.at(-1) + 0.55, 4.47);
  }
  if (stub) paint(groups[0][0] + 0.53, 4.03, groups[0][0] + 8.25, 4.47);
  return { data, width, height };
}

for (const g of [10, 17, 22]) {
  test('Beam continuation in either direction recovers broken stems at spacing ' + g, () => {
    const image = drill(g, [[5, 8, 11], [14, 17, 20]], [5, 8, 17, 20]);
    const result = recognize(image, { advanced: true });
    assert.deepEqual(result.notes.map(n => n.beams), [
      ['begin'], ['continue'], ['end'], ['begin'], ['continue'], ['end']
    ]);
    assert.ok(result.notes.every(n => n.type === 'eighth' && n.duration === 0.5));
    assert.equal(result.xml.match(/<beam number="1">begin/g).length, 2);
    const basic = recognize(image);
    assert.equal(basic.notes.length, 6);
    assert.ok(basic.notes.every(n => n.type === 'quarter' && !n.beams));
  });
}

test('A long fragment ending in white space must not link an unrelated next stem', () => {
  const image = drill(18, [[5], [15]], [], true);
  const { notes, xml } = recognize(image, { advanced: true });
  assert.equal(notes.length, 2);
  assert.ok(notes.every(n => !n.beams.length));
  assert.doesNotMatch(xml, /<beam /);
});

test('Thin, partially erased stems need beam support before a note is added', () => {
  const g=10, image=drill(g, [[5,8,11,14]]);
  for(const cx of [8,11]) {
    for(let y=65;y<70;y++) {
      const i=4*(image.width*y+cx*g+4);
      image.data.fill(255,i,i+16);
    }
  }
  const notes=recognize(image,{advanced:true}).notes;
  assert.deepEqual(notes.map(n=>n.type),Array(4).fill('eighth'));
  assert.deepEqual(notes.map(n=>n.beams[0]),['begin','continue','continue','end']);
});

test('An intermediate line tilted relative to its neighbours remains readable', () => {
  const multi=require('../web/multiscan.js');
  const line=drill(10,[[5,8,11],[16,19,22]]);
  const width=line.width,height=560,data=new Uint8ClampedArray(4*width*height).fill(255);
  for(const top of [0,210,420]) for(let x=0;x<width;x++) {
    const offset=top+(top===210 ? Math.round(.045*(x-width/2)) : 0);
    for(let y=0;y<line.height;y++) {
      const p=4*(y*width+x);
      data.set(line.data.subarray(p,p+4),p+4*width*offset);
    }
  }
  const page={width,height,data};
  const { result }=multi.recognize(page,{advanced:true},'auto');
  assert.equal(result.staves.length,3);
  for(const staff of [0,1,2]) {
    const group=result.notes.filter(n=>n.staff===staff);
    assert.deepEqual(group.map(n=>n.type),Array(6).fill('eighth'));
    assert.ok(group.every(n=>Math.abs(n.y-(80+staff*210))<12));
  }
});

test('Partial secondary 16th beamlet hooks recognize dotted-8th + 16th and 16th + dotted-8th without firing on plain eighths', () => {
  function hookPage(g, hookSide) {
    const width = 26 * g, height = 13 * g;
    const data = new Uint8ClampedArray(4 * width * height).fill(255);
    const paint = (x1, y1, x2, y2, shape) => {
      for (let y = Math.ceil(y1 * g); y <= y2 * g; y++) {
        for (let x = Math.ceil(x1 * g); x <= x2 * g; x++) {
          if (shape && !shape(x / g, y / g)) continue;
          const i = (y * width + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 20;
        }
      }
    };
    for (let y = 4; y <= 8; y++) paint(1, y - 0.04, 25, y + 0.04);
    for (const cx of [7, 12]) {
      paint(cx - 1, 7, cx + 1, 9, (x, y) => {
        const dx = x - cx, dy = y - 8;
        return ((dx - dy * 0.32) / 0.62) ** 2 + ((dy + dx * 0.32) / 0.48) ** 2 <= 1;
      });
      paint(cx + 0.48, 4.1, cx + 0.61, 8);
    }
    // Primary beam along y = 4.25
    paint(7.52, 4.04, 12.56, 4.46);
    if (hookSide === 'right') {
      paint(11.45, 4.82, 12.56, 5.20);
      paint(8.05, 7.32, 8.45, 7.68, (x, y) => (x - 8.25) ** 2 + (y - 7.5) ** 2 <= 0.18 ** 2);
    } else if (hookSide === 'left') {
      paint(7.52, 4.82, 8.65, 5.20);
      paint(13.05, 7.32, 13.45, 7.68, (x, y) => (x - 13.25) ** 2 + (y - 7.5) ** 2 <= 0.18 ** 2);
    }
    return { data, width, height };
  }
  for (const g of [12, 16]) {
    const r = recognize(hookPage(g, 'right'), { advanced: true }).notes;
    assert.deepEqual(r.map(n => [n.type, n.dots]), [['eighth', 1], ['16th', 0]]);
    const l = recognize(hookPage(g, 'left'), { advanced: true }).notes;
    assert.deepEqual(l.map(n => [n.type, n.dots]), [['16th', 0], ['eighth', 1]]);
    const plain = recognize(hookPage(g, 'none'), { advanced: true }).notes;
    assert.deepEqual(plain.map(n => [n.type, n.dots]), [['eighth', 0], ['eighth', 0]]);
  }
});
