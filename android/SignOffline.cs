// Windows Forms, .NET Framework 4.x. The builder generates Kit constants.
// The only production path is an explicit desktop confirmation by the owner.
using System;
using System.Diagnostics;
using System.IO;
using System.Security.Cryptography;
using System.Windows.Forms;

internal static class SignOffline {
    const string Key = "ScoreBraille-release.p12";
    const string Secret = "ScoreBraille-release.dpapi";
    const string In = "ScoreBraille-unsigned.apk";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Title = "谱点 " + Kit.Version + " · 离线签名";

    static void Require(bool ok, string message) {
        if (!ok) throw new InvalidOperationException(message);
    }

    static FileStream Check(string name, string expected) {
        var file = File.Open(Path.Combine(Root, name), FileMode.Open, FileAccess.Read, FileShare.Read);
        try {
            using (var alg = SHA256.Create()) {
                string hex = BitConverter.ToString(alg.ComputeHash(file)).Replace("-", "").ToLowerInvariant();
                Require(hex == expected, name + " 校验失败。请重新下载并完整解压原始工具包。");
            }
            return file;
        } catch {
            file.Dispose();
            throw;
        }
    }

    static string Pick(string prompt, string name) {
        using (var dialog = new OpenFileDialog()) {
            dialog.Title = prompt;
            dialog.FileName = name;
            dialog.Filter = name + "|" + name;
            dialog.RestoreDirectory = true;
            if (dialog.ShowDialog() != DialogResult.OK) return null;
            string file = Path.GetFullPath(dialog.FileName);
            Require(String.Equals(Path.GetFileName(file), name, StringComparison.OrdinalIgnoreCase)
                && !file.StartsWith(@"\\") && new DriveInfo(Path.GetPathRoot(file)).DriveType != DriveType.Network,
                "请选择本机上的 " + name + "。");
            return file;
        }
    }

    static string Java() {
        string program = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string home = Environment.GetEnvironmentVariable("JAVA_HOME");
        if (!String.IsNullOrWhiteSpace(home) && home.StartsWith(program + @"\", StringComparison.OrdinalIgnoreCase)) {
            string f = Path.GetFullPath(Path.Combine(home, @"bin\java.exe"));
            if (f.StartsWith(program + @"\", StringComparison.OrdinalIgnoreCase) && File.Exists(f)) return f;
        }
        string studio = Path.Combine(program, @"Android\Android Studio\jbr\bin\java.exe");
        if (File.Exists(studio)) return studio;
        foreach (string vendor in new [] {"Eclipse Adoptium", "Java", "Microsoft", "Amazon Corretto"}) {
            string path = Path.Combine(program, vendor);
            if (!Directory.Exists(path)) continue;
            string[] jdks = Directory.GetDirectories(path, "jdk*");
            Array.Sort(jdks, StringComparer.OrdinalIgnoreCase);
            Array.Reverse(jdks);
            foreach (string jdk in jdks) {
                string f = Path.Combine(jdk, @"bin\java.exe");
                if (File.Exists(f) && FileVersionInfo.GetVersionInfo(f).FileMajorPart >= 17) return f;
            }
        }
        return Pick("请选择可信的 Java 17 或更高版本安装目录中的 bin\\java.exe", "java.exe");
    }

    static string FindKey() {
        // Look only in an adjacent project directory. Never enumerate keys.
        var folder = new DirectoryInfo(Root);
        for (int i=0; folder != null && i<3; i++, folder=folder.Parent) {
            var f = Path.Combine(folder.FullName, ".signing", Key);
            if (File.Exists(f) && File.Exists(Path.Combine(Path.GetDirectoryName(f), Secret))) return f;
        }
        return Pick("仅本机打开原仓库 .signing 目录中的 " + Key, Key);
    }

    static string Quote(string value) {
        Require(!value.Contains("\""), "路径无效。");
        return "\"" + value + "\"";
    }

    static void Run(string java, string args, byte[] secret) {
        var start = new ProcessStartInfo(java,
            "-cp signer.jar;apksig.jar SignRelease " + args) {
            UseShellExecute = false, CreateNoWindow = true,
            WorkingDirectory = Root, RedirectStandardInput = true
        };
        foreach (string k in new [] {"JAVA_TOOL_OPTIONS","_JAVA_OPTIONS","JDK_JAVA_OPTIONS",
                                     "CLASSPATH","SB_LOCAL_PASSPHRASE"})
            start.EnvironmentVariables.Remove(k);
        using (var p = Process.Start(start)) {
            using (Stream pipe = p.StandardInput.BaseStream) {
                if (secret != null) pipe.Write(secret, 0, secret.Length);
            }
            p.WaitForExit();
            Require(p.ExitCode == 0, secret == null
                ? "Java 运行环境检查失败。请使用 Java 17 或更新版本。"
                : "签名或验证失败。请核对原签名证书、密钥文件和写入权限。");
        }
    }

    static int Sign() {
        string result = Path.Combine(Root, "ScoreBraille-release.apk");
        Require(!File.Exists(result), "签名结果文件已存在。请另存已有 APK 或把工具重新解压到空目录。");
        string java = Java();
        if (java == null) return 1;
        try {
            Run(java, "--check-runtime", null);
        } catch (InvalidOperationException) {
            java = Pick("当前 Java 不兼容，请选择可信的 Java 17 或更高版本的 bin\\java.exe", "java.exe");
            if (java == null) return 1;
            Run(java, "--check-runtime", null);
        }
        string key = FindKey();
        if (key == null) return 1;
        string dpapi = Path.Combine(Path.GetDirectoryName(key), Secret);
        Require(File.Exists(dpapi), "请确认原签名目录内有配套的 " + Secret + "。");
        string prompt = "为谱点 " + Kit.Version + " 签名？\n构建 " + Kit.RunId + " · " + Kit.Source +
            "\n\n原签名文件\n" + key +
            "\n\nJava\n" + java + "\n\nAPK SHA-256\n" + Kit.Apk +
            "\n\n原证书 SHA-256\n" + Kit.Certificate +
            "\n\n仅限原 Windows 用户，操作在本机完成。请确认以上程序和文件均来自可信位置。";
        if (MessageBox.Show(prompt, Title, MessageBoxButtons.OKCancel,
                MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.OK) return 1;

        string temp = Path.Combine(Root, Path.GetRandomFileName() + ".apk");
        byte[] raw = ProtectedData.Unprotect(File.ReadAllBytes(dpapi), null, DataProtectionScope.CurrentUser);
        try {
            Require(raw.Length == 36, "原签名凭据格式不匹配。");
            Run(java, Quote(key) + " scorebraille " + In + " " + Quote(temp) + " " + Kit.Certificate, raw);
            File.Move(temp, result);
        } finally {
            Array.Clear(raw, 0, raw.Length);
            if (File.Exists(temp)) File.Delete(temp);
        }
        string digest;
        using (var apk = File.OpenRead(result))
        using (var hash = SHA256.Create()) {
            digest = BitConverter.ToString(hash.ComputeHash(apk)).Replace("-", "").ToLowerInvariant();
        }
        MessageBox.Show("谱点 " + Kit.Version + " 已通过原证书及 Android v1、v2、v3 签名校验。" +
            "\n构建 " + Kit.RunId + " · " + Kit.Source + "\n只需交回这个 APK\n" + result +
            "\n\n签名后 SHA-256\n" + digest + "\n切勿发送密钥、凭据或整个目录。", Title);
        return 0;
    }

    [STAThread]
    static int Main(string[] args) {
        bool test = args.Length == 1 && args[0] == "--verify-inputs";
        if (args.Length != 0 && !test) return 2;
        try {
            using (Check(In, Kit.Apk))
            using (Check("signer.jar", Kit.Signer))
            using (Check("apksig.jar", Kit.Library)) {
                if (test) return 0;
                return Sign();
            }
        } catch (Exception ex) {
            if (!test) {
                string message = ex is InvalidOperationException ? ex.Message :
                    "无法完成签名。请确认正在使用原 Windows 账户、可信的 Java 17 及可写的解压目录。";
                MessageBox.Show(message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            return 1;
        }
    }
}
