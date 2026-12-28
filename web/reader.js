// Sequential text-to-speech for ScoreBraille. The host supplies the speech
// implementation. Each promise must settle when playback finishes or fails.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./score.js'));
  else root.ScoreReader = factory(root.Score);
})(typeof self !== 'undefined' ? self : this, function (Score) {
  'use strict';

  const english = () => typeof document !== 'undefined' && /^en(?:-|$)/i.test(document.documentElement.lang);
  function lineOf(note) {
    const i = note.sourceStaff ?? note.staff;
    return Number.isInteger(i) && i >= 0 ? i + 1 : null;
  }
  const reasons = {
    rescan:['整行重新识别，请核对声部和音符','line rescanned, check the part and note'],
    pitch:['音高不一致','pitch differs'], rhythm:['时值不一致','duration differs'],
    missing:['可能多读了这个音','possible extra note'], gap:['附近可能漏音','possible missing note nearby'],
    multiple:['多项识别结果不一致','several results differ']
  };
  function describe(n) {
    const name=Score.describe(n);
    if (!n.review || n.reviewed) return name;
    if (typeof Locale!=='undefined' && Locale.extra?.())return name+Locale.review(n.review);
    const reason=reasons[n.review] || reasons.multiple;
    return name+(english()?', check, '+reason[1]:'，待核对，'+reason[0]);
  }
  function seekReview(notes, from, direction, byBar=false) {
    for(let offset=1; offset<=notes.length; offset++) {
      const i=(from+direction*offset+notes.length)%notes.length;
      if(notes[i].review && !notes[i].reviewed && (!byBar || notes[i].measure!==notes[from]?.measure)) return i;
    }
    return -1;
  }

  // MusicXML records have a measure but no image row. A line break in a
  // scan always starts a new segment, even if the bar number did not change.
  function segment(notes, start, previousLine, details, measureLabel) {
    const en = english(), note = notes[start];
    const local=typeof Locale!=='undefined' && Locale.extra?.();
    const line = lineOf(note), measure = note.measure;
    const parts = [];
    if (line !== null && line !== previousLine)
      parts.push(local ? Locale.term('第 {1} 行',line) : en ? 'Line ' + line : '第 ' + line + ' 行');
    if (measure != null)
      parts.push(measureLabel?.(measure) || (local ? Locale.term('第 {1} 小节',measure) : en ? 'Measure ' + measure : '第 ' + measure + ' 小节'));
    const separator = local ? Locale.term('。') : en ? '. ' : '。';
    let end = start, size = parts.join(separator).length;
    while (end < notes.length) {
      const n = notes[end];
      if (n.measure !== measure || lineOf(n) !== line) break;
      const label = details ? describe(n) : Score.describe(n);
      // Very dense or unmetered scores may exceed speech service limits.
      // Only subdivide at note boundaries, keeping the source indices.
      if (end > start && size + label.length + 3 > 600) break;
      parts.push(label);
      size += label.length + separator.length;
      end++;
    }
    return {end, line, text:parts.join(separator) + (local ? separator.trimEnd() : en ? '.' : '。')};
  }

  function create({speakSegment, measureLabel, beforeLine, detailed = () => true, stopVoice = () => {}, onPosition = () => {}, onState = () => {}}) {
    if (typeof speakSegment !== 'function') throw new TypeError('speakSegment must be a function');
    let notes = [], position = 0, firstIndex = 0, state = 'stopped', generation = 0, cancel = null, preface = '';

    function update(next, error) {
      state = next;
      onState(next, error);
    }

    // Cancel our wait before asking the device to stop. Some TTS engines
    // never invoke their completion handler for interrupted utterances.
    function interrupt() {
      generation++;
      if (cancel) {
        const release = cancel;
        cancel = null;
        release();
        stopVoice();
      }
    }

    async function play() {
      const id = generation;
      let previousLine = null;
      try {
        update('playing');
        while (id === generation && position < notes.length) {
          // An interrupted warning must finish before we move the note cursor.
          const part = preface ? null : segment(notes, position, previousLine, detailed(), measureLabel);
          if (part) {
            // Attach a warning to the same utterance as the destination.
            // If interrupted, both are retried together on resume.
            if (position>firstIndex && notes[position-1].staff!==notes[position].staff) {
              const prefix=beforeLine?.(notes[position-1].staff,notes[position].staff);
              if(prefix)part.text=prefix+part.text;
            }
            onPosition(position);
          }
          if (id !== generation) return;
          const cancelled = new Promise(resolve => { cancel = resolve; });
          await Promise.race([speakSegment(part ? part.text : preface), cancelled]);
          // A stale Android/browser callback cannot resume a paused or
          // replaced score, change its position or report an old error.
          if (id !== generation) return;
          cancel = null;
          if (!part) { preface = ''; continue; }
          previousLine = part.line;
          position = part.end;
        }
        if (id === generation) {
          notes = [];
          update('ended');
        }
      } catch (error) {
        if (id !== generation) return;
        cancel = null;
        notes = [];
        update('error', error instanceof Error ? error : new Error(String(error)));
      }
    }

    function start(items, index = 0, warning = '') {
      interrupt();
      preface = warning;
      if (!Array.isArray(items) || !Number.isInteger(index) || index < 0 || index >= items.length) {
        notes = [];
        update('error', new RangeError(english() ? 'Select an available starting note.' : '请选择可用的起始音符。'));
        return Promise.resolve();
      }
      notes = items.slice();
      firstIndex = position = index;
      return play();
    }
    function pause() {
      if (state !== 'playing') return;
      interrupt();
      update('paused');
    }
    function resume() {
      if (state !== 'paused') return Promise.resolve();
      return play();
    }
    function stop() {
      if (state === 'stopped') return;
      interrupt();
      notes = [];
      preface = '';
      position = 0;
      update('stopped');
    }

    return Object.freeze({start, pause, resume, stop, getState: () => state});
  }
  return Object.freeze({create, describe, seekReview});
});
