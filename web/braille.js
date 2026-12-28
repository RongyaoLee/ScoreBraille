/**
 * Offline transcription of a selected MusicXML part and staff.
 * NIM = New International Manual of Braille Music Notation (WBU).
 * https://www.rnib.org.uk/documents/497/New_International_Manual.pdf
 * MusicXML semantics: https://www.w3.org/2021/06/musicxml40/
 *
 * This is a reading draft, not a proofread embosser edition.
 * The core never executes XML, resolves a DTD, or makes network requests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BrailleMusic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const locale = typeof module === 'object' && module.exports && typeof require === 'function'
    ? require('./engine-i18n.js') : globalThis.EngineI18n;
  const localize = locale ? locale.text : message => message;
  const translatedError = message => new Error(localize(message));

  // North American six-dot Braille ASCII indexed by Unicode's dot bitmask.
  const BRF = " A1B'K2L@CIF/MSP\"E3H9O6R^DJG>NTQ,*5<-U8V.%[$+X!&;:4\\0Z7(_?W]#Y)=";
  const STEPS = 'CDEFGAB';
  const VALUES = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th', '128th'];
  // Rows of NIM Table 1A. Last column is a rest.
  const CELLS = ['YZ&=(!)M', 'NOPQRSTU', '?:$]\\[WV', 'DEFGHIJX'];
  const OCTAVES = ['@@', '@', '^', '_', '"', '.', ';', ',', ',,', ',,,'];
  const ACCIDENTALS = ['<<', '<', '*', '%', '%%'];
  const ALTER = new Map([
    ['flat-flat', -2], ['double-flat', -2], ['flat', -1], ['natural-flat', -1],
    ['natural', 0], ['sharp', 1], ['natural-sharp', 1], ['sharp-sharp', 2], ['double-sharp', 2]
  ]);
  const ARTICULATION = new Map([
    ['staccato', '8'], ['staccatissimo', ',8'], ['detached-legato', '"8'],
    ['tenuto', '_8'], ['accent', '.8'], ['strong-accent', ';8']
  ]);

  function unicodeFromBrf(input) {
    return input.replace(/\r\n?/g, '\n').replace(/[^\n]/g, ch => {
      const mask = BRF.indexOf(ch);
      if (mask < 0) throw translatedError('遇到不支持的 BRF 字符。');
      return String.fromCharCode(0x2800 + mask);
    });
  }

  // Only built-in XML entities and numeric character references are recognized.
  const xmlEntities = {amp: '&', apos: "'", quot: '"', lt: '<', gt: '>'};
  function unescapeXML(text) {
    return text.replace(/&(?:(amp|apos|quot|lt|gt)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));|&/g,
      (_, name, dec, hex) => {
        if (name) return xmlEntities[name];
        const num = dec ? Number(dec) : parseInt(hex, 16);
        if (!(num > 0 && num <= 0x10ffff) || (num >= 0xd800 && num <= 0xdfff))
          throw translatedError('MusicXML 含有无效或自定义实体。');
        return String.fromCodePoint(num);
      });
  }

  // A bounded subset reader shared by browsers, WebView and Node. No eval,
  // no XML/HTML injection, no entity expansion. Ignore standard DOCTYPE links.
  function parse(xml) {
    if (typeof xml !== 'string' || !xml.trim()) throw translatedError('请先导入 MusicXML。');
    if (xml.length > 12 * 1024 * 1024) throw translatedError('乐谱过大，请分段导出 MusicXML。');
    if (xml.startsWith('PK')) throw translatedError('请先把 MXL 解压或导出为未压缩的 MusicXML。');
    const doc = {children: [], text: ''}, stack = [doc];
    const tag = /<(\/?)([A-Za-z_][\w.:-]*)/y;
    const attr = /\s+([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y;
    const end = /\s*(\/?)>/y;
    const syntax = () => { throw translatedError('MusicXML 结构不完整或标签不匹配，请检查文件。'); };
    let pos = 0, count = 0;
    while (pos < xml.length) {
      const parent = stack[stack.length - 1];
      if (xml[pos] !== '<') {
        let next = xml.indexOf('<', pos);
        if (next === -1) next = xml.length;
        const s = xml.slice(pos, next);
        if (s.trim()) {
          if (parent === doc) syntax();
          parent.text += unescapeXML(s);
        }
        pos = next;
        continue;
      }
      const cdata = xml.startsWith('<![CDATA[', pos);
      const delimiter = cdata ? ']]>' : xml.startsWith('<!--', pos) ? '-->' : xml.startsWith('<?', pos) ? '?>' : '';
      if (delimiter) {
        const start = pos + (cdata ? 9 : delimiter === '-->' ? 4 : 2);
        const close = xml.indexOf(delimiter, start);
        if (close < 0 || (cdata && parent === doc)) syntax();
        if (cdata) parent.text += xml.slice(start, close);
        pos = close + delimiter.length;
        continue;
      }
      if (xml.startsWith('<!DOCTYPE', pos)) {
        const close = xml.indexOf('>', pos);
        if (close < 0 || parent !== doc || doc.children.length ||
            /[<\[]/.test(xml.slice(pos + 9, close))) throw translatedError('不支持带内部实体声明的 MusicXML。');
        pos = close + 1;
        continue;
      }
      tag.lastIndex = pos;
      const m = tag.exec(xml);
      if (!m) syntax();
      pos = tag.lastIndex;
      if (m[1]) {
        end.lastIndex = pos;
        const close = end.exec(xml);
        if (!close || close[1] || parent.fullName !== m[2]) syntax();
        stack.pop();
        pos = end.lastIndex;
        continue;
      }
      if (++count > 300000 || stack.length > 96) throw translatedError('MusicXML 结构过大或嵌套过深。');
      const node = {fullName: m[2], name: m[2].split(':').pop(), attrs: Object.create(null), children: [], text: ''};
      parent.children.push(node);
      attr.lastIndex = pos;
      let a;
      while ((a = attr.exec(xml))) {
        if (a[1] in node.attrs) syntax();
        node.attrs[a[1]] = unescapeXML(a[2] !== undefined ? a[2] : a[3]);
        pos = attr.lastIndex;
      }
      end.lastIndex = pos;
      const close = end.exec(xml);
      if (!close) syntax();
      pos = end.lastIndex;
      if (!close[1]) stack.push(node);
    }
    if (stack.length !== 1 || doc.children.length !== 1) syntax();
    const score = doc.children[0];
    if (score.name !== 'score-partwise') throw translatedError('请导出按声部组织的 MusicXML（score-partwise）。');
    return score;
  }

  const children = (node, name) => node ? node.children.filter(n => n.name === name) : [];
  const child = (node, name) => node && node.children.find(n => n.name === name);
  const get = (node, name) => ((child(node, name) || {}).text || '').trim();
  const onStaff = (node, staff) => Number(get(node, 'staff') || 1) === staff;
  const ownStaff = (node, staff) => !node.attrs.number || Number(node.attrs.number) === staff;

  function readScore(xml) {
    const root = parse(xml);
    const names = new Map(children(child(root, 'part-list'), 'score-part')
      .map(n => [n.attrs.id, get(n, 'part-name')]));
    const nodes = children(root, 'part');
    if (!nodes.length) throw translatedError('MusicXML 中没有声部。');
    const parts = nodes.map((part, i) => {
      let staves = 1;
      for (const m of children(part, 'measure')) {
        for (const n of m.children) {
          if (n.name !== 'note' && n.name !== 'attributes') continue;
          const count = Number(get(n, n.name === 'note' ? 'staff' : 'staves') || 1);
          if (!Number.isInteger(count) || count < 1 || count > 128) throw translatedError('谱表编号无效或超出范围。');
          staves = Math.max(staves, count);
        }
      }
      return {name: names.get(part.attrs.id) || localize('声部 ' + (i + 1)), staves};
    });
    return {nodes, parts};
  }

  const upper = n => '#' + String(n).replace(/\d/g, ch => 'JABCDEFGHI'[Number(ch)]);
  const counted = (n, sign) => n < 4 ? sign.repeat(n) : upper(n) + sign;

  // NIM §3. Ignore repeated layout attributes on new print systems.
  function attributes(node, state, staff, warn) {
    const divisions = Number(get(node, 'divisions'));
    if (divisions > 0 && isFinite(divisions)) state.divisions = divisions;
    let result = '';
    for (const item of node.children) {
      if (!ownStaff(item, staff)) continue;
      if (item.name === 'clef' && state.ascending === undefined) {
        const sign = get(item, 'sign');
        state.ascending = sign === 'F' || (sign === 'C' && Number(get(item, 'line')) >= 4);
      }
      if (item.name === 'key') {
        const f = Number(get(item, 'fifths'));
        if (!child(item, 'fifths') || !Number.isInteger(f) || Math.abs(f) > 7) {
          warn('非常规调号未转写，请核对临时升降号。');
          continue;
        }
        if (f !== state.fifths) {
          const cancel = Math.abs(Number(get(item, 'cancel')));
          if (Number.isInteger(cancel) && cancel > 0 && cancel <= 7) result += counted(cancel, '*');
          else if ((!f && state.fifths) || state.fifths * f < 0) result += counted(Math.abs(state.fifths), '*');
          result += counted(Math.abs(f), f > 0 ? '%' : '<');
          state.fifths = f;
          if (state.tiedAlters) state.tiedAlters.clear();
        }
      }
      if (item.name === 'time') {
        const b = get(item, 'beats'), d = get(item, 'beat-type');
        if (!/^[1-9]\d{0,2}$/.test(b) || !/^[1-9]\d{0,2}$/.test(d) || children(item, 'beats').length !== 1) {
          warn('复合或自由拍号未转写，请核对拍号。');
          state.meter = 0;
          state.time = '';
          continue;
        }
        const symbol = item.attrs.symbol;
        const signature = symbol === 'common' ? '.C' : symbol === 'cut' ? '_C'
          : upper(b) + (symbol === 'single-number' ? '' : d);
        if (signature !== state.time) result += signature;
        state.time = signature;
        state.meter = Number(b) * 4 / Number(d);
      }
      if (item.name === 'transpose') warn('移调乐器按记谱音高转写。');
      if (item.name === 'measure-style') warn('省略记谱或多小节记号请与原谱核对。');
    }
    return result;
  }

  function readPitch(node, voice, state, warn, prevTied) {
    const p = child(node, 'pitch'), step = get(p, 'step'), octave = Number(get(p, 'octave'));
    const index = STEPS.indexOf(step);
    if (!/^[A-G]$/.test(step) || !/^[0-9]$/.test(get(p, 'octave'))) {
      warn('缺少有效音高，已跳过该音。');
      return null;
    }
    const position = octave * 7 + index;
    const marked = get(node, 'accidental');
    const delta = get(p, 'alter');
    const alter = delta ? Number(delta) : (ALTER.get(marked) || 0);
    const order = state.fifths > 0 ? 'FCGDAEB' : 'BEADGCF';
    const key = order.slice(0, Math.abs(state.fifths)).includes(step) ? Math.sign(state.fifths) : 0;
    const previous = voice.alters.has(position) ? voice.alters.get(position) : key;
    const ties = children(node, 'tie').concat(children(child(node, 'notations'), 'tied'));
    const tie = ties.some(t => t.attrs.type === 'start' || t.attrs.type === 'continue');
    const tieStop = ties.some(t => t.attrs.type === 'stop' || t.attrs.type === 'continue');
    const tiedAcross = tieStop && !voice.alters.has(position) && prevTied && prevTied.get(position) === alter;
    let accidental = '';
    if (!Number.isInteger(alter) || Math.abs(alter) > 2 || (marked && !ALTER.has(marked))) {
      warn('微分音或特殊变音记号无法可靠表达，请核对音高。');
    } else {
      if (marked && ALTER.get(marked) !== alter) warn('临时记号和音高冲突，按音高数值转写。');
      if (tiedAcross) {
        if (marked) accidental = (marked.startsWith('natural-') ? '*' : '') + ACCIDENTALS[alter + 2];
        prevTied.delete(position);
      } else {
        if (marked || alter !== previous) {
          accidental = (marked.startsWith('natural-') ? '*' : '') + ACCIDENTALS[alter + 2];
        }
        voice.alters.set(position, alter);
      }
    }
    return {index, position, octave, alter, accidental, tie};
  }

  function readValue(node, state, warn) {
    const rest = child(node, 'rest'), type = get(node, 'type');
    const duration = Number(get(node, 'duration')) / state.divisions;
    const modification = child(node, 'time-modification');
    const actual = Number(get(modification, 'actual-notes'));
    const normal = Number(get(modification, 'normal-notes'));
    const ratio = actual > 0 && normal > 0 ? normal / actual : 1;
    const full = rest && (rest.attrs.measure === 'yes' ||
      (rest.attrs.measure !== 'no' && !type && state.meter > 0 && Math.abs(duration - state.meter) < 1e-6));
    if (full) return {value: 0, dots: 0, beats: state.meter || duration || 4, full: true};
    let value = VALUES.indexOf(type), dots = children(node, 'dot').length;
    if (dots > 4) { warn('超过四个附点，已截为四个。'); dots = 4; }
    const beats = (v, d) => (4 / Math.pow(2, v)) * (2 - 1 / Math.pow(2, d)) * ratio;
    if (value < 0 && duration > 0) {
      for (let d = dots; d <= 4 && value < 0; d++) {
        value = VALUES.findIndex((_, v) => Math.abs(beats(v, d) - duration) < 1e-6);
        if (value >= 0) dots = d;
      }
    }
    // MusicXML duration may reflect unequal playback (e.g. swung eighths).
    // Only fall back to an unambiguous single beam after value inference.
    if (value < 0 && !type && !rest) {
      const beams = children(node, 'beam');
      if (beams.length === 1 && Number(beams[0].attrs.number ?? 1) === 1 &&
          /^(begin|continue|end)$/.test(get(node, 'beam'))) value = VALUES.indexOf('eighth');
    }
    if (value < 0) { warn('音符时值缺失或超出全音符至 128 分音符范围，已跳过。'); return null; }
    const n = beats(value, dots);
    if (duration && Math.abs(n - duration) > 1e-4) warn('音符类型与时长不一致，优先采用谱面类型。');
    return {value, dots, beats: n, actual, modification};
  }

  function readBarline(node, bar, warn) {
    const repeat = child(node, 'repeat'), ending = child(node, 'ending');
    const style = get(node, 'bar-style');
    const left = node.attrs.location === 'left';
    if (repeat) {
      if (repeat.attrs.direction === 'forward') bar.start += '<7';
      else if (repeat.attrs.direction === 'backward' && !left) bar.end = '<2';
      if (repeat.attrs.times && repeat.attrs.times !== '2') warn('特殊反复次数未标出。');
    } else if (!left && style === 'light-heavy') bar.end = '<K';
    else if (!left && style === 'light-light') bar.end = "<K'";
    else if (!left && (style === 'dotted' || style === 'dashed')) bar.end = 'K';
    if (ending && ending.attrs.type === 'start') {
      if (/^\d{1,3}$/.test(ending.attrs.number)) bar.ending = '#' + ending.attrs.number;
      else warn('复杂反复房号未标出。');
    }
    if (child(node, 'segno') || child(node, 'coda')) warn('跳转与尾声标记未转写。');
  }

  function notation(node, event, voice, warn) {
    const marks = child(node, 'notations');
    if (child(node, 'lyric')) warn('歌词未转写，仅输出音乐符号。');
    if (marks) {
      for (const item of marks.children) {
        if (item.name === 'articulations') {
          for (const art of item.children) {
            if (ARTICULATION.has(art.name)) event.before += ARTICULATION.get(art.name);
            else warn('部分奏法记号未转写。');
          }
        } else if (item.name === 'slur') event.slurs.push(item.attrs);
        else if (item.name === 'fermata') event.after = '<L';
        else if (!['tied', 'tuplet'].includes(item.name))
          warn('指法、装饰音或其他附加记号未完整转写。');
      }
    }
    if (event.modification) {
      const tuples = children(marks, 'tuplet');
      const count = event.actual;
      if (!Number.isInteger(count) || count < 2 || count > 99 || tuples.length > 2) {
        warn('复杂连音组未转写。');
      } else {
        const start = tuples.some(t => t.attrs.type === 'start');
        if (start || !voice.group) {
          event.group = count === 3 ? '2' : '_' + count + "'";
          voice.group = count;
        }
        voice.group--;
        if (tuples.some(t => t.attrs.type === 'stop')) voice.group = 0;
      }
    } else voice.group = 0;
  }

  const DYNAMIC_RE = /^(?:p{1,6}|f{1,6}|mp|mf|sf|sfp|sfpp|fp|rf|rfz|sfz|sffz|fz|pf|sfzp)$/;

  function restsForBeats(total) {
    if (!(total > 1e-5) || total > 64) return null;
    const parts = [];
    let rem = total;
    for (let guard = 0; guard < 8 && rem > 1e-5; guard++) {
      let picked = null;
      for (let v = 0; v < VALUES.length && !picked; v++) {
        for (const dots of [2, 1, 0]) {
          const b = (4 / Math.pow(2, v)) * (2 - 1 / Math.pow(2, dots));
          if (b <= rem + 1e-5) { picked = {value: v, dots, beats: b}; break; }
        }
      }
      if (!picked) return null;
      parts.push(picked);
      rem -= picked.beats;
    }
    return Math.abs(rem) < 1e-4 ? parts : null;
  }

  function readBar(measure, state, staff, index, warn) {
    const bar = {measure: index + 1, signature: '', start: '', end: '', ending: '', voices: []};
    const voices = new Map();
    const prevTiedMap = state.tiedAlters || new Map();
    const voiceTied = new Map();
    const getVoice = id => {
      if (!voices.has(id)) {
        voices.set(id, {id, events: [], alters: new Map(), beats: 0, group: 0, graceSlurs: new Set()});
        const prev = prevTiedMap.get(id);
        voiceTied.set(id, prev ? new Map(prev) : new Map());
      }
      return voices.get(id);
    };
    const appendForward = (voice, fBeats) => {
      warn('存在未记谱的空拍，需校对各声部节奏。');
      const rests = restsForBeats(fBeats);
      if (!rests) return;
      for (const r of rests) {
        voice.events.push(Object.assign(r, {
          pitches: [], dynamic: '', slurs: [], before: '', after: '', group: '', slur: ''
        }));
        voice.beats += r.beats;
      }
    };
    let pendingForward = [];
    let dynamic = '';
    for (const node of measure.children) {
      if (node.name === 'attributes') {
        const signature = attributes(node, state, staff, warn);
        if (voices.size && signature) warn('小节中途的拍号或调号变化已移至小节开头。');
        bar.signature += signature;
        continue;
      }
      if (node.name === 'barline') { readBarline(node, bar, warn); continue; }
      if (node.name === 'backup') {
        pendingForward = pendingForward.filter(f => f.explicitStaff);
        continue;
      }
      if (node.name === 'forward') {
        const fStaff = get(node, 'staff');
        if (fStaff && Number(fStaff) !== staff) continue;
        const fBeats = Number(get(node, 'duration')) / state.divisions;
        const fVoice = get(node, 'voice');
        if (fStaff && fVoice) appendForward(getVoice(fVoice), fBeats);
        else pendingForward.push({beats: fBeats, voiceId: fVoice, explicitStaff: !!fStaff});
        continue;
      }
      if (node.name === 'harmony' || node.name === 'figured-bass') warn('和弦文字或数字低音标记未转写。');
      if (node.name === 'direction' && onStaff(node, staff)) {
        for (const t of children(node, 'direction-type')) {
          for (const d of t.children) {
            if (d.name !== 'dynamics' || Number(get(node, 'offset'))) {
              warn('速度、文字、踏板或其他演奏指示未完整转写。');
              continue;
            }
            for (const mark of d.children) {
              const token = mark.name === 'other-dynamics' ? (mark.text || '').trim().toLowerCase() : mark.name;
              if (DYNAMIC_RE.test(token)) dynamic += '>' + token.toUpperCase();
              else warn('部分力度记号未转写。');
            }
          }
        }
      }
      if (node.name !== 'note') continue;
      if (!onStaff(node, staff)) {
        pendingForward = pendingForward.filter(f => f.explicitStaff);
        continue;
      }
      if (child(node, 'grace')) {
        warn('倚音暂未转写。');
        const gid = get(node, 'voice') || '1';
        const gMarks = child(node, 'notations');
        if (gMarks) {
          for (const item of gMarks.children) {
            if (item.name === 'slur' && item.attrs.type === 'start')
              getVoice(gid).graceSlurs.add(item.attrs.number || '1');
          }
        }
        continue;
      }
      if (child(node, 'unpitched')) { warn('无固定音高的打击乐音符已跳过。'); continue; }
      if (child(node, 'cue')) warn('提示音已按普通音符转写。');
      const id = get(node, 'voice') || '1';
      const voice = getVoice(id);
      if (pendingForward.length) {
        const remaining = [];
        for (const f of pendingForward) {
          if (!f.voiceId || f.voiceId === id) appendForward(voice, f.beats);
          else remaining.push(f);
        }
        pendingForward = remaining;
      }
      const rest = child(node, 'rest');
      const value = readValue(node, state, warn);
      if (!value) continue;
      const pitch = rest ? null : readPitch(node, voice, state, warn, voiceTied.get(id));
      if (!rest && !pitch) continue;
      if (child(node, 'chord')) {
        const head = voice.events[voice.events.length - 1];
        if (head && head.pitches.length && pitch) {
          if (value.value !== head.value || value.dots !== head.dots)
            warn('不等时值和弦按首音时值处理。');
          head.pitches.push(pitch);
          const marks = child(node, 'notations');
          if (marks) {
            for (const item of marks.children) {
              if (item.name === 'slur') {
                const key = (item.attrs.type || '') + ':' + (item.attrs.number || '1');
                if (!head.slurs.some(s => (s.type || '') + ':' + (s.number || '1') === key))
                  head.slurs.push(item.attrs);
              } else if (item.name !== 'tied') {
                warn('和弦附属音的表情及连线请人工核对。');
              }
            }
          }
          continue;
        }
        warn('和弦缺少首音，已按单音处理。');
      }
      const event = Object.assign(value, {
        pitches: pitch ? [pitch] : [], dynamic, slurs: [], before: '', after: '', group: '', slur: ''
      });
      dynamic = '';
      notation(node, event, voice, warn);
      if (voice.graceSlurs.size) {
        event.slurs = event.slurs.filter(s => {
          const sid = s.number || '1';
          if (s.type === 'stop' && voice.graceSlurs.has(sid)) {
            voice.graceSlurs.delete(sid);
            return false;
          }
          return true;
        });
        voice.graceSlurs.clear();
      }
      voice.events.push(event);
      voice.beats += value.beats;
    }
    for (const f of pendingForward) {
      if (f.explicitStaff || voices.size === 1) {
        const target = f.voiceId && voices.has(f.voiceId) ? voices.get(f.voiceId)
          : voices.size === 1 ? voices.values().next().value : null;
        if (target) appendForward(target, f.beats);
        else warn('存在未记谱的空拍，需校对各声部节奏。');
      }
    }
    if (dynamic) warn('小节末尾的力度标记未附到音符。');
    const ascending = state.ascending === undefined ? staff > 1 : state.ascending;
    const order = ascending ? 1 : -1;
    const nextTied = new Map();
    for (const voice of voices.values()) {
      if (!voice.events.length) continue;
      let sum = 0, count = 0;
      for (const e of voice.events) {
        e.pitches.sort((a, b) => order * (a.position - b.position));
        if (e.pitches.length) { sum += e.pitches[0].position; count++; }
      }
      const lastEvent = voice.events[voice.events.length - 1];
      if (lastEvent && lastEvent.pitches.length) {
        const map = new Map();
        for (const p of lastEvent.pitches) {
          if (p.tie && Number.isInteger(p.alter)) map.set(p.position, p.alter);
        }
        if (map.size) nextTied.set(voice.id, map);
      }
      voice.height = count ? sum / count : 0;
      bar.voices.push(voice);
    }
    state.tiedAlters = nextTied;
    if (bar.voices.length > 1) {
      bar.voices.sort((a, b) => order * (a.height - b.height));
      if (bar.voices.some(v => Math.abs(v.beats - bar.voices[0].beats) > 1e-4))
        warn('不同声部时值不齐，已用整小节并行记法，请校对空拍和起始位置。');
    }
    if (state.meter && measure.attrs.implicit !== 'yes' && bar.voices.some(v =>
      Math.abs(v.beats - state.meter) > 1e-4 && (index > 0 || v.beats > state.meter)))
      warn('有小节总时值与拍号不一致，请检查漏音或弱起。');
    return bar;
  }

  // NIM §§6-2/3. Resolve slurs only within the same voice and staff.
  function markSlurs(bars, warn) {
    const streams = new Map();
    for (const bar of bars) for (const v of bar.voices) {
      if (!streams.has(v.id)) streams.set(v.id, {notes: [], open: new Map()});
      const {notes, open} = streams.get(v.id);
      for (const e of v.events) {
        if (!e.pitches.length) continue;
        const i = notes.push(e) - 1;
        for (const s of e.slurs) {
          if (s.type !== 'stop') continue;
          const id = s.number || '1';
          const first = open.get(id);
          if (first === undefined || first === i) { warn('未能匹配的连奏线已略过。'); continue; }
          if (i - first < 4) {
            for (let n = first; n < i; n++) notes[n].slur += 'C';
          } else {
            notes[first].before = ';B' + notes[first].before;
            e.slur += '^2';
          }
          open.delete(id);
        }
        for (const s of e.slurs) {
          if (s.type === 'start') open.set(s.number || '1', i);
        }
      }
    }
    for (const v of streams.values()) if (v.open.size) warn('未能匹配的连奏线已略过。');
  }

  // NIM §§1-10, 5-1 to 5-7 and 6-13 to 6-16.
  function octaveRequired(previous, pitch) {
    if (!previous) return true;
    const distance = Math.abs(previous.position - pitch.position);
    return distance >= 5 || (distance >= 3 && previous.octave !== pitch.octave);
  }
  function eventCells(event, previous, change) {
    const pitches = event.pitches, head = pitches[0];
    const chordTie = pitches.length > 1 && pitches.every(n => n.tie);
    let cells = change + event.group + event.before;
    if (head) {
      cells += head.accidental;
      if (octaveRequired(previous, head)) cells += OCTAVES[head.octave];
    }
    cells += CELLS[event.value % 4][head ? head.index : 7] + "'".repeat(event.dots);
    cells += event.slur;
    if (head && head.tie && !chordTie) cells += '@C';
    for (let j = 1; j < pitches.length; j++) {
      const next = pitches[j];
      const delta = Math.abs(next.position - head.position);
      const gap = Math.abs(next.position - pitches[j - 1].position);
      cells += next.accidental;
      if (!gap || (j === 1 ? gap > 7 : gap >= 7)) cells += OCTAVES[next.octave];
      cells += '-/+#903'[delta % 7];
      if (next.tie && !chordTie) cells += '@C';
    }
    return cells + (chordTie ? '.C' : '') + event.after;
  }

  const dotAfter = (prefix, next) => prefix && (BRF.indexOf(next[0]) & 7) ? prefix + "'" : prefix;

  // NIM §1-7: consecutive full bars of silence use MM, MMM, then #DM,
  // #EM, ... . Do not combine through a repeat, key change, dynamic or rest
  // with a fermata. Keep the source measure count for the caller.
  function combineRests(bars) {
    const groups = [];
    for (const bar of bars) {
      const events = bar.voices.length === 1 && bar.voices[0].events;
      const e = events && events.length === 1 && events[0];
      if (!e || !e.full || e.dynamic || e.before || e.after || bar.start || bar.ending) {
        groups.push(bar);
        continue;
      }
      const prev = groups[groups.length - 1];
      if (prev && prev.restCount && !prev.end && !bar.signature) {
        prev.restCount++;
        prev.end = bar.end;
      } else groups.push(Object.assign({restCount: 1}, bar));
    }
    return groups;
  }

  // Keep pitch and value-distinction context until an actual line break is
  // chosen. Each indivisible token is one rest, note or chord with its signs.
  function tokensForBar(bar) {
    if (bar.restCount > 1) {
      const s = counted(bar.restCount, 'M');
      return [{render: () => ({s, pitch: null, small: false})}];
    }
    const tokens = [];
    for (const voice of bar.voices) {
      for (let i = 0; i < voice.events.length; i++) {
        const e = voice.events[i];
        const isSmall = e.value >= 4;
        const initial = !tokens.length;
        const reset = !i && (!initial || bar.signature || bar.start || bar.ending || bar.voices.length > 1);
        const resetValue = !i && (!initial || bar.voices.length > 1);
        tokens.push({
          render(prev, newLine, prevSmall) {
            if (reset || e.dynamic) prev = null;
            const curSmall = newLine || resetValue ? false : !!prevSmall;
            const change = curSmall === isSmall ? '' : isSmall ? ',<1' : '^<1';
            let s = eventCells(e, prev, change);
            s = dotAfter(e.dynamic, s) + s;
            if (initial) s = bar.start + dotAfter(bar.ending, s) + s;
            else if (!i) s = '<>' + s;
            return {s, pitch: e.pitches[0] || prev, small: isSmall};
          }
        });
      }
    }
    return tokens;
  }

  function layout(bars, width, warn, sheet) {
    const lines = [], barRanges = [];
    let line = '', pitch = null, small = false, cellCount = 0;
    const flush = () => {
      if (line) { lines.push(line); cellCount += line.length; }
      line = ''; pitch = null; small = false;
    };
    const record = (bar, start, end, barBrf) => {
      const span = bar.restCount || 1;
      const unicode = unicodeFromBrf(barBrf);
      for (let m = 0; m < span; m++) {
        barRanges.push({measure: bar.measure + m, start, end, brf: barBrf, unicode});
      }
    };
    for (let k = 0; k < bars.length; k++) {
      const bar = bars[k];
      if (bar.signature) {
        flush();
        if (bar.signature.length > width) warn('调号和拍号组合超过行宽，请调大每行方数。');
        if (sheet) sheet.signs.add(lines.length);
        lines.push(bar.signature);
        cellCount += bar.signature.length;
      }
      const tokens = tokensForBar(bar);
      if (!tokens.length) {
        warn('所选谱表有小节缺少可转写内容，已跳过，请与原谱核对。');
        pitch = null; small = false;
        continue;
      }
      const suffix = bar.end;
      if (line) {
        // Try adding the complete measure before choosing an earlier break.
        let probe = line + ' ', p = pitch, sm = small, barBrf = '';
        for (const token of tokens) {
          const part = token.render(p, false, sm);
          probe += part.s;
          barBrf += part.s;
          p = part.pitch;
          sm = part.small;
          if (probe.length + suffix.length > width) break;
        }
        if (probe.length + suffix.length <= width) {
          const start = cellCount + line.length + 1;
          line = probe + suffix;
          record(bar, start, cellCount + line.length, barBrf + suffix);
          pitch = p;
          small = sm;
          if (suffix || bar.voices.length > 1) { pitch = null; small = false; }
          continue;
        }
        flush();
      }
      // Re-render at a real line start. A new octave mark may change the
      // length. Tactile sheets keep a whole bar or report it to the reader.
      if (sheet) {
        let length = suffix.length, prev = null, sm = false;
        for (let j = 0; j < tokens.length; j++) {
          const cell = tokens[j].render(prev, !j, sm);
          length += cell.s.length;
          prev = cell.pitch;
          sm = cell.small;
        }
        if (length > width) sheet.fail('第 '+bar.sourceIndex+' 小节需要 '+length+' 方，正文只有 '+width+' 方。请增加每行方数或减小装订边，未拆开小节。',
          'Bar '+bar.sourceIndex+' needs '+length+' cells but only '+width+' fit. Increase the width or reduce the margin. The bar was not split.');
      }
      const start = cellCount + line.length;
      let barBrf = '';
      for (let j = 0; j < tokens.length; j++) {
        const tail = j === tokens.length - 1 ? suffix : '"';
        let part = tokens[j].render(pitch, !line, small);
        if (line && line.length + part.s.length + tail.length > width) {
          line += '"'; // dot 5, unfinished measure, NIM §14-8
          barBrf += '"';
          flush();
          part = tokens[j].render(null, true, false);
        }
        if (part.s.length + tail.length > width) warn('个别符号组合超过行宽，为保持完整未拆分。');
        line += part.s;
        barBrf += part.s;
        pitch = part.pitch;
        small = part.small;
      }
      line += suffix;
      record(bar, start, cellCount + line.length, barBrf + suffix);
      if (suffix || bar.voices.length > 1) { pitch = null; small = false; }
    }
    flush();
    return {brf: lines.join('\r\n'), barRanges};
  }

  // Restore only persistent attributes from earlier measures. Do not render
  // those notes or carry their accidentals, octave context or local warnings
  // into the excerpt. Chord direction follows the initial clef (NIM §5-10).
  function restoreContext(measures, before, state, staff, warn) {
    const active = new Map();
    for (let i = 0; i < before; i++) {
      for (const node of children(measures[i], 'attributes')) {
        for (const item of node.children) {
          if (!ownStaff(item, staff)) continue;
          if (item.name === 'clef' && active.has('clef')) continue;
          if (['divisions', 'clef', 'key', 'time', 'transpose'].includes(item.name))
            active.set(item.name, item);
        }
      }
    }
    // If the first selected measure replaces an attribute immediately, the
    // old value and any warnings it caused are irrelevant to this excerpt.
    for (const node of measures[before].children) {
      if (node.name === 'note' && onStaff(node, staff)) break;
      if (node.name !== 'attributes') continue;
      for (const item of node.children) {
        if (item.name !== 'clef' && ownStaff(item, staff)) active.delete(item.name);
      }
    }
    attributes({children: Array.from(active.values())}, state, staff, warn);
  }

  // fromBar/toBar are inclusive 1-based positions in the selected part, not
  // MusicXML's free-form measure number labels. Omit either bound to extend
  // the selection to the corresponding end of the score.
  function convert(xml, options) { return transcribe(xml, options); }

  function transcribe(xml, options, sheet) {
    const {part = 0, staff = 1, width = 32} = options || {};
    const {nodes, parts} = readScore(xml);
    const index = Number(part), selected = Number(staff);
    if (!Number.isInteger(index) || !nodes[index]) throw translatedError('请选择有效声部。');
    if (!Number.isInteger(selected) || selected < 1 || selected > parts[index].staves)
      throw translatedError('请选择有效谱表。');
    if (!Number.isInteger(Number(width)) || width < 8 || width > 200) throw translatedError('每行方数应为 8 至 200 的整数。');
    const source = children(nodes[index], 'measure');
    const totalMeasures = source.length;
    if (!totalMeasures) throw translatedError('所选谱表没有可转写的音符或休止符，请更换谱表或检查乐谱。');
    const bound = (value, fallback) => value === undefined ? fallback :
      typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim())) ? Number(value) : NaN;
    const fromBar = bound(options?.fromBar, 1);
    const toBar = bound(options?.toBar, totalMeasures);
    if (!Number.isInteger(fromBar) || !Number.isInteger(toBar) ||
        fromBar < 1 || fromBar > toBar || toBar > totalMeasures)
      throw translatedError('小节范围无效。请从 1 开始按顺序选择，结束小节不能超过当前声部的总小节数。');
    const isExcerpt = fromBar !== 1 || toBar !== totalMeasures;
    const state = {divisions: 1, fifths: 0, time: '', meter: 0, tiedAlters: new Map()};
    const warnings = new Set();
    const warn = msg => warnings.add(msg);
    if (isExcerpt) warn('当前为乐谱节选。跨出选区的延音线、连奏线和反复记号请对照原谱核对。');
    if (fromBar > 1) restoreContext(source, fromBar - 1, state, selected, warn);
    const bars = [];
    for (let i = fromBar - 1; i < toBar; i++) {
      const bar = readBar(source[i], state, selected, i, warn);
      if (fromBar > 1 && !bars.length) {
        // Begin with the effective signatures, without cancellation signs
        // for a previous key which is outside the selection.
        bar.signature = counted(Math.abs(state.fifths), state.fifths > 0 ? '%' : '<') + state.time;
      }
      if (sheet) bar.sourceIndex=i+1;
      bars.push(bar);
    }
    const last = bars.slice().reverse().find(b => b.voices.length);
    if (!last && isExcerpt) throw translatedError('所选小节没有可转写的音符或休止符，请调整范围或切换谱表。');
    if (!last) throw translatedError('所选谱表没有可转写的音符或休止符，请更换谱表或检查乐谱。');
    if (toBar === totalMeasures && last.end !== '<2') last.end = '<K';
    markSlurs(bars, warn);
    const {brf, barRanges} = layout(combineRests(bars), Number(width), warn, sheet);
    return {unicode: unicodeFromBrf(brf), brf, barRanges, warnings: Array.from(warnings,localize), parts,
      measures: bars.length, totalMeasures, fromBar, toBar, isExcerpt};
  }

  // Width includes the additional file margin. Leave it at zero when the
  // embosser adds its own binding space. FF separates pages, never ends a job.
  function emboss(xml, options = {}) {
    const {cells=32, lines=25, gutter=3, numbered=true, duplex=false, spacing=1, english=false}=options;
    const fail = (zh,en) => { throw new Error(english ? en : zh); };
    if (![cells,lines,gutter,spacing].every(Number.isInteger) || cells<20 || cells>48 ||
        lines<8 || lines>40 || gutter<0 || gutter>6 || ![1,2].includes(spacing))
      fail('每行 20 至 48 方，每页 8 至 40 行，装订边 0 至 6 方，行距 1 或 2 行，请填写整数。',
        'Use whole numbers. Set 20–48 cells, 8–40 lines, a 0–6 cell margin and spacing of 1 or 2.');
    const bodyWidth=cells-gutter;
    const sheet={signs:new Set(), fail};
    const result=transcribe(xml,{...options,width:bodyWidth},sheet);
    const music=result.brf.split('\r\n');
    if (music.some(row=>row.length>bodyWidth)) fail('调号或拍号组合超出正文宽度，请增加每行方数。','A signature exceeds the available width. Increase the cell count.');
    const pages=[];
    let i=0;
    while (i<music.length) {
      const even=duplex && pages.length%2===1;
      const margin=even ? '' : ' '.repeat(gutter);
      const rows=[];
      if (numbered) rows.push(margin+upper(pages.length+1).padStart(bodyWidth,' '),'');
      let count=0;
      while (i<music.length) {
        const next=rows.length+(count ? spacing-1 : 0);
        const withBar=sheet.signs.has(i) && i+1<music.length;
        if (next+(withBar ? spacing : 0)>=lines) break;
        if (next>rows.length) rows.push('');
        rows.push(margin+music[i++]);
        count++;
      }
      pages.push(rows);
    }
    const brf=pages.map(rows=>rows.join('\r\n')).join('\f');
    return {pages,brf,bodyWidth,cells,lines,duplex,gutter,warnings:result.warnings};
  }

  // A4 visual proof. ASCII-only PDF keeps byte offsets identical over the
  // Android text bridge. Each dot pattern is a reusable vector form.
  function proofPdf(sheet, firstOnly=false) {
    const {cells,lines,duplex,gutter}=sheet;
    const pages=firstOnly ? sheet.pages.slice(0,1) : sheet.pages;
    const objs=['','', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    const add=value=>objs.push(value);
    const stream=(value,extra='')=>'<< '+extra+' /Length '+value.length+' >>\nstream\n'+value+'\nendstream';
    const forms=new Map();
    function form(mask) {
      if (forms.has(mask)) return;
      let dots='';
      for (let i=0;i<6;i++) if (mask&(1<<i)) {
        const x=i<3?5:12, y=21-i%3*7;
        dots+='q 1 0 0 1 '+x+' '+y+' cm 2 0 m 2 1.105 1.105 2 0 2 c -1.105 2 -2 1.105 -2 0 c '+
          '-2 -1.105 -1.105 -2 0 -2 c 1.105 -2 2 -1.105 2 0 c f Q\n';
      }
      forms.set(mask,add(stream(dots,'/Type /XObject /Subtype /Form /BBox [0 0 17 28] /Resources << >>')));
    }
    const scale=Math.min(1,547/(17*cells),756/(28*lines));
    const left=(595-17*cells*scale)/2, top=(842+28*lines*scale)/2;
    const ids=[];
    let bytes=0;
    for (const [p,rows] of pages.entries()) {
      const right=duplex && p%2===1;
      let ops='q '+scale.toFixed(6)+' 0 0 '+scale.toFixed(6)+' '+left.toFixed(3)+' '+top.toFixed(3)+' cm\n';
      if (gutter) {
        const x=(right ? cells-gutter : gutter)*17;
        ops+='q 0.75 G 0.6 w [3 5] 0 d '+x+' 0 m '+x+' '+(-28*lines)+' l S Q\n';
      }
      for (const row of rows) {
        ops+='1 0 0 1 0 -28 cm q\n';
        let prev=0;
        for (let i=0;i<row.length;i++) {
          const mask=BRF.indexOf(row[i]);
          if (mask<=0) continue;
          form(mask);
          ops+='1 0 0 1 '+(i-prev)*17+' 0 cm /C'+mask+' Do\n';
          prev=i;
        }
        ops+='Q\n';
      }
      ops+='Q\nBT /F 9 Tf 30 21 Td (ScoreBraille   /   Visual proof only   /   '+cells+' x '+lines+
        '   /   '+(gutter ? (right?'Right':'Left')+' margin '+gutter : 'No added margin')+
        '   /   '+(p+1)+' of '+sheet.pages.length+') Tj ET\n';
      bytes+=ops.length;
      if (bytes>12000000) throw new Error(localize('校样过长，请选择较短的节选。'));
      const content=add(stream(ops));
      ids.push(add('<< /Type /Page /Parent 2 0 R /Contents '+content+' 0 R >>'));
    }
    const resources=Array.from(forms,([m,id])=>'/C'+m+' '+id+' 0 R').join(' ');
    objs[0]='<< /Type /Catalog /Pages 2 0 R >>';
    objs[1]='<< /Type /Pages /MediaBox [0 0 595 842] /Resources << /Font << /F 3 0 R >> /XObject << '+resources+
      ' >> >> /Kids ['+ids.map(n=>n+' 0 R').join(' ')+'] /Count '+ids.length+' >>';
    let pdf='%PDF-1.4\n', xref='0000000000 65535 f \n';
    objs.forEach((value,i)=>{
      xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n';
      pdf+=(i+1)+' 0 obj\n'+value+'\nendobj\n';
    });
    const offset=pdf.length;
    return pdf+'xref\n0 '+(objs.length+1)+'\n'+xref+'trailer\n<< /Size '+(objs.length+1)+
      ' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n';
  }

  return Object.freeze({convert, emboss, proofPdf, inspect: xml => readScore(xml).parts, unicodeFromBrf});
});
