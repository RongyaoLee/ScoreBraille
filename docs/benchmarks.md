# 历史印刷谱识别测试 / Historical score checks

测试采用以下公版老版印刷谱。只在临时构建机处理选定页面，仓库不附整本谱、录音或重新排印的乐谱。测试在独立的 Audiveris 外部识别流程中运行，不代表手机内置轻量识谱算法的能力。

| 样张 | 印刷版本 | 选定 PDF 页码（从 1 开始） |
| --- | --- | --- |
| [布格缪勒 Op.100 第 1 首 La Candeur](https://www.conbrioexams.com/syllabus-search?composer=Burgmuller) · Con Brio 钢琴一级曲目 | [G. Schirmer，1903，Louis Oesterle 编，14104，扫描件 337046](https://imslp.org/wiki/25_Études_faciles_et_progressives,_Op.100_\(Burgmüller,_Friedrich\)) | 3 |
| [舒伯特第五交响曲 D.485](https://imslp.org/wiki/Symphony_No.5,_D.485_(Schubert,_Franz)) | Breitkopf & Härtel，1885，F.S. 5，扫描件 515582 | 1 |
| [苏萨《华盛顿邮报进行曲》](https://www.loc.gov/item/2018563911/) | Harry Coleman，1889，钢琴版 | 2 |
| [车尔尼 Op.299 第 1 首](https://imslp.org/wiki/The_School_of_Velocity_(Czerny,_Carl)) | Hans Semper 编，B.F. Wood，馆藏标注约 1910 年，扫描件 586847 | 8 |

车尔尼用作快速音阶和练习曲难度的测试，不代表任何机构当年的指定考级曲目。将页面渲染为长边 3800 像素的 PNG，使用 Audiveris 导出 MusicXML，对每个声部和谱表尝试转写。完成的谱表数只表示产生了非空 BRF 和 Unicode 文本。请结合原谱核对小节数、拍号、音高、节奏和声部归属，不能据此推断音符准确率。

Use the [historical score workflow](https://github.com/RongyaoLee/ScoreBraille/actions/workflows/score-samples.yml) to repeat the checks. Counts describe output structure. A nonempty transcription can still contain serious errors and needs proofreading.
## 真实扫描页测试结果

[Audiveris 5.11.0 与转写器的首轮运行](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52117502969)在独立环境中完成。小节数、音符数和提示均来自输出，未逐音人工核准。

| 页面 | 输出小节数 | 输出非休止音符 | 成功输出盲文的谱表 | 有提示的谱表 |
| --- | ---: | ---: | ---: | ---: |
| 布格缪勒 Op.100 | 22 | 205 | 2 / 2 | 2 |
| 舒伯特 D.485 | 20 | 257 | 8 / 8 | 7 |
| 苏萨进行曲 | 25 | 333 | 2 / 2 | 2 |
| 车尔尼 Op.299 | 12 | 190 | 2 / 2 | 2 |

例如舒伯特输出中缺少拍号。有内容的盲文仍可能有严重错误。此表中的“谱表”指一个乐器声部的持续谱表，同一谱表在纸面换行后仍算一个。

## 内置识别器的大批量复测

[第一次批量测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52118413018)在启用分行重试前运行。每个版本从首测页开始，分割后续区间跨全书取样，轮流取页直到累计 96 个非空白扫描页。灰度栅格长边为 2700 像素，最多 600 万像素。两种模式均用默认高音谱号和 4/4 拍。排除 1 张空白页，无渲染或处理异常。没有逐页排除文字页或广告页。

| 来源 | 非空白页 | 基础模式有输出 | 进阶模式有输出 |
| --- | ---: | ---: | ---: |
| 布格缪勒 | 32 | 32 | 32 |
| 苏萨 | 4 | 4 | 4 |
| 舒伯特 | 32 | 32 | 32 |
| 车尔尼 | 28 | 23 | 23 |
| 合计 | 96 | 91 | 91 |

进阶模式下 91 个有输出的页面都出现原图与增强结果不同的情况。基础模式下有 88 页出现分歧。此处“有输出”只需找到一个候选音符，不能验证乐谱内容是否正确。后续版本可通过[纸面扫描页检查](https://github.com/RongyaoLee/ScoreBraille/actions/workflows/page-coverage.yml)重复运行，对比四个参考页的物理谱行数与分歧。脚本仅保留统计数据。

[第二次批量测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52119796667)在 0.3.0 加入分行重试后进行。相同 96 页中，仍有 91 页产生音符。基础模式有音符的谱行从 884 增加到 1118，进阶模式从 1099 增加到 1123。漏读与错分可能同时出现，行数增加不一定意味着音符正确率提高。

有逐音标注的实验分别见[模型](model.md)、[单行回归](quality.md)、[三行回归](multiline.md)和[八分音符](eighth.md)。模型训练数据均由程序生成，扫描页只用于测试和改进规则。训练不会收集用户导入的乐谱。

## 真实图像上的小范围人工检查

将上述 1903 年版布格缪勒第 3 页渲染成 1251 × 1661 的 JPEG，选第一组右手谱表的四小节逐个比对。参考区域为从左上角起水平 219 至 1158 像素、纵向 390 至 490 像素。对照清楚可见的 32 个八分音符，匹配要求符头中心横向相差不到 7 像素，并核对音名、八度与时值。采用高音谱号、4/4 拍、自动图像处理和进阶识别。

| 版本 | 区内候选 | 位置和音高匹配 | 位置、音高和时值都匹配 | 全页检测出的谱行 |
| --- | ---: | ---: | ---: | ---: |
| 0.3.0 | 25 | 23 | 22 / 32 | 9 / 10 |
| 0.3.1 | 32 | 32 | 32 / 32 | 10 / 10 |

0.3.1 重新估计宽间隔处的局部倾角后，找回第二组右手谱行，36 个八分音符的时值均读出。这里只检查了时值，未验证临时升降号、休止符和反复记号。该页用于调试，属于开发样本。图像分辨率和压缩方式会改变结果。

即使识别到全部物理谱行，内置识谱器也会按同一旋律串接左右手，可能误分小节，无法据此还原钢琴织体。复杂作品优先使用经人工核对的 MusicXML。
