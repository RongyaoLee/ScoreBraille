# 谱点 v0.3.8 网页修订 1

[中文](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.8-r1) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.8-r1) · [Русский](https://rongyaolee.github.io/ScoreBraille/web/?lang=ru&v=0.3.8-r1) · [한국어](https://rongyaolee.github.io/ScoreBraille/web/?lang=ko&v=0.3.8-r1) · [日本語](https://rongyaolee.github.io/ScoreBraille/web/?lang=ja&v=0.3.8-r1) · [Français](https://rongyaolee.github.io/ScoreBraille/web/?lang=fr&v=0.3.8-r1)

## 听到空行提示时

使用“自动选择”和“进阶识谱”。总谱请先选定声部，核对每组行数、行号和谱号。逐音、逐行或按小节移动时，如果中间有选定但未读出音符的谱行，软件会先报出缺音的纸面行号，再读当前位置。连读时会在跨行处再次提醒。多个空行会报出总数和前六个行号，可在“查看全部音名与时值”中逐行核对。

例如，每组八行，只练第五行时，第 5、13、21 行是连续的三个位置。从第 5 行转到第 13 行无需提示。若第 13 行没读出音符，转到第 21 行就应听到第 13 行缺音。软件无法仅凭图片判断那里是否真的休止，也无法发现所有完全漏掉的五线谱。

按 Alt + Shift + N 检查有候选音的疑点。没有候选音的空行请对照清晰分谱，或导入校对过的 MusicXML。导出音名清单和压印前的排版提示也会列出未读出音符的行。切换到单独的附点长音声部时，不给没有这类长音的行报漏音。

## 复测方法

在[上一版](reader-update-3.md)上，整页扫描有时已确认五线位置，却没有读到音符。此前局部补读只处理后来补上的占位行。现在也复查独立定位吻合、没有普通音符和重叠长音的已知行。必须有原图符头和符干证据。新增的音均标记为待核对，仍不能据此认定整行完整。

[七行故障模拟](../tests/empty-staff.test.cjs)保留整页的行位置，模拟初读和裁剪读取未能给出音符的情形。原图包含一条已有音符的行、另一个声部的长音、三条无音符对照行以及两条要恢复的行。检查真实的五线定位、图像补读、原有声部保护和逐音匹配。这是针对已知故障的测试，不能代表真实乐谱准确率。

[480 张有标注合成图](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52225610677)与 v0.3.8 对照。相同标注只允许匹配一次，要求纸面行号、位置、音名、八度、时值和附点一致。补回 3 个音，3 个均匹配标注，原有读数未丢失。对照行新增候选数为零。样本用于调试，其中 240 张用于复查先前失败的样本。新增数不能代表全谱识别率。

## English

This update applies to the live web app. Keep Auto and Advanced scan on. A gap in the selected part is announced before the destination note. Moving between consecutive entries of one instrument does not produce a warning simply because other instruments appear in between. Missing notes do not establish a rest. Check the original part before practicing or embossing. Downloadable packages remain unchanged.
