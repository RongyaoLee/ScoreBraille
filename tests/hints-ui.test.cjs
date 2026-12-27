'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const app = readFileSync(require.resolve('../web/app.js'), 'utf8');

// Exercise the production handlers in isolation from OCR and speech synthesis.
test('Rescan suggestions preserve pending choices and restore settings after a failed attempt', () => {
  const state = { canvas:{}, options:{layout:'all',clef:'G', beats:4, beatType:4, fifths:0, advanced:true},
    scanMode:'auto', undo:[], hints:{fifths:-2, meter:'9/8'} };
  const ui = { layout:{value:'all'}, clef:{value:'G'}, meter:{value:'4/4'}, fifths:{value:'0'}, advanced:{checked:true},
    enhancement:{value:'auto'}, scan:{focus(){}}, tryHints:{hidden:false} };
  let attempts=0, failed=false, run;
  const part = (a,b) => app.slice(app.indexOf(a),app.indexOf(b,app.indexOf(a)));
  vm.runInNewContext([
    part('const scanOptions =', 'function draw('),
    part('function settingsPending()', 'function scanSummary()'),
    part("action('tryHints'", "$('advanced').addEventListener")
  ].join('\n'), { state, $:id=>ui[id], action:(id,fn)=>run=fn, stop(){},
    error:()=>{failed=true;}, recognize(){ attempts++; throw Error('bad image'); } });
  for (const [field,value] of [['layout','upper'],['clef','F'],['meter','3/4'],['fifths','1'],['enhancement','original']]) {
    const prev=ui[field].value;
    ui[field].value=value; run();
    assert.equal(ui[field].value,value);
    ui[field].value=prev;
  }
  state.undo.push({}); run(); state.undo.pop();
  assert.equal(attempts,0);
  run();
  assert.equal(attempts,1);
  assert.equal(failed,true);
  assert.equal(ui.meter.value,'4/4');
  assert.equal(ui.fifths.value,'0');
});
