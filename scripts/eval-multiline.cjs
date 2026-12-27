#!/usr/bin/env node
'use strict';
// External layout stress test. Keep the trained weights frozen throughout.
const fs = require('node:fs');
const path = require('node:path');
const { exercise, outcome } = require('./train-selector.cjs');
const selector = require('../web/enhance.js');
const model = require('../web/model.js');
const assert = require('node:assert/strict');

const perGroup = 80;
const environments = ['倾斜', '低对比度', '倾斜与低对比度'];
const modes = ['original', 'auto'];
let state = 0x2cc1d314;
const seen = new Set();
function random() {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
}

function nextRow(gap) {
  // Match line spacing across each page and let the page, rather than
  // each row independently, determine the tilt. Don't filter on OMR output.
  for (;;) {
    const seed = 2000000 + Math.floor(random() * 4000000000);
    if (seen.has(seed)) continue;
    seen.add(seed);
    // First draw in exercise() sets the line spacing. Skip allocating a
    // page if we already know its dimensions would not match.
    const first = ((Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (4 + Math.floor(first * 13) !== gap) continue;
    const row = exercise(seed);
    assert.equal(row.gap, gap);
    if (row.label.every(n => Number.isInteger(n.x))) return row;
  }
}

function page(index, group) {
  const gap = 6 + index % 10;
  const rows = Array.from({ length: 3 }, () => nextRow(gap));
  const width = Math.max(...rows.map(r => r.image.width));
  const slope = group === 1 ? 0 : (random() > 0.5 ? 1 : -1) * (0.018 + 0.025 * random());
  const contrast = group === 0 ? 1 : 0.16 + 0.17 * random();
  const margin = Math.ceil(Math.abs(slope) * width / 2) + gap;
  const height = margin * 2 + rows[0].image.height * 3;
  const data = new Uint8ClampedArray(4 * width * height);
  data.fill(255);
  for (const [line, row] of rows.entries()) {
    const img = row.image;
    const top = margin + line * img.height;
    row.center = top + img.height / 2;
    for (let x = 0; x < img.width; x++) {
      const shift = Math.round((x - width / 2) * slope);
      for (let y = 0; y < img.height; y++) {
        const value = 249 - (249 - img.data[4 * (y * img.width + x)]) * contrast;
        const p = 4 * (x + (top + shift + y) * width);
        data[p] = data[p + 1] = data[p + 2] = value;
      }
    }
  }
  return { image: { data, width, height }, rows, gap };
}

function measure(input, mode) {
  const { image, rows, gap } = input;
  let selected;
  try { selected = selector.recognize(image, {}, mode); }
  catch (e) { if (!/谱线|未识别|staff/i.test(e.message)) throw e; }
  const expected = rows.reduce((s, r) => s + r.label.length, 0);
  const result = { pages: 1, labeledRows: 3, detected: 0, hits: 0, predicted: 0, expected, exact: 0 };
  if (!selected) return result;
  const scale = selected.image.width / image.width;
  const { notes, staves } = selected.result;
  result.predicted = notes.length;
  // Count a row at most once, even if a recognizer returns duplicate systems.
  for (const row of rows) {
    const matching = new Set();
    staves.forEach((s, i) => {
      if (Math.abs((s.lines[2] + 0.5) / scale - 0.5 - row.center) <= gap * 0.55) matching.add(i);
    });
    if (matching.size) result.detected++;
    const local = notes.filter(n => matching.has(n.staff));
    result.hits += outcome({ notes: local }, row.label, gap, scale).hits;
  }
  result.exact = +(result.hits === expected && result.predicted === expected);
  return result;
}

function main() {
  assert.equal(typeof model.predict, 'function');
  const totals = {};
  for (const [g, name] of environments.entries()) {
    console.log(name, perGroup);
    for (let i = 0; i < perGroup; i++) {
      const input = page(i, g);
      for (const mode of modes) {
        const row = measure(input, mode);
        for (const label of [name, '合计']) {
          const dest = (totals[label + ' ' + mode] ||= {});
          for (const k in row) dest[k] = (dest[k] || 0) + row[k];
        }
      }
    }
  }
  const records = [];
  for (const name of [...environments, '合计']) {
    for (const mode of modes) {
      const r = totals[name + ' ' + mode];
      const f1 = (200 * r.hits / (r.expected + r.predicted)).toFixed(2);
      const coverage = (100 * r.detected / r.labeledRows).toFixed(2);
      records.push('| ' + name + ' | ' + (mode === 'auto' ? '训练后自动' : '仅原图') + ' | ' +
        r.detected + '/' + r.labeledRows + ' (' + coverage + '%) | ' + r.hits + '/' + r.predicted +
        '/' + r.expected + ' | ' + f1 + '% | ' + r.exact + '/' + r.pages + ' |');
    }
  }
  console.log(records.join('\n'));
  const title = '## 额外测试：三行倾斜及低对比度页面';
  const file = path.join(__dirname, '..', 'docs', 'model.md');
  const before = fs.readFileSync(file, 'utf8').split(title)[0].trimEnd();
  const report = [
    before, '', title, '',
    '在上述训练完成后执行 `node scripts/eval-multiline.cjs` 可重新生成本节。该测试固定模型参数，不参与训练。单行留出样本的实际线间距为 4、5、14、15、16 像素，因此另用 6 到 15 像素的线间距进行三行版面测试。', '',
    '共 240 张独立合成页，每页 3 行，合计 720 行。每组 80 页，使用与单行训练及留出集均不重复的随机种子。每行仍保留随机光照、噪声及模糊。倾斜组施加约 1.0° 到 2.5° 的正负剪切，低对比度组把原有亮度差压缩为 16% 到 33%，第三组叠加两种变化。', '',
    '| 条件 | 模式 | 识别结果中的谱表覆盖 | 匹配 / 输出 / 标注音符 | 音符微平均 F1 | 整页完全正确 |',
    '|---|---|---:|---:|---:|---:|', ...records, '',
    '以图像中轴为准，检测到的谱表中心线与标注相差不超过 0.55 个线间距即覆盖该行。只在匹配的谱表内核对音符。识别失败计零。整页完全正确仅核对三行的音名、八度、时值与位置，未评估小节划分或盲文。此处的三行是依次演奏的独立单旋律，不能等同于管弦总谱中的同时声部。', ''
  ];
  fs.writeFileSync(file, report.join('\n'));
}
if (require.main === module) main();
