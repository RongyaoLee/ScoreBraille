# 谱点 v0.3.9 · 总谱中的空行与单音

[中文](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.9) · [English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.9) · [Русский](https://rongyaolee.github.io/ScoreBraille/web/?lang=ru&v=0.3.9) · [한국어](https://rongyaolee.github.io/ScoreBraille/web/?lang=ko&v=0.3.9) · [日本語](https://rongyaolee.github.io/ScoreBraille/web/?lang=ja&v=0.3.9) · [Français](https://rongyaolee.github.io/ScoreBraille/web/?lang=fr&v=0.3.9)

## 练习时怎样检查

选「图像处理」中的「自动选择」，开启「进阶识谱」。按 Alt + Shift + B 打开盲人模式。先选声部，核对每组的行数与谱号，再按 Alt + Shift + N 逐个听取待核对音符。跨越未读出音符的行时会听到纸面行号。已定位的空行可能是休止，也可能是漏读。补到一个音仍会提示局部补读，不能把它当成完整的小节。

如果能取得原图，建议保留分辨率，或从原始 PDF 单独导出目标分谱。放大已经压缩的截图不能找回丢失的谱面信息。练习、装订或压印之前，优先用校对过的 MusicXML、分谱或教师提供的版本核对。

## 补读边界

- 不改已有音符，不向相邻声部借音，不自动补齐节拍。只在原图有足够五线证据且未读出普通音或长音的行尝试补读。
- 线间距为 3.5 至不足 3.75 像素时，检查四分音符旁的疑似附点，还检查横梁上的两道平行的墨迹。读法可疑时放弃这个候选。
- 线间距为 3.75 至不足 5 像素、至少七行的总谱，常规补读失败后会以更低的二值化阈值重读。仅接纳三次采样均同意、原图有连续符干证据的无附点二分或四分音符。空心符头和实心符头分开检查。新候选全部标为待核对。

## 复测

[合成练习与非音符对照](../tests/subpixel.test.cjs)使用已知的行位置，只验证局部读取。128 行、974 个标注来自独立绘制的练习图，保留 778 个匹配，漏读 196 个，未匹配输出为零。匹配要求位置、音名、八度、时值类型和附点一致，且每个标注只能用一次。测试样本用于开发，不能据此推断整页或真实交响乐总谱准确率。

[马勒第八交响曲试验记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52228278778)使用与[历史印谱检查](../.github/checks/symphony.py)相同的固定版本。按 PDF 页序取 212、213、214 页，在长边 1536 像素的图上与[网页修订 1](reader-038-r1.md)对照，另读 2700 像素整页和 3600 像素重叠分区。

| PDF 页 | 先前无音符的行 | 本次仍无音符的行 | 新增候选 | 至少一份大图中有对应读数 |
| --- | ---: | ---: | ---: | ---: |
| 212 | 21 | 21 | 0 | 0 |
| 213 | 20 | 14 | 10 | 9 |
| 214 | 18 | 17 | 1 | 0 |

11 个新增候选在大图上均可找到接近的位置。9 个在至少一份大图中也匹配音名、八度、变音、时值、附点和和弦标记，其中 5 个在两份中均匹配。2 个只有位置支持。原有音符未丢失。不同渲染共用同一引擎，可能犯相同的错。此组页面参与了调试，未逐音人工标注。

另用 192 张谱距 4 像素的七行合成图作整页对照。两个版本的匹配数都为 4009，未匹配输出都为 920，总标注数 5840。对照行均无假音。64 张单音控制图仅补回 4 个音，全部匹配。严格筛选仍会漏读很多音。

## English

Select Auto and Advanced scan. Choose the part, verify the clef and use Alt + Shift + N to review flagged notes. The second pass requires three consistent readings of the same small staff. A partial staff can contain just one candidate. Empty staves may be silent or unreadable. Verify measures and braille against a reliable part before practice or embossing. Tests on labelled practice images measure a single stage with known staff positions. Agreement across render sizes is not a measure of true note accuracy.
