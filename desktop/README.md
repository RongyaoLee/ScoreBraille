# 谱点 Windows 桌面版

将 `ScoreBraille-win-x64.zip` 解压到普通文件夹。保留同目录下的 DLL 和 `web` 文件夹，双击 `ScoreBraille.exe` 即可。无需管理员权限。

建议在 64 位 Windows 10 或 11 上使用，并安装 .NET Framework 4.6.2 或更高版本及 [Microsoft Edge WebView2 Evergreen 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。安装运行时后，识谱和盲文转换可在本机离线完成。朗读功能取决于系统提供的中文声音。

首次打开可用示例检查盲文和听读。选择“导入乐谱”导入图片或 MusicXML，确认谱号和拍号，校对后导出。导出文件由 WebView2 的下载功能保存，请查看下载栏或系统“下载”目录。关闭窗口前请导出需要保留的结果。

如 WebView2 启动失败，可按提示在默认浏览器中打开本地页面，也可手动打开同目录的 `web/index.html`。

应用在 `%LOCALAPPDATA%\ScoreBraille\UserData` 中存放独立的 WebView2 用户数据。程序将 `https://app.scorebraille.local/` 映射到安装目录中的网页资源，GitHub 链接由系统默认浏览器打开。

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
