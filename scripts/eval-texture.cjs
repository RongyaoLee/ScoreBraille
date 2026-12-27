#!/usr/bin/env node
'use strict';
// Synthetic negative controls for staff detection. No external images.
const path = require('node:path');
const assert = require('node:assert/strict');
const current = require('../web/multiscan.js');
const kinds = ['weave', 'grain', 'ruled', 'single', 'faded', 'narrow'];
const positive = kind => ['single', 'faded', 'narrow'].includes(kind);

function fixture(kind, index, development = false) {
  assert.ok(kinds.includes(kind));
  let seed = ((development ? 0x47a3901c : 0x5729fa31) ^
    Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(kinds.indexOf(kind) + 1, 0x85ebca6b)) >>> 0;
  function random() {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  }
  const gap = 8 + index % 8, width = 36 * gap, height = (positive(kind) ? 14 : 23) * gap;
  const data = new Uint8ClampedArray(4 * width * height);
  const slope = (random() - 0.5) * 0.04;
  function paint(x, y, v) {
    y = Math.round(y + (x - width / 2) * slope);
    if (y < 0 || y >= height || x < 0 || x >= width) return;
    const i = 4 * (y * width + x);
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  const paper = kind === 'grain' || kind === 'weave' ? 115 + 40 * random() : 240;
  const thread = 2 + Math.floor(random() * 4);
  for (let y = -gap; y < height + gap; y++) {
    for (let x = 0; x < width; x++) {
      let value = paper + 3 * (random() - 0.5);
      if (kind === 'grain') {
        // Coarse paper with varying concentrations of dark fibres.
        value += 59 * (random() - 0.5) - 7 * Math.sin(2 * Math.PI * y / gap);
      } else if (kind === 'weave') {
        const warp = x % thread === 0, weft = y % gap === 0;
        value += 24 * (random() - 0.5) - (warp ? 14 : 0) - (weft ? 33 : 0);
      }
      paint(x, y, value);
    }
  }
  const ink = kind === 'faded' ? 217 : 23;
  const start = (kind === 'narrow' ? 10 : 2) * gap;
  const end = (kind === 'narrow' ? 21 : 34) * gap;
  if (positive(kind) || kind === 'ruled') {
    const first = positive(kind) ? 5 : 1, last = positive(kind) ? 9 : 21;
    for (let k = first; k <= last; k++) {
      for (let x = start; x < end; x++) paint(x, k * gap, ink);
    }
  }
  if (positive(kind)) {
    const x = Math.round((start + end) / 2), y = 8 * gap;
    for (let j = -gap; j <= gap; j++) for (let i = -gap; i <= gap; i++) {
      if (((i - 0.28 * j) / (0.62 * gap)) ** 2 + ((j + 0.28 * i) / (0.47 * gap)) ** 2 < 1)
        paint(x + i, y + j, ink);
    }
    for (let j = 0; j < 3 * gap; j++) paint(x + Math.round(0.54 * gap), y - j, ink);
  } else if (kind !== 'grain') {
    // Loose threads and isolated ink stains make accidental head-like
    // intersections. The repeated lines cover the entire page.
    for (let k = 0; k < 24; k++) {
      const x = Math.round(width * (0.1 + 0.8 * random()));
      const y = Math.round(height * (0.1 + 0.8 * random()));
      const r = gap * (0.36 + 0.32 * random());
      const length = gap * (1 + 4 * random());
      for (let j = 0; j < length; j++) paint(x, y + j, ink);
      for (let j = -gap; j <= gap; j++) for (let i = -gap; i <= gap; i++)
        if (i * i + j * j < r * r) paint(x + i + Math.round(r), y + j, ink);
    }
  }
  return { width, height, data };
}

function evaluate(engine, development) {
  const table = {};
  for (const kind of kinds) {
    const row = table[kind] = { pages: 0, basic: 0, advanced: 0, correct: 0 };
    for (let i = 0; i < (development ? 8 : 24); i++) {
      const image = fixture(kind, i, development);
      row.pages++;
      for (const advanced of [false, true]) {
        try {
          const { result } = engine.recognize(image, { advanced });
          row[advanced ? 'advanced' : 'basic']++;
          const n = result.notes[0];
          if (positive(kind) && result.notes.length === 1 && result.staves.length === 1 &&
              n.step === 'G' && n.octave === 4 && n.type === 'quarter' && !n.dots) row.correct++;
        } catch (error) {
          if (!/谱线|未识别|staff/i.test(error.message)) throw error;
        }
      }
    }
  }
  return table;
}

if (require.main === module) {
  const dev = process.argv.includes('--dev');
  const baseline = process.argv.find(a => a.startsWith('--baseline='));
  if (baseline) {
    console.log('Baseline');
    console.table(evaluate(require(path.resolve(baseline.slice(11))), dev));
  }
  const rows = evaluate(current, dev);
  console.log('Current. Basic and advanced count pages returning notes. Correct counts exact positive scans across both modes.');
  console.table(rows);
  if (process.argv.includes('--check')) {
    for (const [kind, row] of Object.entries(rows)) {
      if (positive(kind)) assert.ok(row.correct >= 1.9 * row.pages, 'Lost positive controls: ' + kind);
      else assert.equal(row.basic + row.advanced, 0, 'False staff on ' + kind);
    }
  }
}
module.exports = { fixture, evaluate };
