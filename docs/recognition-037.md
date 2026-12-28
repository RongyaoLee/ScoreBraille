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

## 密集谱表

在密集谱页使用过一像素纠偏补检的行上，再关闭补检读一次。主声部若缺少同高度、横向不超过半个线距的对应符头，保留该音并提示核对。单行练习不额外提示，附点长音稿仍单独保留。

[马勒第八三页复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52205518980)使用[上次相同的历史印刷版和配对条件](recognition-036.md)。第 57、86 和 173 页相对 v0.3.5 新增的 1、2 和 4 个候选，原来共 5 个有提示，现在 7 个都有提示。只有 3 个在同图分半扫描时再次匹配。没有把这 7 个音判定为错误或从谱中删去。两种尺寸都可能出错，读整份总谱时请核对乐器和声部。

## English

With advanced recognition enabled, use **Next flagged note** to review possible extras on dense pages. Notes are retained. Faint inner beams now require support at 15 of 17 positions in a second pass. False eighths fell from 4 to 0 on 360 development pages and from 39 to 23 on 2,160 further synthetic pages. The latter still missed 465 of 6,912 labeled eighths. Synthetic results do not measure real photo accuracy. All seven unconfirmed additions on three Mahler pages now carry a review flag.
