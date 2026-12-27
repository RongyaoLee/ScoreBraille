#!/usr/bin/env node
'use strict';
// Deterministic offline experiment. Every page contains newly generated,
// independent notation symbols. No external images or scores are loaded.
const fs = require('node:fs');
const path = require('node:path');
const { recognize } = require('../web/omr.js');
const { enhance, compare } = require('../web/enhance.js');
const root = path.resolve(__dirname, '..');
const config = { train: 8000, holdout: 800, trainSeed: 170310, holdoutSeed: 610497 };
function random(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function exercise(seed) {
  const rand = random(seed);
  const int = (a, b) => a + Math.floor(rand() * (b + 1 - a));
  const g = int(4, 16), count = int(3, 9);
  const positions = [4 + rand()];
  for (let i = 1; i < count; i++) positions.push(positions[i - 1] + 2.6 + 2.8 * rand());
  const width = Math.ceil((positions[count - 1] + 3.6) * g), height = 14 * g;
  const size = width * height;
  let pixels = new Float32Array(size);
  const label = [];
  const tilt = rand() < 0.35 ? 0 : (rand() - 0.5) * 0.075;
  const thick = Math.max(1, Math.round(g * (0.07 + 0.055 * rand())));
  for (let line = 0; line < 5; line++) {
    const start = width * (5 + line) * g;
    for (let j = 0; j < thick; j++) pixels.fill(1, start + j * width + g, start + j * width + width - g);
  }
  const fill = rand();
  for (const pos of positions) {
    const k = int(-2, 10);
    const x = Math.round(pos * g), y = Math.round((9 - k / 2) * g);
    const value = 0.65 * rand() + 0.35 * fill;
    const type = value < 0.54 ? 'quarter' : value < 0.84 ? 'half' : 'whole';
    label.push({ x: x - tilt * (y - height / 2), y: y + tilt * (x - width / 2), type,
      step: 'CDEFGAB'[(30 + k) % 7], octave: Math.floor((30 + k) / 7) });
    if (k === -2 || k === 10) pixels.fill(1, y * width + x - g, y * width + x + g);
    const wide = type === 'whole', angle = wide ? 0 : 0.2 + rand() * 0.21;
    const c = Math.cos(angle), s = Math.sin(angle);
    const rx = (wide ? 0.77 : 0.56) + 0.05 * rand(), ry = 0.42 + 0.06 * rand();
    for (let dy = -g; dy <= g; dy++) {
      for (let dx = -g; dx <= g; dx++) {
        const u = (c * dx - s * dy) / g, v = (s * dx + c * dy) / g;
        if ((u / rx) ** 2 + (v / ry) ** 2 > 1) continue;
        if (type !== 'quarter' && (u / (wide ? 0.34 : 0.40)) ** 2 + (v / (wide ? 0.32 : 0.235)) ** 2 < 1) continue;
        pixels[(y + dy) * width + x + dx] = 1;
      }
    }
    if (!wide) {
      const sign = k >= 4 ? -1 : 1;
      const stem = Math.round(g * (rx - 0.065)), length = g * (2.9 + 0.65 * rand());
      for (let d = 0; d < length; d++) {
        for (let j = 0; j < Math.max(1, Math.round(g * 0.11)); j++) {
          pixels[(y - sign * d) * width + x + sign * (stem + j)] = 1;
        }
      }
    }
  }
  const blur = [0, 0, 0, 1, 1, 2, 3][int(0, 6)];
  for (let pass = 0; pass < blur; pass++) {
    for (const stride of [width, 1]) {
      const next = new Float32Array(size);
      for (let i = stride; i < size - stride; i++) {
        next[i] = 0.25 * (pixels[i - stride] + 2 * pixels[i] + pixels[i + stride]);
      }
      pixels = next;
    }
  }
  const data = new Uint8ClampedArray(size * 4);
  const shade = 105 * rand(), ink = int(20, 230), noise = 16 * rand();
  const fade = rand() * 0.9, phase = rand();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sx = Math.round(x + (y - height / 2) * tilt);
      const sy = Math.round(y - (x - width / 2) * tilt);
      const amount = sx < 0 || sy < 0 || sx >= width || sy >= height ? 0 : pixels[sy * width + sx];
      const p = 4 * (y * width + x);
      const lum = 245 - shade * (x / width) - ink * amount * (1 - fade * Math.abs(x / width - phase)) +
        noise * (rand() - 0.5);
      data[p] = data[p + 1] = data[p + 2] = lum;
      data[p + 3] = 255;
    }
  }
  return { image: { data, width, height }, label, gap: g };
}

function outcome(result, label, gap, scale) {
  const notes = result ? result.notes : [];
  const used = new Set();
  for (const note of notes) {
    const match = label.findIndex((n, i) => !used.has(i) && n.step === note.step &&
      n.octave === note.octave && n.type === note.type && Math.abs(note.x / scale - n.x) <= 0.67 * gap);
    if (match >= 0) used.add(match);
  }
  return { hits: used.size, predicted: notes.length, expected: label.length,
    exact: +(used.size === label.length && notes.length === label.length),
    f1: 2 * used.size / (notes.length + label.length) };
}

function sample(seed) {
  const { image, label, gap } = exercise(seed);
  const processed = enhance(image);
  const read = img => {
    try { return recognize(img); }
    catch (e) { if (!/谱线|未识别|staff/i.test(e.message)) throw e; return null; }
  };
  const r = read(image), e = read(processed.image);
  const raw = outcome(r, label, gap, 1), enhanced = outcome(e, label, gap, processed.metrics.scale);
  const pair = r && e && r.xml !== e.xml ? compare(r, e, image, processed.metrics) : null;
  const delta = enhanced.f1 - raw.f1 + 0.55 * (enhanced.exact - raw.exact);
  const legacy = pair ? pair.legacy : !r && !!e;
  return { raw, enhanced, delta, features: pair && pair.features, legacy };
}

// Full-batch, L2-regularized logistic regression with a weighted pairwise
// label. A higher score chooses the enhanced page. No test labels are used.
function fit(samples) {
  const pairs = samples.filter(x => x.features && x.delta);
  const dims = pairs[0].features.length;
  const mean = Array(dims).fill(0), scale = Array(dims).fill(0);
  for (const r of pairs) r.features.forEach((v, i) => { mean[i] += v / pairs.length; });
  for (const r of pairs) r.features.forEach((v, i) => { scale[i] += (v - mean[i]) ** 2 / pairs.length; });
  scale.forEach((v, i) => { scale[i] = Math.max(0.06, Math.sqrt(v)); });
  const rows = pairs.map(r => [1, ...r.features.map((v, i) => (v - mean[i]) / scale[i])]);
  const w = Array(dims + 1).fill(0);
  for (let epoch = 0; epoch < 650; epoch++) {
    const grad = w.map((v, j) => j ? v * 0.006 : 0);
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], change = pairs[i].delta;
      let z = 0;
      for (let j = 0; j < w.length; j++) z += w[j] * row[j];
      const error = (1 / (1 + Math.exp(-z)) - +(change > 0)) * (0.3 + Math.abs(change));
      for (let j = 0; j < w.length; j++) grad[j] += error * row[j] / pairs.length;
    }
    for (let j = 0; j < w.length; j++) w[j] -= 0.20 * grad[j];
  }
  // Fold standardisation into the learned coefficients for a tiny runtime.
  const weights = mean.map((_, j) => w[j + 1] / scale[j]);
  const bias = w[0] - mean.reduce((s, v, j) => s + v * weights[j], 0);
  return { weights: weights.map(v => +v.toFixed(9)), bias: +bias.toFixed(9), pairs: pairs.length };
}

function predict({ weights, bias }, features) {
  return features.reduce((z, v, k) => z + v * weights[k], bias);
}

function evaluate(samples, params) {
  const summary = [];
  for (const method of ['original', 'enhanced', 'legacy', 'auto']) {
    let hits = 0, predicted = 0, expected = 0, exact = 0, pages = 0;
    for (const item of samples) {
      const choice = method === 'original' ? false : method === 'enhanced' ? true :
        method === 'legacy' || !item.features ? item.legacy : predict(params, item.features) > 0;
      const row = choice ? item.enhanced : item.raw;
      hits += row.hits; predicted += row.predicted; expected += row.expected; exact += row.exact;
      pages += +(row.predicted > 0);
    }
    summary.push({ method, pages, hits, predicted, expected, exact,
      f1: +(200 * hits / (expected + predicted)).toFixed(2) });
  }
  return summary;
}

function main() {
  const collect = (start, n) => Array.from({ length: n }, (_, i) => {
    if (!(i % 400)) console.log('Generating', start, i, '/', n);
    return sample(start + i);
  });
  const train = collect(config.trainSeed, config.train);
  const model = fit(train);
  const holdout = collect(config.holdoutSeed, config.holdout);
  const results = evaluate(holdout, model);
  console.table(results);
  const source = [
    '// Generated by node scripts/train-selector.cjs. No network or runtime dependencies.',
    '(function (root, factory) {',
    "  if (typeof module === 'object' && module.exports) module.exports = factory();",
    '  else root.ScoreModel = factory();',
    "})(typeof globalThis === 'undefined' ? this : globalThis, function () {",
    "  'use strict';",
    '  const weights = ' + JSON.stringify(model.weights) + ';',
    '  const bias = ' + model.bias + ';',
    '  function predict(features) {',
    '    return features.reduce((z, v, k) => z + v * weights[k], bias);',
    '  }',
    '  return { predict, dimensions: weights.length, samples: ' + config.train + ', pairs: ' + model.pairs + ' };',
    '});', ''
  ].join('\n');
  fs.writeFileSync(path.join(root, 'web/model.js'), source);
  const lines = [
    '# 图像增强选择模型', '',
    '模型在原图识别与增强识别均成功、结果有差异时，对两个结果进行比较。图像处理和推理均在设备本地完成。模型只决定采用哪份识别结果，音符由 StaffOMR 检测，盲文由规则引擎转写。', '',
    '## 可复现实验', '',
    '在项目根目录执行 `node scripts/train-selector.cjs` 可重新生成 `web/model.js` 和本报告。无需网络、外部数据集或依赖包。', '',
    '训练集 ' + config.train + ' 张，种子从 ' + config.trainSeed + ' 开始。独立留出集 ' + config.holdout +
      ' 张，种子从 ' + config.holdoutSeed + ' 开始。各自连续递增。每张含 3 至 9 个独立随机生成的全、二分或四分音符。随机改变音高、符头、间距、倾角、对比度、阴影、模糊和噪声。未采集用户图像，未下载音乐。', '',
    '训练中有 ' + model.pairs + ' 对候选结果均成功、转写不同且评分有差异，实际参与拟合。只有一方识别成功时直接采用该结果，两方转写相同则保留原图。', '',
    '用 ' + model.weights.length + ' 项特征比较谱表覆盖、节拍完整性、间距规律、原始像素对符头和符干的支持程度以及成像条件。使用带 L2 正则的逻辑回归，优化 650 轮。训练标签优先选择单页音符 F1 加 0.55 倍整页完全正确指示值更高的一方。', '',
    '## 独立留出集结果', '',
    '| 模式 | 有输出页 | 准确匹配音符 | 输出音符 | 标注音符 | 音符微平均 F1 | 整页完全正确 |',
    '|---|---:|---:|---:|---:|---:|---:|',
    ...results.map((r, i) => '| ' + ['仅原图', '仅增强', '旧规则自动选择', '训练后自动选择'][i] +
      ' | ' + r.pages + ' | ' + r.hits + ' | ' + r.predicted + ' | ' + r.expected + ' | ' + r.f1.toFixed(2) +
      '% | ' + r.exact + ' / ' + config.holdout + ' (' + (100 * r.exact / config.holdout).toFixed(2) + '%) |'),
    '', '匹配要求音名、八度、时值一致，横坐标误差不超过 0.67 个谱线间距，且标注和输出一一对应。微平均 F1 为两倍匹配数除以标注数与输出数之和。整页完全正确要求所有音符匹配，无增漏。识别失败页计入分母。', '',
    '## 适用边界', '',
    '这些数字衡量同一生成程序产生、随机种子互不重叠的单行练习图。它们不能代表真实手机照片、复杂钢琴谱、交响乐总谱、多声部或最终音乐盲文的正确率。两路都漏读的符号无法靠选择器补回。使用时仍需人工校对。', ''
  ];
  fs.writeFileSync(path.join(root, 'docs/model.md'), lines.join('\n'));
}
if (require.main === module) main();
module.exports = { exercise, outcome, fit, evaluate, predict, sample, config };
