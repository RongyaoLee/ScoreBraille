# 谱点 0.3.9-r1 · 小谱距与误报检查

**[中文](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.9-r1) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.9-r1) · [Русский](https://rongyaolee.github.io/ScoreBraille/web/?lang=ru&v=0.3.9-r1) · [한국어](https://rongyaolee.github.io/ScoreBraille/web/?lang=ko&v=0.3.9-r1) · [日本語](https://rongyaolee.github.io/ScoreBraille/web/?lang=ja&v=0.3.9-r1) · [Français](https://rongyaolee.github.io/ScoreBraille/web/?lang=fr&v=0.3.9-r1)**

这是网页版修订。此前发布的 Windows、离线网页压缩包以及 Android v0.3.9 待签名构建内容不变。

## 听读时怎样复核

使用「图像处理」中的「自动选择」，打开「进阶识谱」。若当前图片已手动修改，请先导出，重新识别会清空修改。对总谱选取要听的声部，核对每组行数、谱号和调号。按 Alt + Shift + N 听下一个标记的音。有音符的行仍可能漏掉小节。遇到未读出音符的行，请用分谱、清晰原图或校对过的 MusicXML 核实是否休止。

## 本次改动

- 对线间距约为四像素的局部补读，在原图中检查符头内部是否比四周浅。原图存在清楚的闭合边缘且三种倍率对音高、符干、时值和附点都给出一致判断时，才按新规则保留该二分音符。微弱凹陷本身不足以改判。
- 区分小附点与延伸的笔画，同时检查连接相邻符干的双符梁。附点或符梁有歧义时，优先放弃可疑候选。
- 对至少十二行、谱距在 3.75 至 4.25 像素之间的密集谱面，常规读取和深读都无结果时，以适合细笔画的阈值再试。宽幅总谱若仍然整行丢失，保留原有多音符候选供复核。复用已有投票，不再为此反复缩放图片。补读的音仍全部标记为待核对。

## 复测方式

对照版本为 [v0.3.9](reader-039.md)。[专项复测日志](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52242215236)包含三类结果。

- `GUARD` 用独立生成的二分、四分及各自的附点音符，固定已知行位置。运行 `node scripts/eval-isolated.cjs`，可选参数为旧版 web 目录。在四种线距、若干扫描偏移和笔画粗细下检验符头、音高和时值。每张图重复印十二行以构成密集布局，只对目标行计分。
- `LABELS` 用七行合成图跑整页识别，每页包括空白、休止符状图形和小节线三行对照。运行 `node scripts/eval-staff-recall.cjs 15000 128 --tiny`，再将起始编号替换为 362731 和 875033。
- `VERIFY` 用《马勒第八交响曲》历史印谱的 PDF 页序，取第 204、207、208、211 至 216 页。比较长边 1536 像素的整页，并用 2700 像素的整页、3600 像素的重叠分区检查新增音。所有页面共用同一识别引擎。不同尺寸可以出现相同错误，结果不代表人工标注的准确率。

### 有标注的测试

| 指标 | 0.3.9 | 0.3.9-r1 |
| --- | ---: | ---: |
| 细笔画目标行，2,560 个标注中匹配 | 913 | 1,050 |
| 细笔画目标行，未匹配输出 | 741 | 4 |
| 七行图 384 页，11,676 个标注中匹配 | 7,722 | 7,729 |
| 七行图未匹配输出 | 1,983 | 1,968 |
| 空白、休止符形状和小节线对照行输出 | 0 | 0 |

匹配要求纸面位置、音名、八度、时值类型及附点一致。七行图还检查纸面行号。未匹配包括音高、时值错误和额外候选。每个标注只计一次。上述部分样本用于开发和回归测试，不能直接推断实际总谱的识别率。细笔画测试仍有 1,510 个标注未能匹配。

### 总谱案例

9 页合计 286 行，没有音符的行从 111 行减至 106 行。没有删去原有候选。马勒第八第 208 页和第 211 页各多读到一行，第 213 页多读到两行，第 214 页多读到一行。在一条已有补读结果的行上还新增了一个候选。新增的 6 个候选在至少一种更清晰的读数中都有对应音符。第 211 页有 40 行，仍有 27 行没有音符输出。第 212 页没有改善。已定位的行可能是休止，也可能是真的漏读。

## English

This web revision checks notehead openings, dots and beams at small staff spacings. Turn on Auto and Advanced scan, select a part and press Alt + Shift + N to review flagged notes. Export edits before rescanning. A partial staff may contain just one candidate. On 384 seven-staff synthetic pages, exact label matches improved from 7,722 to 7,729 and unmatched outputs fell from 1,983 to 1,968. The separate thin-stroke test uses known staff positions. These are regression tests. Agreement across render sizes does not establish real score accuracy.
