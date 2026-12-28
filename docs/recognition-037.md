# 谱点 v0.3.7 · 弱连梁和密集谱页校对

## 读屏校对

开启进阶识谱。如果扫描结果出现“跳至待核对音符”，可用“下一处待核对”逐一检查，也可勾选“连读时逐音播报分歧”。“可能多读了这个音”说明不同扫描没有找到相同的符头，建议对照分谱或与老师核对。标为已核对不会删除音符。

## 八分和十六分

退化图上的内侧连梁有时只剩两像素。常规检测未达到 13 列时，先要求 17 个采样位置中有 6 个能看到清楚的双梁。小谱距且两个符干端点都能定位时可以从 4 列开始复核。大谱距要求两个端点齐全。复核保留外梁宽度要求，两层线条须分离，至少 15 个位置要在同一条走向上。若有两个端点，还要核对外梁与端点连线的距离。

| 合成页指标 | v0.3.6 | v0.3.7 |
| --- | ---: | ---: |
| 固定 360 页，八分命中 / 标注 | 1084 / 1152 | 1084 / 1152 |
| 固定 360 页，八分误报 | 4 | 0 |
| 追加 2160 页，八分命中 / 标注 | 6447 / 6912 | 6447 / 6912 |
| 追加 2160 页，八分误报 | 39 | 23 |
| 追加 2160 页，十六分命中 / 标注 | 3895 / 4320 | 3917 / 4320 |
| 追加 2160 页，整页正确 | 1691 | 1701 |
| 其中 432 页不含八分音符的对照，八分误报 | 8 | 2 |

[分组对照结果](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205518980)。清晰与退化各一半，追加组各使用序号 5000 至 6079。每个标注只能匹配一次，音名、八度、时值类型、附点和位置须同时达标。两版各有两页未能读出，均保留在分母中。追加组用于分析误报，采用相同绘图模板和不同种子，无法代表实拍准确率。可使用以下命令复测，旧版目录指 v0.3.6 的 web 文件夹。

```sh
node scripts/eval-eighth.cjs --check --baseline ../previous/web
node scripts/eval-eighth.cjs --extra --check --baseline ../previous/web
node scripts/eval-dotted-half.cjs --extended --check
```

## 未用于本轮调参的另一组 2,160 页

在第二轮判定条件确定后，使用序号 10500 至 11579，清晰和退化各 1,080 页。首次追加组中的对照图参与了第二轮调整，本组没有。两组使用相同的生成器。[同机对照日志](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205518980)中每项 beam 任务各测 360 页。两版都保留了 1 页未读出的样本。

| 合成页指标 | v0.3.6 | v0.3.7 |
| --- | ---: | ---: |
| 八分命中 / 标注 | 6437 / 6912 | 6437 / 6912 |
| 八分误报 | 66 | 32 |
| 十六分命中 / 标注 | 3865 / 4320 | 3910 / 4320 |
| 整页正确 | 1656 | 1671 |
| 其中 432 页不含八分音符的对照，八分误报 | 6 | 2 |

复测本组时在仓库根目录使用以下命令。将 web 目录替换为旧版路径可对照。

```sh
node -e "console.log(require('./scripts/eval-eighth.cjs').run(require('./web/multiscan.js'),1080,10500).total)"
```

## 密集谱表

在密集谱页使用过一像素纠偏补检的行上，再关闭补检读一次。主声部若缺少同高度、横向不超过半个线距的对应符头，保留该音并提示核对。单行练习不额外提示，附点长音稿仍单独保留。

[马勒第八三页复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205518980)使用[上次相同的历史印刷版和配对条件](recognition-036.md)。第 57、86 和 173 页相对 v0.3.5 新增的 1、2 和 4 个候选，原来共 5 个有提示，现在 7 个都有提示。只有 3 个在同图分半扫描时再次匹配。没有把这 7 个音判定为错误或从谱中删去。两种尺寸都可能出错，读整份总谱时请核对乐器和声部。

## English

With advanced recognition enabled, use **Next flagged note** to review possible extras on dense pages. Notes are retained. Faint inner beams now require support at 15 of 17 positions in a second pass. False eighths fell from 4 to 0 on 360 development pages and from 39 to 23 on 2,160 further synthetic pages. The latter still missed 465 of 6,912 labeled eighths. A further 2,160 held-out pages showed 66 vs. 32 false eighths, with 6,437 of 6,912 matched for both versions. Synthetic results do not measure real photo accuracy. All seven unconfirmed additions on three Mahler pages now carry a review flag.

## 打印与装订

[中英文浏览器检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52207108388)在 390 像素宽度验证语种切换、错误输入、首张试压与整本 BRF 的首页一致、A4 PDF 可以解析并渲染出点阵。[线上示例](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52207209429)用两种语言打开第二小节，验证首页试压文件的页码及装订空格。尚未在实际压印机上测试凸点、纸厚或双面套准。

- [印制步骤](start.md#打印与装订)与 [English instructions](guide.en.md#printing-and-binding)。
- [187 项测试与正式构建](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52207108352)。[模型回归测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52207108459)。[五部历史印刷总谱](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205708313)采用相同识谱代码，40 个非空页面两种尺寸共配对 950 行，没有行号偏移。追加 1 页空白对照。
- [正式证书验证脚本测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205604795)使用旧的正式版 v0.3.4 对照未签名的构建产物。只有使用相同正式证书并通过文件比对的 APK 才能作为正式包发布。
