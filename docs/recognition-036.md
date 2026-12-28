# v0.3.6 · 缺行、倾斜符干与长音听读

## 如何练习

打开“附点长音示例”，选择“切换到附点长音”，再选“朗读本组”。在这个示例中，同一组有两个同时起音的附点二分音符。返回常规读谱，原来的光标和修改仍在。长音稿的音名文本会说明组号含义。MusicXML 仍按每组一个小节保存，不包含完整的多声部时间轴。

## 密集谱表

[公版印刷谱来源与页码](symphony-034.md) · [v0.3.5 正式构建对应复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52188614937) · [本次候选程序复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52191842570)

同一批 40 页非空交响曲和 1 页空白对照，各按长边 2700 与 1536 像素渲染。匹配位置容差仍为 0.8 个线距。行号偏移指已配对谱行在两种尺寸下序号不同。未能配对的行会影响逐行对应的页数。

| 同一批页面 | v0.3.5 | v0.3.6 |
| --- | ---: | ---: |
| 双尺寸逐行对应 | 36 / 40 页 | 40 / 40 页 |
| 已配对行发生序号变化 | 1 页 | 0 页 |
| 两个尺寸中成功配对的谱行 | 941 | 950 |
| 2700 像素，有候选音符的行 / 总行 | 884 / 949 | 884 / 950 |
| 1536 像素，有候选音符的行 / 总行 | 874 / 948 | 874 / 950 |
| 七页位置抽查，2700 像素命中 / 额外输出 | 191 / 2 | 191 / 2 |
| 七页位置抽查，1536 像素命中 / 额外输出 | 192 / 1 | 192 / 1 |

两种尺寸都可能漏掉同一行。贝多芬第九第 8 页此前在两个尺寸都显示 16 行，分块重扫能看到第 17 行。新版两边都显示 17 行，其中 16 行读到音符。马勒第八第 57 页高清图多检出一个待校对音符，未计为已证实的命中。

贝多芬第九第 49 页的低清图原来漏掉第 15 行，后两行因此错位。现在仅当一个缺口两侧的行距都符合时，才在缺口中放宽对支持列数的要求。仍要求左右两边都有线条，至少四列能看到完整五线组合。两种尺寸都定位到 17 行，其中各有 11 行读到了候选音符。空位有助于选择乐器，不能据此推断该行一定是休止。布鲁克纳第八的弯曲谱页在未读到音符的行上增加了局部定位，使用七段窄区域的五线证据估计中线。没有实测左右边界的空位也不再单独触发水平裁边警告。

两种尺寸可能同时漏掉同一谱行，或同时读错。抽查使用参与开发的七页和 193 个投影参考位置，参考本身可能有误差。对齐数据不能衡量声部归属、记谱音高、移调或盲文准确性。

## 附点二分音符

[合成输入和计分代码](../scripts/eval-dotted-half.cjs) · [回归测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52191842387) · [移动宽度的浏览器导出测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192191158)

轻微倾斜时，图像纠偏可能让细符干分到相邻两列。只在原来的垂直检查失败、几何变换预测符干横移一个像素、沿预测路径每个像素都有墨迹时，才使用这条路径。没有放宽空心符头和附点的判定。

| 合成测试 | v0.3.5 | v0.3.6 |
| --- | ---: | ---: |
| 原 56 张的附点长音符头 | 320 / 336 | 336 / 336 |
| 追加 126 张的附点长音符头 | 574 / 756 | 731 / 756 |
| 追加组整页长音完全匹配 | 77 / 126 | 116 / 126 |
| 360 张八分音符专项的八分匹配 | 1081 / 1152 | 1084 / 1152 |
| 八分专项误报 | 4 | 4 |

新增组改变线距、倾角和横向位置，使用同一绘制模板。原组与新增组的负例分别为 584 张和 504 张，均没有多出长音声部。该统计不包含常规读谱中的误报。单声部密集谱 24 张的 F1 仍为 91.19%。实际印刷、拍摄和复杂复调的识别率仍需独立标注验证。

```sh
node --test tests/*.test.cjs
node scripts/eval-dotted-half.cjs --check
node scripts/eval-dotted-half.cjs --extended --check
node scripts/eval-eighth.cjs --check
node scripts/eval-orchestra.cjs
```

## English

The extended synthetic test recovered 731 of 756 overlapping dotted half notes, up from 574. There were 25 misses. No extra sustain parts appeared on 1,088 synthetic controls. Printed scores may behave differently. The paired-size test checks row alignment only. An empty slot preserves an instrument's position without assuming it is silent. In the sustain review, **Read group** announces simultaneous notes. Group numbers do not reconstruct the original bars.
