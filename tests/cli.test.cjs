'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {tmpdir} = require('node:os');
const {spawnSync} = require('node:child_process');
const {convert} = require('../web/braille.js');

const cli = path.join(__dirname, '..', 'scripts', 'convert.py');
const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const xml = '<score-partwise><part-list><score-part id="p"><part-name>Keyboard</part-name>' +
  '</score-part></part-list><part id="p"><measure number="1">' +
  '<attributes><staves>2</staves><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' +
  '<note><pitch><step>C</step><octave>4</octave></pitch><type>whole</type><staff>1</staff></note>' +
  '<note><pitch><step>F</step><octave>3</octave></pitch><type>whole</type><staff>2</staff></note>' +
  '</measure></part></score-partwise>';

function fixture(t) {
  const parent = fs.realpathSync(tmpdir());
  const cwd = fs.mkdtempSync(path.join(parent, 'scorebraille-test-'));
  t.after(() => {
    const target = fs.realpathSync(cwd);
    assert.equal(path.dirname(target), parent);
    assert.match(path.basename(target), /^scorebraille-test-[A-Za-z0-9]{6}$/);
    fs.rmSync(target, {recursive: true});
  });
  const read = file => fs.readFileSync(path.join(cwd, file), 'utf8');
  const write = (file, data) => fs.writeFileSync(path.join(cwd, file), data);
  const run = (...args) => {
    // Real file handles also work in Windows environments without named pipes.
    const stdout = fs.openSync(path.join(cwd, 'stdout.log'), 'w');
    const stderr = fs.openSync(path.join(cwd, 'stderr.log'), 'w');
    let result;
    try {
      result = spawnSync(python, args, {cwd, windowsHide:true, timeout:30000,
        stdio:['ignore', stdout, stderr],
        env:{...process.env, PYTHONUTF8:'1', PYTHONDONTWRITEBYTECODE:'1'}});
      assert.ifError(result.error);
    } finally {
      fs.closeSync(stdout);
      fs.closeSync(stderr);
    }
    return {status:result.status, stdout:read('stdout.log'), stderr:read('stderr.log')};
  };
  return {cwd, read, write, run};
}

test('CLI lists parts, selects one-based staff numbers, and writes exact BRF and UTF-8', t => {
  const {read, write, run} = fixture(t);
  write('sc ore.musicxml', xml);
  const list = run(cli, 'sc ore.musicxml', '--list-parts');
  assert.equal(list.status, 0, list.stderr);
  assert.match(list.stdout, /1\. Keyboard.*2/);
  const result = run(cli, 'sc ore.musicxml', '--part', '1', '--staff', '2', '-o', 'output folder');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /仅导出声部/);
  assert.equal(read('output folder/sc ore.brf'), '#D4\r\n_=<K');
  assert.equal(read('output folder/sc ore.txt'), convert(xml, {staff:2}).unicode);
});

test('CLI reads the first declared MXL rootfile, never an unrelated XML', t => {
  const {read, write, run} = fixture(t);
  write('input.xml', xml);
  const setup = run('-c', [
    'import zipfile',
    'with zipfile.ZipFile("test.mxl", "w", zipfile.ZIP_DEFLATED) as z:',
    ' z.writestr("unrelated.xml", "<bogus/>")',
    ' z.write("input.xml", "scores/score.xml")',
    ' z.writestr("META-INF/container.xml", \'<container xmlns="urn:test"><rootfiles>\'',
    '     \'<rootfile full-path="scores/score.xml"/><rootfile full-path="unrelated.xml"/>\'',
    '     \'</rootfiles></container>\')'
  ].join('\n'));
  assert.equal(setup.status, 0, setup.stderr);
  const result = run(cli, 'test.mxl');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read('test.brf'), convert(xml).brf);
  assert.equal(read('test.txt'), convert(xml).unicode);
});

test('CLI rejects bad archives, invalid options and existing output files', t => {
  const {read, write, run, cwd} = fixture(t);
  write('bad.mxl', 'invalid archive');
  assert.equal(run(cli, 'bad.mxl').status, 1);
  write('input.xml', xml);
  assert.equal(run(cli, 'input.xml', '--part', '0').status, 2);
  assert.equal(run(cli, 'input.xml', '--staff', '3').status, 1);
  write('input.txt', 'keep me');
  assert.equal(run(cli, 'input.xml').status, 1);
  assert.equal(read('input.txt'), 'keep me');
  assert.ok(!fs.existsSync(path.join(cwd, 'input.brf')));
  assert.equal(run(cli, 'input.xml', '--force').status, 0);
  assert.equal(read('input.txt'), convert(xml).unicode);
});

test('CLI reports when Audiveris is missing without uploading the scan', t => {
  const {write, run, cwd} = fixture(t);
  write('scan.pdf', 'fixture');
  const result = run(cli, 'scan.pdf', '--audiveris', path.join(cwd, 'missing'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Audiveris/);
  assert.ok(!fs.existsSync(path.join(cwd, 'scan.brf')));
});

test('Audiveris adapter uses a local argument vector and handles multiple movements', t => {
  const {write, read, run} = fixture(t);
  write('example.xml', xml);
  write('a & b.pdf', 'fixture');
  // Stub just the external OMR process. Keep real ZIP/XML -> Node -> BRF.
  const program = [
    'import importlib.util, sys, subprocess',
    'from pathlib import Path',
    'from unittest.mock import patch',
    'spec = importlib.util.spec_from_file_location("adapter", sys.argv[1])',
    'a = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(a)',
    'original = subprocess.run',
    'def simulate(cmd, **kw):',
    ' if cmd[1] == "-e": return original(cmd, **kw)',
    ' assert cmd[1:4] == ["-batch", "-export", "-output"] and cmd[5] == "--"',
    ' assert not kw.get("shell") and Path(cmd[6]).read_text() == "fixture"',
    ' dest = Path(cmd[4])',
    ' text = Path("example.xml").read_text()',
    ' (dest / "scan-10.xml").write_text(text.replace("<step>C", "<step>D"))',
    ' (dest / "scan-2.xml").write_text(text)',
    ' return subprocess.CompletedProcess(cmd, 0)',
    'sys.argv = [sys.argv[1], "a & b.pdf", "--audiveris", sys.executable]',
    'with patch.object(subprocess, "run", simulate): a.main()'
  ].join('\n');
  const result = run('-c', program, cli);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read('a & b-01.brf'), convert(xml).brf);
  assert.equal(read('a & b-02.brf'), convert(xml.replace('<step>C', '<step>D')).brf);
});
