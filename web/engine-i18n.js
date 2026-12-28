/* Local, reversible engine messages. Read the active language at render time
 * so a change of language never needs a second scan or resets manual edits.
 * This dictionary only handles fixed engine messages, never score content.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EngineI18n = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function english() {
    return typeof document !== 'undefined' && /^en(?:-|$)/i.test(document.documentElement?.lang || '');
  }
  const messages = [
    ['每行 20 至 48 方，每页 8 至 40 行，装订边 0 至 6 方，行距 1 或 2 行，请填写整数。','Use whole numbers. Set 20–48 cells, 8–40 lines, a 0–6 cell margin and spacing of 1 or 2.'],
    ['调号或拍号组合超出正文宽度，请增加每行方数。','A signature exceeds the available width. Increase the cell count.'],
    ['校样过长，请选择较短的节选。','Proof too large. Choose a shorter excerpt.'],
    // Import and file errors.
    ['不支持带自定义实体的 XML。','XML with custom entities is not supported.'],
    ['请使用有效的分声部 MusicXML（score-partwise）。','Choose a valid partwise MusicXML file (score-partwise).'],
    ['图片解码失败，请使用清晰的 JPG、PNG 或 WebP。','The image could not be opened. Choose a clear JPG, PNG or WebP image.'],
    ['乐谱过大，请将文件拆分为 12 MB 以内。','The score is too large. Split it into files of 12 MB or less.'],
    ['MXL 压缩包无效、受损或超出大小限制。请改用未压缩的 MusicXML。','The MXL archive is invalid, damaged or too large. Try uncompressed MusicXML.'],
    ['当前系统无法解压 MXL，请更新浏览器或导入未压缩的 MusicXML。','This browser cannot extract MXL. Update the browser or import uncompressed MusicXML.'],
    ['遇到不支持的 BRF 字符。','The BRF text contains an unsupported character.'],
    ['MusicXML 含有无效或自定义实体。','The MusicXML contains an invalid or custom entity.'],
    ['请先导入 MusicXML。','Import a MusicXML file first.'],
    ['乐谱过大，请分段导出 MusicXML。','The score is too large. Export smaller sections as MusicXML.'],
    ['请先把 MXL 解压或导出为未压缩的 MusicXML。','Extract the MXL file or export uncompressed MusicXML first.'],
    ['MusicXML 结构不完整或标签不匹配，请检查文件。','The MusicXML is incomplete or has mismatched tags. Check the file.'],
    ['不支持带内部实体声明的 MusicXML。','MusicXML with internal entity declarations is not supported.'],
    ['MusicXML 结构过大或嵌套过深。','The MusicXML has too many elements or too many levels of nesting.'],
    ['请导出按声部组织的 MusicXML（score-partwise）。','Export a partwise MusicXML file (score-partwise).'],
    ['MusicXML 中没有声部。','No parts were found in the MusicXML file.'],
    ['谱表编号无效或超出范围。','The staff number is invalid or out of range.'],
    ['请选择有效声部。','Select a valid part.'],
    ['请选择有效谱表。','Select a valid staff.'],
    ['每行方数应为 8 至 200 的整数。','Use a whole number between 8 and 200 cells per line.'],
    ['所选谱表没有可转写的音符或休止符，请更换谱表或检查乐谱。','This staff has no notes or rests that can be transcribed. Choose another staff or check the score.'],
    ['小节范围无效。请从 1 开始按顺序选择，结束小节不能超过当前声部的总小节数。','Invalid measure range. Count from 1, keep the start at or before the end, and stay within the selected part.'],
    ['当前为乐谱节选。跨出选区的延音线、连奏线和反复记号请对照原谱核对。','This is an excerpt. Check ties, slurs and repeats that cross the selection boundaries against the original score.'],
    ['所选小节没有可转写的音符或休止符，请调整范围或切换谱表。','The selected measures contain no transcribable notes or rests. Change the range or choose a different staff.'],

    // Music braille transcription.
    ['非常规调号未转写，请核对临时升降号。','A nonstandard key signature was omitted. Check the accidentals.'],
    ['复合或自由拍号未转写，请核对拍号。','A complex time signature or unmetered passage was omitted. Check the meter.'],
    ['移调乐器按记谱音高转写。','Transposing instruments use written pitch.'],
    ['省略记谱或多小节记号请与原谱核对。','Check shorthand and multi-measure symbols against the original.'],
    ['缺少有效音高，已跳过该音。','A note was skipped because its pitch was missing or invalid.'],
    ['微分音或特殊变音记号无法可靠表达，请核对音高。','Check pitches with microtones or unusual accidentals. Their transcription may be inaccurate.'],
    ['临时记号和音高冲突，按音高数值转写。','An accidental conflicts with the pitch. The numeric pitch alteration was used.'],
    ['超过四个附点，已截为四个。','Only the first four augmentation dots were retained.'],
    ['音符时值缺失或超出全音符至 128 分音符范围，已跳过。','A note was skipped because its value was missing or outside the whole-to-128th-note range.'],
    ['音符类型与时长不一致，优先采用谱面类型。','A note value conflicts with its duration. The written value was used.'],
    ['特殊反复次数未标出。','A nonstandard repeat count was omitted.'],
    ['复杂反复房号未标出。','Complex repeat ending numbers were omitted.'],
    ['跳转与尾声标记未转写。','Jump and coda signs were omitted.'],
    ['歌词未转写，仅输出音乐符号。','Lyrics were omitted. The output contains only music symbols.'],
    ['部分奏法记号未转写。','Some articulation marks were omitted.'],
    ['指法、装饰音或其他附加记号未完整转写。','Some fingerings, ornaments or other markings were omitted.'],
    ['复杂连音组未转写。','Complex tuplets were omitted.'],
    ['小节中途的拍号或调号变化已移至小节开头。','A mid-measure key or time signature change was moved to the beginning of the measure.'],
    ['存在未记谱的空拍，需校对各声部节奏。','The score has unmarked gaps. Check the rhythm of each voice.'],
    ['和弦文字或数字低音标记未转写。','Chord labels and figured bass were omitted.'],
    ['速度、文字、踏板或其他演奏指示未完整转写。','Some tempo marks, text, pedal markings or other performance directions were omitted.'],
    ['部分力度记号未转写。','Some dynamic markings were omitted.'],
    ['倚音暂未转写。','Grace notes were omitted.'],
    ['无固定音高的打击乐音符已跳过。','Unpitched percussion notes were skipped.'],
    ['提示音已按普通音符转写。','Cue notes were transcribed as regular notes.'],
    ['不等时值和弦按首音时值处理。','A chord with unequal note durations uses the duration of its first note.'],
    ['和弦附属音的表情及连线请人工核对。','Check expression marks and slurs on the additional notes of chords.'],
    ['和弦缺少首音，已按单音处理。','A chord was missing its first note. The remaining note was treated as a single note.'],
    ['小节末尾的力度标记未附到音符。','A dynamic marking at the end of a measure was left unattached.'],
    ['不同声部时值不齐，已用整小节并行记法，请校对空拍和起始位置。','Voices have different total durations. Full-measure in-accords were used. Check rests and entry points.'],
    ['有小节总时值与拍号不一致，请检查漏音或弱起。','A measure length differs from the time signature. Check for missing notes or a pickup.'],
    ['未能匹配的连奏线已略过。','An unmatched slur was omitted.'],
    ['调号和拍号组合超过行宽，请调大每行方数。','The combined key and time signatures exceed the line width. Increase the cells per line.'],
    ['所选谱表有小节缺少可转写内容，已跳过，请与原谱核对。','A measure on this staff had no content that could be transcribed and was skipped. Check the original.'],
    ['个别符号组合超过行宽，为保持完整未拆分。','A group of symbols exceeds the line width and was kept together.'],

    // Optical music recognition.
    ['请检查拍号。','Check the time signature.'],
    ['请检查调号。','Check the key signature.'],
    ['仅支持高音谱号和低音谱号。','Only treble and bass clefs are supported.'],
    ['请提供清晰的五线谱图片。','Choose a clear image of a music staff.'],
    ['图片尺寸过大，请裁剪到单行或几行五线谱后重试。','The image is too large. Crop it to one or a few staves and try again.'],
    ['没有可转换的音符。','There are no notes to convert.'],
    ['请检查音高和音符时值。','Check the pitches and note values.'],
    ['检测到密集谱线，但未能可靠读出音符。请近拍单独的声部，或导入校对过的 MusicXML。','Dense staves detected, but no notes could be read reliably. Take a closer photo of one part or import verified MusicXML.'],
    ['没有找到五条等距谱线。请裁去大块空白、摆正图片，并保证线间距至少 6 像素。','No staff with five evenly spaced lines was found. Crop the margins, straighten the image and leave at least 6 pixels between staff lines.'],
    ['当前使用基础识谱，支持单旋律的全、二分和四分音符。要读八分音符，请开启进阶识谱后重新识别。','Basic scan reads whole, half and quarter notes in one melody. For eighth notes, turn on Advanced scan and rescan.'],
    ['进阶识谱尝试读取独立符尾、符梁、附点与同一时值的和弦。请核对音高和时值。','Advanced scan looks for flags, beams, dots and chords of equal length. Check the pitches and durations.'],
    ['独立符尾、休止符、升降记号、连音、多声部和跨谱表记号可能漏读或误读。复杂谱请导入 MusicXML。','The scan can miss or misread flags, rests, accidentals, ties, slurs, multiple voices and cross-staff symbols. Use MusicXML for complex scores.'],
    ['休止符、升降记号、附点、连音、符尾、和弦和多声部可能被漏读或误读。复杂谱请导入 MusicXML。','The scan can miss or misread rests, accidentals, dots, ties, slurs, flags, chords and multiple voices. Use MusicXML for complex scores.'],
    ['找到谱线，但未识别出清晰的音符。请尝试放大裁剪或导入 MusicXML。','Staff lines were found but no clear notes were detected. Crop more closely or import MusicXML.'],
    ['各行按同一旋律从上到下依次读取。请勿将钢琴双谱表当作单旋律。','Staves are read from top to bottom as one melody. A piano grand staff requires separate parts.'],
    ['谱线间距较小，空心符头容易误识别，请检查时值。','The staff lines are close together. Check the durations of notes with open noteheads.']
  ];
  const toEnglish = new Map(messages);
  const toChinese = new Map(messages.map(([zh,en]) => [en,zh]));
  const meterZh = /^第 ([\d、]+)( 等)? 小节的时值与拍号不符(，请核对分节、弱起或漏识别的音符)?。$/;
  const meterEn = /^The duration in measures? ([\d, ]+?)( and others)? differs from the time signature\.( Check barlines, pickups and missing notes\.)?$/;
  const isMeterWarning = message => meterZh.test(message) || meterEn.test(message);

  function text(message) {
    if (typeof message !== 'string') return message;
    let m;
    if (english()) {
      if ((m = message.match(/^声部 (\d+)$/))) return 'Part ' + m[1];
      if ((m = message.match(/^第 (\d+) 行未识别出音符。$/))) return 'No notes were detected on staff ' + m[1] + '.';
      if ((m = message.match(meterZh))) {
        const ids = m[1].split('、');
        return 'The duration in measure' + (ids.length>1 || m[2] ? 's ' : ' ') +
          ids.join(', ') + (m[2] ? ' and others' : '') + ' differs from the time signature.' +
          (m[3] ? ' Check barlines, pickups and missing notes.' : '');
      }
      return toEnglish.get(message) || message;
    }
    if ((m = message.match(/^Part (\d+)$/))) return '声部 ' + m[1];
    if ((m = message.match(/^No notes were detected on staff (\d+)\.$/))) return '第 ' + m[1] + ' 行未识别出音符。';
    if ((m = message.match(meterEn))) return '第 ' + m[1].replace(/, /g,'、') +
      (m[2] ? ' 等' : '') + ' 小节的时值与拍号不符' + (m[3] ? '，请核对分节、弱起或漏识别的音符' : '') + '。';
    return toChinese.get(message) || message;
  }

  const lengths = Object.freeze({whole:'Whole',half:'Half',quarter:'Quarter',eighth:'Eighth',
    '16th':'Sixteenth','32nd':'Thirty-second','64th':'Sixty-fourth','128th':'One hundred twenty-eighth'});
  const alterations = {'-2':' double flat','-1':' flat',0:'',1:' sharp',2:' double sharp'};
  const articulationNames = {
    staccato:'staccato', staccatissimo:'staccatissimo', 'detached-legato':'detached legato',
    tenuto:'tenuto', accent:'accent', 'strong-accent':'marcato'
  };
  function describe(n) {
    const info = [];
    if (n.chord) info.push('same chord');
    if (n.grace) info.push('grace note');
    if (n.tuplet) info.push(n.tuplet===3 ? 'triplet' : 'group of ' + n.tuplet);
    if (!n.rest) {
      const accidental = n.natural && !n.alter ? ' natural' : (alterations[n.alter ?? 0] ?? ' microtonal');
      info.push(n.step + accidental + ' ' + n.octave);
    }
    const dots = n.dots===1 ? 'dotted ' : n.dots===2 ? 'double-dotted ' : n.dots ? n.dots+' dots, ' : '';
    if (n.fullRest) info.push('full measure rest');
    else info.push(dots + (lengths[n.type]?.toLowerCase() || 'unknown duration') + (n.rest ? ' rest' : ' note'));
    if (n.tieStop) info.push('tied from the previous note');
    if (n.tieStart) info.push('tied to the next note');
    if (n.slurStart) info.push('slur starts');
    if (n.slurStop) info.push('slur ends');
    if (n.dynamic) info.push('dynamic ' + n.dynamic);
    if (n.articulations?.length) {
      for (const a of n.articulations) info.push(articulationNames[a] || a);
    }
    if (n.fermata) info.push('fermata');
    if (n.voice) info.push('voice ' + n.voice);
    if (n.grace || !n.type) info.push('omitted from braille');
    return info.join(', ');
  }

  function dots(cell) {
    if (cell === '\n') return 'new line';
    const bits = cell.charCodeAt(0)-0x2800;
    const numbers = [1,2,3,4,5,6].filter(i => bits & (1 << (i-1)));
    if (!numbers.length) return 'blank cell';
    return (numbers.length===1 ? 'dot ' : 'dots ') + numbers.join(', ');
  }
  return Object.freeze({english, text, isMeterWarning, lengths, describe, dots});
});
