'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { enhance, recognize } = require('../web/enhance.js');

// Render a short, independent notation exercise with controlled degradation.
const pitches = [0, 3, 5, 2, 7, 4, 6, 1];
const expected = ['E4', 'A4', 'C5', 'G4', 'E5', 'B4', 'D5', 'F4'];
const read = r => r.result.notes.map(n => n.step + n.octave);
function fixture(g, { contrast = 210, shadow = 0, blur = 0, noise = 0, fade = 0 } = {}) {
  const width = 52 * g, height = 14 * g;
  let mask = new Float32Array(width * height);
  const paint = (x, y) => { mask[y * width + x] = 1; };
  for (let k = 0; k < 5; k++) {
    for (let x = g; x < width - g; x++) {
      for (let j = 0; j < Math.max(1, Math.round(0.09 * g)); j++) paint(x, (5 + k) * g + j);
    }
  }
  for (const [i, k] of pitches.entries()) {
    const cx = (5 + 6 * i) * g, cy = Math.round(g * (9 - k / 2));
    const dir = k < 4 ? 1 : -1;
    for (let y = -g; y <= g; y++) {
      for (let x = -g; x <= g; x++) {
        const u = 0.96 * x - 0.28 * y, v = 0.28 * x + 0.96 * y;
        if ((u / (g * 0.61)) ** 2 + (v / (g * 0.46)) ** 2 <= 1) paint(cx + x, cy + y);
      }
    }
    for (let j = 0; j < Math.max(1, Math.round(g * 0.11)); j++) {
      for (let y = 0; y <= g * 3.16; y++) {
        paint(cx + dir * (Math.round(g * 0.52) + j), cy - dir * y);
      }
    }
  }
  for (let pass = 0; pass < blur; pass++) {
    for (const stride of [1, width]) {
      const next = new Float32Array(mask.length);
      for (let i = stride; i < mask.length - stride; i++) {
        next[i] = (mask[i - stride] + 2 * mask[i] + mask[i + stride]) / 4;
      }
      mask = next;
    }
  }
  const data = new Uint8ClampedArray(mask.length * 4);
  let seed = 831;
  for (let i = 0; i < mask.length; i++) {
    const x = (i % width) / width;
    const bg = 246 - shadow * x;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const value = bg - mask[i] * contrast * (1 - fade * x) + noise * ((seed / 4294967296) - 0.5);
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = value;
    data[4 * i + 3] = 255;
  }
  return { width, height, data };
}

test('A clean page keeps original pixels and the unmodified OMR result', () => {
  const input = fixture(16);
  const before = input.data.slice();
  const auto = recognize(input);
  const original = recognize(input, {}, 'original');
  assert.equal(auto.image, input);
  assert.deepEqual(auto.result, original.result);
  assert.equal(auto.used, 'original');
  assert.equal(auto.disagreement, false);
  assert.deepEqual(read(auto), expected);
  assert.deepEqual(input.data, before);
});
for (const [name, gap, opts, originalCount, quality] of [
  ['low contrast', 14, { contrast: 23 }, 0, 'low-contrast'],
  ['shadow with mild noise', 14, { contrast: 25, shadow: 120, noise: 4 }, 2, 'uneven-light'],
  ['blur with low contrast', 16, { blur: 1, contrast: 49 }, 0, 'low-contrast'],
  ['heavy blur at full contrast', 8, { blur: 5 }, 0, 'low-resolution'],
  ['low resolution', 4, {}, 0, 'low-resolution'],
  ['uneven ink coverage', 16, { contrast: 85, fade: 0.85 }, 5, 'low-contrast']
]) {
  test('Compare original and enhanced recognition for ' + name, () => {
    const input = fixture(gap, opts);
    if (originalCount) assert.equal(read(recognize(input, {}, 'original')).length, originalCount);
    else assert.throws(() => recognize(input, {}, 'original'), /谱线|staff/i);
    const processed = enhance(input);
    assert.ok(processed.image.data instanceof Uint8ClampedArray);
    assert.equal(processed.image.data.length, 4 * processed.image.width * processed.image.height);
    assert.ok(processed.image.width * processed.image.height <= 6000000);
    if (gap === 4) assert.equal(processed.metrics.scale, 3);
    const enhanced = recognize(input, {}, 'enhanced');
    const auto = recognize(input, {}, 'auto');
    assert.deepEqual(read(enhanced), expected);
    assert.deepEqual(read(auto), expected);
    assert.ok(auto.result.notes.every(n => n.type === 'quarter'));
    assert.equal(auto.used, 'enhanced');
    assert.equal(auto.quality, quality);
    assert.equal(auto.disagreement, originalCount > 0);
    assert.equal(auto.image.width, processed.image.width);
    assert.ok(auto.result.notes.every(n => n.x < auto.image.width && n.y < auto.image.height));
  });
}
test('Prefer a readable original when enhancement drops a note, and keep soft-blur accuracy', () => {
  assert.deepEqual(read(recognize(fixture(8, { noise: 170, contrast: 180 }))), expected);
  const noisy = fixture(8, { noise: 190, contrast: 180 });
  const enhanced = recognize(noisy, {}, 'enhanced');
  const auto = recognize(noisy);
  assert.notDeepEqual(read(enhanced), expected);
  assert.equal(auto.used, 'original');
  assert.deepEqual(read(auto), expected);
  assert.equal(auto.disagreement, true);
  const soft = recognize(fixture(10, { blur: 2 }));
  assert.deepEqual(read(soft), expected);
  assert.equal(soft.quality, 'soft');
});
test('Composite transparent pixels over white without modifying the source', () => {
  const input = fixture(14);
  for (let i = 0; i < input.data.length; i += 4) {
    if (input.data[i] > 230) input.data.fill(0, i, i + 4);
  }
  const output = recognize(input, {}, 'enhanced');
  assert.deepEqual(read(output), expected);
  assert.equal(output.image.data[3], 255);
  assert.equal(input.data[3], 0);
});
test('Reject invalid buffers, unknown modes and blank pages', () => {
  assert.throws(() => enhance({ data: [], width: 120, height: 100 }), RangeError);
  assert.throws(() => recognize(null, {}, 'typo'), RangeError);
  const input = fixture(12);
  input.data.fill(255);
  assert.throws(() => recognize(input));
});
