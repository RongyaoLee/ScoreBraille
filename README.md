# 谱点 · ScoreBraille

## 手机读屏练习

[下载 Android 正式版 0.3.11](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-release.apk) · [用浏览器直接逐音练习](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=notes&demo=lines&v=0.3.11)

开启 TalkBack 触摸探索后再启动安卓版，会直接进入逐音练习。选择“返回整小节”，双击任一音就能从那里开始。想保存盲文，选择“查看或导出盲文”，完成后用“返回读屏简版”回到原音。

[打开三行示例](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=1&demo=lines&v=0.3.11)。Android 用 TalkBack，iPhone 用 Safari 和 VoiceOver。向右轻扫找按钮，双击选择。应用语音保持关闭即可。

1. 在逐音练习页首找到“直接读谱”，双击后会报当前音的位置。向右轻扫一次到“下一音”。双击听第 2 音，再双击听第 3 音。换小节时会补报位置，选“当前位置”可重听。如果打开的是整小节或完整版，先选“从当前音练习”。
2. 展开“本小节盲文点位”，用“下一方”“上一方”核对点号。“返回当前音”回到原音。点位从本小节开头算，可能含调号、拍号或合并休止，不能按一音一方对应。
3. 在“三行示例”里练习书签。选“打开跳转和书签”，输入 6，选“跳至小节”。前进一音后选“记住此音”。换小节再选“返回标记”，应回到第 3 行第 6 小节第 2 音。书签只在本次练习有效，请在关闭前导出成果。


**[读屏简版 · 直接打开三行练习](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&reader=1&demo=lines&v=0.3.11) · [Simple reader · Three-line demo](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&reader=1&demo=lines&v=0.3.11)**

每次只显示一小节。选择“直接读谱”，再用下箭头或向右轻扫逐音读。按 Tab 再按回车到下一小节。“返回完整版”保留乐谱和当前位置，方便继续校对和导出。

**逐音练习**　选“逐音练习”，按 Tab 到“下一音”，反复按回车就能逐音前进。打开“跳转和书签”或按 Alt + Shift + J 可直达小节。[练习从第 6 小节的第二个音离开再回来](docs/start.md)。

**Practice one note at a time**　Tab to Next note and press Enter repeatedly. Choose Jump and bookmark or press Alt + Shift + J to go to a bar. [Try the bookmark exercise](docs/guide.en.md).

**[中文](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.11) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.11) · [Русский](https://rongyaolee.github.io/ScoreBraille/web/?lang=ru&v=0.3.11) · [한국어](https://rongyaolee.github.io/ScoreBraille/web/?lang=ko&v=0.3.11) · [日本語](https://rongyaolee.github.io/ScoreBraille/web/?lang=ja&v=0.3.11) · [Français](https://rongyaolee.github.io/ScoreBraille/web/?lang=fr&v=0.3.11)**

[中文指南](docs/start.md) · [English guide](docs/guide.en.md) · [Два такта](docs/guide.ru.md) · [두 마디 읽기](docs/guide.ko.md) · [2小節を読む](docs/guide.ja.md) · [Lire deux mesures](docs/guide.fr.md)

为盲人音乐学习者设计，所有功能完全免费。把五线谱图片或 MusicXML 转成可以听读、校对和导出的音乐盲文草稿。应用在本机处理乐谱，无需登录。页面顶部可开启**盲人模式**。

**[网页版 0.3.11 · 用读屏软件读谱](docs/accessibility.md)** 选择首个按钮“直接读谱”，或选择“三行示例”后按一次 Tab 到“下一行”。按两次回车到第 3 行第 5 小节。用 Alt + Shift + L 找回位置。“打开文字谱”支持按标题逐小节浏览。设备没有可用的网页朗读语音也可以练习。

**[Start with a screen reader](docs/guide.en.md)** Choose **Read score** or **Three-line demo**. After loading the three lines, press Tab once, then Enter twice to reach line 3, bar 5. Use **Where am I?** to check your place or **Open text score** to browse bar headings.

**[网页版 0.3.9-r2 · 逐小节校对](docs/start.md)** 按 Alt + Shift + M，拿教学盲谱逐方核对音高与八度、节奏和临时记号。勾选后可跳到下一个未完成的小节。记录只在本页有效。 [Check each bar against an embossed teaching copy](docs/guide.en.md). Use Alt + Shift + M to compare cells, mark each check and find the next unfinished bar. Listening is an aid to manual review.

**[网页版 0.3.9-r1 · 细笔画与密集总谱 / Web reader update](docs/reader-039-r1.md)** 改进了小谱距下的空心符头、附点和双符梁复查。补读结果仍需逐音核对。The updated web reader checks hollow heads, dots and double beams at small staff spacings. Review flagged notes and missing staves before practice.

**[v0.3.9 密集总谱补读与测试 / Orchestral scans](docs/reader-039.md)** 选择「自动选择」和「进阶识谱」，复查没有读出音符的谱行。补回一个音也会标为待核对。用 Alt + Shift + N 听取下一处疑点。空行可能是休止，也可能是漏读。The reader checks empty staves and flags partial readings. Check the part and bars before practice.

**[六种语言与试用说明](docs/reader-update-3.md)** 用页面顶部的语言菜单切换六种语言。朗读使用设备上的同语种离线语音。界面语言不会改变盲文编码。Switching the language preserves the current note, edits and braille. Install a matching offline voice for speech.

**[Windows v0.3.11](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-win-x64.zip) · [Offline web v0.3.11](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-web.zip) · [Android v0.3.11](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-release.apk)**

如页尾仍显示旧版，请先导出正在校对的内容，再刷新，确认页尾为 0.3.11。If an older version appears, export any edits before reloading the page. Version 0.3.11 is available in six languages on Android, Windows and the web. The Android APK uses the existing release certificate.

**[网页识谱修订 2 · Reader update 2](docs/reader-update-2.md)** 选择“自动选择”和“进阶识谱”，可对密集总谱中原先未读出音符的行局部补读。补回的音符均需核对，小节可能不完整。In Auto with Advanced scan, the reader retries empty positions on dense scores. Check each flagged note and verify the bar numbers before practice or embossing.

**[网页识谱修订 1 · Reader update 1](docs/reader-update-1.md)** 在网页用 Alt + Shift + N 跳至待核对音符，Alt + Shift + P 打开打印排版。On the web, use Alt + Shift + N to check flagged notes or Alt + Shift + P for binding.

**[打印与装订](docs/start.md#打印与装订)** 支持单独试压首页、分页 BRF、盲文页码和单双面装订边。普通打印机只能印平面 A4 校样，摸读需要盲文压印机。

Free, open-source music braille for blind music learners. No account, paid features or score uploads required. The interface and spoken prompts support Chinese, English, Russian, Korean, Japanese and French. Offline music braille for Android, Windows and the web. Read music by note, bar or braille cell. Export Unicode braille, BRF and MusicXML.

[下载最新正式版](https://github.com/RongyaoLee/ScoreBraille/releases/latest) · [读屏使用指南](docs/start.md) · [反馈需求](https://github.com/RongyaoLee/ScoreBraille/issues/new/choose) · [参与试用](docs/community.md)

[v0.3.7 打印与装订、弱连梁复核 / Embossing and beam checks](docs/recognition-037.md) · [v0.3.6 倾斜符干和起音组 / Tilt and onset groups](docs/recognition-036.md) · [v0.3.5 声部对齐与附点长音 / Staff order and dotted sustains](docs/recognition-035.md) · [密集总谱复测 / Dense score results](docs/orchestral-recovery.md) · [5 部交响曲 40 页压力测试](docs/symphony-034.md) · [交响曲、进行曲与练习曲实测](docs/recognition-034.md) · [倾斜、分行与节奏对比](docs/recognition-033.md) · [八分音符评测](docs/eighth.md) · [历史印刷谱测试](docs/benchmarks.md) · [多行识别测试](docs/multiline.md)

## 练习钢琴和总谱中的一条声部

打开“附点长音示例”，先听三个四分音符。进入听读区，选“切换到附点长音”，应听到两个同时起音的附点二分音符。用“下一音”逐个核对，选“朗读本组”能一次听完同组的音。选“返回常规读谱”可回到原位置。

Try **Dotted sustain demo** and **Review dotted sustains**. Each reading is exported separately. Check the original timing before practice.

打开“双谱表示例”。按“下一行”会从原图第 1 行跳到第 3 行。把“图片读谱方式”换成“双谱表 · 只读下行”，检查低音谱号，按“重新识别”，即可听第 2 和第 4 行。总谱也可按每组固定行数只取其中一行。漏行、缩编、声部交叉和休止小节会影响结果，请先对照原谱。未核对的自动转写不能直接用于考试或演出。

In Auto mode, use **Next flagged note** to hear where readings differ, or **Next flagged bar** to review a passage. Paired staff and fixed staff modes export just the selected lines. Check the staff order and clef first. Use verified MusicXML when the layout changes.

## 先试两小节

打开应用会先绘制一段原创练习，再识别这张图。正确结果是 2 小节、7 个音符。打开“盲人模式”，选择“跳至听读”，按“下一小节”会定位到 B4 四分音符。展开“逐方读点”可核对每一方的行列和凸点。无需先上传自己的乐谱。

| 平台 | 使用方法 |
| --- | --- |
| Android | [ScoreBraille-release.apk](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-release.apk) · v0.3.11 沿用原签名，可从 v0.3.7 或 v0.3.10 正式版覆盖升级。更新前请导出成果。早期 debug 测试包签名不同，不能直接覆盖。建议更新系统 WebView 并安装离线中文语音。 |
| Windows 10/11 x64 | 解压 [ScoreBraille-win-x64.zip](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-win-x64.zip)，保留目录结构，运行 ScoreBraille.exe。 |
| 浏览器、macOS、Linux | 解压 [ScoreBraille-web.zip](https://github.com/RongyaoLee/ScoreBraille/releases/download/v0.3.11/ScoreBraille-web.zip) 打开 index.html。HTTPS 部署后支持离线缓存。 |
| 命令行 | 使用下文的 Python 工具处理文件。需另装 Node.js，扫描件识谱还需要 Audiveris。 |

## 多行练习与无障碍

用“三行示例”试读 6 小节，点“从头连读”，或“跳至谱行”直接去第 3 行。支持暂停、继续和从当前音连读。可调语速，可用“定位和练习”暂记一个音符并返回。系统读屏提示默认启用，应用内自动语音可单独开启。导入 MusicXML 可选择小节区间。拍照后可自动调整对比度、阴影与清晰度，同时保留原图用于重试。拍照识谱面向顺序排列的单旋律。

[训练与留出测试](docs/model.md) · [三行识谱评测](docs/multiline.md) · [单行回归检查](docs/quality.md) · [公版历史扫描谱](docs/benchmarks.md) · [无障碍设计与测试](docs/accessibility.md)

## 适用范围

- **图片识谱**。内置轻量 OMR 对灰度图进行局部二值化、倾斜校正、五线定位和符头匹配。适合清晰、谱线近乎水平的单声部印刷谱。可逐行校正倾斜。选择谱号、拍号和调号，点击重新识别。部分高音谱表的降号及部分拍号会显示建议，确认后才生效。自动识别全音符、二分和四分音符，默认无升降号。导入图片默认开启进阶识谱，会尝试识别独立符尾和连梁的八分音符、双梁十六分音符、附点、复附点和同一时值的和弦。拍号、调号、独立符尾、休止符、装饰音及多声部识别不可靠，请逐音校对或改用已核对的 MusicXML。
- **校对**。从图片识别后可以修改音高、升降、时值和小节，手动补音、休止或删除误识别结果。支持撤销，校对后可导出 MusicXML。进阶示例中有 2 个单独的八分音符和 2 个连梁的八分音符，另有附点和和弦，用试听音高校对单音。原图始终保持原样。
- **MusicXML**。直接读取 UTF-8 score-partwise XML 和 MXL，可选择声部与谱表。浏览器解压 MXL 需要支持 deflate-raw 的 DecompressionStream。Android 旧版 WebView 推荐导入未压缩文件。
- **音乐盲文**。根据音高、八度、时值、拍号、调号、休止等信息转写。支持部分和弦、整小节复调和连线。输出 Unicode 与北美六点 BRF，行宽可选。尚未覆盖复杂跨谱表对位、歌词和所有演奏法，输出不能直接作为出版或考试定稿。
- **无障碍**。盲人模式把听读放到最前，支持跳转链接、键盘、状态播报、逐音和逐小节定位、逐方读点、导出中文音名。大字、高对比度、中英文离线朗读均可选。尚需真实读屏用户和盲文校对员试用。

应用只记录显示、语言和语速偏好，乐谱和反馈不会由应用自动上传。关闭页面前请导出。点击外部链接会离开应用，GitHub Issues 中的内容公开可见。欢迎通过[需求交流指引](docs/community.md)参与。

## 开发与验证

使用 Node.js 22 及 Python 3.9+，网页核心无 npm 依赖。进入仓库根目录执行以下命令。

```sh
node --test tests/*.test.cjs
python scripts/pack.py
python -m http.server 8080 --bind 127.0.0.1 --directory web
```

本地访问 http://127.0.0.1:8080/ 。[Android 构建与签名](android/README.md)和 [Windows 构建说明](desktop/README.md)列出了原生依赖。主分支的应用变更会触发 GitHub Actions。通过测试和打包后，使用离线密钥签署 Android 安装包，再验证和发布。带有预发布后缀的版本才会标为预发布。

### 命令行与复杂扫描件

```sh
python scripts/convert.py score.mxl --list-parts
python scripts/convert.py score.mxl --part 1 --staff 1 --width 32 -o out
python scripts/convert.py scan.pdf --audiveris /path/to/audiveris -o out
```

Windows 可按 Alt+A 打开高级识谱，调用另行安装的 Audiveris 处理 PDF 或图片并将结果导入谱点。命令行声部和谱表均从 1 开始。命令行可以调用独立安装的 [Audiveris](https://github.com/Audiveris/audiveris) 识别 PDF 和图片。按其[命令行文档](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/)导出 MusicXML 后再转写。对于复杂谱，建议先在 Audiveris 中人工校对。APK 和网页没有打包 Audiveris，也不直接导入 PDF。

## 参考与许可证

音乐盲文规则参考世界盲人联盟的 [New International Manual of Braille Music Notation](https://www.rnib.org.uk/documents/497/New_International_Manual.pdf)，乐谱容器参考 [W3C MusicXML 4.0](https://www.w3.org/2021/06/musicxml40/)。本项目为独立实现，尚未经过专业机构认证。

项目源码采用 [MIT 许可证](LICENSE)。Windows 安装包中 WebView2 SDK 组件按随附的 Microsoft 许可分发。可选外部程序 Audiveris 按其自身许可单独安装。
