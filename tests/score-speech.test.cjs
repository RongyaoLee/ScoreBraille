'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {convert} = require('../web/braille.js');

// Represent each fixture as an element tree. Hand the browser reader the
// resulting DOM shape and the standalone braille reader its serialized XML.
function el(localName, content = '', attrs = {}) {
  return {
    localName, attrs, children:Array.isArray(content) ? content : [],
    textContent:Array.isArray(content) ? '' : String(content),
    getAttribute: key => attrs[key] ?? null
  };
}
function serialize(n) {
  const attr = Object.entries(n.attrs).map(([k,v]) => ' '+k+'="'+v+'"').join('');
  return '<'+n.localName+attr+'>'+n.textContent+n.children.map(serialize).join('')+'</'+n.localName+'>';
}
const attrs = el('attributes', [el('divisions',8),el('time',[el('beats',3),el('beat-type',4)])]);
const pitch = el('pitch',[el('step','C'),el('octave',4)]);
function read(...content) {
  const root = el('score-partwise',[el('part',[el('measure',[attrs,...content])])]);
  const xml = serialize(root);
  const env = {self:{}, TextDecoder, DOMParser: class {
    parseFromString() { return {documentElement:root,querySelector:()=>null}; }
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/score.js'),'utf8'), env);
  const reader = env.self.Score;
  return {spoken:reader.readNotes(xml,0,1).map(reader.describe).join('。'), brf:convert(xml).brf};
}

test('speech recovers a missing written value, augmentation dot and accidental', () => {
  const {spoken,brf} = read(el('note',[pitch,el('duration',12),el('accidental','sharp')]));
  assert.equal(spoken,'升C 4，附点四分音符');
  assert.equal(brf,'#C4\r\n%"?\'<K');
});

test('speech distinguishes full measure silence from a dotted half rest', () => {
  for (const rest of [el('rest','',{measure:'yes'}), el('rest')]) {
    const {spoken,brf} = read(el('note',[rest,el('duration',24)]));
    assert.equal(spoken,'整小节休止符');
    assert.equal(brf,'#C4\r\nM<K');
  }
  const regular = read(el('note',[el('rest','',{measure:'no'}),el('duration',24)]));
  assert.equal(regular.spoken,'附点二分休止符');
  assert.equal(regular.brf,"#C4\r\nU'<K");
});

test('speech identifies tuplet values, ties and notes omitted from the transcription', () => {
  const ratio = el('time-modification',[el('actual-notes',3),el('normal-notes',2)]);
  const {spoken,brf} = read(el('note',[el('grace'),pitch,el('type','eighth')]),
    el('note',[pitch,el('duration',8/3),ratio,el('tie','',{type:'start'})]));
  assert.match(spoken,/倚音.*未转写到盲文/);
  assert.match(spoken,/三连音，C 4，八分音符，延至下一音/);
  assert.equal(brf,'#C4\r\n2"D@C<K');
});
