'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = name => fs.readFileSync(require.resolve('../web/' + name + '.js'), 'utf8');
const app = source('app');
const end = app.search(/\bfunction\s+overview\s*\(/);
assert.match(app.slice(0,end), /function\s+speakSegment\s*\(/);
const tick = () => new Promise(resolve => setImmediate(resolve));
const note = measure => ({step:'C', octave:4, type:'quarter', measure});

// Run the actual WebView startup through the speech controls. Only stub the
// score cursor, DOM and device APIs. No real timers, audio or network calls.
function webview(device = {}, lang = 'en') {
  const ui = {speed:{value:'1'}, autoVoice:{checked:true}};
  const context = vm.createContext({
    ...device, TextDecoder,
    document: {
      documentElement:{lang}, querySelectorAll:()=>[], addEventListener(){},
      getElementById:id => ui[id] ??= {addEventListener(){}, setAttribute(){}}
    },
    Locale: {collect(){}, initial:()=>lang, set(){}, en:()=>lang==='en'},
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    setTimeout:()=>1, clearTimeout(){}
  });
  context.window = context;
  for (const file of ['engine-i18n','score','reader']) vm.runInContext(source(file), context);
  vm.runInContext(app.slice(0,end) + `
    function select(i) { state.index = i; }
    window.reader = reader;
    window.start = notes => reader.start(state.notes = notes);
  })();`, context);
  return {ui, page:context};
}

function android() {
  const calls = [];
  const bridge = {
    stops:0, stopSpeaking() { this.stops++; },
    setSpeechRate(rate) { this.rate = rate; },
    speakSegment(text, lang, id) { calls.push({text, lang, id, rate:this.rate}); }
  };
  return {...webview({AndroidBridge:bridge}), bridge, calls};
}

test('Android advances one measure per onSpeechEnd and surfaces native failure', async () => {
  const {ui, page, calls} = android();
  const done = page.start([note(1),note(2)]);
  await tick();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].lang, 'en');
  assert.match(calls[0].text, /^Measure 1\./);
  assert.ok(Number.isInteger(calls[0].id) && calls[0].id > 0);
  page.onSpeechEnd(calls[0].id, true);
  await tick();
  assert.equal(calls.length, 2);
  assert.match(calls[1].text, /^Measure 2\./);
  page.onSpeechEnd(calls[1].id, true);
  await done;
  assert.equal(page.reader.getState(), 'ended');
  const failed = page.start([note(3)]);
  page.onSpeechEnd(calls[2].id, false);
  await failed;
  assert.equal(page.reader.getState(), 'error');
  assert.match(ui.voiceNotice.textContent, /Offline speech/);
});

test('a speed change cancels Android playback and stale callbacks cannot finish its replacement', async () => {
  const {ui, page, calls, bridge} = android();
  const original = page.start([note(1)]);
  ui.speed.value = '1.25';
  ui.speed.onchange();
  await original;
  assert.equal(bridge.stops, 1);
  assert.deepEqual(calls.map(c => c.rate), [1,1.25]);
  assert.equal(calls[0].text, calls[1].text);
  assert.notEqual(calls[0].id, calls[1].id);
  page.onSpeechEnd(calls[0].id, false);
  page.onSpeechEnd(calls[0].id, true);
  await tick();
  assert.equal(page.reader.getState(), 'playing');
  page.onSpeechEnd(calls[1].id, true);
  await tick();
  assert.equal(page.reader.getState(), 'ended');
});

test('Web Speech uses only a matching offline voice at the selected speed', async () => {
  const local = {lang:'cmn-Hans-CN', localService:true};
  const alt = {lang:'zh-TW', localService:true};
  const spoken = [];
  const {ui, page} = webview({speechSynthesis:{
    getVoices:()=>[{lang:'zh-CN',localService:false}, alt, local], speak:u=>spoken.push(u)
  }}, 'zh-CN');
  ui.speed.value = '0.8';
  const done = page.start([note(1)]);
  assert.equal(spoken[0].voice, local);
  assert.equal(spoken[0].rate, 0.8);
  spoken[0].onend();
  await done;
  assert.equal(page.reader.getState(), 'ended');
});

test('absent Web Speech or no matching local voice opens the transcript without remote playback', async () => {
  let spoken = 0;
  const engine = {
    getVoices:()=>[{lang:'en-US',localService:false},{lang:'zh-CN',localService:true}],
    speak(){ spoken++; }
  };
  for (const speechSynthesis of [undefined, engine]) {
    const {page, ui} = webview({speechSynthesis});
    await page.start([note(1)]);
    assert.equal(page.reader.getState(), 'error');
    assert.equal(ui.transcript.open, true);
    assert.equal(ui.autoVoice.checked, false);
    assert.match(ui.voiceNotice.textContent, /Offline speech/);
  }
  assert.equal(spoken, 0);
});
