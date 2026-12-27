// Sequential text-to-speech for ScoreBraille. The host supplies the speech
// implementation. Each promise must settle when playback finishes or fails.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./score.js'));
  else root.ScoreReader = factory(root.Score);
})(typeof self !== 'undefined' ? self : this, function (Score) {
  'use strict';

  const english = () => typeof document !== 'undefined' && /^en(?:-|$)/i.test(document.documentElement.lang);
  const lineOf = note => Number.isInteger(note.staff) && note.staff >= 0 ? note.staff + 1 : null;

  // MusicXML records have a measure but no image row. A line break in a
  // scan always starts a new segment, even if the bar number did not change.
  function segment(notes, start, previousLine) {
    const en = english(), note = notes[start];
    const line = lineOf(note), measure = note.measure;
    const parts = [];
    if (line !== null && line !== previousLine)
      parts.push(en ? 'Line ' + line : '第 ' + line + ' 行');
    if (measure != null)
      parts.push(en ? 'Measure ' + measure : '第 ' + measure + ' 小节');
    const separator = en ? '. ' : '。';
    let end = start, size = parts.join(separator).length;
    while (end < notes.length) {
      const n = notes[end];
      if (n.measure !== measure || lineOf(n) !== line) break;
      const label = Score.describe(n);
      // Very dense or unmetered scores may exceed speech service limits.
      // Only subdivide at note boundaries, keeping the source indices.
      if (end > start && size + label.length + 3 > 600) break;
      parts.push(label);
      size += label.length + separator.length;
      end++;
    }
    return {end, line, text:parts.join(separator) + (en ? '.' : '。')};
  }

  function create({speakSegment, stopVoice = () => {}, onPosition = () => {}, onState = () => {}}) {
    if (typeof speakSegment !== 'function') throw new TypeError('speakSegment must be a function');
    let notes = [], position = 0, state = 'stopped', generation = 0, cancel = null;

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
          const part = segment(notes, position, previousLine);
          onPosition(position);
          if (id !== generation) return;
          const cancelled = new Promise(resolve => { cancel = resolve; });
          await Promise.race([speakSegment(part.text), cancelled]);
          // A stale Android/browser callback cannot resume a paused or
          // replaced score, change its position or report an old error.
          if (id !== generation) return;
          cancel = null;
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

    function start(items, index = 0) {
      interrupt();
      if (!Array.isArray(items) || !Number.isInteger(index) || index < 0 || index >= items.length) {
        notes = [];
        update('error', new RangeError(english() ? 'Select an available starting note.' : '请选择可用的起始音符。'));
        return Promise.resolve();
      }
      notes = items.slice();
      position = index;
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
      position = 0;
      update('stopped');
    }

    return Object.freeze({start, pause, resume, stop, getState: () => state});
  }
  return Object.freeze({create});
});
