using System;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Security.Cryptography;

internal static class ScoreBrailleOffline {
    static string Hash(byte[] data) {
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "").ToLowerInvariant();
    }
    static string Q(string arg) { return "\"" + arg + "\""; }
    static int Main() {
        try {
            string here = AppDomain.CurrentDomain.BaseDirectory;
            string root = Path.GetFullPath(Path.Combine(here, "..", ".."));
            string jar = Path.Combine(root, ".build", "publish", "apksig.jar");
            string keystore = Path.Combine(root, ".signing", "ScoreBraille-release.p12");
            string local = Path.Combine(root, ".signing", "ScoreBraille-release.dpapi");
            string read = Path.Combine(here, "unsigned.b64");
            string unsignedFile = Path.Combine(here, "ScoreBraille-unsigned.apk");
            string signed = Path.Combine(here, "outputs", "ScoreBraille-0.3.7.apk");
            string transfer = Path.Combine(here, "outputs", "ScoreBraille-0.3.7-signed.txt");
            string source = Path.Combine(here, "native", "SignRelease.java");
            Console.WriteLine("Checking the pinned public APK and Google apksig library...");
            byte[] payload = Convert.FromBase64String(File.ReadAllText(read));
            if (Hash(payload) != "c52755b4c73eaf19b71b7ca9f456a93c76eb72559894d9df818f278648a3128f" ||
                Hash(File.ReadAllBytes(jar)) != "c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89")
                throw new InvalidDataException("APK or signing library hash mismatch.");
            if (!File.Exists(keystore) || !File.Exists(local)) throw new FileNotFoundException("Original Windows signing identity not found.");
            Directory.CreateDirectory(Path.GetDirectoryName(signed));
            File.WriteAllBytes(unsignedFile, payload);
            string javaHome = Environment.GetEnvironmentVariable("JAVA_HOME");
            string java = "java.exe";
            if (!String.IsNullOrEmpty(javaHome) && File.Exists(Path.Combine(javaHome,"bin","java.exe")))
                java = Path.Combine(javaHome,"bin","java.exe");
            string args = "-cp " + Q(jar) + " " + Q(source) + " " + Q(keystore) + " scorebraille " + Q(unsignedFile) + " " + Q(signed);
            var start = new ProcessStartInfo(java, args);
            start.UseShellExecute = false;
            start.RedirectStandardInput = true;
            start.WorkingDirectory = here;
            byte[] bytes = ProtectedData.Unprotect(File.ReadAllBytes(local), null, DataProtectionScope.CurrentUser);
            try {
                using (var proc = Process.Start(start)) {
                    proc.StandardInput.WriteLine(Convert.ToBase64String(bytes));
                    proc.StandardInput.Close();
                    proc.WaitForExit();
                    if (proc.ExitCode != 0) throw new InvalidOperationException("Android signing failed. Requires JDK 17 or later.");
                }
            } finally { Array.Clear(bytes, 0, bytes.Length); }
            byte[] data = File.ReadAllBytes(signed);
            string body = "ScoreBraille-0.3.7.apk " + Hash(data) + "\r\n" + Convert.ToBase64String(data,Base64FormattingOptions.InsertLineBreaks);
            File.WriteAllText(transfer,body,Encoding.ASCII);
            Console.WriteLine("Success. Return ONLY the selected ScoreBraille-0.3.7-signed.txt");
            Console.WriteLine(transfer);

            return 0;
        } catch (Exception e) {
            Console.Error.WriteLine("Signing stopped. " + e.Message);
            return 1;
        }
    }
}
