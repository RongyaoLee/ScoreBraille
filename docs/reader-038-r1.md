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

## 80 页历史印谱对照

[旧版记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52221180198) · [本轮记录](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52225780450) · [具体版本与页码](../.github/checks/symphony.py)

同一批公版历史印谱按长边 2700 和 1536 像素各读一次。80 个 PDF 页包含 3 个非乐谱对照页。所有对照页都没有检出谱行或音符。两种尺寸共匹配 1,527 对谱行，配对中没有行号变化。两种尺寸可能同时漏行，不能据此认定乐器或声部都正确。

| 统计项目 | v0.3.8 | 网页修订 1 |
| --- | ---: | ---: |
| 检测到的谱行次 | 3,054 | 3,054 |
| 未读出音符的行次 | 147 | 146 |
| 其中仅保留位置的行次 | 107 | 106 |
| 其中原扫描器已定位但没有音符的行次 | 40 | 40 |
| 输出的候选音总数 | 59,209 | 59,244 |
| 两种尺寸之间一致的音符对数 | 13,263 | 13,280 |

每个尺寸单独计一次。同一页的同一行可能计两次。过去只看占位标记会少算 40 行次。本轮一并统计所有已定位但没有候选音的行。这些行中可能有休止，不能当作已确认的漏音。

| 印谱 | 页数 | 新增候选音 | 跨尺寸一致音符对的增量 | 仍无音符的行次 |
| --- | ---: | ---: | ---: | ---: |
| 布鲁克纳《第八交响曲》 | 13 | 20 | 7 | 19 |
| 柏辽兹《幻想交响曲》 | 12 | 7 | 5 | 25 |
| 马勒《第二交响曲》 | 12 | 8 | 5 | 9 |
| 马勒《第八交响曲》 | 12 | 0 | 0 | 67 |
| 贝多芬《第九交响曲》 | 12 | 0 | 0 | 26 |
| 苏萨《华盛顿邮报进行曲》钢琴谱及管乐分谱 | 19 | 0 | 0 | 0 |

《幻想交响曲》PDF 第 115 页在大图中从 19 行有音符增至 20 行，多出两个候选音。跨尺寸配对要求位置、音高、升降、时值、附点和和弦标记吻合。这些扫描没有独立逐音标注。两种尺寸可能同时读错，无法用 17 对或 35 个候选音推算正确率。

## 有标注图像的限制

480 张合成图共 14,592 个标注，原版匹配 11,868 个，本轮匹配 11,871 个。未匹配输出仍有 894 个。[早期试验](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52224872662)曾在一组 240 张图上多给出 10 个候选音，其中有 5 个把短音读成四分音符。因此只对有两次短音读数支持的位置追加一次复查，不用单独的四分音符开启新的补读行。极小谱距继续用原先三次复读的规则。

[其他回归样本](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52225780495)中，240 张三行图的 720 行有 677 行读到音符，音符全部匹配且无额外输出的仅 69 张。2,400 张模糊图中，八分音符匹配 7,067 个，共 7,680 个标注，另有 29 个未匹配的八分音符输出。

[204 项自动测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52225780497)和[六语浏览器测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52225780445)均已通过。浏览器检查覆盖跨行提示、按小节移动和点字导出。仍需要使用真实读屏、点显器和压印设备的学习者复核。

## English

This update applies to the live web app. Keep Auto and Advanced scan on. A gap in the selected part is announced before the destination note. Moving between consecutive entries of one instrument does not produce a warning simply because other instruments appear in between. Missing notes do not establish a rest. Check the original part before practicing or embossing. Downloadable packages remain unchanged.

In 80 historical PDF pages at two resolutions, 146 of 3,054 detected staff instances returned no notes, down from 147. There were 35 additional candidates and 17 more matching pairs across resolutions. These scans have no independent note labels. The number of matching pairs is not an accuracy estimate.
