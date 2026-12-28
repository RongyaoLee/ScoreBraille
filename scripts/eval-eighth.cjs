#!/usr/bin/env node
'use strict';
// Independent symbols generated in pixels. No score, font or photograph is
// read. Every seed contributes one page, even if recognition throws.
const path = require('node:path');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const current = path.resolve(__dirname, '../web');
const groups = ['up', 'down', 'beam', 'quarter', 'dotted', 'sixteenth'];
const names = ['上行符干单符尾', '下行符干单符尾', '横梁八分', '四分', '附点四分', '双横梁十六分'];
const perSet = 180;
function exercise(seed, degraded = false, row = null) {
  let state = seed >>> 0;
  const rand = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const between = (a, b) => a + rand() * (b - a);
  const integer = (a, b) => Math.floor(between(a, b + 1));
  const g = row ? row.gap : degraded ? integer(8, 15) : integer(11, 19);
  const controls = seed % 5 === 0;
  const symbols = controls ? ['quarter', 'quarter', 'dotted', 'dotted', 'sixteenth'] :
    ['up', 'down', 'beam', 'quarter', 'dotted', 'sixteenth'];
  for (let i = symbols.length - 1; i; i--) {
    const j = integer(0, i);
    [symbols[i], symbols[j]] = [symbols[j], symbols[i]];
  }
  const label = [];
  let pos = between(3.7, 4.8);
  for (const group of symbols) {
    const dir = group === 'up' ? 1 : group === 'down' ? -1 : rand() < 0.5 ? 1 : -1;
    const connected = group === 'beam' || group === 'sixteenth';
    const pitch = dir === 1 ? integer(-1, 4) : integer(4, 9);
    const length = between(3.12, 3.88);
    for (let j = 0; j < (connected ? 2 : 1); j++) {
      const k = pitch + (j ? integer(-1, 1) : 0);
      const type = group === 'sixteenth' ? '16th' : group === 'quarter' || group === 'dotted' ? 'quarter' : 'eighth';
      const x = pos, y = 9 - k / 2;
      label.push({ x, y, sx: x + dir * 0.54, tip: y - dir * length, k, dir, group, type,
        step: 'CDEFGAB'[(30 + k) % 7], octave: Math.floor((30 + k) / 7), dots: +(group === 'dotted'), second: j });
      pos += connected && !j ? between(2.6, 4.6) : between(3.6, 5.0);
    }
  }
  const width = Math.ceil((pos + 0.25) * g), height = 14 * g;
  let ink = new Float32Array(width * height);
  function paint(x1, y1, x2, y2, inside) {
    for (let y = Math.ceil(y1 * g); y <= y2 * g; y++) {
      for (let x = Math.ceil(x1 * g); x <= x2 * g; x++) {
        if (!inside || inside(x / g, y / g)) ink[y * width + x] = 1;
      }
    }
  }
  const thickness = between(0.043, 0.075);
  for (let j = 5; j <= 9; j++) paint(1, j - thickness, width / g - 1, j + thickness);
  // Optional staff-recovery fixtures. Fade only the specified ruling,
  // before placing any symbols, so ground truth is unchanged.
  if (row?.edge) {
    for(let x=Math.floor(width*.25);x<width;x++) ink[row.edge*g*width+x]*=row.fade;
  }
  function disk(x, y, r) {
    paint(x - r, y - r, x + r, y + r, (u, v) => (u - x) ** 2 + (v - y) ** 2 <= r * r);
  }
  for (const [i, n] of label.entries()) {
    const { x, y, sx, tip, group, dir, k } = n;
    if (k === -2 || k === 10) paint(x - 0.94, y - thickness, x + 0.94, y + thickness);
    const angle = between(0.18, 0.4), c = Math.cos(angle), s = Math.sin(angle);
    const rx = between(0.57, 0.64), ry = between(0.43, 0.48);
    paint(x - 1, y - 1, x + 1, y + 1, (a, b) => {
      const dx = a - x, dy = b - y;
      return ((c * dx - s * dy) / rx) ** 2 + ((s * dx + c * dy) / ry) ** 2 <= 1;
    });
    const stem = Math.max(0.51 / g, between(0.052, 0.076));
    paint(sx - stem, Math.min(y, tip), sx + stem, Math.max(y, tip));
    if (n.dots) disk(x + between(1.12, 1.30), y - (k % 2 === 0 ? 0.5 : 0), between(0.155, 0.20));
    if (group === 'up' || group === 'down') {
      // Variable-width cubic curve. Both stem directions sweep to the right,
      // with a broad root and a tapering tip returning towards the stem.
      const reach = between(0.87, 1.26), depth = between(1.74, 2.28);
      const shoulder = between(0.24, 0.55), curl = between(0.38, 0.89);
      const weight = between(0.17, 0.235);
      for (let j = 0; j <= 4 * g; j++) {
        const t = j / (4 * g), u = 1 - t;
        const dx = reach * (3 * u * u * t * shoulder + 3 * u * t * t * 1.28 + t ** 3 * curl);
        const dy = depth * (3 * u * u * t * 0.29 + 3 * u * t * t * 0.39 + t ** 3);
        disk(sx + dx, tip + dir * dy, Math.max(0.054, weight * (1 - t * t * 0.79)));
      }
    }
    if (n.second) {
      const left = label[i - 1];
      const half = between(0.195, 0.255), sep = between(0.72, 0.86);
      for (let j = 0; j < (group === 'beam' ? 1 : 2); j++) {
        const y0 = left.tip + dir * j * sep, y1 = tip + dir * j * sep;
        paint(left.sx, Math.min(y0, y1) - half, sx, Math.max(y0, y1) + half,
          (a, b) => Math.abs(b - y0 - (a - left.sx) * (y1 - y0) / (sx - left.sx)) <= half);
      }
    }
  }
  if (degraded) for (const stride of [1, width]) {
    const next = new Float32Array(ink.length);
    for (let i = stride; i < ink.length - stride; i++) next[i] = (ink[i - stride] + 2 * ink[i] + ink[i + stride]) / 4;
    ink = next;
  }
  const slope = degraded ? between(-0.036, 0.036) : 0;
  const contrast = degraded ? between(46, 166) : 224;
  const shade = degraded ? between(18, 84) : 0;
  const noise = degraded ? between(3, 13) : 0;
  const data = new Uint8ClampedArray(ink.length * 4);
  for (let x = 0; x < width; x++) {
    const shift = Math.round((x - width / 2) * slope);
    for (let y = 0; y < height; y++) {
      const i = 4 * (y * width + x);
      const value = 248 - shade * x / width - contrast * (ink[(y - shift) * width + x] || 0) + noise * (rand() - 0.5);
      data[i] = data[i + 1] = data[i + 2] = value;
      data[i + 3] = 255;
    }
  }
  for (const n of label) {
    n.x *= g;
    n.y = n.y * g + Math.round((n.x - width / 2) * slope);
    delete n.sx; delete n.tip;
  }
  return { image: { data, width, height }, gap: g, label, degraded, controls };
}

function measure(sample, engine = require('../web/multiscan.js')) {
  const { image, gap, label, controls } = sample;
  let selected;
  try { selected = engine.recognize(image, { advanced: true }, 'auto'); }
  catch (e) { if (!/谱线|未识别|staff/i.test(e.message)) throw e; }
  const scale = selected ? selected.image.width / image.width : 1;
  const notes = selected ? selected.result.notes : [];
  const stats = { pages: 1, failures: +!selected, exact: 0, expected: label.length, predicted: notes.length,
    hits: 0, eighth: 0, out8: 0, hit8: 0, false8Control: 0, controls: +controls };
  for (const key of groups) stats[key] = stats[key + 'Hits'] = 0;
  for (const n of label) { stats[n.group]++; stats.eighth += +(n.type === 'eighth'); }
  const used = new Set();
  for (const n of notes) {
    if (n.type === 'eighth') { stats.out8++; if (controls) stats.false8Control++; }
    const index = label.findIndex((r, i) => !used.has(i) && r.step === n.step && r.octave === n.octave &&
      r.type === n.type && r.dots === (n.dots || 0) &&
      Math.abs((n.x + 0.5) / scale - 0.5 - r.x) <= 0.67 * gap &&
      Math.abs((n.y + 0.5) / scale - 0.5 - r.y) <= 0.67 * gap);
    if (index < 0) continue;
    used.add(index);
    stats[label[index].group + 'Hits']++;
    stats.hits++;
    if (n.type === 'eighth') stats.hit8++;
  }
  stats.exact = +(stats.hits === label.length && notes.length === label.length);
  return stats;
}

function run(engine = require('../web/multiscan.js'), count = perSet, offset = 0) {
  const aggregate = { clean: {}, degraded: {}, total: {} };
  for (const degraded of [false, true]) {
    for (let i = 0; i < count; i++) {
      const r = measure(exercise((degraded ? 92000003 : 71000003) + 919 * (offset + i), degraded), engine);
      for (const dest of [aggregate[degraded ? 'degraded' : 'clean'], aggregate.total]) {
        for (const k of Object.keys(r)) dest[k] = (dest[k] || 0) + r[k];
      }
    }
  }
  return aggregate;
}

const pct = (x, y) => y ? (100 * x / y).toFixed(2) + '%' : '—';

// Use raw counts rather than rounding percentages before testing a limit.
// Report every regression in one run, even when recognition fails entirely.
function check({ total: t, degraded: d }, batches = 1) {
  const errors = [];
  function minimum(label, hits, count, threshold) {
    if (!(count > 0 && hits * 100 >= threshold * count)) {
      errors.push(label + ' ' + pct(hits, count) + ' (minimum ' + threshold + '%)');
    }
  }
  minimum('Eighth-note F1', 2 * t.hit8, t.eighth + t.out8, 95);
  if (t.out8 - t.hit8 > 6 * batches) errors.push('More than ' + 6*batches + ' false eighth notes');
  minimum('Up-stem flag recall', t.upHits, t.up, 88);
  minimum('Down-stem flag recall', t.downHits, t.down, 88);
  minimum('Degraded eighth-note F1', 2 * d.hit8, d.eighth + d.out8, 90);
  if (!(t.controls > 0 && t.false8Control <= 2 * batches)) {
    errors.push('Control-page false positives ' + t.false8Control + ' (maximum ' + 2*batches + ')');
  }
  minimum('All-note F1', 2 * t.hits, t.expected + t.predicted, 89);
  minimum('Sixteenth-note recall', t.sixteenthHits, t.sixteenth, 88);
  if (errors.length) throw new Error('Eighth-note quality check failed\n' + errors.join('\n'));
}

function main() {
  const argv = process.argv.slice(2);
  const version = dir => createHash('sha256').update(fs.readFileSync(path.join(dir, 'omr.js'))).digest('hex').slice(0, 12);
  const dirs = [];
  if (argv.includes('--baseline')) dirs.push(['旧版', path.resolve(argv[argv.indexOf('--baseline') + 1])]);
  dirs.push(['当前版', current]);
  const extra = argv.includes('--extra');
  if (extra && argv.includes('--report')) throw new Error('Use --report only on the original set');
  const table = [], detail = [];
  let candidate;
  for (const [name, dir] of dirs) {
    const title = name + ' ' + version(dir);
    const result = run(require(path.join(dir, 'multiscan.js')), extra ? 1080 : perSet, extra ? 5000 : 0);
    if (dir === current) candidate = result;
    console.log(title, JSON.stringify(result));
    for (const [key, condition] of [['clean', '清晰'], ['degraded', '退化'], ['total', '合计']]) {
      const r = result[key], titleRow = '| ' + title + ' | ' + condition;
      table.push(titleRow + ' | ' + [r.hit8, r.out8, r.eighth].join('/') + ' | ' + pct(r.hit8, r.out8) +
        ' | ' + pct(r.hit8, r.eighth) + ' | ' + pct(2 * r.hit8, r.eighth + r.out8) + ' | ' +
        (r.out8 - r.hit8) + ' | ' + r.false8Control + ' | ' + pct(2 * r.hits, r.expected + r.predicted) +
        ' | ' + r.exact + '/' + r.pages + ' |');
      detail.push(titleRow + ' | ' + groups.map(k => r[k + 'Hits'] + '/' + r[k] + ' (' + pct(r[k + 'Hits'], r[k]) + ')').join(' | ') + ' |');
    }
  }
  const report = [
    '# 八分音符图像识别评测', '',
    '在仓库根目录运行 `node scripts/eval-eighth.cjs --report` 可重建当前版本的表格。若保留了旧版 web 目录，在命令后附加 `--baseline 旧版目录` 即可对照。版本列为 omr.js 文件 SHA-256 的前 12 位。', '',
    '使用独立随机生成的符号，不读取曲目、字体文件或照片。固定 360 页，清晰和退化各 180 页，均开启高级识别及自动增强。每组含 36 页只有四分、附点四分和成对十六分音符的对照图。所有种子直接计分，不重抽失败页。', '',
    '清晰组的线间距为 11 至 19 像素。退化组为 8 至 15 像素，并加入离焦模糊、随机淡墨、光照不均、噪声和最大约 2.1° 的剪切。单符尾用不同弯曲程度、宽度和长度的锥形曲线生成。', '',
    '| 版本 | 条件 | 八分匹配/输出/标注 | 八分精确率 | 八分召回率 | 八分 F1 | 八分误报 | 其中纯对照误报 | 全部音符 F1 | 整页正确 |',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|', ...table, '',
    '## 按标注类别计算召回率', '',
    '| 版本 | 条件 | ' + names.join(' | ') + ' |', '|---|---|---:|---:|---:|---:|---:|---:|', ...detail, '',
    '每个匹配必须同时满足音名、八度、时值类型和附点数一致，横纵位置与标注分别相距不超过 0.67 个线间距。每个标注只能匹配一次。误报包括音高或位置不符的八分音符输出及重复输出。整页正确要求所有标注均匹配且没有额外音符。', '',
    '这些是单行合成图的结果。横梁和独立符尾按标注来源分组，指标考察音符本身，不衡量 MusicXML 横梁连接、小节划分或盲文输出。真实印刷字体、复杂声部和手机照片仍需单独验证。', ''
  ].join('\n');
  if (extra) console.log('Additional synthetic pages, indices 5000–6079 for each condition', ...table);
  else console.log(report);
  if (argv.includes('--check')) check(candidate, extra ? 6 : 1);
  if (argv.includes('--report')) fs.writeFileSync(path.resolve(__dirname, '../docs/eighth.md'), report);
}
module.exports = { exercise, measure, run, check };
if (require.main === module) main();
