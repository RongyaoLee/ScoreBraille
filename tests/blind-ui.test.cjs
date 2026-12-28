'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BrailleMusic = require('../web/braille.js');
const StaffOMR = require('../web/omr.js');

const webDir = path.resolve(__dirname, '../web');
const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(webDir, 'app.js'), 'utf8');
const localeJs = fs.readFileSync(path.join(webDir, 'locale.js'), 'utf8');

test('Every DOM id referenced in web/app.js exists in web/index.html without duplicates', () => {
  const allIds = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  const dupes = allIds.filter((id, i) => allIds.indexOf(id) !== i);
  assert.deepEqual(dupes, []);
  const ids = new Set(allIds);
  const refs = [...new Set([...appJs.matchAll(/\$\('([^']+)'\)/g)].map(m => m[1]))];
  const missing = refs.filter(id => !ids.has(id));
  assert.deepEqual(missing, []);
});

test('Every visible Chinese UI string in web/index.html has an English entry in web/locale.js', () => {
  const textOnly = html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '\n');
  const zhNodes = [...new Set(textOnly.split('\n').map(s => s.trim()).filter(s => /[\u4e00-\u9fff]/.test(s)))];
  const missing = zhNodes.filter(k => !['谱点', '中文', '日本語'].includes(k) && !/^\d+ 方$/.test(k) && !localeJs.includes("'" + k + "'") && !localeJs.includes('"' + k + '"'));
  assert.deepEqual(missing, []);
});

test('Blind mode shortcuts and bar-braille controls stay wired without colliding with Alt+A', () => {
  for (const id of ['guide', 'guideTitle', 'shortcutList', 'readShortcuts', 'barBrailleBox',
    'barBrailleLabel', 'barBrailleMeta', 'barBrailleText', 'speakBarDots', 'syncBarCell',
    'toneBar', 'splitBar', 'navPanel', 'cellPanel', 'cellExplorer', 'goPrint', 'goReview',
    'returnReview', 'readLayout', 'editLayout', 'backToNote']) {
    assert.ok(html.includes('id="' + id + '"'), 'Missing #' + id);
  }
  assert.doesNotMatch(appJs, /KeyA/);
  assert.match(appJs, /Alt\+Shift\+B|event\.code==='KeyB'/);
  assert.match(appJs, /event\.code==='KeyD'/);
  assert.match(appJs, /event\.code==='KeyH'/);
  assert.match(appJs, /event\.code==='KeyL'/);
  assert.match(appJs, /event\.code==='KeyM'/);
  assert.match(appJs, /event\.code==='KeyN'/);
  assert.match(appJs, /event\.code==='KeyP'/);
  // Raw Unicode braille cells stay exposed to refreshable Braille displays.
  assert.match(html, /id="barBrailleText"[^>]*tabindex="0"/);
  assert.doesNotMatch(appJs, /\$\('barBrailleText'\)\.setAttribute\('aria-label'/);
});

test('barRanges align every measure to its exact cell slice across wrapped lines and excerpts', () => {
  const notes = [];
  const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'];
  for (let m = 1; m <= 8; m++) {
    for (let k = 0; k < 4; k++) {
      notes.push({ step: steps[(m + k) % 8], octave: 4, type: 'quarter', measure: m, staff: 0 });
    }
  }
  const xml = StaffOMR.toMusicXML(notes, { beats: 4, beatType: 4, clef: 'G', fifths: 0 });
  const full = BrailleMusic.convert(xml, { width: 20 });
  const flat = full.unicode.replace(/\n/g, '');
  assert.equal(full.barRanges.length, 8);
  for (let m = 1; m <= 8; m++) {
    const r = full.barRanges[m - 1];
    assert.equal(r.measure, m);
    assert.equal(flat.slice(r.start, r.end), r.unicode);
    assert.ok(r.end > r.start);
  }
  const excerpt = BrailleMusic.convert(xml, { width: 20, fromBar: 3, toBar: 6 });
  const exFlat = excerpt.unicode.replace(/\n/g, '');
  assert.deepEqual(excerpt.barRanges.map(r => r.measure), [3, 4, 5, 6]);
  for (const r of excerpt.barRanges) {
    assert.equal(exFlat.slice(r.start, r.end), r.unicode);
  }
});
