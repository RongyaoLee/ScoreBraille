// Audiveris runs as a separate, locally installed program. The web page cannot start it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed partial class ScoreBraille
{
    private readonly Button advanced = new Button {
        Dock = DockStyle.Top, Height = 40, TabIndex = 0, Enabled = false,
        UseVisualStyleBackColor = true, UseMnemonic = true
    };
    private CancellationTokenSource recognition;
    private bool closeAfterCancel;
    private const string Releases = "https://github.com/Audiveris/audiveris/releases/latest";
    private const int ImportLimit = 12 * 1024 * 1024;

    private void ConfigureRecognition()
    {
        Controls.Add(advanced);
        advanced.Click += RecognizeExternal;
        view.KeyDown += delegate(object sender, KeyEventArgs args) {
            if (args.KeyData != (Keys.Alt | Keys.A) || !advanced.Enabled) return;
            args.Handled = true;
            // Leave the WebView2 accelerator callback before opening native dialogs.
            BeginInvoke(new Action(advanced.PerformClick));
        };
        FormClosing += delegate(object sender, FormClosingEventArgs args) {
            if (recognition == null) return;
            args.Cancel = true;
            closeAfterCancel = true;
            recognition.Cancel();
        };
    }

    private void UpdateRecognitionButton()
    {
        advanced.Text = recognition == null
            ? Localized("高级识谱 · PDF / 图片（&Audiveris）  Alt+A",
                "Advanced PDF / image recognition with &Audiveris   Alt+A")
            : Localized("正在识谱 · 取消 &Audiveris  Alt+A", "Recognizing score · Cancel &Audiveris   Alt+A");
        advanced.AccessibleName = advanced.Text.Replace("&", "");
    }

    private string LocateAudiveris()
    {
        string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if (Path.IsPathRooted(programFiles))
        {
            string installed = Path.Combine(programFiles, "Audiveris", "Audiveris.exe");
            if (File.Exists(installed)) return installed;
        }
        DialogResult choice = MessageBox.Show(this, Localized(
            "未在默认目录找到 Audiveris。\n\n是 — 选择已安装的 Audiveris.exe\n否 — 打开官方发布页\n取消 — 返回谱点",
            "Audiveris was not found in Program Files.\n\nYes — Locate an installed Audiveris.exe\nNo — Open the official releases page\nCancel — Return to ScoreBraille"),
            "Audiveris", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Information);
        if (choice == DialogResult.No) OpenGitHub(Releases, true);
        if (choice != DialogResult.Yes) return null;
        using (var dialog = new OpenFileDialog {
            Title = Localized("选择可信的 Audiveris 安装程序文件", "Choose the installed Audiveris executable"),
            Filter = "Audiveris.exe|Audiveris.exe", RestoreDirectory = true, CheckFileExists = true
        })
        {
            if (dialog.ShowDialog(this) != DialogResult.OK) return null;
            string selected = Path.GetFullPath(dialog.FileName);
            if (!new Uri(selected).IsUnc && String.Equals(Path.GetFileName(selected),
                    "Audiveris.exe", StringComparison.OrdinalIgnoreCase)) return selected;
            MessageBox.Show(this, Localized("请从本机选择 Audiveris.exe。", "Choose Audiveris.exe on this PC."), Text);
            return null;
        }
    }

    private string PickScore(string executable)
    {
        using (var dialog = new OpenFileDialog {
            Title = Localized("选择交给 Audiveris 的谱图或 PDF", "Choose a score for Audiveris"),
            Filter = Localized("谱图或 PDF", "Score image or PDF") + "|*.pdf;*.png;*.jpg;*.jpeg;*.tif;*.tiff;*.bmp",
            CheckFileExists = true, RestoreDirectory = true
        })
        {
            if (dialog.ShowDialog(this) != DialogResult.OK) return null;
            string input = dialog.FileName;
            string extension = Path.GetExtension(input).ToLowerInvariant();
            if (Array.IndexOf(new[] {".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp"}, extension) == -1)
            {
                MessageBox.Show(this, Localized("请选择 PDF、PNG、JPEG、TIFF 或 BMP。",
                    "Choose a PDF, PNG, JPEG, TIFF or BMP file."), Text);
                return null;
            }
            string message = Localized(
                "使用以下程序在本机识别乐谱副本？请确认程序来自可信来源。\n\n",
                "Run this program on a local copy of the score? Only proceed if you trust the executable.\n\n")
                + executable + "\n\n" + Path.GetFileName(input) + "\n\n"
                + Localized("谱点不会上传文件。Audiveris 可能保留本地日志。完成后可另存或导入结果。",
                    "ScoreBraille does not upload the file. Audiveris may keep local logs. You can save or import the result.");
            return MessageBox.Show(this, message, "Audiveris", MessageBoxButtons.OKCancel,
                MessageBoxIcon.Information, MessageBoxDefaultButton.Button2) == DialogResult.OK ? input : null;
        }
    }

    internal static int RunRecognition(string executable, string source, string job, CancellationToken token)
    {
        // Give the external program an anonymized input path and a fresh output folder.
        string input = Path.Combine(job, "score" + Path.GetExtension(source).ToLowerInvariant());
        string output = Path.Combine(job, "export");
        Directory.CreateDirectory(output);
        File.Copy(source, input);
        File.SetAttributes(input, FileAttributes.Normal);
        token.ThrowIfCancellationRequested();
        var start = new ProcessStartInfo {
            FileName = executable, WorkingDirectory = Path.GetDirectoryName(executable),
            Arguments = "-batch -transcribe -export -output \"" + output + "\" -- \"" + input + "\"",
            UseShellExecute = false, CreateNoWindow = true, WindowStyle = ProcessWindowStyle.Hidden
        };
        using (var process = Process.Start(start))
        {
            var timer = Stopwatch.StartNew();
            while (!process.WaitForExit(250))
            {
                if (!token.IsCancellationRequested && timer.Elapsed < TimeSpan.FromMinutes(30)) continue;
                try { process.Kill(); }
                catch (InvalidOperationException) { /* Already exited. */ }
                if (!process.WaitForExit(5000)) throw new TimeoutException();
                token.ThrowIfCancellationRequested();
                throw new TimeoutException();
            }
            token.ThrowIfCancellationRequested();
            return process.ExitCode;
        }
    }

    internal static int CompareNatural(string left, string right)
    {
        if (ReferenceEquals(left, right)) return 0;
        if (left == null) return -1;
        if (right == null) return 1;
        var a = Regex.Matches(left, @"\d+|\D+");
        var b = Regex.Matches(right, @"\d+|\D+");
        int count = Math.Min(a.Count, b.Count);
        for (int i = 0; i < count; i++)
        {
            string sa = a[i].Value, sb = b[i].Value;
            bool na = char.IsDigit(sa[0]), nb = char.IsDigit(sb[0]);
            int cmp = na && nb
                ? (sa.TrimStart('0').Length != sb.TrimStart('0').Length
                    ? sa.TrimStart('0').Length.CompareTo(sb.TrimStart('0').Length)
                    : StringComparer.Ordinal.Compare(sa.TrimStart('0'), sb.TrimStart('0')))
                : StringComparer.OrdinalIgnoreCase.Compare(sa, sb);
            if (cmp != 0) return cmp;
        }
        return a.Count != b.Count ? a.Count.CompareTo(b.Count) : StringComparer.OrdinalIgnoreCase.Compare(left, right);
    }

    internal static void FindExports(string folder, List<string> files)
    {
        if ((File.GetAttributes(folder) & FileAttributes.ReparsePoint) != 0) return;
        foreach (string path in Directory.EnumerateFileSystemEntries(folder))
        {
            var flags = File.GetAttributes(path);
            if ((flags & FileAttributes.ReparsePoint) != 0) continue;
            if ((flags & FileAttributes.Directory) != 0) FindExports(path, files);
            else
            {
                string ext = Path.GetExtension(path).ToLowerInvariant();
                if ((ext == ".mxl" || ext == ".musicxml" || ext == ".xml") &&
                        new FileInfo(path).Length > 0) files.Add(path);
            }
        }
    }

    private int ChooseExport(List<string> files, string title)
    {
        using (var dialog = new Form {
            Text = Localized("Audiveris · 校对识谱结果", "Audiveris · Review recognition results"),
            StartPosition = FormStartPosition.CenterParent, MinimizeBox = false, MaximizeBox = false,
            AutoScaleMode = AutoScaleMode.Dpi, ClientSize = new Size(540, 300), MinimumSize = new Size(440, 295)
        })
        {
            var label = new Label { Dock = DockStyle.Top, Height = 78, Padding = new Padding(10),
                Text = Localized("请核对音符和节奏。导入会替换当前乐谱。可先逐份另存结果，关闭窗口后会清理临时文件。",
                    "Check pitches and rhythms. Import replaces the current score. Save any results you want to keep before closing this window. Temporary files will be removed.") };
            var list = new ListBox { Dock = DockStyle.Fill, TabIndex = 0, IntegralHeight = false,
                HorizontalScrollbar = true, AccessibleName = Localized("识谱结果", "Recognition results") };
            foreach (string path in files) list.Items.Add(Path.GetFileName(path));
            list.SelectedIndex = 0;
            var bar = new FlowLayoutPanel { Dock = DockStyle.Bottom, AutoSize = true, Padding = new Padding(6), TabIndex = 1 };
            var import = new Button { Text = Localized("导入(&I)", "&Import"), AutoSize = true, DialogResult = DialogResult.OK };
            var save = new Button { Text = Localized("另存副本(&S)…", "&Save a copy…"), AutoSize = true };
            var cancel = new Button { Text = Localized("关闭", "Close"), AutoSize = true, DialogResult = DialogResult.Cancel };
            save.Click += delegate {
                string file = files[list.SelectedIndex];
                string ext = Path.GetExtension(file);
                using (var picker = new SaveFileDialog {
                    Filter = "MusicXML|*" + ext, OverwritePrompt = true, RestoreDirectory = true,
                    FileName = title + (files.Count > 1 ? "-" + (list.SelectedIndex + 1) : "") + ext
                })
                {
                    if (picker.ShowDialog(dialog) != DialogResult.OK) return;
                    try
                    {
                        if (!String.Equals(Path.GetExtension(picker.FileName), ext, StringComparison.OrdinalIgnoreCase))
                            throw new IOException();
                        File.Copy(file, picker.FileName, true);
                        MessageBox.Show(dialog, Localized("已保存副本。", "Copy saved."), Text);
                    }
                    catch (Exception)
                    {
                        MessageBox.Show(dialog, Localized("请保留原扩展名，并确认保存位置可写。",
                            "Keep the original extension and choose a writable folder."), Text);
                    }
                }
            };
            bar.Controls.AddRange(new Control[] { import, save, cancel });
            dialog.Controls.AddRange(new Control[] { list, label, bar });
            dialog.AcceptButton = import;
            dialog.CancelButton = cancel;
            list.SelectedIndexChanged += delegate {
                import.Enabled = list.SelectedIndex >= 0 && new FileInfo(files[list.SelectedIndex]).Length <= ImportLimit;
            };
            import.Enabled = new FileInfo(files[0]).Length <= ImportLimit;
            if (files.Exists(file => new FileInfo(file).Length > ImportLimit))
                label.Text = Localized("超过 12 MB 的文件只能另存。导入会替换当前乐谱，关闭窗口会清理临时文件。",
                    "Files over 12 MB can only be saved. Import replaces your current score. Temporary files are removed on close.");
            return dialog.ShowDialog(this) == DialogResult.OK ? list.SelectedIndex : -1;
        }
    }

    internal static string ImportScript(string path, string displayName)
    {
        if (new FileInfo(path).Length > ImportLimit) throw new InvalidDataException();
        // Only base64 literals enter the script, never raw filenames or MusicXML.
        string data = Convert.ToBase64String(File.ReadAllBytes(path));
        string name = Convert.ToBase64String(Encoding.UTF8.GetBytes(displayName));
        return "typeof window.importAudiveris==='function' && (window.importAudiveris('" + data
            + "',new TextDecoder().decode(Uint8Array.from(atob('" + name + "'),c=>c.charCodeAt(0)))),true)";
    }

    private async void RecognizeExternal(object sender, EventArgs args)
    {
        if (recognition != null)
        {
            advanced.Enabled = false;
            recognition.Cancel();
            return;
        }
        string parent = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ScoreBraille", "TemporaryScores");
        string job = Path.Combine(parent, Guid.NewGuid().ToString("N"));
        try
        {
            string executable = LocateAudiveris();
            if (executable == null) return;
            string source = PickScore(executable);
            if (source == null) return;
            recognition = new CancellationTokenSource();
            UpdateRecognitionButton();
            advanced.Focus();
            CancellationToken token = recognition.Token;
            int exit = await Task.Run(() => RunRecognition(executable, source, job, token));
            token.ThrowIfCancellationRequested();
            advanced.Enabled = false;
            var files = new List<string>();
            FindExports(Path.Combine(job, "export"), files);
            files.Sort(CompareNatural);
            if (exit != 0 || files.Count == 0)
            {
                MessageBox.Show(this, Localized(
                    "Audiveris 未能完成识谱。请检查扫描清晰度，或在 Audiveris 中打开并校对后导出 MusicXML。退出码 ",
                    "Audiveris could not transcribe this score. Check the scan, or review it in Audiveris and export MusicXML. Exit code ") + exit,
                    Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            string title = Path.GetFileNameWithoutExtension(source);
            int selected = ChooseExport(files, title);
            if (selected < 0) return;
            string file = files[selected];
            string script = await Task.Run(() => ImportScript(file, title + Path.GetExtension(file)));
            token.ThrowIfCancellationRequested();
            if (view.Source == null || !IsLocal(view.Source) || await view.ExecuteScriptAsync(script) != "true")
                throw new InvalidDataException();
        }
        catch (OperationCanceledException) { /* Cancelled by the user. */ }
        catch (TimeoutException)
        {
            MessageBox.Show(this, Localized("识谱超时，请分成较少页数后重试。", "Recognition timed out. Try fewer pages."), Text);
        }
        catch (Exception ex)
        {
            MessageBox.Show(this, Localized("无法完成识谱，请检查 Audiveris 和文件权限。", "Check the Audiveris installation and file permissions.")
                + "\n" + ex.Message, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
        finally
        {
            if (recognition != null)
            {
                recognition.Dispose();
                recognition = null;
                try
                {
                    if (Directory.Exists(job) && String.Equals(Path.GetDirectoryName(Path.GetFullPath(job)),
                        Path.GetFullPath(parent), StringComparison.OrdinalIgnoreCase)) Directory.Delete(job, true);
                }
                catch (Exception)
                {
                    MessageBox.Show(this, Localized("临时文件清理失败，请检查此目录：", "Temporary files may remain in this folder")
                        + "\n" + job, Text);
                }
                UpdateRecognitionButton();
                advanced.Enabled = true;
                if (closeAfterCancel) Close();
                else view.Focus();
            }
        }
    }
}
