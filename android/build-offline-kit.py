"""Build the Windows maintainer kit. No signing identity is needed in CI."""
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
tools = root / "android"
source = root / "sign-input"
out = root / "outputs" / "offline-signing"
apk_name = "ScoreBraille-unsigned.apk"
expected_lib = "c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89"


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(*args):
    subprocess.run([str(a) for a in args], check=True)


def build():
    tag = (root / "VERSION").read_text(encoding="utf-8").strip()
    run_id = os.environ.get("GITHUB_RUN_ID", "local")
    source_sha = os.environ.get("GITHUB_SHA", "local")
    if not re.fullmatch(r"(?:[0-9]{1,24}|local)", run_id) or not re.fullmatch(r"(?:[a-f0-9]{40}|local)", source_sha):
        raise ValueError("Unexpected build identifier")
    certificate = (tools / "release-cert.sha256").read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"v\d+\.\d+\.\d+(-[a-z0-9.]+)?", tag):
        raise ValueError("Unexpected version")
    if not re.fullmatch("[a-f0-9]{64}", certificate):
        raise ValueError("Unexpected release certificate")
    if sha(source / "library" / "apksig.jar") != expected_lib:
        raise ValueError("Unexpected Google apksig 8.7.3 library")
    out.mkdir(parents=True, exist_ok=False)
    for name in ("apksig.jar", "NOTICE", "LICENSE-2.0.txt"):
        shutil.copyfile(source / "library" / name, out / name)
    shutil.copyfile(source / "apk" / apk_name, out / apk_name)
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        run("javac", "-encoding", "UTF-8", "--release", "17", "-cp", out / "apksig.jar",
            "-d", temp, tools / "SignRelease.java")
        run("jar", "--create", "--file", out / "signer.jar", "-C", temp, "SignRelease.class")
        run("java", "-cp", os.pathsep.join(str(out / k) for k in ("signer.jar", "apksig.jar")),
            "SignRelease", "--check-runtime")
        constants = dict(Version=tag, RunId=run_id, Source=source_sha[:12], Certificate=certificate, Library=expected_lib,
                         Apk=sha(out / apk_name), Signer=sha(out / "signer.jar"))
        generated = temp / "Kit.cs"
        generated.write_text("internal static class Kit {\n" + "".join(
            '    internal const string %s = "%s";\n' % item for item in constants.items()
        ) + "}\n", encoding="ascii")
        compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
        exe = out / "SignOffline.exe"
        run(compiler, "/nologo", "/codepage:65001", "/target:winexe", "/platform:x64",
            "/reference:System.Windows.Forms.dll", "/reference:System.Security.dll",
            "/out:" + str(exe), generated, tools / "SignOffline.cs")
        # The non-interactive test path checks pins only. No keystore or DPAPI calls.
        run(exe, "--verify-inputs")
        test = temp / "modified"
        shutil.copytree(out, test)
        with (test / apk_name).open("ab") as changed:
            changed.write(b"test")
        if subprocess.run([str(test / "SignOffline.exe"), "--verify-inputs"]).returncode != 1:
            raise ValueError("Tampered input accepted")
    readme = """谱点 {version} 离线签名工具，仅供原签名维护者使用

构建编号 {run_id}，源代码版本 {source_sha}
请核对确认窗口中的构建编号和代码版本与本次下载一致。

1. 从自己仓库已核对的构建下载，完整解压到新的本机目录。核对构建日志中的 SignOffline.exe SHA-256。请勿从压缩包内直接运行。
2. 在原 Windows 账户下双击 SignOffline.exe。需要 Windows 10 或 11 x64、.NET Framework 4.8 和可信的 Java 17 或以上版本。若提示选择 Java，请选择已安装的 JDK 的 bin 文件夹内的 java.exe。
3. 若未找到原签名文件，请在本地对话框中选择原项目 .signing 文件夹内的 ScoreBraille-release.p12。与之配套的 ScoreBraille-release.dpapi 必须保留在原目录。核对版本、证书、APK 指纹和路径后确认。
4. 仅交回校验通过的 ScoreBraille-release.apk。不要上传 .p12、.dpapi、密码或目录。工具不会上传文件，也不会生成、替换签名密钥。

APK SHA-256  {apk}
原发布证书 SHA-256  {cert}
""".format(version=tag, run_id=run_id, source_sha=source_sha, apk=constants["Apk"], cert=certificate)
    (out / "README.txt").write_text(readme, encoding="utf-8-sig")
    for item in sorted(out.iterdir()):
        print(sha(item), item.name)
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as dest:
        print("version=" + tag, file=dest)


if __name__ == "__main__":
    build()
