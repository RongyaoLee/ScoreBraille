#!/usr/bin/env node
'use strict';
// Evaluate the checked-in selector through the same entry point as the app.
// Importing the generator does not run its training CLI.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { exercise, outcome, config } = require('./train-selector.cjs');
const { recognize } = require('../web/enhance.js');
const model = require('../web/model.js');

const perGap = 50;
const gaps = Array.from({ length: 13 }, (_, i) => 4 + i);
const pageCount = perGap * gaps.length;
// Percentages, allowing about 2 pp for pooled note F1 and 3 pp for exact
// sheets below the measured reference in docs/quality.md.
const floors = {
  original: { f1: 69.2, exactRate: 39.0 },
  auto: { f1: 80.6, exactRate: 53.6 }
};

// A 32-bit Weyl sequence and MurmurHash3's finalizer decorrelate the first
// draw of exercise()'s LCG, which determines the staff spacing.
function mixedSeed(i) {
  let x = (0x73ab219d + Math.imul(i, 0x9e3779b9)) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

function* sheets() {
  const selected = new Set();
  const counts = new Map(gaps.map(g => [g, 0]));
  for (let i = 0; i < 10000; i++) {
    const seed = mixedSeed(i);
    if (((seed - config.trainSeed) >>> 0) < config.train ||
        ((seed - config.holdoutSeed) >>> 0) < config.holdout ||
        selected.has(seed) || selected.has(seed - 1) || selected.has(seed + 1)) continue;
    const sheet = exercise(seed);
    const n = counts.get(sheet.gap);
    assert.notEqual(n, undefined, 'Unexpected staff spacing');
    if (n >= perGap) continue;
    selected.add(seed);
    counts.set(sheet.gap, n + 1);
    yield sheet;
    if (selected.size === pageCount) return;
  }
  throw new Error('Could not fill every staff spacing group');
}

function score({ image, label, gap }, mode) {
  let read;
  try {
    read = recognize(image, {}, mode);
  } catch (error) {
    // No staff or no notes is a measured failure. Unexpected errors fail CI.
    if (!/^(没有找到五条等距谱线|找到谱线，但未识别出清晰的音符)/.test(error.message)) throw error;
    return outcome(null, label, gap, 1);
  }
  return outcome(read.result, label, gap, read.image.width / image.width);
}

function evaluate() {
  assert.equal(typeof model.predict, 'function', 'The checked-in selector is required');
  const rows = Object.keys(floors).map(mode => ({
    mode, pages: 0, nonempty: 0, hits: 0, predicted: 0, expected: 0, exact: 0
  }));
  for (const sheet of sheets()) {
    for (const row of rows) {
      const result = score(sheet, row.mode);
      row.pages++;
      if (result.predicted) row.nonempty++;
      for (const key of ['hits', 'predicted', 'expected', 'exact']) row[key] += result[key];
    }
  }
  for (const row of rows) {
    assert.equal(row.pages, pageCount);
    row.f1 = 200 * row.hits / (row.expected + row.predicted);
    row.exactRate = 100 * row.exact / row.pages;
  }
  return rows;
}

function regressions(rows) {
  const failures = [];
  for (const row of rows) {
    for (const [key, floor] of Object.entries(floors[row.mode])) {
      const value = row[key];
      if (!Number.isFinite(value) || value < floor) {
        failures.push(row.mode + ' ' + key + ' ' + value.toFixed(3) + '% below ' + floor + '%');
      }
    }
  }
  return failures;
}

if (require.main === module) {
  const rows = evaluate();
  const failures = regressions(rows);
  const report = [
    '## Single-staff OMR regression check', '',
    pageCount + ' synthetic sheets, ' + perGap + ' for each spacing from 4 to 16 px. No training.', '',
    '| Mode | Nonempty | Matched | Predicted | Expected | Micro F1 (floor) | Exact sheets | Exact rate (floor) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...rows.map(r => '| ' + [r.mode, r.nonempty, r.hits, r.predicted, r.expected,
      r.f1.toFixed(2) + '% (' + floors[r.mode].f1 + '%)', r.exact,
      r.exactRate.toFixed(2) + '% (' + floors[r.mode].exactRate + '%)'].join(' | ') + ' |'),
    '', ...failures.map(f => '- FAIL ' + f), ''
  ].join('\n');
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report);
  if (failures.length) process.exitCode = 1;
}
module.exports = { sheets, evaluate, regressions };
