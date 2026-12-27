# 密集总谱复测与听读改进

网页开发版已增加密集谱行重读、开头拍号过滤和连读前的中英文提醒。v0.3.4 的已发布安装包不含本次改动。用来练习时，优先使用经校对的分谱或 MusicXML。

## 五部交响曲

[上一版代码](https://github.com/RongyaoLee/ScoreBraille/commit/002d30b73a7c1e9a1de9de81c1289ad81c5c187f) · [基线测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52136126646) · [第一轮](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52185573542) · [第二轮](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52185971388)

沿用[原样本、扫描版本与位置参照](symphony-034.md)。每次跑完 41 对图像，包含 40 页非空页和 1 页空白对照。零输出也保留。两次渲染的长边分别为 2700 和 1536 像素。

第一轮把原来超过 24 行就停止逐行重读的限制改到 48 行。使用较窄的范围查找深色谱线，避免把相邻的线当成纸张背景。第二轮加入第二种检测宽度，按中线位置去重，保留已读到的密集谱行。只在单行实际检出音符时写入音符，未能读出音符的行可能保留空位。

| 同一批 40 页 | 上一版 | 第一轮 | 第二轮 |
| --- | ---: | ---: | ---: |
| 两个尺寸检出位置与行号全部对应的页数 | 18 | 22 | 24 |
| 某些对应谱行发生行号变化的页数 | 14 | 16 | 14 |
| 两个尺寸能对应的谱行总数 | 613 | 854 | 871 |

两个尺寸都漏掉同一行时，上表仍可能认为它们一致。第二轮仍有 14 页存在行号错位。

### 七页谱线位置抽查

表格按原 PDF 页码记录。每列表示落在参考位置附近的谱行数。参照来自一维图像投影并经人工复查，容差为 0.8 个谱线间距。这些页面参与了开发，定位算法和参考估计都使用线条特征。请勿把下表换算成音符正确率或乐器识别率。

| 抽查页 | 参考位置 | 2700 旧 | 2700 新 | 1536 旧 | 1536 新 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 马勒第八 5 | 29 | 29 | 29 | 29 | 29 |
| 马勒第八 212 | 38 | 30 | 38 | 0 | 34 |
| 马勒第八 214 | 35 | 27 | 34 | 0 | 30 |
| 马勒第二 204 | 26 | 14 | 26 | 14 | 26 |
| 布鲁克纳第八 133 | 22 | 4 | 20 | 10 | 21 |
| 贝多芬第九 268 | 23 | 23 | 23 | 23 | 23 |
| 柏辽兹《幻想交响曲》144 | 20 | 20 | 20 | 20 | 20 |
| 合计 | 193 | 147 | 190 | 96 | 183 |
| 另有未匹配的输出 | — | 0 | 1 | 2 | 3 |

马勒第八第 212 页低清图定位到 34 行，其中只有 15 行读出候选音符。布鲁克纳第八第 133 页两种尺寸各有一个输出未对上参照。整页与分行结果差别大时，即便重读后的行数看起来合理，也会提醒检查声部。新版在 40 页中分别发出 31 次与 33 次提醒，可能包括已补全的页面。

## 贝多芬第九双谱表抽查

使用[与上一轮相同的终乐章第 208–209 小节图](https://commons.wikimedia.org/wiki/File:Grove_Schrekensfanfare_2.png)，1000 × 596，进阶自动，3/4 拍、一个降号，上下分别用高音和低音谱号。两行开头拍号区域的误报从 6 个降到 0。横坐标 170 及以后的 41 个候选在两版的位置、音名、八度、变音、时值、附点和和弦标记都相同。沿用[上次人工核对](symphony-034.md)，60 个印刷符头中，位置、音高和时值全对的仍是 29 个。10 个附点二分音符仍漏读。没有验证多声部归属或起音时刻。

新检查仅用于进阶模式，在识别图上的谱线间距至少为 7 像素时检查首个候选。它比较四个线间的墨迹、左右间隔和伸出谱表的符干。没有固定裁掉左侧，也不会修改用户选定的拍号。中途换拍及其他印刷字体仍需核对。

## 合成总谱逐音测试

用 `node scripts/eval-orchestra.cjs` 生成 24 张有精确标签的合成页。也可以在命令末尾传入旧版 web 目录，对同一组图复测。每页 16、26、35 或 38 行，线距 4 至 6 像素，包含轻微角度差、浓淡变化、空行、二分和四分音符。没有模拟真正的复调、连梁、整组休止或复杂谱头。

按行中心一一配对后，要求横纵误差分别小于 0.75 和 0.6 个谱线间距，且音名、八度、音符类型、附点和和弦标记正确。每个标注最多匹配一次。漏读或读错都会降低召回率，额外输出或读错会降低精确率。

| 统计 | 上一版 | 本轮 |
| --- | ---: | ---: |
| 匹配的谱行位置，共 690 行 | 380 | 690 |
| 位置和行号均匹配 | 94 | 690 |
| 正确音符 / 全部输出 / 全部标注 | 2410 / 2523 / 5050 | 4450 / 4731 / 5050 |
| 精确率 | 95.52% | 94.06% |
| 召回率 | 47.72% | 88.12% |
| F1 | 63.65% | 90.99% |

未匹配的输出从 113 个增至 281 个，其中 244 个在线距仅 4 像素的测试页上。合成页的成绩不能外推到真实交响总谱。另用 `node scripts/eval-eighth.cjs --check` 检查 360 张单行合成图，八分音符匹配 1081 / 1152，额外输出 4 个。

## 连读与校对

- “从头连读”和“从当前音连读”都会先提示谱行风险。所选行没有读出音符时会报告原图行号，普通的选行跳号不当作漏行。
- 提醒中暂停会从提醒开头继续。停止或换谱后不会接着读旧谱。回归使用模拟语音，仍需使用真实读屏软件与语音引擎验证。
- 按固定行号选取声部的范围扩到每组 2 至 48 行。只适用于组大小、谱号和乐器顺序固定的谱子。换页后请核对行号。

## English summary

The updated web reader retries up to 48 candidate staves and announces disagreements before continuous speech. In seven development pages, matched staff locations rose from 147 to 190 of 193 at 2700 pixels and from 96 to 183 at 1536 pixels. Extra detections rose from zero to one and from two to three, respectively. On 14 of 40 orchestral pages at least one matched staff still changed index between resolutions. The separate Beethoven example lost all six phantom meter notes, but only 29 of 60 printed noteheads matched in location, pitch and duration. Verify your part before practice.

A separate set of 24 synthetic pages gave note F1 of 90.99% versus 63.65%, with precision dropping from 95.52% to 94.06%. These tests do not measure the note accuracy of real orchestral scans.
