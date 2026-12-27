# 谱点 Windows 桌面版

## English quick start

1. Extract the full `ScoreBraille-win-x64.zip` archive. Keep the DLLs and `web` folder alongside `ScoreBraille.exe`, then double-click it. No administrator access is needed.
2. Use 64-bit Windows 10 or 11 with .NET Framework 4.6.2 or later and the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). If the app cannot start, open `web/index.html` in your browser.
3. Select English in the app. Try the sample first, then import a score image, MusicXML or MXL. Check pitches and durations before exporting. For spoken guidance, install a matching system voice.
4. Look for exported files in Downloads. Export your work before closing the window. The app uses a separate WebView2 profile in `%LOCALAPPDATA%\ScoreBraille\UserData`. Links to GitHub open in your default browser.

To build from source, run `.\desktop\build.ps1` in PowerShell from the repository root. Use `-SmokeTest` to verify the packaged page and a sample transcription. The output is `outputs/ScoreBraille-win-x64.zip`.

### Optional PDF and image recognition

For multi-page scores or more complex notation, install [Audiveris for Windows](https://github.com/Audiveris/audiveris/releases/latest) separately. See the [official installation guide](https://audiveris.github.io/audiveris/_pages/tutorials/install/binaries/) and [command-line reference](https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/).

1. Press **Alt+A** or select the Audiveris button at the top. If needed, point the file picker to a trusted local installation of `Audiveris.exe`.
2. Choose a PDF, PNG, JPEG, TIFF or BMP and confirm the program and filename. You can press **Alt+A** again to cancel. Large books may need splitting into smaller files. Jobs time out after 30 minutes.
3. Use the arrow keys to select a result. Choose **Save a copy** for each movement you want to keep. **Import** opens the selected score in ScoreBraille, replacing the current score. Files over 12 MB can only be saved. Check the transcription in a notation editor before relying on it.

ScoreBraille passes a local copy to the separate Audiveris program. It removes the temporary job folder on normal completion or cancellation. Audiveris may keep its own logs. After an unexpected shutdown, temporary files can remain in `%LOCALAPPDATA%\ScoreBraille\TemporaryScores`.

## 中文快速入门

将 `ScoreBraille-win-x64.zip` 解压到普通文件夹。保留同目录下的 DLL 和 `web` 文件夹，双击 `ScoreBraille.exe` 即可。无需管理员权限。

建议在 64 位 Windows 10 或 11 上使用，并安装 .NET Framework 4.6.2 或更高版本及 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。安装运行时后，识谱和盲文转换可在本机离线完成。切换界面语言时，窗口标题和应用内提示同步切换。朗读需安装对应的中文或英文语音。

首次打开可用示例检查盲文和听读。选择“导入乐谱”导入图片或 MusicXML，确认谱号和拍号，校对后导出。导出文件由 WebView2 的下载功能保存，请查看下载栏或系统“下载”目录。关闭窗口前请导出需要保留的结果。

如 WebView2 启动失败，可按提示在默认浏览器中打开本地页面，也可手动打开同目录的 `web/index.html`。

应用在 `%LOCALAPPDATA%\ScoreBraille\UserData` 中存放独立的 WebView2 用户数据。程序将 `https://app.scorebraille.local/` 映射到安装目录中的网页资源，GitHub 链接由系统默认浏览器打开。

### 可选的 PDF 与图片高级识谱

多页或较复杂的印刷谱可借助单独安装的 [Audiveris Windows 版](https://github.com/Audiveris/audiveris/releases/latest) 识别。谱点不会自动下载或安装其他程序。

1. 按 **Alt+A** 或点顶部“高级识谱”。若未找到默认安装，可手动选择可信的本机 `Audiveris.exe`。
2. 选择 PDF、PNG、JPEG、TIFF 或 BMP，核对程序路径与文件名后确认。再次按 **Alt+A** 可取消。每次最长运行 30 分钟，页数较多时可拆分处理。
3. 用方向键选择识谱结果。多乐章可逐份“另存副本”。“导入”会替换当前乐谱，超过 12 MB 的文件仅支持另存。请在制谱软件中校对音高、节奏、声部和其他符号。

谱点把乐谱副本交给本机 Audiveris 处理，在正常完成或取消后清理临时目录。Audiveris 可能保留自己的运行日志。意外退出后，临时文件可能留在 `%LOCALAPPDATA%\ScoreBraille\TemporaryScores`。

## 从源代码构建

在仓库根目录用 PowerShell 5.1 或更新版本运行以下命令。构建脚本使用系统中的 .NET Framework 编译器，从 NuGet 下载并校验固定版本的 WebView2 SDK。输出文件为 `outputs/ScoreBraille-win-x64.zip`。

```powershell
.\desktop\build.ps1
```

已安装 WebView2 运行时的桌面系统可加 `-SmokeTest` 验证本地页面加载和 MusicXML 转盲文。构建机离线时，先将 Microsoft.Web.WebView2 1.0.4402.50 的 NuGet 包解压，再通过 `-SdkPath` 指向含有 `lib` 和 `runtimes` 的目录。

```powershell
.\desktop\build.ps1 -SdkPath .\vendor\webview2 -SmokeTest
```

分发包保留 WebView2 的许可证及第三方声明。运行时需独立安装。
