#!/usr/bin/env node
'use strict';
// Independently drawn interval drills. No fonts, source images or training data.
// --dev uses separate development seeds. --fresh uses a new validation set
// after the original set became regression data. To compare another local
// checkout, pass --baseline=path/to/previous/web/multiscan.js.
const assert = require('node:assert/strict');
const path = require('node:path');
const current = require('../web/multiscan.js');
const cases = ['perspective', 'short', 'faded', 'clutter'];

function sheet(kind, index, dev = false, fresh = false) {
  const group = cases.indexOf(kind);
  assert.ok(group >= 0);
  const seed = dev ? 0x167b792f : fresh ? 0xb2c14375 : 0x9860d5ad;
  let state = (seed ^ Math.imul(index + 1, 0x9e3779b9) ^
    Math.imul(group + 1, 0x85ebca6b)) >>> 0;
  function random() {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) / 4294967296;
  }
  const round = Math.round;
  const gap = 6 + index % 10;
  const count = kind === 'clutter' ? 1 : 2 + index % 3;
  const width = gap * (43 + Math.floor(random() * 14));
  const height = (14 * count + 12) * gap;
  const data = new Uint8ClampedArray(width * height * 4);
  const slant = (random() - 0.5) * 0.047;
  const spread = (random() < 0.5 ? 1 : -1) * (0.014 + 0.015 * random());
  const shade = 20 + 64 * random();
  const paper = x => 247 - shade * x / width;
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = paper(i % width);
    data[i * 4 + 3] = 255;
  }
  const rows = [];
  for (let line = 0; line < count; line++) {
    const slope = slant + (kind === 'clutter' ? 0 : spread * (line / (count - 1) * 2 - 1));
    const center = (13 + line * 14) * gap;
    const short = kind === 'short' && line === count - 1;
    const end = short ? round(width * (0.35 + 0.18 * random())) : width - 2 * gap;
    const start = 2 * gap;
    const contrast = (kind === 'faded' ? 17 + 30 * random() : 72 + 121 * random());
    const notes = [];
    const mask = new Uint8Array(14 * gap * width);
    function paint(x0, y0, x1, y1, inside) {
      for (let x = round(x0); x <= round(x1); x++) {
        for (let y = round(y0); y <= round(y1); y++) {
          if (!inside || inside(x, y)) mask[(y + 7 * gap) * width + x] = 1;
        }
      }
    }
    const thickness = Math.max(1, round(gap * (0.08 + 0.07 * random())));
    for (let k = -2; k <= 2; k++) paint(start, k * gap, end, k * gap + thickness - 1);
    for (const x of [start, end]) paint(x, -2 * gap, x + thickness - 1, 2 * gap);
    const total = Math.floor((end - start) / (gap * (4.3 + random())));
    for (let j = 0; j < total; j++) {
      const cx = round(start + (j + 0.4 + 0.2 * random()) * (end - start) / total);
      const step = Math.floor(random() * 9);
      const cy = round((2 - step / 2) * gap), sign = step < 4 ? 1 : -1;
      const sx = cx + sign * round(gap * 0.52);
      paint(sx, Math.min(cy, cy - sign * 3 * gap), sx + thickness - 1, Math.max(cy, cy - sign * 3 * gap));
      const open = random() < 0.16;
      paint(cx - gap, cy - gap, cx + gap, cy + gap, (x, y) => {
        const u = (x - cx - (y - cy) * 0.27) / gap;
        const v = (y - cy + (x - cx) * 0.27) / gap;
        return (u / 0.61) ** 2 + (v / 0.48) ** 2 < 1 &&
          (!open || (u / 0.39) ** 2 + (v / 0.23) ** 2 > 1);
      });
      notes.push({ x: cx, pitch: 30 + step, type: open ? 'half' : 'quarter' });
    }
    const blur = (kind === 'faded' ? 0.10 : 0.02) + random() * 0.16;
    for (let x = 1; x < width - 1; x++) {
      const top = center - 7 * gap + round(slope * (x - width / 2));
      for (let y = 1; y < 14 * gap - 1; y++) {
        const p = y * width + x;
        const ink = (1 - 4 * blur) * mask[p] + blur * (mask[p - width] + mask[p + width] + mask[p - 1] + mask[p + 1]);
        const i = 4 * ((top + y) * width + x);
        data[i] = data[i + 1] = data[i + 2] = paper(x) - contrast * ink + random() * 6 - 3;
      }
    }
    rows.push({ center, slope, notes });
  }
  // Repeated short horizontal strokes stand in for headings and broken
  // rows of small print. They must not become a blank or duplicate staff.
  if (kind === 'clutter') {
    for (let k = 0; k < 5; k++) {
      for (let x = gap * 3; x < width - gap * 3; x += gap + 1) {
        const y = (2 + k) * gap + round(slant * (x - width / 2));
        const length = round(gap * (0.44 + random() * 0.29));
        for (let j = 0; j < length; j++) {
          const i = 4 * (y * width + x + j);
          data[i] = data[i + 1] = data[i + 2] = 80;
        }
      }
    }
  }
  return { image: { width, height, data }, rows, gap };
}

function measure(input, engine = current) {
  const { image, rows, gap } = input;
  const score = { pages: 1, rows: rows.length, read: 0, extra: 0, hits: 0, predicted: 0,
    expected: rows.reduce((sum, row) => sum + row.notes.length, 0), exact: 0 };
  let scan;
  try { scan = engine.recognize(image); }
  catch (error) {
    if (!/谱线|未识别|staff/i.test(error.message)) throw error;
    return score;
  }
  const scale = scan.image.width / image.width;
  const { staves, notes } = scan.result;
  const used = new Set();
  score.predicted = notes.length;
  for (const row of rows) {
    const i = staves.findIndex((s, i) => !used.has(i) &&
      Math.abs((s.lines[2] + 0.5) / scale - 0.5 - row.center) <= gap * 0.55);
    if (i < 0) continue;
    used.add(i);
    const local = notes.filter(n => n.staff === i);
    if (local.length) score.read++;
    for (const n of row.notes) {
      const j = local.findIndex(p => p.type === n.type && p.octave * 7 + 'CDEFGAB'.indexOf(p.step) === n.pitch &&
        Math.abs((p.x + 0.5) / scale - 0.5 - n.x) <= gap * 0.67);
      if (j >= 0) { score.hits++; local.splice(j, 1); }
    }
  }
  score.extra = staves.length - used.size;
  score.exact = +(score.hits === score.expected && score.predicted === score.expected && !score.extra);
  return score;
}

function main() {
  const dev = process.argv.includes('--dev');
  const fresh = process.argv.includes('--fresh');
  assert.ok(!(dev && fresh), 'Choose either --dev or --fresh');
  const compare = process.argv.find(x => x.startsWith('--baseline='));
  const engines = { current };
  if (compare) engines.baseline = require(path.resolve(compare.slice(11)));
  const results = {};
  for (const kind of cases) {
    for (let i = 0; i < (dev ? 10 : 40); i++) {
      const input = sheet(kind, i, dev, fresh);
      for (const [name, engine] of Object.entries(engines)) {
        const m = measure(input, engine);
        for (const label of [kind, 'all']) {
          const sum = results[label + ' ' + name] ||= {};
          for (const k in m) sum[k] = (sum[k] || 0) + m[k];
        }
      }
    }
  }
  for (const r of Object.values(results)) r.f1 = (200 * r.hits / (r.predicted + r.expected)).toFixed(2);
  console.table(results);
  if (process.argv.includes('--check')) {
    const all = results['all current'];
    assert.ok(all.read / all.rows >= 0.90, 'Too many unread rows');
    assert.ok(all.extra / all.rows <= 0.03, 'Too many unexpected staves');
    assert.ok(2 * all.hits / (all.predicted + all.expected) >= 0.88, 'Unexpected note regression');
  }
}
if (require.main === module) main();
module.exports = { sheet, measure };
