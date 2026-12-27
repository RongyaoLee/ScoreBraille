/*
 * Offline OMR for one rhythmic voice per staff. Opt into advanced mode
 * for flags, beamed eighths/sixteenths, dots and aligned chords.
 * No network, DOM, model weights or native dependencies are required.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StaffOMR = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const locale = typeof module === 'object' && module.exports && typeof require === 'function'
    ? require('./engine-i18n.js') : globalThis.EngineI18n;
  const localize = locale ? locale.text : message => message;
  const translatedError = message => new Error(localize(message));
  const lengths = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };
  const names = 'CDEFGAB';
  const round = Math.round;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  function durationOf(n) {
    return lengths[n.type] * (2 - 2 ** -(n.dots || 0));
  }

  function settings(options) {
    const o = options || {};
    const beats = Number(o.beats == null ? 4 : o.beats);
    const beatType = Number(o.beatType == null ? 4 : o.beatType);
    const clef = o.clef || 'G';
    if (!Number.isInteger(beats) || beats < 1 || beats > 64 || ![1, 2, 4, 8, 16].includes(beatType)) {
      throw translatedError('请检查拍号。');
    }
    if (clef !== 'G' && clef !== 'F') throw translatedError('仅支持高音谱号和低音谱号。');
    return { beats, beatType, clef, capacity: beats * 4 / beatType };
  }

  // Alpha-composite over white. A moving mean compensates for slow changes
  // in illumination across a page without allocating a full integral image.
  function binarize(image) {
    const { width: w, height: h, data } = image || {};
    if (!Number.isInteger(w) || !Number.isInteger(h) || w < 48 || h < 32 ||
        !data || data.length !== w * h * 4) throw translatedError('请提供清晰的五线谱图片。');
    if (w * h > 12000000 || w > 10000 || h > 10000) {
      throw translatedError('图片尺寸过大，请裁剪到单行或几行五线谱后重试。');
    }
    const grey = new Uint8Array(w * h);
    const ink = new Uint8Array(w * h);
    for (let p = 0, i = 0; i < grey.length; p += 4, i++) {
      const lum = (77 * data[p] + 150 * data[p + 1] + 29 * data[p + 2]) >> 8;
      grey[i] = 255 - (255 - lum) * data[p + 3] / 255;
    }
    const r = clamp(round(w / 36), 14, 85);
    const columns = new Uint32Array(w);
    for (let i = 0; i < Math.min(r, h) * w; i++) columns[i % w] += grey[i];
    for (let y = 0; y < h; y++) {
      const rows = Math.min(h - 1, y + r) - Math.max(0, y - r) + 1;
      for (let x = 0; x < w; x++) {
        if (y + r < h) columns[x] += grey[(y + r) * w + x];
        if (y > r) columns[x] -= grey[(y - r - 1) * w + x];
      }
      let sum = 0;
      for (let x = 0; x < Math.min(r, w); x++) sum += columns[x];
      for (let x = 0, i = y * w; x < w; x++, i++) {
        if (x + r < w) sum += columns[x + r];
        if (x > r) sum -= columns[x - r - 1];
        const area = rows * (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1);
        ink[i] = grey[i] < 60 || grey[i] * area < 0.87 * sum ? 1 : 0;
      }
    }
    return { ink, grey };
  }

  // Find the shear with the sharpest horizontal projections. Only sampled
  // columns are needed for estimation. Keep the inverse mapping for overlays.
  function straighten(ink, grey, w, h) {
    const stride = Math.max(1, Math.ceil(w / 144));
    const samples = [];
    for (let x = 0; x < w; x += stride) {
      const ys = [];
      for (let i = x; i < ink.length; i += w) if (ink[i]) ys.push((i - x) / w);
      samples.push({ x, ys });
    }
    const hist = new Uint16Array(h);
    let best = 0, slope = 0;
    const limit = Math.min(195, Math.ceil(0.055 * w));
    const increment = Math.max(1, round(w / 2100));
    function evaluate(d) {
      hist.fill(0);
      for (const sample of samples) {
        const dy = round((sample.x - w / 2) * d / w);
        for (let k = 0; k < sample.ys.length; k++) {
          const y = sample.ys[k] - dy;
          if (y >= 0 && y < h) hist[y]++;
        }
      }
      let score = 0;
      for (const n of hist) if (n > samples.length * 0.18) score += n * n * n;
      if (score > best) { best = score; slope = d / w; }
    }
    evaluate(0);
    for (let d = increment; d <= limit; d += increment) { evaluate(d); evaluate(-d); }
    if (increment > 1) {
      const d = round(slope * w);
      for (let i = 1; i < increment; i++) { evaluate(d + i); evaluate(d - i); }
    }
    if (!slope) return { ink, grey, slope };
    const flat = new Uint8Array(w * h);
    const flatGrey = new Uint8Array(w * h).fill(255);
    const offsets = Int16Array.from({ length: w }, (_, x) => round((x - w / 2) * slope));
    for (let y = 0; y < h; y++) {
      const shift = round((y - h / 2) * slope);
      for (let x = 0; x < w; x++) {
        const ox = x - shift, oy = y + offsets[x];
        if (ox >= 0 && ox < w && oy >= 0 && oy < h) {
          flat[y * w + x] = ink[oy * w + ox];
          flatGrey[y * w + x] = grey[oy * w + ox];
        }
      }
    }
    return { ink: flat, grey: flatGrey, slope };
  }

  function staffCandidates(projection, w, coverage) {
    const runs = [];
    for (let y = 0; y < projection.length; y++) {
      const n = projection[y];
      if (n < w * coverage) continue;
      let p = runs[runs.length - 1];
      if (!p || p.end < y - 1) {
        p = { start: y, end: y };
        runs.push(p);
      }
      p.end = y;
    }
    // Trim each staff-line run to its core (>= 65% of peak coverage) so blur
    // halos around real lines are neither rejected as thick bars nor masked out
    // of adjacent hollow notehead interiors.
    const peaks = [];
    for (const run of runs) {
      let strength = 0, peakY = run.start;
      for (let y = run.start; y <= run.end; y++) {
        if (projection[y] > strength) { strength = projection[y]; peakY = y; }
      }
      const floor = strength * 0.65;
      let start = peakY, end = peakY;
      while (start > run.start && projection[start - 1] >= floor) start--;
      while (end < run.end && projection[end + 1] >= floor) end++;
      let sum = 0, moment = 0;
      for (let y = start; y <= end; y++) { sum += projection[y]; moment += projection[y] * y; }
      peaks.push({ start, end, y: moment / sum, strength });
    }
    // Fit five almost equidistant peaks, tolerating extra rows from text.
    const candidates = [];
    for (let a = 0; a + 4 < peaks.length; a++) {
      // Don't synthesize a staff by skipping across whole intervening systems.
      for (let b = a + 4; b < peaks.length && b <= a + 8; b++) {
        const g = (peaks[b].y - peaks[a].y) / 4;
        if (g > Math.min(w / 7, 180)) break;
        if (g < 4.8) continue;
        let k = a + 1, score = -0.35 * (b - a - 4);
        const rows = [peaks[a]];
        for (let j = 1; j <= 3 && k < b; j++) {
          const target = peaks[a].y + j * g;
          while (k + 1 < b && Math.abs(peaks[k + 1].y - target) < Math.abs(peaks[k].y - target)) k++;
          const residual = Math.abs(peaks[k].y - target);
          if (residual > Math.max(1.1, 0.13 * g)) break;
          score -= residual / g;
          rows.push(peaks[k++]);
        }
        if (rows.length !== 4) continue;
        rows.push(peaks[b]);
        if (rows.some(r => r.end - r.start + 1 > Math.max(2, 0.42 * g))) continue;
        for (const r of rows) score += r.strength / w;
        candidates.push({ g, rows, score });
      }
    }
    return candidates.sort((a, b) => b.score - a.score || a.g - b.g);
  }

  function findStaves(ink, w, h) {
    const projection = new Uint16Array(h);
    for (let y = 0; y < h; y++) {
      let n = 0;
      for (let i = y * w; i < (y + 1) * w; i++) n += ink[i];
      projection[y] = n;
    }
    // Strong projections separate lines from adjacent beams on dense systems.
    // Also check for shorter or faded systems elsewhere on the same page.
    const candidates = staffCandidates(projection, w, 0.48).concat(staffCandidates(projection, w, 0.24));
    const staves = [];
    for (const staff of candidates) {
      const { g, rows } = staff;
      if (staves.some(s => rows[0].y <= s.rows[4].y && rows[4].y >= s.rows[0].y)) continue;
      // A common horizontal extent rejects chance alignments of text rows.
      let x1 = w, x2 = -1, run = 0;
      const minRun = Math.ceil(g);
      const pad = Math.floor(0.22 * g);
      for (let x = 0; x < w; x++) {
        let n = 0;
        for (const r of rows) {
          for (let y = r.start - pad; y <= r.end + pad; y++) {
            if (ink[y * w + x]) { n++; break; }
          }
        }
        run = n >= 3 ? run + 1 : 0;
        if (run >= minRun) { x1 = Math.min(x1, x - run + 1); x2 = x; }
      }
      if (x2 - x1 >= Math.max(g * 7, 0.21 * w)) staves.push({ g, rows, x1, x2 });
    }
    return staves.sort((a, b) => a.rows[0].y - b.rows[0].y);
  }

  function barlines(ink, w, staff) {
    const { rows, x1, x2, g } = staff;
    const top = Math.ceil(rows[0].y), bottom = Math.floor(rows[4].y);
    const bars = [];
    for (let x = x1; x <= x2; x++) {
      let hits = 0;
      for (let i = top * w + x; i <= bottom * w + x; i += w) hits += ink[i];
      if (hits < (bottom - top + 1) * 0.93) continue;
      if (!bars.length || x - bars[bars.length - 1] >= g * 0.55) bars.push(x);
    }
    return bars;
  }

  // A camera may converge slightly towards one side of a page. Global
  // deskew then leaves each system with a different residual slope.
  function alignStaff(ink, grey, w, h, staff) {
    const { rows, g, x1, x2 } = staff;
    const unchanged = { ink, grey, staff, offset: 0, slope: 0 };
    const span = Math.floor((x2 - x1 + 1) / 4);
    if (span < 4 * g) return unchanged;
    function center(x, y) {
      let total = 0, sum = 0;
      for (let k = Math.ceil(y - 0.42 * g); k <= y + 0.42 * g; k++) {
        if (k < 0 || k >= h) continue;
        let n = 0;
        for (let i = 0; i < span; i++) n += ink[k * w + x + i];
        if (n < 0.34 * span) continue;
        total += n * n;
        sum += k * n * n;
      }
      return sum / total;
    }
    const right = x2 - span + 1;
    const shifts = rows.map(r => center(right, r.y) - center(x1, r.y))
      .filter(Number.isFinite).sort((a, b) => a - b);
    if (shifts.length < 3) return unchanged;
    const delta = shifts[Math.floor(shifts.length / 2)];
    if (Math.abs(delta) < Math.max(1.2, g * 0.08)) return unchanged;
    const slope = delta / (right - x1);
    const offset = Math.max(0, Math.floor(rows[0].y - 8 * g));
    const end = Math.min(h, Math.ceil(rows[4].y + 8 * g));
    const crop = new Uint8Array((end - offset) * w);
    const cropGrey = new Uint8Array((end - offset) * w).fill(255);
    const dy = Int32Array.from({ length: w }, (_, x) => round((x - w / 2) * slope) * w);
    for (let i = 0; i < crop.length; i++) {
      const src = offset * w + i + dy[i % w];
      if (src >= 0 && src < ink.length) {
        crop[i] = ink[src];
        cropGrey[i] = grey[src];
      }
    }
    const adjusted = findStaves(crop, w, end - offset).find(s =>
      Math.abs(s.rows[2].y + offset - rows[2].y) < 0.5 * g && Math.abs(s.g - g) < 0.12 * g);
    return adjusted ? { ink: crop, grey: cropGrey, staff: adjusted, offset, slope } : unchanged;
  }

  // Match the rim, interior and clear space around an oval separately. Omit
  // staff-line pixels and possible ledger lines from rim/outside; keep an
  // unmasked inner core so grayscale contrast can still distinguish hollow
  // half notes even when a staff line passes through the notehead.
  function masks(staff, y, w, whole) {
    const { g, rows } = staff;
    const rim = [], rimQ = [[], [], [], []], center = [], core = [], outside = [];
    const stride = Math.max(1, Math.floor(g / 14));
    const xMax = Math.ceil((whole ? 1.08 : 0.96) * g);
    const yMax = Math.ceil(g * 0.86);
    const thickness = rows.reduce((sum, r) => sum + r.end - r.start + 1, 0) / 5;
    const coreHalf = Math.min(thickness / 2, Math.max(0.6, 0.12 * g));
    for (let py = round(y) - yMax; py <= round(y) + yMax; py += stride) {
      const onStaff = rows.some(r => py >= r.start && py <= r.end);
      const onCore = rows.some(r => Math.abs(py - r.y) <= coreHalf);
      const nearest = round((py - rows[0].y) / g);
      const onLedger = (nearest < 0 || nearest > 4) && Math.abs(py - rows[0].y - nearest * g) <= thickness / 2;
      const onLedgerCore = (nearest < 0 || nearest > 4) && Math.abs(py - rows[0].y - nearest * g) <= coreHalf;
      for (let dx = -xMax; dx <= xMax; dx += stride) {
        const a = dx / g, b = (py - y) / g;
        const u = whole ? a : 0.936 * a - 0.352 * b;
        const v = whole ? b : 0.352 * a + 0.936 * b;
        const outer = (u / (whole ? 0.78 : 0.585)) ** 2 + (v / 0.46) ** 2;
        const inner = whole ? (u / 0.32) ** 2 + (v / 0.36) ** 2
          : (u / 0.39) ** 2 + (v / 0.215) ** 2;
        const index = py * w + dx;
        if (inner < 0.72) core.push(index);
        if (inner < 0.85 && !onCore && !onLedgerCore) center.push(index);
        if (onStaff || onLedger) continue;
        if (inner >= 1.25 && outer < 0.97) {
          rim.push(index);
          rimQ[(u >= 0 ? 1 : 0) | (v >= 0 ? 2 : 0)].push(index);
        }
        if (outer > 1.64 && (whole || a * b >= 0 || Math.abs(a) < 0.37 || Math.abs(a) > 0.76)) {
          outside.push(index);
        }
      }
    }
    return { rim, rimQ, center, core, outside };
  }

  function density(ink, indices, x) {
    let n = 0;
    for (let i = 0; i < indices.length; i++) n += ink[indices[i] + x] || 0;
    return n / Math.max(1, indices.length);
  }

  // Mean of all pixels, or quantile (e.g. 0.30 / 0.65) when `q` is provided.
  function greyStat(grey, indices, x, q) {
    if (!indices.length) return 255;
    if (q == null) {
      let sum = 0;
      for (let i = 0; i < indices.length; i++) sum += grey[indices[i] + x] ?? 255;
      return sum / indices.length;
    }
    const vals = new Uint8Array(indices.length);
    for (let i = 0; i < indices.length; i++) vals[i] = grey[indices[i] + x] ?? 255;
    vals.sort();
    return vals[clamp(Math.floor(vals.length * q), 0, vals.length - 1)];
  }

  // The center column of a single note is clear beyond the head. The extra
  // ink here often belongs to two stacked time-signature digits or a clef.
  function verticalClutter(ink, w, x, y, staff) {
    const { g, rows } = staff;
    const radius = Math.floor(0.22 * g);
    for (const sign of [-1, 1]) {
      let hits = 0, count = 0;
      for (let dy = Math.ceil(0.68 * g); dy < 1.7 * g; dy++) {
        const py = round(y + sign * dy);
        if (rows.some(r => r.start <= py && py <= r.end)) continue;
        const space = (py - rows[0].y) / g;
        if ((space < 0 || space > 4) && Math.abs(space - round(space)) < 0.18) continue;
        for (let i = -radius; i <= radius; i++) hits += ink[py * w + x + i] || 0;
        count += 2 * radius + 1;
      }
      if (hits > count * 0.25) return true;
    }
    return false;
  }

  // Test for a narrow stem adjoining either the upper right or lower left.
  function stemColumns(ink, w, h, y, g, x1, x2, sign, maxMiss, fine) {
    const stems = new Uint8Array(w);
    const near = round(y + sign * 0.33 * g), far = round(y + sign * 1.90 * g);
    // Only very soft images get a second, partial-stem hypothesis. It
    // must be confirmed by a filled head with a well-defined rim.
    const partial = maxMiss > 0.33 * g;
    if (far < 0 || far >= h) return stems;
    for (let x = x1; x <= x2; x++) {
      let missing = 0, adjacent = 0;
      for (let py = near; py !== far; py += sign) {
        const i = py * w + x;
        if (ink[i]) continue;
        if ((fine || maxMiss > 0.25 * g || g <= 13) && adjacent < g * 0.22 && (ink[i - 1] || ink[i + 1])) adjacent++;
        else if (++missing > (partial ? 0.62 * g : maxMiss)) break;
      }
      if (missing <= maxMiss) stems[x] = 1;
      else if (partial && missing + adjacent <= 0.62 * g) stems[x] = 2;
      // Thin printed stems can be interrupted by white streaks. Only
      // accept a weak column if the continuation contains vertical ink
      // beyond the break, even after discounting horizontal staff lines.
      else if (fine) {
        let hits=0, tail=0;
        for(let d=round(.33*g);d<=round(3.05*g);d++) {
          const i=(round(y)+sign*d)*w+x;
          if(!ink[i] || (ink[i-round(g*.33)] && ink[i+round(g*.33)])) continue;
          hits++;
          if(d>1.65*g) tail++;
        }
        if(hits>=.56*g && tail>=.19*g) stems[x]=3;
      } else {
        // Recover a thin stem whose root was briefly faded near the notehead
        // by verifying a strong contiguous vertical run extending to 2.75*g.
        const extFar = clamp(round(y + sign * 2.75 * g), 0, h - 1);
        const extLen = Math.abs(extFar - near);
        const minRun = Math.max(3, round(1.45 * g));
        for (const drift of [0, -1, 1]) {
          let run = 0, blanks = 0;
          for (let step = 0; step <= extLen; step++) {
            const py = near + step * sign;
            const px = x + round(drift * step / Math.max(1, extLen));
            if (px >= 0 && px < w && ink[py * w + px]) {
              run++; blanks = 0;
              if (run >= minRun) { stems[x] = 1; break; }
            } else if (++blanks > Math.max(1, 0.12 * g)) run = 0;
          }
          if (stems[x]) break;
        }
      }
    }
    return stems;
  }

  // A beam is wider than a staff line and joins two stems. Project along
  // the line connecting their tips, so modestly slanted groups also work.
  function beamCount(ink, grey, w, s, a, b) {
    const g = s.g;
    if (!a || !b || a.dir !== b.dir || b.x - a.x < 1.4 * g || b.x - a.x > 15 * g ||
        Math.abs(b.y - a.y) > (b.x - a.x) * 0.43) return 0;
    const bands = [];
    const maxD = Math.ceil(1.65 * g);
    const profGrey = new Float32Array(maxD + 1);
    const profHits = new Uint8Array(maxD + 1);
    let start = -1;
    for (let d = 0; d <= maxD + 1; d++) {
      let hits = 0, gSum = 0;
      if (d <= maxD) {
        for (let i = 0; i < 19; i++) {
          const t = 0.13 + i * 0.74 / 18;
          const x = round(a.x + (b.x - a.x) * t);
          const y = round(a.y + (b.y - a.y) * t) - d * a.dir;
          const idx = y * w + x;
          hits += ink[idx] || 0;
          gSum += grey[idx] ?? 255;
        }
        profHits[d] = hits;
        profGrey[d] = gSum / 19;
      }
      if (d <= maxD && hits >= 15) {
        if (start === -1) start = d;
      } else if (start !== -1) {
        if (d - start >= Math.max(2, 0.23 * g)) bands.push({ start, end: d });
        start = -1;
      }
    }
    if (!bands.length || bands[0].start > 0.28 * g) return 0;
    // Blurred parallel 16th-note beams can bridge their 1-2 px gap into one
    // thick band (width >= 0.98*g vs ~0.45*g for a single beam).
    const merged = bands[0].end > 0.9 * g;
    if (merged && (bands[0].end > 1.72 * g || bands[0].end - bands[0].start < 0.95 * g)) return 0;
    // A long beam ending before an unrelated stem can still cover most
    // of the projection. Check that its core reaches both ends.
    const mid = merged ? bands[0].start + Math.min(0.28 * g, (bands[0].end - bands[0].start) * 0.22)
      : (bands[0].start + bands[0].end - 1) / 2;
    for (const side of [0, 1]) {
      let hits = 0;
      for (const margin of [0.06, 0.10, 0.14]) {
        const t = side ? 1 - margin : margin;
        const x = round(a.x + (b.x - a.x) * t);
        const y = round(a.y + (b.y - a.y) * t - mid * a.dir);
        if (ink[y * w + x]) hits++;
      }
      if (!hits) return 0;
    }
    if (merged) {
      // Confirm a genuine second beam: either clearly wide (>= 1.05*g) or a
      // lighter grayscale valley between the outer and inner beam cores.
      const w0 = bands[0].end - bands[0].start;
      const d1 = clamp(round(bands[0].start + 0.22 * g), 0, maxD);
      const d2 = clamp(round(bands[0].end - 0.22 * g), 0, maxD);
      let valley = 0;
      for (let d = d1 + 1; d < d2; d++) valley = Math.max(valley, profGrey[d]);
      const peakDark = Math.max(profGrey[d1], profGrey[d2]);
      return (w0 >= 1.05 * g || valley - peakDark >= 8) ? 2 : 0;
    }
    const second = bands[1];
    if (second && second.start >= 0.52 * g && second.start <= 1.22 * g) return 2;
    // Once a primary beam is confirmed, accept a slightly fainter parallel
    // secondary beam in the expected [0.52*g, 1.22*g] offset band, excluding
    // a bare horizontal staff line contained within an existing staff row.
    const isBareStaffLine = (b0, b1) => {
      if (Math.abs(b.y - a.y) > 0.35 * g) return false;
      const yA = (a.y + b.y) / 2 - b0 * a.dir;
      const yB = (a.y + b.y) / 2 - (b1 - 1) * a.dir;
      const top = Math.min(yA, yB), bot = Math.max(yA, yB);
      return s.rows.some(r => top >= r.start - 0.6 && bot <= r.end + 0.6);
    };
    let sStart = -1;
    const min2 = Math.max(2, round(0.21 * g));
    for (let d = Math.max(bands[0].end + 1, Math.floor(0.52 * g)); d <= maxD + 1; d++) {
      if (d <= maxD && profHits[d] >= 13) {
        if (sStart === -1) sStart = d;
      } else if (sStart !== -1) {
        if (sStart <= 1.22 * g && d - sStart >= min2 && !isBareStaffLine(sStart, d)) return 2;
        sStart = -1;
      }
    }
    return 1;
  }

  // A broken stem or an overlapping staff line can displace the measured
  // tip. Require a continuous thick stroke between stems, close to at least
  // one measured end, and substantially wider than a printed staff line.
  function bridgeBeam(ink, w, h, staff, a, b) {
    const g=staff.g, left=a.heads[0], right=b.heads[0], dir=left.dir;
    if (!dir || left.type!=='quarter' || right.type!=='quarter' || dir!==right.dir ||
        ((!a.tip && !b.tip) && g>12) || g<7 || a.heads.length>1 || b.heads.length>1) return 0;
    const x1=left.stemX, x2=right.stemX, span=x2-x1;
    if (span<1.65*g || span>8*g) return 0;
    const lineWidth=staff.rows.reduce((v,r)=>v+r.end-r.start+1,0)/5;
    const minWidth=Math.max(3,Math.ceil(g*.33),Math.ceil(lineWidth*1.44));
    function runs(t) {
      const x=round(x1+t*span), center=left.y*(1-t)+right.y*t;
      const minY=Math.max(0,round(center+(dir===1?2:-5.2)*g));
      const maxY=Math.min(h-1,round(center+(dir===1?5.2:-2)*g));
      const choices=[];
      let start=-1;
      for(let y=minY;y<=maxY+1;y++) {
        if(y<=maxY && ink[y*w+x]) {if(start<0) start=y;}
        else if(start>=0) {
          if(y-start>=minWidth && y-start<=g*1.1) choices.push((start+y-1)/2);
          start=-1;
        }
      }
      return choices;
    }
    const first=runs(.18), last=runs(.82);
    for(const u of first) for(const v of last) {
      const delta=(v-u)/.64;
      if(Math.abs(delta)>.39*span) continue;
      const y1=u-.18*delta, y2=v+.18*delta;
      const error=Math.min(a.tip?Math.abs(a.tip.y-y1):Infinity, b.tip?Math.abs(b.tip.y-y2):Infinity);
      if(error>g && g>12) continue;
      if((y1-left.y)*dir<1.9*g || (y2-right.y)*dir<1.9*g) continue;
      // A break in a middle stem makes the measured tip drift towards a
      // staff line. An uninterrupted beam beyond that stem provides a
      // second constraint. Check both directions before the next pair is
      // classified, without assuming it belongs to the same group.
      function continues(side) {
        const radius=Math.floor(minWidth/2)*w;
        let hits=0;
        for(const distance of [0.45,0.72,1.0]) {
          const t=side ? 1+distance*g/span : -distance*g/span;
          const x=round(x1+span*t), y=round(y1+delta*t);
          if(x<0 || x>=w || y<0 || y>=h) continue;
          const p=y*w+x;
          if(ink[p] && ink[p-radius] && ink[p+radius]) hits++;
        }
        return hits>=2;
      }
      if(error>g*.58 && !continues(0) && !continues(1)) continue;
      // With two badly truncated stems, require a thick beam that runs
      // all the way to both stubs, in addition to the continuation.
      if (error>g) {
        const supported=(x,y)=>[-1,0,1].every(d=>ink[(round(y)+d)*w+x]);
        if (span>5*g || !supported(x1+2,y1+2*delta/span) ||
            !supported(x2-2,y2-2*delta/span)) continue;
      }
      let hits=0;
      for(let i=0;i<17;i++) {
        const t=.08+.84*i/16, x=round(x1+span*t), y=round(y1+delta*t);
        const p=y*w+x, d=Math.floor(minWidth*.39)*w;
        if(ink[p] && ink[p-d] && ink[p+d]) hits++;
      }
      if(hits>=16) {
        // Also check for a parallel secondary beam (16th notes) offset inward
        // toward the noteheads so bridged 16ths are not misclassified as 8ths.
        for (const sep of [0.68, 0.78, 0.88]) {
          let hits2 = 0;
          const dy2 = -dir * sep * g;
          for (let i = 0; i < 17; i++) {
            const t = .10 + .80 * i / 16, x = round(x1 + span * t), y = round(y1 + delta * t + dy2);
            if (y < 1 || y >= h - 1) continue;
            const p = y * w + x, d = Math.max(1, Math.floor(minWidth * .32)) * w;
            if (ink[p] && ink[p - d] && ink[p + d]) hits2++;
          }
          if (hits2 >= 13) return 2;
        }
        return 1;
      }
    }
    return 0;
  }

  function stemTip(ink, w, h, g, n) {
    if (!n.dir) return null;
    let longest = 0, best = null;
    for (let dx = -Math.ceil(0.13 * g); dx <= Math.ceil(0.13 * g); dx++) {
      const x = n.stemX + dx;
      let end = 0, blanks = 0;
      for (let d = round(0.33 * g); d <= 6.5 * g; d++) {
        const y = round(n.y) + d * n.dir;
        if (y < 0 || y >= h) break;
        const i = y * w + x;
        if (ink[i] || ink[i - 1] || ink[i + 1]) { end = d; blanks = 0; }
        else if (++blanks > g * (g<=12 && end<2.15*g ? 0.52 : 0.18)) break;
      }
      if (end > longest) {
        longest = end;
        best = { x, y: round(n.y) + end * n.dir, dir: n.dir };
      }
    }
    return longest < 2 * g ? null : best;
  }

  // Find compact isolated blobs in the space to the right of a note. A dot
  // goes in the adjacent space if a staff line passes through the head.
  function dotCount(ink, w, h, s, n, limit) {
    const g = s.g;
    const line = (round((n.y - s.rows[0].y) * 2 / g) & 1) === 0;
    const spaces = line ? [n.y - 0.5 * g, n.y + 0.5 * g] : [n.y];
    let best = 0;
    for (const cy of spaces) {
      const first = Math.ceil(n.x + (n.type === 'whole' ? 0.9 : 0.69) * g);
      const last = Math.floor(Math.min(w - 2, n.x + 2.56 * g, limit));
      const top = round(cy - 0.315 * g), bottom = round(cy + 0.315 * g);
      if (top < 0 || bottom >= h || last <= first) continue;
      let dots = 0, previous = 0, left = -1, minY = bottom, maxY = top, area = 0;
      for (let x = first; x <= last; x++) {
        let count = 0;
        for (let y = top; y <= bottom; y++) {
          if (!ink[y * w + x]) continue;
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
          count++;
        }
        if (count) {
          if (left < 0) left = x;
          area += count;
        } else if (left >= 0) {
          const dx = x - left, dy = maxY - minY + 1;
          const cx = (x - 1 + left) / 2;
          const soft = s.rows.some(r => r.end-r.start+1 > .22*g);
          const maxDot = soft ? .66*g : .53*g;
          // Reject the end of a slur, stem or flag sliced by the dot window.
          let connected=0;
          if (maxY===bottom || minY===top) {
            for (let xx=left;xx<x;xx++) {
              if (minY===top && ink[(top-1)*w+xx] && ink[top*w+xx]) connected++;
              if (maxY===bottom && ink[(bottom+1)*w+xx] && ink[bottom*w+xx]) connected++;
            }
          }
          if (left > first && dx >= g * 0.13 && dy >= g * 0.13 &&
              connected < Math.max(2, .25*dx) &&
              dx <= maxDot && dy <= maxDot && dx > dy * 0.55 && dy > dx * 0.55 &&
              area >= dx * dy * 0.44 && Math.abs((minY + maxY) / 2 - cy) < g * 0.18 &&
              (dots ? cx - previous > 0.35 * g && cx - previous < 0.92 * g : cx - n.x < (soft ? 2.14 : 1.66)*g)) {
            dots++;
            previous = cx;
          }
          if (dots >= 2) break;
          left = -1; minY = bottom; maxY = top; area = 0;
        }
      }
      best = Math.max(best, dots);
    }
    return best;
  }

  // Flags sit to the right of the stem in either orientation. Follow the
  // shoulder into an arc that bends back toward the notehead. A short
  // horizontal stub or a dot has no separated descending/ascending tail.
  function flagsOnStem(ink, w, h, staff, head, tip) {
    const g=staff.g, dir=head.dir, x=head.stemX;
    if (!dir || head.type!=='quarter' || g<5 || x+1.65*g>=w) return 0;
    const height=tip ? Math.abs(head.y-tip.y)/g : 0;
    const lengths=height>=2.35 && height<5.5 ? [height] : [3,3.5,4,4.5];
    for(const length of lengths) {
      const end=round(head.y+dir*g*length);
      if(end<0 || end>=h) continue;
      let shoulder=0, middle=0, distal=0, visible=0;
      let inner=0, outer=0, earliest=Infinity;
      const a=Math.max(1,round(g*.22)), c=round(g*1.64);
      const maxY=Math.floor(g*Math.min(2.42,length-0.79));
      for(let k=0;k<=maxY;k++) {
        const y=end-dir*k, base=y*w+x;
        let left=0, right=0, hits=0;
        for(let dx=a;dx<=c;dx++) if(ink[base+dx]){
          if(!left) left=dx;
          right=dx; hits++;
        }
        if(hits>1.19*g) continue;
        // Suppress the staff itself and long ledgers, including broken
        // horizontal lines that do not fill this entire sampling window.
        if (hits>g*.78 && ink[base-round(.43*g)] && ink[base-round(.8*g)]) continue;
        const t=k/g;
        if (t<=1.12 && left && left<=.49*g && right>=.39*g) {
          if (t<.9) { shoulder++; inner+=right/g; }
          earliest=Math.min(t,earliest);
        }
        if (t>=.35 && t<=1.6 && right>=.55*g && left<=1.15*g) middle++;
        if (t>=.82 && left>=.43*g && right>=.63*g && hits<=.76*g) {
          distal++;
          outer+=right/g;
        }
        if (right>=.38*g) visible++;
      }
      if(shoulder<Math.max(2,g*.14) || earliest>.79 || middle<.29*g ||
        distal<Math.max(2,g*.23) || visible<.87*g || outer/distal < Math.max(.71,inner/shoulder-.05)) continue;
      // Two flags need two distinct shoulders on several adjacent columns.
      // Staff-line crossings alone do not qualify as a second shoulder.
      let doubled=0;
      for(const u of [.31,.41,.51,.61]) {
        const col=x+round(u*g);
        let first=-1, last=-1;
        for(let k=0;k<=Math.min(maxY,round(1.84*g));k++) {
          const row=(end-dir*k)*w;
          if (!ink[row+col] || (ink[row+x-round(.48*g)] && ink[row+x+round(1.65*g)])) continue;
          if(first<0) first=k;
          if(last>=0 && k-last>.15*g && last-first>=.13*g && k-first>=.56*g &&
              k-first<1.24*g && k>.67*g && k<1.55*g) {
            let support=0;
            for(let t=0;t<=round(g*.22);t++) {
              const y=(end-dir*(k+t))*w;
              if (ink[y+col] && !(ink[y+x-round(.48*g)] && ink[y+x+round(1.65*g)])) support++;
            }
            if(support>=.16*g) {doubled++;break;}
          }
          last=k;
        }
      }
      return doubled>=3 ? 2 : 1;
    }
    return 0;
  }

  function advancedNotes(ink, grey, w, h, s, candidates, bars) {
    const { g } = s;
    const events = [];
    // First merge repeated matches of one note, then recover notes at a
    // common x position only if they share stem, head style and duration.
    for (const n of candidates) {
      const event = events.find(e => Math.abs(e.x - n.x) < 1.16 * g);
      if (!event) { events.push({ x: n.x, heads: [n] }); continue; }
      const first = event.heads[0];
      if (Math.abs(first.x - n.x) > 0.30 * g || n.type !== first.type || first.dir !== n.dir ||
          (n.dir && Math.abs(first.stemX - n.stemX) > 0.21 * g) ||
          event.heads.some(p => Math.abs(p.y - n.y) < 0.92 * g)) continue;
      event.heads.push(n);
    }
    const accepted = events.filter(e => !e.heads[0].clutter ||
      (e.heads.length > 1 && (e.heads[0].type !== 'half' || e.heads[0].score >= 0.80)));
    accepted.sort((a, b) => a.x - b.x);
    const cleanBars = bars.filter(x => !accepted.some(e => Math.abs(e.x - x) < g * 0.9));
    for (const [i, e] of accepted.entries()) {
      e.heads.sort((a, b) => b.y - a.y);
      const head = e.heads[0];
      e.tip = head.type === 'quarter' ? stemTip(ink, w, h, g,
        head.dir < 0 ? e.heads[e.heads.length - 1] : head) : null;
      const next = accepted[i + 1];
      const limit = next ? next.x - 0.72 * g : s.x2;
      e.dots = Math.max(...e.heads.map(n => dotCount(ink, w, h, s, n, limit)));
      const prev = accepted[i - 1];
      e.left = prev && !cleanBars.some(x => prev.x < x && x < e.x)
        ? beamCount(ink, grey, w, s, prev.tip, e.tip) || bridgeBeam(ink, w, h, s, prev, e) : 0;
    }
    const notes = [];
    for (const [i, e] of accepted.entries()) {
      const right = accepted[i + 1] ? accepted[i + 1].left : 0;
      const depth = Math.max(e.left, right);
      const flagDepth = depth ? 0 : flagsOnStem(ink, w, h, s,
        e.heads[0].dir < 0 ? e.heads[e.heads.length - 1] : e.heads[0], e.tip);
      if (e.heads[0].faint && !depth && !flagDepth) continue;
      const beams = Array.from({ length: depth }, (_, k) =>
        e.left > k ? (right > k ? 'continue' : 'end') : 'begin');
      for (const [j, n] of e.heads.entries()) {
        if (depth || flagDepth) n.type = (depth || flagDepth) === 1 ? 'eighth' : '16th';
        n.chord = j > 0;
        n.dots = e.dots;
        n.beams = j ? [] : beams;
        n.duration = durationOf(n);
        notes.push(n);
      }
    }
    return { notes, bars: cleanBars };
  }

  function scanStaff(ink, grey, w, h, s, clef, advanced) {
    const { g, rows, x1, x2 } = s;
    const found = [], bars = barlines(ink, w, s);
    // A treble clef crosses all five lines and extends beyond both ends.
    // Its curled foot can otherwise look like a C4 with an upward stem.
    // Do not mask the left edge unconditionally: some scans omit the clef.
    let first = Math.max(Math.ceil(g * 1.1), round(x1 + 0.68 * g));
    const left = Math.max(0, round(x1 + 0.3*g));
    const right = Math.min(w - 1, round(x1 + 3.4*g));
    function covered(y1,y2) {
      let hits=0;
      for (let y=Math.max(0,round(y1));y<=Math.min(h-1,round(y2));y++) {
        for(let x=left;x<=right;x++) if (ink[y*w+x]) { hits++; break; }
      }
      return hits / (y2-y1+1);
    }
    // The looser head matching in advanced mode also picks up small clefs.
    const extension = (advanced ? 0.75 : 1.2) * g;
    if (covered(rows[0].y-extension,rows[0].y-0.25*g)>0.72 &&
        covered(rows[4].y+0.25*g,rows[4].y+extension)>0.72 &&
        covered(rows[0].y,rows[4].y)>0.88) first=Math.max(first,right);
    const last = Math.min(w - Math.ceil(g * 1.1) - 1, round(x2 - 0.68 * g));
    // Blurring broadens the staff lines and can break the thinner stems.
    const thickness = rows.reduce((sum, r) => sum + r.end - r.start + 1, 0) / 5;
    const maxMiss = clamp(1.5 * thickness, 0.20 * g, 0.39 * g);
    for (let pitch = -6; pitch <= 14; pitch++) {
      const y = rows[4].y - pitch * g / 2;
      if (y < 0.85 * g || y >= h - 0.85 * g) continue;
      const fine = advanced && g<=12 && thickness<.23*g;
      const up = stemColumns(ink, w, h, y, g, x1, x2, -1, maxMiss, fine);
      const down = stemColumns(ink, w, h, y, g, x1, x2, 1, maxMiss, fine);
      const normal = masks(s, y, w, false);
      const wide = masks(s, y, w, true);
      for (let x = first; x <= last; x += Math.max(1, Math.floor(g / 12))) {
        let stem = 0, dir = 0, stemX, offset = Infinity;
        for (let r = Math.floor(0.4 * g); r <= Math.ceil(0.73 * g); r++) {
          if (!up[x + r] && !down[x - r]) continue;
          const direction = up[x + r] === 1 || !down[x - r] ? -1 : 1;
          const evidence = direction < 0 ? up[x + r] : down[x - r];
          if (!stem || evidence < stem || (evidence === stem && Math.abs(r - 0.54 * g) < offset)) {
            stem = evidence;
            offset = Math.abs(r - 0.54 * g);
            dir = direction;
            stemX = x - dir * r;
          }
        }
        const mask = stem ? normal : wide;
        const rim = density(ink, mask.rim, x);
        if (rim < (stem ? 0.47 : thickness > 0.18 * g ? 0.70 : 0.49)) continue;
        const center = density(ink, mask.center, x);
        if (!stem && (center > 0.44 || !mask.center.length)) continue;
        const outside = density(ink, mask.outside, x);
        if (outside > (advanced ? 0.49 : stem ? 0.30 : 0.12)) continue;
        let solid = stem && (center >= 0.54 || !mask.center.length);
        let hollowScore = 1 - center;
        // On blurred or low-resolution hollow half notes, binarization or staff
        // masking can fill/hide the small white interior even when grayscale
        // pixels inside an enclosed dark rim remain clearly brighter than it.
        if (solid && rim >= 0.63 && mask.core.length && mask.rim.length &&
            mask.rimQ.every(q => !q.length || density(ink, q, x) >= 0.50)) {
          const gRim = greyStat(grey, mask.rim, x, 0.30);
          const gCore = greyStat(grey, mask.core, x, 0.65);
          const gOut = greyStat(grey, mask.outside, x);
          const span = gOut - gRim;
          if (span > 16 && gCore - gRim > Math.max(14, 0.25 * span)) {
            solid = false;
            hollowScore = Math.max(hollowScore, clamp((gCore - gRim) / span, 0, 1));
          }
        }
        if (solid && rim < 0.63) continue;
        if (stem >= 2 && (!solid || rim < 0.88 || center < 0.95 || outside > 0.18 || x <= right)) continue;
        if (!stem && advanced && bars.some(bar => Math.abs(x-bar)<.65*g)) continue;
        if (!solid && (pitch <= -2 || pitch >= 10) && rim < 0.67) continue;
        const score = 0.5 * rim + 0.2 * (solid ? center : hollowScore) + 0.3 * (1 - outside);
        if (score < (solid ? 0.74 : 0.67)) continue;
        // A slur or tie can enter the head's clear zone. Only relax that
        // test for an unmistakable solid oval outside the clef region.
        const slur = solid && score >= 0.83 && center > 0.9 && outside < 0.30 && x > right;
        const clutter = !slur && (outside > (stem ? 0.20 : 0.12) || verticalClutter(ink, w, x, y, s));
        if (clutter && !advanced) continue;
        const type = solid ? 'quarter' : stem ? 'half' : 'whole';
        // The open common-time C immediately after a clef has an oval
        // top, but lacks the long vertical stem of a half note.
        if (advanced && type==='half' && first>=right && x<x1+7*g &&
            Math.abs(y-rows[2].y)<g && score<.83 &&
            !stemTip(ink,w,h,g,{stemX,dir,y})) continue;
        const index = (clef === 'G' ? 30 : 18) + pitch; // E4 or G2 on the bottom line
        found.push({ x, y, step: names[index % 7], octave: Math.floor(index / 7),
          type, duration: lengths[type], score, dir, stemX, clutter, faint: stem===3 });
      }
    }
    // One melody only. Non-maximum suppression also merges nearby scans of
    // the same head, including scans on neighboring staff positions.
    found.sort((a, b) => b.score - a.score);
    // The corner of a thick beam can resemble a second, weaker head at
    // the opposite end of the same stem.
    const byStem = new Map();
    const heads = found.filter(n => {
      if (!n.dir) return true;
      const bucket = Math.floor(n.stemX / g);
      for (let i = bucket - 1; i <= bucket + 1; i++) {
        if (byStem.get(i)?.some(p => p.dir === -n.dir && Math.abs(p.stemX - n.stemX) < 0.25 * g &&
          Math.abs(p.y - n.y) > 2.2 * g && Math.abs(p.y - n.y) < 5.5 * g)) return false;
      }
      if (!byStem.has(bucket)) byStem.set(bucket, []);
      byStem.get(bucket).push(n);
      return true;
    });
    if (advanced) return advancedNotes(ink, grey, w, h, s, heads, bars);
    const notes = [];
    for (const n of heads) {
      if (!notes.some(p => Math.abs(p.x - n.x) < g * 1.16)) notes.push(n);
    }
    notes.sort((a, b) => a.x - b.x);
    return { notes, bars: bars.filter(x => !notes.some(n => Math.abs(n.x - x) < g * 0.9)) };
  }

  function toMusicXML(notes, options) {
    const { beats, beatType, clef, capacity } = settings(options);
    if (!Array.isArray(notes) || notes.length === 0) throw translatedError('没有可转换的音符。');
    const groups = [];
    let previous, total = 0, divisions = 4;
    for (const n of notes) {
      if (!n || typeof n.type !== 'string' || !Object.prototype.hasOwnProperty.call(lengths, n.type) ||
          (n.dots != null && (!Number.isInteger(n.dots) || n.dots < 0 || n.dots > 3)) ||
          (n.chord && (!previous || n.rest || previous.rest || n.type !== previous.type ||
            (n.dots || 0) !== (previous.dots || 0) ||
            (n.measure != null && previous.measure != null && n.measure !== previous.measure))) ||
          (!n.rest && (typeof n.step !== 'string' || !/^[A-G]$/.test(n.step) ||
            !Number.isInteger(n.octave) || n.octave < 0 || n.octave > 9 ||
            (n.alter != null && ![-1, 0, 1].includes(n.alter))))) throw translatedError('请检查音高和音符时值。');
      if (!groups.length || (!n.chord && (n.measure != null ? n.measure !== previous.measure : total >= capacity))) {
        groups.push([]);
        total = 0;
      }
      groups[groups.length - 1].push(n);
      if (!n.chord) total += durationOf(n);
      while (!Number.isInteger(durationOf(n) * divisions)) divisions *= 2;
      previous = n;
    }
    const attrs = '<attributes><divisions>' + divisions + '</divisions><key><fifths>0</fifths></key>' +
      '<time><beats>' + beats + '</beats><beat-type>' + beatType + '</beat-type></time>' +
      '<clef><sign>' + clef + '</sign><line>' + (clef === 'G' ? 2 : 4) + '</line></clef></attributes>';
    function writeMeasure(group, i) {
      const alters = new Map();
      const events = group.filter(n => !n.chord);
      let eventIndex = -1;
      const xml = group.map(n => {
        let body = '<rest/>', accidental = '';
        if (!n.rest) {
          const key = n.step + n.octave;
          const alter = n.alter || 0;
          body = '<pitch><step>' + n.step + '</step>' + (alter ? '<alter>' + alter + '</alter>' : '') +
            '<octave>' + n.octave + '</octave></pitch>';
          if (alter !== (alters.get(key) || 0) || (alter === 0 && n.accidental === 'natural')) {
            accidental = '<accidental>' + ['flat', 'natural', 'sharp'][alter + 1] + '</accidental>';
          }
          alters.set(key, alter);
        }
        // If manual edits split or shorten a group, emit only connections
        // still backed by both neighbors in this measure.
        let beams = '';
        if (!n.chord) {
          eventIndex++;
          const left = events[eventIndex - 1], right = events[eventIndex + 1];
          for (let k = 0; k < 2; k++) {
            const flag = (e, values) => e && !e.rest && (e.type === '16th' || (!k && e.type === 'eighth')) &&
              Array.isArray(e.beams) && values.includes(e.beams[k]);
            const before = flag(left, ['begin', 'continue']) && flag(n, ['continue', 'end']);
            const after = flag(right, ['continue', 'end']) && flag(n, ['begin', 'continue']);
            if (!before && !after) break;
            beams += '<beam number="' + (k + 1) + '">' +
              (before ? after ? 'continue' : 'end' : 'begin') + '</beam>';
          }
        }
        return '<note>' + (n.chord ? '<chord/>' : '') + body +
          '<duration>' + (divisions * durationOf(n)) + '</duration>' +
          '<type>' + n.type + '</type>' + '<dot/>'.repeat(n.dots || 0) + accidental + beams + '</note>';
      }).join('\n');
      return '<measure number="' + (i + 1) + '">' + (i ? '' : attrs) + '\n' + xml + '\n</measure>';
    }
    return '<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0">\n' +
      '<part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>\n' +
      '<part id="P1">\n' + groups.map(writeMeasure).join('\n') + '\n</part>\n</score-partwise>';
  }

  function recognize(image, options) {
    const opts = settings(options);
    const advanced = !!options && options.advanced === true;
    const { ink: bitmap, grey: rawGrey } = binarize(image);
    const { width: w, height: h } = image;
    const { ink, grey, slope } = straighten(bitmap, rawGrey, w, h);
    const rows = findStaves(ink, w, h);
    if (!rows.length) throw translatedError('没有找到五条等距谱线。请裁去大块空白、摆正图片，并保证线间距至少 6 像素。');
    const warnings = advanced ? [
      '进阶识谱尝试读取独立符尾、符梁、附点与同一时值的和弦。请核对音高和时值。',
      '独立符尾、休止符、升降记号、连音、多声部和跨谱表记号可能漏读或误读。复杂谱请导入 MusicXML。'
    ] : [
      '图片识别仅适合单声部的全、二分和四分音符。谱号与拍号采用手动设置，按无升降号处理。请逐音核对。',
      '休止符、升降记号、附点、连音、符尾、和弦和多声部可能被漏读或误读。复杂谱请导入 MusicXML。'
    ];
    const notes = [], staves = [], totals = [];
    for (const [staff, raw] of rows.entries()) {
      const aligned = alignStaff(ink, grey, w, h, raw);
      const s = aligned.staff;
      const lines = s.rows.map(r => r.y + aligned.offset);
      const dx = (lines[2] - h / 2) * slope;
      staves.push({ x1: round(s.x1 - dx), x2: round(s.x2 - dx), lines, gap: s.g, slope: slope + aligned.slope });
      const result = scanStaff(aligned.ink, aligned.grey, w, aligned.ink.length / w, s, opts.clef, advanced);
      if (!result.notes.length) warnings.push('第 ' + (staff + 1) + ' 行未识别出音符。');
      let previous = null;
      for (const n of result.notes) {
        if (!n.chord) {
          if (!previous || result.bars.some(x => x > previous.x && x < n.x) ||
              totals[totals.length - 1] >= opts.capacity) totals.push(0);
          totals[totals.length - 1] += n.duration;
        }
        const { step, octave, type, duration } = n;
        const y = n.y + aligned.offset + (n.x - w / 2) * aligned.slope;
        notes.push({ x: round(n.x - (y - h / 2) * slope), y: round(y + (n.x - w / 2) * slope),
          step, octave, type, duration, staff, measure: totals.length,
          ...(advanced ? { chord: n.chord, dots: n.dots, beams: n.beams } : {}) });
        previous = n;
      }
    }
    if (!notes.length) throw translatedError('找到谱线，但未识别出清晰的音符。请尝试放大裁剪或导入 MusicXML。');
    if (rows.length > 1) warnings.push('各行按同一旋律从上到下依次读取。请勿将钢琴双谱表当作单旋律。');
    if (rows.some(s => s.g < 9)) warnings.push('谱线间距较小，空心符头容易误识别，请检查时值。');
    const unmatched = totals.flatMap((n, i) => n !== opts.capacity ? [i + 1] : []);
    if (unmatched.length) warnings.push('第 ' + unmatched.slice(0, 12).join('、') +
      (unmatched.length > 12 ? ' 等' : '') + ' 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。');
    return { xml: toMusicXML(notes, opts), warnings:warnings.map(localize), notes, staves };
  }

  return { recognize, toMusicXML, durationOf };
});
