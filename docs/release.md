[在线使用](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.7) · [Try in English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.7)

**谱点 v0.3.7** 面向盲人音乐学习者，全功能免费，乐谱在本机处理。

- 在“音乐盲文”下展开“打印与装订”。先导出首页试压 BRF，摸读页码并检查打孔位置，合适后再导出全本。可调方数、行数、装订边、隔行留空和双面内侧留白。A4 PDF 是目视校样。纸面凸点需要盲文压印机。
- 改善模糊照片中十六分音符被读成八分音符的问题。固定 360 页合成测试的八分误报从 4 个降至 0 个。另取 2,160 页未用于调参的合成图，误报从 66 个降至 32 个，两版均匹配 6,437 / 6,912 个八分音符。真实照片仍可能多读或漏读。
- 密集总谱中，纠偏后才出现的部分音符会提示“可能多读了这个音”。使用“下一处待核对”可以逐音听读。马勒第八三页中，上一版有两个未确认的新增音没有提示，现已标出。保留这些音供人工核对。
- 附点长音可以切换到独立校对稿，不能据此还原完整声部时间轴。视唱、备考和演奏前建议请老师或熟悉音乐盲文的读者复核。

**ScoreBraille v0.3.7** is free for blind music learners. Processing stays on your device.

- Open **Printing and binding**. Try the first page on a braille embosser before making a full copy. Adjustable cells, lines, spacing, braille page numbers and mirrored inner margins. The A4 PDF is a flat visual proof only.
- Faint double beams are less likely to be read as single beams. On 2,160 held-out synthetic pages false eighths fell from 66 to 32. Both versions matched 6,437 of 6,912 labeled eighths. Real photographs may behave differently.
- Use **Next flagged note** to review possible extras on dense pages. Two previously unflagged candidates on Mahler's Eighth now have a warning. The notes have been kept for review.
- The separate dotted sustain reading does not recover full polyphonic timing. Proofread the braille before relying on it.

## 安装 / Installation

- Android 6+ · 下载 **ScoreBraille-release.apk**。保留原正式证书，可从 v0.3.4 正式版覆盖升级。请先备份已导出成果。早期 debug 测试版签名不同。Install the signed APK over the previous production release. Older debug builds have a different certificate.
- Windows 10 / 11 x64 · ScoreBraille-win-x64.zip — 完整解压后运行未做商业代码签名的 ScoreBraille.exe。Extract the full folder and open the unsigned executable.
- macOS / Linux / web · ScoreBraille-web.zip — 解压后打开 index.html。Extract and open index.html.
- SHA256SUMS.txt · 文件校验 / Checksums

[复杂乐谱测试结果](https://github.com/RongyaoLee/ScoreBraille/blob/main/docs/recognition-037.md) · [中文指南](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.7/docs/start.md) · [English guide](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.7/docs/guide.en.md) · [反馈 / Feedback](https://github.com/RongyaoLee/ScoreBraille/issues/new/choose)
