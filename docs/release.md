[中文网页版](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.2) · [English web app](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.2) · [English guide](https://github.com/RongyaoLee/ScoreBraille/blob/main/docs/guide.en.md)

**谱点面向盲人音乐学习者，所有功能免费，无需账号。** 本版统一更新了三个平台的安装包，Android 改用正式发布签名。 导入图片默认开启进阶识谱，支持向上和向下的独立符尾，改善了断裂符干、倾斜符梁和整行漏读的处理。点击“进阶示例”再选“朗读概况”，应读出 4 个八分音符。复杂作品请用校对过的 MusicXML。

ScoreBraille is free for blind music learners. This release includes a release-signed Android APK, a portable Windows build and the offline web app. Advanced scanning now starts automatically for image imports. The scanner checks separate flags in both directions and follows beams across broken stems. Select Advanced demo, then Read overview to hear the count of four eighth notes. For complex music, use proofread MusicXML.

[八分音符评测 / Eighth-note tests](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.1/docs/eighth.md) · [实谱抽查 / Printed pages](https://github.com/RongyaoLee/ScoreBraille/blob/v0.3.1/docs/benchmarks.md)

360 张合成单行谱上，八分音符 F1 从 60.68% 提高到 94.23%，误报由 42 个增至 57 个。模糊和低对比度组的 F1 为 88.36%。These figures describe synthetic single-line exercises. They do not measure the accuracy of phone photos or braille.

- Android — ScoreBraille-release.apk · 从 0.3.1 或更早的测试版升级时，请先导出成果并卸载旧版，再安装此 APK。Export your work and uninstall older debug builds before installing this APK.
- Windows 10 / 11 x64 — ScoreBraille-win-x64.zip · 完整解压后打开 ScoreBraille.exe，程序未做商业代码签名。Unzip the entire folder, then open the unsigned executable.
- macOS / Linux / web — ScoreBraille-web.zip · 解压后打开 index.html。Unzip and open index.html.
- SHA256SUMS.txt · 文件完整性校验 / File checksums.

图片识别仍需校对，尤其是多谱表、临时变音、休止和独立符尾。盲文为试读稿。Please proofread the braille before relying on it.

[分行评测 / Multiline tests](https://github.com/RongyaoLee/ScoreBraille/blob/main/docs/multiline.md) · [中文读屏操作指南](https://github.com/RongyaoLee/ScoreBraille/blob/main/docs/start.md) · [反馈 / Feedback](https://github.com/RongyaoLee/ScoreBraille/issues/new/choose)
