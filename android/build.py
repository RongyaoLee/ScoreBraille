#!/usr/bin/env python3
"""Build the offline Android app using the Android SDK and Python's standard library."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
from uuid import uuid4
from xml.etree import ElementTree
from zipfile import ZipFile, ZIP_DEFLATED


HERE = Path(__file__).resolve().parent
WEB = HERE.parent / "web"
OUT = HERE.parent / ".build" / "android"
MANIFEST = HERE / "AndroidManifest.xml"
ANDROID = "{http://schemas.android.com/apk/res/android}"


def run(*args):
    print(">", Path(args[0]).name, flush=True)
    subprocess.run(list(map(str, args)), check=True)


def required(path):
    if not path.is_file():
        raise SystemExit(f"Missing {path}")
    return path


def jdk(name):
    home = os.environ.get("JAVA_HOME")
    if home:
        return required(Path(home) / "bin" / (name + (".exe" if os.name == "nt" else "")))
    return shutil.which(name) or required(Path(name))


def signing_args(release):
    if release:
        for var in ("SB_KEYSTORE", "SB_KEY_ALIAS", "SB_STORE_PASS", "SB_KEY_PASS"):
            if not os.environ.get(var):
                raise SystemExit(f"Missing environment variable {var} for release signing")
        return ["--ks", required(Path(os.environ["SB_KEYSTORE"])),
                "--ks-key-alias", os.environ["SB_KEY_ALIAS"],
                "--ks-pass", "env:SB_STORE_PASS", "--key-pass", "env:SB_KEY_PASS"]
    # The debug key never leaves the ignored build directory. Reuse it on local builds.
    key = OUT / "debug.p12"
    if not key.exists():
        run(jdk("keytool"), "-genkeypair", "-noprompt", "-storetype", "PKCS12",
            "-keystore", key, "-alias", "androiddebugkey", "-storepass", "android",
            "-keypass", "android", "-keyalg", "RSA", "-keysize", "2048",
            "-validity", "10000", "-dname", "CN=ScoreBraille Debug,O=Android,C=US")
    return ["--ks", key, "--ks-key-alias", "androiddebugkey",
            "--ks-pass", "pass:android", "--key-pass", "pass:android"]


def validate_apk(apk):
    with ZipFile(apk) as package:
        failed = package.testzip()
        if failed:
            raise SystemExit(f"Bad CRC in {failed}")
        if not package.read("classes.dex").startswith(b"dex\n"):
            raise SystemExit("Missing Dalvik code")
        package.getinfo("AndroidManifest.xml")
        package.getinfo("resources.arsc")
        for src in WEB.rglob("*"):
            rel = src.relative_to(WEB)
            if src.is_file() and not any(p.startswith(".") for p in rel.parts):
                if package.read("assets/" + rel.as_posix()) != src.read_bytes():
                    raise SystemExit(f"Packaged asset mismatch: {rel}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", default=os.environ.get("ANDROID_HOME")
                        or os.environ.get("ANDROID_SDK_ROOT"))
    parser.add_argument("--build-tools", default="35.0.0")
    signing = parser.add_mutually_exclusive_group()
    signing.add_argument("--release", action="store_true", help="use your own signing key")
    signing.add_argument("--unsigned", action="store_true",
                         help="build an aligned release APK for offline signing")
    args = parser.parse_args()
    if not args.sdk:
        parser.error("Set ANDROID_HOME or pass --sdk /path/to/sdk")
    sdk = Path(args.sdk).resolve()
    api = ElementTree.parse(MANIFEST).find("uses-sdk")
    min_api, target = (api.attrib[ANDROID + k + "SdkVersion"] for k in ("min", "target"))
    platform = required(sdk / "platforms" / f"android-{target}" / "android.jar")
    tools = sdk / "build-tools" / args.build_tools
    suffix = ".exe" if os.name == "nt" else ""
    aapt = required(tools / ("aapt2" + suffix))
    align = required(tools / ("zipalign" + suffix))
    d8 = required(tools / "lib" / "d8.jar")
    if not args.unsigned:
        signer = required(tools / "lib" / "apksigner.jar")
    java = jdk("java")
    for asset in ("index.html", "braille.js", "omr.js"):
        required(WEB / asset)
    OUT.mkdir(parents=True, exist_ok=True)
    mode = "release" if args.release or args.unsigned else "debug"
    output = OUT / f"ScoreBraille-{'unsigned' if args.unsigned else mode}.apk"
    # Inherit the build directory ACL on Windows, including under managed runners.
    work = OUT / ("work-" + uuid4().hex)
    work.mkdir()
    try:
        compiled, unsigned = work / "compiled.zip", work / "unsigned.apk"
        aligned, signed = work / "aligned.apk", work / "signed.apk"
        classes, jar = work / "classes", work / "classes.jar"
        classes.mkdir()
        run(aapt, "compile", "--dir", HERE / "res", "-o", compiled)
        run(aapt, "link", "-I", platform, "--manifest", MANIFEST, "-A", WEB,
            "-o", unsigned, compiled)
        run(jdk("javac"), "-encoding", "UTF-8", "--release", "8", "-classpath",
            platform, "-d", classes, *sorted((HERE / "src").rglob("*.java")))
        with ZipFile(jar, "w") as archive:
            for path in classes.rglob("*.class"):
                archive.write(path, path.relative_to(classes).as_posix())
        run(java, "-cp", d8, "com.android.tools.r8.D8", "--" + mode,
            "--lib", platform, "--min-api", min_api, "--output", work, jar)
        with ZipFile(unsigned, "a", compression=ZIP_DEFLATED) as package:
            package.write(work / "classes.dex", "classes.dex")
        run(align, "-f", "4", unsigned, aligned)
        apk = aligned
        if not args.unsigned:
            run(java, "-jar", signer, "sign", *signing_args(args.release),
                "--out", signed, aligned)
            run(java, "-jar", signer, "verify", "--verbose", "--print-certs", signed)
            apk = signed
        run(align, "-c", "4", apk)
        validate_apk(apk)
        apk.replace(output)
    finally:
        if work.resolve().parent == OUT.resolve():
            shutil.rmtree(work)
    print(f"{hashlib.sha256(output.read_bytes()).hexdigest()}  {output}")


if __name__ == "__main__":
    main()
