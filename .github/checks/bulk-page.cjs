'use strict';

// Accept one binary grayscale page on stdin. Never serialize the recognizer
// result or its errors: notes, XML, image buffers and coordinates stay here.
const fs = require('node:fs');
const enhance = require('../../web/enhance.js'); // falls back if model.js is absent

function fromPgm(buf) {
  let pos = 0;
  function token() {
    while (pos < buf.length) {
      if (buf[pos] === 35) {
        while (pos < buf.length && buf[pos] !== 10) pos++;
      } else if (buf[pos] <= 32) pos++;
      else break;
    }
    const start = pos;
    while (pos < buf.length && buf[pos] > 32) pos++;
    return buf.toString('ascii', start, pos);
  }
  if (token() !== 'P5') throw Error('Expected a binary grayscale page');
  const w = Number(token()), h = Number(token()), max = Number(token());
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 48 || h < 32 ||
      w > 3200 || h > 3200 || max !== 255) throw Error('Invalid grayscale dimensions');
  // Consume the single header separator, not dark pixels in the first row.
  if (buf[pos] === 13 && buf[pos+1] === 10) pos++;
  pos++;
  if (buf.length - pos !== w * h) throw Error('Truncated grayscale data');
  const scale = Math.min(1, Math.sqrt(6000000 / (w * h)));
  const width = Math.floor(w * scale), height = Math.floor(h * scale);
  const data = new Uint8ClampedArray(width * height * 4);
  let ink = 0;
  for (let y = 0, k = 0; y < height; y++) {
    const start = pos + Math.floor((y + .5) * h / height) * w;
    for (let x = 0; x < width; x++, k += 4) {
      const v = buf[start + Math.floor((x + .5) * w / width)];
      data[k] = data[k+1] = data[k+2] = v;
      data[k+3] = 255;
      if (v < 190) ink++;
    }
  }
  // A blank scan is excluded before either engine runs. No page is
  // excluded because it has difficult typography or produced zero notes.
  return ink < width * height * .0005 ? null : {data, width, height};
}

function measure(image) {
  const summary = {};
  let firstXML = null;
  for (const mode of ['simple', 'advanced']) {
    const counts = {staff_rows:0, rows_with_notes:0, zero:1, disagreement:0, enhanced:0, engine_error:0};
    summary[mode] = counts;
    try {
      const attempt = enhance.recognize(image, {
        clef:'G', beats:4, beatType:4, advanced:mode === 'advanced'
      }, 'auto');
      const {result} = attempt;
      counts.staff_rows = result.staves.length;
      counts.rows_with_notes = new Set(result.notes.map(n => n.staff)).size;
      counts.zero = Number(!result.notes.length);
      counts.disagreement = Number(!!attempt.disagreement);
      counts.enhanced = Number(attempt.used === 'enhanced');
      if (mode === 'simple') firstXML = result.xml;
      else if (firstXML !== null) summary.outputs_differ = Number(firstXML !== result.xml);
    } catch (e) {
      // No staff/no notes are valid zero-output cases. Report unanticipated
      // engine exceptions separately, while keeping them in the denominator.
      if (!/^(没有找到五条等距谱线|找到谱线，但未识别出清晰的音符)/.test(e.message || ''))
        counts.engine_error = 1;
    }
  }
  return summary;
}

if (require.main === module) {
  const image = fromPgm(fs.readFileSync(0));
  process.stdout.write(JSON.stringify(image ? measure(image) : {blank:true}));
}
module.exports = {fromPgm, measure};
