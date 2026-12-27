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

function measure(input, mode, engine = selector) {
  const { image, rows, gap } = input;
  let selected;
  try { selected = engine.recognize(image, {}, mode); }
  catch (e) { if (!/谱线|未识别|staff/i.test(e.message)) throw e; }
  const expected = rows.reduce((s, r) => s + r.label.length, 0);
  const result = { pages: 1, labeledRows: 3, detected: 0, read: 0, hits: 0, predicted: 0, expected, exact: 0 };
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
    if (local.length) result.read++;
    result.hits += outcome({ notes: local }, row.label, gap, scale).hits;
  }
  result.exact = +(result.hits === expected && result.predicted === expected);
  return result;
}

function main(multi = false) {
  if (multi) state = 0xfcc13865;
  const compare = multi ? ['auto', 'multi'] : modes;
  const engine = multi && require('../web/multiscan.js');
  const times = {auto: 0, multi: 0, original: 0};
  const changes = {better: 0, equal: 0, worse: 0};
  assert.equal(typeof model.predict, 'function');
  const totals = {};
  for (const [g, name] of environments.entries()) {
    console.log(name, perGroup);
    for (let i = 0; i < perGroup; i++) {
      const input = page(i, g);
      let baseline;
      for (const mode of compare) {
        const start = performance.now();
        const row = mode === 'multi' ? measure(input, 'auto', engine) : measure(input, mode);
        times[mode] += performance.now() - start;
        if (mode === 'auto') baseline = row;
        if (mode === 'multi') {
          // Compare paired F1 by cross multiplication to avoid rounding ties.
          const delta = row.hits * (baseline.expected + baseline.predicted) -
            baseline.hits * (row.expected + row.predicted);
          changes[delta > 0 ? 'better' : delta < 0 ? 'worse' : 'equal']++;
        }
        for (const label of [name, '合计']) {
          const dest = (totals[label + ' ' + mode] ||= {});
          for (const k in row) dest[k] = (dest[k] || 0) + row[k];
        }
      }
    }
  }
  const records = [];
  for (const name of [...environments, '合计']) {
    for (const mode of compare) {
      const r = totals[name + ' ' + mode];
      const f1 = (200 * r.hits / (r.expected + r.predicted)).toFixed(2);
      const detected = multi ? r.read : r.detected;
      const coverage = (100 * detected / r.labeledRows).toFixed(2);
      records.push('| ' + name + ' | ' + (mode === 'multi' ? '自动分行' : mode === 'auto' ? '训练后自动' : '仅原图') + ' | ' +
        detected + '/' + r.labeledRows + ' (' + coverage + '%) | ' + r.hits + '/' + r.predicted +
        '/' + r.expected + ' | ' + f1 + '% | ' + r.exact + '/' + r.pages + ' |');
    }
  }
  console.log(records.join('\n'));
  if (multi) {
    const single = 640;
    let split = 0;
    for (let i = 0; i < single; i++) {
      const { image } = exercise(134314879 + i * 1117);
      if (engine.bands(image).length > 1) split++;
    }
    console.log({times, changes, single, split});
    if (process.argv.includes('--check')) {
      const m = totals['合计 multi'];
      assert.ok(m.read / m.labeledRows >= .9, 'Less than 90% of the reference staves produced notes');
      assert.ok(2 * m.hits / (m.predicted + m.expected) >= .83, 'Multiline micro F1 below 83%');
      assert.ok(m.exact / m.pages >= .25, 'Fewer than one in four pages matched exactly');
      assert.ok(split <= 3, 'Single-line scores were split too often');
      return;
    }
    const report = [
      '# 自动分行的三行谱识别评测', '',
      '用 `node scripts/eval-multiline.cjs --multiscan` 在本地复现本表。固定训练好的选择器参数，使用独立种子 0xfcc13865。两种方法处理同一批页面，均使用基础识别模式。训练和初次三行评测均未使用这批样本。这组题此后用于回归测试。', '',
      '本次共生成 240 页、720 行互相独立的单旋律合成练习图。每组各 80 页，每页 3 行，线间距为 6 至 15 像素。每行随机改变光照、墨色、噪点及模糊程度。在倾斜组中，整页施加约 1.0° 到 2.5° 的正负剪切。在低对比度组中，将明暗差缩小到原来的 16% 至 33%。第三组同时施加这两种变化。', '',
      '| 条件 | 模式 | 读出音符的行数 | 匹配 / 输出 / 标注音符 | 音符微平均 F1 | 整页完全正确 |',
      '|---|---|---:|---:|---:|---:|', ...records, '',
      '单独计算每页音符 F1，' + changes.better + ' 页提高，' + changes.equal + ' 页持平，' + changes.worse +
        ' 页下降。另用 ' + single + ' 张合成单行谱检查是否误触发分行，其中 ' + split + ' 张被探测为多行。', '',
      '基准方法使用训练好的模型在原图与增强后的整页间选择。自动分行保留整页结果，寻找方向一致、近似等距的五条谱线组，按行校正倾斜，对淡墨区域按列估计纸面亮度并提升对比度，然后独立重试。合并时会比较音符横向覆盖、数量及过密情况，并重新编号小节，换算到原图坐标。手动指定原图或增强图时直接走原流程。', '',
      '以图像中轴为准，检测到的谱表中心线与标注相差不超过 0.55 个线间距，并且读出至少一个音符，才计入已读行数。检测到但没有读出音符的行仍会在界面中提示。每个标注音符只能匹配一次，音名、八度和时值必须一致，横向位置误差不超过 0.67 个线间距。F1 为两倍匹配数除以标注数与输出数之和。整页正确要求所有标注都匹配且无额外输出。失败页按零匹配处理。', '',
      '该评测未覆盖真实手机照片、跨行连线、同时声部、曲谱排版错误、小节划分或盲文转写。三行表示依次演奏的单声部旋律。该方法无法从乐器总谱自动推断声部。实际使用中请检查缺行、重复和错音。', ''
    ];
    fs.writeFileSync(path.join(__dirname, '..', 'docs', 'multiline.md'), report.join('\n'));
    return;
  }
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
module.exports = { page, measure };
if (require.main === module) main(process.argv.includes('--multiscan'));
