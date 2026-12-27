# v0.3.3 识别评测

以下对比使用 v0.3.2 和 v0.3.3 两套网页识别引擎。测试页由脚本生成。两版使用相同输入，不剔除识别失败的页面。各组检验不同错误，不能合并成一个通用正确率。

| 图像组 | 指标 | v0.3.2 | v0.3.3 |
| --- | --- | ---: | ---: |
| 新种子分行验证，160 页 | 检出且有音符的目标行 | 174/397 | 395/397 |
| 同组 | 额外谱行 | 46 | 2 |
| 同组 | 音符 F1 | 59.10% | 97.57% |
| 同组 | 整页音符全部匹配且无额外谱行 | 0/160 | 128/160 |
| 分行回归，160 页 | 音符 F1 | 59.11% | 96.74% |
| 额外旋转 4 至 11 度，160 页 | 至少读出一个音的页数 | 12 | 146 |
| 同组 | 音符 F1 | 6.58% | 81.31% |
| 同组 | 整页音符全部匹配 | 5 | 92 |
| 节奏回归，360 页 | 八分音符 F1 | 94.23% | 96.65% |
| 同组 | 八分音符误报 | 57 | 4 |
| 同组 | 双梁十六分音符召回率 | 78.75% | 90.97% |
| 同组 | 所有音符 F1 | 91.73% | 95.17% |
| 同组 | 整页音符全部匹配 | 254 | 286 |
| 常规单行，650 页 | 自动处理音符 F1 | 82.61% | 82.61% |
| 常规三行，240 页 | 自动分行音符 F1 | 85.87% | 86.02% |

## 怎么理解这些数字

- 音符 F1 为“匹配数 × 2 ÷（输出数 + 标注数）”。每个标注只能匹配一次。分行测试核对所在谱行、音高、时值类型和水平位置。旋转测试同时核对纵向位置。节奏测试另核对附点，详见[分项结果](eighth.md)。
- 分行测试每组有 40 页行间倾角不同的谱、40 页短末行、40 页淡墨或阴影谱，以及 40 页带页眉干扰的单行谱。默认组用于调试，含一页修复过的页眉干扰案例。固定新种子组在算法确定后验证，未据此调参。新种子组命中/输出/标注分别为 1437/1491/3372 和 3268/3327/3372。新版仍漏了两行淡墨谱，还多检了两行。
- 旋转组使用线距至少 8 像素的单行练习图。旧版搜索角度窄，所以此组差距很大。新版仍有 14 页没读出音符。建议先铺平纸张，让相机正对纸面。
- 这些数值不衡量调号、拍号、小节划分、连线、歌词、复调或盲文准确率。合成练习和真实拍照的噪声、字体不同。[印刷谱抽查](benchmarks.md)另列。历史整页检查只统计覆盖情况。
- 本次改动针对图像处理、谱行定位与符号判断，未重新训练模型。调号建议只尝试高音谱表连续 2 至 7 个降号。拍号提示依据实测小节时值，至少 3 个可用小节且 75% 以上相符才建议 3/8、9/8 或 5/4。相同总时值无法区分 3/4 和 6/8。建议确认后才应用。复杂总谱请用校对过的 MusicXML。

## 复测

在 v0.3.3 仓库根目录运行。假设旧版本源码位于相邻的 ScoreBraille-032 目录。对照选项只需读取旧版 web 目录。

```sh
node --test tests/*.test.cjs
node scripts/eval-lines33.cjs --fresh --baseline=../ScoreBraille-032/web/multiscan.js --check
node scripts/eval-lines33.cjs --baseline=../ScoreBraille-032/web/multiscan.js --check
node scripts/eval-tilt.cjs --engine=../ScoreBraille-032/web
node scripts/eval-tilt.cjs --check
node scripts/eval-eighth.cjs --baseline ../ScoreBraille-032/web --check
node scripts/quality.cjs
node scripts/eval-multiline.cjs --multiscan --check
```

## English summary

On 160 newly seeded synthetic pages, 395 of 397 rows yielded notes, with two extra rows. Note F1 rose from 59.10% to 97.57%. On a separate rhythm suite of 360 exercises, eighth-note false positives fell from 57 to 4. These benchmarks cover specific layouts and symbols. They do not estimate general photo accuracy, complex polyphony or the accuracy of music braille. Verify any suggestions before applying them and proofread the transcription.
