// Score preview, speech labels and bounded MusicXML archive reader.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Score = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const locale = typeof module === 'object' && module.exports && typeof require === 'function'
    ? require('./engine-i18n.js') : globalThis.EngineI18n;
  const localize = locale ? locale.text : message => message;
  const translatedError = message => new Error(localize(message));
  const lengths = {whole:'全', half:'二分', quarter:'四分', eighth:'八分', '16th':'十六分',
    '32nd':'三十二分','64th':'六十四分','128th':'一百二十八分'};
  const types = Object.keys(lengths);
  const alters = {'-2':'重降','-1':'降',0:'',1:'升',2:'重升'};
  const accidentalValues = new Map([
    ['flat-flat',-2], ['double-flat',-2], ['flat',-1], ['natural-flat',-1], ['natural',0],
    ['sharp',1], ['natural-sharp',1], ['sharp-sharp',2], ['double-sharp',2]
  ]);
  // Direct children only: grace notes, notations and tuplets can contain
  // their own type, dot and pitch information unrelated to the main note.
  const parts = (el, name) => el ? Array.from(el.children).filter(e => e.localName === name) : [];
  const first = (el, name) => parts(el, name)[0];
  const text = (el, name) => first(el, name)?.textContent.trim() || '';
  function rhythm(node, divisions, meter) {
    const rest = first(node,'rest'), mod = first(node,'time-modification');
    const actual = +text(mod,'actual-notes'), normal = +text(mod,'normal-notes');
    const factor = actual>0 && normal>0 ? normal/actual : 1;
    const duration = +text(node,'duration') / divisions;
    let dots = Math.min(4,parts(node,'dot').length);
    const written = text(node,'type');
    let type = written;
    const full = rest && (rest.getAttribute('measure')==='yes' ||
      (rest.getAttribute('measure')!=='no' && !type && meter>0 && Math.abs(duration-meter)<1e-6));
    if (full) return {fullRest:true, type:'whole', dots:0};
    // Same order of precedence as BrailleMusic: prefer the written type,
    // otherwise reconstruct both value and augmentation dots from divisions.
    if (!types.includes(type)) {
      type = undefined;
      for (let d=dots; d<=4 && !type; d++) {
        type = types.find((_,j) => Math.abs(4 / 2**j * (2 - 2**-d) * factor - duration) < 1e-6);
        if (type) dots=d;
      }
    }
    // Keep the single-beam fallback in sync with BrailleMusic.readValue.
    if (!type && !written && !rest) {
      const beams = parts(node,'beam');
      if (beams.length===1 && Number(beams[0].getAttribute('number') ?? 1)===1 &&
          /^(begin|continue|end)$/.test(text(node,'beam'))) type='eighth';
    }
    return {type,dots,tuplet:Number.isInteger(actual) && actual>=2 && actual<=99 ? actual : 0};
  }
  const articulationLabels = {
    staccato:'顿音', staccatissimo:'极顿音', 'detached-legato':'次断音',
    tenuto:'保持音', accent:'重音', 'strong-accent':'强重音'
  };
  const dynamicPattern = /^(?:p{1,6}|f{1,6}|mp|mf|sf|sfp|sfpp|fp|rf|rfz|sfz|sffz|fz|pf|sfzp)$/;
  function readNotes(xml, part, staff) {
    if (/<!ENTITY\b/i.test(xml)) throw translatedError('不支持带自定义实体的 XML。');
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror') || doc.documentElement.localName !== 'score-partwise')
      throw translatedError('请使用有效的分声部 MusicXML（score-partwise）。');
    const notes = [];
    let divisions = 1, meter = 0;
    const selected = parts(doc.documentElement,'part')[part];
    parts(selected,'measure').forEach((m,i) => {
      let pendingDynamic = '';
      for (const node of m.children) {
        if (node.localName === 'attributes') {
          const div = +text(node,'divisions');
          if (div>0 && Number.isFinite(div)) divisions=div;
          for (const time of parts(node,'time')) {
            const number = time.getAttribute('number');
            if (number && +number!==staff) continue;
            const beats = +text(time,'beats'), unit = +text(time,'beat-type');
            meter = beats>0 && unit>0 && parts(time,'beats').length===1 ? beats*4/unit : 0;
          }
          continue;
        }
        if (node.localName === 'direction' && (Number(text(node,'staff')) || 1) === staff && !Number(text(node,'offset'))) {
          for (const dt of parts(node,'direction-type')) {
            for (const dyn of parts(dt,'dynamics')) {
              for (const mark of Array.from(dyn.children)) {
                const tok = (mark.localName === 'other-dynamics' ? mark.textContent.trim() : mark.localName).toLowerCase();
                if (dynamicPattern.test(tok)) pendingDynamic = pendingDynamic ? pendingDynamic + ' ' + tok : tok;
              }
            }
          }
          continue;
        }
        if (node.localName !== 'note' || (Number(text(node,'staff')) || 1) !== staff) continue;
        const rest = !!first(node,'rest'), pitched = first(node,'pitch');
        const step = text(pitched,'step'), octave = text(pitched,'octave');
        if (!rest && (!/^[A-G]$/.test(step) || !/^\d$/.test(octave))) continue;
        const value = rhythm(node,divisions,meter);
        const accidental = text(node,'accidental'), explicit = text(pitched,'alter');
        const notations = first(node,'notations');
        const ties = parts(node,'tie').concat(parts(notations,'tied'));
        const slurs = parts(notations,'slur');
        const articulations = [];
        for (const group of parts(notations,'articulations')) {
          for (const art of Array.from(group.children)) {
            if (Object.hasOwn(articulationLabels, art.localName) && !articulations.includes(art.localName))
              articulations.push(art.localName);
          }
        }
        const fermata = !!first(notations,'fermata');
        const chord = !!first(node,'chord');
        const dynamic = !chord && !rest && pendingDynamic ? pendingDynamic : '';
        if (dynamic) pendingDynamic = '';
        const starts = items => items.some(e => ['start','continue'].includes(e.getAttribute('type')));
        const ends = items => items.some(e => e.getAttribute('type')==='stop');
        notes.push({
          measure:i+1, step, octave:+octave, rest, ...value,
          alter:explicit ? +explicit : (accidentalValues.get(accidental) || 0),
          natural:accidental==='natural', voice:text(node,'voice'),
          chord, grace:!!first(node,'grace'),
          tieStart:starts(ties), tieStop:ends(ties), slurStart:starts(slurs), slurStop:ends(slurs),
          ...(dynamic ? {dynamic} : {}),
          ...(articulations.length ? {articulations} : {}),
          ...(fermata ? {fermata:true} : {})
        });
      }
    });
    return notes;
  }
  function pitch(n) {
    if(n.rest && typeof Locale!=='undefined' && Locale.extra?.())return Locale.rest();
    return n.rest ? (locale?.english() ? 'Rest' : '休') :
      (n.step + ({'-2':'♭♭','-1':'♭',1:'♯',2:'𝄪'}[n.alter] || '') + n.octave);
  }
  function describe(n) {
    if (typeof Locale!=='undefined' && Locale.extra?.())return Locale.describe(n);
    if (locale?.english()) return locale.describe(n);
    const kind = n.rest ? '休止符' : '音符';
    const prefix = (n.chord ? '和弦同奏，' : '') + (n.grace ? '倚音，' : '') +
      (n.tuplet ? (n.tuplet===3 ? '三' : n.tuplet) + '连音，' : '');
    const alter = n.natural && !n.alter ? '还原' : (alters[n.alter ?? 0] ?? '微分音');
    const note = n.rest ? '' : alter + n.step + ' ' + n.octave + '，';
    const value = n.fullRest ? '整小节休止符' :
      (n.dots === 1 ? '附点' : n.dots === 2 ? '复附点' : n.dots ? '多附点' : '') +
      (lengths[n.type] || '时值待确认的') + kind;
    const expr = (n.dynamic ? '，力度 ' + n.dynamic : '') +
      (n.articulations?.length ? '，' + n.articulations.map(a => articulationLabels[a] || a).join('、') : '') +
      (n.fermata ? '，延长记号' : '');
    return prefix + note + value + (n.tieStop ? '，续前音' : '') + (n.tieStart ? '，延至下一音' : '') +
      (n.slurStart ? '，连奏开始' : '') + (n.slurStop ? '，连奏结束' : '') + expr +
      (n.voice ? '，声部 ' + n.voice : '') + (n.grace || !n.type ? '，未转写到盲文' : '');
  }
  function dots(cell) {
    if (typeof Locale!=='undefined' && Locale.extra?.())return Locale.dots(cell);
    if (locale?.english()) return locale.dots(cell);
    if (cell === '\n') return '换行';
    const bits = cell.charCodeAt(0) - 0x2800;
    return bits ? [1,2,3,4,5,6].filter(i => bits & (1 << (i-1))).join('、') + ' 点' : '空方';
  }
  // Draw a tiny, original two-bar exercise. The application feeds the raster
  // back into the recognizer, never the coordinates or the expected pitches.
  function exercise(advanced, row=0, bass=false) {
    const canvas = document.createElement('canvas');
    canvas.width = 1080; canvas.height = 310;
    const c = canvas.getContext('2d');
    c.fillStyle = 'white'; c.fillRect(0,0,1080,310);
    c.fillStyle = c.strokeStyle = '#19182d';
    function line(x,y,u,v,w) {
      c.beginPath(); c.moveTo(x,y); c.lineTo(u,v); c.lineWidth=w; c.stroke();
    }
    for (let i=0;i<5;i++) line(26,116+i*20,1054,116+i*20,2);
    for (const x of [26,618,1044,1052]) line(x,115,x,197,x===1052?6:2);
    if (bass) {
      c.beginPath(); c.arc(51,136,6,0,2*Math.PI); c.fill();
      c.beginPath(); c.moveTo(46,136); c.bezierCurveTo(46,108,89,109,78,145);
      c.quadraticCurveTo(74,162,43,177); c.lineWidth=5; c.stroke();
      for(const y of [126,146]) { c.beginPath(); c.arc(93,y,3.5,0,Math.PI*2); c.fill(); }
    } else {
    c.save(); c.translate(61,174); c.lineCap='round';
    c.beginPath(); c.moveTo(-6,10);
    c.bezierCurveTo(-25,-10,12,-31,20,-7);
    c.bezierCurveTo(31,26,-20,34,-24,2);
    c.bezierCurveTo(-30,-27,33,-50,6,-92);
    c.bezierCurveTo(-20,-73,21,27,8,46);
    c.bezierCurveTo(0,57,-18,54,-13,42);
    c.lineWidth=5; c.stroke();
    c.beginPath(); c.arc(-9,43,6,0,2*Math.PI); c.fill();
    c.beginPath(); c.moveTo(-24,2); c.bezierCurveTo(-20,-40,20,-37,6,-92);
    c.bezierCurveTo(36,-50,-23,-29,-24,2); c.fill(); c.restore();
    }
    c.font='bold 55px Georgia,serif'; c.fillText('4',113,155); c.fillText('4',113,195);
    if (advanced) {
      // Two measures in 4/4: two beamed eighths and two dotted quarters,
      // then a quarter-note dyad, a quarter, two flagged eighths and a quarter.
      function head(x,y) {
        c.fillStyle='#19182d';
        c.beginPath(); c.ellipse(x,y,12,8.9,-.30,0,Math.PI*2); c.fill();
      }
      function flagged(x,y,d) {
        // Both flags curve to the right, even on a downward stem.
        const sx=x+11*d, tip=y-70*d;
        line(sx,y,sx,tip,2.8);
        head(x,y);
        c.beginPath(); c.moveTo(sx-1,tip);
        c.bezierCurveTo(sx+7,tip+4*d,sx+34,tip+14*d,sx+16,tip+42*d);
        c.bezierCurveTo(sx+24,tip+18*d,sx+8,tip+18*d,sx-1,tip+11*d);
        c.fill();
      }
      for (const [x,y] of [[210,196],[290,176]]) {
        line(x+11,y,x+11,110,2.8);
        head(x,y);
      }
      c.fillRect(219.6,105,82.8,9);
      for (const [x,y] of [[400,186],[530,166]]) {
        line(x+11,y,x+11,y-64,2.8);
        head(x,y);
        c.beginPath(); c.arc(x+24,y,3.7,0,Math.PI*2); c.fill();
      }
      line(711,196,711,112,2.8);
      head(700,196); head(700,176);
      line(791,166,791,102,2.8); head(780,166);
      flagged(855,166,1);
      flagged(920,146,-1);
      line(1001,176,1001,112,2.8); head(990,176);
      return canvas;
    }
    const heights = [[196,166,176,136,156,106,186],[146,156,176,186,156,136,146],[176,136,126,166,176,156,196]][row];
    for (const [i,x] of [210,322,432,540,705,820,970].entries()) {
      const y=heights[i], half=i===5;
      const d = y > 156 ? 1:-1;
      line(x+d*11,y,x+d*11,y-d*64,2.8);
      c.beginPath(); c.ellipse(x,y,12,8.9,-.30,0,Math.PI*2); c.fill();
      if (half) {
        c.fillStyle='white'; c.beginPath(); c.ellipse(x,y,8.2,4.6,-.30,0,Math.PI*2); c.fill(); c.fillStyle='#19182d';
      }
    }
    return canvas;
  }
  function example() { return exercise(false); }
  function linesExample() {
    const page=document.createElement('canvas');
    page.width=1080; page.height=930;
    const ctx=page.getContext('2d');
    for(let i=0;i<3;i++) ctx.drawImage(exercise(false,i),0,i*310);
    return page;
  }
  function pairedExample() {
    const page=document.createElement('canvas');
    page.width=1080; page.height=1110;
    const ctx=page.getContext('2d');
    ctx.fillStyle='white'; ctx.fillRect(0,0,page.width,page.height);
    for (const [i,offset] of [0,206,588,794].entries()) {
      ctx.drawImage(exercise(false,[0,2,1,0][i],!!(i%2)),0,68,1080,180,0,offset+68,1080,180);
    }
    ctx.fillStyle='#19182d';
    for (const group of [0,588]) ctx.fillRect(25,group+116,2,286);
    return page;
  }
  function advancedExample() { return exercise(true); }
  async function image(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      const ready = new Promise((ok, fail) => {
        img.onload = ok; img.onerror = () => fail(translatedError('图片解码失败，请使用清晰的 JPG、PNG 或 WebP。'));
      });
      img.src=url; await ready;
      const factor = Math.min(1, 3200 / Math.max(img.width, img.height), Math.sqrt(6000000/(img.width*img.height)));
      const c = document.createElement('canvas');
      c.width=Math.round(img.width*factor); c.height=Math.round(img.height*factor);
      const ctx=c.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height);
      ctx.drawImage(img,0,0,c.width,c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  const decoder = new TextDecoder('utf-8', {fatal:true});
  const limit = 12 * 1024 * 1024;
  function decodeXML(bytes) {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe)
      return new TextDecoder('utf-16le', {fatal:true}).decode(bytes);
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff)
      return new TextDecoder('utf-16be', {fatal:true}).decode(bytes);
    return decoder.decode(bytes);
  }
  function unescapeAttr(s) {
    return s.replace(/&(?:(amp|apos|quot|lt|gt)|#(\d{1,7})|#x([0-9a-fA-F]{1,6}));/g,
      (_, name, dec, hex) => name ? ({amp:'&',apos:"'",quot:'"',lt:'<',gt:'>'})[name]
        : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)));
  }
  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = crc >>> 1 ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    return (crc ^ -1) >>> 0;
  }
  async function readXML(buffer) {
    if (buffer.byteLength > limit) throw translatedError('乐谱过大，请将文件拆分为 12 MB 以内。');
    const b = new Uint8Array(buffer);
    if (b[0] !== 80 || b[1] !== 75) return decodeXML(b);
    const bad = () => { throw translatedError('MXL 压缩包无效、受损或超出大小限制。请改用未压缩的 MusicXML。'); };
    const v = new DataView(buffer);
    const u16 = i => v.getUint16(i,true), u32 = i => v.getUint32(i,true);
    let end=b.length-22;
    while (end >= Math.max(0,b.length-65557) && u32(end)!==0x06054b50) end--;
    if (end < Math.max(0,b.length-65557) || u16(end+10)>2048) bad();
    const entries=new Map();
    let offset=u32(end+16);
    for (let i=0;i<u16(end+10);i++) {
      if (offset+46>end || u32(offset)!==0x02014b50) bad();
      const name=decoder.decode(b.subarray(offset+46,offset+46+u16(offset+28)));
      if (entries.has(name)) bad();
      entries.set(name,offset);
      offset+=46+u16(offset+28)+u16(offset+30)+u16(offset+32);
    }
    async function extract(name, max) {
      const o=entries.get(name);
      if (o===undefined || u16(o+8)&1) bad();
      const len=u32(o+24), size=u32(o+20), local=u32(o+42), method=u16(o+10);
      if (local+30>end || len>max || u32(local)!==0x04034b50) bad();
      const start=local+30+u16(local+26)+u16(local+28);
      if (start+size>end) bad();
      let bytes=b.subarray(start,start+size);
      if (method===8) {
        if (typeof DecompressionStream!=='function') throw translatedError('当前系统无法解压 MXL，请更新浏览器或导入未压缩的 MusicXML。');
        const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
        const output = new Uint8Array(len);
        let filled=0;
        while (true) {
          const {value,done}=await reader.read();
          if (done) break;
          if (filled+value.length>len) { await reader.cancel(); bad(); }
          output.set(value,filled); filled+=value.length;
        }
        if (filled!==len) bad();
        bytes=output;
      } else if (method!==0) bad();
      if (bytes.length!==len || crc32(bytes)!==u32(o+16)) bad();
      return decodeXML(bytes);
    }
    let name;
    if (entries.has('META-INF/container.xml')) {
      const meta=(await extract('META-INF/container.xml', 256*1024)).replace(/<!--[\s\S]*?-->/g, '');
      const raw=meta.match(/<(?:[\w.-]+:)?rootfile\b[^>]*?\bfull-path\s*=\s*["']([^"']+)["']/i)?.[1];
      name=raw ? unescapeAttr(raw) : undefined;
      if (name && !entries.has(name) && entries.has(name.replace(/^\.\//, ''))) name=name.replace(/^\.\//, '');
    } else {
      const candidates=[...entries.keys()].filter(s=>!s.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(s));
      if (candidates.length===1) name=candidates[0];
    }
    if (!name) bad();
    return extract(name,limit);
  }
  // A single 3/4 exercise. Three moving notes above one sustained dyad.
  // Rasterize the marks locally so the demo uses the same scanner as a photo.
  function sustainImage() {
    const g=20, width=26*g, height=15*g;
    const data=new Uint8ClampedArray(4*width*height).fill(255);
    function mark(l,t,r,b,inside=()=>true) {
      for(let y=Math.ceil(t*g); y<=b*g; y++) for(let x=Math.ceil(l*g); x<=r*g; x++) {
        if (inside(x/g,y/g)) data.fill(24,4*(y*width+x),4*(y*width+x)+3);
      }
    }
    for (let y=5; y<=9; y++) mark(1,y-.05,25,y+.05);
    function oval(cx,cy,open) {
      mark(cx-1,cy-1,cx+1,cy+1,(x,y)=>{
        const u=.90*(x-cx)-.43*(y-cy), v=.43*(x-cx)+.90*(y-cy);
        return (u/.65)**2+(v/.47)**2<=1 && (!open || (u/.54)**2+(v/.245)**2>1);
      });
    }
    for (const [x,y] of [[5,5.5],[13,6.5],[21,6]]) {
      oval(x,y,false);
      mark(x+.51,y-3.1,x+.61,y);
    }
    mark(4.38,7.5,4.47,11.6);
    for (const cy of [7.5,8.5]) {
      oval(5,cy,true);
      mark(6,cy-.3,6.75,cy+.3,(x,y)=>(x-6.36)**2+(y-cy)**2<.17**2);
    }
    return {data,width,height};
  }
  return {readNotes,readXML,sustainImage,example,linesExample,pairedExample,advancedExample,image,pitch,describe,dots,types,
    get lengths() { if(typeof Locale!=='undefined' && Locale.extra?.())return Locale.durations(); return locale?.english() ? locale.lengths : lengths; }};
});
