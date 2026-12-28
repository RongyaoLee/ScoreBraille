# 谱点 0.3.7 网页识谱修订 2

[中文试用](https://rongyaolee.github.io/ScoreBraille/web/?lang=zh-CN&v=0.3.7-r2) · [Try in English](https://rongyaolee.github.io/ScoreBraille/web/?lang=en&v=0.3.7-r2) · [上次测试](reader-update-1.md)

## 听读总谱

导入图片，图像处理选“自动选择”，勾选“进阶识谱”。只练一个声部时，选“总谱 · 选取固定行”，先核对每组行数、声部行号、谱号和调号。乐器在下一组休止或省略时，固定行号可能指向其他乐器。

如果提示“只补回了部分候选音”，先听提示中的纸面行号，按 Alt + Shift + N 或点“下一处待核对”，逐音检查。没有读到的音或小节不会自动补成休止符，软件中的小节编号也可能与纸谱不同。仍然只保留位置的行，建议单独拍摄分谱，或导入核对过的 MusicXML。练习和压印前请核对原谱。

## 改动范围

只在密集页面中对已定位、仍为空位的谱行尝试补读。先沿纸面的五根线校正弯曲并检查两侧是否有更可信的谱线，再从原图按三个尺度重采样。用符头、符干及邻行边界筛选，常规谱距要求三次读法一致，极小谱距要求主读法与至少一次复读一致，并额外检查疑似四分音符的符尾和横梁。至少需要两个分开的候选音才能保留。每个补出的音都带有待核对标记。

保留已有音符和谱行顺序。局部补读只处理有明确符干的单音，不能可靠恢复所有休止、空心符头、和弦、其他声部和临时变音。全页仍使用所选谱号。此更新改动了图像算法和语音提示，未训练新模型。适用于网页和源码，已签名的 v0.3.7 安装包未更换。

## 实际印谱检查

[测试版本和页码](../.github/checks/symphony.py) · [80 页对照](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52218092589) · [补读复核](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52218677434) · [极小谱距](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52218889346)

80 个 PDF 页分别按长边 2700 和 1536 像素读取，包括 3 个非谱面对照页。每个尺寸单独计一次，同一纸面行可能出现两次。相对网页修订 1，先定位所有空位，再重跑含空位的页面。补读只要恢复部分候选音即计一行。已有音符只比较同一行的位置、音高、时值、附点和和弦标记，不要求自动编号相同。

| 印谱 | PDF 页 | 原占位行次 | 补出候选音的行次 | 仍占位 | 新候选音 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 马勒《第二交响曲》 | 12 | 21 | 12 | 9 | 112 |
| 马勒《第八交响曲》 | 12 | 69 | 1 | 68 | 2 |
| 贝多芬《第九交响曲》 | 12 | 22 | 10 | 12 | 148 |
| 布鲁克纳《第八交响曲》 | 13 | 26 | 9 | 17 | 107 |
| 柏辽兹《幻想交响曲》 | 12 | 12 | 10 | 2 | 178 |
| 苏萨《华盛顿邮报进行曲》钢琴谱 | 5 | 1 | 1 | 0 | 2 |
| 同曲管乐分谱 | 14 | 0 | 0 | 0 | 0 |
| 合计 | 80 | 151 | 43 | 108 | 549 |

在 263 个有其他尺寸同一行读数可参考的新增候选音中，182 个在位置、音高、时值类型、附点和和弦标记上吻合。另有 286 个缺少旧版对照。参照来自旧版另一尺寸或从 PDF 重新渲染的 3600 像素上下分区。各读法可能犯同样的错。这里没有逐音人工真值，不能据此推算真实交响曲的准确率。

例如，柏辽兹印谱的 PDF 第 139 页第 19 行，两种尺寸原本都只保留位置。补读分别返回 60 和 50 个候选音，其中 49 对跨尺寸吻合。布鲁克纳第 126 页第 28 行的大图补出 41 个候选音，却只有 5 个与旧版小图的读数吻合。建议优先人工复核后一类差异。

## 有标注的七行测试图

每张图有两条正常行、两条边线局部变淡的音符行和三条无音符对照行，含空白五线谱、全休止符形状、小节线和短横线。每个标注最多匹配一次，要求纸面行、音名、八度、时值类型和附点相同，横纵坐标各相差不超过 0.67 个谱距。只统计新增候选时，分母不含原先就能读出的音。测试集由同一生成器产生，用于调试和回归。

| 谱距 | 图数 | 新候选音 | 匹配标注 | 不匹配 | 新增音匹配比例 | 空白及符号行新增假音 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 5 至 10 像素 | 768 | 948 | 940 | 8 | 99.16% | 0 |
| 4 像素 | 384 | 682 | 637 | 45 | 93.40% | 0 |
| 合计 | 1152 | 1630 | 1577 | 53 | 96.75% | 0 |

计入原有输出后，共 35032 个标注，匹配 26682 个，有 3350 个输出未匹配。整体召回率 76.16%，精确率 88.85%。不能将新增音的匹配比例用作整页准确率。

### 复现

在项目根目录用 Node.js 22 运行。将网页修订 1 的 web 目录放在 previous/web。完整回归使用以下序号，自动检查另取其中一部分。

```sh
git worktree add --detach previous d96a8e5a3468dbb095cedc85cee54c7a52791c66
node scripts/eval-staff-recall.cjs 0 384 previous/web
node scripts/eval-staff-recall.cjs 5000 384 previous/web
node scripts/eval-staff-recall.cjs 10000 192 previous/web --tiny
node scripts/eval-staff-recall.cjs 15000 192 previous/web --tiny
```

## English

Choose Auto and Advanced scan for dense pages. The reader retries confirmed empty staff positions and flags every recovered note for review. Use Alt + Shift + N or the next review button. Listen for the original line number. Bars can be incomplete or renumbered. Check the selected clef, key signature and instrument against a verified part before practice or embossing.

On 80 historical pages at two sizes, 43 of 151 previously empty staff observations gained partial readings. The comparison measures coverage. The historical pages have no verified note-level labels. The second table uses generated images with known notes. Web and source update only. Signed v0.3.7 installers remain unchanged.
