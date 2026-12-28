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

test('speech announces MusicXML dynamics, articulations and fermata in Chinese and English', () => {
  const dyn = el('direction',[el('direction-type',[el('dynamics',[el('mf')])])]);
  const n1 = el('note',[pitch,el('type','quarter'),el('notations',[
    el('articulations',[el('staccato'),el('accent')]),el('fermata')
  ])]);
  const root = el('score-partwise',[el('part',[el('measure',[attrs,dyn,n1])])]);
  const xml = serialize(root);
  const env = {self:{}, TextDecoder, DOMParser: class {
    parseFromString() { return {documentElement:root,querySelector:()=>null}; }
  }};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/engine-i18n.js'),'utf8'), env);
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/score.js'),'utf8'), env);
  const notes = env.self.Score.readNotes(xml, 0, 1);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].dynamic, 'mf');
  assert.deepEqual(Array.from(notes[0].articulations), ['staccato', 'accent']);
  assert.equal(notes[0].fermata, true);
  assert.equal(env.self.Score.describe(notes[0]), 'C 4，四分音符，力度 mf，顿音、重音，延长记号');
  assert.equal(env.EngineI18n.describe(notes[0]), 'C 4, quarter note, dynamic mf, staccato, accent, fermata');
  assert.equal(convert(xml).brf, '#C4\r\n>MF\'8.8"?<L<K');
});

test('readXML decodes UTF-16LE/BE BOM files and ignores commented rootfiles in MXL archives', async () => {
  const env = {self:{}, TextDecoder};
  vm.runInNewContext(fs.readFileSync(require.resolve('../web/score.js'),'utf8'), env);
  const sample = '<?xml version="1.0"?><score-partwise><part id="P1"/></score-partwise>';
  const le = new Uint8Array(2 + sample.length * 2);
  le[0] = 0xff; le[1] = 0xfe;
  for (let i = 0; i < sample.length; i++) { le[2 + 2 * i] = sample.charCodeAt(i); }
  assert.equal(await env.self.Score.readXML(le.buffer), sample);
  const be = new Uint8Array(2 + sample.length * 2);
  be[0] = 0xfe; be[1] = 0xff;
  for (let i = 0; i < sample.length; i++) { be[3 + 2 * i] = sample.charCodeAt(i); }
  assert.equal(await env.self.Score.readXML(be.buffer), sample);
  function crc32(b) {
    let c = -1;
    for (const x of b) { c ^= x; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); }
    return (c ^ -1) >>> 0;
  }
  function zip(entries) {
    const locals = [], centrals = [];
    let offset = 0;
    for (const [name, content] of entries) {
      const nb = Buffer.from(name, 'utf8'), cb = Buffer.from(content, 'utf8'), crc = crc32(cb);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(cb.length, 18); lh.writeUInt32LE(cb.length, 22); lh.writeUInt16LE(nb.length, 26);
      locals.push(lh, nb, cb);
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt32LE(crc, 16);
      ch.writeUInt32LE(cb.length, 20); ch.writeUInt32LE(cb.length, 24);
      ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
      centrals.push(ch, nb);
      offset += lh.length + nb.length + cb.length;
    }
    const cd = Buffer.concat(centrals);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16);
    const buf = Buffer.concat([...locals, cd, eocd]);
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  const container = '<container><rootfiles><!-- <rootfile full-path="wrong.xml"/> -->' +
    '<rootfile full-path="a&amp;b&#x20;score.xml"/></rootfiles></container>';
  const mxl = zip([['META-INF/container.xml', container], ['a&b score.xml', sample]]);
  assert.equal(await env.self.Score.readXML(mxl), sample);
});
