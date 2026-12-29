# 盲人学习者的操作路径与验证

## 手机读屏练习

[从第一个音开始](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=notes&demo=lines&v=0.3.11)。安卓打开系统触摸探索后，重新启动谱点会直接进入逐音练习。点“返回整小节”可浏览整个小节。

[打开三行示例](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=1&demo=lines&v=0.3.11)。Android 用 TalkBack，iPhone 用 Safari 和 VoiceOver。向右轻扫找按钮，双击选择。应用语音保持关闭即可。

1. 在逐音练习页首找到“直接读谱”，双击后会报当前音的位置。向右轻扫一次到“下一音”。双击听第 2 音，再双击听第 3 音。换小节时会补报位置，选“当前位置”可重听。如果打开的是整小节或完整版，先选“从当前音练习”。
2. 展开“本小节盲文点位”，用“下一方”“上一方”核对点号。“返回当前音”回到原音。点位从本小节开头算，可能含调号、拍号或合并休止，不能按一音一方对应。
3. 在“三行示例”里练习书签。选“打开跳转和书签”，输入 6，选“跳至小节”。前进一音后选“记住此音”。换小节再选“返回标记”，应回到第 3 行第 6 小节第 2 音。书签只在本次练习有效，请在关闭前导出成果。
4. 手机打开“返回整小节”后，轻扫逐个查看音符。双击一个音，从这个音进入练习。超过 8 个音时，选“跳过音符列表，前往翻页按钮”就能直接到“下一小节”。
5. 在简版选“查看或导出盲文”，可继续选“逐方读点”核对整份输出，或保存文件。选“返回读屏简版”，练习位置保持不变。

如果 TalkBack 又报了页面标题，先听完当前音。若焦点停在页首，双击“直接读谱”就能找回当前音。听不清时选“当前位置”，无需再按“下一音”。


[中文试用](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en) · [Guide](guide.en.md)

## 只用读屏软件读一小节

[读屏简版 · 直接打开三行练习](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=1&demo=lines&v=0.3.11)。练习包含 3 行、6 小节。网页不会自动启动语音。打开系统读屏后，选择“直接读谱”，或者用标题导航找到第 1 行第 1 小节。

- **电脑**　用下箭头逐项读音符。从位置标题按一次 Tab，再按回车换到下一小节。每次换页后，焦点都会回到新标题。
- **手机**　向右轻扫逐个听音符，找到“下一小节”后双击。若漏听提示，用读屏的标题导航重新找位置。
- **导入**　选择“导入乐谱”。遇到错误可就近选“重新选择文件”，也可选“继续使用上一份乐谱”回到刚才的小节。
- **返回**　选择“返回完整版”继续校对、选择声部或导出。切到简版会关闭网页自动语音。读屏可继续工作。

简版的每一页对应一个可读小节。图片识别可能漏行、漏音或把小节线认错。MusicXML 显示声部、谱表和小节号，若原谱另有编号也会标出。请按原谱核对。

## 找到第 6 小节的第二个音，再从别处回来

1. 在三行练习里打开“跳转和书签”，或按 Alt + Shift + J。输入 6，按回车。应听到第 3 行、第 6 小节。导入 MusicXML 后按文件中的小节顺序输入，原谱编号另行提示。遇到空小节或无效输入，位置保持不变，按 Tab 可以重填。
2. 选择“逐音练习”。按一次 Tab 到“下一音”，再按一次回车。应听到本小节第 2 音，共 3 音，B 4，二分音符。焦点留在按钮上，可连续按回车。手机上可以连续双击同一个按钮。
3. 在“跳转和书签”里确认当前位置，选择“记住此音”。用“上一音”和“下一音”选定音符。只用读屏光标浏览列表时，选中的音不会改变。
4. 跳到第 1 小节，再选“返回标记”。应回到刚才的 B 4。简版和完整版共用一个临时书签，重新加载页面或换谱后清除。

漏听一个音时，选“当前位置”。想听完整小节时，选“重读本小节”，可用读屏的文本阅读命令逐段回看。按 Alt + Shift + L 可从按钮回到标题。

## 独立完成一次读谱练习（完整版）

选择“三行示例”，焦点会移到第一行的位置标题。按一次 Tab 找到“下一行”，按两次回车应到第 3 行第 5 小节。练习包含 3 行、6 小节，每行 7 个音符。重新载入三行示例，在第一音选择“记住此音”，输入小节编号 6 并按“跳至小节”。此时应在第三行。按“返回标记”应听到第一行、第一小节和第一音。

有系统读屏时保留默认设置，用户主动点读才启用应用语音。希望移动到音符时自动听到说明的人，可以开启“自动语音播报”。此设置随会话结束而关闭。语速偏好保存在设备上。连读采用逐段结束回调，避免长谱一次性朗读被截断。切换谱表、重新载入、按停止或 Esc 均中断旧播放。切到后台时暂停连续阅读。应用不会打开麦克风。

## 不靠网页语音练习

选择第一个按钮“直接读谱”。在多行示例里，“下一行”会报告行号、检测到的总行数、行首小节、音高和时值。遇到空行会提示跳过的位置。识谱会漏行，这些数字只代表识别结果。导入 MusicXML 后会显示声部、谱表和小节，不猜测原书的分页或行号。

如果错过提示，选择“当前位置”，或在读谱按钮上按 Alt + Shift + L。选择“打开文字谱”后焦点落在当前小节的标题上。在 NVDA 浏览模式下，用 H 找下一个标题，用向下方向键读正文。浏览文字谱不会改变原来的练习位置。按 Tab 找到“返回读谱”。没有可用的网页语音时，连读也会转到文字谱。

## 设计参考

| 使用场景 | 参考资料 | 谱点中的选择 |
| --- | --- | --- |
| 分层导航 | [TalkBack 朗读控件](https://support.google.com/accessibility/android/answer/6007066?hl=zh-hans)、[VoiceOver 转子](https://support.apple.com/en-ca/111796) | 保留标准网页标题和原生按钮。按行、小节、音符或盲文方格移动，文字稿按谱行和小节设置标题。 |
| 导入后获知结果 | [W3C ARIA22](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22.html) | 载入后焦点移到位置标题。连续切行时保留按钮焦点。导入失败时解释原因并暂停旧结果导出。 |
| 拍摄与听读 | [Google Lookout](https://support.google.com/accessibility/android/answer/9031274) | 系统相机拍摄后，提示模糊、低对比度或谱线接近边缘。当前不提供实时取景指导。可调应用语速。 |
| 练习与复核 | [DAISY 音乐盲文项目](https://daisy.org/activities/projects/music-braille/) | 分声部阅读 MusicXML，按小节选片段。分开显示音名与点位，并提供 BRF 导出。 |

## 验证边界

[0.3.1 安装包验证](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52121763990)使用发布页的文件并校验摘要。Android 15 模拟器安装后进入盲人模式，在无障碍树中找到进阶示例的 4 个八分音符、2 小节、10 个音符，再切到三行练习，逐行走到第 3 行第 5 小节，并找到“从头连读”。Windows 测试启动 WebView2 并转换一个测试音符。两项测试都没有验证真实语音或摄像头。

自动化检查覆盖三行示例、朗读队列、停止和重入、Android 回调以及没有离线语音时的文字回退。原生检查使用 Windows WebView2 和 Android 模拟器的无障碍树。仍需要使用 TalkBack、VoiceOver、NVDA、点显器和刻印设备的学习者逐项验证。

如果遇到困难，请告诉我们设备、读屏名称、所在按钮、原本希望听到什么和实际听到什么。可以只用示例复现，反馈不需要真实姓名、医疗信息或私人乐谱。

## 读屏回归测试

### 0.3.11 手机读屏

- [中文“直接读谱”快捷入口](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52538275630)在启用 TalkBack 的安卓版中双击页首“直接读谱”，把焦点移到当前音。随后一次右滑到“下一音”，不必读完工具栏。
- [TalkBack 触摸探索和英文朗读记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52536647536)使用 Android 15 模拟器和 Google 开源 TalkBack。用正式签名的 APK 从 0.3.10 升级。触摸“下一音”不换音，在按钮外双击两次，依次收到 A4 和 G4 的四分音符提示。右滑至“上一音”后仍在第 3 音。
- [中文 TalkBack 朗读记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52537850362)与[英文右滑检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52537359267)都用发布包从页首右滑进入。同一小节内包含音序、总音数、音名和时值。首次切音时焦点可能短暂回到页面标题，切换小节时标题也可能重复。验证的是送给语音引擎的文字，未试听实际发音。
- [Android 15 正式包](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52535281545)在两种系统镜像中通过覆盖安装、逐音前进两次、跨小节和返回完整版的无障碍树检查。
- [VoiceOver 朗读记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52537539830/job/162546569731)使用 macOS VoiceOver 和 390 像素宽的 WebKit 窗口。英文三行示例首次报第 1 行、第 1 小节和 E4。连续激活“下一音”后，依次报第 2 音 A4、第 3 音 G4，均为四分音符，无需把焦点移回按钮。
- [Chromium](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52534587732/job/162536452176) 和 [WebKit](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52534587732/job/162536452466) 在 320、390 和 430 像素宽度下检查了触控、重听、点位、跳转和返回书签。大字排版检查覆盖中文、英语、法语、日语、韩语和俄语。

仍需在 Android 手机和 iPhone 上试听中文发音、检查快速手势和点显器。浏览器触摸模拟不能验证系统读屏手势，Mac 上的 VoiceOver 记录也不能代表 iPhone 上的实际体验。

### 早期测试

- [r5 逐音练习和书签检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52493476821)用 Windows NVDA 的朗读记录检查连续按回车、重听当前位置和重读小节。另用 Chromium 验证同音序号、32 个音的长小节、空小节、无效输入、书签与六种界面语言。触控测试使用模拟事件，尚需 VoiceOver 和 TalkBack 真机试用。
- [r4 之前的检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52489183626)在第 3 行第 6 小节重新定位。旧标题提供的是行首第 5 小节，当前小节在补充描述里。进入最后一小节时还听到了“不可用”。
- [r4 键盘、触控和 NVDA 检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52490292759)检查标题本身是否含第 6 小节，来回翻页能否读出时值，导入损坏文件后能否恢复位置，以及连续同音在核对列表中能否按序号区分。触控测试使用浏览器模拟触摸，未覆盖手机读屏的实际手势和语音。

- [原版测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52485227512)在空白浏览器配置下逐次按 Tab。选完三行示例再到“下一行”，普通布局需要 28 次，盲人模式需要 15 次。
- [r3 测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52486020621)包括 Windows 上的 NVDA 和 Chromium 测试，以及没有网页语音时两种布局的键盘测试。测试记录的是读屏软件给出的文字，无法评估扬声器发音或替代真实使用者的体验。
- 参考 [SM Music Reader](https://saomaicenter.org/en/smsoft/sm-music-reader/user-guide-for-android) 的逐音操作、[Talking Scores](https://www.talkingscores.org/change-log) 的标题结构和 [IBOS MusicXML Reader](https://ibos.dk/engelsk-side/ibos-musicxml-reader/) 的键盘读谱。

## For testers

[Simple reader · Three-line demo](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&reader=1&demo=lines&v=0.3.11). Select **Read score**, then use your screen reader to move through the notes. From the heading, Tab to **Next bar** and press Enter. The next heading carries the current bar number. **Back to full view** keeps your place.

For a short rhythm check, select **Advanced demo**. The summary should say four eighth notes, two bars and ten notes. The first two eighth notes share a beam. Notes 8 and 9 in the full exercise have separate flags. Use **Next bar** to reach the second bar, then check those two durations with your screen reader.

Choose **Three-line demo**, then press Tab once to reach **Next line**. Press Enter twice. Verify line 3 and bar 5. Use **Open text score** and heading navigation to read bar 6. Reload the demo. Mark the first note. Jump to bar six and verify that line three is announced. Return to your mark. Test pause, resume, speech rate and the complete transcript. Check the first braille cell using **Explore braille cells**. Leave automatic speech off when using a screen reader. Feedback about missing labels, double announcements or lost focus is especially useful. Please keep private scores and personal details out of public issues.
