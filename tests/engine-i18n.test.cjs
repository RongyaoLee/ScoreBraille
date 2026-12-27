'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

const files = ['engine-i18n','braille','omr','score'];
function source(name) {
  return readFileSync(require.resolve('../web/' + name + '.js'), 'utf8');
}
function browser(lang) {
  const env = {TextDecoder,document:{documentElement:{lang}}};
  env.self = env;
  for (const name of files) vm.runInNewContext(source(name),env);
  return env;
}

test('engine speech, labels, dots and import errors follow live language changes', async () => {
  const {Score,document,StaffOMR,BrailleMusic} = browser('zh-CN');
  const note = {step:'C',alter:1,octave:4,dots:1,type:'quarter'};
  assert.equal(Score.describe(note),'升C 4，附点四分音符');
  assert.equal(Score.lengths.quarter,'四分');
  assert.equal(Score.dots('⠩'),'1、4、6 点');
  document.documentElement.lang='en';
  assert.equal(Score.describe(note),'C sharp 4, dotted quarter note');
  assert.equal(Score.lengths.quarter,'Quarter');
  assert.equal(Score.describe({rest:true,fullRest:true,type:'whole'}),'full measure rest');
  assert.equal(Score.pitch({rest:true}),'Rest');
  assert.equal(Score.dots('⠩'),'dots 1, 4, 6');
  assert.equal(Score.dots('⠁'),'dot 1');
  assert.equal(Score.dots('⠀'),'blank cell');
  assert.equal(Score.dots('\n'),'new line');
  assert.throws(()=>StaffOMR.toMusicXML([]),/no notes/);
  assert.throws(()=>BrailleMusic.convert(''),/Import a MusicXML/);
  await assert.rejects(Score.readXML(new Uint8Array([80,75,0]).buffer),/MXL archive/);
  document.documentElement.lang='zh-CN';
  assert.equal(Score.pitch({rest:true}),'休');
  assert.throws(()=>StaffOMR.toMusicXML([]),/没有可转换/);
  assert.throws(()=>BrailleMusic.convert(''),/请先导入/);
});

test('switching between English and Chinese preserves BRF and the user’s score', () => {
  const {BrailleMusic,document,EngineI18n} = browser('en-US');
  const xml='<score-partwise><part><measure><note><pitch><step>A</step><octave>4</octave></pitch>' +
    '<type>whole</type><lyric><text>x</text></lyric></note></measure></part></score-partwise>';
  const en=BrailleMusic.convert(xml);
  assert.equal(en.parts[0].name,'Part 1');
  assert.match(en.warnings[0],/Lyrics/);
  document.documentElement.lang='zh-CN';
  const zh=BrailleMusic.convert(xml);
  assert.equal(zh.parts[0].name,'声部 1');
  assert.equal(zh.brf,en.brf);
  assert.equal(zh.unicode,en.unicode);
  assert.equal(EngineI18n.text(en.warnings[0]),zh.warnings[0]);
  assert.equal(require('../web/braille.js').convert(xml).warnings[0],zh.warnings[0]);
});

test('range warnings and errors follow the live language and do not affect music cells', () => {
  const {BrailleMusic,document,EngineI18n}=browser('en');
  const xml='<score-partwise><part><measure><note><rest measure="yes"/></note></measure><measure/></part></score-partwise>';
  const excerpt=BrailleMusic.convert(xml,{toBar:1});
  assert.match(excerpt.warnings[0],/excerpt/);
  assert.throws(()=>BrailleMusic.convert(xml,{fromBar:3}),/Invalid measure range/);
  assert.throws(()=>BrailleMusic.convert(xml,{fromBar:2}),/no transcribable/);
  document.documentElement.lang='zh-CN';
  assert.match(EngineI18n.text(excerpt.warnings[0]),/节选/);
  assert.equal(BrailleMusic.convert(xml,{toBar:1}).brf,excerpt.brf);
});

test('all fixed engine warnings and errors are translated and reversible', () => {
  const {document,EngineI18n}=browser('en');
  const {text,isMeterWarning}=EngineI18n;
  const messages=[
    '第 4 行未识别出音符。',
    '第 1、3、4 等 小节的时值与拍号不符，请核对分节、弱起或漏识别的音符。',
    '第 2 小节的时值与拍号不符。'
  ];
  for (const name of files.slice(1)) {
    for (const m of source(name).matchAll(/'([^'\r\n]*[\u4e00-\u9fff][^'\r\n]*。)'/g)) {
      if (!m[1].startsWith(' ')) messages.push(m[1]);
    }
  }
  const translated=messages.map(text);
  assert.ok(messages.length>=60);
  assert.ok(isMeterWarning(translated[1]) && isMeterWarning(translated[2]));
  for (const en of translated) assert.doesNotMatch(en,/[\u4e00-\u9fff]/);
  document.documentElement.lang='zh';
  assert.deepEqual(translated.map(text),messages);
});
