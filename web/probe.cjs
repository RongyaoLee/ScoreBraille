/* Recover multiple consecutive single-voice systems from a page. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./enhance.js'), require('./probe-omr.cjs'), require('./engine-i18n.js'));
  } else root.ScoreMultiScan = factory(root.ScoreEnhance, root.StaffOMR, root.EngineI18n);
})(typeof globalThis === 'undefined' ? this : globalThis, function (selector, omr, locale) {
  'use strict';
  const round = Math.round;
  const tr = s => locale ? locale.text(s) : s;

  // Look for narrow horizontal dark ridges with lighter pixels on BOTH
  // sides. A broad shadow or a straight page boundary gets few votes.
  // Sampling columns limits the search cost even on a full phone photo.
  function bands(image) {
    return locate(image, []);
  }

  function locate(image, rejected, probe = 0) {
    const { width: w, height: h, data } = image;
    if (h < 64 || h < 0.10 * w || h * w > 6000000) return [];
    const stride = Math.max(1, Math.ceil(w / 78));
    const radius = probe || Math.min(9, Math.max(2, round(w / 225)));
    const cols = [];
    const at = j => data[j] + data[j + 1] * 2 + data[j + 2];
    for (let x = Math.floor(stride / 2); x < w; x += stride) {
      const column = new Uint8Array(h);
      for (let y = 0, i = 4 * x; y < h; y++, i += 4 * w) {
        const lum = x > 0 && x < w - 1 && data[i + 3] === 255 && data[i - 1] === 255 && data[i + 7] === 255
          ? (at(i - 4) + at(i) + at(i + 4)) / 12 : at(i) / 4;
        column[y] = 255 - (255 - lum) * data[i + 3] / 255;
      }
      const points = [];
      for (let y = radius; y < h - radius; y++) {
        const change = Math.min(column[y - radius], column[y + radius]) - column[y];
        if (change > 2 && column[y] <= column[y - 1] && column[y] <= column[y + 1]) points.push(y);
      }
      cols.push({ x, points });
    }
    const votes = new Uint16Array(h), groups = new Array(2 * h);
    // Perspective changes the angle of each system. Score each matched
    // five-line group independently instead of selecting one page slope.
    function project(d) {
      votes.fill(0);
      for (const col of cols) {
        const delta = round((col.x - w / 2) * d / w);
        for (const y of col.points) {
          const index = y - delta;
          if (index >= 0 && index < h) votes[index]++;
        }
      }
      const slope = d / w;
      const peaks = [];
      for (let y = 1; y < h - 1; y++) {
        if (votes[y] < 0.17 * cols.length || votes[y] < votes[y - 1] || votes[y] < votes[y + 1]) continue;
        const last = peaks[peaks.length - 1];
        if (last && y - last.y < 3) {
          if (votes[y] > last.v) { last.y = y; last.v = votes[y]; }
        } else peaks.push({ y, v: votes[y] });
      }
      for (let i = 0; i + 4 < peaks.length; i++) {
        for (let j = i + 4; j < peaks.length && j <= i + 6; j++) {
          const g = (peaks[j].y - peaks[i].y) / 4;
          if (g < (probe ? 3.5 : 3.8) || g > Math.min(160, w / 9)) continue;
          let weight = peaks[i].v + peaks[j].v;
          let p = i + 1;
          const tolerance = Math.max(1.4, 0.15 * g);
          for (let k = 1; k <= 3; k++) {
            const target = peaks[i].y + k * g;
            while (p < j && peaks[p].y < target - tolerance) p++;
            if (p >= j || peaks[p].y > target + tolerance) { weight = 0; break; }
            weight += peaks[p++].v;
          }
          // Keep one candidate per half pixel, bounding memory even if
          // dense text produces many coincidental alignments.
          const key = peaks[i].y + peaks[j].y;
          if (weight > 1.08 * cols.length && (!groups[key] || weight > groups[key].weight))
            groups[key] = { mid: key / 2, gap: g, slope, weight };
        }
      }
    }
    project(0);
    const step = Math.max(1, Math.ceil(w / 1200));
    for (let d = step; d <= Math.ceil(0.055 * w); d += step) { project(d); project(-d); }
    function distinct() {
      const result = [];
      for (const s of groups.filter(Boolean).sort((a, b) => b.weight - a.weight || a.gap - b.gap)) {
        if (result.length > 48) break;
        if (!result.some(b => Math.abs(s.mid - b.mid) < 2.8 * (s.gap + b.gap))) result.push(s);
      }
      return result;
    }
    let result = distinct();
    if (step > 1) {
      const fine = new Set();
      for (const row of result) {
        const d = round(row.slope * w);
        for (let i = 1; i < step; i++) { fine.add(d - i); fine.add(d + i); }
      }
      for (const d of fine) project(d);
      result = distinct();
    }
    return result.filter(s => {
      if (continuous(image, s)) return true;
      if (s.weight > 2 * cols.length) rejected.push(s);
      return false;
    }).sort((a, b) => a.mid - b.mid);
  }

  // Five rows of small print can produce the same peaks. Require a
  // horizontal run of three or more actual strokes in the source pixels.
  function continuous({ width, height, data }, { mid, gap, slope }) {
    const step = Math.max(1, Math.floor(gap / 7));
    const pad = Math.max(1, round(0.12 * gap)), side = Math.ceil(0.36 * gap);
    const lum = p => 255 - (255 - (data[p] + 2 * data[p + 1] + data[p + 2]) / 4) * data[p + 3] / 255;
    // Check the neighbours before cropping. A strip cut from woven cloth
    // or ruled paper can look like an isolated staff once its edges vanish.
    const extra = [0, 0, 0, 0];
    const distances = [-4, -3, 3, 4];
    const stride = Math.max(1, Math.floor(width / 100));
    for (let x = 0; x < width; x += stride) {
      const y = mid + round((x - width / 2) * slope);
      for (let j = 0; j < distances.length; j++) {
        const cy = round(y + distances[j] * gap);
        if (cy < side || cy >= height - side) continue;
        const p = (cy * width + x) * 4;
        const paper = Math.min(lum(p - side * width * 4), lum(p + side * width * 4));
        for (let dy = -pad; dy <= pad; dy++) {
          if (lum(p + dy * width * 4) < paper - 6) { extra[j]++; break; }
        }
      }
    }
    const [outerTop, top, bottom, outerBottom] = extra.map(n => n * stride > 0.55 * width);
    if ((outerTop && top) || (top && bottom) || (bottom && outerBottom)) return false;
    let run = 0;
    for (let x = 0; x < width; x += step) {
      let strokes = 0;
      const y = mid + round((x - width / 2) * slope);
      for (let line = -2; line <= 2; line++) {
        const cy = round(y + line * gap);
        if (cy < side || cy >= height - side) continue;
        const p = (cy * width + x) * 4;
        const paper = Math.min(lum(p - side * width * 4), lum(p + side * width * 4));
        for (let dy = -pad; dy <= pad; dy++) {
          if (lum(p + dy * width * 4) < paper - 2) { strokes++; break; }
        }
        if (strokes >= 3) break;
      }
      run = strokes >= 3 ? run + step : 0;
      if (run > 1.5 * gap) return true;
    }
    return false;
  }

  // Column-wise paper estimation keeps a horizontal light gradient from
  // overpowering weak ink. Only apply this to visibly faded systems.
  function level(data, width, height) {
    const whites = new Uint8Array(width), histogram = new Uint32Array(256);
    const luminance = i => 255 - (255 - (data[i] + data[i + 1] * 2 + data[i + 2]) / 4) * data[i + 3] / 255;
    for (let x = 0; x < width; x++) {
      histogram.fill(0);
      for (let y = 0; y < height; y++) histogram[round(luminance((y * width + x) * 4))]++;
      let v = 255, count = 0;
      while (v > 0 && (count += histogram[v]) < height * 0.32) v--;
      whites[x] = v;
    }
    histogram.fill(0);
    for (let i = 0; i < width * height; i++) histogram[Math.max(0, round(whites[i % width] - luminance(i * 4)))]++;
    let dark = 255, count = 0;
    while (dark > 0 && (count += histogram[dark]) < width * height * 0.011) dark--;
    if (dark > 80 || dark < 3) return false;
    const gain = Math.min(16, 182 / dark);
    for (let i = 0; i < width * height; i++) {
      const p = i * 4;
      data[p] = data[p + 1] = data[p + 2] = 250 - (whites[i % width] - luminance(p)) * gain;
      data[p + 3] = 255;
    }
    return true;
  }

  function strip(src, start, end, slope) {
    const { width, height } = src;
    const data = new Uint8ClampedArray(width * (end - start) * 4);
    const to = new Uint32Array(data.buffer);
    const from = new Uint32Array(src.data.buffer, src.data.byteOffset, width * height);
    const offsets = Int32Array.from({ length: width }, (_, x) => round((x - width / 2) * slope) * width);
    for (let y = start, i = 0; y < end; y++) {
      for (let x = 0; x < width; x++, i++) {
        const at = y * width + x + offsets[x];
        to[i] = at < 0 || at >= from.length ? 0xffffffff : from[at];
      }
    }
    return { data, width, height: end - start };
  }

  // Express each candidate in the original photograph's coordinate frame.
  function recover(scan, idx, width, offset = 0, slope = 0) {
    const scale = scan.image.width / width;
    const s = scan.result.staves[idx];
    const transform = x => (x + 0.5) / scale - 0.5;
    const staff = { gap: s.gap / scale, slope: s.slope + slope, barLengths: s.barLengths, flats: s.flats,
      x1: round(transform(s.x1)), x2: round(transform(s.x2)),
      lines: s.lines.map(y => transform(y) + offset) };
    const sourceNotes = scan.result.notes.filter(n => n.staff === idx);
    const remap = n => {
      const x = round(transform(n.x));
      return { ...n, x, y: round(transform(n.y) + offset + (x - width / 2) * slope) };
    };
    const notes = sourceNotes.map(remap);
    const sustained = (scan.result.sustained || []).filter(n=>n.staff===idx).map(remap);
    return { staff, notes, sustained, scan, scale, offset, slope, sourceNotes };
  }

  function merit(candidate) {
    if (!candidate || !candidate.notes.length) return -1;
    const { notes, staff } = candidate;
    const span = (notes[notes.length - 1].x - notes[0].x) / (staff.x2 - staff.x1);
    let crowding = 0;
    for (let i = 1; i < notes.length; i++) {
      if (!notes[i].chord && notes[i].x - notes[i - 1].x < 1.6 * staff.gap) crowding++;
    }
    return span + 0.12 * Math.log1p(notes.length) - 0.3 * crowding;
  }

  // Keep the preview at camera resolution. Never retain a page's worth
  // of magnified crop buffers when the selector chose to upscale.
  function compact(candidate) {
    const { scan, scale } = candidate;
    if (scan.used === 'original') { scan.image = null; return; }
    if (scale === 1) return;
    const { width: w, height: h, data } = scan.image;
    const source = new Uint32Array(data.buffer, data.byteOffset, w * h);
    const width = round(w / scale), height = round(h / scale);
    const pixels = new Uint32Array(width * height);
    for (let y = 0; y < height; y++) {
      const row = Math.floor((y + 0.5) * scale) * w;
      for (let x = 0; x < width; x++) pixels[width * y + x] = source[row + Math.floor((x + 0.5) * scale)];
    }
    scan.image = { width, height, data: new Uint8ClampedArray(pixels.buffer) };
    candidate.scale = 1;
  }

  function renderPreview(image, rows) {
    if (!rows.some(r => r.scan.used === 'enhanced')) return image;
    const { width, height } = image;
    const data = image.data.slice();
    const target = new Uint32Array(data.buffer);
    for (const [index, row] of rows.entries()) {
      if (row.scan.used !== 'enhanced') continue;
      const source = row.scan.image;
      const pixels = new Uint32Array(source.data.buffer, source.data.byteOffset, source.width * source.height);
      const { offset, slope, scale } = row;
      const start = index ? round((rows[index - 1].staff.lines[2] + row.staff.lines[2]) / 2) : 0;
      const stop = index + 1 < rows.length ? round((row.staff.lines[2] + rows[index + 1].staff.lines[2]) / 2) : height;
      for (let x = 0; x < width; x++) {
        const shift = round((x - width / 2) * slope);
        const sx = Math.floor((x + 0.5) * scale);
        for (let y = start; y < stop; y++) {
          const sy = Math.floor((y - shift - offset + 0.5) * scale);
          if (sy >= 0 && sy < source.height) target[y * width + x] = pixels[sy * source.width + sx];
        }
      }
    }
    return { data, width, height };
  }

  function merge(image, rows, options, disagreement) {
    const notes = [], totals = [], staves = [], sustained = [], warnings = new Set();
    let group=0;
    const capacity = (+options.beats || 4) * 4 / (+options.beatType || 4);
    let quality = 'normal';
    for (const [staff, row] of rows.entries()) {
      const scan = row.scan;
      if (scan.quality !== 'normal') quality = scan.quality;
      disagreement ||= scan.disagreement;
      staves.push(row.staff);
      for (const n of row.sustained || []) {
        if (!n.chord) group++;
        sustained.push({...n,staff,measure:group});
      }
      // Retain fixed limitations and recompute all row and bar references.
      for (const warning of scan.result.warnings) {
        if (locale && locale.isMeterWarning(warning)) continue;
        if (/^第\s*\d+\s*行未识别|^No notes.*(?:row|line|staff)|^Line \d+/i.test(warning)) continue;
        warnings.add(warning);
      }
      if (!row.notes.length) warnings.add(tr('第 ' + (staff + 1) + ' 行未识别出音符。'));
      let last;
      for (const n of row.notes) {
        if (last !== n.measure) { totals.push(0); last = n.measure; }
        if (!n.chord) totals[totals.length - 1] += n.duration;
        notes.push({ ...n, staff, measure: totals.length });
      }
    }
    if (rows.length > 1) warnings.add(tr('各行按同一旋律从上到下依次读取。请勿将钢琴双谱表当作单旋律。'));
    const mismatch = totals.flatMap((n, i) => n !== capacity ? [i + 1] : []);
    if (mismatch.length) warnings.add(tr('第 ' + mismatch.slice(0, 12).join('、') +
      (mismatch.length > 12 ? ' 等' : '') + ' 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。'));
    const preview = renderPreview(image, rows);
    return { result: { notes, staves, ...(sustained.length ? {sustained} : {}), warnings: Array.from(warnings), xml: omr.toMusicXML(notes, options) },
      image: preview, used: preview === image ? 'original' : 'enhanced', quality, disagreement,
      multi: true, rows: rows.length };
  }

  // Locate the middle line in narrow strips on the left and right
  // of the page centre. Require five contrasting ridges in each strip.
  // A bent staff can be one space away from a page-wide projection.
  function refineEmpty({width:w,height:h,data},mid,g,slope) {
    if (g<4.7 || g>18 || mid<5*g || mid>h-5*g) return mid;
    const size=Math.ceil(5*g), side=round(.48*g);
    const offsets=[];
    for (let k=-3;k<=3;k++) {
      const cx=round((.5+k*.044)*w);
      const profile=new Float64Array(2*size+1);
      for (let j=-12;j<=12;j++) {
        const x=cx+round(j*w*.0016);
        const y0=round(mid+(x-w/2)*slope)-size;
        if(y0<0 || y0+2*size>=h) return mid;
        for (let d=0,i=(y0*w+x)*4;d<=2*size;d++,i+=w*4)
          profile[d]+=(255-((data[i]+2*data[i+1]+data[i+2])>>2))*data[i+3]/(255*25);
      }
      let score=0, best;
      for(let dy=-round(g*1.55);dy<=round(g*1.55);dy++) {
        let contrast=0, min=255;
        for(let line=-2;line<=2;line++) {
          const m=size+dy+round(line*g);
          const v=Math.max(profile[m-1],profile[m],profile[m+1])-
            (profile[m-side]+profile[m+side])/2;
          contrast+=v;
          min=Math.min(min,v);
        }
        if(min<18) continue;
        const value=contrast+2*min-6*Math.abs(dy);
        if(value>score) { score=value; best=dy; }
      }
      if (best!==undefined) offsets.push([k,best]);
    }
    if (offsets.length<4 || !offsets.some(t=>t[0]<0) || !offsets.some(t=>t[0]>0)) return mid;
    // A crease can also change the local slope. Use a median of pairwise
    // slopes so a single dark bar or ledger line cannot tilt this fit.
    const median=list=>list.sort((a,b)=>a-b)[Math.floor(list.length/2)];
    const slopes=[];
    for(const [x,y] of offsets) for(const [u,v] of offsets)
      if (u>x) slopes.push((v-y)/(u-x));
    const tilt=median(slopes);
    const shifts=offsets.map(([x,y])=>y-tilt*x);
    const shift=median(shifts);
    if(Math.abs(shift)<.42*g || Math.abs(shift)>1.55*g ||
        shifts.filter(s=>Math.abs(s-shift)<.45*g).length<4) return mid;
    return mid+round(shift);
  }

  // A one-pixel shift during deskewing can interrupt a thin stave. Only
  // retry physically confirmed empty slots. Never infer pitches from spacing.
  function retryStrip(image,locations,i,options) {
    const {width:w,height:h}=image;
    const {mid,gap:g,slope}=locations[i];
    const start=Math.max(0,round(mid-7*g),i?round((locations[i-1].mid+mid)/2):0);
    const end=Math.min(h,round(mid+7*g),i+1<locations.length?round((mid+locations[i+1].mid)/2):h);
    if (end-start<32) return;
    const readings=[];
    for (const delta of [-.35,.35,-.75,.75]) {
      const tilt=slope+delta*g/w;
      const crop=strip(image,start,end,tilt);
      const leveled=level(crop.data,w,crop.height);
      let scan;
      try { scan=selector.recognize(crop,{...options,densePage:true}); }
      catch (_) { continue; }
      if (scan.result.staves.length!==1 || scan.result.notes.length<4) continue;
      if (leveled) { scan.used='enhanced'; scan.quality='low-contrast'; }
      const row=recover(scan,0,w,start,tilt);
      if (Math.abs(row.staff.lines[2]-mid)>.45*g || Math.abs(row.staff.gap-g)>.12*g ||
          row.sustained.length || merit(row)<.55) continue;
      for (const other of readings) {
        // No borrowing from a neighbouring part, no merging different scans.
        const used=new Set(), paired=new Set();
        for (const n of row.notes) {
          const j=other.notes.findIndex((p,k)=>!used.has(k) && n.step===p.step &&
            n.octave===p.octave && (n.alter||0)===(p.alter||0) && n.type===p.type &&
            (n.dots||0)===(p.dots||0) && !!n.chord===!!p.chord &&
            Math.abs(n.x-p.x)<.7*g && Math.abs(n.y-p.y)<.55*g);
          if (j>=0) { used.add(j); paired.add(n); }
        }
        if (used.size<.8*Math.max(row.notes.length,other.notes.length)) continue;
        const choice=other.notes.length<row.notes.length ||
          (other.notes.length===row.notes.length && merit(other)>merit(row)) ? other : row;
        // Keep only the intersection. Never break a chord by removing
        // a disputed base or one of its other heads.
        const supported=choice.notes.filter((n,j)=>choice===row ? paired.has(n) : used.has(j));
        if (supported.length<4 || (supported.length!==choice.notes.length && choice.notes.some(n=>n.chord))) continue;
        choice.notes=supported;
        choice.staff.retried=true;
        for (const n of choice.notes) n.review ||= 'rescan';
        compact(choice);
        return choice;
      }
      readings.push(row);
    }
  }

  // A faint or locally bent staff can fail the page-wide peak test.
  // Track the actual ridges in overlapping windows. At least four have
  // to agree locally and each of the five must be visible somewhere.
  function traceLines(image, staff) {
    const {data,width:w,height:h}=image;
    const g=staff.gap, mid=staff.lines[2], tilt=staff.slope||0;
    const count=Math.min(36,Math.max(10,round(w/(8*g))));
    const stride=w/count, radius=Math.ceil(4*g);
    const ink=(x,y)=>{
      if(x<0||x>=w||y<0||y>=h) return 0;
      const p=(y*w+x)*4;
      return (255-(data[p]+2*data[p+1]+data[p+2])*.25)*data[p+3]/255;
    };
    const points=[], windows=[], seen=[0,0,0,0,0];
    for(let i=0;i<count;i++) {
      const cx=(i+.5)*stride, hist=new Float64Array(2*radius+1);
      const a=Math.max(0,round(cx-stride*.62)), b=Math.min(w,round(cx+stride*.62));
      for(let x=a;x<b;x++){
        const top=round(mid+(x-w/2)*tilt)-radius;
        for(let p=0;p<hist.length;p++) hist[p]+=ink(x,top+p)/(b-a);
      }
      const fits=[];
      for(let d=-Math.floor(1.3*g);d<=1.3*g;d++){
        const weights=[];
        let sum=0,offset=0;
        for(let k=-2;k<=2;k++) {
          const v=radius+d+k*g, y=round(v);
          const bg=(hist[round(v-.48*g)]+hist[round(v+.48*g)])/2;
          let mass=0, moment=0, peak=0;
          for(let p=y-1;p<=y+1;p++){
            const value=Math.max(0,hist[p]-bg);
            mass+=value; moment+=value*(p-v); peak=Math.max(peak,value);
          }
          weights.push(peak);
          if (peak>20) {sum+=peak;offset+=peak*moment/mass;}
        }
        const support=weights.filter(v=>v>20).length;
        const score=sum-12*Math.abs(d)-34*(5-support)-32*Math.abs(offset/sum);
        if (support>=4 && score>0) fits.push({x:cx,dy:d+offset/sum,weights,score});
      }
      windows.push(fits.sort((a,b)=>b.score-a.score));
    }
    // One faint outer line can displace a four-line fit by a whole
    // space. Use the strongest shared five-line alignment for the row.
    let best=0, shift=0;
    for(let d=-Math.ceil(g);d<=g;d++) {
      let score=0;
      for(const fits of windows) {
        const f=fits.find(v=>Math.abs(v.dy-d)<.45*g);
        if(f)score+=f.score+2*Math.min(...f.weights)-8*Math.abs(f.dy-d);
      }
      if(score>best){best=score;shift=d;}
    }
    for (const fits of windows) {
      const fit=fits.find(v=>Math.abs(v.dy-shift)<.45*g);
      if (fit) {
        for(let k=0;k<5;k++) if (fit.weights[k]>20) seen[k]++;
        points.push(fit);
      }
    }
    if(points.length<.44*count || Math.min(...seen)<2) return;
    const center=new Float32Array(w), valid=new Uint8Array(w);
    for(let x=0,i=0;x<w;x++) {
      while(i+1<points.length && points[i+1].x<x) i++;
      const a=points[i], b=points[i+1]||a;
      const t=Math.max(0,Math.min(1,(x-a.x)/(b.x-a.x||1)));
      center[x]=mid+(x-w/2)*tilt+a.dy+(b.dy-a.dy)*t;
      if(Math.min(Math.abs(x-a.x),Math.abs(x-b.x))<1.3*stride) valid[x]=1;
    }
    // Check for a sixth ruling outside the fit. Long narrow strokes
    // provide better evidence than fragments of ledgers or noteheads.
    function longest(k) {
      let best=0, run=0;
      const r=Math.max(2,round(.42*g));
      for(let x=0;x<w;x++){
        const y=round(center[x]+k*g);
        const peak=Math.max(ink(x,y-1),ink(x,y),ink(x,y+1));
        const bg=Math.max(ink(x,y-r),ink(x,y+r));
        run=peak>bg+23?run+1:0;
        best=Math.max(best,run);
      }
      return best;
    }
    for(const k of [-2,2]) {
      const edge=longest(k);
      if(edge<2*g || (edge<Math.min(.16*w,8*g) && longest(-1.5*k)>1.15*edge))return;
    }
    return {center,valid,ink};
  }

  // Check separate horizontal slices of the original oval and two
  // lengths of a terminating stem. A bar line continues past the head.
  function printedHead(ink,x,cy,g,dir) {
    const y=round(cy);
    if(g<5) {
      let core=0,wide=0;
      for(let k=-1;k<=1;k++) {
        const d=ink(x,y+k)-(ink(x-4,y+k)+ink(x+4,y+k))/2;
        if(d>20)core++;
        if(Math.min(ink(x-1,y+k),ink(x+1,y+k))>
          Math.max(ink(x-4,y+k),ink(x+4,y+k))+10)wide++;
      }
      if(core<2 || (wide<1 && core<3))return false;
      // At a spacing of four pixels the stem can fall between sample
      // columns. Test a pair of adjacent pixels against the background.
      for(let r=1;r<=3;r++){
        let inked=0,far=0,beyond=0;
        const u=x-dir*r;
        for(let v=-6;v<=11;v++){
          if(Math.abs(v)<3)continue;
          const py=y+dir*v;
          const d=Math.max(ink(u,py),ink(u-dir,py))-(ink(u+2*dir,py)+ink(u-3*dir,py))/2;
          if(d<15)continue;
          if(v<0)beyond++;else if(v<7)inked++;else far++;
        }
        if(inked>=2 && far>=2 && beyond<3)return true;
      }
      return false;
    }
    const a=round(.2*g), b=round(.88*g), side=round(.37*g);
    let head=0;
    for(let d=-round(.34*g);d<=round(.34*g);d++) {
      const inner=Math.min(ink(x-a,y+d),ink(x+a,y+d));
      if(inner>Math.max(ink(x-b,y+d),ink(x+b,y+d))+20)head++;
    }
    if(head<.35*g)return false;
    // Measure the oval again in source pixels. Reject a stem attached
    // to a neighbouring pitch even when the three raster passes agree.
    let mass=0,moment=0;
    for(let v=y-round(.85*g);v<=y+round(.85*g);v++) {
      const val=Math.max(0,(ink(x-a,v)+ink(x+a,v)+ink(x,v))/3-
        (ink(x-b,v)+ink(x+b,v))/2);
      mass+=val;
      moment+=val*(v-cy);
    }
    if (!mass || Math.abs(moment)>.21*g*mass) return false;
    for(let r=round(.4*g);r<=round(.7*g);r++){
      const u=x-dir*r;
      let near=0,far=0,beyond=0;
      for(let d=-round(1.7*g);d<=round(2.55*g);d++){
        if(Math.abs(d)<.62*g)continue;
        const v=y+dir*d;
        if(ink(u,v)<Math.max(ink(u-side,v),ink(u+side,v))+14)continue;
        if(d<0)beyond++;else if(d<1.53*g)near++;else far++;
      }
      if(near>=.32*g && far>=.29*g && near+far>=.88*g && beyond<.45*g)return true;
    }
    return false;
  }

  // In a tiny scan an unresolved flag or beam often looks like a
  // quarter. Veto lateral ink around the tip relative to the same row.
  function bareTip(ink,x,y,g,dir) {
    const stem=x-dir*round(.54*g);
    let previous=0;
    for(let d=round(1.9*g);d<=round(4.1*g);d++){
      const v=y+d*dir;
      const bg=[-12,-9,-6,6,9,12].map(dx=>ink(stem+dx,v)).sort((a,b)=>a-b)[2];
      let peak=0;
      for(const side of [-1,1]) {
        const at=j=>ink(stem+j*side,v);
        peak=Math.max(peak,at(2)+at(3)+at(4)-3*bg);
      }
      if(peak>335 || (peak>104 && previous>104))return false;
      previous=peak;
    }
    return true;
  }

  // A low-resolution dot can be too small for the duration reader.
  // Do not turn its residual ink into a confident undotted quarter.
  function possibleDot(ink,x,y,g,onLine) {
    const row=round(y-(onLine ? .5*g : 0));
    for(let a=x+round(.9*g);a<=x+round(1.55*g);a++){
      for(let b=row-1;b<=row+1;b++){
        const bg=[-3,-2,2,3].map(t=>ink(a+t,b)).sort((p,q)=>p-q)[1];
        if(ink(a,b)-bg>37)return true;
      }
    }
    return false;
  }

  // Check source pixels before a binary threshold has filled the oval.
  // A weak depression vetoes an uncertain quarter. Strong support also
  // requires a dark rim on both sides and ink above and below the hole.
  function opening(ink,x,y) {
    let peak=0,dip=0,closed=false;
    for(let r=y-1;r<=y+1;r++){
      const left=Math.max(ink(x-1,r),ink(x-2,r));
      const right=Math.max(ink(x+1,r),ink(x+2,r));
      const centre=ink(x,r);
      const v=(left+right)/2-centre;
      peak=Math.max(peak,v);dip+=v;
      const above=Math.max(ink(x,r-1),ink(x,r-2));
      const below=Math.max(ink(x,r+1),ink(x,r+2));
      if(Math.min(left,right)>centre+70 && Math.min(above,below)>centre+44)closed=true;
    }
    if(peak<=42 || dip<=30)return 0;
    return closed && dip>70 ? 2 : 1;
  }

  // A grey speck can be part of the staff or a stroke running through
  // the dot window. Subtract the local ruling and check for a small
  // island with a clear interval either side.
  function dotSpot(ink,x,y,g,onLine) {
    const cy=y-(onLine ? .5*g : 0);
    const row=round(cy);
    const residual=(a,b)=>{
      const bg=[-4,-3,-2,2,3,4].map(dx=>ink(a+dx,b)).sort((a,b)=>a-b)[2];
      return ink(a,b)-bg;
    };
    for(let a=x+round(.9*g);a<=x+round(1.55*g);a++){
      for(let b=row-1;b<=row+1;b++){
        if(Math.abs(b-cy)>.30*g || residual(a,b)<48)continue;
        const joined=(u,v)=>residual(a+u,b+v)>32 && residual(a+2*u,b+2*v)>32;
        if(!joined(0,-1) && !joined(0,1) && !joined(1,0) && !joined(-1,0))return true;
      }
    }
    return false;
  }

  // Sample between two stems in original pixels. Two dark ridges
  // separated by a valley can be a pair of merged sixteenth beams.
  // Veto the eighth reading without inventing a new duration.
  function splitBeam(notes,j,scale,height,center,ink,g) {
    const p=notes[j], q=notes[j+(p.beams[0]==='begin'?1:-1)];
    if(!q?.beams?.length || q.dir!==p.dir)return false;
    const x0=(p.stemX+.5)/scale-.5, x1=(q.stemX+.5)/scale-.5;
    const l=round(Math.min(x0,x1)), r=round(Math.max(x0,x1));
    if(!(r-l>=1.7*g && r-l<=8*g))return false;
    const band=[];
    for(let d=round(1.7*g);d<=round(4.7*g);d++) {
      let sum=0;
      for(let x=l+1;x<r;x++) {
        const y=round(center[x]+(p.y-height/2+(x-x0)*(q.y-p.y)/(x1-x0))/scale+d*p.dir);
        sum+=ink(x,y)-(ink(l-4,y)+ink(r+4,y))*.5;
      }
      band.push(sum/(r-l-1));
    }
    return band.some((v,i)=>v>73 && band.some((u,j)=>j-i>=2 && j-i<=5 &&
      u>73 && Math.min(...band.slice(i+1,j))<.5*Math.min(v,u)));
  }

  function readVacant(image,rows,i,options) {
    const s=rows[i].staff, g=s.gap, mid=s.lines[2], w=image.width;
    if (g<3.5 || g>16 || w/g>500 || w<20*g) return;
    const top=i?(rows[i-1].staff.lines[2]+mid)/2:0;
    const bottom=i+1<rows.length?(rows[i+1].staff.lines[2]+mid)/2:image.height;
    if(Math.min(mid-top,bottom-mid)<3*g)return;
    const fit=traceLines(image,s);
    if(!fit)return;
    const {center,valid,ink}=fit;
    // Only empty rows in dense scores can reach the second profile.
    // Keep both attempts on the same measured staff, without borrowing
    // pitches or durations from neighbouring parts.
    const same=(p,n,dx,dy)=>p.step===n.step && p.octave===n.octave &&
      p.type===n.type && p.dots===n.dots && p.dir===n.dir &&
      Math.abs(p.x-n.x)<dx*g && Math.abs(p.y-n.y)<dy*g;
    const backup=g>=3.75 && g<=4.25 && rows.length>=12 && w>=100*g ? [] : null;
    const normal=sample(false);
    if(normal || g<3.75 || g>=5 || rows.length<7)return normal;
    const dark=sample(true);
    if(dark || g>4.25 || rows.length<12)return dark;
    const thin=sample('thin');
    if(thin)return thin;
    // On a full-width orchestral staff neighbouring parts and glyphs
    // can touch the dot or beam window. Keep the previous multi-event
    // consensus for review if all stricter readings are empty. This pass
    // cannot return a singleton or extend a surviving reading.
    if(backup)return consensus(backup,false);

    function sample(deep) {
      const readings=[];
      let referenceBars;
      // Independent subpixel lattices. Use the source image every time.
      const scales=[10,13,11];
      for (const size of scales) {
        const scale=size/g, width=round(w*scale), height=12*size;
        const data=new Uint8ClampedArray(4*width*height).fill(255);
        const phase=size===10 ? 0 : size===13 ? .28 : size===12 ? .12 : -.28;
        for(let j=0;j<width;j++){
          const x=(j+.5)/scale-.5, l=Math.floor(x), dx=x-l;
          const base=center[Math.max(0,Math.min(w-1,round(x)))];
          for(let k=0;k<height;k++){
            const dy=(k-height/2+phase)/scale;
            if(mid+dy<top||mid+dy>=bottom)continue;
            const p=base+dy, y=Math.floor(p), v=p-y;
            const value=(1-v)*((1-dx)*ink(l,y)+dx*ink(l+1,y))+v*((1-dx)*ink(l,y+1)+dx*ink(l+1,y+1));
            const q=(k*width+j)*4;
            data[q]=data[q+1]=data[q+2]=255-value;
          }
        }
        if(g<5) {
          const original=data.slice();
          const amount=deep ? .22 : size===10 ? .65 : size===13 ? .9 : .4;
          for(let p=4*width;p<data.length-4*width;p+=4) {
            const d=4*original[p]-original[p-4]-original[p+4]-original[p-4*width]-original[p+4*width];
            data[p]=data[p+1]=data[p+2]=original[p]+amount*d;
          }
        }
        const scan=omr.readStrip({data,width,height},size,options.clef||'G',g,deep);
        referenceBars??=scan.bars.map(b=>(b+.5)/scale-.5);
        const events=[], keep=!deep && backup ? [] : null;
        if(keep)backup.push(keep);
        for(const [j,n] of scan.notes.entries()){
          if(!n.dir || n.chord || scan.notes[j+1]?.chord || (!deep && n.type==='half') || n.type==='whole') continue;
          const x=round((n.x+.5)/scale-.5);
          const off=(n.y-height/2)/scale, y=round(center[x]+off);
          if(!valid[x] || x<4*g || x>=w-1.3*g || Math.abs(off)>3*g ||
            mid+off<top+.75*g || mid+off>bottom-.75*g || !printedHead(ink,x,center[x]+off,g,n.dir)) continue;
          if(g<5 && n.type==='quarter' && !bareTip(ink,x,y,g,n.dir))continue;
          const event={x,y,step:n.step,octave:n.octave,type:n.type,duration:n.duration,dots:n.dots||0,dir:n.dir,
            measure:1+referenceBars.filter(b=>b<(n.x+.5)/scale-.5).length,review:'rescan'};
          // Retain only coordinates and votes. Do not rasterize the strip again.
          if(keep)keep.push(event);
          let reading=event;
          if(g>=3.75 && g<=4.25 && n.type==='quarter') {
            const hole=opening(ink,x,y);
            if(hole) {
              if(deep || hole!==2 || n.clutter || n.score<.8 ||
                 x<Math.max(.12*w,8*g) || x>w-3*g)continue;
              if(!!n.dots!==dotSpot(ink,x,center[x]+off,g,round(2*off/g)%2===0))continue;
              reading={...event,type:'half'};
              reading.duration=omr.durationOf(reading);
            }
          }
          if(deep) {
            if(n.type!=='quarter' && n.type!=='half')continue;
            if(x<Math.max(.12*w,10*g) || x>w-5*g || n.dots || n.clutter || n.score<(n.type==='half' ? .80 : .88))continue;
            const cy=center[x]+off, onLine=round(2*off/g)%2===0;
            if(possibleDot(ink,x,cy,g,onLine)) {
              if(dotSpot(ink,x,cy,g,onLine))continue;
              if(n.type==='quarter'){
                let mass=0;
                for(let v=y-3;v<=y+3;v++)mass+=Math.max(0,ink(x,v)-(ink(x-4,v)+ink(x+4,v))/2);
                if(mass<140*g || n.score<.90)continue;
              } else if(!bareTip(ink,x,y,g,n.dir))continue;
            }
            const sx=round((n.stemX+.5)/scale-.5);
            let support=0, crossings=0;
            for(let v=3;v<=12;v++){
              const py=y+v*n.dir;
              const peak=Math.max(ink(sx,py),ink(sx+1,py),ink(sx-1,py));
              if(peak>24+Math.max(ink(sx-2,py),ink(sx+2,py)))support++;
              else if(peak>200 && [-4,-3,-2,2,3,4].every(dx=>ink(sx+dx,py)>200))crossings++;
            }
            // Hollow heads need a long, distinct stem. A filled head
            // can also be a merged beam corner. Require all ten samples
            // plus a bare tip. Allow up to three opaque staff crossings
            // only when the ruling continues on both sides of the stem.
            if(n.type==='half' ? support<8 : support<7 || support+crossings<10)continue;
          }
          if(g<=4.25 && !deep) {
            if(n.type==='quarter' && !n.dots &&
               (g<3.75 || dotSpot(ink,x,center[x]+off,g,round(2*off/g)%2===0)) &&
               possibleDot(ink,x,center[x]+off,g,round(2*off/g)%2===0))continue;
            if(n.type==='eighth' && n.beams?.length &&
               splitBeam(scan.notes,j,scale,height,center,ink,g))continue;
          }
          events.push(reading);
        }
        // Require unanimity on either secondary profile. Stop as soon as
        // the first two passes have no possible match.
        if(deep && (!events.length || (readings.length===1 &&
            !readings[0].some(n=>events.some(p=>same(p,n,.45,.4))))))return;
        readings.push(events);
        // A fourth sampling lattice only adjudicates a possible two-pass
        // agreement on a larger staff. It cannot propose a new position.
        if (size===11 && g>=5 && readings.some(list=>list.some(n=>
          n.type!=='quarter' && readings.filter(other=>other.some(p=>same(p,n,.35,.35))).length===2)))
          scales.push(12);
      }
      return consensus(readings,deep);
    }

    function consensus(readings,deep) {
      const notes=[];
      function accept(n) {
        if(notes.some(t=>Math.abs(n.x-t.x)<1.16*g))return;
        if(options.fifths)n.alter=omr.keyAlter(n.step,options.fifths);
        notes.push(n);
      }
      if(deep) {
        for(const n of readings[0]) {
          if(readings.slice(1).every(list=>list.some(p=>same(p,n,.45,.4))))accept(n);
        }
        return notes.length ? notes : undefined;
      }
      for(const n of readings[0]) {
        const votes=readings.slice(1,3).filter(list=>list.some(p=>same(p,n,.55,.45)));
        if(votes.length>=(g<5 && n.type!=='half'?1:2))accept(n);
      }
      // At small gaps the middle scale can miss a head that both other
      // passes found. A nearby dissenting read takes priority over recovery.
      if(g<5) {
        for(const n of readings[1]){
          if(n.type==='half')continue;
          if(readings[0].some(p=>Math.abs(p.x-n.x)<1.16*g))continue;
          if(readings[2].some(p=>same(p,n,.4,.4)))accept(n);
        }
        notes.sort((a,b)=>a.x-b.x);
      }
      if (readings[3]) {
        // An isolated quarter may actually be a short note with an
        // unresolved beam. It must not unlock a row on the extra pass.
        if (notes.length && notes.at(-1).x-notes[0].x<3*g) {
          for(let j=notes.length-1;j>=0;j--)if(notes[j].type==='quarter')notes.splice(j,1);
        }
        for(const n of readings[3]){
          // Missing flags and merged beams can mimic a quarter. Keep the
          // stricter original rule for a quarter, including dotted ones.
          if (n.type==='quarter') continue;
          const close=readings.slice(0,3).map(list=>list.filter(p=>Math.abs(p.x-n.x)<1.16*g));
          if(close.filter(list=>list.length).length===2 &&
              close.every(list=>!list.length || (list.length===1 && same(list[0],n,.35,.35))))accept(n);
        }
        notes.sort((a,b)=>a.x-b.x);
      }
      if(notes.length<2 || notes.at(-1).x-notes[0].x<3*g)return;
      return notes;
    }
  }

  function recognize(image, options = {}, mode = 'auto') {
    let full, failure;
    try { full = selector.recognize(image, options, mode); } catch (e) { failure = e; }
    const fallback = () => {
      if (!full) throw failure;
      return { ...full, multi: false, rows: full.result.staves.length };
    };
    if (mode !== 'auto' || !image || !(image.data instanceof Uint8ClampedArray) || image.data.byteOffset % 4 ||
        !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width < 48 ||
        image.height > 10000 || image.data.length !== 4 * image.width * image.height)
      return fallback();
    const rejected = [];
    const locations = locate(image, rejected);
    // At orchestral spacing the usual sampling radius can land exactly on
    // the next dark line. Look closer to the ridge and require many distinct
    // systems at a common scale. The independent layout check is not a
    // source of rows or notes. All recovered notes still require a scan.
    const initialRows = full ? full.result.staves.length : 0;
    const dense = locations.length >= 7 || initialRows >= 7 || (image.height >= 360 &&
      (!full || layoutRisk(image, full.result.staves, full.image.height)));
    if (dense && image.width > 560) {
      for (const radius of [2, image.width < 1350 ? 3 : 4]) {
        const fine = locate(image, [], radius);
        if (fine.length < 7 || fine.length > 48) continue;
        const typical = fine.map(r=>r.gap).sort((a,b)=>a-b)[Math.floor(fine.length/2)];
        const strong = fine.filter(r=>Math.abs(r.gap - typical) < .2 * typical &&
          r.weight >= 1.6 * image.width / Math.ceil(image.width / 78));
        if (strong.length >= 7) {
          for (const row of strong) {
            if (!locations.some(r=>Math.abs(r.mid-row.mid) < 2.6*(row.gap+r.gap)))
              locations.push({...row, extra:true});
          }
          locations.sort((a,b)=>a.mid-b.mid);
        }
      }
    }
    const conflict = dense && completeGrid(image, locations);
    if (!locations.length || locations.length > 48) return fallback();
    // Strong interrupted strokes can skew a sparse single-staff reading.
    // Retry just the confirmed staff, never adding the heading to the score.
    if (locations.length === 1) {
      const { gap } = locations[0];
      if (!full || full.result.staves.length !== 1 ||
          !rejected.some(s => Math.abs(s.gap - gap) < gap * 0.25) ||
          merit(recover(full, 0, image.width)) >= 0.95) return fallback();
    }
    const rows = full ? full.result.staves.map((_, i) => recover(full, i, image.width)) : [];
    if (conflict) for (let i=rows.length-1;i>=0;i--) {
      if (conflict(rows[i].staff.lines[2],rows[i].staff.gap)) rows.splice(i,1);
    }
    let improvements = 0, disagreement = false;
    for (const [i, location] of locations.entries()) {
      const { mid, gap, slope } = location;
      const baseline = rows.findIndex(r => Math.abs(r.staff.lines[2] - mid) < 2.6 * gap);
      const prior = rows[baseline];
      if (prior && prior.notes.length &&
          (locations.length > 24 || location.extra || image.width * image.height > 2800000)) continue;
      const start = Math.max(0, round(mid - 7 * gap), i ? round((locations[i - 1].mid + mid) / 2) : 0);
      const end = Math.min(image.height, round(mid + 7 * gap),
        i + 1 < locations.length ? round((locations[i + 1].mid + mid) / 2) : image.height);
      if (end - start < 32) continue;
      let segment;
      const crop = strip(image, start, end, slope);
      const leveled = level(crop.data, crop.width, crop.height);
      try { segment = selector.recognize(crop, dense ? {...options, densePage:true} : options); }
      catch (_) { continue; }
      if (leveled) { segment.used = 'enhanced'; segment.quality = 'low-contrast'; }
      if (segment.result.staves.length !== 1) continue;
      const candidate = recover(segment, 0, image.width, start, slope);
      if (Math.abs(candidate.staff.lines[2] - mid) > gap * 0.6) continue;
      if (prior && merit(candidate) <= merit(prior) + 0.03) {
        selector.reviewNotes(prior, candidate, image.width);
        // With no improved rows the full page is returned as-is, at its
        // original scan scale. Copy only the review metadata back.
        prior.notes.forEach((n, index) => {
          if (n.review) prior.sourceNotes[index].review = n.review;
        });
        continue;
      }
      if (prior) selector.reviewNotes(candidate, prior, image.width);
      compact(candidate);
      if (prior) { rows[baseline] = candidate; disagreement = true; }
      else rows.push(candidate);
      improvements++;
    }
    if (!rows.some(r=>r.notes.length)) return fallback();
    // Retain clearly detected but unreadable staves in the navigation UI.
    // A missing row must be visible to readers and must not invent events.
    let missing = 0, retries = 0;
    for (const [i, { mid, gap, slope, weight, confirmed }] of locations.entries()) {
      if ((!confirmed && weight < 2.0 * image.width / Math.ceil(image.width / 78)) ||
          rows.some(r => Math.abs(r.staff.lines[2] - mid) < 2.6 * gap)) continue;
      if (dense && confirmed && gap>=4.7 && gap<=9 && retries<3) {
        retries++;
        const alternate=retryStrip(image,locations,i,options);
        if (alternate) {
          rows.push(alternate);
          improvements++;
          disagreement=true;
          continue;
        }
      }
      let center=dense ? refineEmpty(image,mid,gap,slope) : mid;
      // Keep a confirmed ridge when a coarse local fit gives a fractional
      // shift and both neighbours support the existing position. A shift
      // of a full space can be a real bottom-line vs middle-line error.
      if (confirmed && gap<6 && i && i+1<locations.length &&
          Math.abs(center-mid)>.6*gap && Math.abs(center-mid)<gap) {
        const left=locations[i-1], right=locations[i+1];
        if (left.confirmed && right.confirmed && mid-left.mid>6*gap &&
            Math.abs((left.mid+right.mid)/2-mid)<.26*gap) center=mid;
      }
      rows.push({ staff: { gap, slope, placeholder:true, x1: 0, x2: image.width - 1,
        lines: [-2, -1, 0, 1, 2].map(i => center + i * gap) }, notes: [],
        scan: { used: 'original', quality: 'normal', disagreement: false, result: { warnings: [] } } });
      missing++;
    }
    rows.sort((a, b) => a.staff.lines[2] - b.staff.lines[2]);
    if(dense && options?.advanced && omr.readStrip) {
      for (const [i,row] of rows.entries()) {
        if (row.notes.length || row.sustained?.length) continue;
        // A full-page scan can retain a staff without any events. It is
        // not a synthetic placeholder, so check the independent grid too.
        const {gap,lines,placeholder}=row.staff;
        if (!placeholder && !locations.some(r=>r.confirmed &&
            Math.abs(r.mid-lines[2])<.65*gap && Math.abs(r.gap-gap)<.15*gap)) continue;
        const notes=readVacant(image,rows,i,options);
        if (!notes) continue;
        row.notes=notes;
        delete row.staff.placeholder;
        row.staff.retried=true;
        row.staff.partial=true;
        improvements++;
        disagreement=true;
      }
    }
    if (!improvements && !missing) return fallback();
    return { ...merge(image, rows, options || {}, disagreement), initialRows };
  }

  // A second, note-independent check. Never insert, delete or renumber staves.
  // A score with a missing stave can still have a multiple of the group size.
  // Compare the middle lines of repeated 5-line groups in *source* coordinates.
  function layoutRisk(image, staves, outputHeight, initialRows) {
    // A second scan can still miss the same rows as the darkness profile.
    // Preserve a warning when the actual two readings disagree substantially.
    if (Array.isArray(staves) && staves.length >= 12 && Number.isInteger(initialRows) &&
        staves.length - initialRows >= Math.max(2, .1 * staves.length)) return true;
    if (!(outputHeight>0) || !Array.isArray(staves)) return false;
    const regular=gridPeaks(image,.2,.8), h=image.height;
    const centers=staves.map(s=>s.lines[2]*h/outputHeight);
    const missing=regular.filter(t=>!centers.some(y=>Math.abs(y-t.mid)<1.25*t.g));
    return missing.length>=2 || (regular.length>=12 && missing.length===1);
  }

  function gridPeaks(image, a, b) {
    const {width:w, height:h, data} = image;
    if (w < 280 || h < 360 || w*h > 6000000 || !data || data.length !== 4*w*h) return [];
    const columns = [];
    for (let x=round(a*w); x<b*w; x+=Math.ceil((b-a)*w/128)) {
      const col = new Uint8Array(h);
      for (let y=0, i=x*4; y<h; y++,i+=4*w) {
        col[y] = (255-((data[i]+2*data[i+1]+data[i+2])>>2))*data[i+3]/255;
      }
      columns.push({col, dx:x/w-.5});
    }
    const v = new Uint16Array(h);
    let best = 0, profile, slope = 0;
    const limit = Math.min(26, Math.ceil(w*.016));
    for (let d=-limit; d<=limit; d++) {
      v.fill(0);
      for (const {col,dx} of columns) {
        const dy=round(d*dx), last=Math.min(h,h-dy);
        for (let y=Math.max(0,-dy); y<last; y++) v[y]+=col[y+dy];
      }
      let score=0;
      for (let y=0; y<h; y++) score+=v[y]*v[y];
      if (score>best) { profile=v.slice(); best=score; slope=d/w; }
    }
    if (!profile) return [];
    const norm=columns.length*255;
    const peaks=[];
    for (let y=1; y<h-1; y++) {
      if (profile[y]<.17*norm || profile[y]<=profile[y-1] || profile[y]<profile[y+1]) continue;
      const j=peaks.length-1;
      if (j>=0 && y-peaks[j]<3) {
        if (profile[y]>profile[peaks[j]]) peaks[j]=y;
      } else peaks.push(y);
    }
    const candidates=[];
    for (let i=0; i+4<peaks.length; i++) {
      const start=peaks[i];
      for (let j=i+4; j<=i+7 && j<peaks.length; j++) {
        const g=(peaks[j]-start)/4;
        if (g<3.5 || g>Math.min(32,h/45)) continue;
        let k=i+1, strength=profile[start]+profile[peaks[j]], ok=true;
        for(let t=1;t<4;t++) {
          const target=start+t*g;
          while(k+1<j && Math.abs(peaks[k+1]-target)<Math.abs(peaks[k]-target)) k++;
          if (k>=j || Math.abs(peaks[k]-target)>Math.max(1.1,.14*g)) { ok=false; break; }
          strength+=profile[peaks[k++]];
        }
        if (!ok) continue;
        const mid=start+2*g;
        const spaces=[-1.5,-.5,.5,1.5].map(n=>profile[round(mid+n*g)]).sort((a,b)=>a-b);
        const contrast=strength/5-(spaces[1]+spaces[2])/2;
        if (contrast<.13*norm) continue;
        // Reject a continuous run of ruled lines or fabric.
        if ([-3,3].some(t=>{
          const p=round(mid+t*g);
          return Math.max(profile[p-1]||0,profile[p]||0,profile[p+1]||0)>.75*strength/5;
        })) continue;
        candidates.push({mid,g,contrast,slope});
      }
    }
    const groups=[];
    for (const c of candidates.sort((a,b)=>b.contrast-a.contrast)) {
      if (groups.every(t=>Math.abs(t.mid-c.mid)>2.2*(t.g+c.g))) groups.push(c);
    }
    if (groups.length<7) return [];
    const typical=groups.map(t=>t.g).sort((a,b)=>a-b)[Math.floor(groups.length/2)];
    const regular=groups.filter(t=>Math.abs(t.g-typical)<.2*typical);
    if (regular.length<7) return [];
    return regular;
  }

  // An old scan can bend locally. A single page-wide skew then misses a
  // whole run of staves. Search only unoccupied bands at the consensus gap.
  // Four of five real ridges must coincide in each supporting column and
  // there must be support on both halves, not just a cluster of text.
  // Require the complete five-line pattern in at least four columns.
  function localRidges({data,width:w,height:h}, g, slots) {
    if (g<4.7 || slots.length<10 || slots.length>47) return;
    const side=round(.47*g), pad=Math.max(1,round(g*.15));
    const samples=[];
    for (let j=0;j<36;j++) {
      const x=round(w*(.15+.7*(j+.5)/36));
      const ink=new Uint8Array(h), ridge=new Uint8Array(h);
      for (let y=0,p=x*4;y<h;y++,p+=4*w) {
        ink[y]=(255-((data[p]+2*data[p+1]+data[p+2])>>2))*data[p+3]/255;
      }
      for (let y=side;y<h-side;y++) {
        const dark=Math.max(ink[y],ink[y-1],ink[y+1]);
        if (dark < 44 || dark < Math.max(ink[y-side],ink[y+side])+32) continue;
        if (pad===1) ridge[y]=1;
        else ridge.fill(1,y-pad+1,y+pad);
      }
      samples.push({dx:x/w-.5,ridge});
    }
    const peaks=[], offsets=[-2,-1,0,1,2].map(k=>round(k*g));
    // Only relax the column count inside a single missing slot, bounded
    // by three independently measured spacings. Never infer a blank row
    // from spacing alone. All five ridges still have to be visible.
    const sequence=slots.slice().sort((a,b)=>a.mid-b.mid), holes=[];
    for(let i=1;i+2<sequence.length;i++) {
      const a=sequence[i].mid,b=sequence[i+1].mid, pitch=(b-a)/2;
      if (pitch>=7*g && pitch<=16*g &&
          Math.abs(a-sequence[i-1].mid-pitch)<1.25*g &&
          Math.abs(sequence[i+2].mid-b-pitch)<1.25*g) holes.push((a+b)/2);
    }
    for (let y=Math.ceil(2.5*g);y<h-2.5*g;y++) {
      if (slots.some(t=>Math.abs(t.mid-y)<5*g)) continue;
      const inside=holes.some(m=>Math.abs(m-y)<.7*g);
      const sideMin=inside?4:6;
      let best=0, slope=0;
      for (let d=-Math.ceil(w*.016);d<=w*.016;d+=Math.max(1,round(.25*g))) {
        let a=0,b=0,full=0;
        for (const {dx,ridge} of samples) {
          const m=y+round(d*dx);
          const count=ridge[m+offsets[0]]+ridge[m+offsets[1]]+ridge[m]+ridge[m+offsets[3]]+ridge[m+offsets[4]];
          if (count>=4 && !ridge[m-round(3*g)] && !ridge[m+round(3*g)]) {
            if (count===5) full++;
            if (dx<0) a++; else b++;
          }
        }
        if (full>=4 && a>=sideMin && b>=sideMin && a+b>best) { best=a+b; slope=d/w; }
      }
      if (best>=(inside?12:18)) peaks.push({mid:y,gap:g,slope,weight:0,extra:true,confirmed:true,best});
    }
    for (const t of peaks.sort((a,b)=>b.best-a.best)) {
      if (slots.length>=48) break;
      if (slots.some(s=>Math.abs(s.mid-t.mid)<5*g)) continue;
      if (continuous({data,width:w,height:h},t)) slots.push(t);
    }
  }

  // A narrow, central slice tolerates faded margins and page curl. Require
  // five separate ridges with clear gaps on multiple parts of the page.
  // Empty (but confirmed) staves must keep a slot in the instrument order.
  function completeGrid(image, locations) {
    const {width:w,height:h}=image;
    if (w<360 || h<360 || w*h>6000000) return null;
    const base = gridPeaks(image,.17,.83);
    if (base.length < 7 || base.length>48) return null;
    const typical = base.map(t=>t.g).sort((a,b)=>a-b)[Math.floor(base.length/2)];
    const left=gridPeaks(image,.15,.48), right=gridPeaks(image,.52,.85);
    const slots=[];
    for (const r of [...base,...left,...right]) {
      if (Math.abs(r.g-typical) > .19*typical) continue;
      if (slots.some(s=>Math.abs(s.mid-r.mid)<4.6*typical)) continue;
      const agree = a=>a.find(p=>Math.abs(p.mid-r.mid)<.8*typical && Math.abs(p.g-typical)<.2*typical);
      if (!agree(left) && !agree(right)) continue;
      if (!agree(base) && !(agree(left) && agree(right))) continue;
      const slot={mid:r.mid,gap:r.g,slope:r.slope,weight:0,extra:true,confirmed:true};
      if (!continuous(image,slot)) continue;
      slots.push(slot);
    }
    // A continuous ridge can be obscured on one side of a curled page.
    // A matching independent side projection can confirm the slot even
    // if there are too few complete groups to extend the grid.
    const agrees=(r,v)=>Math.abs(r.mid-v.mid)<.65*typical &&
      Math.abs(r.gap-typical)<.15*typical && Math.abs(v.g-typical)<.2*typical;
    for (const r of locations) {
      if ((left.some(v=>agrees(r,v)) || right.some(v=>agrees(r,v))) && continuous(image,r)) {
        r.confirmed=true;
      }
    }
    if (slots.length<7 || slots.length>48) return null;
    localRidges(image,typical,slots);
    // Fill only previously vacant positions. Never move a stronger slot
    // just because the narrower projection has a slightly different peak.
    for (const r of gridPeaks(image,.2,.8)) {
      if (slots.length>=48 || Math.abs(r.g-typical)>.15*typical ||
          slots.some(s=>Math.abs(s.mid-r.mid)<4.6*typical) ||
          locations.some(s=>Math.abs(s.mid-r.mid)<4.6*typical)) continue;
      const slot={mid:r.mid,gap:r.g,slope:r.slope,weight:0,extra:true,confirmed:true};
      if ((left.some(v=>agrees(slot,v)) || right.some(v=>agrees(slot,v))) && continuous(image,slot))
        slots.push(slot);
    }
    const overlaps = (y,g)=>slots.some(r=>Math.abs(y-r.mid)<2.2*(r.gap+g));
    const conflict = (y,g)=>Math.abs(g-typical)>.38*typical && overlaps(y,g);
    for (let i=locations.length-1;i>=0;i--) {
      if (conflict(locations[i].mid,locations[i].gap)) locations.splice(i,1);
    }
    for (const r of slots) {
      const existing = locations.find(t=>Math.abs(t.mid-r.mid)<2.25*(r.gap+t.gap));
      if (!existing) locations.push(r);
      else if (Math.abs(existing.mid-r.mid)<.85*typical) existing.confirmed=true;
    }
    locations.sort((a,b)=>a.mid-b.mid);
    return conflict;
  }

  return { recognize, bands, layoutRisk, readVacant };
});
