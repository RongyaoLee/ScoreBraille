/* Global and local image preparation for StaffOMR. Inputs stay untouched.
 * Keep the working buffers monochrome until the final RGBA conversion. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    let model = null;
    try { model = require('./model.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
    module.exports = factory(require('./omr.js'), model);
  } else root.ScoreEnhance = factory(root.StaffOMR, root.ScoreModel);
})(typeof globalThis === 'undefined' ? this : globalThis, function (omr, model) {
  'use strict';
  const clamp = (v, min, max) => Math.max(min, Math.min(v, max));
  const round = Math.round;

  function quantile(hist, p) {
    let remaining = hist.reduce((a, b) => a + b, 0) * p;
    for (let i = 0; i < hist.length; i++) if ((remaining -= hist[i]) <= 0) return i;
    return hist.length - 1;
  }

  // This is only a sampling hint; the OMR pass separately locates and
  // deskews every staff. Require *all* five ridges, ignoring isolated text.
  function estimateGap(profile, w, h) {
    let best = 0, gap = 0;
    const peaks = [];
    for (let y = 1; y < h - 1; y++) {
      if (profile[y] > w * 1.5 && profile[y] > profile[y - 1] && profile[y] >= profile[y + 1]) {
        peaks.push(y);
      }
    }
    for (const y of peaks) {
      for (let g = 3; g <= 42 && y + 4 * g < h - 1; g++) {
        let min = profile[y], sum = min;
        for (let i = 1; i < 5; i++) {
          const k = y + i * g;
          const peak = Math.max(profile[k], 0.74 * profile[k - 1], 0.74 * profile[k + 1]);
          min = Math.min(min, peak);
          sum += peak;
        }
        if (min < w * 1.5 || min < 0.08 * sum) continue;
        const score = min + sum / 5;
        if (score > best) { best = score; gap = g; }
      }
    }
    return gap;
  }

  // Local brightness and contrast are measured with running column sums.
  // A 3x3 cross filter suppresses isolated noise but keeps thin horizontal
  // and vertical lines. Bound the unsharp mask by the local signal level.
  function normalize(grey, w, h) {
    const out = new Uint8ClampedArray(w * h);
    let pLo = 255, pHi = 0, sampN = 0;
    const histG = new Uint32Array(256);
    const syStep = Math.max(1, Math.floor(h / 48)), sxStep = Math.max(1, Math.floor(w / 64));
    for (let y = Math.floor(h * 0.12); y < Math.ceil(h * 0.88); y += syStep) {
      for (let x = Math.floor(w * 0.12); x < Math.ceil(w * 0.88); x += sxStep) {
        const v = grey[y * w + x];
        if (v < 255) { histG[v]++; sampN++; }
      }
    }
    if (sampN > 40) {
      let c = 0;
      for (let i = 0; i < 256; i++) {
        c += histG[i];
        if (pLo === 255 && c >= sampN * 0.02) pLo = i;
        if (c >= sampN * 0.96) { pHi = i; break; }
      }
    }
    const faintPage = sampN > 40 && (pHi - pLo) < 42;
    const smoothMin = faintPage ? Math.max(2.5, (pHi - pLo) * 0.16) : 7;
    const gainCap = faintPage ? 24 : 15;
    const r = clamp(round(w / 36), 10, 70);
    const a = new Uint32Array(w), b = new Uint32Array(w);
    const means = new Uint32Array(256), deviations = new Uint32Array(256);
    const profile = new Float64Array(h), stripProfile = new Float64Array(h);
    const s1 = Math.floor(0.40 * w), s2 = Math.ceil(0.60 * w);
    let gradient = 0, curvature = 0;
    function update(y, sign) {
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const v = grey[i];
        a[x] += sign * v;
        b[x] += sign * v * v;
      }
    }
    for (let y = 0; y < Math.min(r, h); y++) update(y, 1);
    for (let y = 0; y < h; y++) {
      if (y + r < h) update(y + r, 1);
      if (y > r) update(y - r - 1, -1);
      const height = Math.min(h, y + r + 1) - Math.max(0, y - r);
      let sum = 0, square = 0;
      for (let x = 0; x < Math.min(w, r); x++) { sum += a[x]; square += b[x]; }
      for (let x = 0, i = y * w; x < w; x++, i++) {
        if (x + r < w) { sum += a[x + r]; square += b[x + r]; }
        if (x > r) { sum -= a[x - r - 1]; square -= b[x - r - 1]; }
        const area = height * (Math.min(w, x + r + 1) - Math.max(0, x - r));
        const mean = sum / area;
        const sd = Math.sqrt(Math.max(0, square / area - mean * mean));
        let center = grey[i], sharpen = 0;
        if (x > 0 && x + 1 < w && y > 0 && y + 1 < h) {
          const l = grey[i - 1], t = grey[i - w], right = grey[i + 1], bottom = grey[i + w];
          const dx = l + right - 2 * center, dy = t + bottom - 2 * center;
          const energy = Math.abs(l - center) + Math.abs(t - center);
          if (energy > 5) {
            gradient += energy;
            curvature += Math.abs(dx) + Math.abs(dy);
          }
          profile[y] += dy;
          if (x >= s1 && x < s2) stripProfile[y] += dy;
          // Faded shoulders around a blurred staff line can merge adjacent
          // spaces after thresholding. Attenuate only monotone flanks with
          // support along the line, never the dark ridge itself.
          let flank = 0;
          if ((t - center) * (bottom - center) < 0 && Math.abs(dx) < 0.16 * sd) {
            flank = center - Math.min(t, bottom) - Math.abs(l - right);
          }
          if ((l - center) * (right - center) < 0 && Math.abs(dy) < 0.16 * sd) {
            flank = Math.max(flank, center - Math.min(l, right) - Math.abs(t - bottom));
          }
          if (flank > 1) center += 0.55 * flank;
          const smooth = (l + t + right + bottom) / 4;
          const low = Math.min(l, t, right, bottom), high = Math.max(l, t, right, bottom);
          if (center < low - 10 || center > high + 10) {
            // An isolated spot has no support from even one neighbor.
            center = 0.18 * center + 0.82 * smooth;
          } else if (high - low < Math.max(smoothMin, 0.35 * sd)) {
            center = 0.65 * center + 0.35 * smooth;
          } else {
            sharpen = clamp((smooth - center) * 0.45, -sd * 0.45, sd * 0.45);
          }
        }
        const gain = Math.min(gainCap, 147 / (sd + (faintPage ? 2.4 : 3)));
        const paperOffset = sd > 8 ? (sd - 8) * 0.16 - 8 * 0.19 : -sd * 0.19;
        const floor = Math.min(1.5, 0.42 * sd + 0.35);
        const ink = Math.max(0, mean - center + sharpen + paperOffset - floor);
        const paper = Math.min(255, mean + sd * 0.46);
        let enhanced = 249 - ink * gain;
        // Dense chords can pull local mean down inside large solid noteheads;
        // never bleach genuinely dark ink on bright paper lighter than source.
        if (center < 80 && paper > 150 && enhanced > center) enhanced = center;
        out[i] = enhanced;
        // Use the brighter side of a neighborhood as the paper estimate.
        means[round(paper)]++;
        deviations[round(sd)]++;
      }
    }
    const contrast = quantile(deviations, 0.96);
    const shading = quantile(means, 0.95) - quantile(means, 0.05);
    const sharpness = gradient ? round(100 * curvature / gradient) / 100 : 0;
    const fullGap = estimateGap(profile, w, h);
    const stripGap = fullGap ? 0 : estimateGap(stripProfile, Math.max(1, s2 - s1), h);
    const gap = fullGap || (stripGap && stripGap < 9 ? stripGap : 0);
    return { out, contrast, shading, sharpness, gap };
  }

  function resize(gray, w, h, scale) {
    const width = w * scale, height = h * scale;
    const data = new Uint8ClampedArray(width * height * 4);
    // Retain the nearest sample at edges. Pure bilinear interpolation
    // makes one-pixel staff lines too thick for the staff detector.
    for (let y = 0; y < height; y++) {
      const v = (y + 0.5) / scale - 0.5;
      const sy = round(v), k = sy * w;
      const m = clamp(sy + Math.sign(v - sy), 0, h - 1) * w;
      const ty = Math.abs(v - sy) * 0.30;
      for (let x = 0, i = 4 * width * y; x < width; x++, i += 4) {
        let value;
        if (scale === 1) value = gray[k + x];
        else {
          const u = (x + 0.5) / scale - 0.5, sx = round(u);
          const sx2 = clamp(sx + Math.sign(u - sx), 0, w - 1);
          const tx = Math.abs(u - sx) * 0.30;
          value = (1 - ty) * ((1 - tx) * gray[k + sx] + tx * gray[k + sx2]) +
            ty * ((1 - tx) * gray[m + sx] + tx * gray[m + sx2]);
        }
        data[i] = data[i + 1] = data[i + 2] = value;
        data[i + 3] = 255;
      }
    }
    return { data, width, height };
  }

  // A small deskewed strip can still jump by one pixel where the original
  // scan and the deskew rounded in different columns. Before enlargement,
  // shift the whole column together, only with agreement across at least
  // three staff strokes and five neighbouring columns. Leave smaller gaps
  // alone: one-pixel corrections there can make ambiguous noteheads worse.
  function alignRidges(gray, w, h, gap) {
    if (gap < 5 || gap > 6 || w < 460 || h > 16 * gap) return;
    const weight = new Uint32Array(h);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) weight[y] += 255 - gray[i];
    }
    let best = 0, top = 0;
    for (let y = 1; y < h - 4 * gap - 1; y++) {
      let sum = 0;
      for (let k = 0; k < 5; k++) sum += weight[y + k * gap];
      if (sum > best) { best = sum; top = y; }
    }
    if (best < 5 * 120 * w) return;
    const shifts = new Int8Array(w);
    for (let x = 0; x < w; x++) {
      let vote = 0;
      for (let k = 0; k < 5; k++) {
        const i = (top + k * gap) * w + x;
        if (gray[i] < 155) continue;
        if (gray[i - w] < 80 && gray[i + w] > 200) vote--;
        if (gray[i + w] < 80 && gray[i - w] > 200) vote++;
      }
      if (Math.abs(vote) >= 3) shifts[x] = Math.sign(vote);
    }
    for (let x = 0; x < w; x++) {
      let tally = 0;
      for (let j = Math.max(0, x - 4); j < Math.min(w, x + 5); j++) tally += shifts[j];
      if (Math.abs(tally) < 5) continue;
      if (tally > 0) {
        for (let i = x; i < gray.length - w; i += w) gray[i] = gray[i + w];
      } else {
        for (let i = gray.length - w + x; i >= w; i -= w) gray[i] = gray[i - w];
      }
    }
  }

  function enhance(image, options) {
    const { data, width, height } = image || {};
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        width > 10000 || height > 10000 || width * height > 12000000 ||
        !data || data.length !== 4 * width * height) throw new RangeError('Invalid RGBA image size');
    // The UI already caps photos at six megapixels. Keep the same cap when
    // the module is called directly and avoid a second full-size color copy.
    const ratio = Math.min(1, Math.sqrt(6000000 / (width * height)));
    const w = Math.max(1, Math.floor(width * ratio)), h = Math.max(1, Math.floor(height * ratio));
    const gray = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const row = Math.floor((y + 0.5) * height / h) * width;
      for (let x = 0; x < w; x++) {
        const p = 4 * (row + Math.floor((x + 0.5) * width / w));
        const lum = (77 * data[p] + 150 * data[p + 1] + 29 * data[p + 2]) >> 8;
        gray[y * w + x] = 255 - (255 - lum) * data[p + 3] / 255;
      }
    }
    const { out, contrast, shading, sharpness, gap } = normalize(gray, w, h);
    alignRidges(out, w, h, gap);
    const hintGap = gap || (options && options.gapHint > 0 && options.gapHint < 9 ? options.gapHint : 0);
    const small = hintGap ? hintGap < 9 : w < 760;
    const target = !small ? 1 : hintGap && hintGap <= 4.5 ? 3 : 2;
    const scale = Math.max(1, Math.min(target, Math.floor(3400 / Math.max(w, h)),
      Math.floor(Math.sqrt(4000000 / (w * h)))));
    const quality = small ? 'low-resolution' : shading > 48 ? 'uneven-light'
      : contrast < 26 ? 'low-contrast' : sharpness < 0.95 ? 'soft' : 'normal';
    return { image: resize(out, w, h, scale),
      metrics: { contrast, shading, sharpness, gap, scale: w * scale / width, quality } };
  }

  // Score using rhythmic completeness, staff support and geometric spacing.
  // A larger number of candidate notes is not itself evidence of quality.
  function reliability(result, options) {
    const expected = (+options.beats || 4) * 4 / (+options.beatType || 4);
    const bars = new Map(), spans = new Map();
    let close = 0, events = 0;
    for (const note of result.notes) {
      if (note.chord) continue;
      events++;
      bars.set(note.measure, (bars.get(note.measure) || 0) + note.duration);
      const span = spans.get(note.staff);
      if (!span) spans.set(note.staff, { start: note.x, end: note.x });
      else {
        if (note.x - span.end < 1.4 * result.staves[note.staff].gap) close++;
        span.end = note.x;
      }
    }
    let rhythm = 0, coverage = 0;
    for (const n of bars.values()) rhythm += Math.max(0, 1 - Math.abs(expected - n) / expected);
    for (const [staff, span] of spans) {
      const s = result.staves[staff];
      coverage += Math.min(1, (span.end - span.start) / (s.x2 - s.x1));
    }
    return 0.55 * rhythm / Math.max(1, bars.size) +
      (0.25 * coverage + 0.20 * spans.size) / Math.max(1, result.staves.length)
      - 0.20 * close / Math.max(1, events);
  }

  // Features for the page-level selector. Inspect the same original pixels
  // under both hypotheses, irrespective of resize or contrast enhancement.
  function evidence(result, image) {
    let stem = 0, rim = 0, center = 0, whole = 0, hollow = 0;
    let positions = 0, jumps = 0, crowded = 0, distance = 0, square = 0;
    let previous;
    const { data, width, height } = image;
    const pixel = (x, y) => {
      const i = (clamp(round(y), 0, height - 1) * width + clamp(round(x), 0, width - 1)) * 4;
      return (255 - (data[i] + 2 * data[i + 1] + data[i + 2]) / 4) * data[i + 3] / 255;
    };
    for (const n of result.notes) {
      const g = result.staves[n.staff].gap / image.scale;
      const x = (n.x + 0.5) / image.scale - 0.5, y = (n.y + 0.5) / image.scale - 0.5;
      const sample = (dx, dy) => pixel(x + dx * g, y + dy * g);
      const open = n.type === 'whole' || n.type === 'half';
      const wide = n.type === 'whole';
      hollow += +open;
      whole += +wide;
      const r = wide ? 0.55 : 0.42;
      let outline = 0, background = 0, core = 0;
      for (const sign of [-1, 1]) {
        for (const offset of [-0.13, 0.13]) {
          outline += sample(sign * r, offset - sign * 0.10);
          background += sample(sign * 0.96, offset - sign * 0.10);
          core += sample(offset, sign * 0.10);
        }
      }
      const range = Math.max(30, outline - background, core - background);
      rim += clamp((outline - background) / range, -1, 1);
      center += clamp((open ? outline - core : core - background) / range, -1, 1);
      let support = 0;
      for (const d of [-1, 1]) {
        let ink = 0;
        for (const dy of [0.8, 1.2, 1.6, 2.2]) {
          const tip = Math.max(sample(d * 0.43, -d * dy), sample(d * 0.54, -d * dy),
            sample(d * 0.65, -d * dy));
          ink += tip - sample(d * 0.20, -d * dy);
        }
        support = Math.max(support, ink / range);
      }
      stem += wide ? 1 - Math.min(1, support) : Math.min(1, support);
      if (!n.chord && previous && previous.staff === n.staff) {
        const delta = (n.x - previous.x) / (g * image.scale);
        positions++;
        distance += delta;
        square += delta * delta;
        if (delta < 1.6) crowded++;
        if (Math.abs(n.y - previous.y) > 4 * g * image.scale) jumps++;
      }
      if (!n.chord) previous = n;
    }
    const count = Math.max(1, result.notes.length);
    const irregular = distance ? Math.sqrt(Math.max(0, positions * square / (distance * distance) - 1)) : 0;
    return [rim / count, center / count, stem / count, whole / count, hollow / count,
      crowded / Math.max(1, positions), jumps / Math.max(1, positions), Math.min(1.5, irregular)];
  }

  // Keep the same feature extraction code for training and offline inference.
  function compare(raw, enhanced, image, metrics, options = {}) {
    const Δ = reliability(enhanced, options) - reliability(raw, options);
    const count = (enhanced.notes.length - raw.notes.length) /
      Math.max(raw.notes.length, enhanced.notes.length);
    const gap = Math.min(2, metrics.gap / 12);
    const contrast = Math.min(2, metrics.contrast / 50);
    const blur = Math.max(0, 1.5 - metrics.sharpness);
    const a = evidence(raw, { data: image.data, width: image.width, height: image.height, scale: 1 });
    const b = evidence(enhanced, { data: image.data, width: image.width, height: image.height, scale: metrics.scale });
    const features = [Δ, count, gap, contrast, blur, metrics.shading / 100,
      count * gap, count * contrast, count * blur, count * metrics.shading / 100,
      ...b.map((v, i) => v - a[i])];
    const legacy = Δ > (metrics.quality === 'normal' ? 0.09 : 0.035);
    return { features, legacy };
  }

  // These are disagreements between two readings of the same pixels, not
  // confidence scores. Annotate only the selected reading, after selection.
  function reviewNotes(selected, other, width, otherWidth = width) {
    if (!(width > 0 && otherWidth > 0)) return;
    function rows(result, scale) {
      const convert = v => (v + 0.5) * scale - 0.5;
      const staves = result.staff ? [result.staff] : result.staves;
      const list = staves.map(s => ({
        gap: s.gap * scale, mid: convert(s.lines[2]), slope: s.slope || 0,
        left: convert(s.x1), right: convert(s.x2), notes: []
      }));
      for (const note of result.notes) {
        const row = list[result.staff ? 0 : note.staff];
        if (!row || !Number.isFinite(note.x) || !Number.isFinite(note.y)) continue;
        const x = convert(note.x);
        const y = convert(note.y) - row.mid - (x - width / 2) * row.slope;
        row.notes.push({ note, x, y });
      }
      return list;
    }
    const primary = rows(selected, 1), alternate = rows(other, width / otherWidth);
    function aligned(a, b) {
      const g = Math.min(a.gap, b.gap);
      if (!(g > 0) || Math.max(a.gap, b.gap) > 1.22 * g) return false;
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
      const separation = x => Math.abs(a.mid - b.mid + (x - width/2) * (a.slope - b.slope));
      return right - left > 4 * g && separation(left) < g && separation(right) < g;
    }
    for (const a of primary) {
      if (!a.notes.length) continue;
      const matches = alternate.filter(b => aligned(a, b));
      // Skip absent or ambiguous staves. A failed reading of a whole line
      // is not reliable evidence about individual notes.
      if (matches.length !== 1 || !matches[0].notes.length ||
          primary.some(row => row !== a && aligned(row, matches[0]))) continue;
      reviewRow(a, matches[0]);
    }
  }

  function reviewRow(a, b) {
    const g = (a.gap + b.gap) / 2;
    const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
    const shared = n => n.x >= left && n.x <= right;
    const inside = n => n.x > left + .65*g && n.x < right - .65*g;
    const order = (p, q) => p.x - q.x;
    const main = a.notes.filter(shared).sort(order), alt = b.notes.filter(shared).sort(order);
    const pairs = [], uncertain = [];
    // Compete only inside one notehead's neighbourhood. This allows a
    // dropped repeated note and a reordered chord without shifting the
    // remainder of the line or pairing the same head twice.
    let start = 0;
    for (const p of main) {
      while (start < alt.length && alt[start].x < p.x - 1.2*g) start++;
      for (let j = start; j < alt.length && alt[j].x <= p.x + 1.2*g; j++) {
        const q = alt[j], n = p.note, m = q.note;
        const pitch = n.step !== m.step || n.octave !== m.octave || (n.alter || 0) !== (m.alter || 0);
        const dx = Math.abs(p.x - q.x) / g, dy = Math.abs(p.y - q.y) / g;
        if (dx > 1 || (pitch && (dx > .72 || dy > (dx < .32 ? 3.5 : 1.5)))) {
          uncertain.push({ p, q });
          continue;
        }
        pairs.push({ p, q, pitch, cost: dx + Math.min(dy, 2) * .24 + (pitch ? .23 : 0) });
      }
    }
    if (!pairs.length) return;
    function mark(n, reason) {
      n.review = n.review && n.review !== reason ? 'multiple' : reason;
    }
    for (const {p, q, pitch} of pairs.sort((u, v) => u.cost - v.cost)) {
      if (p.matched || q.matched) continue;
      p.matched = q.matched = true;
      const n = p.note, m = q.note;
      if (pitch) mark(n, 'pitch');
      if (n.type !== m.type || (n.dots || 0) !== (m.dots || 0) ||
          (Number.isFinite(n.duration) && Number.isFinite(m.duration) && n.duration !== m.duration))
        mark(n, 'rhythm');
    }
    // Two nearby but incompatible unmatched heads may be one shifted
    // detection. Avoid reporting both an omission and an extra event.
    for (const {p, q} of uncertain) {
      if (!p.matched && !q.matched) p.ambiguous = q.ambiguous = true;
    }
    for (const p of main) if (!p.matched && !p.ambiguous && inside(p)) mark(p.note, 'missing');
    // An alternate-only event cannot be inserted into the score. Anchor a
    // single warning to a nearby retained event, without inventing pitches.
    start = 0;
    for (const q of alt) {
      if (q.matched || q.ambiguous || !inside(q)) continue;
      while (start < main.length && main[start].x < q.x - 5*g) start++;
      let best = null, distance = Infinity;
      for (let i = start; i < main.length && main[i].x <= q.x + 5*g; i++) {
        const p = main[i], d = Math.abs(p.x - q.x);
        if (!p.matched || !inside(p)) continue;
        if (d < distance || (d === distance && best.note.chord && !p.note.chord)) {
          best = p; distance = d;
        }
      }
      if (best) mark(best.note, 'gap');
    }
  }

  function recognize(imageData, options = {}, mode = 'auto') {
    if (!['auto', 'original', 'enhanced'].includes(mode)) throw new RangeError('Invalid enhancement mode');
    const original = () => ({ result: omr.recognize(imageData, options), image: imageData,
      used: 'original', quality: 'original', disagreement: false });
    if (mode === 'original') return original();
    let raw, error;
    if (mode === 'auto') {
      try { raw = original(); } catch (e) { error = e; }
    }
    try {
      const { image, metrics } = enhance(imageData, options);
      if (raw) raw.quality = metrics.quality;
      const result = omr.recognize(image, options);
      const better = { result, image, used: 'enhanced', quality: metrics.quality, disagreement: false };
      if (!raw) return better;
      if (raw.result.xml === result.xml) return raw;
      raw.disagreement = better.disagreement = true;
      // Favor the original on ties, especially on already clear scans.
      const pair = compare(raw.result, result, imageData, metrics, options || {});
      const choose = model && typeof model.predict === 'function'
        ? model.predict(pair.features) > 0 : pair.legacy;
      const chosen = choose ? better : raw, other = choose ? raw : better;
      reviewNotes(chosen.result, other.result, chosen.image.width, other.image.width);
      return chosen;
    } catch (e) {
      if (raw) return raw;
      throw error || e;
    }
  }

  return { enhance, recognize, compare, reviewNotes };
});
