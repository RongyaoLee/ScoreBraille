// An aid to comparison with a teaching copy. No score or answers are persisted.
(function(root,factory) {
  if(typeof module==='object' && module.exports) module.exports=factory();
  else root.BarCheck=factory();
})(typeof self!=='undefined'?self:this,function(){
  'use strict';
  const lengths=['whole','half','quarter','eighth','16th','32nd','64th','128th'];
  const subjects=['pitch','rhythm','accidentals'];
  function quarters(n,capacity) {
    if(n.grace || n.chord) return 0;
    if(n.fullRest) return capacity;
    const index=lengths.indexOf(n.type), dots=n.dots??0, ratio=n.ratio===undefined ? (n.tuplet?null:1) : n.ratio;
    if(index<0 || !Number.isInteger(dots) || dots<0 || dots>4 || !Number.isFinite(ratio) || ratio<=0) return null;
    return (4/2**index)*(2-2**-dots)*ratio;
  }

  function inspect(notes,options={}) {
    const meta=notes[0]?.bar || options;
    const {beats,beatType,label}=meta;
    const capacity=beats>0 && beatType>0 ? beats*4/beatType : null;
    const voices=new Map(), signs=new Map(), hints=[];
    let manual=!!(meta.implicit || meta.manual || !capacity);
    for(const n of notes) {
      const voice=n.voice||'1', value=quarters(n,capacity);
      if(value===null || (n.chord && !voices.has(voice))) manual=true;
      voices.set(voice,(voices.get(voice)||0)+(value||0));
      if(n.rest) { hints.push(''); continue; }
      // MusicXML gives the written pitch. Explain its context without changing it.
      const fifths=n.bar ? n.fifths : options.fifths??0;
      const alter=n.alter??0;
      const key=voice+'|'+n.step+n.octave;
      const inKey=Number.isInteger(fifths) && (fifths>0?'FCGDAEB':'BEADGCF')
        .slice(0,Math.abs(fifths)).includes(n.step) ? Math.sign(fifths) : 0;
      const before=signs.get(key);
      let hint='';
      if(!Number.isInteger(alter) || Math.abs(alter)>2 || fifths===null ||
          (n.accidental && n.sign===undefined)) hint='special';
      else if(n.accidental && n.sign!==alter) hint='conflict';
      else if(n.accidental) hint='written';
      else if(n.across) hint='tied';
      else if(!n.bar) hint=n.natural || alter!==(before??inKey) ? 'edited' : alter?'keyOrEdit':'';
      else if(alter!==(before??inKey)) hint='implied';
      else if(before!==undefined && before!==inKey) hint='carried';
      else if(inKey) hint='signature';
      hints.push(hint);
      // A tied sound entering a new bar does not set the sign for later attacks.
      if(!n.across || n.accidental) signs.set(key,alter);
    }
    if(voices.size!==1) manual=true;
    const total=manual?null:Array.from(voices.values())[0];
    return {label,beats,beatType,capacity,total,hints,
      uneven:total!==null && Math.abs(total-capacity)>1e-6};
  }

  // Navigation follows the active selection, not the global MusicXML measure count.
  function session(notes,range={}) {
    const bars=[], byNumber=new Map(), missing=[];
    let completed=0;
    for(const [i,n] of notes.entries()) {
      if(byNumber.has(n.measure)) continue;
      const bar={number:n.measure,first:i,index:bars.length,checked:new Set()};
      bars.push(bar);
      byNumber.set(n.measure,bar);
    }
    if(Number.isSafeInteger(range.fromBar) && Number.isSafeInteger(range.toBar)) {
      for(let m=range.fromBar;m<=range.toBar;m++) if(!byNumber.has(m)) missing.push(m);
    }
    function tick(bar,subject,yes) {
      const done=bar.checked.size===subjects.length;
      if(yes) bar.checked.add(subject); else bar.checked.delete(subject);
      completed+=Number(bar.checked.size===subjects.length)-Number(done);
    }
    function pending(current) {
      for(let i=1;i<=bars.length;i++) {
        const next=bars[(current.index+i)%bars.length];
        if(next.checked.size<subjects.length) return next;
      }
    }
    return {byNumber,bars,missing,tick,pending,get completed(){return completed;}};
  }

  // Chinese, English, Russian, Korean, Japanese, French.
  const words={
    title:["逐小节校对","Check against teaching copy","Сверка по тактам","마디별 대조","小節ごとの照合","Vérifier mesure par mesure"],
    jump:["跳至逐小节校对","Go to bar checks","К сверке по тактам","마디별 대조로 이동","小節ごとの照合へ","Aller à la vérification"],
    guide:["请拿出老师的压印盲谱，逐音对照后再勾选。听读只作辅助。修改、重读图片、切换谱表或范围、关闭页面会清空记录。","Compare each note with your embossed teaching copy before ticking. Listening is an aid. Editing, rescanning, changing staff or range, or leaving clears checks.","Сверьте каждую ноту с учебной копией по Брайлю и отметьте проверенное. Звук лишь помогает. При правке, повторном распознавании, смене партии или тактов и выходе отметки сбрасываются.","교재의 점자 악보와 한 음씩 대조한 뒤 체크하세요. 듣기는 보조 수단입니다. 수정, 재인식, 보표나 범위 변경, 페이지 종료 시 기록이 지워집니다.","先生の点字楽譜と一音ずつ照合してからチェックしてください。読み上げは補助です。編集、再認識、譜表や範囲の変更、ページ終了で記録が消えます。","Comparez chaque note avec la partition pédagogique embossée avant de cocher. L’écoute est une aide. Les corrections, la renumérisation, le changement de portée ou d’extrait et la fermeture effacent les coches."],
    pitch:["音高和八度已与盲谱核对","Pitches and octaves checked","Высоты и октавы сверены","음높이와 옥타브 확인","音高とオクターブを照合した","Hauteurs et octaves vérifiées"],
    rhythm:["时值、附点、延音线、休止符和小节线已核对","Values, dots, ties, rests and barlines checked","Длительности, точки, лиги продления, паузы и тактовые черты сверены","음 길이, 부점, 붙임줄, 쉼표, 세로줄 확인","音価・付点・タイ・休符・小節線を照合した","Durées, points, liaisons de prolongation, silences et barres vérifiés"],
    accidentals:["升降、还原及其作用范围已核对","Accidentals, naturals and their scope checked","Знаки альтерации и область их действия сверены","임시표와 제자리표의 적용 범위 확인","臨時記号とその有効範囲を照合した","Altérations, bécarres et portée de leur effet vérifiés"],
    status:["本小节已核对 {1}/3 项。已核对全部三项的小节 {2}/{3}。","This bar: {1}/3 checks. Bars with all checks: {2}/{3}.","В такте отмечено {1} из 3. Сверено тактов: {2} из {3}.","현재 마디 {1}/3개 확인. 세 항목을 확인한 마디 {2}/{3}.","この小節は3項目中{1}項目を確認。全項目を確認した小節は{3}小節中{2}小節。","Cette mesure : {1}/3 vérifications. Mesures entièrement vérifiées : {2}/{3}."],
    ordinal:["本小节第 {1} 音，共 {2} 音","Note {1} of {2} in this bar","Нота {1} из {2} в такте","이 마디 {2}음 중 {1}번째","この小節の全{2}音中{1}音目","Note {1} sur {2} dans la mesure"],
    source:["原谱编号 {1}","Printed number {1}","Номер в оригинале {1}","원본 번호 {1}","原譜の番号 {1}","Numéro sur la partition {1}"],
    meter:["拍号 {1}","Time {1}","Размер {1}","박자표 {1}","拍子 {1}","Chiffrage {1}"],
    sum:["按四分音符计，合计 {1}，拍号容量 {2}。","In quarter notes, total {1}, meter capacity {2}.","В четвертях: сумма {1}, по размеру {2}.","4분음표 기준 합계 {1}, 박자표 기준 {2}.","四分音符換算で合計 {1}、拍子上は {2}。","En noires, total {1}, durée prévue {2}."],
    uneven:["请复查弱起、漏音和小节线。","Check for a pickup, missing notes or a misplaced barline.","Проверьте затакт, пропуски нот и тактовые черты.","못갖춘마디, 누락된 음과 세로줄을 확인하세요.","弱起、音の抜け、小節線を確認してください。","Vérifiez l’anacrouse, les notes manquantes et les barres."],
    manual:["本小节未自动合计时值，请按声部核对。","No duration total for this bar. Check each voice separately.","Длительности не суммировались. Сверьте каждый голос.","음 길이를 합산하지 않았습니다. 성부별로 확인하세요.","音価は合計していません。声部ごとに確認してください。","Durée non calculée. Vérifiez chaque voix séparément."],
    scan:["图片可能漏读升降号、休止和延音线。请按原谱检查小节线。","Scans can miss accidentals, rests and ties. Verify barlines on paper.","На снимке могут пропасть знаки, паузы и лиги. Сверьте тактовые черты.","사진은 임시표, 쉼표, 붙임줄을 놓칠 수 있습니다. 원본 세로줄도 확인하세요.","画像では臨時記号・休符・タイを見落とすことがあります。原譜の小節線も確認してください。","La lecture d’image peut omettre altérations, silences et liaisons. Vérifiez les barres sur la partition."],
    missing:["没有可读音符的小节序号（未计入进度）{1}。请查原谱。","No readable events at bar numbers {1}. Excluded from progress. Check the score.","Нет прочитанных нот в тактах {1}. Они не учтены. Проверьте оригинал.","읽을 수 없어 진행률에서 제외한 마디 {1}. 원본을 확인하세요.","読めず進捗に含めていない小節 {1}。原譜を確認してください。","Mesures illisibles exclues du décompte : {1}. Consultez la partition."],
    next:["下一个未核对完的小节","Next unchecked bar","Следующий непроверенный такт","확인이 남은 다음 마디","次の未確認小節","Mesure à vérifier suivante"],
    read:["朗读本小节校对提示","Read bar check summary","Озвучить подсказки к такту","현재 마디 대조 안내 듣기","照合の要点を読み上げる","Lire le bilan de la mesure"],
    written:["谱面明示","explicit sign","явный знак","표기된 임시표","明示の記号","signe explicite"],
    carried:["同小节同八度沿用","carried within this bar and octave","действует в такте в этой октаве","같은 마디와 옥타브에서 유지","同じ小節・オクターブで継続","effet maintenu dans cette mesure et cette octave"],
    signature:["按调号","key signature","ключевой знак","조표 적용","調号による","armure"],
    tied:["跨小节延音，核对下一次起音","tie across barline, check the next attack","лига через тактовую черту, проверьте следующее вступление","마디를 넘는 붙임줄, 다음 시작음 확인","小節をまたぐタイ、次の発音を確認","liaison entre mesures, vérifier l’attaque suivante"],
    implied:["变音与前文不同，未明示记号，请核对","alteration changed without an explicit sign, check","изменение без явного знака, проверьте","기호 없이 음 변화, 확인 필요","変化に記号なし、要確認","altération modifiée sans signe explicite, à vérifier"],
    conflict:["记号与音高数值冲突，读出的是音高数值","sign conflicts with pitch, using pitch value","знак противоречит высоте, читается высота","기호와 음높이가 달라 음높이 값을 읽음","記号と音高が不一致、音高の値を使用","signe et hauteur en conflit, valeur de hauteur utilisée"],
    special:["特殊记号或调号，请查原谱","unusual sign or key, check the score","особый знак или тональность, сверьте","특수 기호나 조표 확인","特殊な記号・調号、原譜を確認","signe ou armure particulière à vérifier"],
    edited:["手动变音","manual alteration","ручное изменение","수동 변경","手動の変化","altération manuelle"],
    keyOrEdit:["按设置或手动修改","from settings or edits","по настройке или правке","설정 또는 수정값","設定または編集による","selon réglage ou correction"],
    shortcut:["按 Alt + Shift + M 打开逐小节校对。","Press Alt + Shift + M to check bars against your teaching copy. ","Alt + Shift + M открывает сверку по тактам. ","Alt + Shift + M으로 마디별 대조를 여세요. ","Alt + Shift + M で小節ごとの照合を開きます。","Alt + Maj + M ouvre la vérification par mesure. "],
    cells:["对照本小节盲文点位","Compare braille cells in this bar","Сверить точки в такте","이 마디의 점자 확인","この小節の点字を照合する","Comparer les cellules de cette mesure"],
    cell:["第 {1} 方，共 {2} 方","Cell {1} of {2}","Знак {1} из {2}","{2}칸 중 {1}번째","全{2}マス中{1}マス目","Cellule {1} sur {2}"],
    combined:["整小节休止合并记谱，以下为第 {1} 至 {2} 小节共用的点位。","Combined rests. These cells cover bars {1} to {2}.","Объединённые паузы. Знаки общие для тактов с {1} по {2}.","여러 마디 쉼표로, {1}~{2}마디가 같은 점자를 사용합니다.","複数小節休符のため第{1}〜{2}小節で共通の点字です。","Silences regroupés. Ces cellules couvrent les mesures {1} à {2}."],
    absent:["该小节没有可核对的盲文，需查原谱。","No braille for this bar. Check the source.","Нет брайлевских знаков. Проверьте оригинал.","이 마디에는 점자가 없습니다. 원본을 확인하세요.","この小節に点字がありません。原譜を確認してください。","Aucune cellule pour cette mesure. Vérifiez la partition."],
    cellHelp:["按当前排版读点，含该小节前的调号和拍号。换行与八度标记可能和教学谱不同。","Cells follow this layout, including any leading key and time signs. Line breaks and octave signs can differ from your copy.","Точки приведены по этой вёрстке, включая ключевые знаки и размер. Переносы и знаки октав могут отличаться.","현재 배치대로 조표와 박자표를 포함해 읽습니다. 줄바꿈과 옥타브 표시는 교재와 다를 수 있습니다.","このレイアウトの調号・拍子記号を含めて読みます。改行やオクターブ記号は教材と異なる場合があります。","Cellules de la mise en page actuelle, armure et chiffrage compris. Les retours à la ligne et signes d’octave peuvent différer de votre exemplaire."],
    compare:["对照教学盲谱逐小节校对","Check each bar against embossed music","Сверить такты с учебной копией по Брайлю","교재 점자 악보와 마디별로 대조","教材の点字楽譜と小節ごとに照合","Comparer chaque mesure à la partition embossée"]
  };

  function format(lang,key,...args) {
    const index=['zh-CN','en','ru','ko','ja','fr'].indexOf(lang);
    return words[key][index<0?1:index].replace(/\{(\d+)\}/g,(_,n)=>args[n-1]);
  }

  function attach({state,$,select,stop,speak,feedback,describe,dots,barTitle,context,crossing,ready,focus}) {
    const panel=$('barCheck');
    const tr=(key,...args)=>format(document.documentElement.lang,key,...args);
    let data, source, current, selected, shown, missing;
    let cells, breaks, start, count, pos;
    function moveCell(i,quiet=false) {
      if(i<0 || i>=count) return;
      pos=i;
      $('checkBefore').setAttribute('aria-disabled',String(!pos));
      $('checkAfter').setAttribute('aria-disabled',String(pos===count-1));
      const label=tr('cell',pos+1,count)+' · '+dots(cells[start+pos]);
      $('barCellPosition').textContent=label;
      if(!quiet) { stop(); feedback(label); }
    }
    function showCells() {
      const span=state.result.spans?.[current.number];
      $('checkDots').hidden=!span;
      $('noBarCells').hidden=!!span;
      count=0;
      $('barCells').textContent=$('barCellPosition').textContent='';
      if(!span) return;
      start=span.start;
      count=span.end-start;
      const text=[];
      for(let i=start;i<span.end;i++) {
        if(i>start && breaks.has(i)) text.push('\n');
        text.push(cells[i]);
      }
      $('barCells').textContent=text.join('');
      $('combinedRests').hidden=span.count===1;
      $('combinedRests').textContent=span.count>1?tr('combined',span.first,span.first+span.count-1):'';
      moveCell(0,true);
    }
    $('checkBefore').onclick=()=>moveCell(pos-1);
    $('checkAfter').onclick=()=>moveCell(pos+1);
    $('checkSpeak').onclick=()=>speak($('barCellPosition').textContent);
    function progress() {
      $('barProgress').textContent=tr('status',current.checked.size,data.completed,data.bars.length);
      $('checkNext').setAttribute('aria-disabled',String(data.completed===data.bars.length));
    }
    function update() {
      if(panel.hidden || !data) return;
      current=data.byNumber.get(state.notes[state.index].measure);
      if(!panel.open || !current) return;
      if(shown!==current) {
        shown=current;
        const end=data.bars[current.index+1]?.first??state.notes.length;
        const notes=state.notes.slice(current.first,end);
        const info=inspect(notes,state.options);
        const num=v=>Number(v.toFixed(4)).toLocaleString(document.documentElement.lang,{maximumFractionDigits:4});
        const title=[barTitle(current.number)];
        if(info.label && info.label!==String(current.number)) title.push(tr('source',info.label));
        title.push(context(notes[0]));
        $('checkHeading').textContent=title.filter(Boolean).join(' · ');
        const summary=[];
        if(info.capacity) summary.push(tr('meter',info.beats+'/'+info.beatType));
        summary.push(info.total===null?tr('manual'):tr('sum',num(info.total),num(info.capacity)));
        if(info.uneven) summary.push(tr('uneven'));
        $('checkTime').textContent=summary.join(' ');
        $('checkTime').classList.toggle('uneven',info.uneven);
        $('checkLimit').textContent=[state.canvas?tr('scan'):'',missing].filter(Boolean).join(' ');
        $('checkLimit').hidden=!$('checkLimit').textContent;
        for(const key of subjects) $('check-'+key).checked=current.checked.has(key);
        progress();
        showCells();
        selected=null;
        $('checkNotes').replaceChildren(...notes.map((note,i)=>{
          const li=document.createElement('li'), button=document.createElement('button');
          const hint=info.hints[i];
          button.textContent=describe(note)+(hint?' · '+tr(hint):'');
          button.type='button';
          const label=title.slice(0,-1).concat(tr('ordinal',i+1,notes.length),button.textContent).join(' · ');
          button.setAttribute('aria-label',label);
          const index=current.first+i;
          button.onclick=()=>{
            if(!ready()) return;
            stop();
            select(index,true);
            feedback(label);
          };
          li.append(button);
          return li;
        }));
      }
      selected?.removeAttribute('aria-current');
      selected=$('checkNotes').children[state.index-current.first]?.firstElementChild;
      selected?.setAttribute('aria-current','true');
    }
    function reset() {
      panel.hidden=$('goCheck').hidden=!!state.longVoice;
      shown=selected=null;
      if(state.longVoice) {
        $('checkShortcut').textContent='';
        return;
      }
      // Rebuild offsets when the braille line width changes, keeping the
      // manual checks separate from the new placement of octave signs.
      cells=state.result.unicode.replace(/\n/g,'');
      breaks=new Set();
      let at=0;
      for(const line of state.result.unicode.split('\n')) { breaks.add(at); at+=line.length; }
      if(source!==state.notes) {
        source=state.notes;
        data=session(source,state.canvas?{}:state.result);
      }
      missing=data.missing.length?tr('missing',data.missing.slice(0,15).join(', ')+(data.missing.length>15?'…':'')):'';
      for(const el of document.querySelectorAll('[data-bar-word]')) el.textContent=tr(el.dataset.barWord);
      if(!panel.open) $('checkNotes').replaceChildren();
    }
    function open() {
      if(!ready() || panel.hidden) return;
      panel.open=true;
      update();
      focus('checkHeading');
    }
    panel.addEventListener('toggle',()=>{if(panel.open) update();});
    $('goCheck').onclick=open;
    $('xmlCheck').onclick=open;
    for(const key of subjects) {
      const box=$('check-'+key);
      box.onchange=()=>{
        stop();
        data.tick(current,key,box.checked);
        progress();
        feedback($('barProgress').textContent);
      };
    }
    $('checkRead').onclick=()=>speak(['checkHeading','checkTime','checkLimit','barProgress']
      .map(id=>$(id).textContent).filter(Boolean).join('. '));
    $('checkNext').onclick=()=>{
      if(!ready()) return;
      const next=data.pending(current);
      if(!next || next===current) return focus('barProgress');
      const skipped=crossing(state.notes[state.index].staff,state.notes[next.first].staff);
      stop();
      select(next.first,true);
      focus('checkHeading');
      if(skipped) feedback(skipped+' '+$('checkHeading').textContent);
    };
    return {open,reset,update};
  }
  return {inspect,session,attach,format};
});
