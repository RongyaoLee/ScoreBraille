/* global Score, BrailleMusic, StaffOMR, ScoreReader, ScoreMultiScan, EngineI18n, Locale */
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
  Locale.collect();
  Locale.set(Locale.initial());
  const tr=(zh,en)=>Locale.en()?en:zh;
  // Examples choose their own mode without changing future imports.
  let advancedImports=true;
  const endMark=()=>tr('。','. ');
  const barTitle=k=>tr('第 '+k+' 小节','Bar '+k);
  const namedStaff=k=>tr('第 '+k+' 谱表','Staff '+k);
  const rowName=i=>tr('第 '+(i+1)+' 行','Line '+(i+1));
  const displayName=()=>state.demo===3?tr('三行示例','Three-line demo'):state.demo===1?tr('内置示例','Basic demo'):state.demo===2?tr('进阶示例','Advanced demo'):state.filename;
  const state = {notes:[], index:0, cell:0, xml:'', canvas:null, undo:[], options:null,
    mode:'unicode', filename:'', warnings:[], result:null, parts:[], request:0};
  const action = (id, fn) => $(id).addEventListener('click',event=>{
    if ($(id).getAttribute('aria-disabled')!=='true') fn(event);
  });
  const unavailable = (id,flag) => $(id).setAttribute('aria-disabled',String(flag));
  function lockOutput(locked) {
    for (const id of ['copy','saveBrf','download','saveXml','saveNotes']) $(id).disabled=locked;
    document.querySelector('.workspace').inert=locked;
    document.querySelector('.workspace').setAttribute('aria-busy',String(locked && $('resume').hidden));
    $('resume').hidden=true;
  }
  action('resume',()=>{
    lockOutput(false);$('problem').hidden=true;
    $('readerTitle').focus(); announce(tr('已恢复 ','Resumed ')+displayName()+endMark()+$('now').textContent);
  });
  function announce(text) {
    $('live').textContent='';
    clearTimeout(announce.timer);
    announce.timer=setTimeout(()=>{ $('live').textContent=text; },55);
  }
  function error(e) {
    clearTimeout(announce.timer);
    $('problem').hidden=false;
    $('problem').textContent=String(e.message || e);
    $('problem').focus();
    if($('autoVoice').checked) speak($('problem').textContent);
  }
  let audioContext, toneWave, toneNodes=[], speaking=null, serial=0;
  const noVoice=()=>tr('找不到可用的本机语音。请展开“查看全部音名与时值”用读屏阅读，或安装中文离线语音包。','Offline speech is unavailable. Open All notes and durations for your screen reader or install a local English voice.');
  function voiceEnd(id,ok) {
    if (!speaking || id!==speaking.id) return;
    const {resolve,reject,timeout}=speaking;
    clearTimeout(timeout); speaking=null;
    if(ok) resolve(); else reject(new Error(noVoice()));
  }
  if (bridge) window.onSpeechEnd=voiceEnd;
  function speakSegment(text) {
    return new Promise((resolve,reject)=>{
      bridge?.setSpeechRate?.(+$('speed').value);
      const id=serial=serial%2147483646+1;
      const timeout=setTimeout(()=>{voiceEnd(id,false); stopVoice();},180000);
      speaking={id,resolve,reject,timeout};
      try {
        if (bridge) return bridge.speakSegment(text,document.documentElement.lang,id);
        const engine=window.speechSynthesis;
        const matching=(engine?.getVoices()||[]).filter(v=>v.localService && (Locale.en()? /^en/i : /^(zh|cmn)/i).test(v.lang));
        const voice=matching.find(v=>(Locale.en()? /^en-US\b/i : /^(zh|cmn)-(?:Hans-)?CN\b/i).test(v.lang)) || matching[0];
        if (!voice) return voiceEnd(id,false);
        const utterance=new SpeechSynthesisUtterance(text);
        utterance.lang=voice.lang; utterance.voice=voice; utterance.rate=+$('speed').value;
        utterance.onend=()=>voiceEnd(id,true);
        utterance.onerror=()=>voiceEnd(id,false);
        engine.speak(utterance);
      } catch { voiceEnd(id,false); }
    });
  }
  const reader=ScoreReader.create({
    speakSegment, stopVoice, onPosition:index=>select(index,true),
    onState:status=>{
      unavailable('pauseRead',!['paused','playing'].includes(status));
      $('pauseRead').textContent=status==='paused'?tr('继续','Resume'):tr('暂停','Pause');
      $('playing').textContent=({playing:tr('正在连读','Reading'),paused:tr('已暂停','Paused'),ended:tr('朗读完毕','Finished')})[status]||'';
      $('voiceNotice').textContent=status==='error'?noVoice():'';
      if (status==='error') { $('transcript').open=true; $('autoVoice').checked=false; }
      if (status==='ended') { select(state.notes.length-1,true); announce($('playing').textContent); }
      if (status==='paused') announce($('playing').textContent);
    }
  });
  function stopTone() {
    if (!toneNodes.length) return;
    const active=toneNodes; toneNodes=[];
    const nowTime=audioContext?audioContext.currentTime:0;
    for (const {osc,gain} of active) {
      try {
        if (gain && audioContext) {
          gain.gain.cancelScheduledValues(nowTime);
          gain.gain.setValueAtTime(Math.max(0.0001,gain.gain.value),nowTime);
          gain.gain.exponentialRampToValueAtTime(0.0001,nowTime+0.018);
          osc.stop(nowTime+0.02);
        } else osc.stop();
      } catch {}
    }
  }
  function stop() { reader.stop(); stopVoice(); }
  function stopVoice() {
    if (speaking) voiceEnd(speaking.id,true);
    stopTone();
    if (bridge) bridge.stopSpeaking();
    else window.speechSynthesis?.cancel();
  }
  function speak(text) {
    if (!text) return;
    stop();
    clearTimeout(announce.timer);
    $('voiceNotice').textContent='';
    const attempt=serial%2147483646+1;
    speakSegment(text).catch(()=>{
      if (serial!==attempt) return;
      $('autoVoice').checked=false;
      $('voiceNotice').textContent=noVoice();
      announce(text);
    });
  }
  function feedback(text) {
    if ($('autoVoice').checked) speak(text);
    else announce(text);
  }
  try {
    const rate=localStorage.getItem('scorebraille.rate');
    if (Array.from($('speed').options).some(o=>o.value===rate)) $('speed').value=rate;
  } catch {}
  $('speed').onchange=()=>{
    const running=reader.getState()==='playing';
    if(running) reader.pause();
    try {localStorage.setItem('scorebraille.rate',$('speed').value);} catch {}
    if(running) reader.resume();
    else if ($('autoVoice').checked && reader.getState()!=='paused') speak($('now').textContent);
  };
  $('autoVoice').onchange=()=>{
    stop();
    if ($('autoVoice').checked) speak(tr('已开启自动播报。','Automatic speech on. ')+$('now').textContent);
    else announce(tr('自动播报已关闭。','Automatic speech off.'));
  };
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) return;
    if (reader.getState()==='playing') reader.pause(); else stopVoice();
  });
  function overview() {
    const count=state.canvas?$('scanInfo').textContent:$('rangeInfo').textContent;
    return [count, $('summary').textContent.split(' · ').slice(-2).join(', '),
      $('now').textContent, state.priority].filter(Boolean).join(endMark());
  }
  action('orientation',()=>speak(overview()));
  function updateMark(index) {
    state.mark=index;
    unavailable('goMark',index==null);
    $('markInfo').textContent=index==null?'':tr('已标记第 '+(index+1)+' 音','Note '+(index+1)+' marked');
  }
  action('setMark',()=>{updateMark(state.index);feedback($('markInfo').textContent);});
  action('goMark',()=>select(state.mark));
  action('jumpBar',()=>{
    const bar=$('gotoBar').valueAsNumber;
    const i=state.notes.findIndex(n=>n.measure===bar);
    if(i<0) return feedback(tr('当前范围没有这个小节的音符。','There are no notes in this bar in the current selection.'));
    select(i);
  });
  if (!bridge && window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged',()=>window.speechSynthesis.getVoices());
  }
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
      announce($(id).textContent+(enabled?tr('已开启',' on'):tr('已关闭',' off')));
    }
  }
  for (const id of ['blind','big','contrast']) {
    let enabled=false;
    try { enabled=localStorage.getItem('scorebraille.'+id)==='true'; } catch {}
    preference(id,enabled,true);
    action(id,()=>preference(id,$(id).getAttribute('aria-pressed')!=='true'));
  }
  document.addEventListener('keydown',event=>{
    if (event.key==='Escape') { stop(); return; }
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || $('manual').open) return;
    if (event.code==='KeyB') { event.preventDefault(); $('blind').click(); $('blind').focus(); return; }
    if (document.querySelector('.workspace')?.inert) return;
    const map={ArrowLeft:'prev',ArrowRight:'next',ArrowUp:'prevBar',ArrowDown:'nextBar',
      BracketLeft:'prevLine',BracketRight:'nextLine',KeyP:'tone',KeyM:'toneBar'};
    if (event.code==='KeyR') {
      event.preventDefault();
      if (['playing','paused'].includes(reader.getState())) $('pauseRead').click();
      else $('readHere').click();
      return;
    }
    const target=map[event.code];
    if (target && !$(target).hidden) { event.preventDefault(); $(target).click(); }
  });
  function setOptions(id, array, value) {
    $(id).replaceChildren(...array.map(([val,label])=>new Option(label,String(val))));
    if (value!==undefined) $(id).value=String(value);
  }
  function localizedMenus(){
    setOptions('pitch',[...'CDEFGAB'].flatMap(k=>[[k,k], [k+'#',tr('升 '+k,k+' sharp')],[k+'b',tr('降 '+k,k+' flat')]]).concat([['rest',tr('休止符','Rest')]]));
  setOptions('octave',Array.from({length:10},(_,i)=>[i,i]));
  setOptions('duration',Score.types.slice(0,5).map(t=>[t,Score.lengths[t]]));
  }
  localizedMenus();
  const now = () => state.notes[state.index];
  const speakLabel = (n,i) => (state.canvas?rowName(n.staff)+tr('，',', '):'')+barTitle(n.measure)+tr('，第 '+(i+1)+' 音，',', note '+(i+1)+', ')+Score.describe(n);
  const xmlOptions = () => ({part:+$('part').value,staff:+$('staff').value||1,width:+$('width').value});
  const scanOptions = () => {
    const [beats,beatType]=$('meter').value.split('/').map(Number);
    return {beats,beatType,clef:$('clef').value,advanced:$('advanced').checked};
  };
  function draw() {
    if (!state.canvas) return;
    const el=$('image'), src=state.canvas, ctx=el.getContext('2d');
    if (el.width!==src.width || el.height!==src.height) { el.width=src.width; el.height=src.height; }
    ctx.drawImage(src,0,0);
    const n=now();
    if (n && n.x!=null) {
      const gap=state.staves[n.staff].gap;
      const frame=$('drop'), y=n.y*el.clientHeight/el.height;
      if (y<frame.scrollTop+10 || y>frame.scrollTop+frame.clientHeight-10) frame.scrollTop=y-frame.clientHeight/2;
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
  function scanSummary() {
    if (!state.canvas) { $('linesNav').hidden=true; return ''; }
    const rows=state.rows=state.staves.map(()=>({first:-1,count:0}));
    state.notes.forEach((n,i)=>{
      const row=rows[n.staff]; if (!row.count++) row.first=i;
    });
    const count=rows.filter(r=>r.count).length;
    const summary=tr('检测到 '+rows.length+' 行，'+count+' 行有音符',rows.length+(rows.length===1?' line detected':' lines detected')+', '+count+' with notes');
    $('linesNav').hidden=rows.length<2;
    setOptions('line',rows.map((r,i)=>[i,rowName(i)+tr('，'+r.count+' 个音符',', '+r.count+' notes')]));
    rows.forEach((r,i)=>{ $('line').options[i].disabled=!r.count; });
    const quality={
      'low-resolution':tr('分辨率较低，可分行近拍。','Low resolution. Try a closer photo.'),
      'low-contrast':tr('对比度较低。','Low contrast.'),
      'uneven-light':tr('光线不均，请避免阴影。','Uneven light. Avoid shadows.'),
      soft:tr('图像偏模糊，请对焦后重拍。','Soft focus. Try refocusing.')
    }[state.scan.quality];
    const method=state.scan.multi?tr('已分行处理','Scanned by line'):state.scan.used==='enhanced'?tr('已增强锐化','Enhanced'):tr('使用原图','Original');
    const clipped=state.staves.some(s=>s.x1<s.gap*.5 || state.canvas.width-s.x2<s.gap*.5 ||
      s.lines[0]<s.gap || state.canvas.height-s.lines[4]<s.gap);
    const edges=clipped?tr('谱线靠近边缘，可能裁掉了音符。请将手机稍移远再拍。','Staff near an edge. Notes may be cut off. Try moving the phone farther away.'):'';
    const eighths=state.notes.filter(n=>n.type==='eighth' && !n.rest && !n.dots).length;
    const rhythm=state.options.advanced ? tr(eighths+' 个八分音符（不含附点）',
      eighths+(eighths===1?' eighth note':' eighth notes')+' (excluding dotted notes)') : '';
    const info=[summary,rhythm].filter(Boolean).join(' · ');
    $('scanInfo').textContent=[method,info,quality,edges].filter(Boolean).join(' · ');
    return info+' · ';
  }
  function jumpLine(direction) {
    for(let i=now().staff+direction;state.rows[i];i+=direction) {
      if (state.rows[i].count) return select(state.rows[i].first);
    }
  }
  action('prevLine',()=>jumpLine(-1));
  action('nextLine',()=>jumpLine(1));
  $('line').onchange=()=>select(state.rows[+$('line').value].first);
  function measureSummary() {
    const lines=[], groups=new Map();
    let next=0;
    function headings(until) {
      while(next<=until) {
        const h=document.createElement('h3');
        h.textContent=rowName(next)+(state.rows[next].count?'':tr('，未读到音符',', no notes detected'));
        lines.push(h); next++;
      }
    }
    state.notes.forEach(n=>{
      const id=[n.staff,n.measure].join('/');
      if (!groups.has(id)) groups.set(id,{staff:n.staff,number:n.measure,notes:[]});
      groups.get(id).notes.push(Score.describe(n));
    });
    for (const {number,staff,notes} of groups.values()) {
      if (state.canvas) headings(staff);
      const p=document.createElement('p');
      p.textContent=barTitle(number)+tr('，',', ')+notes.join(endMark())+endMark();
      p.dataset.bar=number;
      lines.push(p);
    }
    if (state.canvas) headings(state.rows.length-1);
    $('allNotes').replaceChildren(...lines);
  }
  function select(i,quiet=false) {
    const notes=state.notes;
    if (!notes[i]) return;
    if (!quiet) stop();
    state.index=i;
    const n=now(), count=notes.length;
    if(state.canvas) {
      $('line').value=n.staff;
      unavailable('prevLine',n.staff===notes[0].staff);
      unavailable('nextLine',n.staff===notes[count-1].staff);
    }
    const list=$('allNotes');
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const activeBar=list.querySelector('[data-bar="'+n.measure+'"]');
    if (activeBar) {
      activeBar.setAttribute('aria-current','true');
      if (list.clientHeight && quiet && reader.getState()==='playing') {
        const delta=activeBar.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(delta<0 || delta+activeBar.clientHeight>list.clientHeight) list.scrollTop+=delta;
      }
    }
    $('position').textContent=tr('第 '+(i+1)+' / '+count+' 音','Note '+(i+1)+' of '+count);
    $('now').textContent=speakLabel(n,i);
    unavailable('prev',i===0); unavailable('next',i===count-1);
    unavailable('prevBar',n.measure===notes[0].measure); unavailable('nextBar',n.measure===notes[count-1].measure);
    $('remove').disabled=count===1; $('undo').disabled=!state.undo.length;
    $('dotCount').value=String(n.dots||0);
    $('chord').checked=!!n.chord;
    $('chord').disabled=!i || n.rest || notes[i-1].rest || n.measure!==notes[i-1].measure;
    unavailable('tone',!!n.rest);
    const barHasPitch=state.notes.some(x=>x.measure===n.measure && !x.rest && !x.grace);
    unavailable('toneBar',!barHasPitch);
    $('pitch').value=n.rest?'rest':n.step+({1:'#','-1':'b'}[n.alter]||'');
    $('octave').value=n.octave; $('octave').disabled=!!n.rest; $('duration').value=n.type;
    if (state.canvas) {
      const low=notes[i-1]?.staff===n.staff?notes[i-1].measure:n.measure;
      const high=notes[i+1]?.staff===n.staff?notes[i+1].measure:(notes[i+1]?n.measure:low+1);
      setOptions('bar',Array.from({length:i?high-low+1:1},(_,k)=>[low+k,low+k]),n.measure);
      const canSplit=i>0 && !n.chord && notes[i-1].staff===n.staff && notes[i-1].measure===n.measure;
      const canMerge=i>0 && !n.chord && notes[i-1].staff===n.staff && notes[i-1].measure<n.measure;
      $('splitBar').disabled=!canSplit && !canMerge;
      $('splitBar').textContent=canMerge?tr('并入前小节','Merge with previous bar'):tr('此处分小节','Split bar here');
    }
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
    $('gotoBar').value=n.measure;
    if (!quiet) feedback($('now').textContent);
  }
  $('chips').onkeydown=e=>{
    let target=null;
    if (e.key==='ArrowRight') target=state.index+1;
    else if (e.key==='ArrowLeft') target=state.index-1;
    else if (e.key==='Home') target=0;
    else if (e.key==='End') target=state.notes.length-1;
    else if (e.key==='PageUp') {
      const before=state.notes.slice(0,state.index).reverse().find(n=>n.measure<now().measure);
      if (before) target=state.notes.findIndex(n=>n.measure===before.measure);
    } else if (e.key==='PageDown') {
      const next=state.notes.findIndex(n=>n.measure>now().measure);
      if (next>=0) target=next;
    } else return;
    e.preventDefault();
    if (target!=null && state.notes[target]) {
      select(target);
      $('chips').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
    }
  };
  action('prev',()=>select(state.index-1));
  action('next',()=>select(state.index+1));
  action('prevBar',()=>{
    const before=state.notes.slice(0,state.index).reverse().find(n=>n.measure<now().measure);
    if (before) select(state.notes.findIndex(n=>n.measure===before.measure));
  });
  action('nextBar',()=>select(state.notes.findIndex(n=>n.measure>now().measure)));
  action('speak',()=>speak($('now').textContent));
  action('speakBar',()=>speak(barTitle(now().measure)+endMark()+state.notes.filter(n=>n.measure===now().measure).map(Score.describe).join(endMark())));
  action('instructions',()=>speak($('guide').querySelector('p').textContent+tr('使用上一音、下一音切换音符。按退出键停止朗读。',' Use Previous note and Next note. Press Escape to stop.')));
  action('stop',stop);
  function readFrom(index) {
    stop();
    clearTimeout(announce.timer);
    reader.start(state.notes,index);
  }
  action('readAll',()=>readFrom(0));
  action('readHere',()=>readFrom(state.index));
  action('pauseRead',()=>reader.getState()==='paused'?reader.resume():reader.pause());
  // Warm harmonic waveform so bass-clef pitches stay audible on small speakers.
  async function ensureAudio() {
    if (!audioContext) {
      audioContext=new (window.AudioContext || window.webkitAudioContext)();
      if (typeof audioContext.createPeriodicWave==='function') {
        toneWave=audioContext.createPeriodicWave(
          new Float32Array([0,0,0,0,0]), new Float32Array([0,1,0.36,0.14,0.05]));
      }
    }
    await audioContext.resume();
    return audioContext;
  }
  function noteHz(n) {
    const key=(n.octave+1)*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[n.step])+(n.alter||0);
    return 440*2**((key-69)/12);
  }
  function schedulePitch(ctx,hz,start,duration,peak) {
    const osc=ctx.createOscillator(), gain=ctx.createGain();
    if (toneWave) osc.setPeriodicWave(toneWave);
    osc.frequency.setValueAtTime(hz,start);
    const attack=Math.min(0.02,duration*0.25);
    gain.gain.setValueAtTime(0.0001,start);
    gain.gain.linearRampToValueAtTime(peak,start+attack);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
    osc.connect(gain).connect(ctx.destination);
    const entry={osc,gain};
    toneNodes.push(entry);
    osc.onended=()=>{ const at=toneNodes.indexOf(entry); if (at>=0) toneNodes.splice(at,1); };
    osc.start(start); osc.stop(start+duration+0.02);
  }
  const beatSeconds=0.625; // ~96 BPM for clear rhythmic audition
  function eventBeats(n) {
    if (n.fullRest) return 4;
    const base={whole:4,half:2,quarter:1,eighth:0.5,'16th':0.25,'32nd':0.125,'64th':0.0625,'128th':0.03125}[n.type] || 1;
    const dots=n.dots||0;
    const tuplet=n.tuplet>1?2/n.tuplet:1;
    return base*(2-2**-dots)*tuplet;
  }
  // One written pitch or one written bar per explicit action, never automatic.
  action('tone',async()=>{
    const n=now();
    if (!n || n.rest) return;
    stop();
    try {
      const ctx=await ensureAudio();
      schedulePitch(ctx,noteHz(n),ctx.currentTime,0.84,0.14);
    } catch { $('voiceNotice').textContent=tr('此设备无法播放单音。','Audio playback is unavailable on this device.'); }
  });
  action('toneBar',async()=>{
    const cur=now();
    if (!cur) return;
    const barNotes=state.notes.filter(n=>n.measure===cur.measure && !n.grace);
    if (!barNotes.some(n=>!n.rest)) return;
    stop();
    try {
      const ctx=await ensureAudio();
      const events=[];
      for (const n of barNotes) {
        if (n.chord && events.length && !events[events.length-1].rest && !n.rest) {
          events[events.length-1].pitches.push(n);
        } else {
          events.push({rest:!!n.rest, pitches:n.rest?[]:[n], sec:Math.min(2.5,Math.max(0.14,eventBeats(n)*beatSeconds))});
        }
      }
      let offset=ctx.currentTime+0.02;
      const limit=offset+24;
      for (const ev of events) {
        if (offset>=limit) break;
        if (ev.pitches.length) {
          const peak=0.13/Math.sqrt(ev.pitches.length);
          const dur=Math.max(0.12,ev.sec*0.92);
          for (const p of ev.pitches) schedulePitch(ctx,noteHz(p),offset,dur,peak);
        }
        offset+=ev.sec;
      }
    } catch { $('voiceNotice').textContent=tr('此设备无法播放单音。','Audio playback is unavailable on this device.'); }
  });
  function cell(index,quiet=false) {
    const n=state.cells.length;
    if(index<0 || index>=n) return;
    state.cell=index;
    unavailable('before',index===0); unavailable('after',index===n-1);
    const row=state.lineEnds.findIndex(end=>end>index), col=index-(state.lineEnds[row-1]||0)+1;
    $('currentDot').textContent=(col===1&&row?tr('换行，','New line. '):'')+tr('第 '+(row+1)+' 行，第 '+col+' 方，','Line '+(row+1)+', cell '+col+', ')+Score.dots(state.cells[index]);
    $('cells').querySelector('.active')?.classList.remove('active');
    if (!quiet) {
      $('cells').querySelector('[data-cell="'+index+'"]')?.classList.add('active');
      feedback($('currentDot').textContent);
    }
  }
  action('before',()=>cell(state.cell-1));
  action('after',()=>cell(state.cell+1));
  action('speakDot',()=>speak($('currentDot').textContent));
  $('cellExplorer').addEventListener('keydown',e=>{
    if (e.key==='ArrowLeft') { e.preventDefault(); cell(state.cell-1); }
    else if (e.key==='ArrowRight') { e.preventDefault(); cell(state.cell+1); }
    else if (e.key==='Home') { e.preventDefault(); cell(0); }
    else if (e.key==='End') { e.preventDefault(); cell(state.cells.length-1); }
  });
  function output() {
    const {unicode,brf}=state.result;
    const labels=Locale.en()?{unicode:'Unicode music braille',brf:'Braille ASCII',dots:'Raised dots'}:{unicode:'Unicode 音乐盲文',brf:'BRF 盲文编码',dots:'六点盲文点位'};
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
          const idx=k++;
          const elt=document.createElement('span'); elt.className='cell'; elt.dataset.cell=idx;
          elt.title=Score.dots(ch);
          elt.onclick=()=>cell(idx);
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
    $('count').textContent=tr(lines.length+' 行 · '+state.cells.length+' 方',lines.length+(lines.length===1?' line':' lines')+' · '+state.cells.length+' cells');
    $('download').lastChild.textContent=(Locale.en()?{unicode:'Save braille',brf:'Export BRF',dots:'Save dot numbers'}:{unicode:'导出盲文',brf:'导出 BRF',dots:'导出点位'})[state.mode];
    cell(Math.min(state.cell,state.cells.length-1),true);
  }
  for (const id of ['unicode','brf','dots']) action(id,()=>{ state.mode=id;output();announce($('out').getAttribute('aria-label')+tr('，',', ')+$('count').textContent); });
  function render(reset=true) {
    stop();
    lockOutput(false);
    $('voiceNotice').textContent='';
    if (reset) { state.index=0; state.cell=0; state.undo=[]; updateMark(null); }
    else updateMark(state.mark);
    $('gotoBar').min=state.notes[0].measure;
    $('gotoBar').max=state.notes[state.notes.length-1].measure;
    $('problem').hidden=true;
    const img=!!state.canvas;
    $('filename').textContent=displayName(); $('picture').hidden=!img; $('xml').hidden=img;
    $('edit').hidden=!img; $('morebox').hidden=!img || $('more').getAttribute('aria-expanded')!=='true';
    $('proofTitle').textContent=img?tr('音符校对','Edit notes'):tr('音符浏览','Browse notes');
    $('summary').textContent=scanSummary()+tr(state.result.measures+' 小节 · '+state.notes.length+' 个音符',state.result.measures+(state.result.measures===1?' bar':' bars')+' · '+state.notes.length+(state.notes.length===1?' note':' notes'));
    delete $('chips').dataset.start;
    measureSummary(); select(state.index,true); output();
    const messages=[...new Set([...state.warnings,...state.result.warnings].map(m=>EngineI18n.text(m)))];
    if (img && state.scan.disagreement) messages.unshift(tr('不同处理方式读出的音符不一致，请对照原谱逐行检查。','Scan results differ. Check each line against the score.'));
    if (img) state.rows.forEach((row,i)=>{
      if (!row.count) {
        const warning=EngineI18n.text('第 '+(i+1)+' 行未识别出音符。');
        const at=messages.indexOf(warning);
        if (at>=0) messages.splice(at,1);
        messages.unshift(warning);
      }
    });
    $('saveXml').textContent=state.result.isExcerpt?tr('导出完整 MusicXML','Save full MusicXML'):tr('导出 MusicXML','Save MusicXML');
    messages.push(tr('结果为试读稿，正式使用前请由熟悉音乐盲文的人核校。','This is a draft. Ask a music braille reader to proofread it before use.'));
    $('warnings').replaceChildren(...messages.map(t=>{ const li=document.createElement('li');li.textContent=t;return li; }));
    const source=img?'':EngineI18n.text(state.parts[state.options.part].name)+', '+namedStaff(state.options.staff)+', ';
    const priority=messages.find(t=>/不符|不一致|未识别|不支持|略过|differ|mismatch|omitted|unsupported|No notes were detected/i.test(t))||messages[0];
    state.priority=priority;
    if (reset && $('autoVoice').checked) speak(overview());
    else if (!reset) feedback($('now').textContent);
    else announce(displayName()+', '+source+$('summary').textContent+endMark()+$('now').textContent+tr('。共 '+messages.length+' 条提示。','. '+messages.length+' review notes. ')+priority);
  }
  function recognize(canvas,filename,demo=0) {
    const opts=scanOptions();
    const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
    const {result:detected,image:processed,...scan}=ScoreMultiScan.recognize(image,opts,$('enhancement').value);
    const original=canvas;
    if(scan.used==='enhanced') {
      canvas=document.createElement('canvas');
      canvas.width=processed.width; canvas.height=processed.height;
      canvas.getContext('2d').putImageData(new ImageData(processed.data,canvas.width,canvas.height),0,0);
    }
    const result=BrailleMusic.convert(detected.xml,{width:+$('width').value});
    Object.assign(state,detected,{result,original,canvas,filename,options:opts,demo,scan});
    render();
  }
  function demo(advanced=false,multi=false) {
    ++state.request;
    stop();
    $('clef').value='G';$('meter').value='4/4';
    $('advanced').checked=advanced;
    $('enhancement').value='auto';
    try {
      if(multi) return recognize(Score.linesExample(),'three-lines',3);
      recognize(advanced?Score.advancedExample():Score.example(),advanced?'advanced-demo':'demo',advanced?2:1); } catch(e) {error(e);}
  }
  action('demo',()=>demo());
  action('advancedDemo',()=>demo(true));
  action('linesDemo',()=>demo(false,true));
  action('scan',()=>{ stop(); try {recognize(state.original,state.filename,state.demo);} catch(e) {error(e);} });
  $('advanced').addEventListener('change',()=>{ advancedImports=$('advanced').checked; });
  for (const id of ['clef','meter','advanced','enhancement']) $(id).onchange=()=>announce(tr('点击重新识别应用设置，将重置手动修改。','Rescan to apply. Manual edits will be reset.'));
  function xmlView(xml,filename,parts,opts) {
    const result=BrailleMusic.convert(xml,opts);
    const notes=Score.readNotes(xml,opts.part,opts.staff).filter(n=>n.measure>=result.fromBar && n.measure<=result.toBar);
    if (!notes.length) throw Error(tr('当前谱表没有可听读的音符，请切换谱表。','No readable notes on this staff. Choose another staff.'));
    Object.assign(state,{xml,filename,parts,notes,result,canvas:null,original:null,staves:[],rows:[],scan:null,warnings:[],options:opts,demo:0});
    xmlMenus();
    render();
  }
  function xmlMenus() {
    const {parts,options:opts,result}=state;
    for(const key of ['fromBar','toBar']) {
      $(key).max=result.totalMeasures; $(key).value=result[key];
    }
    $('rangeInfo').textContent=tr('当前为第 '+result.fromBar+' 至 '+result.toBar+' 小节，共 '+result.totalMeasures+' 小节。','Bars '+result.fromBar+'–'+result.toBar+' of '+result.totalMeasures+'.');
    setOptions('part',parts.map((p,i)=>[i,EngineI18n.text(p.name)||tr('声部 ','Part ')+(i+1)]),opts.part);
    setOptions('staff',Array.from({length:parts[opts.part].staves},(_,i)=>[i+1,namedStaff(i+1)]),opts.staff);
  }
  function applyRange(all) {
    const opts=xmlOptions();
    if (!all) {
      opts.fromBar=$('fromBar').valueAsNumber;
      opts.toBar=$('toBar').valueAsNumber;
      if(!Number.isInteger(opts.fromBar)||!Number.isInteger(opts.toBar)||opts.fromBar<1||opts.toBar>state.result.totalMeasures||opts.fromBar>opts.toBar)
        return error(tr('请按先后顺序输入 1 到 '+state.result.totalMeasures+' 之间的整数。','Use whole bar numbers from 1 to '+state.result.totalMeasures+' in order.'));
    }
    try { xmlView(state.xml,state.filename,state.parts,opts); } catch(e) {error(e);}
  }
  action('useRange',()=>applyRange(false)); action('full',()=>applyRange(true));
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
    throw firstError || Error(tr('没有可读的谱表。','No readable staff found.'));
  }
  $('part').onchange=()=>changeXml(true); $('staff').onchange=()=>changeXml(false);
  $('width').onchange=()=>{
    try {
      state.result=BrailleMusic.convert(state.xml,state.canvas?{width:+$('width').value}:{...state.options,...xmlOptions()});
      render(false);
    } catch(e) { error(e); }
  };
  async function load(file) {
    if (!file) return;
    stop();
    const request=++state.request;
    lockOutput(true);
    feedback(tr('正在识别乐谱，请稍候。','Reading your score. Please wait.'));
    try {
      if (file.size>24*1024*1024) throw Error(tr('请使用不超过 24 MB 的图片或 12 MB 的乐谱。','Choose images up to 24 MB or scores up to 12 MB.'));
      if (/\.(musicxml|xml|mxl)$/i.test(file.name)) {
        const xml=await Score.readXML(await file.arrayBuffer());
        if (request!==state.request) return;
        const parts=BrailleMusic.inspect(xml);
        firstReadable(xml,file.name,parts);
      } else if (/^image\/(png|jpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name)) {
        const canvas=await Score.image(file);
        if (request===state.request) {
          $('advanced').checked=advancedImports;
          recognize(canvas,file.name);
        }
      } else throw Error(tr('请导入 JPG、PNG、WebP、MusicXML 或 MXL。PDF 可先用 Audiveris 转换为 MusicXML。','Open a JPG, PNG, WebP, MusicXML or MXL file. For PDF, use Audiveris first.'));
    } catch(e) {
      if (request===state.request) {
        document.querySelector('.workspace').setAttribute('aria-busy','false');
        $('resume').hidden=!state.result;
        state.importError=e.message;
        showFailure();
      }
    }
  }
  function showFailure(){
    error(tr('导入失败。','Import failed. ')+EngineI18n.text(state.importError)+tr(' 已暂停导出，请重新导入或恢复上一份乐谱。',' Export paused. Retry or resume the previous score.'));
  }
  if (location.hostname==='app.scorebraille.local') window.importAudiveris=(base64,name)=>{
    if (typeof base64!=='string'||base64.length>16*1024*1024) return;
    return load(new File([Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0))],name));
  };
  action('import',()=>$('file').click());
  $('camera').hidden=!(bridge || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1));
  action('camera',()=>$('photo').click());
  $('photo').onchange=async()=>{
    const file=$('photo').files[0]; $('photo').value='';
    if (!file) return;
    try { await load(file); } finally { bridge?.releasePhoto?.(file.name); }
  };
  $('file').onchange=()=>{const f=$('file').files[0];$('file').value='';load(f);};
  document.addEventListener('dragover',e=>{e.preventDefault();document.body.classList.add('drag');});
  document.addEventListener('dragleave',()=>document.body.classList.remove('drag'));
  document.addEventListener('drop',e=>{e.preventDefault();document.body.classList.remove('drag');load(e.dataTransfer.files[0]);});
  function edit(change,remember=true) {
    const prior={notes:state.notes,index:state.index};
    state.notes=prior.notes.map(n=>({...n}));
    try {
      change();
      state.notes.forEach((n,i)=>{
        const prev=state.notes[i-1];
        if (!prev || n.rest || prev.rest || prev.measure!==n.measure) n.chord=false;
        if (n.chord) { n.type=prev.type; n.dots=prev.dots; }
      });
      let last=0,m=0;
      state.notes.forEach(n=>{if (n.measure!==last){m++;last=n.measure;}n.measure=m;});
      const xml=StaffOMR.toMusicXML(state.notes,state.options);
      const result=BrailleMusic.convert(xml,{width:+$('width').value});
      if (remember) {
        state.undo.push(prior);
        if (state.undo.length>30) state.undo.shift();
      }
      state.xml=xml; state.result=result; updateMark(null);
      state.warnings=state.warnings.filter(s=>!EngineI18n.isMeterWarning(s) && !/^第 \d+ 行未识别出音符。$|^No notes were detected on staff \d+\.$/.test(s));
      const totals=new Map();
      state.notes.forEach(n=>{ if(!n.chord) totals.set(n.measure,(totals.get(n.measure)||0)+StaffOMR.durationOf(n)); });
      const bad=[...totals].filter(([,v])=>v!==state.options.beats*4/state.options.beatType);
      if (bad.length) state.warnings.push('第 '+bad.slice(0,12).map(([k])=>k).join('、')+(bad.length>12?' 等':'')+' 小节的时值与拍号不符。');
      render(false);
    } catch(e) {Object.assign(state,prior);error(e);}
  }
  $('pitch').onchange=()=>edit(()=>{
    const n=now(), value=$('pitch').value;
    n.rest=value==='rest';
    if(!n.rest){
      n.step=value[0]; n.alter=({'#':1,b:-1}[value[1]]||0);
      if (!Number.isInteger(n.octave)) n.octave=state.options?.clef==='F'?3:4;
      if (!n.type) n.type='quarter';
    }
  });
  $('octave').onchange=()=>edit(()=>{now().octave=+$('octave').value;});
  function chordStart() {
    let i=state.index;
    while(i>0 && state.notes[i].chord) i--;
    return state.notes[i];
  }
  $('duration').onchange=()=>edit(()=>{ chordStart().type=$('duration').value; });
  $('dotCount').onchange=()=>edit(()=>{ chordStart().dots=+$('dotCount').value; });
  $('chord').onchange=()=>edit(()=>{ now().chord=$('chord').checked; });
  $('bar').onchange=()=>edit(()=>{
    const target=+$('bar').value;
    let i=state.index;
    while(i>0 && state.notes[i].chord) i--;
    state.notes[i].measure=target;
    while(state.notes[i+1]?.chord) state.notes[++i].measure=target;
  });
  action('splitBar',()=>edit(()=>{
    const i=state.index, n=now(), prev=state.notes[i-1];
    if (!i || !prev || n.chord || prev.staff!==n.staff) return;
    const delta=prev.measure===n.measure?1:-1;
    for (let j=i;j<state.notes.length;j++) state.notes[j].measure+=delta;
  }));
  action('more',()=>{ $('morebox').hidden=!$('morebox').hidden; $('more').setAttribute('aria-expanded',String(!$('morebox').hidden)); });
  action('add',()=>edit(()=>{
    const n=now();
    while(state.notes[state.index+1]?.chord) state.index++;
    state.notes.splice(++state.index,0,{...n,x:null,y:null,chord:false,beams:[]});
  }));
  action('remove',()=>edit(()=>{ const [removed]=state.notes.splice(state.index,1);
    if(!removed.chord && state.notes[state.index]?.chord) {
      state.notes[state.index].chord=false;
      if (removed.beams?.length) state.notes[state.index].beams=[...removed.beams];
    }
    state.index=Math.min(state.index,state.notes.length-1); }));
  action('undo',()=>edit(()=>{ const s=state.undo.pop(); state.index=s.index; state.notes=s.notes.map(n=>({...n})); },false));
  function save(suffix,text) {
    if (!text) return;
    const stem=state.filename.replace(/\.[^.]+$/,'').replace(/[^\p{Letter}\p{Number}._-]+/gu,'-').slice(0,64);
    const staff=state.canvas || suffix==='.musicxml'?'':'-P'+(state.options.part+1)+'-S'+state.options.staff;
    const range=staff && state.result.isExcerpt?'-bars-'+state.result.fromBar+'-'+state.result.toBar:'';
    const name='ScoreBraille-'+stem+staff+range+suffix;
    if (bridge) bridge.saveFile(name,text);
    else {
      const url=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));
      const a=document.createElement('a'); a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }
    announce(tr('已请求保存 ','Saving ')+name);
  }
  function selected() {
    return state.mode==='brf'?state.result.brf:state.mode==='unicode'?state.result.unicode:$('out').value;
  }
  async function copy(msg, feedback=false) {
    let info=tr('已复制','Copied');
    try {
      if (!msg.trim()) throw Error('empty');
      if (bridge) bridge.copyText(msg);
      else if(navigator.clipboard?.writeText) await navigator.clipboard.writeText(msg);
      else {
        const area=feedback?$('message'):$('out');area.focus();area.select();
        if(!document.execCommand('copy')) throw Error('copy');
      }
    } catch {info=msg.trim()?tr('无法自动复制，请选中文字手动复制。','Select the text and copy manually.'):tr('请先填写反馈。','Please add feedback first.');}
    if (feedback) $('copied').textContent=info;
    else {
      announce(info); $('copy').lastChild.textContent=info;
      clearTimeout(copy.timer);copy.timer=setTimeout(()=>{ $('copy').lastChild.textContent=tr('复制','Copy'); },2000);
    }
  }
  action('copy',()=>copy(selected()));
  action('download',()=>save({unicode:'.txt',brf:'.brf',dots:'-dots.txt'}[state.mode],selected()));
  action('saveBrf',()=>save('.brf',state.result.brf));
  action('saveXml',()=>save('.musicxml',state.xml));
  action('saveNotes',()=>save('-notes.txt',Array.from($('allNotes').children,p=>p.textContent).join('\r\n')));
  function dialog(report) {
    $('manualTitle').textContent=report?tr('反馈需求','Feedback'):tr('使用帮助','Help');
    $('how').hidden=report; $('report').hidden=!report;$('copied').textContent='';
    $('manual').showModal();
  }
  action('help',()=>dialog(false));
  action('feedback',()=>dialog(true));
  action('close',()=>$('manual').close());
  action('copyMessage',()=>copy($('message').value,true));
  action('language',()=>{
    stop();
    const lang=Locale.en()?'zh-CN':'en';
    Locale.set(lang);
    try {
      localStorage.setItem('scorebraille.lang',lang);
      const url=new URL(location.href);
      if (url.searchParams.has('lang')) {
        url.searchParams.set('lang',lang);
        history.replaceState(null,'',url);
      }
    } catch {}
    localizedMenus();
    $('voiceNotice').textContent='';
    if (!state.result) return demo();
    if (!state.canvas) xmlMenus();
    const failed=!$('resume').hidden;
    render(false);
    if (failed) {lockOutput(true);$('resume').hidden=false;showFailure();}
  });
  demo();
  if (!bridge && 'serviceWorker' in navigator && location.protocol==='https:' && location.hostname!=='app.scorebraille.local')
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
})();
