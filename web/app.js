/* global BarCheck, ScoreHands, Score, BrailleMusic, StaffOMR, ScoreReader, ScoreMultiScan, EngineI18n, Locale */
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
  const tr=(zh,en,key=zh,...args)=>Locale.translate ? Locale.translate(key,zh,en,args) : Locale.en()?en:zh;
  // Examples choose their own mode without changing future imports.
  let advancedImports=true;
  let starting=true;
  const endMark=()=>tr('。','. ');
  const barTitle=k=>state.longVoice ? tr('第 '+k+' 个起音组','Onset group '+k,"第 {1} 个起音组",k) : tr('第 '+k+' 小节','Bar '+k,"第 {1} 小节",k);
  const namedStaff=k=>tr('第 '+k+' 谱表','Staff '+k,"第 {1} 谱表",k);
  const rowNumber=i=>(state.staves?.[i]?.sourceStaff ?? i)+1;
  const rowName=i=>tr('第 '+rowNumber(i)+' 行','Line '+rowNumber(i),"第 {1} 行",rowNumber(i));
  const displayName=()=>state.demo===5?tr('附点长音示例','Dotted sustain demo'):state.demo===4?tr('双谱表示例','Paired staff demo'):state.demo===3?tr('三行示例','Three-line demo'):state.demo===1?tr('内置示例','Basic demo'):state.demo===2?tr('进阶示例','Advanced demo'):state.filename;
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
    $('resume').hidden=$('retryImport').hidden=true;
    $('simplePage').hidden=locked || !simple();
  }
  action('resume',()=>{
    lockOutput(false);$('problem').hidden=true;
    const prefix=tr('已恢复 ','Resumed ');
    if (simple()) return showPage(prefix);
    cursorHeading(prefix);
    locate();
  });
  function announce(text) {
    $('live').textContent='';
    clearTimeout(announce.timer); announce.timer=null;
    announce.timer=setTimeout(()=>{
      announce.timer=null;
      $('live').textContent=text;
    },65);
  }
  function error(e) {
    clearTimeout(announce.timer); announce.timer=null;
    $('live').textContent='';
    $('problem').hidden=false;
    $('problem').textContent=(Locale.message||String)(e.message || e);
    $('problem').focus();
    if($('autoVoice').checked) speak($('problem').textContent);
  }
  let audioContext, tone, speaking=null, serial=0;
  const noVoice=()=>tr('本机语音不可用。可用系统读屏阅读文字谱。','Offline speech is unavailable. Read the text score with your screen reader.');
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
        const voice=engine?.getVoices().find(v=>v.localService && (Locale.matchesVoice ? Locale.matchesVoice(v.lang) : (Locale.en()? /^en/i : /^(zh|cmn)/i).test(v.lang)));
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
    beforeLine: crossing,
    measureLabel: k=>state.longVoice ? barTitle(k) : '',
    speakSegment, stopVoice, detailed:()=>$('reviewDetails').checked, onPosition:index=>select(index,true),
    onState:status=>{
      unavailable('pauseRead',!['paused','playing'].includes(status));
      $('pauseRead').textContent=status==='paused'?tr('继续','Resume'):tr('暂停','Pause');
      $('playing').textContent=({playing:tr('正在连读','Reading'),paused:tr('已暂停','Paused'),ended:tr('朗读完毕','Finished')})[status]||'';
      $('voiceNotice').textContent=status==='error'?noVoice():'';
      if (status==='error') {
        $('autoVoice').checked=false;
        $('transcript').open=true;
        if (state.barText) focusText(true);
      }
      if (status==='ended') { select(state.notes.length-1,true); announce($('playing').textContent); }
      if (status==='paused') announce($('playing').textContent);
    }
  });
  function stop() { reader.stop(); stopVoice(); }
  function stopVoice() {
    if (speaking) voiceEnd(speaking.id,true);
    if (tone) { try { tone.stop(); } catch {} tone=null; }
    if (bridge) bridge.stopSpeaking();
    else window.speechSynthesis?.cancel();
  }
  function speak(text) {
    if (!text) return;
    stop();
    clearTimeout(announce.timer); announce.timer=null;
    $('voiceNotice').textContent='';
    const attempt=serial%2147483646+1;
    speakSegment(text).catch(()=>{
      if (serial!==attempt) return;
      $('autoVoice').checked=false;
      $('voiceNotice').textContent=noVoice();
      announce(text+' '+noVoice());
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
  function lineNotice() {
    if (!state.canvas || state.longVoice) return '';
    const group=prop=>state.staves.flatMap((s,i)=>s[prop]?[rowNumber(i)]:[]);
    const format=rows=>rows.slice(0,6).join(tr('、',', '))+(rows.length>6 ?
      tr(' 等 '+rows.length+' 行',' and '+(rows.length-6)+' more'," 等 {1} 行",rows.length) : '');
    const blank=group('placeholder'), retry=group('retried');
    return (blank.length ? tr('第 '+format(blank)+' 行仅保留位置，未读出音符。请单独拍摄或核对分谱。',
      'No notes read on '+(blank.length===1?'line ':'lines ')+format(blank)+'. Positions preserved. Check the part or photograph it separately. ',"第 {1} 行仅保留位置，未读出音符。请单独拍摄或核对分谱。",format(blank)) : '')+
      (retry.length ? tr('第 '+format(retry)+' 行经过局部重读，请核对声部和音符。',
        (retry.length===1?'Line ':'Lines ')+format(retry)+' rescanned. Check the part and notes. ',"第 {1} 行经过局部重读，请核对声部和音符。",format(retry)) : '')+
      (group('partial').length ? tr('只补回了部分候选音，小节可能不完整。练习或压印前请核对分谱和小节号。',
        'Only some candidate notes were recovered. Bars may be incomplete. Check the part and bar numbers before practice or embossing. ') : '');
  }
  function layoutWarning() {
    if (!state.canvas || state.longVoice) return positionWarning();
    // The banner precedes scanSummary() in render. Count the current
    // notes instead of using the previous score's cached row totals.
    const active=new Set((state.notes||[]).map(n=>n.staff));
    const blank=state.staves.flatMap((s,i)=>!s.placeholder && !active.has(i)?[rowNumber(i)]:[]);
    const warning=lineNotice()+positionWarning();
    return (warning && blank.length ? warning+' ' : warning)+missingLines(blank);
  }
  function positionWarning() {
    if (!state.canvas || !state.scan?.layoutRisk) return '';
    const before=state.scan.initialRows, after=state.pageRows;
    if (Number.isInteger(before) && after>before)
      return tr('整页初读 '+before+' 行，分行复读后检测到 '+after+' 行。声部可能错位，请核对分谱或导入校对过的 MusicXML。',
        'The first scan found '+before+' staves. A second pass found '+after+'. Check the selected part or import verified MusicXML.',"整页初读 {1} 行，分行复读后检测到 {2} 行。声部可能错位，请核对分谱或导入校对过的 MusicXML。",before,after);
    return tr('谱行可能漏读，按行选取的声部可能错位。请核对分谱，或导入校对过的 MusicXML。','Some staves may be missing. A selected line may belong to another instrument. Check the part or import verified MusicXML.');
  }
  function withLayoutWarning(text) {
    const warning=layoutWarning();
    return warning ? warning+' '+text : text;
  }
  // Work in the selected part, then translate to paper line numbers.
  // Adjacent entries of a part need not be adjacent in the full score.
  function crossing(from,to) {
    if (!state.canvas || state.longVoice || !Number.isInteger(from) ||
        !Number.isInteger(to) || Math.abs(to-from)<2) return '';
    const empty=[], step=Math.sign(to-from);
    for(let i=from+step;i!==to;i+=step) {
      if(state.rows[i]?.count===0) empty.push(rowNumber(i));
    }
    return empty.length?missingLines(empty)+' ':'';
  }
  function missingLines(empty) {
    if(!empty.length) return '';
    const first=empty.slice(0,6);
    const missing=empty.length>first.length
      ? tr('共有 '+empty.length+' 行未识别出音符，前六行是第 '+first.join('、')+' 行。',
        'No notes detected on '+empty.length+' lines, including lines '+first.join(', ')+'.',"共有 {1} 行未识别出音符，前六行是第 {2} 行。",empty.length,first.join(tr('、',', ')))
      : tr('第 '+first.join('、')+' 行未识别出音符。',
        'No notes detected on '+(first.length===1?'line ':'lines ')+first.join(', ')+'.',"第 {1} 行未识别出音符。",first.join(tr('、',', ')));
    return missing;
  }
  function overview() {
    const count=state.canvas?$('scanInfo').textContent:$('rangeInfo').textContent;
    return withLayoutWarning([count, state.shortCount,
      $('now').textContent, state.priority].filter(Boolean).join(endMark()));
  }
  action('orientation',()=>speak(overview()));
  function updateMark(index) {
    state.mark=index;
    unavailable('goMark',index==null);
    $('markInfo').textContent=index==null?'':tr('已标记第 '+(index+1)+' 音','Note '+(index+1)+' marked',"已标记第 {1} 音",(index+1));
  }
  action('setMark',()=>{updateMark(state.index);feedback($('markInfo').textContent);});
  action('goMark',()=>select(state.mark));
  action('jumpBar',()=>{
    const bar=$('gotoBar').valueAsNumber;
    const i=state.notes.findIndex(n=>n.measure===bar);
    if(i<0) return feedback(state.longVoice ? tr('没有这个起音组。','No such onset group.') : tr('当前范围没有这个小节的音符。','There are no notes in this bar in the current selection.'));
    select(i);
  });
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
    if (event.key==='Escape') stop();
    if (!event.altKey || !event.shiftKey || event.ctrlKey || event.metaKey || event.repeat ||
        event.isComposing || event.defaultPrevented || $('manual').open ||
        event.target.isContentEditable || event.target.closest?.('input,select,textarea')) return;
    if(simple() && event.code==='KeyJ') {
      event.preventDefault();
      openJump();
      return;
    }
    if(simple() && event.code!=='KeyL') return;
    if (event.code==='KeyB') {
      event.preventDefault(); $('blind').click(); $('blind').focus();
    } else if (event.code==='KeyL') {
      event.preventDefault(); locate();
    } else if (event.code==='KeyM' && !state.longVoice) {
      event.preventDefault(); barCheck.open();
    } else if (event.code==='KeyP' || event.code==='KeyN') {
      event.preventDefault();
      if (event.code==='KeyP') openBinding();
      else goToReview();
    }
  });
  function setOptions(id, array, value) {
    $(id).replaceChildren(...array.map(([val,label])=>new Option(label,String(val))));
    if (value!==undefined) $(id).value=String(value);
  }
  function keyName(n) {
    if (!n) return tr('无升降号','No sharps or flats');
    const count=Math.abs(n);
    return tr(count+' 个'+(n<0?'降':'升')+'号', count+(n<0?' flat':' sharp')+(count>1?'s':''),"{1} 个{2}号",count,(n<0?tr('降','flat'):tr('升','sharp')));
  }
  function localizedMenus(){
    setOptions('fifths',[0,-1,-2,-3,-4,-5,-6,-7,1,2,3,4,5,6,7].map(k=>[k,keyName(k)]),$('fifths').value || 0);
    setOptions('pitch',[...'CDEFGAB'].flatMap(k=>[[k,k], [k+'#',tr('升 '+k,k+' sharp',"升 {1}",k)],[k+'b',tr('降 '+k,k+' flat',"降 {1}",k)]]).concat([['rest',tr('休止符','Rest')]]));
  setOptions('octave',Array.from({length:10},(_,i)=>[i,i]));
  setOptions('duration',Score.types.slice(0,5).map(t=>[t,Score.lengths[t]]));
  }
  localizedMenus();
  const now = () => state.notes[state.index];
  setOptions('groupSize',Array.from({length:ScoreHands.maxGroupSize-1},(_,i)=>[i+2,i+2]),4);
  function layoutMenu() {
    const grouped=$('layout').value==='part';
    $('groupChoices').hidden=$('partHelp').hidden=!grouped;
    $('pairHelp').hidden=grouped;
    $('layout').setAttribute('aria-describedby',grouped?'partHelp':'pairHelp');
    const size=+$('groupSize').value;
    setOptions('partRow',Array.from({length:size},(_,i)=>[i+1,i+1]),Math.min(size,+$('partRow').value||1));
  }
  layoutMenu();
  const noteDetail=(n,i)=>tr('，第 '+(i+1)+' 音，',', note '+(i+1)+', ',"，第 {1} 音，",(i+1))+ScoreReader.describe(n);
  const speakLabel=(n,i)=>(state.canvas?rowName(n.staff)+tr('，',', '):'')+barTitle(n.measure)+noteDetail(n,i);
  const xmlOptions = () => ({part:+$('part').value,staff:+$('staff').value||1,width:+$('width').value});
  const scanOptions = () => {
    const [beats,beatType]=$('meter').value.split('/').map(Number);
    return {beats,beatType,layout:$('layout').value,
      ...($('layout').value==='part'?{groupSize:+$('groupSize').value,partRow:+$('partRow').value}:{}),clef:$('clef').value,fifths:+$('fifths').value,advanced:$('advanced').checked};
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
  function settingsPending() {
    return $('enhancement').value!==state.scanMode ||
      Object.entries(scanOptions()).some(([key,value])=>value!==state.options[key]);
  }
  function scanSummary() {
    if (!state.canvas) {
      $('linesNav').hidden=true;
      $('photoAdvice').textContent='';
      $('photoAdvice').hidden=true;
      return '';
    }
    const rows=state.rows=state.staves.map(()=>({first:-1,count:0}));
    state.notes.forEach((n,i)=>{
      const row=rows[n.staff]; if (!row.count++) row.first=i;
    });
    const count=rows.filter(r=>r.count).length;
    const summary=state.longVoice ?
      tr('检测到 '+rows.length+' 行，其中 '+count+' 行有重叠长音',count+' of '+rows.length+' lines contain overlapping sustains',"检测到 {1} 行，其中 {2} 行有重叠长音",rows.length,count) :
      tr('检测到 '+rows.length+' 行，'+count+' 行有音符',rows.length+(rows.length===1?' line detected':' lines detected')+', '+count+' with notes',"检测到 {1} 行，{2} 行有音符",rows.length,count);
    $('linesNav').hidden=rows.length<2;
    setOptions('line',rows.map((r,i)=>[i,rowName(i)+(state.longVoice && !r.count
      ? tr('，未检出重叠长音',', no overlapping sustains detected') : tr('，'+r.count+' 个音符',', '+r.count+' notes',"，{1} 个音符",r.count))]));
    rows.forEach((r,i)=>{ $('line').options[i].disabled=!r.count; });
    const quality={
      'low-resolution':tr('分辨率较低，可分行近拍。','Low resolution. Try a closer photo.'),
      'low-contrast':tr('对比度较低。','Low contrast.'),
      'uneven-light':tr('光线不均，请避免阴影。','Uneven light. Avoid shadows.'),
      soft:tr('图像偏模糊，请对焦后重拍。','Soft focus. Try refocusing.')
    }[state.scan.quality];
    const method=state.scan.multi?tr('已分行处理','Scanned by line'):state.scan.used==='enhanced'?tr('已增强锐化','Enhanced'):tr('使用原图','Original');
    // Empty staff slots have no measured horizontal bounds.
    const clipped=state.staves.some(s=>(!s.placeholder && !s.partial && (s.x1<s.gap*.5 || state.canvas.width-s.x2<s.gap*.5)) ||
      s.lines[0]<s.gap || state.canvas.height-s.lines[4]<s.gap);
    const edges=clipped?tr('谱线靠近边缘，可能裁掉了音符。请将手机稍移远再拍。','Staff near an edge. Notes may be cut off. Try moving the phone farther away.'):'';
    const eighths=state.notes.filter(n=>n.type==='eighth' && !n.rest && !n.dots).length;
    const rhythm=state.options.advanced && !state.longVoice ? tr(eighths+' 个八分音符（不含附点）',
      eighths+(eighths===1?' eighth note':' eighth notes')+' (excluding dotted notes)',"{1} 个八分音符（不含附点）",eighths) : '';
    const sixteenths=state.notes.filter(n=>n.type==='16th' && !n.rest && !n.dots).length;
    const short=sixteenths ? tr(sixteenths+' 个十六分音符（不含附点）',
      sixteenths+(sixteenths===1?' sixteenth note':' sixteenth notes')+' (excluding dotted notes)',"{1} 个十六分音符（不含附点）",sixteenths) : '';
    const {clef,beats,beatType,fifths}=state.options;
    const settings=[clef==='F'?tr('低音谱号','Bass clef'):tr('高音谱号','Treble clef'),
      beats+'/'+beatType, keyName(fifths)].join(tr('，',', '));
    const pending=settingsPending();
    const hints=state.hints=state.undo.length || state.otherVoice?.undo?.length || state.longVoice || pending ? {} : StaffOMR.suggestions(state.staves,state.options);
    const suggested=[hints.fifths?keyName(hints.fifths):'',hints.meter].filter(Boolean).join(tr('，',', '));
    const hint=pending ? tr('新设置尚未应用。','New settings not yet applied.') : suggested ? tr('可能是 '+suggested+'，尚未应用，请核对。',
      'Possible match, '+suggested+'. Check before applying.',"可能是 {1}，尚未应用，请核对。",suggested) : '';
    $('tryHints').hidden=!suggested;
    $('tryHints').textContent=tr('按建议重新识别 · ','Rescan with ')+suggested;
    const layout=state.options.layout;
    const {groupSize,partRow}=state.options;
    const chosen=layout==='part'?tr('每 '+groupSize+' 行只读第 '+partRow+' 行','Staff '+partRow+' of each '+groupSize,"每 {1} 行只读第 {2} 行",groupSize,partRow):
      layout==='upper'?tr('只读上谱表','Upper staves only'):tr('只读下谱表','Lower staves only');
    const page=layout==='all' ? summary : tr('原图 '+state.pageRows+' 行，','Source, '+state.pageRows+' lines. ',"原图 {1} 行，",state.pageRows)+chosen+
      (state.longVoice ? tr('，'+count+' / '+rows.length+' 行有重叠长音',', '+count+' of '+rows.length+' with overlapping sustains',"，{1} / {2} 行有重叠长音",count,rows.length) :
        tr('，'+count+' / '+rows.length+' 行有音符',', '+count+' of '+rows.length+' with notes',"，{1} / {2} 行有音符",count,rows.length));
    const layoutHint=!state.longVoice && layout==='all' && state.pairHint ? tr('可能是双谱表，当前按连续旋律读谱。','Possible paired staves. Reading as a continuous melody.'):'';
    state.flagged=state.notes.filter(n=>n.review);
    const open=state.flagged.filter(n=>!n.reviewed);
    state.remaining=open.length;
    state.barsToCheck=new Set(open.map(n=>n.measure)).size;
    const review=state.flagged.length ? reviewSummary() : '';
    const voice=state.longVoice ? tr('附点长音校对稿，按起音分组','Dotted sustain review, grouped by onset') :
      state.otherVoice ? tr('另有 '+state.otherVoice.notes.length+' 个附点长音可单独核对',
        'Check '+state.otherVoice.notes.length+' overlapping dotted noteheads separately',"另有 {1} 个附点长音可单独核对",state.otherVoice.notes.length) : '';
    const info=[page,voice,layoutHint,layout!=='all'&&tr('请核对漏行和休止小节','Check for missing staves and bars of rests'),review,rhythm,short,tr('当前设置为','Current settings, ')+settings,hint].filter(Boolean).join(' · ');
    $('scanInfo').textContent=[method,info,quality,edges].filter(Boolean).join(' · ');
    $('photoAdvice').textContent=[quality,edges].filter(Boolean).join(' ');
    $('photoAdvice').hidden=!$('photoAdvice').textContent;
    return info+' · ';
  }
  function reviewSummary() {
    const n=state.remaining, b=state.barsToCheck;
    return n ? tr(b+' 个小节共 '+n+' 处待核对',n+(n===1?' flagged note in ':' flagged notes in ')+b+(b===1?' bar':' bars'),"{1} 个小节共 {2} 处待核对",b,n) :
      tr('已核对所有标记','All flagged notes reviewed');
  }
  try { $('reviewDetails').checked=localStorage.getItem('scorebraille.reviewDetails')==='true'; } catch {}
  $('reviewDetails').onchange=()=>{
    try { localStorage.setItem('scorebraille.reviewDetails',String($('reviewDetails').checked)); } catch {}
  };
  function readyForNavigation() {
    if (state.xml && !document.querySelector('.workspace').inert) return true;
    feedback($('problem').hidden ? tr('请等待读谱完成。','Wait until the score is ready.') : $('problem').textContent);
    return false;
  }
  // A focused paragraph is announced by the screen reader. Use app speech
  // only if requested, without queueing another copy in the live region.
  function focusReading(id) {
    const target=$(id);
    stop();
    clearTimeout(announce.timer); announce.timer=null;
    const same=document.activeElement===target;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'center',behavior:'instant'});
    if (id!=='spot' && ($('autoVoice').checked || same)) feedback(target.textContent);
  }
  let reviewOrigin=null;
  function showReview(n) {
    const show=state.canvas && state.flagged?.length;
    $('reviewPanel').hidden=$('goReview').hidden=!show;
    if (!show) reviewOrigin=null;
    $('returnReview').hidden=!reviewOrigin;
    $('goLayout').setAttribute('href',state.canvas?'#layout':'#part');
    if (!show) return;
    $('reviewStatus').textContent=reviewSummary()+tr('。不同读法有分歧，请对照原谱。','. Scan results differ. Verify against the score.');
    unavailable('prevReview',!state.remaining);
    unavailable('nextReview',!state.remaining);
    unavailable('nextReviewBar',!state.remaining);
    unavailable('checkReview',!n.review);
    $('checkReview').setAttribute('aria-pressed',String(!!n.reviewed));
    $('checkReview').textContent=n.reviewed?tr('恢复待核对','Mark for review'):tr('标为已核对','Mark reviewed');
  }
  function jumpReview(direction, byBar=false) {
    const i=ScoreReader.seekReview(state.notes,state.index,direction,byBar);
    if(i<0) return feedback(tr('其他小节没有待核对的音。','No other bars have flagged notes.'));
    if (i!==state.index && !reviewOrigin) reviewOrigin=now();
    select(i);
  }
  function goToReview() {
    if (!readyForNavigation()) return;
    const i=state.canvas ? ScoreReader.seekReview(state.notes,state.index,1) : -1;
    if (i<0) {
      stop();
      return feedback(tr('当前没有待核对标记。仍请对照原谱。','No pending flags. Please still check the score.'));
    }
    if (i!==state.index && !reviewOrigin) reviewOrigin=now();
    select(i,true);
    focusReading('now');
  }
  action('goReview',goToReview);
  action('returnReview',()=>{
    const i=state.notes.indexOf(reviewOrigin);
    reviewOrigin=null;
    if (i>=0) select(i,true);
    focusReading('now');
  });
  action('prevReview',()=>jumpReview(-1));
  action('nextReview',()=>jumpReview(1));
  action('nextReviewBar',()=>jumpReview(1,true));
  action('checkReview',()=>{
    if (!now()?.review) return;
    stop();
    now().reviewed=!now().reviewed;
    barCheck.reset();
    refreshScanSummary();
    measureSummary();
    delete $('chips').dataset.start;
    select(state.index,true);
    feedback((now().reviewed?tr('已核对。','Reviewed. '):tr('已恢复标记。','Flag restored. '))+reviewSummary());
  });
  // Use the original page numbers in part mode. An empty row is neither
  // an invented bar nor a reason to renumber the next readable line.
  function lineContext(staff) {
    const first=state.notes[state.rows[staff]?.first];
    if (!first) return rowName(staff);
    const name=rowName(staff), total=state.pageRows||state.rows.length;
    const start=barTitle(first.measure);
    return tr(name+'，共 '+total+' 行，行首为'+start,
      name+' of '+total+'. Starts at '+start,'{1}，共 {2} 行，行首为{3}',name,total,start);
  }
  // The compact view shares the score and the cursor, not the full editor's
  // focus order. Each move focuses one real heading. The list below it works
  // even with speech synthesis, live messages and object descriptions off.
  const simple=()=>document.body.classList.contains('singleBar');
  function here(n) {
    const label=n.bar?.label;
    const bar=barTitle(n.measure);
    if (state.canvas) {
      const total=state.pageRows||state.rows.length;
      return tr(rowName(n.staff)+'，共 '+total+' 行',rowName(n.staff)+' of '+total,
        '{1}，共 {2} 行',rowName(n.staff),total)+' · '+bar;
    }
    const printed=label && label!==String(n.measure) ? BarCheck.format(document.documentElement.lang,'source',label) : '';
    return [bar,printed,$('part').selectedOptions[0]?.textContent,namedStaff(state.options.staff)].filter(Boolean).join(' · ');
  }
  function cursorHeading(prefix='') {
    $('spot').textContent=prefix+here(now())+' · '+displayName();
    $('spotNote').textContent=noteDetail(now(),state.index).replace(/^[，,、 ]+/,'');
    $('spotSummary').textContent=state.shortCount;
  }
  // Browsing an item with a screen reader does not move the app cursor.
  // These commands explicitly set it and share it with the full reader.
  let noteMode=false;
  const touchDevice=!!bridge || !!window.matchMedia?.('(any-pointer: coarse)').matches || navigator.maxTouchPoints>0;
  if (touchDevice) $('startHere').after($('quickPractice'));
  function openJump() {
    if (!readyForNavigation()) return;
    $('practice').open=true;
    $('jumpNumber').focus();
  }
  action('stepJump',openJump);
  // Some mobile browsers activate a button without giving it DOM focus.
  // Keep the same native target throughout repeated activations.
  function stay(id,fn) {
    action(id,event=>{
      const key=event.currentTarget;
      // Android touch exploration owns accessibility focus inside WebView.
      // Moving DOM focus here can send the TalkBack cursor to the document.
      if(!bridge && document.activeElement!==key) key.focus({preventScroll:true});
      fn();
    });
  }
  // Use the transcriber's actual bar span, including the key/time signs and
  // combined rests. A braille cell does not necessarily map to a single note.
  let dotSpan, dotIndex=0;
  const dotTerm=(key,...args)=>BarCheck.format(document.documentElement.lang,key,...args);
  function dotLabel() {
    return dotTerm('cell',dotIndex+1,dotSpan.end-dotSpan.start)+' · '+
      Score.dots(state.cells[dotSpan.start+dotIndex]);
  }
  function syncDots(n) {
    const box=$('simpleDots');
    box.hidden=!noteMode || !!state.longVoice;
    const span=box.hidden ? null : state.result.spans?.[n.measure];
    if(span!==dotSpan || box.hidden) {
      dotIndex=0;
      box.open=false;
    }
    dotSpan=span;
    if(box.hidden) return;
    const available=span && span.end>span.start && span.end<=state.cells.length;
    $('simpleCellKeys').hidden=!available;
    $('simpleDotInfo').textContent=!available ? dotTerm('absent') :
      (span.count>1 ? dotTerm('combined',span.first,span.first+span.count-1)+' ' : '')+dotTerm('cellHelp');
    $('simpleCell').textContent=available ? dotLabel() : '';
  }
  function stepDot(delta) {
    if(!dotSpan || $('simpleCellKeys').hidden || !readyForNavigation()) return;
    const next=dotIndex+delta;
    if(next<0 || next>=dotSpan.end-dotSpan.start) return announce(edge(delta)+' '+dotLabel());
    dotIndex=next;
    $('simpleCell').textContent=dotLabel();
    announce(dotLabel());
  }
  stay('dotNext',()=>stepDot(1));
  stay('dotPrev',()=>stepDot(-1));
  stay('dotRepeat',()=>stepDot(0));
  action('dotReturn',()=>{ $('simpleDots').open=false; showPage(); });
  function practiceEntry() {
    const inNotes=simple() && noteMode;
    $('quickPractice').hidden=inNotes;
    $('startHere').setAttribute('aria-describedby',!simple()?'startHint':
      inNotes?(touchDevice?'touchIntro':'stepHint'):'simpleStartHint');
  }
  action('quickPractice',()=>{
    if (!readyForNavigation()) return;
    noteMode=true;
    setSimple(true);
  });
  function noteAt(n, offset) {
    const items=state.barText.get(n).notes;
    const at=(offset ?? items.indexOf(n))+1;
    const place=state.longVoice
      ? tr('第 '+at+' 音，共 '+items.length+' 音','Note '+at+' of '+items.length,'第 {1} 音，共 {2} 音',at,items.length)
      : BarCheck.format(document.documentElement.lang,'ordinal',at,items.length);
    return place+' · '+ScoreReader.describe(n);
  }
  function markText() {
    const note=state.mark==null?null:state.notes[state.mark];
    $('markTarget').textContent=tr('当前位置','Where am I?')+' · '+here(now())+' · '+noteAt(now());
    $('restorePlace').hidden=!note;
    $('savedPlace').textContent=note ? tr('已记住','Bookmarked')+' · '+here(note)+' · '+noteAt(note) : '';
  }
  function hideJumpError() {
    $('jumpError').hidden=true;
    $('jumpNumber').removeAttribute('aria-invalid');
  }
  function setupJump() {
    const lo=state.notes[0].measure, hi=state.notes[state.notes.length-1].measure;
    $('sequenceLabel').textContent=state.longVoice ? $('jumpUnit').textContent : tr('小节序号','Bar sequence number');
    $('jumpNow').textContent=$('jumpBar').textContent;
    $('jumpNumber').value=String(now().measure);
    $('repeatBar').textContent=state.longVoice ? tr('重读本组','Review this group') : tr('重读本小节','Review this bar');
    $('simpleRange').textContent=tr('输入 '+lo+' 到 '+hi+' 的整数。','Enter a whole number from '+lo+' to '+hi+'.',
      '输入 {1} 到 {2} 的整数。',lo,hi)+(state.canvas?'':' '+tr('按导入顺序计数，原谱编号另行提示。','Use the order in the file. Printed labels are announced separately.'));
    hideJumpError();
    markText();
  }
  function jumpSimple() {
    if(!readyForNavigation()) return;
    const raw=$('jumpNumber').value.trim();
    const value=/^[0-9]+$/.test(raw)?Number(raw):NaN;
    const valid=Number.isSafeInteger(value) && value>=state.notes[0].measure && value<=state.notes[state.notes.length-1].measure;
    const index=valid?state.notes.findIndex(note=>note.measure===value):-1;
    if(index<0) {
      const why=!valid?$('simpleRange').textContent : state.longVoice ? tr('没有这个起音组。','No such onset group.')
        : tr('当前范围没有这个小节的音符。','There are no notes in this bar in the current selection.');
      const error=$('jumpError');
      error.textContent=why+' '+tr('位置未变','Position unchanged')+' · '+here(now());
      $('jumpNumber').setAttribute('aria-invalid','true');
      error.hidden=false;
      error.focus();
      return;
    }
    const warning=crossing(now().staff,state.notes[index].staff);
    select(index,true);
    showPage(warning);
  }
  action('jumpNow',jumpSimple);
  $('jumpNumber').addEventListener('input',hideJumpError);
  $('jumpNumber').addEventListener('focus',e=>e.target.select());
  $('practice').addEventListener('keydown',event=>{
    if(event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if(event.key==='Enter' && event.target===$('jumpNumber')){
      event.preventDefault(); jumpSimple();
    } else if(event.key==='Escape'){
      event.preventDefault(); $('practice').open=false; showPage();
    }
  });
  action('savePlace',()=>{
    updateMark(state.index);
    markText();
    announce($('savedPlace').textContent);
  });
  action('restorePlace',()=>{
    if(state.mark==null || !state.notes[state.mark]) return;
    const warning=crossing(now().staff,state.notes[state.mark].staff);
    select(state.mark,true);
    noteMode=true;
    showPage(tr('已返回标记','Back at bookmark')+' · '+warning);
  });
  action('stepMode',()=>{noteMode=!noteMode; showPage();});
  stay('stepRepeat',()=>announce(here(now())+' · '+noteAt(now())));
  function missingBars(from,dest) {
    const gap=Math.abs(dest.measure-from.measure)-1;
    return !state.canvas && gap>0 ? tr('中间有 '+gap+' 个小节没有可读音符。','Skipped '+gap+' bars without readable notes.',
      '中间有 {1} 个小节没有可读音符。',gap)+' ' : '';
  }
  function stepNote(direction) {
    if(!noteMode || !readyForNavigation()) return;
    const from=now(),to=state.index+direction,dest=state.notes[to];
    if(!dest) {
      announce(edge(direction)+' '+here(from)+' · '+noteAt(from));
      return;
    }
    const warning=crossing(from.staff,dest.staff)+missingBars(from,dest);
    const changed=from.measure!==dest.measure || from.staff!==dest.staff;
    // Leave the controls and their accessible names in place between taps.
    // The hidden editor catches up when we return to the full view.
    state.index=to;
    $('simplePosition').textContent=warning+here(dest)+' · '+noteAt(dest);
    $('simpleReadback').hidden=true;
    if (changed) {
      syncDots(dest);
      $('jumpNumber').value=String(dest.measure);
    }
    hideJumpError();
    markText();
    // Keep speech brief inside a bar. Preserve context after a rapid double tap.
    announce(changed || warning || announce.timer ? $('simplePosition').textContent : noteAt(dest));
  }
  stay('stepNext',()=>stepNote(1));
  stay('stepPrev',()=>stepNote(-1));
  function repeatMeasure() {
    if(!readyForNavigation()) return;
    stop();
    clearTimeout(announce.timer); announce.timer=null;
    $('live').textContent='';
    const text=$('simpleReadback');
    text.textContent=here(now())+' · '+state.barText.get(now()).notes.map(ScoreReader.describe).join(' · ');
    $('simpleNotes').hidden=true;
    $('skipNotes').hidden=true;
    $('touchBarHint').hidden=true;
    text.hidden=false;
    text.focus();
  }
  function pageNotes(prefix='') {
    const n=now(),entry=state.barText.get(n);
    if (!entry) return;
    const notes=entry.notes;
    $('simpleSource').textContent=[displayName(),state.shortCount].join(' · ');
    setupJump();
    $('simplePosition').textContent=prefix+here(n)+(noteMode?' · '+noteAt(n):'');
    $('simpleReadback').hidden=true;
    $('simpleReadback').textContent='';
    $('simpleNotes').hidden=noteMode;
    $('skipNotes').hidden=!touchDevice || noteMode || notes.length<=8;
    $('openOutput').hidden=!touchDevice;
    practiceEntry();
    $('stepKeys').hidden=!noteMode;
    syncDots(n);
    $('touchIntro').hidden=!noteMode || !touchDevice;
    $('stepHint').hidden=!noteMode || touchDevice;
    $('simplePage').classList.toggle('notesOnly',noteMode);
    $('stepMode').textContent=!noteMode?tr('逐音练习','Practice one note at a time'):
      state.longVoice?tr('返回整组','Back to whole group'):tr('返回整小节','Back to whole bar');
    if (noteMode) {
      $('simplePosition').removeAttribute('aria-describedby');
      $('simplePreview').textContent='';
      $('simpleNotes').replaceChildren();
    } else {
      // A touch reader already visits each note. Avoid reading the bar twice.
      if (touchDevice) $('simplePosition').removeAttribute('aria-describedby');
      else $('simplePosition').setAttribute('aria-describedby','simplePreview');
      const labels=notes.map(ScoreReader.describe);
      $('simpleNotes').replaceChildren(...labels.map((label,i)=>{
        const item=document.createElement('li');
        if (touchDevice) {
          const pick=document.createElement('button');
          pick.type='button';
          pick.textContent=noteAt(notes[i],i);
          pick.addEventListener('click',()=>{
            if (!readyForNavigation()) return;
            const index=state.notes.indexOf(notes[i]);
            if (index<0) return;
            select(index,true);
            noteMode=true;
            showPage();
          });
          item.append(pick);
        } else item.textContent=label;
        if (notes[i]===n) item.setAttribute('aria-current','true');
        return item;
      }));
      // Brief by default. Repeat reads the entire bar as a focusable paragraph.
      const preview=labels.join(' · ');
      $('simplePreview').textContent=touchDevice?'':preview.length<=170 ? preview : noteAt(n)+' · '+
        (state.longVoice?$('repeatBar').textContent:tr('共 '+notes.length+' 音。选择“重读本小节”读完整内容，或选择“逐音练习”。',
          notes.length+' notes. Choose Review this bar for the full text or practice one note at a time.',
          '共 {1} 音。选择“重读本小节”读完整内容，或选择“逐音练习”。',notes.length));
    }
    $('simpleWarning').textContent=[$('layoutWarning').textContent,$('photoAdvice').textContent,$('voiceHint').textContent,state.priority]
      .filter(Boolean).join(' ');
    $('rowForward').hidden=$('rowBack').hidden=$('linesNav').hidden;
    $('barForward').textContent=$('nextBar').textContent;
    $('barBack').textContent=$('prevBar').textContent;
    $('simpleHint').hidden=touchDevice || state.longVoice || noteMode;
    $('touchBarHint').hidden=!touchDevice || noteMode;
  }
  function showPage(prefix='') {
    stop();
    clearTimeout(announce.timer); announce.timer=null;
    $('live').textContent='';
    pageNotes(prefix);
    const heading=$('simplePosition');
    const same=document.activeElement===heading;
    heading.focus();
    if (same) announce(heading.textContent+' · '+$('simplePreview').textContent);
  }
  function setSimple(on,initial=false) {
    stop();
    $('autoVoice').checked=false;
    document.body.classList.toggle('singleBar',on);
    $('returnSimple').hidden=true;
    $('simpleToggle').textContent=on?tr('返回完整版','Back to full view'):tr('读屏简版','Simple reader');
    practiceEntry();
    $('simplePage').hidden=!on || document.querySelector('.workspace').inert;
    if(!state.result || ($('simplePage').hidden && on)) return;
    if(!on && !document.querySelector('.workspace').inert) select(state.index,true);
    if(initial) { if(on) pageNotes(); return; }
    if(readyForNavigation()) locate();
  }
  for(const id of ['simpleToggle','simpleHere','backFull']) action(id,()=>setSimple(!simple()));
  action('skipNotes',()=>$('barForward').focus());
  action('openOutput',()=>{
    if (!readyForNavigation()) return;
    // Change views without an intermediate announcement of the full reader.
    setSimple(false,true);
    document.querySelector('.panel.output').append($('returnSimple'));
    $('returnSimple').hidden=false;
    $('outputTitle').focus();
  });
  action('returnSimple',()=>setSimple(true));
  action('repeatBar',repeatMeasure);
  function pageTurn(step,row=false) {
    if(!simple() || !readyForNavigation()) return;
    const from=now();
    let to=state.index+step;
    const unit=row?'staff':'measure';
    while(state.notes[to] && state.notes[to][unit]===from[unit]) to+=step;
    if(!state.notes[to]) return showPage((row?lineEdge(step):edge(step))+' ');
    while(to>0 && state.notes[to-1][unit]===state.notes[to][unit]) to--;
    const dest=state.notes[to];
    const notice=crossing(from.staff,dest.staff)+(row?'':missingBars(from,dest));
    select(to,true);
    showPage(notice);
  }
  action('barForward',()=>pageTurn(1));
  action('barBack',()=>pageTurn(-1));
  action('rowForward',()=>pageTurn(1,true));
  action('rowBack',()=>pageTurn(-1,true));
  function edge(direction) {
    return direction>0?tr('已到末尾。','At the end.'):tr('已到开头。','At the beginning.');
  }

  // Keep a stable focus target independent of live region and voice settings.
  function locate() {
    if(!readyForNavigation()) return;
    if (simple()) return showPage();
    const same=document.activeElement===$('spot');
    $('live').textContent='';
    focusReading('spot');
    if (same || $('autoVoice').checked) {
      feedback(withLayoutWarning([$('spot').textContent,$('spotNote').textContent,$('photoAdvice').textContent]
        .filter(Boolean).join(endMark())));
    }
  }
  for (const id of ['startHere','locate','returnReader']) action(id,locate);
  function focusText(unavailableVoice=false) {
    const entry=state.barText.get(now());
    if (!entry) return;
    clearTimeout(announce.timer); announce.timer=null;
    $('transcript').open=true;
    $('live').textContent='';
    const {heading,p}=entry;
    heading.setAttribute('aria-describedby',[unavailableVoice?'voiceNotice':'',p.id,'textTip'].filter(Boolean).join(' '));
    heading.focus();
  }
  action('textScore',()=>{
    if(!readyForNavigation()) return;
    stop(); focusText();
  });
  function jumpLine(direction) {
    for(let i=now().staff+direction;state.rows[i];i+=direction) {
      if (state.rows[i].count) return select(state.rows[i].first);
    }
    stop();
    feedback(lineEdge(direction)+' '+$('spot').textContent);
  }
  function lineEdge(direction) {
    return direction>0 ? tr('已到最后一个可读谱行。','Last readable line.') :
      tr('已到第一个可读谱行。','First readable line.');
  }
  action('prevLine',()=>jumpLine(-1));
  action('nextLine',()=>jumpLine(1));
  $('line').onchange=()=>select(state.rows[+$('line').value].first);
  function measureSummary() {
    const lines=[], groups=new Map();
    state.barText=new Map();
    let next=0;
    function headings(until) {
      while(next<=until) {
        const h=document.createElement('h3');
        h.textContent=rowName(next)+(state.rows[next].count?'':state.longVoice ?
          tr('，未检出重叠长音',', no overlapping sustains detected') : tr('，未读到音符',', no notes detected'));
        lines.push(h); next++;
      }
    }
    state.notes.forEach(n=>{
      const id=[n.staff,n.measure].join('/');
      if (!groups.has(id)) groups.set(id,{staff:n.staff,number:n.measure,notes:[]});
      groups.get(id).notes.push(n);
    });
    for (const {number,staff,notes} of groups.values()) {
      if (state.canvas) headings(staff);
      const heading=document.createElement(state.canvas?'h4':'h3');
      heading.tabIndex=-1;
      heading.id='bar-heading-'+lines.length;
      heading.dataset.measureTitle='true';
      heading.textContent=state.canvas ? rowName(staff)+tr('，',', ')+barTitle(number) : here(notes[0]);
      const p=document.createElement('p');
      p.id='notes-'+lines.length;
      p.textContent=notes.map(ScoreReader.describe).join(endMark())+endMark();
      p.dataset.bar=number;
      heading.setAttribute('aria-describedby',p.id);
      lines.push(heading,p);
      const entry={heading,p,notes};
      for(const note of notes) state.barText.set(note,entry);
    }
    if (state.canvas) headings(state.rows.length-1);
    $('allNotes').replaceChildren(...lines);
  }
  const barCheck=BarCheck.attach({
    state,$,select,stop,speak,feedback,barTitle,crossing,ready:readyForNavigation,focus:focusReading,
    describe:ScoreReader.describe,dots:Score.dots,
    context:note=>state.canvas ? rowName(note.staff) : $('part').selectedOptions[0].textContent+' · '+namedStaff(state.options.staff)
  });
  function select(i,quiet=false) {
    const notes=state.notes;
    if (!notes[i]) return;
    const changedLine=state.canvas && now()?.staff!==notes[i].staff;
    const notice=quiet?'':crossing(now()?.staff,notes[i].staff);
    if (!quiet) stop();
    state.index=i;
    const n=now(), count=notes.length;
    if(state.canvas) {
      $('line').value=n.staff;
      // The two controls also report the boundary if activated again.
      // Disabling a focused button here makes NVDA speak "unavailable" first.
    }
    const list=$('allNotes');
    list.querySelector('[aria-current]')?.removeAttribute('aria-current');
    const activeBar=state.barText.get(n)?.p;
    if (activeBar) {
      activeBar.setAttribute('aria-current','true');
      if (list.clientHeight && quiet && reader.getState()==='playing') {
        const delta=activeBar.getBoundingClientRect().top-list.getBoundingClientRect().top;
        if(delta<0 || delta+activeBar.clientHeight>list.clientHeight) list.scrollTop+=delta;
      }
    }
    $('position').textContent=tr('第 '+(i+1)+' / '+count+' 音','Note '+(i+1)+' of '+count,"第 {1} / {2} 音",(i+1),count);
    $('now').textContent=speakLabel(n,i);
    cursorHeading();
    const differentBar=state.canvas && notes[state.rows[n.staff].first]?.measure!==n.measure;
    const detail=(differentBar?barTitle(n.measure):'')+noteDetail(n,i);
    showReview(n);
    barCheck.update();
    // Keep all four navigation buttons reachable at score boundaries.
    // A repeated activation reports where the reader stopped.
    $('remove').disabled=count===1; $('undo').disabled=!state.undo.length;
    $('dotCount').value=String(n.dots||0);
    $('chord').checked=!!n.chord;
    $('chord').disabled=!i || n.rest || notes[i-1].rest || n.measure!==notes[i-1].measure;
    unavailable('tone',!!n.rest);
    $('pitch').value=n.rest?'rest':n.step+({1:'#','-1':'b'}[n.alter]||'');
    $('octave').value=n.octave; $('octave').disabled=!!n.rest; $('duration').value=n.type;
    if (state.canvas) {
      const low=notes[i-1]?.staff===n.staff?notes[i-1].measure:n.measure;
      const high=notes[i+1]?.staff===n.staff?notes[i+1].measure:(notes[i+1]?n.measure:low+1);
      setOptions('bar',Array.from({length:i?high-low+1:1},(_,k)=>[low+k,low+k]),n.measure);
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
        if(notes[j].review && !notes[j].reviewed) b.dataset.review=notes[j].review;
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
    if (!quiet) {
      let message=notice+$('now').textContent;
      if(changedLine) {
        message=notice+lineContext(n.staff)+(differentBar?tr('，',', '):'')+detail;
        if(n.staff===notes[count-1].staff) message+=' · '+lineEdge(1);
        else if(n.staff===notes[0].staff) message+=' · '+lineEdge(-1);
      }
      if(!changedLine && !state.canvas && n.bar?.label && n.bar.label!==String(n.measure))
        message=here(n)+noteDetail(n,i);
      feedback(message);
    }
  }
  $('chips').onkeydown=e=>{
    if (e.key!=='ArrowRight' && e.key!=='ArrowLeft') return;
    e.preventDefault(); select(state.index+(e.key==='ArrowRight'?1:-1));
    $('chips').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
  };
  function move(step,byBar=false) {
    let i=state.index+step;
    if (byBar) {
      while (state.notes[i]?.measure===now().measure) i+=step;
      if (state.notes[i]) while (i>0 && state.notes[i-1].measure===state.notes[i].measure) i--;
    }
    if (!state.notes[i]) {
      stop();
      return feedback(edge(step)+' '+here(now())+noteDetail(now(),state.index));
    }
    select(i);
  }
  action('prev',()=>move(-1));
  action('next',()=>move(1));
  action('prevBar',()=>move(-1,true));
  action('nextBar',()=>move(1,true));
  action('speak',()=>speak($('now').textContent));
  action('speakBar',()=>speak(barTitle(now().measure)+endMark()+state.notes.filter(n=>n.measure===now().measure).map(ScoreReader.describe).join(endMark())));
  action('instructions',()=>speak($('guide').querySelector('p').textContent+tr('使用上一音、下一音切换音符。',' Use Previous note and Next note. ')+$('keyHelp').textContent));
  action('stop',stop);
  // Keep unequal simultaneous durations in separate, editable readings.
  // A switch retains the position, undo history and bookmark of each voice.
  function switchReading() {
    if (!state.canvas || !state.otherVoice) return;
    const next=state.otherVoice;
    try {
      const xml=next.xml || StaffOMR.toMusicXML(next.notes,state.options);
      const result=BrailleMusic.convert(xml,{width:+$('width').value});
      const {notes,index,mark,undo,warnings}=state;
      const otherVoice={notes,index,mark,undo,warnings,xml:state.xml};
      Object.assign(state,next,{xml,result,otherVoice,longVoice:!state.longVoice});
    } catch(e) { error(e); return; }
    render(false,true);
    $('readerTitle').focus();
    feedback(withLayoutWarning($('voiceHint').textContent+' '+$('now').textContent));
  }
  action('switchReading',switchReading);
  function playbackWarning() {
    if (!state.canvas) return '';
    if (state.longVoice) return withLayoutWarning(tr(
      '仅听读重叠的附点长音。按起音分组，时间位置请核对原谱。',
      'Overlapping dotted notes only. Grouped by onset. Check timing against the score.'));
    return layoutWarning();
  }
  function readFrom(index) {
    stop();
    clearTimeout(announce.timer); announce.timer=null;
    reader.start(state.notes,index,playbackWarning());
  }
  action('readAll',()=>readFrom(0));
  action('readHere',()=>readFrom(state.index));
  action('pauseRead',()=>reader.getState()==='paused'?reader.resume():reader.pause());
  // One written pitch per explicit action, never an automatic performance.
  action('tone',async()=>{
    const n=now();
    if (!n || n.rest) return;
    stop();
    try {
      if (!audioContext) audioContext=new (window.AudioContext || window.webkitAudioContext)();
      await audioContext.resume();
      const key=(n.octave+1)*12+({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[n.step])+(n.alter||0);
      const t=audioContext.currentTime, gain=audioContext.createGain();
      tone=audioContext.createOscillator();
      tone.frequency.value=440*2**((key-69)/12);
      gain.gain.setValueAtTime(0,t);
      gain.gain.linearRampToValueAtTime(.115,t+.025);
      gain.gain.exponentialRampToValueAtTime(.0001,t+.84);
      tone.connect(gain).connect(audioContext.destination); tone.start(t); tone.stop(t+.85);
    } catch {
      $('voiceNotice').textContent=tr('此设备无法播放单音。','Audio playback is unavailable on this device.');
      announce($('voiceNotice').textContent);
    }
  });
  function cell(index,quiet=false) {
    const n=state.cells.length;
    if(index<0 || index>=n) return;
    state.cell=index;
    unavailable('before',index===0); unavailable('after',index===n-1);
    const row=state.lineEnds.findIndex(end=>end>index), col=index-(state.lineEnds[row-1]||0)+1;
    $('currentDot').textContent=(col===1&&row?tr('换行，','New line. '):'')+tr('第 '+(row+1)+' 行，第 '+col+' 方，','Line '+(row+1)+', cell '+col+', ',"第 {1} 行，第 {2} 方，",(row+1),col)+Score.dots(state.cells[index]);
    $('cells').querySelector('.active')?.classList.remove('active');
    if (!quiet) {
      $('cells').querySelector('[data-cell="'+index+'"]')?.classList.add('active');
      feedback($('currentDot').textContent);
    }
  }
  // Keep cell position and the next action adjacent for swipe navigation.
  if (touchDevice) $('dotKeys').prepend($('currentDot'),$('after'));
  action('inspectDots',()=>{
    if (!state.cells.length || !readyForNavigation()) return;
    $('dotReader').open=true;
    if (!$('returnSimple').hidden) $('dotReader').after($('returnSimple'));
    $('currentDot').focus();
  });
  action('before',()=>cell(state.cell-1));
  action('after',()=>cell(state.cell+1));
  action('speakDot',()=>speak($('currentDot').textContent));
  function output() {
    const {unicode,brf}=state.result;
    const labels={unicode:tr('Unicode 音乐盲文','Unicode music braille'),brf:tr('BRF 盲文编码','Braille ASCII'),dots:tr('六点盲文点位','Raised dots')};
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
    $('inspectDots').hidden=!touchDevice || !state.cells.length;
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
    $('count').textContent=tr(lines.length+' 行 · '+state.cells.length+' 方',lines.length+(lines.length===1?' line':' lines')+' · '+state.cells.length+' cells',"{1} 行 · {2} 方",lines.length,state.cells.length);
    $('download').lastChild.textContent={unicode:tr('导出盲文','Save braille'),brf:tr('导出 BRF','Export BRF'),dots:tr('导出点位','Save dot numbers')}[state.mode];
    cell(Math.min(state.cell,state.cells.length-1),true);
    if ($('binding').open) printLayout();
  }
  for (const id of ['unicode','brf','dots']) action(id,()=>{ state.mode=id;output();announce($('out').getAttribute('aria-label')+tr('，',', ')+$('count').textContent); });
  function refreshScanSummary() {
    const count=state.result.measures, n=state.notes.length;
    const units=state.longVoice ? tr(count+' 个起音组',count+(count===1?' onset group':' onset groups'),"{1} 个起音组",count) :
      tr(count+' 小节',count+(count===1?' bar':' bars'),"{1} 小节",count);
    state.shortCount=units+' · '+tr(n+' 个音符',n+(n===1?' note':' notes'),"{1} 个音符",n);
    $('summary').textContent=scanSummary()+state.shortCount;
    if (state.canvas) $('line').value=now().staff;
  }
  function readingLabels() {
    const group=state.longVoice;
    $('prevBar').textContent=group?tr('上一组','Previous group'):tr('上一小节','Previous bar');
    $('nextBar').textContent=group?tr('下一组','Next group'):tr('下一小节','Next bar');
    $('speakBar').textContent=group?tr('朗读本组','Read group'):tr('朗读本小节','Read bar');
    $('jumpBar').textContent=group?tr('跳至起音组','Go to onset group'):tr('跳至小节','Go to bar');
    $('jumpUnit').textContent=group?tr('起音组编号','Onset group number'):tr('小节编号','Bar number');
    $('editUnit').textContent=group?tr('起音组','Onset group'):tr('小节','Bar');
  }
  function render(reset=true,quiet=false) {
    stop();
    const openingFile=document.querySelector('.workspace').getAttribute('aria-busy')==='true';
    lockOutput(false);
    $('voiceNotice').textContent='';
    if (reset) {
      reviewOrigin=null; state.index=0; state.undo=[]; updateMark(null);
      // Keep the chosen reading mode on touch devices when a new score opens.
      if (!simple() || !touchDevice) noteMode=false;
      $('practice').open=false;
      $('simpleDots').open=false;
    }
    else {
      updateMark(state.mark);
      if (reviewOrigin && !state.notes.includes(reviewOrigin)) reviewOrigin=null;
    }
    readingLabels();
    $('gotoBar').min=state.notes[0].measure;
    $('gotoBar').max=state.notes[state.notes.length-1].measure;
    $('problem').hidden=true;
    const img=!!state.canvas;
    const banner=$('layoutWarning');
    if (banner) {
      banner.textContent=layoutWarning();
      banner.hidden=!banner.textContent;
    }
    if ($('voiceChoice')) {
      $('voiceChoice').hidden=!img || !state.otherVoice;
      if ($('voiceChoice').hidden) $('voiceHint').textContent='';
    }
    if (img && state.otherVoice) {
      $('voiceHint').textContent=state.longVoice ?
        tr('仅显示重叠的附点长音。同时起音的音符放在一组。组号不代表原谱小节。仅导出当前声部。',
          'Overlapping dotted notes only. Notes starting together form one group. Group numbers do not indicate bars in the score. Only this reading is exported.') :
        tr('当前是常规读谱。另检出 '+state.otherVoice.notes.length+' 个重叠的附点长音，可单独听读、校对和导出。',
          'Main reading. Review and export '+state.otherVoice.notes.length+' overlapping dotted noteheads separately.',"当前是常规读谱。另检出 {1} 个重叠的附点长音，可单独听读、校对和导出。",state.otherVoice.notes.length);
      $('switchReading').textContent=state.longVoice?tr('返回常规读谱','Return to main reading'):tr('切换到附点长音','Review dotted sustains');
    }
    $('filename').textContent=displayName(); $('picture').hidden=!img; $('xml').hidden=img;
    $('edit').hidden=!img; $('morebox').hidden=!img || $('more').getAttribute('aria-expanded')!=='true';
    $('proofTitle').textContent=img?tr('音符校对','Edit notes'):tr('音符浏览','Browse notes');
    refreshScanSummary();
    delete $('chips').dataset.start;
    barCheck.reset();
    measureSummary(); select(state.index,true); state.cell=0; output();
    const messages=[...new Set([...state.warnings,...state.result.warnings].map(m=>EngineI18n.text(m)))];
    if (img && state.longVoice) {
      // Each group is serialized in its own MusicXML measure. Its length
      // says nothing about missing beats in the original printed score.
      const index=messages.indexOf(EngineI18n.text('有小节总时值与拍号不一致，请检查漏音或弱起。'));
      if (index>=0) messages.splice(index,1);
      messages.unshift($('voiceHint').textContent);
    }
    if (img && !state.longVoice && state.scan.disagreement) messages.unshift(tr('不同处理方式读出的音符不一致，请对照原谱逐行检查。','Scan results differ. Check each line against the score.'));
    if (img && !state.longVoice) state.rows.forEach((row,i)=>{
      if (!row.count) {
        const warning=EngineI18n.text('第 '+rowNumber(i)+' 行未识别出音符。');
        const at=messages.indexOf(warning);
        if (at>=0) messages.splice(at,1);
        messages.unshift(warning);
      }
    });
    $('saveXml').textContent=state.result.isExcerpt?tr('导出完整 MusicXML','Save full MusicXML'):tr('导出 MusicXML','Save MusicXML');
    messages.push(tr('结果为试读稿，正式使用前请由熟悉音乐盲文的人核校。','This is a draft. Ask a music braille reader to proofread it before use.'));
    if(Locale.message) for(let i=0;i<messages.length;i++) messages[i]=Locale.message(messages[i]);
    $('warnings').replaceChildren(...messages.map(t=>{ const li=document.createElement('li');li.textContent=t;return li; }));
    const source=img?'':(Locale.message||String)(EngineI18n.text(state.parts[state.options.part].name))+', '+namedStaff(state.options.staff)+', ';
    const priority=messages.find(t=>/不符|不一致|未识别|不支持|略过|differ|mismatch|omitted|unsupported|No notes were detected/i.test(t))||messages[0];
    state.priority=priority;
    // Page load never takes focus or starts speech. A selected example,
    // scan or file should put the next action within one Tab.
    if(simple()) {
      if (quiet || starting || !reset) pageNotes();
      else showPage();
      return;
    }
    if (quiet || starting) return;
    if (reset && (img || openingFile)) {
      clearTimeout(announce.timer); announce.timer=null;
      $('live').textContent='';
      $('spot').focus();
      if (!$('autoVoice').checked) return;
    }
    if (reset && $('autoVoice').checked) speak(overview());
    else if (!reset) feedback($('now').textContent);
    else announce(withLayoutWarning(displayName()+', '+source+$('summary').textContent+endMark()+$('now').textContent+tr('。共 '+messages.length+' 条提示。','. '+messages.length+' review notes. ',"。共 {1} 条提示。",messages.length)+priority));
  }
  function recognize(canvas,filename,demo=0) {
    const opts=scanOptions();
    const image=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
    let reading;
    try { reading=ScoreMultiScan.recognize(image,opts,$('enhancement').value); }
    catch (e) {
      if (/^(没有找到五条等距谱线|找到谱线，但未识别|No staff with five evenly|Staff lines were found)/.test(e.message) &&
          ScoreMultiScan.layoutRisk?.(image,[],image.height))
        throw Error(EngineI18n.text('检测到密集谱线，但未能可靠读出音符。请近拍单独的声部，或导入校对过的 MusicXML。'));
      throw e;
    }
    const {result:full,image:processed,...scan}=reading;
    // Audit the unfiltered page. Selecting a hand or an instrument is not a missed row.
    scan.layoutRisk=!!ScoreMultiScan.layoutRisk?.(image,full.staves,processed.height,scan.initialRows);
    const detected=opts.layout==='all'?full:ScoreHands.select(full,opts.layout,opts);
    const pageRows=full.staves.length, pairHint=ScoreHands.suggest(full);
    const original=canvas;
    if(scan.used==='enhanced') {
      canvas=document.createElement('canvas');
      canvas.width=processed.width; canvas.height=processed.height;
      canvas.getContext('2d').putImageData(new ImageData(processed.data,canvas.width,canvas.height),0,0);
    }
    const result=BrailleMusic.convert(detected.xml,{width:+$('width').value});
    const otherVoice=detected.sustained?.length ?
      {notes:detected.sustained,index:0,mark:null,undo:[],warnings:[]} : null;
    Object.assign(state,detected,{otherVoice,longVoice:false,sustained:undefined,result,original,canvas,filename,options:opts,demo,scan,pageRows,pairHint,scanMode:$('enhancement').value});
    render();
  }
  function demo(advanced=false,multi=false,pair=false,sustain=false) {
    ++state.request;
    stop();
    $('layout').value=pair?'upper':'all'; layoutMenu();
    $('clef').value='G';$('meter').value='4/4';$('fifths').value='0';
    $('advanced').checked=advanced;
    $('enhancement').value='auto';
    try {
      if (sustain) {
        $('meter').value='3/4';
        const image=Score.sustainImage(), canvas=document.createElement('canvas');
        canvas.width=image.width; canvas.height=image.height;
        canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
        return recognize(canvas,'dotted-sustain',5);
      }
      if(pair) return recognize(Score.pairedExample(),'paired-staves',4);
      if(multi) return recognize(Score.linesExample(),'three-lines',3);
      recognize(advanced?Score.advancedExample():Score.example(),advanced?'advanced-demo':'demo',advanced?2:1); } catch(e) {error(e);}
  }
  action('demo',()=>demo());
  action('advancedDemo',()=>demo(true));
  action('linesDemo',()=>demo(false,true));
  action('pairDemo',()=>demo(false,false,true));
  action('sustainDemo',()=>demo(true,false,false,true));
  action('scan',()=>{
    stop();
    try {recognize(state.original,state.filename,state.demo);}
    catch(e) {
      if (state.canvas) {
        $('layout').value=state.options.layout; $('clef').value=state.options.clef;
        if (state.options.layout==='part') $('groupSize').value=state.options.groupSize;
        layoutMenu();
        if (state.options.layout==='part') $('partRow').value=state.options.partRow;
        refreshScanSummary();
      }
      error(tr('重新识别失败，仍显示上一次的结果。','Rescan failed. Previous result retained. ')+(Locale.message||String)(e.message));
    }
  });
  action('tryHints',()=>{
    if (!state.canvas || state.longVoice || state.otherVoice?.undo?.length || state.undo.length || !state.hints || $('tryHints').hidden || settingsPending()) return;
    const key=$('fifths').value, meter=$('meter').value;
    if (state.hints.fifths) $('fifths').value=String(state.hints.fifths);
    if (state.hints.meter) $('meter').value=state.hints.meter;
    $('scan').focus();
    stop();
    try { recognize(state.original,state.filename,state.demo); }
    catch(e) {
      $('fifths').value=key; $('meter').value=meter;
      error(e);
    }
  });
  $('advanced').addEventListener('change',()=>{ advancedImports=$('advanced').checked; });
  $('layout').onchange=()=>{
    layoutMenu();
    const bass=$('layout').value==='lower';
    $('clef').value=bass?'F':'G';
    if(state.canvas) refreshScanSummary();
    feedback((bass?tr('已选低音谱号。','Bass clef selected. '):tr('已选高音谱号。','Treble clef selected. '))+
      tr('请核对谱号，再点重新识别。会重置手动修改。','Check the clef, then rescan. Manual edits will be reset.'));
  };
  for (const id of ['clef','meter','fifths','advanced','enhancement','groupSize','partRow']) $(id).onchange=()=>{
    if (id==='groupSize') layoutMenu();
    if (state.canvas) refreshScanSummary();
    announce(tr('点击重新识别应用设置，将重置手动修改。','Rescan to apply. Manual edits will be reset.'));
  };
  function xmlView(xml,filename,parts,opts) {
    const result=BrailleMusic.convert(xml,opts);
    const notes=Score.readNotes(xml,opts.part,opts.staff).filter(n=>n.measure>=result.fromBar && n.measure<=result.toBar);
    if (!notes.length) throw Error(tr('当前谱表没有可听读的音符，请切换谱表。','No readable notes on this staff. Choose another staff.'));
    Object.assign(state,{xml,filename,parts,notes,result,otherVoice:null,longVoice:false,canvas:null,original:null,staves:[],rows:[],scan:null,warnings:[],options:opts,demo:0});
    xmlMenus();
    render();
  }
  function xmlMenus() {
    const {parts,options:opts,result}=state;
    for(const key of ['fromBar','toBar']) {
      $(key).max=result.totalMeasures; $(key).value=result[key];
    }
    $('rangeInfo').textContent=tr('当前为第 '+result.fromBar+' 至 '+result.toBar+' 小节，共 '+result.totalMeasures+' 小节。','Bars '+result.fromBar+'–'+result.toBar+' of '+result.totalMeasures+'.',"当前为第 {1} 至 {2} 小节，共 {3} 小节。",result.fromBar,result.toBar,result.totalMeasures);
    setOptions('part',parts.map((p,i)=>[i,(Locale.message||String)(EngineI18n.text(p.name))||tr('声部 ','Part ')+(i+1)]),opts.part);
    setOptions('staff',Array.from({length:parts[opts.part].staves},(_,i)=>[i+1,namedStaff(i+1)]),opts.staff);
  }
  function applyRange(all) {
    const opts=xmlOptions();
    if (!all) {
      opts.fromBar=$('fromBar').valueAsNumber;
      opts.toBar=$('toBar').valueAsNumber;
      if(!Number.isInteger(opts.fromBar)||!Number.isInteger(opts.toBar)||opts.fromBar<1||opts.toBar>state.result.totalMeasures||opts.fromBar>opts.toBar)
        return error(tr('请按先后顺序输入 1 到 '+state.result.totalMeasures+' 之间的整数。','Use whole bar numbers from 1 to '+state.result.totalMeasures+' in order.',"请按先后顺序输入 1 到 {1} 之间的整数。",state.result.totalMeasures));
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
    const prior={layout:$('layout').value,clef:$('clef').value,advanced:$('advanced').checked};
    $('problem').hidden=true;
    $('resume').hidden=true;
    lockOutput(true);
    $('live').textContent='';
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
          // A new photo must not silently inherit a previous staff filter.
          if($('layout').value!=='all') { $('layout').value='all'; $('clef').value='G'; layoutMenu(); }
          $('advanced').checked=advancedImports;
          recognize(canvas,file.name);
        }
      } else throw Error(tr('请导入 JPG、PNG、WebP、MusicXML 或 MXL。PDF 可先用 Audiveris 转换为 MusicXML。','Open a JPG, PNG, WebP, MusicXML or MXL file. For PDF, use Audiveris first.'));
    } catch(e) {
      if (request===state.request) {
        $('layout').value=prior.layout; $('clef').value=prior.clef; $('advanced').checked=prior.advanced;
        layoutMenu();
        document.querySelector('.workspace').setAttribute('aria-busy','false');
        $('resume').hidden=!state.result;
        state.importError=e.message;
        showFailure();
      }
    }
  }
  action('retryImport',()=>$('file').click());
  function showFailure(){
    $('retryImport').hidden=false;
    if(state.result) $('resume').setAttribute('aria-describedby','filename');
    error(tr('导入失败。','Import failed. ')+(Locale.message||EngineI18n.text)(EngineI18n.text(state.importError))+tr(' 已暂停导出，请重新导入或恢复上一份乐谱。',' Export paused. Retry or resume the previous score.'));
  }
  if (location.hostname==='app.scorebraille.local') window.importAudiveris=(base64,name)=>{
    if (typeof base64!=='string'||base64.length>16*1024*1024) return;
    return load(new File([Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0))],name));
  };
  action('import',()=>$('file').click());
  $('camera').hidden=!(bridge || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1));
  // The full editor is hidden in the reader. Keep one native capture
  // button next to Import in both views, with one name and one handler.
  if (!$('camera').hidden) $('import').after($('camera'));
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
      const alterations=new Map();
      state.notes.forEach((n,i)=>{
        const prev=state.notes[i-1];
        if (!prev || prev.measure!==n.measure) alterations.clear();
        if (!n.rest) {
          const key=n.step+n.octave;
          const before=alterations.get(key) ?? StaffOMR.keyAlter(n.step,state.options.fifths);
          n.natural=!!before && !n.alter;
          alterations.set(key,n.alter ?? 0);
        }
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
      if (!state.longVoice && bad.length) state.warnings.push('第 '+bad.slice(0,12).map(([k])=>k).join('、')+' 小节的时值与拍号不符。');
      render(false);
    } catch(e) {Object.assign(state,prior);error(e);}
  }
  $('pitch').onchange=()=>edit(()=>{
    const n=now(), value=$('pitch').value;
    n.rest=value==='rest';
    if(!n.rest){n.step=value[0]; n.alter=({'#':1,b:-1}[value[1]]||0);}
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
  $('bar').onchange=()=>edit(()=>{now().measure=+$('bar').value;});
  action('more',()=>{ $('morebox').hidden=!$('morebox').hidden; $('more').setAttribute('aria-expanded',String(!$('morebox').hidden)); });
  action('add',()=>edit(()=>{
    const n=now();
    while(state.notes[state.index+1]?.chord) state.index++;
    state.notes.splice(++state.index,0,{...n,x:null,y:null,chord:false,review:undefined,reviewed:false});
  }));
  action('remove',()=>edit(()=>{ const [removed]=state.notes.splice(state.index,1);
    if(!removed.chord && state.notes[state.index]) state.notes[state.index].chord=false;
    state.index=Math.min(state.index,state.notes.length-1); }));
  action('undo',()=>edit(()=>{ const s=state.undo.pop(); state.index=s.index; state.notes=s.notes.map(n=>({...n})); },false));
  function save(suffix,text) {
    if (!text) return;
    const stem=state.filename.replace(/\.[^.]+$/,'').replace(/[^\p{Letter}\p{Number}._-]+/gu,'-').slice(0,64);
    const tag=state.options.layout==='part'?'staff-'+state.options.partRow+'-of-'+state.options.groupSize:state.options.layout;
    const staff=state.canvas ? (tag==='all'?'':'-'+tag)+(state.longVoice?'-dotted-sustains':'') : suffix==='.musicxml'?'':'-P'+(state.options.part+1)+'-S'+state.options.staff;
    const range=staff && state.result.isExcerpt?'-bars-'+state.result.fromBar+'-'+state.result.toBar:'';
    const name='ScoreBraille-'+stem+staff+range+suffix;
    if (bridge) bridge.saveFile(name,text);
    else {
      const url=URL.createObjectURL(new Blob([text],{type:suffix.endsWith('.pdf')?'application/pdf':'application/octet-stream'}));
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
      if (bridge) {
        if(msg.length>350000) info=tr('内容较长，请改用导出文件。','Too much text to copy. Export a file instead.');
        else {
          bridge.copyText(msg);
          info=tr('已请求复制，请查看系统提示。','Copy requested. Check the system notification.');
        }
      }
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
  // Settings stay on this device. Re-transcribe the selected score or
  // excerpt at the usable width, without changing the reading cursor.
  const bindFields=['paperCells','paperLines','gutter','spacing','numbered','duplex'];
  function sheetOptions() {
    return {cells:$('paperCells').valueAsNumber,lines:$('paperLines').valueAsNumber,
      gutter:$('gutter').valueAsNumber,spacing:Number($('spacing').value),
      numbered:$('numbered').checked,duplex:$('duplex').checked};
  }
  function printLayout() {
    if (!$('binding').open || !state.xml) return;
    const info=$('sheetInfo');
    const controls=['trialBrf','bookBrf','bookPdf'];
    try {
      const config=sheetOptions();
      const sheet=BrailleMusic.emboss(state.xml,{...(state.canvas ? {} : state.options),
        ...config,english:Locale.en()});
      const n=sheet.pages.length, sheets=config.duplex ? Math.ceil(n/2) : n;
      const edition=state.longVoice ? tr('附点长音稿','Dotted sustains') :
        state.result.isExcerpt ? tr('节选','Excerpt') : tr('当前读谱','Current reading');
      info.textContent=layoutWarning()+edition+' · '+tr(n+' 页，共 '+sheets+' 张纸，正文每行最多 '+sheet.bodyWidth+' 方。',
        n+(n===1?' page, ':' pages, ')+sheets+(sheets===1?' sheet, ':' sheets, ')+sheet.bodyWidth+' music cells per line.',"{1} 页，共 {2} 张纸，正文每行最多 {3} 方。",n,sheets,sheet.bodyWidth)+
        (config.gutter ? (config.duplex ?
          tr('奇数页左侧、偶数页右侧留 '+config.gutter+' 方。',' Leave '+config.gutter+(config.gutter===1?' cell':' cells')+' on the left of odd pages and right of even pages.',"奇数页左侧、偶数页右侧留 {1} 方。",config.gutter) :
          tr('左侧留 '+config.gutter+' 方。',' Left margin of '+config.gutter+(config.gutter===1?' cell.':' cells.'),"左侧留 {1} 方。",config.gutter)) :
          tr('不额外留装订边。',' No extra binding margin.'))+
        (config.spacing===2 ? tr('隔行留空。',' Double spacing.') : tr('单行。',' Single spacing.'))+
        (config.numbered ? tr('首行右侧有页码。',' Page numbers at top right.') : tr('无页码。',' No page numbers.'))+
        (config.duplex ? tr('设备需另行开启双面压印。',' Enable interpoint separately on the embosser.') : '')+
        (sheet.warnings.length ? tr(' 请先核对转写提示。',' Check the transcription notes before embossing.') : '');
      info.removeAttribute('data-error');
      for (const id of controls) $(id).disabled=false;
      return sheet;
    } catch (e) {
      info.textContent=(Locale.message||String)(e.message);
      info.dataset.error='true';
      for (const id of controls) $(id).disabled=true;
    }
  }
  for (const id of bindFields) {
    const el=$(id), prop=el.type==='checkbox'?'checked':'value', key='scorebraille.print.'+id;
    try {
      const v=localStorage.getItem(key);
      if (v!==null && prop==='checked') el.checked=v==='true';
      else if (v!==null && /^\d+$/.test(v)) {
        const original=el.value;
        el.value=v;
        if (!el.value || !el.validity.valid) el.value=original;
      }
    } catch {}
    el.addEventListener('change',()=>{
      if (el.validity.valid) try { localStorage.setItem(key,String(el[prop])); } catch {}
      printLayout();
      feedback($('sheetInfo').textContent);
    });
  }
  function openBinding() {
    if (!readyForNavigation()) return;
    $('binding').open=true;
    printLayout();
    focusReading('sheetInfo');
  }
  action('goPrint',openBinding);
  action('readLayout',()=>speak($('sheetInfo').textContent));
  action('editLayout',()=>{stop(); $('paperCells').focus();});
  action('backToNote',()=>focusReading('now'));
  $('binding').addEventListener('toggle',printLayout);
  for (const id of ['trialBrf','bookBrf','bookPdf']) action(id,()=>{
    const sheet=printLayout();
    if (!sheet) return;
    try {
      if (id==='trialBrf') save('-test-page-1.brf',sheet.pages[0].join('\r\n'));
      else if (id==='bookPdf') save('-proof-A4.pdf',BrailleMusic.proofPdf(sheet));
      else save('-bound.brf',sheet.brf);
    } catch (e) { $('sheetInfo').textContent=e.message; feedback(e.message); }
  });
  action('saveBrf',()=>save('.brf',state.result.brf));
  action('saveXml',()=>save('.musicxml',state.xml));
  action('saveNotes',()=>{
    const lines=[];
    for(const el of $('allNotes').children) {
      if (el.dataset?.measureTitle) continue;
      const prefix=el.dataset?.bar ? barTitle(+el.dataset.bar)+tr('，',', ') : '';
      lines.push(prefix+el.textContent);
    }
    if (state.longVoice) lines.unshift($('voiceHint').textContent);
    const warning=layoutWarning().trim();
    if(warning) lines.unshift(warning);
    save('-notes.txt',lines.join('\r\n'));
  });
  function dialog(report) {
    $('manualTitle').textContent=report?tr('反馈需求','Feedback'):tr('使用帮助','Help');
    $('how').hidden=report; $('report').hidden=!report;$('copied').textContent='';
    $('manual').showModal();
  }
  action('help',()=>dialog(false));
  action('feedback',()=>dialog(true));
  action('close',()=>$('manual').close());
  action('copyMessage',()=>copy($('message').value,true));
  $('language').onchange=()=>{
    if(document.querySelector('.workspace').getAttribute('aria-busy')==='true') {
      $('language').value=document.documentElement.lang;
      feedback(tr('请先等待乐谱导入完成，再切换语言。','Please wait for the score to load before changing languages.'));
      return;
    }
    stop();
    const lang=$('language').value;
    Locale.set(lang);
    $('simpleToggle').textContent=simple()?tr('返回完整版','Back to full view'):tr('读屏简版','Simple reader');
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
    if (failed) {
      lockOutput(true);
      document.querySelector('.workspace').setAttribute('aria-busy','false');
      $('resume').hidden=false;
      showFailure();
    }
  };
  const params=new URLSearchParams(location.search);
  demo(false,params.get('demo')==='lines');
  const entry=params.get('reader');
  noteMode=entry==='notes';
  if(entry==='1' || noteMode) setSimple(true,true);
  else practiceEntry();
  // The native shell opens directly in practice with touch exploration on.
  // Put the first note before the navigation controls, once at startup.
  if (bridge && noteMode) $('simplePosition').focus();
  if (!bridge && 'serviceWorker' in navigator && location.protocol==='https:' && location.hostname!=='app.scorebraille.local') {
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.addEventListener('controllerchange',()=>{
        $('updateReady').hidden=false;
        feedback($('updateReady').textContent);
      });
    }
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{});
  }
  starting=false;
})();
