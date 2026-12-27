'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');
const {convert, inspect, unicodeFromBrf} = require('../web/braille.js');

// Small synthetic symbols and intervals exercise the notation rules. No
// external score, XML parser, network request, or test framework is needed.
const measure = (content, n = 1) => '<measure number="' + n + '">' + content + '</measure>';
const doc = bars => '<score-partwise><part id="P1">' + bars + '</part></score-partwise>';
const score = (...bars) => doc(bars.map((notes, i) => measure(notes, i + 1)).join(''));
const attrs = items => '<attributes>' + items + '</attributes>';
const key = n => '<key><fifths>' + n + '</fifths></key>';
const time = (beats, type) => '<time><beats>' + beats + '</beats><beat-type>' + type + '</beat-type></time>';
const note = (name, type = 'quarter', extra = '', delta = '') => {
  const pitch = name ? '<pitch><step>' + name[0] + '</step>' +
    (delta !== '' ? '<alter>' + delta + '</alter>' : '') +
    '<octave>' + name[1] + '</octave></pitch>' : '<rest/>';
  return '<note>' + pitch + (type ? '<type>' + type + '</type>' : '') + extra + '</note>';
};
const brf = (...bars) => convert(score(...bars)).brf;
const c = note('C4');

test('CommonJS and browser builds expose the same offline functions', () => {
  const env = {self: {}};
  vm.runInNewContext(readFileSync(require.resolve('../web/braille.js'), 'utf8'), env);
  assert.equal(env.self.BrailleMusic.convert(score(c)).unicode, '⠐⠹⠣⠅');
  assert.equal(env.self.BrailleMusic.inspect(score(c))[0].staves, 1);
});

test('BRF six-dot ASCII is bijective and blank cells and newlines are distinct', () => {
  const alphabet = Array.from({length:64}, (_, i) => String.fromCharCode(32 + i)).join('');
  const mapped = unicodeFromBrf(alphabet);
  assert.match(mapped, /^[\u2800-\u283f]{64}$/);
  assert.equal(new Set(mapped).size, 64);
  assert.equal(unicodeFromBrf(' #D4\r\n%"?'), '⠀⠼⠙⠲\n⠩⠐⠹');
  assert.throws(() => unicodeFromBrf('非 BRF'));
});

test('NIM Table 1A note and rest signs, each as an isolated symbol', () => {
  const rows = ['YZ&=(!)M', 'NOPQRSTU', '?:$]\\[WV', 'DEFGHIJX'];
  const types = ['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th', '128th'];
  for (const [i, type] of types.entries()) {
    for (const [j, pitch] of [...'CDEFGAB', null].entries()) {
      const value = (i >= 4 ? ',<1' : '') + (pitch ? '"' : '') + rows[i % 4][j];
      assert.equal(brf(note(pitch && pitch + '4', type)), value + '<K');
    }
  }
});

test('octave marks follow diatonic distance including jumps across C', () => {
  assert.equal(brf(note('B4') + note('C5')), '"W?<K');
  assert.equal(brf(note('B4') + note('E5')), '"W.$<K');
  assert.equal(brf(c + note('G4')), '"?\\<K');
  assert.equal(brf(c + note('A4')), '"?"[<K');
  assert.equal(brf(note('A0') + note('C8')), '@@[,,?<K');
});

test('signature, dots, ties, inferred duration and whole-bar rest', () => {
  const input = attrs('<divisions>8</divisions>' + key(-4) + time(3, 4)) +
    note('C4', '', '<duration>24</duration><tie type="start"/>');
  const xml = score(input, '<note><rest measure="yes"/><duration>24</duration></note>');
  const out = convert(xml);
  assert.equal(out.brf, '#D<#C4\r\n"N\'@C M<K');
  assert.equal(out.unicode, '⠼⠙⠣⠼⠉⠲\n⠐⠝⠄⠈⠉⠀⠍⠣⠅');
  assert.equal(out.measures, 2);
  assert.deepEqual(out.warnings, []);
  assert.equal(brf(note(null, 'eighth', '<dot/><dot/>')), "X''<K");
  assert.equal(brf(attrs(time(12, 8)) + note('C4', 'half')), '#AB8\r\n"N<K');
});

test('whole-bar rest groups preserve the source count and stop at a time change', () => {
  const m = '<note><rest measure="yes"/></note>';
  const out = convert(score(attrs(time(3, 4)) + m, m, m, attrs(time(2, 4)) + m, m, m, m));
  assert.equal(out.brf, '#C4\r\nMMM\r\n#B4\r\n#DM<K');
  assert.equal(out.measures, 7);
  assert.equal(brf(m, m), 'MM<K');
  assert.equal(brf(m, m + '<barline><bar-style>light-light</bar-style></barline>', m), "MM<K' M<K");
});

test('accidentals tracked according to key, octave, measure, and cautionary signs', () => {
  const fSharp = note('F4', 'quarter', '', 1);
  const natural = note('F4');
  assert.equal(brf(attrs(key(1)) + fSharp + natural + natural + fSharp, fSharp),
    '%\r\n"]*]]%] ]<K');
  assert.equal(brf(fSharp + fSharp, fSharp), '%"]] %]<K');
  assert.equal(brf(note('A5', 'half', '<accidental>flat-flat</accidental>', -2)), '<<.S<K');
  assert.equal(brf(note('C4', 'quarter', '<accidental>natural</accidental>')), '*"?<K');
  assert.equal(brf(attrs(key(1)) + c, attrs(key(0)) + c), '%\r\n"?\r\n*\r\n"?<K');
});

test('NIM chord intervals descend on upper staff and ascend on bass staff', () => {
  const triad = c + note('E4', 'quarter', '<chord/>') + note('G4', 'quarter', '<chord/>');
  assert.equal(brf(triad), '"\\+9<K');
  assert.equal(brf(attrs('<clef><sign>F</sign></clef>') + triad), '"?+9<K');
  assert.equal(brf(c + note('E5', 'quarter', '<chord/>')), '.$"+<K');
  assert.equal(brf(c + note('C4', 'quarter', '<chord/>')), '"?"-<K');
});

test('in-accords keep simultaneous voices separate and reset next octave', () => {
  const upper = note('E5', 'whole', '<voice>1</voice>');
  const lower = note('C4', 'whole', '<voice>2</voice>');
  const backup = '<backup><duration>4</duration></backup>';
  assert.equal(brf(lower + backup + upper, c), '.&<>"Y "?<K');
  const out = convert(score(upper + backup + note('C4', 'half', '<voice>2</voice>')));
  assert.ok(out.warnings.some(w => w.includes('时值不齐')));
});

test('basic triplets, slurs, staccato, dynamics and bar repeats', () => {
  const triplet = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
  assert.equal(brf(note('D4', 'eighth', triplet).repeat(3)), '2"EEE<K');
  const slur = type => note('C4', 'quarter', '<notations><slur type="' + type + '"/></notations>');
  assert.equal(brf(slur('start') + c + slur('stop')), '"?C?C?<K');
  assert.equal(brf(slur('start') + c.repeat(3) + slur('stop')), ';B"?????^2<K');
  const dynamics = '<direction><direction-type><dynamics><mf/></dynamics></direction-type></direction>';
  const staccato = note('D4', 'quarter', '<notations><articulations><staccato/></articulations></notations>');
  assert.equal(brf(c + dynamics + staccato), '"?>MF\'8":<K');
  const repeat = dir => '<barline><repeat direction="' + dir + '"/></barline>';
  assert.equal(brf(repeat('forward') + c + repeat('backward')), '<7"?<2');
});

test('part and staff selection handles namespaces, CDATA, escaped names and a DTD URL without fetching it', () => {
  const xml = '\ufeff<?xml version="1.0"?><!DOCTYPE score-partwise SYSTEM "https://example.invalid/test.dtd">' +
    '<m:score-partwise xmlns:m="urn:musicxml"><part-list><!--comment-->' +
    '<score-part id="P1"><part-name>Voice &amp; Co. &#x266F;</part-name></score-part>' +
    '<score-part id="P2"><part-name><![CDATA[琴 <下>]]></part-name></score-part></part-list>' +
    '<part id="P1">' + measure(c) + '</part><part id="P2">' +
    measure(attrs('<staves>2</staves>') + c + note('A2', 'whole', '<staff>2</staff>')) +
    '</part></m:score-partwise>';
  assert.deepEqual(inspect(xml), [{name:'Voice & Co. ♯', staves:1}, {name:'琴 <下>', staves:2}]);
  assert.equal(convert(xml, {part:1, staff:2}).brf, '^!<K');
  assert.throws(() => convert(xml, {part:0, staff:2}));
  assert.throws(() => convert(xml, {part:2}));
});

test('wrapping resets the octave mark and splits long measures only between complete notes', () => {
  const page = convert(score(c.repeat(4), c.repeat(4)), {width:8});
  assert.equal(page.brf, '"????\r\n"????<K');
  const long = convert(score(c.repeat(15)), {width:8});
  assert.equal(long.brf, '"??????"\r\n"??????"\r\n"???<K');
  for (const line of long.unicode.split('\n')) assert.ok(line.length <= 8);
  const fast = convert(score(note('D4', '16th').repeat(16)), {width:12});
  for (const line of fast.brf.split('\r\n')) assert.ok(line.startsWith(',<1"Z'));
});

test('unsupported elements trigger warnings and unusable or unsafe inputs fail closed', () => {
  const xml = score(c + note('C4', 'quarter', '<grace/>') + '<note><unpitched/><type>eighth</type></note>');
  assert.equal(convert(xml).warnings.length, 2);
  for (const bad of ['', 'PK...', '<score-timewise/>', '<score-partwise/>', score(''),
    '<!DOCTYPE score-partwise [<!ENTITY x "data">]>' + score(c),
    score(c).replace('C</step>', '&unresolved;</step>'),
    score(c).replace('</note>', '</bad>'), '<x>'.repeat(100), score(c) + score(c)]) {
    assert.throws(() => convert(bad));
  }
  assert.throws(() => convert(score(c), {width:0}));
});

test('inclusive measure range uses part positions, preserves octaves and does not invent a final barline', () => {
  const xml = doc(measure(attrs(time(1,4)) + c, '0') + measure(c, '1a') + measure(c, '1b'));
  const full = convert(xml);
  assert.deepEqual(convert(xml, {fromBar:1, toBar:3}), full);
  assert.equal(full.isExcerpt, false);
  assert.equal(full.brf, '#A4\r\n"? ? ?<K');
  const mid = convert(xml,{fromBar:2,toBar:2});
  assert.equal(mid.brf, '#A4\r\n"?');
  assert.deepEqual([mid.measures,mid.totalMeasures,mid.fromBar,mid.toBar,mid.isExcerpt], [1,3,2,2,true]);
  assert.equal(mid.warnings.length,1);
  assert.match(mid.warnings[0],/节选/);
  assert.equal(convert(xml,{toBar:2}).brf, '#A4\r\n"? ?');
  assert.equal(convert(xml,{fromBar:'2'}).brf, '#A4\r\n"? ?<K');
});

test('selection restores staff-specific key, meter, divisions and bass chord direction', () => {
  const first = attrs('<divisions>8</divisions><staves>2</staves>' +
    '<key number="1"><fifths>-3</fifths></key><key number="2"><fifths>1</fifths></key>' +
    '<time number="1"><beats>3</beats><beat-type>4</beat-type></time>' +
    '<time number="2"><beats>2</beats><beat-type>4</beat-type></time>' +
    '<clef number="1"><sign>G</sign></clef><clef number="2"><sign>F</sign></clef>') +
    note('F3','quarter','<staff>2</staff><lyric/>');
  const target = note('C3','','<duration>16</duration><staff>2</staff>') +
    note('E3','','<chord/><duration>16</duration><staff>2</staff>');
  const xml = '<score-partwise><part id="P1">' + measure(c) + '</part><part id="P2">' +
    measure(first) + measure(target) + measure(first) + '</part></score-partwise>';
  const chosen = convert(xml,{part:1,staff:2,fromBar:2,toBar:2});
  assert.equal(chosen.brf, '%#B4\r\n_N+');
  assert.equal(chosen.totalMeasures,3);
  assert.equal(chosen.warnings.length,1); // no lyrics or mismatched meter from unselected bars
  assert.equal(convert(xml,{part:0}).totalMeasures,1);
  assert.throws(()=>convert(xml,{part:0,fromBar:2}),/小节范围/);
});

test('changes at the selection boundary supersede old signatures without duplicate or cancellation signs', () => {
  const fSharp = note('F4','quarter','',1);
  const xml = score(attrs(time(2,4)+key(-4)) + note(null,'half'),
    attrs(key(1)+time(1,4)) + fSharp, fSharp, attrs(key(0)) + c);
  assert.equal(convert(xml,{fromBar:2,toBar:3}).brf, '%#A4\r\n"] ]');
  assert.equal(convert(xml,{fromBar:3}).brf, '%#A4\r\n"]\r\n*\r\n"?<K');
  assert.equal(convert(xml,{fromBar:4}).brf, '#A4\r\n"?<K');
});

test('selection counts source measures before rest grouping and retains printed repeat endings', () => {
  const silence = '<note><rest measure="yes"/></note>';
  const out = convert(score(silence,silence,silence,silence,silence),{fromBar:2,toBar:4});
  assert.equal(out.brf,'MMM');
  assert.equal(out.measures,3);
  assert.equal(out.totalMeasures,5);
  const end = '<barline><repeat direction="backward"/></barline>';
  assert.equal(convert(score(c,c+end,c),{fromBar:2,toBar:2}).brf,'"?<2');
});

test('invalid or empty ranges fail explicitly instead of exporting a different selection', () => {
  const xml=score(c,'',c);
  for (const [fromBar,toBar] of [[0,1],[1,4],[3,1],[-1,3],[1.2,2],[null,2],[1,''],[true,1],['abc',3]]) {
    assert.throws(()=>convert(xml,{fromBar,toBar}),/小节范围/);
  }
  assert.throws(()=>convert(xml,{fromBar:2,toBar:2}),/所选小节没有/);
});

test('pivot slurs, chord sub-note slurs, and grace-note slurs resolve cleanly', () => {
  const pivot = note('D4', 'quarter', '<notations><slur type="start" number="1"/><slur type="stop" number="1"/></notations>');
  const s1 = note('C4', 'quarter', '<notations><slur type="start" number="1"/></notations>');
  const e2 = note('E4', 'quarter', '<notations><slur type="stop" number="1"/></notations>');
  const out = convert(score(s1 + pivot + e2));
  assert.equal(out.brf, '"?C:C$<K');
  assert.deepEqual(out.warnings, []);
  const chordSlur = c + note('E4', 'quarter', '<chord/><notations><slur type="start" number="1"/></notations>') +
    note('D4', 'quarter', '<notations><slur type="stop" number="1"/></notations>');
  const cOut = convert(score(chordSlur));
  assert.equal(cOut.brf, '"$C+:<K');
  assert.deepEqual(cOut.warnings, []);
  const graceSlur = note('B4', 'eighth', '<grace/><notations><slur type="start" number="1"/></notations>') +
    note('A4', 'quarter', '<notations><slur type="stop" number="1"/></notations>');
  const gOut = convert(score(graceSlur));
  assert.equal(gOut.brf, '"[<K');
  assert.equal(gOut.warnings.length, 1);
  assert.match(gOut.warnings[0], /倚音/);
});

test('forward inserts aligning rests on the active staff without polluting other staves', () => {
  const m1 = attrs('<divisions>4</divisions>' + time(2, 4)) +
    note('E5', 'half', '<voice>1</voice><staff>1</staff>') +
    '<backup><duration>8</duration></backup>' +
    '<forward><duration>4</duration><voice>2</voice><staff>1</staff></forward>' +
    note('C4', 'quarter', '<voice>2</voice><staff>1</staff>');
  const out1 = convert(score(m1));
  assert.equal(out1.brf, '#B4\r\n.P<>V"?<K');
  assert.ok(out1.warnings.some(w => w.includes('空拍')));
  const m2 = attrs('<divisions>4</divisions><staves>2</staves>' + time(2, 4)) +
    note('C4', 'half', '<voice>1</voice><staff>1</staff>') +
    '<backup><duration>8</duration></backup>' +
    '<forward><duration>4</duration></forward>' +
    note('C3', 'quarter', '<voice>2</voice><staff>2</staff>');
  const out2 = convert(score(m2), {staff: 1});
  assert.equal(out2.brf, '#B4\r\n"N<K');
  assert.deepEqual(out2.warnings, []);
});

test('key changes between sharps and flats emit natural cancellations, left barlines stay out of bar end, and light-heavy emits final bar', () => {
  assert.equal(brf(attrs(key(2)) + note('D4'), attrs(key(-1)) + c), '%%\r\n":\r\n**<\r\n"?<K');
  const left = '<barline location="left"><bar-style>light-light</bar-style></barline>';
  assert.equal(brf(left + c, c), '"? ?<K');
  const heavy = '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
  assert.equal(brf(c + heavy, c), '"?<K "?<K');
});

test('accidentals tied across a barline are suppressed on continuation without carrying to later untied notes', () => {
  const fSharpTie = note('F4', 'quarter', '<tie type="start"/>', 1);
  const fSharpCont = note('F4', 'quarter', '<tie type="stop"/>', 1);
  const fSharpUntied = note('F4', 'quarter', '', 1);
  const fNat = note('F4', 'quarter', '', 0);
  assert.equal(brf(fSharpTie, fSharpCont + fSharpUntied), '%"]@C ]%]<K');
  assert.equal(brf(fSharpTie, fSharpCont + fNat), '%"]@C ]]<K');
});

test('small-value distinction carries across measures on the same line and barRanges map exact cell slices', () => {
  assert.equal(brf(note('C4', '16th').repeat(2), note('C4', 'quarter')), ',<1"YY ^<1?<K');
  assert.equal(brf(note('C4', '16th').repeat(2), note('C4', '16th')), ',<1"YY Y<K');
  const wrapped = convert(score(note('C4', '16th').repeat(2), note('C4', 'quarter')), {width: 8});
  assert.equal(wrapped.brf, ',<1"YY\r\n"?<K');
  const flat = wrapped.unicode.replace(/\n/g, '');
  assert.equal(wrapped.barRanges.length, 2);
  assert.equal(flat.slice(wrapped.barRanges[0].start, wrapped.barRanges[0].end), wrapped.barRanges[0].unicode);
  assert.equal(flat.slice(wrapped.barRanges[1].start, wrapped.barRanges[1].end), wrapped.barRanges[1].unicode);
  const dyn = '<direction><direction-type><dynamics><other-dynamics>sfz</other-dynamics></dynamics></direction-type></direction>';
  assert.equal(convert(score(dyn + c)).brf, '>SFZ"?<K');
  assert.deepEqual(convert(score(dyn + c)).warnings, []);
  // Long measures that wrap mid-measure include the dot-5 music hyphen in barRanges.
  const longBar = convert(score(note('C4', 'eighth').repeat(16)), {width: 12});
  assert.match(longBar.brf, /"\r\n/);
  const longFlat = longBar.unicode.replace(/\n/g, '');
  assert.equal(longFlat.slice(longBar.barRanges[0].start, longBar.barRanges[0].end), longBar.barRanges[0].unicode);
});
