# v0.3.6 · 缺行、倾斜符干与长音听读

## 如何练习

打开“附点长音示例”，选择“切换到附点长音”，再选“朗读本组”。在这个示例中，同一组有两个同时起音的附点二分音符。返回常规读谱，原来的光标和修改仍在。长音稿的音名文本会说明组号含义。MusicXML 仍按每组一个小节保存，不包含完整的多声部时间轴。

## 密集谱表

[公版印刷谱来源与页码](symphony-034.md) · [v0.3.5 正式构建对应复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52188614937) · [v0.3.6 正式构建对应复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192329721)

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

## 追加 20 页交响曲检查

[同机新旧版本复测](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192191157)在每部总谱约 20%、40%、60%、80% 的位置各取一页，避开原来的 40 页。两版处理的是同一次渲染。在原 40 页外，这些页面没有用于选择参数，但仍来自同一批历史版本。

| 总谱 | 追加 PDF 页码 | 两种尺寸配对的行数 |
| --- | --- | ---: |
| 马勒第八 | 43、86、130、173 | 92 |
| 马勒第二 | 42、84、125、167 | 95 |
| 布鲁克纳第八 | 27、54、81、108 | 100 |
| 贝多芬第九 | 55、110、166、221 | 75 |
| 柏辽兹《幻想交响曲》 | 30、59、89、118 | 80 |

新旧两版都是 20 页逐行对应，配对 442 行，没有因本次改动新增行号偏移。新版高清图有 397 行检出候选音符，低清图有 417 行。马勒第八第 86、173 页高清图的音符候选分别净增 2 个和 4 个，尚未逐音核实，不能计为正确识别。两种尺寸都能相互印证的音符总数仍为 3685。

### 对新增候选的再检查

[三页复测日志](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192606501)。先把 v0.3.6 在长边 2700 像素整页读取的候选与 v0.3.5 一对一配对，再检查未配对的新增候选。要求音名、八度、变音、音符类型、附点和和弦标记都相同。归一化后的横向和纵向距离分别小于 1 和 0.6 个线距。跨尺寸的位置和识别误差都会导致配对失败。

| 马勒第八 PDF 页码 | 新增 | 其中自动标为待核对 | 同图分半重扫匹配 | 1536 整页匹配 | 3600 分半匹配 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 57 | 1 | 1 | 0 | 0 | 0 |
| 86 | 2 | 0 | 1 | 0 | 0 |
| 173 | 4 | 4 | 2 | 0 | 0 |

7 个新增候选中，3 个能在同图分半后再次匹配，没有一个能在另两种分辨率下满足全部条件。不确定这些新增候选是否对应正确音符，不能把新增数量换算成正确率。第 86 页的两个新增候选均未得到自动提醒。练习复杂作品时，未标记的音也要与分谱核对。

## 附点二分音符

[合成输入和计分代码](../scripts/eval-dotted-half.cjs) · [回归测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52191842387) · [移动宽度的浏览器导出测试](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192329710)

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

## 安装包与读屏验证

- [正式构建](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192329697)通过 180 项测试。另有[浏览器检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192329710)覆盖 390 像素宽的离线页面、语言切换、焦点归位、记住音符位置和两份 MusicXML 的实际导出。
- [发布文件校验](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192656626)重新下载 Windows、网页 ZIP 和 SHA-256 清单，逐字节对比构建产物。[Windows 启动检查](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192739173)用发布包完成了 WebView2 转写。
- [Android 15 模拟器](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192376087)使用临时签名，分别运行原生系统和 Google APIs 镜像。通过无障碍节点核对跨行导航、上谱表筛选、切换到长音稿、第一组附点二分音符和返回操作。未测试实体设备上的 TalkBack 音频，也未用正式签名做覆盖升级。
- [历史印刷谱覆盖](https://github.com/RongyaoLee/ScoreBraille/actions/runs/52192329792)抽取 96 页，普通与进阶模式均有 89 页读到候选，7 页没有读到候选。非空不代表识别正确。核对曲目请优先使用分谱或经过校对的 MusicXML。

## English

The extended synthetic test recovered 731 of 756 overlapping dotted half notes, up from 574. There were 25 misses. No extra sustain parts appeared on 1,088 synthetic controls. Printed scores may behave differently. The paired-size test checks row alignment only. All 40 development pages and all 20 additional pages aligned at both sizes. Both versions already aligned on the 20 additional pages. Seven additional detections across three Mahler pages remain unverified, including two without review flags. An empty slot preserves an instrument's position without assuming it is silent. In the sustain review, **Read group** announces simultaneous notes. Group numbers do not reconstruct the original bars. Browser exports and Windows startup were tested. Two Android 15 emulators passed accessibility tree checks with temporary signing. No production Android upgrade or physical screen reader audio was verified.
