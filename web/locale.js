// Text and accessibility labels live in the same dictionary. No external translator.
const Locale = (() => {
  'use strict';
  const words = {
    '朗读语速':'Speech rate','自动语音播报':'Automatic speech','朗读概况':'Read overview','跳至语音设置':'Go to speech settings',
    '使用系统读屏时建议关闭自动播报。开启后会朗读识别概况和切换到的音符。':'Leave automatic speech off when using a screen reader. Turn it on to hear scan summaries and note changes.',
    '定位和练习':'Navigation and practice','小节编号':'Bar number','跳至小节':'Go to bar','记住此音':'Mark note','返回标记':'Return to mark',
    '标记仅在当前乐谱中有效，重新识别、修改或切换谱表后清除。':'The mark is cleared when you edit, rescan, change staff or open another score.',
    '听读设置':'Speech settings',
    '可以调整语速，选择“朗读概况”确认谱行、小节和需要核对的位置。打开“定位和练习”可直接跳到某小节，或记下当前音再跳回来。拍照前将纸放平，让镜头正对纸面，四边留白。识别结束后再听图像质量提示。':'Adjust speech rate or choose Read overview to check lines, bars and warnings. In Navigation and practice, jump to a bar, mark the current note or return to your mark. For a photo, lay the page flat, face it squarely and leave a margin on all sides. Listen for quality tips after scanning.',
    '三行示例':'Three-line demo','拍照识谱':'Scan with camera',
    '图像处理':'Image','自动选择':'Auto','保留原图':'Original','增强锐化':'Enhance',
    '从头连读':'Read all','从当前音连读':'Read from here','暂停':'Pause','上一行':'Previous line','下一行':'Next line','跳至谱行':'Go to line',
    '从第几小节':'From bar','读到第几小节':'To bar','选取片段':'Apply range','全部小节':'All bars',
    '多行乐谱':'Reading several lines',
    '用“三行示例”试读。“从头连读”会按从上到下的顺序报出谱行、小节和音符。暂停后从本段开头继续。可跳至指定行，展开“查看全部音名与时值”逐行核对。多行按同一旋律处理，钢琴双手谱或总谱请使用 MusicXML。':'Try the three-line demo. Read all announces each line, bar and note in order from top to bottom. Resume restarts the current segment. Jump to a line or expand All notes and durations. Scans assume one continuous melody. Use MusicXML for piano or ensemble scores.',
    '图像处理可自动比较原图与增强图。若有漏行，可选择“增强锐化”后重新识别，或分行拍摄。请核对拍号、谱号和升降记号。':'Auto compares the original and enhanced scans. If a line is missing, choose Enhance and Rescan or photograph each line separately. Check the meter, clef and accidentals.',
    '谱点 · 五线谱转音乐盲文':'ScoreBraille · Sheet music to music braille',
    '无障碍设置':'Accessibility settings','盲人模式':'Blind mode','大字':'Large text','高对比度':'High contrast','帮助':'Help',
    '五线谱转音乐盲文':'Sheet music to music braille',
    '为盲人音乐学习者设计，全部功能免费。':'For blind music learners. All features are free.',
    '本机处理':'On-device processing','载入示例':'Basic demo','进阶示例':'Advanced demo','导入乐谱':'Open score',
    '支持 PNG、JPG、WebP 图片，MusicXML、XML 和 MXL 乐谱。':'Open a PNG, JPG, WebP, MusicXML, XML or MXL file.',
    '盲人模式已开启':'Blind mode is on',
    '先选“导入乐谱”，或使用当前示例。可直接听读，按小节或逐音检查，再导出盲文。所有功能都能用键盘或读屏手势操作。':'Open a score or try this demo. Read one bar or note at a time, then export the braille. Navigate with the keyboard or your screen reader.',
    '跳至听读':'Go to reader','跳至盲文':'Go to braille','跳至校对':'Go to notes','跳至转写提示':'Go to review notes',
    '朗读操作说明':'Read instructions','继续使用上一份乐谱':'Resume previous score',
    '原始乐谱':'Source score','内置示例':'Basic demo','五线谱预览，音名与时值请在听读区查阅':'Score preview. Use the reader for pitches and durations.',
    '谱号':'Clef','高音谱号':'Treble','低音谱号':'Bass','拍号':'Meter','重新识别':'Rescan',
    '进阶识谱 · 符尾、符梁、附点与和弦（实验）':'Advanced scan · flags, beams, dots and chords (experimental)',
    '声部':'Part','谱表':'Staff','已从 MusicXML 读取音符。每次转写一个声部的一行谱表，可切换后分别导出。':'MusicXML loaded. Select one part and staff at a time for braille export.',
    '音符校对':'Edit notes','选择音符':'Choose a note','音名':'Pitch','八度':'Octave','时值':'Duration','更多操作':'More options',
    '小节':'Bar','附点':'Dotted','无':'None','复附点':'Double-dotted','与前音同时奏':'Play with the previous note',
    '后插一音':'Insert after','此处分小节':'Split bar here','删除此音':'Delete note','撤销':'Undo','音乐盲文':'Music braille','行宽':'Width',
    '结果格式':'Output format','盲文':'Braille','点位':'Dot numbers','Unicode 音乐盲文':'Unicode music braille',
    '复制':'Copy','导出盲文':'Save braille','下载 BRF':'Save BRF','导出 MusicXML':'Save MusicXML',
    '乐谱听读':'Score reader','上一小节':'Previous bar','上一音':'Previous note','朗读本音':'Read note','下一音':'Next note',
    '下一小节':'Next bar','朗读本小节':'Read bar','试听音高':'Hear pitch','试听本小节':'Hear bar','停止朗读':'Stop',
    '逐方读点':'Explore braille cells','上一方':'Previous cell','朗读点位':'Read dots','下一方':'Next cell',
    '查看全部音名与时值':'All notes and durations','导出中文音名':'Save note names','转写提示':'Review notes',
    '谱点 0.3.2 · 全功能免费':'ScoreBraille 0.3.2 · All features free','反馈需求':'Feedback','使用帮助':'Help','关闭':'Close',
    '导入和识别':'Open and scan',
    '把单声部谱子放平拍清，保留完整的五条线，去掉大块背景。支持 JPG、PNG、WebP 和 MusicXML（含 MXL），也可直接把文件拖进网页。图片默认高音谱号、4/4 拍。修改后点“重新识别”，会重置手动校对。':'Photograph a single melody on a flat surface. Keep all five staff lines and crop excess margins. Open or drop a JPG, PNG, WebP or MusicXML file, including MXL. Images default to treble clef and 4/4. Rescan applies new settings and clears manual edits.',
    '第一个按钮切换模式，快捷键为 Alt + Shift + B。用 Tab 或读屏手势在控件间移动。支持快捷键：Alt + Shift + 左右箭头切换音符，上下箭头切换小节，[ / ] 切换谱行，R 连读或暂停，P 试听音高，M 试听本小节。按 Esc 停止朗读与发声。设备须有可用的中文语音，未安装也可直接使用系统读屏。':'The first button toggles blind mode (Alt + Shift + B). Navigate with Tab, screen reader gestures, or Alt + Shift shortcuts: Left/Right for notes, Up/Down for bars, [ / ] for lines, R to read or pause, P to hear pitch, M to hear the bar. Press Escape to stop speech and audio. Install an offline English voice for spoken prompts or use your system screen reader.',
    '练习音高':'Pitch practice',
    '用“试听音高”听当前单音，或用“试听本小节”按书面节奏听整小节音高，标准音 A4 为 440 赫兹。可在“进阶示例”中练习辨认独立和连梁的八分音符、附点与和弦。和弦内的音会依次列出。':'Choose Hear pitch for one note or Hear bar to hear the current bar in written rhythm, with A4 tuned to 440 Hz. Try the advanced demo for flagged and beamed eighth notes, dotted notes and chords. Each pitch in a chord is listed separately.',
    '校对与导出':'Proofread and export',
    '图片识别适合清晰单旋律。选中音符可改音名、八度和时值。“更多操作”可添加、删除、拆分或合并小节。复杂曲谱建议使用 Audiveris 先识别并校对，导出 MusicXML 后导入。盲文为国际音乐盲文草稿，请由熟悉盲谱的人核校后使用。':'Scan clear single melodies. Select a note to change its pitch, octave or duration. More options lets you insert, remove, split or merge bars. For complex scores, proofread the music in Audiveris first, then open its MusicXML file here. Have a qualified music braille reader check the draft.',
    '“导出盲文”保存 Unicode 文本，BRF 使用北美六点盲文 ASCII。请按点显器或刻印机的行宽选择方数，避免设备再次翻译。点位模式给出每方凸起的点号。':'Save braille exports Unicode text. BRF uses North American six-dot braille ASCII. Choose a line width for your display or embosser and avoid a second translation. Dot numbers identify the raised dots in each cell.',
    '最想解决哪一步？可以只描述一次卡住的操作，或告诉我们你需要什么。可把以下文字复制给邀请你的人，无需 GitHub 账号。':'Where did you get stuck? Tell us about one step or something you need. Copy your feedback to the person who invited you. No GitHub account is needed.',
    '我的反馈':'My feedback',
    '我想要……\n我在这一步遇到了……\n我希望能……':'I wanted to…\nI had difficulty with…\nIt would help if…',
    '内容只保留在当前页面。公开发帖前请去掉姓名、联系方式和未获许可的乐谱。':'Your draft stays on this page. Please omit personal details and any scores you do not have permission to share.',
    '复制反馈':'Copy feedback','在 GitHub 公开反馈':'Post publicly on GitHub'
  };
  const en=()=>document.documentElement.lang==='en';
  for(const n of [20,28,32,40,64]) words[n+' 方']=n+' cells';
  const bindings=[];
  function collect() {
    const tree=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
    let node;
    while ((node=tree.nextNode())) {
      const key=node.textContent.trim(), current=node;
      if (Object.hasOwn(words,key)) bindings.push(()=>{current.textContent=en()?words[key]:key;});
    }
    for(const attr of ['aria-label','placeholder']) {
      for(const el of document.querySelectorAll('['+attr+']')) {
        const key=el.getAttribute(attr);
        if (Object.hasOwn(words,key)) bindings.push(()=>el.setAttribute(attr,en()?words[key]:key));
      }
    }
  }
  function set(lang) {
    document.documentElement.lang=lang;
    window.AndroidBridge?.setLanguage?.(lang);
    for(const apply of bindings) apply();
    const btn=document.getElementById('language');
    btn.textContent=en()?'中文':'English';
    btn.lang=en()?'zh-CN':'en';
  }
  function initial() {
    const query=new URLSearchParams(location.search).get('lang');
    if(query==='en'||query==='zh'||query==='zh-CN') return query==='en'?'en':'zh-CN';
    try {const pref=localStorage.getItem('scorebraille.lang');if (pref==='en'||pref==='zh-CN') return pref;} catch {}
    return /^zh/i.test(navigator.language||'zh')?'zh-CN':'en';
  }
  return {collect,set,en,initial};
})();
