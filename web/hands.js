/* Select one staff from each pair on a freshly scanned page. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./omr.js'), require('./engine-i18n.js'));
  } else root.ScoreHands = factory(root.StaffOMR, root.EngineI18n);
})(typeof globalThis === 'undefined' ? this : globalThis, function (omr, locale) {
  'use strict';
  const maxGroupSize = 48;

  function fail(code, pair) {
    const messages = {
      GROUP_SIZE: ['每组行数应为 2 至 '+maxGroupSize+'，所选行不能超出组内范围。','Use 2 to '+maxGroupSize+' staves per system and select a staff within that range.'],
      GROUP_ROWS: ['检测到的行数无法按指定组数分配。请核对每组行数或分组拍照。','The detected staves do not form complete systems. Check the group size or photograph one system at a time.'],
      GROUP_EMPTY: ['第 '+pair+' 组没有识别到音符，请核对分组。','No notes detected in system '+pair+'. Check the grouping.'],
      HANDS_INVALID: ['无法分组，请重新识别完整页面。', 'Cannot pair these staves. Rescan the full page.'],
      HANDS_ODD: ['需要偶数行谱表才能两两分组，请检查漏行或改用连续读谱。',
        'Pairing requires an even number of staves. Check for missing lines or use continuous reading.'],
      HANDS_EMPTY: ['所选谱表没有读到音符。请核对谱表选择或重新拍照。',
        'No notes were found on the selected staves. Check the selection or retake the photo.'],
      HANDS_PAIR_EMPTY: ['第 ' + pair + ' 组上下两行均未读到音符，请重新拍照或分组裁剪。',
        'No notes were detected on either staff in pair ' + pair + '. Retake the photo or crop to one pair.']
    };
    const error = new Error(messages[code][locale.english() ? 1 : 0]);
    error.code = code;
    if (pair) error.pair = pair;
    throw error;
  }

  // Pass exactly the options used to scan the full page, including the
  // chosen clef. The scanner has already mapped staff positions to pitches.
  // Hand is a layout choice only: either staff can use either clef.
  function select(result, mode, options = {}) {
    if (!['part','upper','lower'].includes(mode)) fail('HANDS_INVALID');
    if (!result || !Array.isArray(result.staves) || !Array.isArray(result.notes)) fail('HANDS_INVALID');
    const count = result.staves.length;
    if (!count) fail('HANDS_EMPTY');
    const size=mode==='part' ? options.groupSize : 2;
    const offset=mode==='part' ? options.partRow-1 : mode==='upper'?0:1;
    if(!Number.isInteger(size) || size<2 || size>maxGroupSize || !Number.isInteger(offset) ||
        offset<0 || offset>=size) fail('GROUP_SIZE');
    if(count % size) fail(mode==='part'?'GROUP_ROWS':'HANDS_ODD');
    if (!result.notes.length) fail('HANDS_EMPTY');
    const rows = Array.from({length: count}, () => []);
    for (const n of result.notes) {
      if (!n || !Number.isInteger(n.staff) || !rows[n.staff] ||
          !Number.isInteger(n.measure) || n.measure < 1) fail('HANDS_INVALID');
      rows[n.staff].push(n);
    }
    const notes = [], staves = [], totals = [], warnings = new Set();
    for (const message of result.warnings || []) {
      if (locale.isMeterWarning(message) ||
          /^(?:第 \d+ 行未识别出音符。|No notes were detected on staff \d+\.)$/.test(message) ||
          /^(?:各行按同一旋律从上到下|Staves are read from top to bottom as one melody)/.test(message)) continue;
      warnings.add(locale.text(message));
    }
    for (let i=0; i<count; i+=size) {
      for (let j=i; j<i+size; j++) if (!result.staves[j]) fail('HANDS_INVALID');
      if (!rows.slice(i,i+size).some(r=>r.length)) fail(mode==='part'?'GROUP_EMPTY':'HANDS_PAIR_EMPTY', i/size+1);
      const sourceStaff=i+offset, staff=i/size;
      const source = result.staves[sourceStaff];
      const row = rows[sourceStaff];
      // Retain the slot and its geometry even if an entire line was missed.
      staves.push({...source, sourceStaff});
      if (!row.length) warnings.add(locale.text('第 ' + (sourceStaff+1) + ' 行未识别出音符。'));
      let previous;
      for (const n of row) {
        if (n.measure !== previous) {
          if (n.chord || n.measure < previous) fail('HANDS_INVALID');
          totals.push(0);
          previous = n.measure;
        }
        if (!n.chord) totals[totals.length-1] += omr.durationOf(n);
        const copy = {...n, staff, sourceStaff, measure: totals.length};
        if (!n.rest && n.alter == null && options.fifths)
          copy.alter = n.accidental === 'natural' ? 0 : omr.keyAlter(n.step, options.fifths);
        notes.push(copy);
      }
    }
    if (!notes.length) fail('HANDS_EMPTY');
    const xml = omr.toMusicXML(notes, options);
    const capacity = (options.beats ?? 4) * 4 / (options.beatType ?? 4);
    const bad = totals.flatMap((n, i) => n === capacity ? [] : [i + 1]);
    if (bad.length) warnings.add(locale.text('第 ' + bad.slice(0,12).join('、') +
      (bad.length > 12 ? ' 等' : '') + ' 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。'));
    const sustained=[];
    let group=0;
    for(const n of result.sustained || []) {
      if (n.staff % size !== offset) continue;
      if (!n.chord) group++;
      sustained.push({...n, staff:Math.floor(n.staff/size), sourceStaff:n.staff, measure:group});
    }
    return { notes, staves, xml, warnings: Array.from(warnings), ...(sustained.length?{sustained}:{}) };
  }

  // A prompt only, never a routing decision. Two staves alone are ambiguous.
  // Require repeated close pairs separated by visibly larger gaps, with
  // aligned margins and matching bar durations from physical barlines.
  function suggest(result) {
    const staves = result?.staves;
    if (!Array.isArray(staves) || staves.length < 4 || staves.length % 2) return false;
    let widest = 0, separation = Infinity;
    for (let i = 0; i < staves.length; i += 2) {
      const a = staves[i], b = staves[i+1];
      for (const s of [a,b]) {
        if (!s || s.sourceStaff != null || !(s.gap > 0) || !(s.x2 > s.x1) ||
            ![s.x1,s.x2,s.gap,s.lines?.[2]].every(Number.isFinite) ||
            !Array.isArray(s.barLengths) || s.barLengths.length < 2) return false;
      }
      const g = (a.gap + b.gap) / 2;
      const distance = (b.lines[2] - a.lines[2]) / g;
      if (distance < 6 || distance > 14 || Math.abs(a.gap - b.gap) > .15*g ||
          Math.abs(a.x1 - b.x1) > 2*g || Math.abs(a.x2 - b.x2) > 2*g ||
          a.barLengths.length !== b.barLengths.length ||
          a.barLengths.some((d,j) => !(d > 0) || d !== b.barLengths[j])) return false;
      widest = Math.max(widest, distance);
      if (i) separation = Math.min(separation, (a.lines[2] - staves[i-1].lines[2]) / g);
    }
    return separation >= 1.4 * widest;
  }
  return { select, suggest, maxGroupSize };
});
