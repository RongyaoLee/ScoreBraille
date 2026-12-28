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
    const fifths = o.fifths == null ? 0 : o.fifths;
    if (!Number.isInteger(fifths) || Math.abs(fifths) > 7) throw translatedError('请检查调号。');
    if (!Number.isInteger(beats) || beats < 1 || beats > 64 || ![1, 2, 4, 8, 16].includes(beatType)) {
      throw translatedError('请检查拍号。');
    }
    if (clef !== 'G' && clef !== 'F') throw translatedError('仅支持高音谱号和低音谱号。');
    return { beats, beatType, clef, fifths, capacity: beats * 4 / beatType };
  }

  // Written key signatures apply across all octaves, unlike a local accidental.
  function keyAlter(step, fifths) {
    const order = fifths < 0 ? 'BEADGCF' : 'FCGDAEB';
    return order.slice(0, Math.abs(fifths)).includes(step) ? Math.sign(fifths) : 0;
  }

  // Alpha-composite over white. A moving mean compensates for slow changes
  // in illumination across a page without allocating a full integral image.
  function binarize(image,contrast=.87) {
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
        ink[i] = grey[i] < 60 || grey[i] * area < contrast * sum ? 1 : 0;
      }
    }
    return { ink, grey };
  }

  // Find the shear with the sharpest horizontal projections. Only sampled
  // columns are needed for estimation. Keep the inverse mapping for overlays.
  function straighten(bitmap, w, h, wide = false) {
    const { ink, grey } = bitmap;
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
    if (wide) {
      // Search wider angles only on failure. Restrict work for dense pages
      // and demand coherent line peaks before spending a second full raster.
      const stop = Math.ceil(w * 0.235);
      const step = Math.max(3, Math.ceil(w / 540));
      const density = samples.reduce((a, b) => a + b.ys.length, 0) / (samples.length * h);
      if (density > 0.32 || density * h < 1) return null;
      for (let d = limit; d <= stop; d += step) { evaluate(d); evaluate(-d); }
      if (!slope) return null;
      const d = round(slope * w);
      for (let i = 1; i < step; i++) { evaluate(d + i); evaluate(d - i); }
      if (best < .32 * samples.length ** 3) return null;
    } else {
      evaluate(0);
      for (let d = increment; d <= limit; d += increment) { evaluate(d); evaluate(-d); }
    }
    if (!wide && increment > 1) {
      const d = round(slope * w);
      for (let i = 1; i < increment; i++) { evaluate(d + i); evaluate(d - i); }
    }
    if (!slope) return { ink, grey, slope };
    const flat = new Uint8Array(w * h);
    const flatGrey = new Uint8Array(w * h).fill(255);
    if (wide) {
      const cos = 1 / Math.hypot(1, slope), sin = slope * cos;
      for (let y = 0; y < h; y++) {
        let ox = w/2 * (1-cos) - (y-h/2) * sin;
        let oy = h/2 + (y-h/2) * cos - w/2 * sin;
        for (let x = 0; x < w; x++, ox += cos, oy += sin) {
          const px = Math.floor(ox), py = Math.floor(oy);
          // Preserve fine strokes split between adjacent pixels by a camera
          // rotation. Treat off-page pixels as white, never wrap at row ends.
          if (ox < 0 || oy < 0 || ox >= w-1 || oy >= h-1) continue;
          const sx = ox-px, sy = oy-py, j = py*w + px;
          const top = ink[j]*(1-sx) + ink[j+1]*sx;
          const bottom = ink[j+w]*(1-sx) + ink[j+w+1]*sx;
          flat[y*w+x] = top*(1-sy) + bottom*sy >= 0.30 ? 1 : 0;
          const gTop = grey[j]*(1-sx) + grey[j+1]*sx;
          const gBot = grey[j+w]*(1-sx) + grey[j+w+1]*sx;
          flatGrey[y*w+x] = round(gTop*(1-sy) + gBot*sy);
        }
      }
      return { ink: flat, grey: flatGrey, slope, cos };
    }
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
    const peaks = [];
    for (let y = 0; y < projection.length; y++) {
      const n = projection[y];
      if (n < w * coverage) continue;
      let p = peaks[peaks.length - 1];
      if (!p || p.end < y - 1) {
        p = { start: y, end: y, sum: 0, moment: 0, strength: 0 };
        peaks.push(p);
      }
      p.end = y;
      p.sum += n;
      p.moment += n * y;
      p.y = p.moment / p.sum;
      p.strength = Math.max(n, p.strength);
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
        let rows = [peaks[a]];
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
        if (rows.some(r => r.end - r.start + 1 > Math.max(2, 0.36 * g))) {
          // Trim heavily blurred/upscaled staff-line skirts down to the 65%
          // peak core only when the raw peak would otherwise fail width guards.
          rows = rows.map(p => {
            const cut = p.strength * 0.65;
            let s = p.start, e = p.end;
            while (s < e && projection[s] < cut) s++;
            while (e > s && projection[e] < cut) e--;
            let sum = 0, moment = 0;
            for (let y = s; y <= e; y++) { sum += projection[y]; moment += projection[y] * y; }
            return { ...p, start: s, end: e, y: sum ? moment / sum : p.y };
          });
          if (rows.some(r => r.end - r.start + 1 > Math.max(2, 0.42 * g))) continue;
        }
        for (const r of rows) score += r.strength / w;
        candidates.push({ g, rows, score });
      }
    }
    return candidates.sort((a, b) => b.score - a.score || a.g - b.g);
  }

  // Woven covers can have many regularly spaced projection peaks. A
  // real staff has substantially clearer spaces and stops at five lines.
  // Work within the common extent so a short staff is not penalized.
  function staffStructure(ink, w, h, rows, g, x1, x2) {
    function density(y) {
      if (y < 0 || y >= h) return 0;
      let hits = 0;
      for (let p = y * w + x1; p <= y * w + x2; p++) hits += ink[p];
      return hits / (x2 - x1 + 1);
    }
    function ridge(y) {
      let best = 0;
      for (let j = round(y - 0.12 * g); j <= round(y + 0.12 * g); j++)
        best = Math.max(best, density(j));
      return best;
    }
    const lines = rows.map(r => ridge(r.y)).sort((a, b) => a - b);
    const spaces = rows.slice(1).map((r, i) => density(round((r.y + rows[i].y) / 2)))
      .sort((a, b) => a - b);
    const cover = lines[2], background = (spaces[1] + spaces[2]) / 2;
    // Require both a visible difference and a twofold concentration of
    // ink. A grainy background can have high peaks even in the spaces.
    if (cover - background < 0.14 || cover < 2 * background) return false;
    // Extra rulings at the same distance are common on ruled covers.
    // Ignore short ledger lines and isolated strokes outside the staff.
    const limit = Math.max(0.24, 0.70 * cover);
    return ridge(rows[0].y - g) < limit && ridge(rows[4].y + g) < limit;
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
      if (x2 - x1 >= Math.max(g * 7, 0.21 * w) && staffStructure(ink, w, h, rows, g, x1, x2))
        staves.push({ g, rows, x1, x2 });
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
      if (src >= 0 && src < ink.length) { crop[i] = ink[src]; cropGrey[i] = grey[src]; }
    }
    const adjusted = findStaves(crop, w, end - offset).find(s =>
      Math.abs(s.rows[2].y + offset - rows[2].y) < 0.5 * g && Math.abs(s.g - g) < 0.12 * g);
    return adjusted ? { ink: crop, grey: cropGrey, staff: adjusted, offset, slope } : unchanged;
  }

  // Match the rim, interior and clear space around an oval separately. Omit
  // staff-line pixels and possible ledger lines from all three measurements.
  function masks(staff, y, w, whole) {
    const { g, rows } = staff;
    const rim = [], center = [], core = [], outside = [];
    const rimQ = [[], [], [], []];
    const stride = Math.max(1, Math.floor(g / 14));
    const xMax = Math.ceil((whole ? 1.08 : 0.96) * g);
    const yMax = Math.ceil(g * 0.86);
    const thickness = rows.reduce((sum, r) => sum + r.end - r.start + 1, 0) / 5;
    const coreHalf = Math.min(thickness / 2, 0.12 * g);
    for (let py = round(y) - yMax; py <= round(y) + yMax; py += stride) {
      const onStaff = rows.some(r => py >= r.start && py <= r.end);
      const onStaffCore = rows.some(r => Math.abs(py - r.y) <= coreHalf);
      const nearest = round((py - rows[0].y) / g);
      const onLedger = (nearest < 0 || nearest > 4) && Math.abs(py - rows[0].y - nearest * g) <= thickness / 2;
      for (let dx = -xMax; dx <= xMax; dx += stride) {
        const a = dx / g, b = (py - y) / g;
        const u = whole ? a : 0.936 * a - 0.352 * b;
        const v = whole ? b : 0.352 * a + 0.936 * b;
        const outer = (u / (whole ? 0.78 : 0.585)) ** 2 + (v / 0.46) ** 2;
        const inner = whole ? (u / 0.32) ** 2 + (v / 0.36) ** 2
          : (u / 0.39) ** 2 + (v / 0.215) ** 2;
        const index = py * w + dx;
        if (!onStaffCore && !onLedger && inner < 0.72) core.push(index);
        if (onStaff || onLedger) continue;
        if (inner < 0.8) center.push(index);
        if (inner >= 1.25 && outer < 0.97) {
          rim.push(index);
          rimQ[(u >= 0 ? 1 : 0) + (v >= 0 ? 2 : 0)].push(index);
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

  function greyStat(grey, indices, x, quantile) {
    if (!indices.length) return 255;
    if (quantile === undefined) {
      let sum = 0;
      for (let i = 0; i < indices.length; i++) sum += grey[indices[i] + x] ?? 255;
      return sum / indices.length;
    }
    const vals = new Uint8Array(indices.length);
    for (let i = 0; i < indices.length; i++) vals[i] = grey[indices[i] + x] ?? 255;
    vals.sort();
    return vals[clamp(Math.floor(vals.length * quantile), 0, vals.length - 1)];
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
  function stemColumns(ink, w, h, y, g, x1, x2, sign, maxMiss, fine, shear) {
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
        if ((fine || maxMiss > 0.25 * g) && adjacent < g * 0.2 && (ink[i - 1] || ink[i + 1])) adjacent++;
        else if (++missing > (partial ? 0.62 * g : maxMiss)) break;
      }
      // The integer deskew transform can split a fine vertical stem
      // across adjacent columns. Follow its predicted step(s) only
      // when ink is unbroken at every pixel along the transformed path.
      if (shear && missing > maxMiss && x>0 && x<w-1 && ink[near*w + x]) {
        const base = shear(near);
        const shift = Math.abs(shear(far-sign)-base);
        if (shift===1 || (shift===2 && g>=18 && x>=2 && x<w-2)) {
          const stop = shift===1 ? far : round(y+sign*2.4*g);
          if (stop>=0 && stop<h && Math.abs(shear(stop-sign)-base)<=2) {
            let py = near;
            while (py !== stop && ink[py*w + x + shear(py)-base]) py += sign;
            if (py === stop) { missing = 0; shear.used = true; }
          }
        }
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
        // Recover thin stems slightly sheared (±1px) or eroded by blur near the head.
        const maxD = round(2.75 * g);
        let run = 0, bestRun = 0, tailHits = 0;
        for (let d = round(0.42 * g); d <= maxD; d++) {
          const py = round(y) + sign * d;
          if (py < 0 || py >= h) break;
          const i = py * w + x;
          if (ink[i] || ink[i - 1] || ink[i + 1]) {
            run++;
            if (run > bestRun) bestRun = run;
            if (d > 1.55 * g && !(ink[i - round(g * 0.38)] && ink[i + round(g * 0.38)])) tailHits++;
          } else run = 0;
        }
        if (bestRun >= 1.55 * g && tailHits >= Math.max(2, 0.30 * g)) stems[x] = 1;
      }
    }
    return stems;
  }

  // A beam is wider than a staff line and joins two stems. Project along
  // the line connecting their tips, so modestly slanted groups also work.
  function beamCount(ink, grey, w, g, a, b, staff) {
    if (!a || !b || a.dir !== b.dir || b.x - a.x < 1.05 * g || b.x - a.x > 15 * g ||
        Math.abs(b.y - a.y) > (b.x - a.x) * 0.45) return 0;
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
    const lineWidth = staff.rows.reduce((sum, r) => sum + r.end - r.start + 1, 0) / 5;
    // Reject a bare horizontal staff line masquerading as the primary beam.
    if (bands[0].end - bands[0].start < Math.max(3, 0.29 * g) && Math.abs(b.y - a.y) < 0.35 * g) {
      const yA = (a.y + b.y) / 2 - bands[0].start * a.dir;
      const yB = (a.y + b.y) / 2 - (bands[0].end - 1) * a.dir;
      const top = Math.min(yA, yB), bot = Math.max(yA, yB);
      if (staff.rows.some(r => top >= r.start - 0.8 && bot <= r.end + 0.8)) return 0;
    }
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
      const w0 = bands[0].end - bands[0].start;
      const d1 = clamp(round(bands[0].start + 0.22 * g), 0, maxD);
      const d2 = clamp(round(bands[0].end - 0.22 * g), 0, maxD);
      let valley = 0;
      for (let d = d1 + 1; d < d2; d++) valley = Math.max(valley, profGrey[d]);
      const peakDark = Math.max(profGrey[d1], profGrey[d2]);
      return (w0 >= 1.05 * g || valley - peakDark >= 8) ? 2 : 0;
    }
    const isBareStaffLine = (b0, b1) => {
      const wBand = b1 - b0;
      if (wBand < 0.58 * (bands[0].end - bands[0].start)) {
        const offset = (b0 + b1 - 1) * a.dir / 2;
        if (staff.rows.some(r => Math.abs(a.y - offset - r.y) < 0.22 * g &&
            Math.abs(b.y - offset - r.y) < 0.22 * g)) return true;
      }
      if (wBand <= Math.max(lineWidth + 0.8, 0.24 * g)) {
        const yA = (a.y + b.y) / 2 - b0 * a.dir;
        const yB = (a.y + b.y) / 2 - (b1 - 1) * a.dir;
        const top = Math.min(yA, yB), bot = Math.max(yA, yB);
        if (Math.abs(b.y - a.y) <= 0.45 * g &&
            staff.rows.some(r => top >= r.start - 0.8 && bot <= r.end + 0.8)) return true;
      }
      return false;
    };
    const second = bands[1];
    if (second && second.start >= 0.52 * g && second.start <= 1.22 * g &&
        !isBareStaffLine(second.start, second.end)) return 2;
    let sStart = -1;
    const min2 = Math.max(2, round(0.24 * g), Math.ceil(0.55 * (bands[0].end - bands[0].start)));
    for (let d = Math.max(bands[0].end + 1, Math.floor(0.52 * g)); d <= maxD + 1; d++) {
      if (d <= maxD && profHits[d] >= 14) {
        if (sStart === -1) sStart = d;
      } else if (sStart !== -1) {
        if (sStart <= 1.22 * g && d - sStart >= min2 && !isBareStaffLine(sStart, d)) return 2;
        sStart = -1;
      }
    }
    // On blurred/upscaled staves, edge sharpening can bleach the outer pixel
    // of a real secondary 16th beam below the binary threshold while leaving a
    // wide dark grayscale profile separated from the primary beam by a bright
    // valley. Require a solid dark core and verify it exceeds bare staff lines.
    if (g >= 12) {
      let minGrey0 = 255;
      for (let d = bands[0].start; d < bands[0].end; d++) minGrey0 = Math.min(minGrey0, profGrey[d]);
      const b0Mid = (bands[0].start + bands[0].end - 1) / 2;
      const gMinW = Math.max(4, round(0.24 * g), Math.ceil(lineWidth + 1.2));
      let gStart = -1;
      for (let d = Math.max(bands[0].end + 2, Math.floor(0.52 * g)); d <= maxD + 1; d++) {
        if (d <= maxD && profGrey[d] <= 160) {
          if (gStart === -1) gStart = d;
        } else if (gStart !== -1) {
          const gEnd = d, gW = gEnd - gStart, gMid = (gStart + gEnd - 1) / 2;
          let coreRows = 0, minG = 255;
          for (let k = gStart; k < gEnd; k++) {
            if (profHits[k] >= 15) coreRows++;
            if (profGrey[k] < minG) minG = profGrey[k];
          }
          let maxValG = 0, minValH = 19;
          for (let k = bands[0].end; k < gStart; k++) {
            if (profGrey[k] > maxValG) maxValG = profGrey[k];
            if (profHits[k] < minValH) minValH = profHits[k];
          }
          if (gStart <= 1.22 * g && gW >= gMinW && coreRows >= 2 &&
              minG <= Math.min(70, minGrey0 + 45) &&
              gMid - b0Mid >= 0.58 * g && gMid - b0Mid <= 1.18 * g &&
              maxValG >= 175 && minValH <= 7) {
            const yMid = (a.y + b.y) / 2 - gMid * a.dir;
            const yB0 = (a.y + b.y) / 2 - b0Mid * a.dir;
            const onStaff = Math.abs(b.y - a.y) <= 0.45 * g &&
              staff.rows.some(r => Math.abs(yMid - r.y) < 0.35 * g);
            if (!onStaff) return 2;
            const bareWidths = [], bareMins = [];
            for (const r of staff.rows) {
              if (Math.abs(r.y - yMid) < 0.45 * g || Math.abs(r.y - yB0) < 0.45 * g) continue;
              let bw = 0, bm = 255;
              for (let dy = -3; dy <= 3; dy++) {
                const ry = round(r.y) + dy;
                if (ry < 0 || ry * w >= grey.length) continue;
                let gs = 0;
                for (let i = 0; i < 19; i++) {
                  const x = round(a.x + (b.x - a.x) * (0.13 + i * 0.74 / 18));
                  gs += grey[ry * w + x] ?? 255;
                }
                const avg = gs / 19;
                if (avg <= 160) bw++;
                if (avg < bm) bm = avg;
              }
              bareWidths.push(bw);
              bareMins.push(bm);
            }
            if (bareWidths.length) {
              bareWidths.sort((u, v) => u - v);
              bareMins.sort((u, v) => u - v);
              const medW = bareWidths[Math.floor(bareWidths.length / 2)];
              const medMin = bareMins[Math.floor(bareMins.length / 2)];
              if (gW >= medW + 1.5 && (minG <= medMin - 40 || gW >= medW + 2.5)) return 2;
            }
          }
          gStart = -1;
        }
      }
    }
    return 1;
  }

  // Detect a partial secondary 16th beamlet (backward/forward hook) attached
  // to one stem tip of a confirmed single-beamed pair (e.g. dotted-8th + 16th).
  // Require the hook to terminate in clear white space across the opposite half
  // of the span so bare staff lines and full double beams never trigger it.
  function partialBeamlet(ink, w, h, g, a, b, staff, leftEvent, rightEvent) {
    const res = { left: false, right: false };
    if (!a || !b || a.dir !== b.dir || g < 7) return res;
    const span = b.x - a.x;
    if (span < 1.8 * g || span > 15 * g || Math.abs(b.y - a.y) > span * 0.45) return res;
    const maxD = Math.ceil(1.38 * g);
    let b0Start = -1, b0End = -1;
    for (let d = 0; d <= Math.ceil(0.92 * g); d++) {
      let hits = 0;
      for (let i = 0; i < 19; i++) {
        const t = 0.13 + i * 0.74 / 18;
        const x = round(a.x + span * t), y = round(a.y + (b.y - a.y) * t) - d * a.dir;
        hits += ink[y * w + x] || 0;
      }
      if (hits >= 15) {
        if (b0Start < 0) b0Start = d;
        b0End = d + 1;
      } else if (b0Start >= 0) break;
    }
    if (b0Start < 0 || b0Start > 0.28 * g || b0End - b0Start < Math.max(2, 0.23 * g)) return res;
    const bw0 = b0End - b0Start;
    const minH = Math.max(2, round(0.23 * g), Math.ceil(0.55 * bw0));
    const maxH = Math.max(bw0 + 3, round(0.72 * g));
    const hookLen = clamp(0.85 * g, 0.48 * g, 0.36 * span);
    const checkSide = (isRight, ev, tip) => {
      const nearestHead = Math.min(...ev.heads.map(hd => Math.abs(hd.y - tip.y)));
      if (nearestHead < 2.2 * g) return false;
      const horiz = Math.abs(b.y - a.y) <= 0.45 * g;
      const onStaffRow = y => horiz && staff.rows.some(r => y >= r.start - 0.6 && y <= r.end + 0.6);
      const hookHits = new Uint8Array(maxD + 1);
      const clearHits = new Uint8Array(maxD + 1);
      const isStaffD = new Uint8Array(maxD + 1);
      for (let d = b0End; d <= maxD; d++) {
        let hh = 0, ch = 0;
        const yMidD = (a.y + b.y) / 2 - d * a.dir;
        const staffRow = onStaffRow(yMidD);
        isStaffD[d] = staffRow ? 1 : 0;
        for (let i = 0; i < 9; i++) {
          const dx = (0.14 * g) + (hookLen - 0.14 * g) * i / 8;
          const tH = isRight ? 1 - dx / span : dx / span;
          const xH = round(a.x + span * tH), yH = round(a.y + (b.y - a.y) * tH) - d * a.dir;
          if (yH >= 0 && yH < h && xH >= 0 && xH < w && ink[yH * w + xH]) hh++;
          if (!staffRow) {
            const tC = isRight ? 0.14 + 0.34 * i / 8 : 0.52 + 0.34 * i / 8;
            const xC = round(a.x + span * tC), yC = round(a.y + (b.y - a.y) * tC) - d * a.dir;
            if (yC >= 0 && yC < h && xC >= 0 && xC < w && ink[yC * w + xC]) ch++;
          }
        }
        hookHits[d] = hh;
        clearHits[d] = ch;
      }
      let hStart = -1;
      for (let d = Math.max(b0End + 1, Math.floor(0.52 * g)); d <= maxD + 1; d++) {
        const ok = d <= maxD && hookHits[d] >= 7 && (isStaffD[d] || clearHits[d] <= 1);
        if (ok) {
          if (hStart < 0) hStart = d;
        } else if (hStart >= 0) {
          const hEnd = d, hW = hEnd - hStart;
          let nonStaff = 0;
          for (let k = hStart; k < hEnd; k++) if (!isStaffD[k]) nonStaff++;
          if (hStart <= 1.20 * g && hW >= minH && hW <= maxH &&
              nonStaff >= Math.max(2, round(0.18 * g))) {
            // Require a white separation gap between primary beam and hook.
            let hasGap = false;
            for (let k = b0End; k < hStart; k++) if (!isStaffD[k] && hookHits[k] <= 3) { hasGap = true; break; }
            const hMid = (hStart + hEnd - 1) / 2;
            const yHookAtStem = tip.y - hMid * a.dir;
            const headClear = ev.heads.every(hd => Math.abs(hd.y - yHookAtStem) >= 1.25 * g);
            // Require ink right next to the stem (true attachment, not stray blob).
            let attached = 0;
            for (const f of [0.08, 0.18]) {
              const tA = isRight ? 1 - f * g / span : f * g / span;
              const xA = round(a.x + span * tA), yA = round(a.y + (b.y - a.y) * tA - hMid * a.dir);
              if (yA >= 0 && yA < h && xA >= 0 && xA < w && ink[yA * w + xA]) attached++;
            }
            if (hasGap && headClear && attached >= 1) return true;
          }
          hStart = -1;
        }
      }
      return false;
    };
    res.left = checkSide(false, leftEvent, a);
    res.right = checkSide(true, rightEvent, b);
    // If both sides trigger on the same single beam, require a real full double
    // beam rather than two partial hooks (avoids symmetric artifacts).
    if (res.left && res.right) return { left: false, right: false };
    return res;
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
        for (const sep of [0.68, 0.78, 0.88]) {
          let hits2 = 0;
          const dy2 = -dir * sep * g;
          if (Math.abs(delta) < 0.35 * span &&
              staff.rows.some(r => Math.abs((y1 + y2) / 2 + dy2 - r.y) < 0.22 * g)) continue;
          for (let i = 0; i < 17; i++) {
            const t = .10 + .80 * i / 16, x = round(x1 + span * t), y = round(y1 + delta * t + dy2);
            if (y < 1 || y >= h - 1) continue;
            const p = y * w + x, d = Math.max(1, Math.floor(minWidth * .38)) * w;
            if (ink[p] && ink[p - d] && ink[p + d]) hits2++;
          }
          if (hits2 >= 14) return 2;
        }
        return 1;
      }
    }
    return 0;
  }

  // A soft scan can fuse the two beams of a sixteenth with each other
  // or with a thin staff line. Measure repeated vertical cross-sections
  // between the two stems instead of relying solely on their tips.
  function doubleBeamAcrossStems(ink,w,h,staff,a,b,soft=false) {
    const g=staff.g, p=a.heads[0], q=b.heads[0], dir=p.dir;
    if (!dir || dir!==q.dir || p.type!=='quarter' || q.type!=='quarter' || g<7 ||
        a.heads.length!==1 || b.heads.length!==1) return false;
    const span=q.stemX-p.stemX;
    if (span<1.7*g || span>9*g || Math.abs(p.y-q.y)>3*g) return false;
    const lineWidth=staff.rows.reduce((n,r)=>n+r.end-r.start+1,0)/5;
    const minWidth=Math.max(2,round(.25*g),lineWidth+.45);
    const cols=[];
    let offStaff=0;
    for(let j=0;j<17;j++){
      const t=.09+.82*j/16, x=round(p.stemX+t*span), y=round(p.y+(q.y-p.y)*t);
      let start=-1, prev=-Infinity, supported=false;
      for(let k=round(g*1.7);k<=Math.ceil(g*5.6);k++){
        const yy=y+dir*k;
        if(yy>=0 && yy<h && ink[yy*w+x]){
          if(start<0) start=k;
          continue;
        }
        if(start<0) continue;
        const height=k-start, mid=(start+k-1)/2;
        start=-1;
        // A faint outer stroke must track both measured stem tips and
        // the inner beam at the same time. The final 15-column test applies.
        const aligned=soft && a.tip && b.tip && height>=Math.max(2,.16*g,lineWidth+.45) &&
          Math.abs(y+dir*mid-(a.tip.y*(1-t)+b.tip.y*t))<=.34*g &&
          mid-prev>=.65*g && mid-prev<=.92*g;
        if(height<minWidth && !aligned){
          // Count each sampled column at most once. A thin inner stroke
          // must be clear of all five lines, with both stem tips present.
          const betweenLines=g<=12 && a.tip && b.tip && height>=Math.max(2,lineWidth+.3) &&
            staff.rows.every(r=>Math.abs(r.y-y-dir*mid)>.22*g);
          if (!supported && betweenLines) { supported=true; offStaff++; }
          if (soft && (betweenLines || height>=(g<=12 ? Math.max(2,.17*g,lineWidth+.3) : Math.max(2,.12*g)))) prev=mid;
          continue;
        }
        const merged=height>=.99*g && height<=1.78*g;
        if((!soft && merged) || (mid-prev>=(soft ? .62 : .55)*g && mid-prev<=(soft ? .96 : 1.12)*g)){
          if(soft && a.tip && b.tip && Math.abs(y+dir*mid-(a.tip.y*(1-t)+b.tip.y*t))>.48*g){
            prev=mid;
            continue;
          }
          const center=merged && !soft ? mid : (mid+prev)/2;
          cols.push({t,y:y+dir*center});
          break;
        }
        prev=mid;
      }
    }
    // With two stem tips, the independent trajectory check above also
    // allows testing a faint inner beam on larger staves.
    if(!soft && cols.length<13 && (((a.tip || b.tip) && cols.length>=10) ||
        (g<=12 && cols.length>=6) ||
        (a.tip && b.tip && (cols.length>=(g<=12 ? 4 : 6) || offStaff>=12))))
      return doubleBeamAcrossStems(ink,w,h,staff,a,b,true);
    const required=soft ? 15 : 13;
    if(cols.length<required || cols[0].t>.20 || cols[cols.length-1].t<.8) return false;
    const first=cols[0], last=cols[cols.length-1];
    const delta=(last.y-first.y)/(last.t-first.t);
    const y=first.y-first.t*delta;
    if(Math.abs(delta)>.4*span) return false;
    if(Math.min((y-p.y)*dir,(y+delta-q.y)*dir)<2.1*g) return false;
    // Two detached parallel strokes higher on the page are not beams.
    if((!a.tip || Math.abs(a.tip.y-y)>g) && (!b.tip || Math.abs(b.tip.y-y-delta)>g)) return false;
    return cols.filter(c=>Math.abs(c.y-y-c.t*delta)<(soft ? .20 : .30)*g).length>=required;
  }

  function stemTip(ink, w, h, g, n) {
    if (!n.dir) return null;
    let longest = 0, best = null;
    for (let dx = -Math.ceil(0.13 * g); dx <= Math.ceil(0.13 * g); dx++) {
      const x = n.stemX + dx;
      let end = 0, blanks = 0;
      for (let d = round(0.33 * g); d <= 11.5 * g; d++) {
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
    return longest < 1.5 * g ? null : best;
  }

  // Find compact isolated blobs in the space to the right of a note. A dot
  // goes in the adjacent space if a staff line passes through the head.
  // A blurred augmentation dot can touch the staff line above or below.
  // Inspect the isolated core in the space, then check both sides beyond
  // the lines to rule out vertical strokes and adjacent noteheads.
  function mergedDot(ink,w,h,s,n,cy,limit) {
    const g=s.g;
    if (g<7 || n.type!=='quarter' || cy>n.y || cy<g || cy>=h-g ||
        !s.rows.some(r=>r.end-r.start+1>.16*g)) return false;
    const start=round(n.x+.72*g), end=Math.min(w-1,Math.floor(limit),round(n.x+2.55*g));
    const mid=round(cy), r=Math.max(1,round(.12*g));
    let a=-1;
    for(let x=start;x<=end;x++){
      if (ink[mid*w+x]) { if(a<0) a=x; continue; }
      if(a<0)continue;
      const left=a, width=x-a, center=(a+x-1)/2;
      a=-1;
      if(left<=start || width<.26*g || width>.72*g || center-n.x>2.12*g)continue;
      let supported=true;
      for(const dir of [-1,1]){
        const y=mid+dir*r;
        let core=0, fringe=0;
        for(let xx=left;xx<x;xx++){
          core+=ink[y*w+xx];
          fringe+=ink[round(cy+dir*.78*g)*w+xx];
        }
        if(core<.60*width || fringe>.20*width || ink[y*w+left-r] || ink[y*w+x+r-1])supported=false;
      }
      if(supported)return true;
    }
    return false;
  }

  function dotCount(ink, w, h, s, n, limit, marks) {
    const g = s.g;
    const line = (round((n.y - s.rows[0].y) * 2 / g) & 1) === 0;
    const spaces = line ? [n.y - 0.5 * g, n.y + 0.5 * g] : [n.y];
    let best = 0;
    for (const cy of spaces) {
      const first = Math.ceil(n.x + (n.type === 'whole' ? 0.9 : 0.69) * g);
      const last = Math.floor(Math.min(w - 2, n.x + 2.56 * g, limit));
      const top = round(cy - 0.315 * g), bottom = round(cy + 0.315 * g);
      if (top < 0 || bottom >= h || last <= first) continue;
      let dots = 0, previous = 0, left = -1;
      for (let x = first; x <= last + 1; x++) {
        let count = 0;
        if (x <= last) {
          for (let y = top; y <= bottom; y++) if (ink[y * w + x]) count++;
        }
        if (count) {
          if (left < 0) left = x;
        } else if (left >= 0) {
          // Isolate the vertically contiguous blob closest to cy so stray
          // disconnected pixels near the top/bottom border cannot inflate dy.
          let bestS = -1, bestE = -1, bestArea = 0, bestDist = Infinity;
          let runS = -1, runArea = 0;
          for (let y = top; y <= bottom + 1; y++) {
            let rowHits = 0;
            if (y <= bottom) {
              for (let xx = left; xx < x; xx++) if (ink[y * w + xx]) rowHits++;
            }
            if (rowHits) {
              if (runS < 0) { runS = y; runArea = 0; }
              runArea += rowHits;
            } else if (runS >= 0) {
              const runE = y - 1;
              const dist = Math.abs((runS + runE) / 2 - cy);
              if (runArea > bestArea || (runArea === bestArea && dist < bestDist)) {
                bestS = runS; bestE = runE; bestArea = runArea; bestDist = dist;
              }
              runS = -1;
            }
          }
          if (bestS >= 0) {
            // Recompute tight horizontal extent within [bestS .. bestE]
            let bx1 = x, bx2 = left - 1;
            for (let xx = left; xx < x; xx++) {
              for (let y = bestS; y <= bestE; y++) {
                if (ink[y * w + xx]) { if (xx < bx1) bx1 = xx; if (xx > bx2) bx2 = xx; break; }
              }
            }
            const dx = bx2 - bx1 + 1, dy = bestE - bestS + 1;
            const cx = (bx1 + bx2) / 2, area = bestArea;
            const minY = bestS, maxY = bestE;
            const soft = s.rows.some(r => r.end-r.start+1 > .20*g);
            const maxDot = soft ? .72*g : .53*g;
            // Reject the end of a slur, stem or flag sliced by the dot window.
            let connected=0;
            if (maxY===bottom || minY===top) {
              for (let xx=bx1;xx<=bx2;xx++) {
                if (minY===top && ink[(top-1)*w+xx] && ink[top*w+xx]) connected++;
                if (maxY===bottom && ink[(bottom+1)*w+xx] && ink[bottom*w+xx]) connected++;
              }
            }
            const connLimit = soft ? Math.max(2, .35*dx) : Math.max(2, .25*dx);
            let tall = false;
            if (connected >= 2 && cy >= g && cy < h - g) {
              let ext = 0;
              for (let xx = bx1; xx <= bx2; xx++) {
                ext += (ink[round(cy - 0.72 * g) * w + xx] || 0) + (ink[round(cy + 0.72 * g) * w + xx] || 0);
              }
              if (ext > 0.45 * dx) tall = true;
            }
            if (bx1 > first && dx >= g * 0.13 && dy >= g * 0.13 &&
                (soft ? connected <= connLimit : connected < connLimit) && !tall &&
                dx <= maxDot && dy <= maxDot && dx > dy * 0.55 && dy > dx * 0.55 &&
                area >= dx * dy * 0.44 && Math.abs((minY + maxY) / 2 - cy) < g * 0.18 &&
                (dots ? cx - previous > 0.35 * g && cx - previous < 0.92 * g : cx - n.x < (soft ? 2.14 : 1.66)*g)) {
              if (marks) marks.push({x:cx, y:(minY+maxY)/2});
              dots++;
              previous = cx;
            }
          }
          if (dots >= 2) break;
          left = -1;
        }
      }
      if(!dots && !best && mergedDot(ink,w,h,s,n,cy,limit)) dots=1;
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
    // A washed-out tip can terminate at a staff line. Retry a shorter
    // measured stem at plausible extensions before rejecting the flag.
    const lengths=height<2.35 || height>=5.5 ? [3,3.5,4,4.5] :
      height<2.8 ? [height,height+.6,height+1.1] : [height];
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
        distal<Math.max(2,g*.23) || visible<.87*g) continue;
      // An inward curl or one-pixel blur can make the outer edge of the
      // tail narrower than the shoulder. Only tolerate that when the arc
      // itself is well supported, with a clear gap from the stem.
      const arc=distal>=.45*g && middle>=.54*g && visible>=1.15*g;
      if(outer/distal < (arc ? Math.max(.64,inner/shoulder-.18) :
        Math.max(.71,inner/shoulder-.05))) continue;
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
    // Engraved flags (e.g. Emmentaler, Breitkopf) taper smoothly from the stem
    // into an attached shoulder (t in [0.15, 1.55]) that separates into an
    // outward-sweeping tail down to t <= 2.75. Slurs sweep inward without a
    // stem-attached shoulder, and dots lack both shoulder and tall tail.
    if (tip && height >= 2.35 && height < 5.2 && g >= 6) {
      const end = round(head.y + dir * g * height);
      const maxK = Math.floor(g * Math.min(2.75, height - 0.65));
      const c = round(g * 1.55), leftChk = round(0.45 * g);
      let attached = 0, shoulderMax = 0, shoulderEnd = -1, shoulderStart = Infinity;
      const tail = [];
      for (let k = Math.max(1, round(0.15 * g)); k <= maxK; k++) {
        const y = end - dir * k;
        if (y < 0 || y >= h) break;
        if (staff.rows.some(r => y >= r.start && y <= r.end)) continue;
        const base = y * w + x;
        // Skip rows where a horizontal stroke crosses the left side of the stem.
        if (ink[base - leftChk] && ink[base + round(0.55 * g)]) continue;
        // Find the continuous run attached to the stem (dx >= 0).
        let attRight = 0;
        for (let dx = 1; dx <= c; dx++) {
          if (ink[base + dx]) attRight = dx;
          else break;
        }
        // Find separated stroke to the right of the stem after at least 1 white px.
        let sepLeft = 0, sepRight = 0, sepHits = 0;
        for (let dx = attRight + 1; dx <= c; dx++) {
          if (ink[base + dx]) {
            if (!sepLeft) sepLeft = dx;
            sepRight = dx;
            sepHits++;
          } else if (sepLeft) break;
        }
        const t = k / g;
        if (t <= 1.55 && attRight >= Math.max(2, round(0.16 * g)) && attRight <= 0.95 * g && !sepLeft) {
          attached++;
          if (t < shoulderStart) shoulderStart = t;
          if (attRight > shoulderMax) { shoulderMax = attRight; shoulderEnd = k; }
        } else if (shoulderEnd >= 0 && k > shoulderEnd && sepLeft >= Math.max(2, round(0.20 * g)) &&
            sepRight >= 0.55 * g && sepRight <= 1.45 * g && sepHits <= 0.62 * g) {
          tail.push({ k, left: sepLeft / g, right: sepRight / g });
        }
      }
      if (attached >= Math.max(2, 0.22 * g) && shoulderMax >= 0.32 * g &&
          tail.length >= Math.max(3, 0.45 * g)) {
        const tailSpan = (tail[tail.length - 1].k - tail[0].k) / g;
        const maxRight = Math.max(...tail.map(p => p.right));
        const q = Math.max(1, Math.floor(tail.length / 3));
        const earlyLeft = tail.slice(0, q).reduce((s, p) => s + p.left, 0) / q;
        const lateLeft = tail.slice(-q).reduce((s, p) => s + p.left, 0) / q;
        const earlyRight = tail.slice(0, q).reduce((s, p) => s + p.right, 0) / q;
        if (tailSpan >= 0.55 && maxRight >= 0.68 &&
            lateLeft >= earlyLeft - 0.06 && maxRight >= earlyRight + 0.05) {
          return 1;
        }
      }
    }
    return 0;
  }

  // Dots on a chord can extend farther right and touch the adjoining
  // staff lines in a scan. Require two separate, aligned compact cores.
  function chordDot(ink,w,h,s,heads,limit) {
    const g=s.g, hits=[];
    for (const n of heads) {
      const line=(round((n.y-s.rows[0].y)*2/g)&1)===0;
      const y=round(n.y-(line ? .5 : 0)*g), r=Math.max(1,round(.08*g));
      if (y<g || y>=h-g) continue;
      const start=round(n.x+g), end=Math.min(w-1,Math.floor(limit),round(n.x+2.55*g));
      let left=-1;
      for(let x=start;x<=end;x++) {
        if (ink[y*w+x]) { if (left<0) left=x; continue; }
        if (left<0) continue;
        const a=left, width=x-a, cx=(a+x-1)/2;
        left=-1;
        if (a===start || width<.24*g || width>.62*g || cx-n.x>2.18*g) continue;
        let core=0, extension=0;
        for(const sign of [-1,1]) for(let i=a;i<x;i++) {
          core+=ink[(y+sign*r)*w+i];
          extension+=ink[(y+sign*round(.75*g))*w+i];
        }
        // A continuous barline or stem is not a column of separate dots.
        if (core<1.2*width || extension>1.25*width) continue;
        if (hits.some(p=>Math.abs(p.x-cx)<.21*g && Math.abs(p.y-y)>.7*g)) return true;
        hits.push({x:cx,y});
      }
    }
    return false;
  }

  // Thin printed half heads can have a lower template score than a solid
  // head at the same onset. Require ink on all four sides of an empty
  // center, a stem, and a separate compact augmentation dot. A tie or a
  // staff crossing a stem without the oval is insufficient.
  function dottedHead(ink,w,h,s,n,mask) {
    const {g}=s;
    const marks=[];
    if (dotCount(ink,w,h,s,n,s.x2,marks)!==1 || marks.length!==1 ||
        !stemTip(ink,w,h,g,n)) return false;
    const total=[0,0,0,0], filled=[0,0,0,0];
    for (const p of mask.rim) {
      const row=round(p/w), dx=p-row*w, dy=row-n.y;
      const bit=ink[p+n.x];
      if (Math.abs(dx)>.29*g) {
        const k=dx<0 ? 0 : 1;
        total[k]++; filled[k]+=bit;
      }
      if (Math.abs(dy)>.29*g) {
        const k=dy<0 ? 2 : 3;
        total[k]++; filled[k]+=bit;
      }
    }
    if (total.some((v,i)=>!v || filled[i] < .30*v)) return false;
    n.dot=marks[0];
    return true;
  }

  // Collect heads on one stem before cross-voice suppression. A separate
  // stem can point away from another voice at the same printed onset.
  // Do not concatenate simultaneous unequal durations in a single voice.
  function recoverDotted(accepted, hollow, g) {
    const groups=[], sustained=[];
    for (const n of hollow.sort((a,b)=>Number(a.crowded)-Number(b.crowded) || b.score-a.score)) {
      const group=groups.find(e=>Math.abs(e.x-n.x)<.36*g);
      if (!group) {
        if (!n.crowded) groups.push({x:n.x,heads:[n]});
        continue;
      }
      // A crowded hollow head needs independently confirmed heads above
      // and below it. It cannot create or extend a chord on its own.
      if (n.crowded && ![-1,1].every(sign=>group.heads.some(p=>
        !p.crowded && Math.abs(p.y-n.y-sign*g)<.16*g))) continue;
      const first=group.heads[0];
      if (n.dir===first.dir && Math.abs(n.stemX-first.stemX)<.2*g &&
          Math.abs(n.dot.x-first.dot.x)<.21*g &&
          group.heads.every(p=>Math.abs(p.y-n.y)>.9*g && Math.abs(p.dot.y-n.dot.y)>.67*g))
        group.heads.push(n);
    }
    for (const group of groups.sort((a,b)=>a.x-b.x)) {
      const heads=group.heads, first=heads[0];
      const strong=heads.length>1 || first.score>=.79;
      if (!strong) continue;
      const parallel=accepted.some(e=>{
        const p=e.heads[0];
        return p.type==='quarter' && p.dir===-first.dir &&
          (Math.abs(e.x-first.x)<.40*g || Math.abs(p.stemX-first.stemX)<.21*g) &&
          e.heads.every(a=>heads.every(b=>(b.y-a.y)*first.dir>.35*g));
      });
      const existing=accepted.findIndex(e=>e.heads[0].type==='half' &&
        Math.abs(e.x-first.x)<.4*g && Math.abs(e.heads[0].stemX-first.stemX)<.21*g);
      if (parallel) {
        if (existing>=0) accepted.splice(existing,1);
        heads.sort((a,b)=>b.y-a.y);
        for (const [i,n] of heads.entries())
          sustained.push({...n, dots:1, chord:i>0, beams:[], duration:3});
      } else if (existing>=0) {
        const event=accepted[existing];
        for (const n of heads) if (event.heads.every(p=>Math.abs(n.y-p.y)>.9*g)) event.heads.push(n);
      } else if (accepted.every(e=>Math.abs(e.x-first.x)>1.16*g)) {
        accepted.push(group);
      }
    }
    return sustained;
  }

  function advancedNotes(ink, grey, w, h, s, candidates, bars, hollow) {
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
    const sustained=recoverDotted(accepted,hollow,g);
    accepted.sort((a, b) => a.x - b.x);
    if (accepted.length && meterMark(ink, w, h, s, accepted[0])) accepted.shift();
    const cleanBars = bars.filter(x => !accepted.some(e => Math.abs(e.x - x) < g * 0.9));
    // Recover staggered second-interval chord heads sitting on the opposite
    // side of a shared stem (lower note left of down-stem, higher note right of up-stem).
    for (const [i, e] of accepted.entries()) {
      const h0 = e.heads[0];
      if (!h0.dir || h0.type !== 'quarter' || g < 7) continue;
      const stagX0 = round(h0.stemX - h0.dir * 0.55 * g);
      if (stagX0 < Math.ceil(g) || stagX0 >= w - Math.ceil(g)) continue;
      if (accepted.some((o, k) => k !== i && Math.abs(o.x - stagX0) < 0.88 * g)) continue;
      if (cleanBars.some(xb => Math.abs(xb - stagX0) < 0.45 * g)) continue;
      const added = [];
      for (const head of e.heads) {
        const pitch = round((s.rows[4].y - head.y) * 2 / g) - h0.dir;
        if (pitch < -6 || pitch > 14) continue;
        const y = s.rows[4].y - pitch * g / 2;
        if (y < 0.85 * g || y >= h - 0.85 * g) continue;
        if (e.heads.some(p => Math.abs(p.y - y) < 0.35 * g) ||
            added.some(p => Math.abs(p.y - y) < 0.35 * g)) continue;
        const m = masks(s, y, w, false);
        let bestX = -1, bestScore = 0;
        const rad = Math.max(1, round(0.14 * g));
        for (let dx = -rad; dx <= rad; dx++) {
          const cx = stagX0 + dx;
          const rim = density(ink, m.rim, cx);
          const center = density(ink, m.center, cx);
          if (rim < 0.78 || center < 0.84) continue;
          const outside = density(ink, m.outside, cx);
          if (outside > 0.44) continue;
          const sc = 0.5 * rim + 0.2 * center + 0.3 * (1 - outside);
          if (sc > bestScore) { bestScore = sc; bestX = cx; }
        }
        if (bestX < 0 || bestScore < 0.79) continue;
        // Reject a neighboring independent note that has its own stem on the far side.
        const farX = bestX - h0.dir * round(0.55 * g);
        let farHits = 0;
        for (let k = round(0.5 * g); k <= round(2.2 * g); k++) {
          const py = round(y) + h0.dir * k;
          if (py >= 0 && py < h && (ink[py * w + farX] || ink[py * w + farX - 1] || ink[py * w + farX + 1])) farHits++;
        }
        if (farHits > 1.3 * g) continue;
        const idx = (s.clef === 'G' ? 30 : 18) + pitch;
        added.push({
          x: bestX, y, step: names[idx % 7], octave: Math.floor(idx / 7),
          type: 'quarter', duration: lengths.quarter, score: bestScore,
          dir: h0.dir, stemX: h0.stemX, clutter: false, faint: false
        });
      }
      if (added.length) e.heads.push(...added);
    }
    for (const [i, e] of accepted.entries()) {
      e.heads.sort((a, b) => b.y - a.y);
      const head = e.heads[0];
      e.tip = head.type === 'quarter' ? stemTip(ink, w, h, g,
        head.dir < 0 ? e.heads[e.heads.length - 1] : head) : null;
      const next = accepted[i + 1];
      const limit = next ? next.x - 0.72 * g : s.x2;
      e.dots = Math.max(...e.heads.map(n => dotCount(ink, w, h, s, n, limit)));
      if (!e.dots && e.heads.length > 1 && chordDot(ink,w,h,s,e.heads,limit)) e.dots=1;
      const prev = accepted[i - 1];
      e.left = 0;
      e.skipRight = 0;
      e.hook16 = false;
      if (prev && !cleanBars.some(x => prev.x < x && x < e.x)) {
        e.left = beamCount(ink, grey, w, g, prev.tip, e.tip, s);
        if (e.left<2 && doubleBeamAcrossStems(ink,w,h,s,prev,e)) e.left=2;
        if (!e.left) e.left=bridgeBeam(ink,w,h,s,prev,e);
        if (e.left === 1 && prev.tip && e.tip) {
          const hk = partialBeamlet(ink, w, h, g, prev.tip, e.tip, s, prev, e);
          if (hk.left) prev.hook16 = true;
          if (hk.right) e.hook16 = true;
        }
        // Handle bariolage/two-voice beaming where an opposite-stem note sits
        // between two same-stem beamed notes sharing a continuous beam.
        if (!e.left && head.dir && prev.heads[0].dir === -head.dir && i >= 2) {
          const prev2 = accepted[i - 2];
          if (prev2 && prev2.heads[0].dir === head.dir &&
              !cleanBars.some(x => prev2.x < x && x < e.x)) {
            const b2 = beamCount(ink, grey, w, g, prev2.tip, e.tip, s);
            if (b2) { e.left = b2; prev2.skipRight = Math.max(prev2.skipRight, b2); }
          }
        }
      }
    }
    const notes = [];
    for (const [i, e] of accepted.entries()) {
      const right = Math.max(accepted[i + 1] ? accepted[i + 1].left : 0, e.skipRight || 0);
      const depth = Math.max(e.left, right);
      const flagDepth = depth ? 0 : flagsOnStem(ink, w, h, s,
        e.heads[0].dir < 0 ? e.heads[e.heads.length - 1] : e.heads[0], e.tip);
      if (e.heads[0].faint && !depth && (!flagDepth || (g>12 && (!e.tip || e.dots)))) continue;
      const beams = Array.from({ length: depth }, (_, k) =>
        e.left > k ? (right > k ? 'continue' : 'end') : 'begin');
      for (const [j, n] of e.heads.entries()) {
        if (depth || flagDepth) n.type = (depth === 1 && e.hook16) ? '16th' : ((depth || flagDepth) === 1 ? 'eighth' : '16th');
        n.chord = j > 0;
        n.dots = e.dots;
        n.beams = j ? [] : beams;
        n.duration = durationOf(n);
        notes.push(n);
      }
    }
    return { notes, bars: cleanBars, sustained };
  }

  // Check the three ledger strokes nearest the staff. An isolated
  // stem can belong to a fingering, a beam or a different staff.
  function ledgers(ink, w, x, s, below=false) {
    const { g, rows } = s;
    const radius = round(.71 * g);
    for (let k = 1; k <= 3; k++) {
      const y = below ? rows[4].y + k * g : rows[0].y - k * g;
      let support = 0;
      for (let j = round(y - .16 * g); j <= round(y + .16 * g); j++) {
        let hits = 0;
        for (let i = -radius; i <= radius; i++) hits += ink[j * w + x + i];
        support = Math.max(support, hits);
      }
      if (support < .78 * (2 * radius + 1)) return false;
    }
    return true;
  }

  // Two stacked meter digits can look like the heads of a chord, especially
  // when the right stroke of a 4 resembles a stem. Only consider an isolated
  // mark at the beginning of a staff, never a fixed-width crop of the header.
  function meterMark(ink, w, h, staff, event) {
    const { g, rows, x1, x2 } = staff;
    const { x, heads } = event;
    if (g < 7 || x > x1 + 13*g || rows[0].y < g || rows[4].y >= h-g ||
        heads.some(n => n.y < rows[0].y + .25*g || n.y > rows[4].y - .25*g)) return false;
    const spaces = [];
    for (let j = 0; j < 4; j++) {
      const top = rows[j].end + 1, bottom = rows[j+1].start - 1;
      if (bottom - top + 1 < 0.55*g) return false;
      spaces.push({ top, bottom });
    }
    function occupied(px) {
      let hits = 0;
      for (const { top, bottom } of spaces) {
        for (let y = top; y <= bottom; y++) hits += ink[y*w+px];
      }
      return hits >= .13*g;
    }
    // Bridge hairline breaks and hollow centers, requiring clear outer margins.
    const margin = Math.ceil(.24*g);
    function edge(sign) {
      let empty = 0, seen = false;
      for (let i = 0; i <= 2*g; i++) {
        const px = x + sign*i;
        if (px < x1 || px > x2) return null;
        if (occupied(px)) { seen = true; empty = 0; }
        else if (seen && ++empty >= margin) return px - sign*margin;
      }
      return null;
    }
    const left = edge(-1), right = edge(1);
    if (left == null || right == null || right-left < 1.1*g || right-left > 2.2*g ||
        Math.abs((right+left)/2-x) > .48*g) return false;
    for (const sign of [-1,1]) {
      const anchor = sign < 0 ? rows[0].y : rows[4].y;
      let beyond = 0;
      for (let i = Math.ceil(.20*g); i <= .80*g; i++) {
        const base = round(anchor + sign*i)*w;
        for (let px = left; px <= right; px++) {
          if (ink[base+px]) { beyond++; break; }
        }
      }
      if (beyond > .14*g) return false; // Stem, beam or outlying head.
    }
    // Common-time C (and cut-time) sits in the middle two spaces (lines 2-4):
    // spaces 0 and 3 are empty, the left spine is unbroken across spaces 1-2,
    // and the lower-right side below line 3 opens cleanly (strongly asymmetric
    // left-to-right, unlike symmetric whole notes).
    if (heads.every(hd => hd.type === 'whole' && Math.abs(hd.y - rows[2].y) <= 0.85 * g)) {
      const boxW = right - left + 1;
      const leftEnd = left + Math.max(2, round(0.42 * boxW));
      const rightStart = right - Math.max(2, round(0.42 * boxW));
      let outerInk = 0, outerTot = 0;
      for (const sp of [spaces[0], spaces[3]]) {
        for (let y = sp.top; y <= sp.bottom; y++) {
          for (let px = left; px <= right; px++) { outerInk += ink[y * w + px]; outerTot++; }
        }
      }
      let leftSpine = 0, midRows = 0, leftInk2 = 0, rightInk2 = 0, gapEmpty = 0, gapRows = 0;
      const gapEnd = Math.min(spaces[2].bottom, rows[2].end + Math.max(2, round(0.28 * g)));
      for (let y = spaces[1].top; y <= spaces[2].bottom; y++) {
        if (rows.some(r => y >= r.start && y <= r.end)) continue;
        midRows++;
        let lHits = 0, rHits = 0;
        for (let px = left; px <= leftEnd; px++) lHits += ink[y * w + px];
        for (let px = rightStart; px <= right; px++) rHits += ink[y * w + px];
        if (lHits) leftSpine++;
        if (y >= spaces[2].top) {
          leftInk2 += lHits;
          rightInk2 += rHits;
          if (y <= gapEnd) {
            gapRows++;
            if (!rHits) gapEmpty++;
          }
        }
      }
      if (outerTot && outerInk < 0.14 * outerTot && midRows >= g &&
          leftSpine >= 0.82 * midRows && leftInk2 >= 1.5 * g &&
          rightInk2 < 0.52 * leftInk2 && gapRows >= 2 && gapEmpty >= gapRows - 1) {
        return true;
      }
    }
    // Broad strokes must occupy all four spaces. A single stem or the
    // empty interval inside a chord cannot account for one of the digits.
    for (const { top, bottom } of spaces) {
      let hits = 0, filled = 0;
      for (let y = top; y <= bottom; y++) {
        let count = 0;
        for (let px = left; px <= right; px++) count += ink[y*w+px];
        if (count) filled++;
        hits += count;
      }
      const height = bottom - top + 1;
      if (filled < .67*height || hits < .34*g*height) return false;
    }
    // Four whole notes stacked in consecutive spaces have the same
    // outline in each gap. Keep them even if only some rims were read.
    let changed = 0;
    for (const t of [.3, .5, .7]) {
      const offsets = spaces.map(({top,bottom}) => round(top + t*(bottom-top))*w);
      for (let px = left; px <= right; px++) {
        const value = ink[offsets[0]+px];
        if (offsets.some(offset => ink[offset+px] !== value)) changed++;
      }
    }
    return changed > .45*(right-left+1);
  }

  function hasLedger(ink, w, h, x, s, lineOffset) {
    const { g, rows } = s;
    const y = lineOffset > 0 ? rows[0].y - lineOffset * g : rows[4].y - lineOffset * g;
    if (y < 1 || y >= h - 1) return false;
    const radius = round(0.68 * g);
    let support = 0;
    for (let j = Math.max(0, round(y - 0.18 * g)); j <= Math.min(h - 1, round(y + 0.18 * g)); j++) {
      let hits = 0;
      for (let i = -radius; i <= radius; i++) hits += ink[j * w + x + i] || 0;
      support = Math.max(support, hits);
    }
    return support >= 0.62 * (2 * radius + 1);
  }

  function scanStaff(ink, grey, w, h, s, clef, advanced, shear) {
    const { g, rows, x1, x2 } = s;
    const found = [], hollow = [], bars = barlines(ink, w, s);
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
    const above=covered(rows[0].y-extension,rows[0].y-0.25*g);
    const below=covered(rows[4].y+0.25*g,rows[4].y+extension);
    // The clef's lower curl can be separated by a narrow gap in a light scan.
    const clefSeen = above>.72 && (below>.72 || (advanced && above>.9 && below>.42)) &&
      covered(rows[0].y,rows[4].y)>.88;
    // A bass clef spans lines 1-4 (open below) without protruding past line 1.
    const bassClef = !clefSeen && clef === 'F' && above < 0.25 && below < 0.25 &&
      covered(rows[0].y, rows[3].y) > 0.78;
    if (clefSeen || bassClef) first = Math.max(first, round(x1 + (bassClef ? 3.1 : 3.4) * g));
    const last = Math.min(w - Math.ceil(g * 1.1) - 1, round(x2 - 0.68 * g));
    // Blurring broadens the staff lines and can break the thinner stems.
    const thickness = rows.reduce((sum, r) => sum + r.end - r.start + 1, 0) / 5;
    const maxMiss = clamp(1.5 * thickness, 0.20 * g, 0.39 * g);
    for (let pitch = advanced && g>=8 ? -8 : -6; pitch <= (advanced ? 17 : 14); pitch++) {
      const y = rows[4].y - pitch * g / 2;
      if (y < 0.85 * g || y >= h - 0.85 * g) continue;
      const fine = advanced && g<=12 && thickness<.23*g;
      const up = stemColumns(ink, w, h, y, g, x1, x2, -1, maxMiss, fine, shear);
      const down = stemColumns(ink, w, h, y, g, x1, x2, 1, maxMiss, fine, shear);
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
        const clefGuard = clefSeen || bassClef ? right : round(x1 + 1.8 * g);
        // A faint stem requires aligned remnants near the head and farther
        // away. Horizontal staff lines cannot contribute to either count.
        // advancedNotes still requires a matching flag or beam.
        if (!stem && advanced && g>12 && x>clefGuard &&
            density(ink,normal.center,x)>=.95 && density(ink,normal.rim,x)>=.88) {
          const side=round(.33*g);
          for(let r=Math.ceil(.43*g);r<=Math.floor(.66*g);r++) {
            if(Math.abs(r-.54*g)>=offset) continue;
            for(const sign of [-1,1]) {
              const col=x-sign*r;
              if (col<side || col+side>=w) continue;
              let near=0,far=0;
              for(let d=round(.56*g);d<=round(3.05*g);d++) {
                const row=round(y)+sign*d;
                if (row<0 || row>=h) break;
                const j=row*w+col;
                if(!ink[j] || (ink[j-side] && ink[j+side])) continue;
                if(d>1.65*g) far++; else near++;
              }
              if(near>=.25*g && far>=.25*g && near+far>=.80*g) {
                stem=3; dir=sign; stemX=col; offset=Math.abs(r-.54*g);
                break;
              }
            }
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
        // pixels inside an enclosed dark rim remain clearly paper-bright.
        if (solid && rim >= 0.65 && mask.core.length && mask.rim.length &&
            (!advanced || !bars.some(xb => Math.abs(xb - x) < 0.65 * g)) &&
            mask.rimQ.every(q => !q.length || density(ink, q, x) >= 0.52)) {
          const gRim = greyStat(grey, mask.rim, x, 0.30);
          const gCore = greyStat(grey, mask.core, x, 0.65);
          const gOut = greyStat(grey, mask.outside, x);
          const span = gOut - gRim;
          if (span > 20 && gCore - gRim > Math.max(22, 0.36 * span) &&
              gCore > gOut - 0.58 * span) {
            solid = false;
            hollowScore = Math.max(hollowScore, clamp((gCore - gRim) / span, 0, 1));
          }
        }
        if (pitch > 14 && (!solid || stem !== 1 || dir !== 1 || !ledgers(ink, w, x, s) ||
            found.some(n => n.y > y + .25 * g && n.y < y + .75 * g && Math.abs(n.x - x) < .6 * g))) continue;
        if (solid && rim < 0.63) continue;
        if (stem >= 2 && (!solid || rim < 0.88 || center < 0.95 || outside > 0.18 || x <= clefGuard)) continue;
        const index = (clef === 'G' ? 30 : 18) + pitch; // E4 or G2 on the bottom line
        if (advanced && stem===1 && g>=8 && center<.18 && rim>=.53 &&
            (outside<.27 || (outside<.30 && rim>=.76 && center<.05)) &&
            !bars.some(b=>Math.abs(b-stemX)<.24*g)) {
          const score=.5*rim+.2*(1-center)+.3*(1-outside);
          const n={x,y,dir,stemX,score,type:'half',step:names[index%7],octave:Math.floor(index/7)};
          if (score>=.70 && (pitch>=-6 || ledgers(ink,w,x,s,true)) &&
              dottedHead(ink,w,h,s,n,mask)) hollow.push({...n,crowded:outside>=.27});
        }
        if (pitch < -6) continue;
        if (!stem && advanced && bars.some(bar => Math.abs(x-bar)<.65*g)) continue;
        if (!solid && (pitch <= -2 || pitch >= 10) && rim < 0.67) continue;
        // Dynamic letters (e.g. italic "p") or tempo metronome glyphs above a
        // staff can mimic hollow heads, but lack a ledger line.
        if (advanced && !solid && ((pitch >= 10 && !hasLedger(ink, w, h, x, s, 1)) ||
            (pitch <= -2 && !hasLedger(ink, w, h, x, s, -1)))) continue;
        const score = 0.5 * rim + 0.2 * (solid ? center : hollowScore) + 0.3 * (1 - outside);
        if (score < (solid ? 0.74 : 0.67)) continue;
        // A slur or tie can enter the head's clear zone. Only relax that
        // test for an unmistakable solid oval outside the clef region.
        const slur = solid && score >= 0.83 && center > 0.9 && outside < 0.30 && x > right;
        const clutter = !slur && (outside > (stem ? 0.20 : 0.12) || verticalClutter(ink, w, x, y, s));
        if (clutter && !advanced) continue;
        const type = solid ? 'quarter' : stem ? 'half' : 'whole';
        // Thick double/repeat barlines span the full staff height and can fill
        // stacked solid head masks with vertical clutter right on the barline.
        if (advanced && type==='quarter' && clutter && bars.some(xb=>Math.abs(xb-x)<.45*g)) continue;
        // A stroke running exactly from the top to the bottom line can be
        // a barline or the edge of a stacked time signature. A hollow head
        // in the staff interior needs a stem that really ends at that head.
        // A piano barline can extend into the next staff. At a crossing
        // with a staff line or tie, require an actual hollow oval rim.
        if (advanced && type==='half' && bars.some(xb=>Math.abs(xb-x)<.45*g)) continue;
        if (advanced && type==='half' && rim<.65 &&
            bars.some(xb=>Math.abs(xb-stemX)<.28*g)) continue;
        if (advanced && type==='half' && pitch>0 && pitch<8 &&
            bars.some(xb=>Math.abs(xb-stemX)<.24*g)) {
          const opposite=round(y-dir*.36*g);
          const reach=round(y-dir*.60*g);
          let beyond=0;
          for (let j=Math.min(opposite,reach); j<=Math.max(opposite,reach); j++) {
            if (ink[j*w+stemX-1] || ink[j*w+stemX] || ink[j*w+stemX+1]) beyond++;
          }
          // A shared chord stem can pass several hollow heads and continue
          // past the outside line. Retain it for the chord grouping step.
          let continues=false;
          for (const pad of [.30,.40,.50]) {
            const yEdge=round(dir>0 ? rows[4].y+pad*g : rows[0].y-pad*g);
            if (ink[yEdge*w+stemX-1] || ink[yEdge*w+stemX] || ink[yEdge*w+stemX+1]) continues=true;
          }
          if (!continues && beyond>.18*g && (score<.76 || (clefSeen && x<x1+7*g))) continue;
        }
        // Open time-signature glyphs (C, 3/8, 3/4, 6/8) immediately after a
        // clef can form hollow arcs, but lack the vertical stem of a half note.
        if (advanced && type==='half' && x<x1+7.2*g &&
            y>=rows[0].y-0.5*g && y<=rows[4].y+0.5*g && score<.86 &&
            !stemTip(ink,w,h,g,{stemX,dir,y})) continue;
        found.push({ x, y, step: names[index % 7], octave: Math.floor(index / 7),
          type, duration: lengths[type], score, dir, stemX, clutter, faint: stem===3 });
      }
    }
    // One melody only. Non-maximum suppression also merges nearby scans of
    // the same head, including scans on neighboring staff positions.
    // Prefer complete stems where the head evidence is comparable.
    found.sort((a,b) => b.score-a.score + (g>12 ? .035*(Number(a.faint)-Number(b.faint)) : 0));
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
    if (advanced) return advancedNotes(ink, grey, w, h, { ...s, clef }, heads, bars, hollow);
    const notes = [];
    for (const n of heads) {
      if (!notes.some(p => Math.abs(p.x - n.x) < g * 1.16)) notes.push(n);
    }
    notes.sort((a, b) => a.x - b.x);
    return { notes, bars: bars.filter(x => !notes.some(n => Math.abs(n.x - x) < g * 0.9)) };
  }

  function toMusicXML(notes, options) {
    const { beats, beatType, clef, fifths, capacity } = settings(options);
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
    const attrs = '<attributes><divisions>' + divisions + '</divisions><key><fifths>' + fifths + '</fifths></key>' +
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
          const signature = keyAlter(n.step, fifths);
          const alter = n.alter ?? (n.accidental === 'natural' ? 0 : signature);
          body = '<pitch><step>' + n.step + '</step>' + (alter ? '<alter>' + alter + '</alter>' : '') +
            '<octave>' + n.octave + '</octave></pitch>';
          if (alter !== (alters.get(key) ?? signature) || (alter === 0 && n.accidental === 'natural')) {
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

  // A treble-clef hint only. Look for upright stems and hollow bowls at
  // successive signature positions. Ignore incomplete or ambiguous groups.
  // A review hint only. Search for the ordered flat signs of a treble
  // signature. Neither the score nor the selected key is modified here.
  function suggestFlats(ink,w,h,s,clef) {
    const {g,rows,x1,x2}=s;
    if (clef!=='G' || g<8 || rows.length!==5) return 0;
    const pitches=[2,.5,2.5,1,3,1.5,3.5];
    const at=(x,y)=>x>=0 && x<w && y>=0 && y<h && ink[y*w+x];
    const onLine=y=>rows.some(r=>y>=r.start-.04*g && y<=r.end+.04*g);
    // Require a thin isolated stem above a right-facing hollow bowl.
    // Ignore staff intersections; stems that pass below the bowl and
    // filled noteheads are strong negative evidence.
    function glyph(x,cy) {
      const fuzz=Math.max(1,Math.round(.07*g));
      function dark(l,r,y) {
        for(let i=Math.round(l*g);i<=Math.round(r*g);i++) if(at(x+i,y)) return true;
        return false;
      }
      let height=0, hits=0, free=0, top=0, bottom=0, left=0;
      let bowl=0, base=0, outside=0, hole=0, shape=0;
      for(let y=Math.round(cy-2.60*g);y<=cy+1.10*g;y++) {
        if(onLine(y)) continue;
        const d=(y-cy)/g;
        const stem=at(x,y) || at(x-fuzz,y) || at(x+fuzz,y);
        if(d< -2.30 && stem) top++;
        if(d> .80 && stem) bottom++;
        if(d>=-1.68 && d<=-.30) {
          height++;
          if(stem) hits++;
          if(d<-.81 && stem && !dark(-.50,-.27,y) && !dark(.28,.51,y)) free++;
        }
        if(d<-.68 || d>.61) continue;
        shape++;
        if(dark(-.49,-.27,y)) left++;
        if(dark(.48,.92,y) && d<=.15) bowl++;
        if(dark(.12,.55,y) && d>=.13) base++;
        if(dark(.93,.99,y)) outside++;
        if(d>=-.32 && d<=.26 && !at(x+Math.round(g*.28),y)) hole++;
      }
      if(height<.66*g || hits<.76*height || free<.27*g || top>.15*g ||
          bottom>.18*g || left>.22*g || shape<.62*g || bowl<.21*g || base<.07*g) return 0;
      if(hits>=.82*height && free>=.32*g && top<=.12*g && bottom<=.14*g &&
          left<=.18*g && outside<=.23*g && shape>=.68*g &&
          bowl>=.27*g && base>=.1*g && hole>=.07*g) return 2;
      return 1;
    }
    let last=0,count=0;
    for(const pitch of pitches){
      const cy=rows[0].y+pitch*g;
      const start=last?last+.83*g:x1+2.4*g;
      const end=Math.min(x2-g,last?last+1.94*g:x1+7*g);
      let found=0,partial=false;
      for(let x=Math.ceil(start);x<=end;x++){
        const quality=glyph(x,cy);
        if(quality===2){found=x;break;}
        if(quality===1)partial=true;
      }
      // An ambiguous next sign could change the key. Prefer no hint over
      // presenting a shorter signature as a confident count.
      if(!found && partial)return 0;
      if(!found)break;
      count++;
      last=found;
    }
    return count>=2?count:0;
  }

  // A review hint only. Search for the ordered sharp signs of a treble
  // key signature (F#, C#, G#, D#, A#, E#, B#). Never modifies the score.
  function suggestSharps(ink, w, h, s, clef) {
    const { g, rows, x1, x2 } = s;
    if (clef !== 'G' || g < 8 || rows.length !== 5) return 0;
    const pitches = [0, 1.5, -0.5, 1, 2.5, 0.5, 2];
    const at = (x, y) => x >= 0 && x < w && y >= 0 && y < h && ink[y * w + x];
    const onLine = y => rows.some(r => y >= r.start - 0.05 * g && y <= r.end + 0.05 * g);
    function glyph(x, cy) {
      const fuzz = Math.max(1, round(0.08 * g));
      let best = 0;
      for (const sep of [0.16, 0.21, 0.26]) {
        const dx = Math.max(2, round(sep * g));
        const leg = (cx, y) => {
          for (let d = -fuzz; d <= fuzz; d++) if (at(cx + d, y)) return true;
          return false;
        };
        let total = 0, lHits = 0, rHits = 0, top = 0, bot = 0;
        let holeTot = 0, holeWhite = 0, barTop = 0, barBot = 0, sideOut = 0, sideTot = 0;
        const barW = Math.max(2, round(0.38 * g));
        for (let y = round(cy - 1.85 * g); y <= round(cy + 1.85 * g); y++) {
          if (onLine(y)) continue;
          const d = (y - cy) / g;
          const hasL = leg(x - dx, y), hasR = leg(x + dx, y);
          if (d < -1.55 && (hasL || hasR)) top++;
          if (d > 1.55 && (hasL || hasR)) bot++;
          if (d >= -1.05 && d <= 1.05) {
            total++;
            if (hasL) lHits++;
            if (hasR) rHits++;
            sideTot++;
            if (at(x - round(0.68 * g), y) || at(x + round(0.68 * g), y)) sideOut++;
          }
          if (d >= -0.26 && d <= 0.26) {
            holeTot++;
            if (!at(x, y)) holeWhite++;
          }
          if (d >= -0.62 && d <= -0.14) {
            let span = 0;
            for (let i = -barW; i <= barW; i++) if (at(x + i, y)) span++;
            if (span >= 1.35 * barW) barTop++;
          }
          if (d >= 0.14 && d <= 0.62) {
            let span = 0;
            for (let i = -barW; i <= barW; i++) if (at(x + i, y)) span++;
            if (span >= 1.35 * barW) barBot++;
          }
        }
        if (total < 1.0 * g || lHits < 0.68 * total || rHits < 0.68 * total) continue;
        if (top > 0.20 * g || bot > 0.20 * g) continue;
        if (holeTot && holeWhite < 0.35 * holeTot) continue;
        if (barTop < 1 || barBot < 1 || barTop + barBot < Math.max(2, 0.24 * g)) continue;
        if (sideOut > 0.44 * sideTot) continue;
        const strong = lHits >= 0.76 * total && rHits >= 0.76 * total &&
          top <= 0.12 * g && bot <= 0.12 * g &&
          (!holeTot || holeWhite >= 0.50 * holeTot) &&
          barTop >= 1 && barBot >= 1 && barTop + barBot >= Math.max(3, 0.30 * g) &&
          sideOut <= 0.32 * sideTot;
        best = Math.max(best, strong ? 2 : 1);
        if (best === 2) break;
      }
      return best;
    }
    let last = 0, count = 0;
    for (const pitch of pitches) {
      const cy = rows[0].y + pitch * g;
      const start = last ? last + 0.80 * g : x1 + 2.4 * g;
      const end = Math.min(x2 - g, last ? last + 1.95 * g : x1 + 6.8 * g);
      let found = 0, partial = false;
      for (let x = Math.ceil(start); x <= end; x++) {
        const quality = glyph(x, cy);
        if (quality === 2) { found = x; break; }
        if (quality === 1) partial = true;
      }
      if (!found && partial) return 0;
      if (!found) break;
      count++;
      last = found;
    }
    return count >= 2 ? count : 0;
  }

  function recognize(image, options) {
    const opts = settings(options);
    const advanced = !!options && options.advanced === true;
    const bitmap = binarize(image);
    const { width: w, height: h } = image;
    let { ink, grey, slope, cos = 1 } = straighten(bitmap, w, h);
    let rows = findStaves(ink, w, h);
    if (!rows.length) {
      const retry = straighten(bitmap, w, h, true);
      if (retry) {
        ({ ink, grey, slope, cos } = retry);
        rows = findStaves(ink, w, h);
      }
    }
    if (!rows.length) throw translatedError('没有找到五条等距谱线。请裁去大块空白、摆正图片，并保证线间距至少 6 像素。');
    const warnings = advanced ? [
      '进阶识谱尝试读取独立符尾、符梁、附点与同一时值的和弦。请核对音高和时值。',
      '独立符尾、休止符、升降记号、连音、多声部和跨谱表记号可能漏读或误读。复杂谱请导入 MusicXML。'
    ] : [
      '当前使用基础识谱，支持单旋律的全、二分和四分音符。要读八分音符，请开启进阶识谱后重新识别。',
      '休止符、升降记号、附点、连音、符尾、和弦和多声部可能被漏读或误读。复杂谱请导入 MusicXML。'
    ];
    const notes = [], staves = [], totals = [], sustained = [];
    let sustainedGroup=0;
    for (const [staff, raw] of rows.entries()) {
      const aligned = alignStaff(ink, grey, w, h, raw);
      const s = aligned.staff;
      const lines = s.rows.map(r => h/2 + (r.y + aligned.offset - h/2) / cos);
      const dx = (lines[2] - h / 2) * slope * cos;
      const pageX = x => round(w/2 + cos * (x - w/2 - dx));
      // Keep physical bar lengths separate from fallback meter-based splits.
      const barLengths = [];
      const flats = advanced ? suggestFlats(aligned.ink,w,aligned.ink.length/w,s,opts.clef) : 0;
      const sharps = advanced && !flats ? suggestSharps(aligned.ink,w,aligned.ink.length/w,s,opts.clef) : 0;
      staves.push({ x1: pageX(s.x1), x2: pageX(s.x2), lines, gap: s.g, slope: slope + aligned.slope, barLengths, flats, sharps });
      const shear = advanced && slope && cos === 1 && s.g >= 8
        ? py => round((py + aligned.offset - h/2) * slope) : null;
      const scan = shift => scanStaff(aligned.ink, aligned.grey, w, aligned.ink.length / w, s, opts.clef, advanced, shift);
      const result = scan(shear);
      // Recheck only rows where the predicted path actually rescued a stem.
      // Preserve the isolated sustain part and mark uncertain main-voice heads.
      if (shear && shear.used && (rows.length >= 7 || options?.densePage) && result.notes.length) {
        const control = scan(null).notes;
        for (const n of result.notes) {
          if (!control.some(p => p.y === n.y && Math.abs(p.x - n.x) <= .5*s.g))
            n.review = 'missing';
        }
      }
      function pageNote(n,measure) {
        const { step, octave, type, duration } = n;
        const y = n.y + aligned.offset + (n.x - w / 2) * aligned.slope;
        return { x: round(w/2 + cos * (n.x - w/2 - (y - h/2) * slope)),
          y: round(h/2 + cos * (y - h/2 + (n.x - w/2) * slope)),
          step, octave, type, duration, staff, measure,
          ...(n.review ? { review: n.review } : {}),
          ...(opts.fifths ? { alter: keyAlter(step, opts.fifths) } : {}),
          ...(advanced ? { chord: n.chord, dots: n.dots, beams: n.beams } : {}) };
      }
      // Group numbers are local to the isolated candidates. Their timing
      // relative to the main voice is deliberately not inferred.
      for (const n of result.sustained || []) {
        if (!n.chord) sustainedGroup++;
        sustained.push(pageNote(n,sustainedGroup));
      }
      if (!result.notes.length) warnings.push('第 ' + (staff + 1) + ' 行未识别出音符。');
      let previous = null;
      for (const n of result.notes) {
        if (!n.chord) {
          const boundary = !previous || result.bars.some(x => x > previous.x && x < n.x);
          if (boundary) barLengths.push(0);
          barLengths[barLengths.length-1] += n.duration;
          if (boundary || totals[totals.length - 1] >= opts.capacity) totals.push(0);
          totals[totals.length - 1] += n.duration;
        }
        notes.push(pageNote(n,totals.length));
        previous = n;
      }
    }
    if (!notes.length) throw translatedError('找到谱线，但未识别出清晰的音符。请尝试放大裁剪或导入 MusicXML。');
    if (rows.length > 1) warnings.push('各行按同一旋律从上到下依次读取。请勿将钢琴双谱表当作单旋律。');
    if (rows.some(s => s.g < 9)) warnings.push('谱线间距较小，空心符头容易误识别，请检查时值。');
    const unmatched = totals.flatMap((n, i) => n !== opts.capacity ? [i + 1] : []);
    if (unmatched.length) warnings.push('第 ' + unmatched.slice(0, 12).join('、') +
      (unmatched.length > 12 ? ' 等' : '') + ' 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。');
    return { xml: toMusicXML(notes, opts), warnings:warnings.map(localize), notes, staves,
      ...(sustained.length ? {sustained} : {}) };
  }

  // Inform the reader only. Totals alone cannot distinguish 3/4 from 6/8
  // (or 2/2 from 4/4), and we never silently override a confirmed setting.
  function suggestions(staves, options) {
    const {fifths,capacity} = settings(options);
    const hints = {};
    const flats = staves[0]?.flats, sharps = staves[0]?.sharps;
    if (flats >= 2 && !sharps && !fifths && staves.every(s=>!s.flats || s.flats===flats)) hints.fifths=-flats;
    else if (sharps >= 2 && !flats && !fifths && staves.every(s=>!s.sharps || s.sharps===sharps)) hints.fifths=sharps;
    const bars = staves.flatMap(s=>s.barLengths?.length>1 ? s.barLengths : []);
    if (bars.length>=3) {
      for (const [length,meter] of [[4.5,'9/8'],[1.5,'3/8'],[5,'5/4']]) {
        if (length !== capacity && bars.filter(n=>n===length).length >= .75*bars.length)
          hints.meter=meter;
      }
    }
    return hints;
  }

  // The page reader has measured and rectified these strips. Read the
  // original ink at this geometry without drawing any missing staff lines.
  function readStrip(image, g, clef, sourceGap) {
    const {width:w,height:h}=image;
    const contrast=sourceGap<5 ? (g===10 ? .72 : g===13 ? .67 : .78) :
      (g===10 ? .65 : g===13 ? .56 : .71);
    const {ink,grey}=binarize(image,contrast);
    const rows=[-2,-1,0,1,2].map(k=>{
      const y=h/2+k*g;
      return {y,start:y-1,end:y+1};
    });
    return scanStaff(ink,grey,w,h,{rows,g,x1:0,x2:w-1},clef,true,null);
  }

  return { recognize, toMusicXML, durationOf, keyAlter, suggestions, suggestFlats, suggestSharps, readStrip };
});
