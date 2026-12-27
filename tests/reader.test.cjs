'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Reader = require('../web/reader.js');

function readerHarness(api = Reader) {
  const calls = [], positions = [], states = [], errors = [];
  const host = {
    speakSegment(text) {
      return new Promise((finish, fail) => calls.push({text, finish, fail}));
    },
    stopped: 0,
    stopVoice() { host.stopped++; },
    onPosition(i) { positions.push(i); },
    onState(state, error) {
      states.push(state);
      if (error) errors.push(error);
    }
  };
  return {reader:api.create(host), host, calls, positions, states, errors};
}

const tick = () => new Promise(resolve => setImmediate(resolve));
const note = (measure,staff) => ({step:'C',octave:4,type:'quarter',measure,staff});

test('reads all rows, announces a new row even mid-measure, and waits for each utterance', async () => {
  const {reader,calls,positions,states} = readerHarness();
  const done = reader.start([note(1,0),{rest:true,type:'half',measure:1,staff:0},note(2,0),note(2,1),note(3,2)]);
  assert.equal(calls.length,1);
  assert.equal(calls[0].text,'第 1 行。第 1 小节。C 4，四分音符。二分休止符。');
  calls[0].finish();
  await tick();
  assert.equal(calls[1].text,'第 2 小节。C 4，四分音符。');
  calls[1].finish();
  await tick();
  assert.match(calls[2].text,/^第 2 行。第 2 小节。/);
  calls[2].finish();
  await tick();
  assert.match(calls[3].text,/^第 3 行。第 3 小节。/);
  calls[3].finish();
  await done;
  assert.deepEqual(positions,[0,2,3,4]);
  assert.deepEqual(states,['playing','ended']);
  assert.equal(reader.getState(),'ended');
});

test('pausing releases the old wait, resuming restarts the interrupted measure and ignores late errors', async () => {
  const {reader,calls,host,positions,states,errors} = readerHarness();
  const first = reader.start([note(1,2),note(2,2),note(3,2)]);
  calls[0].finish();
  await tick();
  reader.pause();
  reader.pause();
  await first;
  assert.equal(host.stopped,1);
  assert.equal(reader.getState(),'paused');
  const resumed = reader.resume();
  await reader.resume(); // a second press must not duplicate the queue
  assert.match(calls[2].text,/^第 3 行。第 2 小节。/);
  calls[1].fail(new Error('cancelled callback'));
  await tick();
  assert.equal(calls.length,3);
  calls[2].finish();
  await tick();
  calls[3].finish();
  await resumed;
  assert.deepEqual(errors,[]);
  assert.deepEqual(positions,[0,1,1,2]);
  assert.deepEqual(states,['playing','paused','playing','ended']);
});

test('a new score or explicit stop invalidates earlier completion callbacks', async () => {
  const {reader,calls,positions,host} = readerHarness();
  const first = reader.start([note(1),note(2)]);
  const second = reader.start([note(3),note(4),note(5)],1);
  assert.equal(calls[1].text,'第 4 小节。C 4，四分音符。');
  calls[0].finish();
  await first;
  assert.equal(reader.getState(),'playing');
  reader.stop();
  reader.stop();
  await second;
  calls[1].finish();
  await tick();
  await reader.resume();
  assert.equal(host.stopped,2);
  assert.equal(calls.length,2);
  assert.deepEqual(positions,[0,1]);
  assert.equal(reader.getState(),'stopped');
});

test('speech failures stop the queue, report one error, and allow a retry', async () => {
  const {reader,calls,errors} = readerHarness();
  const first = reader.start([note(1),note(2)]);
  calls[0].fail(new Error('No offline voice'));
  await first;
  assert.equal(reader.getState(),'error');
  assert.equal(errors[0].message,'No offline voice');
  assert.equal(errors.length,1);
  assert.equal(calls.length,1);
  const second = reader.start([note(3)]);
  calls[1].finish();
  await second;
  assert.equal(reader.getState(),'ended');
  await reader.start([],0);
  assert.equal(reader.getState(),'error');
  assert.equal(calls.length,2);
});

test('browser follows current language and never invents line numbers for MusicXML', async () => {
  const browser = {document:{documentElement:{lang:'en'}}, TextDecoder};
  browser.self = browser;
  for (const file of ['engine-i18n','score','reader'])
    vm.runInNewContext(fs.readFileSync(require.resolve('../web/'+file+'.js'),'utf8'),browser);
  const {reader,calls,positions} = readerHarness(browser.ScoreReader);
  const done = reader.start([note(4),note(4),note(5)],1);
  assert.equal(calls[0].text,'Measure 4. C 4, quarter note.');
  calls[0].finish();
  await tick();
  assert.equal(calls[1].text,'Measure 5. C 4, quarter note.');
  calls[1].finish();
  await done;
  assert.deepEqual(positions,[1,2]);
  const scan = reader.start([note(9,1)]);
  assert.equal(calls[2].text,'Line 2. Measure 9. C 4, quarter note.');
  calls[2].finish();
  await scan;
  browser.document.documentElement.lang='zh-CN';
  const switched = reader.start([note(1,0)]);
  assert.match(calls[3].text,/^第 1 行。第 1 小节/);
  calls[3].finish();
  await switched;
});

test('long measures are split only between complete note descriptions', async () => {
  const segments=[];
  const reader=Reader.create({speakSegment:async text=>{segments.push(text);}});
  await reader.start(Array.from({length:200},()=>note(1,0)));
  assert.ok(segments.length>1);
  assert.ok(segments.every(s=>s.length<=600 && s.endsWith('C 4，四分音符。')));
  assert.equal(segments.join('').match(/C 4，四分音符。/g).length,200);
});
