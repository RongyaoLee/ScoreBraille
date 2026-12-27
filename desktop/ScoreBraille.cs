// Build with the .NET Framework compiler (C# 5) via build.ps1.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("谱点 · ScoreBraille")]
[assembly: AssemblyProduct("ScoreBraille")]
[assembly: AssemblyDescription("五线谱转音乐盲文")]
[assembly: AssemblyVersion("0.1.0.0")]

internal sealed class ScoreBraille : Form
{
    private const string Host = "app.scorebraille.local";
    private readonly bool smoke;
    private readonly WebView2 view;
    private readonly Timer startup = new Timer();
    private int status = 1;

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (var window = new ScoreBraille(args.Length == 1 && args[0] == "--smoke-test"))
        {
            Application.Run(window);
            return window.status;
        }
    }

    private ScoreBraille(bool test)
    {
        smoke = test;
        Text = "谱点 · 五线谱转音乐盲文";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        MinimumSize = new Size(420, 420);
        var bounds = Screen.PrimaryScreen.WorkingArea;
        ClientSize = new Size(Math.Min(1240, bounds.Width - 52), Math.Min(848, bounds.Height - 84));
        if (smoke) { ShowInTaskbar = false; Opacity = 0; }
        view = new WebView2 { Dock = DockStyle.Fill, AccessibleName = "谱点" };
        Controls.Add(view);
        startup.Interval = 30000;
        startup.Tick += delegate { Fail(2, "页面启动超时。请检查应用文件和 WebView2 运行时。"); };
        FormClosed += delegate { startup.Dispose(); };
    }

    private void Fail(int code, string message)
    {
        if (IsDisposed || Disposing) return;
        startup.Stop();
        status = code;
        if (smoke)
        {
            try { File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "smoke-error.txt"), message); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
        else
        {
            string page = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web", "index.html");
            if (!File.Exists(page))
                MessageBox.Show(this, message, "谱点", MessageBoxButtons.OK, MessageBoxIcon.Error);
            else if (MessageBox.Show(this, message + "\n\n是否用默认浏览器打开本地版谱点？",
                "谱点", MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
            {
                try
                {
                    Process.Start(new ProcessStartInfo(page) { UseShellExecute = true });
                    status = 0;
                }
                catch (Exception ex)
                {
                    MessageBox.Show(this, "请手动打开 web 文件夹中的 index.html。\n" + ex.Message,
                        Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
            }
        }
        Close();
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string assets = Path.Combine(root, "web");
            if (!File.Exists(Path.Combine(assets, "index.html")))
            {
                Fail(3, "缺少 web 文件夹。请将整个压缩包解压后再运行 ScoreBraille.exe。");
                return;
            }
            startup.Start();
            string profile = smoke
                ? Path.GetFullPath(Path.Combine(root, "..", "test-profile"))
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ScoreBraille", "UserData");
            Directory.CreateDirectory(profile);
            var env = await CoreWebView2Environment.CreateAsync(null, profile);
            if (IsDisposed || Disposing) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed || Disposing) return;
            var web = view.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsWebMessageEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.SetVirtualHostNameToFolderMapping(Host, assets, CoreWebView2HostResourceAccessKind.Deny);
            web.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args) {
                Uri url;
                if (Uri.TryCreate(args.Uri, UriKind.Absolute, out url) && IsLocal(url)) return;
                args.Cancel = true;
                OpenGitHub(args.Uri, args.IsUserInitiated);
            };
            web.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args) {
                args.Handled = true;
                OpenGitHub(args.Uri, args.IsUserInitiated);
            };
            web.NavigationCompleted += Loaded;
            web.Navigate("https://" + Host + "/index.html");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            Fail(4, "需要 Microsoft Edge WebView2 运行时。请从微软官网下载 Evergreen x64 运行时后重试。");
        }
        catch (Exception ex)
        {
            Fail(5, smoke ? ex.ToString() :
                "无法启动谱点。请确认已完整解压文件，且已安装 WebView2 运行时。\n" + ex.Message);
        }
    }

    private static bool IsLocal(Uri url)
    {
        return url.Scheme == Uri.UriSchemeHttps && url.IsDefaultPort &&
            url.UserInfo.Length == 0 && url.Host == Host &&
            (url.AbsolutePath == "/" || url.AbsolutePath == "/index.html");
    }

    private void OpenGitHub(string address, bool userAction)
    {
        Uri url;
        if (!userAction || smoke || !Uri.TryCreate(address, UriKind.Absolute, out url) ||
            url.Scheme != Uri.UriSchemeHttps || !url.IsDefaultPort ||
            url.UserInfo.Length != 0 || url.Host != "github.com") return;
        try { Process.Start(new ProcessStartInfo(url.AbsoluteUri) { UseShellExecute = true }); }
        catch (Exception ex)
        {
            MessageBox.Show(this, "无法打开默认浏览器。\n" + ex.Message, Text,
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private async void Loaded(object sender, CoreWebView2NavigationCompletedEventArgs args)
    {
        if (!args.IsSuccess)
        {
            if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                Fail(6, "未能载入本机页面。请检查 web 文件夹。");
            return;
        }
        if (!smoke)
        {
            startup.Stop();
            status = 0;
            view.Focus();
            return;
        }
        try
        {
            // Exercise the actual bundled JavaScript in the installed runtime.
            string ok = await view.ExecuteScriptAsync(
                "location.origin === 'https://" + Host + "' && " +
                "typeof StaffOMR.recognize === 'function' && " +
                "BrailleMusic.convert(StaffOMR.toMusicXML([{step:'C',octave:4,type:'whole'}])).brf.length > 0 && " +
                "!!document.querySelector('#import') && !!document.querySelector('#image') && " +
                "document.querySelector('#chips').childElementCount > 0");
            if (IsDisposed || Disposing) return;
            if (ok != "true") { Fail(7, "脚本自检失败。"); return; }
            startup.Stop();
            status = 0;
            Close();
        }
        catch (Exception ex) { Fail(8, ex.Message); }
    }
}
