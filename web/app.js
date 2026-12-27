/* global Score, BrailleMusic, StaffOMR */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const bridge = window.AndroidBridge;
  const $all = s => Array.from(document.querySelectorAll(s));
  const icons = {
    audio:'M3 9v6M7 5v14M12 2v20M17 7v10M21 10v4',
    size:'M2 19 8 4l6 15M4 14h8M16 19l3-8 3 8M17 17h4',
    contrast:'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M12 2v20M15 4v16M18 5v14M20 7v10',
    help:'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M9 9a3 3 0 1 1 4 2.85q-1 .4-1 2M12 17h.01',
    info:'M12 2a10 10 0 1 0 0 20a10 10 0 1 0 0-20M12 11v5M12 7h.01',
    lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
    refresh:'M4 10a8.5 8.5 0 1 1 1 7M4 4v6h6',
    upload:'M12 16V3M6 9l6-6 6 6M3 15v5h18v-5',
    download:'M12 3v12M6 9l6 6 6-6M3 16v5h18v-5',
    music:'M9 17V5l12-3v14M9 9l12-3M9 17a3.5 2.8 0 1 1-7 0a3.5 2.8 0 1 1 7 0M21 16a3.5 2.8 0 1 1-7 0a3.5 2.8 0 1 1 7 0',
    dots:'M7 3h.1M7 12h.1M7 21h.1M17 3h.1M17 12h.1M17 21h.1',
    copy:'M9 9h12v12H9zM5 15H3V3h12v2',
    scan:'M3 8V3h5M16 3h5v5M3 16v5h5M16 21h5v-5M4 12h16',
    prev:'m15 6-6 6 6 6',next:'m9 6 6 6-6 6'
  };
  for (const el of $all('[data-icon]')) {
    const name=el.dataset.icon;
    el.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+
      (name==='dots'?4.7:1.9)+'" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[name]+'"/></svg>');
  }
  const state = {notes:[], index:0, cell:0, xml:'', canvas:null, undo:[], options:null,
    mode:'unicode', filename:'', warnings:[], result:null, parts:[], request:0};
  const action = (id, fn) => $(id).addEventListener('click',event=>{
    if ($(id).getAttribute('aria-disabled')!=='true') fn(event);
  });
  const unavailable = (id,flag) => $(id).setAttribute('aria-disabled',String(flag));
  function lockOutput(locked) {
    for (const id of ['copy','saveBrf','download','saveXml','saveNotes']) $(id).disabled=locked;
    document.querySelector('.workspace').inert=locked;
    $('resume').hidden=true;
  }
  action('resume',()=>{
    lockOutput(false);$('problem').hidden=true;
    $('readerTitle').focus(); announce('已恢复 '+state.filename+'。'+$('now').textContent);
  });
  function announce(text) {
    $('live').textContent='';
    clearTimeout(announce.timer);
    announce.timer=setTimeout(()=>{ $('live').textContent=text; },55);
  }
  function error(e) {
    $('problem').hidden=false;
    $('problem').textContent=String(e.message || e);
    $('problem').focus();
  }
  function stop() {
    if (bridge) bridge.stopSpeaking();
    else window.speechSynthesis?.cancel();
  }
  function speak(text) {
    if (!text) return;
    stop();
    if (bridge) return bridge.speak(text);
    const engine=window.speechSynthesis;
    const local=engine?.getVoices().find(v=>v.localService && /^(zh|cmn)/i.test(v.lang));
    if (!local) {
      $('voiceNotice').textContent='没有找到离线中文语音。可用系统读屏，或安装中文语音包后重试。';
      announce(text);
      return;
    }
    $('voiceNotice').textContent='';
    const speech=new SpeechSynthesisUtterance(text);
    speech.lang=local.lang; speech.voice=local; speech.rate=.9;
    speech.onerror=e=>{ if(!['canceled','interrupted'].includes(e.error)) $('voiceNotice').textContent='本机朗读不可用，可用系统读屏读取文字。'; };
    engine.speak(speech);
  }
  if (!bridge) window.speechSynthesis?.getVoices();
  function preference(id, enabled, initial=false) {
    $(id).setAttribute('aria-pressed',String(enabled));
    if (id==='blind') {
      document.body.classList.toggle('blind',enabled);
      $('guide').hidden=!enabled;
      const grid=document.querySelector('.workspace'), reader=document.querySelector('.reader');
      if (enabled) grid.prepend(reader); else grid.append(reader);
    } else if (id==='big') document.documentElement.classList.toggle('large',enabled);
    else document.body.classList.toggle('hc',enabled);
    if (!initial) {
      try { localStorage.setItem('scorebraille.'+id,String(enabled)); } catch {}
      announce($(id).textContent+(enabled?'已开启':'已关闭'));
    }
  }
  for (const id of ['blind','big','contrast']) {
    let enabled=false;
    try { enabled=localStorage.getItem('scorebraille.'+id)==='true'; } catch {}
    preference(id,enabled,true);
    action(id,()=>preference(id,$(id).getAttribute('aria-pressed')!=='true'));
  }
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape') stop();
    if (event.altKey && event.shiftKey && event.code==='KeyB' && !$('manual').open) {
      event.preventDefault(); $('blind').click(); $('blind').focus();
    }
  });
  function setOptions(id, array, value) {
    $(id).replaceChildren(...array.map(([val,label])=>new Option(label,String(val))));
    if (value!==undefined) $(id).value=String(value);
  }
  setOptions('pitch',[...'CDEFGAB'].flatMap(k=>[[k,k], [k+'#','升 '+k],[k+'b','降 '+k]]).concat([['rest','休止符']]));
  setOptions('octave',Array.from({length:10},(_,i)=>[i,i]));
  setOptions('duration',Score.types.slice(0,5).map(t=>[t,Score.lengths[t]]));
  const now = () => state.notes[state.index];
  const speakLabel = (n,i) => '第 '+n.measure+' 小节，第 '+(i+1)+' 音，'+Score.describe(n);
  const xmlOptions = () => ({part:+$('part').value,staff:+$('staff').value||1,width:+$('width').value});
  const scanOptions = () => {
    const [beats,beatType]=$('meter').value.split('/').map(Number);
    return {beats,beatType,clef:$('clef').value};
  };
  function draw() {
    if (!state.canvas) return;
    const el=$('image'), src=state.canvas, ctx=el.getContext('2d');
    if (el.width!==src.width || el.height!==src.height) { el.width=src.width; el.height=src.height; }
    ctx.drawImage(src,0,0);
    const n=now();
    if (n && n.x!=null) {
      const gap=state.staves[n.staff].gap;
      ctx.strokeStyle='#4937b9'; ctx.fillStyle='rgba(92,67,222,.13)'; ctx.lineWidth=Math.max(2,gap*.15);
      ctx.beginPath();ctx.arc(n.x,n.y,gap,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
  action('image',event=>{
    if (!state.canvas) return;
    const r=$('image').getBoundingClientRect();
    const x=(event.clientX-r.left)*state.canvas.width/r.width, y=(event.clientY-r.top)*state.canvas.height/r.height;
    let d=Infinity, best=-1;
    state.notes.forEach((n,i)=>{ if (n.x==null) return; const dist=Math.hypot(n.x-x,n.y-y);
      if (dist<d) {best=i; d=dist;} });
    if (best>=0) select(best);
  });
  function measureSummary() {
    const groups=new Map();
    state.notes.forEach(n=>{
      if (!groups.has(n.measure)) groups.set(n.measure,[]);
      groups.get(n.measure).push(Score.describe(n));
    });
    const lines=[];
    for (const [number,notes] of groups) {
      const p=document.createElement('p');
      p.textContent='第 '+number+' 小节，'+notes.join('。')+'。';
      lines.push(p);
    }
    $('allNotes').replaceChildren(...lines);
  }
  function select(i,quiet=false) {
    const notes=state.notes;
    if (!notes[i]) return;
    state.index=i;
    const n=now(), count=notes.length;
    $('position').textContent='第 '+(i+1)+' / '+count+' 音';
    $('now').textContent=speakLabel(n,i);
    unavailable('prev',i===0); unavailable('next',i===count-1);
    unavailable('prevBar',n.measure===notes[0].measure); unavailable('nextBar',n.measure===notes[count-1].measure);
    $('remove').disabled=count===1; $('undo').disabled=!state.undo.length;
    $('pitch').value=n.rest?'rest':n.step+({1:'#','-1':'b'}[n.alter]||'');
    $('octave').value=n.octave; $('octave').disabled=!!n.rest; $('duration').value=n.type;
    const low=notes[i-1]?.measure||1, high=notes[i+1]?.measure || low+1;
    setOptions('bar',Array.from({length:i?high-low+1:1},(_,k)=>[low+k,low+k]),n.measure);
    const chips=$('chips');
    // A sliding window keeps even large works navigable by keyboard.
    const start=Math.max(0,Math.min(i-12,count-25)), end=Math.min(start+25,count);
    if (chips.dataset.start!==String(start)) {
      const nodes=[];
      for (let j=start;j<end;j++) {
        if (j>start && notes[j-1].measure!==notes[j].measure) {
          const div=document.createElement('span'); div.className='divider'; nodes.push(div);
        }
        const b=document.createElement('button'); b.textContent=Score.pitch(notes[j]); b.dataset.index=j;
        b.setAttribute('aria-label',speakLabel(notes[j],j));
        b.onclick=()=>{ select(j); chips.querySelector('[aria-pressed=true]')?.focus({preventScroll:true}); };
        nodes.push(b);
      }
      chips.replaceChildren(...nodes); chips.dataset.start=start;
    }
    for(const b of chips.querySelectorAll('button')){
      const active=Number(b.dataset.index)===i;
      b.setAttribute('aria-pressed',String(active)); b.tabIndex=active?0:-1;
      if (active) {
        const r=b.getBoundingClientRect(), c=chips.getBoundingClientRect();
        if (r.left<c.left+4 || r.right>c.right-4) chips.scrollLeft+=r.left-c.left-(c.width-r.width)/2;
      }
    }
    draw();
    if (!quiet) announce($('now').textContent);
  }
  $('chips').onkeydown=e=>{
    if (e.key!=='ArrowRight' && e.key!=='ArrowLeft') return;
    e.preventDefault(); select(state.index+(e.key==='ArrowRight'?1:-1));
    $('chips').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
  action('prev',()=>select(state.index-1));
  action('next',()=>select(state.index+1));
  action('prevBar',()=>{
    const before=state.notes.slice(0,state.index).reverse().find(n=>n.measure<now().measure);
    if (before) select(state.notes.findIndex(n=>n.measure===before.measure));
  });
  action('nextBar',()=>select(state.notes.findIndex(n=>n.measure>now().measure)));
  action('speak',()=>speak($('now').textContent));
  action('speakBar',()=>speak('第 '+now().measure+' 小节。'+state.notes.filter(n=>n.measure===now().measure).map(Score.describe).join('。')));
  action('instructions',()=>speak($('guide').querySelector('p').textContent+'使用上一音、下一音切换音符。按退出键停止朗读。'));
  action('stop',stop);
  function cell(index,quiet=false) {
    const n=state.cells.length;
    if(index<0 || index>=n) return;
    state.cell=index;
    unavailable('before',index===0); unavailable('after',index===n-1);
    const row=state.lineEnds.findIndex(end=>end>index), col=index-(state.lineEnds[row-1]||0)+1;
    $('currentDot').textContent=(col===1&&row?'换行，':'')+'第 '+(row+1)+' 行，第 '+col+' 方，'+Score.dots(state.cells[index]);
    $('cells').querySelector('.active')?.classList.remove('active');
    if (!quiet) {
      $('cells').querySelector('[data-cell="'+index+'"]')?.classList.add('active');
      announce($('currentDot').textContent);
    }
  }
  action('before',()=>cell(state.cell-1));
  action('after',()=>cell(state.cell+1));
  action('speakDot',()=>speak($('currentDot').textContent));
  function output() {
    const {unicode,brf}=state.result;
    const labels={unicode:'Unicode 音乐盲文',brf:'BRF 盲文编码',dots:'六点盲文点位'};
    for (const id of Object.keys(labels)) $(id).setAttribute('aria-pressed',String(id===state.mode));
    const lines=unicode.split('\n');
    state.cells=unicode.replace(/\n/g,'');
    let total=0;
    state.lineEnds=lines.map(line=>total+=line.length);
    const visual=state.mode==='unicode' && state.cells.length<=1600;
    $('out').classList.toggle('sr',visual);
    $('out').setAttribute('aria-label',labels[state.mode]);
    $('out').value=state.mode==='brf'?brf:state.mode==='unicode'?unicode:
      lines.map(line=>Array.from(line,Score.dots).join(' | ')).join('\n');
    $('cells').hidden=!visual;
    $('cells').replaceChildren();
    if (visual) {
      let k=0;
      for (const line of lines) {
        const div=document.createElement('div');div.className='dotsline';
        for (const ch of line) {
          const elt=document.createElement('span'); elt.className='cell'; elt.dataset.cell=k++;
          elt.title=Score.dots(ch);
          for(let j=0;j<6;j++) {
            const dot=document.createElement('b');
            if ((ch.charCodeAt(0)-0x2800)&(1<<j)) dot.className='on';
            elt.append(dot);
          }
          div.append(elt);
        }
        $('cells').append(div);
      }
    }
    $('count').textContent=lines.length+' 行 · '+state.cells.length+' 方';
    $('download').lastChild.textContent={unicode:'导出盲文',brf:'导出 BRF',dots:'导出点位'}[state.mode];
    cell(Math.min(state.cell,state.cells.length-1),true);
  }
  for (const id of ['unicode','brf','dots']) action(id,()=>{ state.mode=id;output();announce($('out').getAttribute('aria-label')+'，'+$('count').textContent); });
  function render(reset=true) {
    lockOutput(false);
    if (reset) { state.index=0; state.undo=[]; }
    $('problem').hidden=true;
    const img=!!state.canvas;
    $('filename').textContent=state.filename; $('picture').hidden=!img; $('xml').hidden=img;
    $('edit').hidden=!img; $('morebox').hidden=!img || $('more').getAttribute('aria-expanded')!=='true';
    $('proofTitle').textContent=img?'音符校对':'音符浏览';
    $('summary').textContent=state.result.measures+' 小节 · '+state.notes.length+' 个音符';
    delete $('chips').dataset.start;
    select(state.index,true); measureSummary(); state.cell=0; output();
    const messages=[...new Set([...state.warnings,...state.result.warnings])];
    messages.push('结果为试读稿，正式使用前请由熟悉音乐盲文的人核校。');
    $('warnings').replaceChildren(...messages.map(t=>{ const li=document.createElement('li');li.textContent=t;return li; }));
    const source=img?'':state.parts[state.options.part].name+'，第 '+state.options.staff+' 谱表，';
    const priority=messages.find(t=>/不符|不一致|未识别|不支持|略过/.test(t))||messages[0];
    announce(state.filename+'，'+source+$('summary').textContent+'。'+$('now').textContent+'。共 '+messages.length+' 条提示。'+priority);
  }
  function recognize(canvas,filename) {
    const opts=scanOptions();
    const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
    const detected=StaffOMR.recognize(image,opts);
    const result=BrailleMusic.convert(detected.xml,{width:+$('width').value});
    Object.assign(state,detected,{result,canvas,filename,options:opts});
    render();
  }
  function demo() {
    ++state.request;
    stop();
    $('clef').value='G';$('meter').value='4/4';
    try { recognize(Score.example(),'内置示例'); } catch(e) {error(e);}
  }
  action('demo',demo);
  action('scan',()=>{ try {recognize(state.canvas,state.filename);} catch(e) {error(e);} });
  for (const id of ['clef','meter']) $(id).onchange=()=>announce('点击重新识别应用设置，将重置手动修改。');
  function xmlView(xml,filename,parts,opts) {
    const result=BrailleMusic.convert(xml,opts);
    const notes=Score.readNotes(xml,opts.part,opts.staff);
    if (!notes.length) throw Error('当前谱表没有可听读的音符，请切换谱表。');
    Object.assign(state,{xml,filename,parts,notes,result,canvas:null,warnings:[],options:opts});
    setOptions('part',parts.map((p,i)=>[i,p.name||'声部 '+(i+1)]),opts.part);
    setOptions('staff',Array.from({length:parts[opts.part].staves},(_,i)=>[i+1,'第 '+(i+1)+' 谱表']),opts.staff);
    render();
  }
  function changeXml(partChange) {
    const opts=xmlOptions(); if (partChange) opts.staff=1;
    try {
      if (partChange) return firstReadable(state.xml,state.filename,state.parts,opts.part);
      xmlView(state.xml,state.filename,state.parts,opts);
    }
    catch(e) { $('part').value=state.options.part;$('staff').value=state.options.staff;error(e); }
  }
  function firstReadable(xml,filename,parts,onlyPart) {
    let firstError;
    const end=onlyPart===undefined?parts.length:onlyPart+1;
    for(let part=onlyPart||0;part<end;part++) {
      for(let staff=1;staff<=parts[part].staves;staff++) {
        try {return xmlView(xml,filename,parts,{part,staff,width:+$('width').value});}
        catch(e) { if(!firstError) firstError=e; }
      }
    }
    throw firstError || Error('没有可读的谱表。');
  }
  $('part').onchange=()=>changeXml(true); $('staff').onchange=()=>changeXml(false);
  $('width').onchange=()=>{
    try {
      state.result=BrailleMusic.convert(state.xml,state.canvas?{width:+$('width').value}:xmlOptions());
      render(false);
    } catch(e) { error(e); }
  };
  async function load(file) {
    if (!file) return;
    stop();
    const request=++state.request;
    lockOutput(true);
    announce('正在处理 '+file.name);
    try {
      if (file.size>24*1024*1024) throw Error('请使用不超过 24 MB 的图片或 12 MB 的乐谱。');
      if (/\.(musicxml|xml|mxl)$/i.test(file.name)) {
        const xml=await Score.readXML(await file.arrayBuffer());
        if (request!==state.request) return;
        const parts=BrailleMusic.inspect(xml);
        firstReadable(xml,file.name,parts);
      } else if (/^image\/(png|jpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)) {
        const canvas=await Score.image(file);
        if (request===state.request) recognize(canvas,file.name);
      } else throw Error('请导入 JPG、PNG、WebP、MusicXML 或 MXL。PDF 可先用 Audiveris 转换为 MusicXML。');
    } catch(e) {
      if (request===state.request) {
        $('resume').hidden=!state.result;
        error('导入失败。'+e.message+' 已暂停导出，请重新导入或恢复上一份乐谱。');
      }
    }
  }
  action('import',()=>$('file').click());
  $('file').onchange=()=>{const f=$('file').files[0];$('file').value='';load(f);};
  document.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('drag');});
  document.addEventListener('dragleave',()=>document.body.classList.remove('drag'));
  document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');load(e.dataTransfer.files[0]);});
  function edit(change,remember=true) {
    const prior={notes:state.notes,index:state.index};
    state.notes=prior.notes.map(n=>({...n}));
    try {
      change();
      let last=0,m=0;
      state.notes.forEach(n=>{if (n.measure!==last){m++;last=n.measure;}n.measure=m;});
      const xml=StaffOMR.toMusicXML(state.notes,state.options);
      const result=BrailleMusic.convert(xml,{width:+$('width').value});
      if (remember) {
        state.undo.push(prior);
        if (state.undo.length>30) state.undo.shift();
      }
      state.xml=xml; state.result=result;
      state.warnings=state.warnings.filter(s=>!s.includes('小节的时值'));
      const totals=new Map();
      state.notes.forEach(n=>totals.set(n.measure,(totals.get(n.measure)||0)+4/2**Score.types.indexOf(n.type)));
      const bad=[...totals].filter(([,v])=>v!==state.options.beats*4/state.options.beatType);
      if (bad.length) state.warnings.push('第 '+bad.slice(0,12).map(([k])=>k).join('、')+' 小节的时值与拍号不符。');
      render(false);
    } catch(e) {Object.assign(state,prior);error(e);}
  }
  $('pitch').onchange=()=>edit(()=>{
    const n=now(), value=$('pitch').value;
    n.rest=value==='rest';
    if(!n.rest){n.step=value[0]; n.alter=({'#':1,b:-1}[value[1]]||0);}
  });
  $('octave').onchange=()=>edit(()=>{now().octave=+$('octave').value;});
  $('duration').onchange=()=>edit(()=>{now().type=$('duration').value;});
  $('bar').onchange=()=>edit(()=>{now().measure=+$('bar').value;});
  action('more',()=>{ $('morebox').hidden=!$('morebox').hidden; $('more').setAttribute('aria-expanded',String(!$('morebox').hidden)); });
  action('add',()=>edit(()=>{
    state.notes.splice(state.index+1,0,{...now(),x:null,y:null});
    state.index++;
  }));
  action('remove',()=>edit(()=>{ state.notes.splice(state.index,1);state.index=Math.min(state.index,state.notes.length-1); }));
  action('undo',()=>edit(()=>{ const s=state.undo.pop(); state.index=s.index; state.notes=s.notes.map(n=>({...n})); },false));
  function save(suffix,text) {
    if (!text) return;
    const stem=state.filename.replace(/\.[^.]+$/,'').replace(/[^\p{Letter}\p{Number}._-]+/gu,'-').slice(0,64);
    const staff=state.canvas || suffix==='.musicxml'?'':'-P'+(state.options.part+1)+'-S'+state.options.staff;
    const name='ScoreBraille-'+stem+staff+suffix;
    if (bridge) bridge.saveFile(name,text);
    else {
      const url=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
      const a=document.createElement('a'); a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    announce('已请求保存 '+name);
  }
  function selected() {
    return state.mode==='brf'?state.result.brf:state.mode==='unicode'?state.result.unicode:$('out').value;
  }
  async function copy(msg, feedback=false) {
    let info='已复制';
    try {
      if (!msg.trim()) throw Error('empty');
      if (bridge) bridge.copyText(msg);
      else if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(msg);
      else {
        const area=feedback?$('message'):$('out');area.focus();area.select();
        if(!document.execCommand('copy')) throw Error('copy');
      }
    } catch {info=msg.trim()?'无法自动复制，请选中文字手动复制。':'请先填写反馈。';}
    if (feedback) $('copied').textContent=info;
    else {
      announce(info); $('copy').lastChild.textContent=info;
      clearTimeout(copy.timer);copy.timer=setTimeout(()=>{ $('copy').lastChild.textContent='复制'; },2000);
    }
  }
  action('copy',()=>copy(selected()));
  action('download',()=>save({unicode:'.txt',brf:'.brf',dots:'-dots.txt'}[state.mode],selected()));
  action('saveBrf',()=>save('.brf',state.result.brf));
  action('saveXml',()=>save('.musicxml',state.xml));
  action('saveNotes',()=>save('-notes.txt',Array.from($('allNotes').children,p=>p.textContent).join('\r\n')));
  function dialog(report) {
    $('manualTitle').textContent=report?'反馈需求':'使用帮助';
    $('how').hidden=report; $('report').hidden=!report;$('copied').textContent='';
    $('manual').showModal();
  }
  action('help',()=>dialog(false));
  action('feedback',()=>dialog(true));
  action('close',()=>$('manual').close());
  action('copyMessage',()=>copy($('message').value,true));
  demo();
  if (!bridge && 'serviceWorker' in navigator && location.protocol==='https:' && location.hostname!=='app.scorebraille.local')
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
