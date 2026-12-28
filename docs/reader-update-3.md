# 谱点 v0.3.8 · 六种语言与密集总谱

[中文](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.8) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.8) · [Русский](https://rongyaolee.github.io/ScoreBraille/web/?lang=ru&v=0.3.8) · [한국어](https://rongyaolee.github.io/ScoreBraille/web/?lang=ko&v=0.3.8) · [日本語](https://rongyaolee.github.io/ScoreBraille/web/?lang=ja&v=0.3.8) · [Français](https://rongyaolee.github.io/ScoreBraille/web/?lang=fr&v=0.3.8)

在三行示例中切换到第二小节。切换语言应保留当前音和盲文。读屏用户可直接阅读“查看全部音名与时值”，也可安装对应的离线语音。语言只影响操作与提示，不能替代对当地音乐盲文规范的人工校对。

## 小谱距补读

较小的音符可能只被两次复读识别。本版在原图仍能看到符头、符干，且主读附近没有冲突时才保留这类候选。三种大小的读数统一按主读的小节线计算小节。原有的局部补读警告保留在音名文本中。

将[上次版本](reader-update-2.md)与[本轮小谱距对照](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52220024218)比较，两轮均以网页修订 1 为基线。使用 384 张谱距为 4 像素的七行合成图。这批图用于调试，不能当作独立真实世界评估。

| 相对修订 1 的新候选 | 修订 2 | v0.3.8 |
| --- | ---: | ---: |
| 新候选数 | 682 | 701 |
| 匹配位置、谱行、音名、八度、时值类型和附点 | 637 | 656 |
| 未匹配 | 45 | 45 |
| 空白、休止符形状和小节线对照行新增假音 | 0 | 0 |

马勒第八交响曲 PDF 第 212 页长边 1536 像素时，原先仅第 8 行有部分补读，第 15 行也恢复了两个候选音。两行的四个候选音均能在其他尺寸的读数中找到对应音。此处统计的是相对修订 1 的补读，不含原先已读到的其他行。仍有大批空行未能读出，不能凭跨尺寸一致推断音符正确。请对照清晰的分谱，或导入已经过校对的 MusicXML。

## English

Use the language menu for labels, screen-reader text and local speech. The two-bar sample requires no account or score upload. With Auto and Advanced scan enabled, the smallest staves can now recover candidates corroborated by both secondary passes. In 384 generated low-resolution pages, 19 more candidates matched the labels, with no increase in unmatched candidates. These figures are specific to this regression set. Dense scans can still omit notes and entire staves. Always check partial readings and measure numbers against a verified part.
