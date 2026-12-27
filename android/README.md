# 谱点 Android 版

## English quick start

ScoreBraille runs on Android 6.0 or newer. Keep Android System WebView up to date. If an older WebView cannot open a compressed MXL, try uncompressed MusicXML instead.

1. Select English and try the built-in sample. With TalkBack, swipe to move and double-tap to activate a control.
2. Use the camera button for a new photo, or import an image, MusicXML or MXL. Keep the paper flat, avoid shadows, and hold the camera parallel to the page. Review the notes, durations and braille before exporting.
3. To read notes aloud, install an offline English or Chinese voice in your Android text-to-speech settings. Switching languages stops the previous reading. A screen reader can still read the text and dot numbers without a matching app voice.
4. Export to a location you choose before leaving. The app requests no internet, camera or storage permissions. Your chosen file provider may sync exported files to the cloud.

The system camera writes a JPEG to one temporary file in the app cache. ScoreBraille deletes its copy after reading or cancellation. If the camera cannot supply a JPEG, take a photo separately and use the file picker. The camera app controls its own storage and backup settings.

For a test APK use JDK 17, Python 3.9+ and the Android SDK. Set `ANDROID_HOME`, install the packages shown under 构建, then run `python3 android/build.py`. The verified output is `.build/android/ScoreBraille-debug.apk`. Different test signing keys may require uninstalling the previous app first. Export any work before uninstalling.

## 中文快速入门

应用将仓库中的 `web/` 直接打包到 APK。支持 Android 6.0（API 23）及以上，建议使用更新过的 Android 系统 WebView。部分旧版 WebView 可能不支持压缩乐谱或新版网页功能，遇到这种情况可先将 MXL 转为未压缩的 MusicXML。

## 在手机上使用

1. 首次启动后试用示例。点“盲人模式”，用 TalkBack 左右滑动，双击选择。可以跳到逐音听读、盲文或校对区域。
2. 可以点拍照按钮调用系统相机，也可点“导入乐谱”选择谱图、MusicXML 或 MXL。拍摄时把纸张铺平，避开阴影，手机尽量平行于纸面，让谱线保持水平。
3. 用“上一音”“下一音”检查音高与时值，再听本小节。切换界面语言会停止当前朗读。若听不到朗读，请在系统文字转语音设置里启用对应的中文或英文离线语音并检查媒体音量。未安装离线语音也可用读屏软件阅读文字与点号。
4. 导出盲文、BRF 或 MusicXML 时，选择保存位置并确认。用文件管理器核对文件名和后缀。应用退出后当前编辑可能丢失，建议先导出。

应用未声明联网、相机或存储权限。系统文件选择器只向应用提供选定的文件。选择云盘可能触发相应文件服务同步。朗读会调用手机所选语音引擎中已安装、标为无需网络的中文或英文语音。点击 GitHub 链接可复制地址到其他浏览器。

拍照时，谱点仅将一个临时文件的读写权限授予系统相机。返回后收回授权，读入或取消后删除应用缓存中的副本。若应用意外中止，下次启动将清理该文件。系统相机自行管理相册和备份。若相机不支持返回 JPEG，可先拍照再从文件导入。

## 构建

使用 JDK 17、Python 3.9 或更高版本和 Android SDK 命令行工具。设置 `ANDROID_HOME`，将 JDK 和 `sdkmanager` 放入 PATH，在仓库根目录运行以下命令。Windows 可将 `python3` 改为 `python`。

```sh
sdkmanager "platforms;android-35" "build-tools;35.0.0"
python3 android/build.py
```

脚本使用 AAPT2、javac、D8、zipalign 和 apksigner。生成后会核对签名、ZIP 对齐和每个网页文件的内容。输出为 `.build/android/ScoreBraille-debug.apk`。安装了 adb 时，可用 `adb install -r .build/android/ScoreBraille-debug.apk` 在已授权的测试机上安装。

### 签名和更新

默认构建使用 `.build/android/debug.p12` 中的本地测试密钥。不同的 CI 运行会生成不同密钥，可能需要先导出资料，再卸载旧版才能安装新版。请勿提交密钥或发布整个构建目录。

正式分发时，在安全的构建环境中设置 `SB_KEYSTORE`（密钥库路径）、`SB_KEY_ALIAS`、`SB_STORE_PASS` 和 `SB_KEY_PASS`。递增清单中的 `versionCode`、更新 `versionName`，运行 `python3 android/build.py --release`。输出为 `.build/android/ScoreBraille-release.apk`。保管好签名密钥以便后续覆盖更新。

### 连续朗读

网页为每段分配递增的正整数 ID，调用 `AndroidBridge.speakSegment(text, lang, requestId)`。原生端选取本地语音，按系统单次输入上限分块。只有最后一块播放完毕才会调用 `window.onSpeechEnd(requestId, true)`。停止、切换、后台中断、超时或引擎错误会返回 `false`。网页应只在当前 ID 成功时播放下一段。单次朗读可继续调用 `speak(text, lang)`，停止使用 `stopSpeaking()`。

## 真机验收清单

- 在飞行模式下冷启动，查看示例和盲文。关闭、重开，确认无白屏。
- 在导入窗口取消一次，再分别导入图片、XML 和 MXL。尝试错误文件并确认能继续操作。
- 打开拍照后取消，再次拍照并确认。检查取消时保留上一份乐谱，成功时能看到新乐谱。禁用相机时应提示从文件导入。核对原有相册文件未被应用改动。
- 开启 TalkBack 和大字模式，检查焦点顺序、逐音听读、停止、切换小节和点号朗读。切到后台应停止朗读。
- 旋转屏幕，检查内容是否保留。Android 15 及以上额外检查状态栏、刘海、软键盘和底部手势区。
- 分别导出 UTF-8 盲文、BRF 和 MusicXML。重新导入导出的 MusicXML，核对音符，检查 BRF 换行及扩展名。
- 点击 GitHub 反馈地址，确认弹出复制窗口，应用内不会打开远程网页。
