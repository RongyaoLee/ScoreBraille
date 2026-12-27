'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {convert} = require('../web/braille.js');

// Give both importers the same synthetic, single-pitch rhythm exercises.
function el(localName, value = '', attrs = {}) {
  const children = Array.isArray(value) ? value : [];
  const textContent = Array.isArray(value) ? '' : String(value);
  const attributes = Object.entries(attrs).map(([k,v]) => ' '+k+'="'+v+'"').join('');
  return {localName, children, textContent, getAttribute:k=>attrs[k] ?? null,
    xml:'<'+localName+attributes+'>'+textContent+children.map(c=>c.xml).join('')+'</'+localName+'>'};
}
const pitch = el('pitch',[el('step','C'),el('octave',4)]);
const rest = el('rest');
const beam = (state, number=1) => el('beam',state,{number:String(number)});
const note = (head, units, ...marks) => el('note',[head,el('duration',units),...marks]);
function read(beats, divisions, ...notes) {
  const meter = el('time',[el('beats',beats),el('beat-type',8)]);
  const attributes = el('attributes',[el('divisions',divisions),meter]);
  const root = el('score-partwise',[el('part',[el('measure',[attributes,...notes])],{id:'P1'})]);
  const env = {TextDecoder, document:{documentElement:{lang:'zh-CN'}}, DOMParser:class {
    parseFromString() { return {documentElement:root, querySelector:()=>null}; }
  }};
  for (const file of ['engine-i18n','score']) {
    vm.runInNewContext(fs.readFileSync(require.resolve('../web/'+file+'.js'),'utf8'),env);
  }
  const parsed = Array.from(env.Score.readNotes(root.xml,0,1));
  const zh = parsed.map(env.Score.describe);
  env.document.documentElement.lang = 'en';
  return {...convert(root.xml), zh, en:parsed.map(env.Score.describe)};
}

test('three beamed eighths per compound beat do not acquire triplet signs', () => {
  for (const [beats, signature] of [[6,'#F8'],[9,'#I8'],[12,'#AB8']]) {
    const group = ['begin','continue','end'].map(state => note(pitch,4,beam(state)));
    const result = read(beats,8,...Array(beats/3).fill(group).flat());
    assert.equal(result.brf, signature+'\r\n"'+ 'D'.repeat(beats)+'<K');
    assert.deepEqual(result.zh, Array(beats).fill('C 4，八分音符'));
    assert.deepEqual(result.en, Array(beats).fill('C 4, eighth note'));
    assert.deepEqual(result.warnings, []);
  }
});

test('written and inferred dotted eighths, ordinary eighth rests and whole-bar rests agree', () => {
  const result = read(6,8,note(pitch,6,el('type','eighth'),el('dot')),note(rest,6),
    note(pitch,6),note(rest,6,el('type','eighth'),el('dot')));
  assert.equal(result.brf, "#F8\r\n\"D'X'D'X'<K");
  assert.deepEqual(result.zh, ['C 4，附点八分音符','附点八分休止符','C 4，附点八分音符','附点八分休止符']);
  assert.equal(result.en[1], 'dotted eighth rest');
  assert.deepEqual(result.warnings, []);
  const rests = read(9,8,...Array(9).fill(note(rest,4)));
  assert.equal(rests.brf, '#I8\r\nXXXXXXXXX<K');
  assert.deepEqual(rests.zh, Array(9).fill('八分休止符'));
  assert.equal(read(12,8,note(rest,48)).brf, '#AB8\r\nM<K');
});

test('single beams recover omitted types when unequal playback durations have no written equivalent', () => {
  const result = read(2,6,note(pitch,4,beam('begin')),note(pitch,2,el('beam','end')));
  assert.equal(result.brf, '#B8\r\n"DD<K');
  assert.deepEqual(result.en, ['C 4, eighth note','C 4, eighth note']);
  assert.ok(result.warnings.some(s => s.includes('时长不一致')));
});

test('actual triplets use their time modification before considering the beam', () => {
  const ratio = el('time-modification',[el('actual-notes',3),el('normal-notes',2)]);
  const result = read(2,6,...['begin','continue','end'].map(s => note(pitch,2,ratio,beam(s))));
  assert.equal(result.brf, '#B8\r\n2"DDD<K');
  assert.deepEqual(result.zh, Array(3).fill('三连音，C 4，八分音符'));
  assert.deepEqual(result.warnings, []);
});

test('a beam never replaces explicit or inferable sixteenths or guesses from secondary beams', () => {
  const result = read(2,6,note(pitch,4,el('type','16th'),beam('begin')),
    note(pitch,1.5,beam('continue')),note(pitch,2,beam('end'),beam('backward hook',2)));
  assert.equal(result.brf, '#B8\r\n,<1"YY<K');
  assert.deepEqual(result.zh.slice(0,2), Array(2).fill('C 4，十六分音符'));
  assert.match(result.zh[2], /时值待确认/);
});
