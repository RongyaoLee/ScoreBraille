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
