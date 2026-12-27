# v0.3.5 · 声部位置与附点二分音符

[上轮测试](orchestral-recovery.md) · [40 页来源与核对方法](symphony-034.md) · [基线运行](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52186408748) · [新版运行](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52188293081)

## 同一页换一个尺寸，行号还对吗？

用马勒第二、第八，布鲁克纳第八，贝多芬第九及柏辽兹《幻想交响曲》的同一批历史印刷谱，逐页比较长边 2700 和 1536 像素的渲染。另保留一页空白对照。基线是 [v0.3.4 后的开发版](https://github.com/RongyaoLee/ScoreBraille/commit/b46cf8881b679ed5bbbbc140340518a0ff7629ea)。

| 40 页非空谱 | 基线 | v0.3.5 |
| --- | ---: | ---: |
| 两个尺寸逐行对应的页数 | 24 | 36 |
| 已配对谱行出现行号偏移的页数 | 14 | 1 |
| 两个尺寸配对成功的谱行 | 871 | 941 |
| 抽查 193 个参考位置，2700 像素命中 / 额外输出 | 190 / 1 | 191 / 2 |
| 同一批参考位置，1536 像素命中 / 额外输出 | 183 / 3 | 192 / 1 |

新算法对照谱表中间及两侧的线距、斜度和线间留白。局部弯曲时，在多列寻找完整的五线组合。有明确谱线但没有读出音符时保留空位，避免后面所有乐器提前一行。例如马勒第八第 212 页的低清图定位到 38 行，其中只有 15 行读出候选音符。请核对原谱中的缩编、休止、换谱号和乐器顺序。

贝多芬第九第 49 页仍有行号偏移。布鲁克纳第八第 124、129、133 页行数相同但位置未全部匹配。高分辨率抽查的额外输出增加了 1 个。两种尺寸可能同时漏检，抽查参照也使用了线条投影，部分样本参与开发。以上只量化谱表位置的一致性，无法证明乐器、音高、时值或盲文正确。

## 附点二分音符

[贝多芬第九终乐章第 208–209 小节样图](https://commons.wikimedia.org/wiki/File:Grove_Schrekensfanfare_2.png)沿用上次 1000 × 596 输入、3/4 拍、一个降号、进阶自动，上下行分别按高、低音谱号检查。常规的 41 个候选未改变。此前漏读的 10 个附点二分音符在独立的长音稿中全部检出，位置、音高与时值相符。这是一处参与调试的样本。常规稿中仍只有 29 个音符通过原有位置、音高和时值联合核对。两份读谱未自动合成多声部时间轴。

`node scripts/eval-dotted-half.cjs --check` 在自动增强前测试进阶识谱，按位置、音名、八度、时值、附点和谱行逐一配对。56 张合成正例中，336 个标注检出 320 个（95.24%），漏 16 个，多报 0 个，52 张完全匹配。224 张分别缺少附点、符干、符头或改用实心符头的对照和 360 张单声部八分音符练习均未误报额外长音声部。该项只统计独立的附点长音。没有可切换的结果时仍可能有漏读。

## 合成密集谱与回归测试

`node scripts/eval-orchestra.cjs` 的 24 张图共 690 行、5050 个符头。两版都对齐 690 行。位置、音高与时值等联合命中从 4450 增至 4464，未配对输出（含读错）从 281 减至 277，F1 从 90.99% 升到 91.19%。线距仅 4 像素的组仍有 244 个未配对输出。建议优先提供清晰分谱或已校对的 MusicXML。

`node --test tests/*.test.cjs` 覆盖空行占位、四条线干扰、按声部选行、长音稿的修改记录和导出。实际操作见[试用指南](start.md)。

## English summary

On 40 symphonic pages rendered at two sizes, full row agreement improved from 24 to 36 pages. Pages with shifts among matched rows fell from 14 to 1. Three more pages have unmatched positions. Agreement does not verify instrumentation or note accuracy. Extra detections on the seven-page high-resolution check increased from one to two.

On one Beethoven development excerpt, the separate reading recovered all ten previously missed dotted half notes. It does not reconstruct original voice timing. The synthetic test recovered 320 of 336 dotted heads with no extra sustain parts on 584 negative pages. The separate dense exercise suite scored 91.19% F1. Please proofread all output.
