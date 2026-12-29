# 谱点 Android 版

## English quick start

ScoreBraille runs on Android 6.0 or newer. Keep Android System WebView up to date. If an older WebView cannot open a compressed MXL, try uncompressed MusicXML instead.

1. With TalkBack touch exploration enabled, start the app to open note practice. If the full view is already open, choose **Practice from this note**. Double-tap **Read score** to skip the toolbar. Swipe right once to **Next note** and double-tap. Use **Where am I?** for the full position. Keep automatic app speech off while using a screen reader.
2. Use the camera button for a new photo, or import an image, MusicXML or MXL. Keep the paper flat, avoid shadows, and hold the camera parallel to the page. Review the notes, durations and braille before exporting.
3. To read notes aloud, install an offline voice for the selected language (Chinese, English, Russian, Korean, Japanese or French) in your Android text-to-speech settings. Switching languages stops the previous reading. A screen reader can still read the text and dot numbers without a matching app voice.
4. Export to a location you choose before leaving. The app requests no internet, camera or storage permissions. Your chosen file provider may sync exported files to the cloud.

The system camera writes a JPEG to one temporary file in the app cache. ScoreBraille deletes its copy after reading or cancellation. If the camera cannot supply a JPEG, take a photo separately and use the file picker. The camera app controls its own storage and backup settings.

For a test APK use JDK 17, Python 3.9+ and the Android SDK. Set `ANDROID_HOME`, install the packages shown under 构建, then run `python3 android/build.py`. The verified output is `.build/android/ScoreBraille-debug.apk`. Different test signing keys may require uninstalling the previous app first. Export any work before uninstalling.

## 中文快速入门

应用将仓库中的 `web/` 直接打包到 APK。支持 Android 6.0（API 23）及以上，建议使用更新过的 Android 系统 WebView。部分旧版 WebView 可能不支持压缩乐谱或新版网页功能，遇到这种情况可先将 MXL 转为未压缩的 MusicXML。

## 在手机上使用

1. 开启 TalkBack 触摸探索后再打开谱点，会直接进入逐音练习。已经在完整版时，选“从当前音练习”即可。双击页首的“直接读谱”，听到位置后向右轻扫一次到“下一音”，双击前进。想重听小节、音名和时值，选“当前位置”。使用系统读屏时，建议保持应用自动语音关闭。
2. 可以点拍照按钮调用系统相机，也可点“导入乐谱”选择谱图、MusicXML 或 MXL。拍摄时把纸张铺平，避开阴影，手机尽量平行于纸面，让谱线保持水平。
3. 用“上一音”“下一音”检查音高与时值，再听本小节。切换界面语言会停止当前朗读。若听不到朗读，请在系统文字转语音设置里启用与所选语言匹配的离线语音并检查媒体音量。未安装离线语音也可用读屏软件阅读文字与点号。
4. 选“查看或导出盲文”，再选择需要的格式和保存位置。完成后选“返回读屏简版”，可以接着练习刚才的音。用文件管理器核对文件名和后缀。应用退出后当前编辑可能丢失，建议先导出。

应用未声明联网、相机或存储权限。系统文件选择器只向应用提供选定的文件。选择云盘可能触发相应文件服务同步。朗读会调用手机所选语音引擎中已安装、标为无需网络且与界面语言匹配的语音。点击 GitHub 链接可复制地址到其他浏览器。

拍照时，谱点仅将一个临时文件的读写权限授予系统相机。返回后收回授权，读入或取消后删除应用缓存中的副本。若应用意外中止，下次启动将清理该文件。系统相机自行管理相册和备份。若相机不支持返回 JPEG，可先拍照再从文件导入。

## 构建

使用 JDK 17、Python 3.9 或更高版本和 Android SDK 命令行工具。设置 `ANDROID_HOME`，将 JDK 和 `sdkmanager` 放入 PATH，在仓库根目录运行以下命令。Windows 可将 `python3` 改为 `python`。

```sh
sdkmanager "platforms;android-35" "build-tools;35.0.0"
python3 android/build.py
```

脚本使用 AAPT2、javac、D8、zipalign 和 apksigner。生成后会核对签名、ZIP 对齐和每个网页文件的内容。输出为 `.build/android/ScoreBraille-debug.apk`。安装了 adb 时，可用 `adb install -r .build/android/ScoreBraille-debug.apk` 在已授权的测试机上安装。

### 签名和更新

从 v0.3.2 起，GitHub 正式版使用固定发布签名。请先导出并确认文件已保存，再卸载 v0.3.1 及以前的测试 APK，安装 `ScoreBraille-release.apk`。以后同签名且版本号递增的正式版可直接更新。默认本地调试构建仍使用 `.build/android/debug.p12`，与正式版签名不同。

Release APKs from v0.3.2 use a persistent certificate. Export your work, check the saved files, then uninstall older debug builds before installing the release. Do not uninstall for routine updates with the same signing certificate.

### 维护者离线签名

从 v0.3.8 起，原签名维护者可从成功的主分支构建中下载 ScoreBraille-offline-signing 对应版本的压缩包。确认来源和日志内的校验值，完整解压，在原 Windows 账户下运行 SignOffline.exe，使用原签名。不要发送密钥、密码、签名目录或 DPAPI 文件。签名完成后只提交 ScoreBraille-release.apk。以下手动签名流程仍然可用。

1. 递增 Android 清单版本，更新 VERSION 和发布说明，等待主分支构建完成。下载并核对该次构建的 android-unsigned 和 offline-signing-library 产物及日志中的 SHA-256。仅使用来自 Google Maven 的已验证 apksig 库。
2. 在原签名 Windows 用户下运行 `./android/sign-windows.ps1 -Apk PATH/ScoreBraille-unsigned.apk -ApkSig PATH/apksig.jar`。私钥和 DPAPI 文件只保存在本机。请提前规划加密的离线恢复备份，DPAPI 与 Windows 用户环境绑定。已有签名时不要重新初始化，切勿上传密钥、密码或整个构建目录。
3. 确认输出证书与 `android/release-cert.sha256` 相符。将已签名的公开 APK 作为二进制 Git blob 上传至本仓库。更新 `.github/release.json` 中的标签、成功构建编号、对应源码提交、APK blob SHA 和 APK 的 SHA-256。合入 main 后，发布流程会比对签名前后的文件、证书及各平台网页资源，生成校验清单并发布到对应源码提交。

若要独立分发自己的版本，可在安全的构建环境中设置 `SB_KEYSTORE`（密钥库路径）、`SB_KEY_ALIAS`、`SB_STORE_PASS` 和 `SB_KEY_PASS`，运行 `python3 android/build.py --release`。输出为 `.build/android/ScoreBraille-release.apk`。保管好签名密钥以便后续覆盖更新。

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
