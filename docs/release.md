[中文在线使用](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.3) · [Open in English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.3)

**谱点 v0.3.3** 为盲人音乐学习者改进了拍照识谱。所有功能免费，无需注册，乐谱在本机处理。

- 各行倾斜角度不同、末行较短或有阴影时，会尝试逐行校正。减少把谱号和拍号当成音符的情况，改进了双梁、独立符尾和附点识别。
- 选择“朗读概况”，听取当前谱号、拍号、调号和可能的建议。对照原谱，确认后按“按建议重新识别”。也可手选 0 到 7 个升号或降号。先确认设置，再逐音校对。重新识别会重置手动修改。
- 在 360 张合成图上，八分音符误报从 57 个降到 4 个，F1 从 94.23% 升至 96.65%。手机照片和盲谱需单独校对。钢琴双手谱及交响乐总谱优先使用校对过的 MusicXML。

ScoreBraille is free for blind music learners. This version improves tilted photos, short final lines, dots and the distinction between eighth and sixteenth notes. Select **Read overview** to hear settings and suggestions. Verify the score before choosing **Rescan with**. You can also set the key signature manually. Rescanning clears edits. Use proofread MusicXML for independent voices. Please proofread all braille.

## 安装与升级 / Installation

- Android · ScoreBraille-release.apk — v0.3.2 正式版可覆盖安装。从 v0.3.1 或更早的测试版升级时，先导出并确认文件保存成功，再卸载旧版、安装新版。Upgrade directly from the signed 0.3.2 release. Export work before uninstalling older debug builds.
- Windows 10 / 11 x64 · ScoreBraille-win-x64.zip — 完整解压后运行 ScoreBraille.exe，程序未做 Windows 代码签名。Extract the entire folder and run the unsigned executable.
- macOS / Linux / web · ScoreBraille-web.zip — 解压后打开 index.html。Extract the archive and open index.html.
- SHA256SUMS.txt · 下载文件校验 / File checksums

[识别评测 / Results and limits](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.3/docs/recognition-033.md) · [中文操作指南](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.3/docs/start.md) · [English guide](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.3/docs/guide.en.md) · [反馈 / Feedback](https://github.com/RongyaoLee/ScoreBraille/issues/new/choose)
