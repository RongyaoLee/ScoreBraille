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
    const r = clamp(round(w / 36), 10, 70);
    const a = new Uint32Array(w), b = new Uint32Array(w);
    const means = new Uint32Array(256), deviations = new Uint32Array(256);
    const profile = new Float64Array(h);
    const stripLeft = Math.floor(w * 0.40), stripRight = Math.ceil(w * 0.60);
    const stripWidth = Math.max(1, stripRight - stripLeft);
    const stripProfile = new Float64Array(h);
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
          if (x >= stripLeft && x < stripRight) stripProfile[y] += dy;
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
          } else if (high - low < Math.max(2.5, Math.min(7, 0.85 * sd), 0.35 * sd)) {
            center = 0.65 * center + 0.35 * smooth;
          } else {
            sharpen = clamp((smooth - center) * 0.45, -sd * 0.45, sd * 0.45);
          }
        }
        const gain = Math.min(24, 147 / (sd + 2.4));
        // Near dark noteheads, local mean drops and sd jumps; lift the paper
        // baseline above raw mean when sd is large so thin stems are not erased.
        const paperOffset = sd > 8 ? (sd - 8) * 0.16 - 8 * 0.19 : -sd * 0.19;
        const floor = Math.min(1.5, 0.42 * sd + 0.35);
        const ink = Math.max(0, mean + paperOffset - center + sharpen - floor);
        out[i] = 249 - ink * gain;
        // Use the brighter side of a neighborhood as the paper estimate.
        means[Math.min(255, round(mean + sd * 0.46))]++;
        deviations[round(sd)]++;
      }
    }
    const contrast = quantile(deviations, 0.96);
    const shading = quantile(means, 0.95) - quantile(means, 0.05);
    const sharpness = gradient ? round(100 * curvature / gradient) / 100 : 0;
    const gap = estimateGap(profile, w, h) || estimateGap(stripProfile, stripWidth, h);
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

  function enhance(image) {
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
    const small = gap ? gap < 9 : w < 760;
    const target = !small ? 1 : gap && gap <= 4 ? 3 : 2;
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
      const { image, metrics } = enhance(imageData);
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
      return choose ? better : raw;
    } catch (e) {
      if (raw) return raw;
      throw error || e;
    }
  }

  return { enhance, recognize, compare };
});
