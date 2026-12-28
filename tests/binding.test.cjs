'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {emboss,convert,proofPdf}=require('../web/braille.js');
const c='<note><pitch><step>C</step><octave>4</octave></pitch><type>quarter</type></note>';
const score=(bars,notes=8)=>'<score-partwise><part id="P1">'+
  Array.from({length:bars},(_,i)=>'<measure number="'+(i+1)+'">'+c.repeat(notes)+'</measure>').join('')+
  '</part></score-partwise>';

test('mirrored binding preserves complete measures, page numbers and spacer lines',()=>{
  const xml=score(8), out=emboss(xml,{cells:20,lines:8,gutter:3,spacing:2,duplex:true});
  assert.equal(out.pages.length,3);
  assert.equal(out.pages[0][0],' '.repeat(18)+'#A');
  assert.equal(out.pages[1][0],' '.repeat(15)+'#B');
  assert.equal(out.pages[0][2].slice(0,4),'   "');
  assert.equal(out.pages[1][2][0],'"');
  assert.equal(out.brf.split('\f').length,3);
  assert.ok(!/[\r\n\f]$/.test(out.brf));
  assert.equal(out.pages.flatMap(p=>p.slice(2)).filter(Boolean).map(s=>s.trimStart()).join('\r\n'),
    convert(xml,{width:17}).brf);
  assert.throws(()=>emboss(score(1,24),{cells:20,english:true}),/Bar 1 needs 27/);
  assert.throws(()=>emboss(xml,{gutter:-1}));
  assert.throws(()=>emboss(xml,{lines:7}));
});

test('binding only exports the selected measures and can leave margins to the device',()=>{
  const xml=score(16,4), opts={fromBar:3,toBar:6};
  const q=emboss(xml,{...opts,numbered:false,gutter:0});
  assert.equal(q.brf,convert(xml,opts).brf);
  for(const cells of [20,32,48]) for(const lines of [8,25]) for (const spacing of [1,2]) {
    const b=emboss(xml,{cells,lines,spacing,gutter:4,duplex:true});
    assert.ok(b.pages.every((p,i)=>p.length<=lines && p.every(s=>s.length<=cells-(i%2?4:0))));
    assert.equal(b.pages.flatMap(p=>p.slice(2)).filter(Boolean).map(s=>s.trimStart()).join('\r\n'),
      convert(xml,{width:cells-4}).brf);
  }
});

test('vector A4 proof has one page per BRF sheet, byte-correct offsets and no active content',()=>{
  const sheet=emboss(score(18),{cells:20,lines:8,duplex:true});
  const pdf=proofPdf(sheet);
  assert.equal(Buffer.byteLength(pdf),pdf.length);
  assert.match(pdf,/^%PDF-1\.4/);
  assert.match(pdf,/Right margin 3/);
  assert.doesNotMatch(pdf,/\/JavaScript|\/OpenAction/);
  assert.equal(pdf.match(/\/Type \/Page /g).length,sheet.pages.length);
  const offset=+pdf.match(/startxref\n(\d+)/)[1];
  assert.equal(pdf.slice(offset,offset+4),'xref');
  pdf.slice(offset).split('\n').slice(3).filter(x=>x.endsWith(' n ')).forEach((s,i)=>{
    assert.ok(pdf.slice(+s.slice(0,10)).startsWith((i+1)+' 0 obj\n'));
  });
});
