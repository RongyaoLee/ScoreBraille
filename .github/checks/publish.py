"""Publish checksummed builds after offline Android signing. Never upload keys."""
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import zipfile


def require(ok, reason):
    if not ok:
        raise SystemExit(reason)


def run(*args):
    return subprocess.check_output([str(x) for x in args], text=True).strip()


def read_assets(path, prefix):
    with zipfile.ZipFile(path) as archive:
        require(archive.testzip() is None, f"Corrupt archive {path}")
        require(len(set(archive.namelist())) == len(archive.namelist()), "Duplicate entries")
        paths = {n.replace("\\", "/"): n for n in archive.namelist()}
        require(len(paths) == len(archive.namelist()), "Ambiguous file paths")
        return {n[len(prefix):]: archive.read(original) for n, original in paths.items()
                if n.startswith(prefix) and not n.startswith("META-INF/") and not n.endswith("/")}


def desktop_matches(name, windows, source):
    if name.endswith((".js", ".css", ".html", ".svg", ".webmanifest")):
        return windows.replace(b"\r\n", b"\n") == source.replace(b"\r\n", b"\n")
    return windows == source


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    spec = json.loads(Path(".github/release.json").read_text(encoding="utf8"))
    tag = Path("VERSION").read_text().strip()
    require(re.fullmatch(r"v\d+\.\d+\.\d+(-[a-z0-9.]+)?", tag) and tag == spec["tag"], "Wrong release tag")
    run_id = str(int(spec["run"]))
    sha = spec["source"]
    blob = spec["signed_apk_blob"]
    require(all(re.fullmatch("[0-9a-f]{40}", s) for s in [blob, sha]), "Invalid commit or blob")
    result = json.loads(run("gh", "api", f"repos/{repo}/actions/runs/{run_id}"))
    require(result["head_branch"] == "main" and result["event"] in ("push","workflow_dispatch")
            and result["head_sha"] == sha and result["path"] == ".github/workflows/build.yml"
            and result["conclusion"] == "success", "Expected a successful build of the approved main commit")
    require(run("gh", "api", f"repos/{repo}/contents/VERSION?ref={sha}", "-H", "Accept: application/vnd.github.raw+json") == tag,
            "Build version mismatch")
    run("gh","run","download",run_id,"--dir","staged")
    root = Path("staged")
    apk = Path("ScoreBraille-release.apk")
    signed_blob = json.loads(run("gh", "api", f"repos/{repo}/git/blobs/{blob}"))
    require(signed_blob["encoding"] == "base64" and signed_blob["sha"] == blob, "Invalid APK blob")
    with apk.open("xb") as target:
        target.write(base64.b64decode(signed_blob["content"]))
    require(hashlib.sha256(apk.read_bytes()).hexdigest() == spec["signed_apk_sha256"], "Unexpected APK")
    buildtools = Path(os.environ["ANDROID_HOME"]) / "build-tools" / "35.0.0"
    certificate = run(buildtools / "apksigner","verify","--verbose","--print-certs",apk)
    print(certificate)
    expected = Path("android/release-cert.sha256").read_text().strip()
    require(re.fullmatch("[0-9a-f]{64}", expected) and
            re.findall(r"Signer #\d+ certificate SHA-256 digest: ([0-9a-f]+)", certificate)==[expected],
            "Wrong Android signing certificate")
    run(buildtools / "zipalign","-c","4",apk)
    details = run(buildtools / "aapt2","dump","badging",apk)
    require("package: name='io.github.rongyaolee.scorebraille'" in details
            and f"versionName='{tag[1:].split('-')[0]}'" in details and "application-debuggable" not in details,
            "Unexpected app identity, version or debug flag")
    signed = read_assets(apk, "")
    require(signed == read_assets(root/"android-unsigned"/"ScoreBraille-unsigned.apk", ""),
            "The app changed while signing")
    web=root/"web"/"ScoreBraille-web.zip"
    win=root/"windows"/"ScoreBraille-win-x64.zip"
    require((win.is_file() and web.is_file()), "Missing platform")
    app_web = {k[7:]: v for k,v in signed.items() if k.startswith("assets/")}
    bundle=read_assets(web, "")
    desktop=read_assets(win,"web/")
    require("index.html" in app_web and desktop.keys() == app_web.keys() and
            all(bundle.get(k)==v and desktop_matches(k, desktop[k], v) for k,v in app_web.items()),
            "Inconsistent bundled web app")
    files = [apk,web,win]
    manifest=Path("SHA256SUMS.txt")
    manifest.write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in files))
    print(manifest.read_text())
    mode = ["--prerelease","--latest=false"] if "-" in tag else ["--latest"]
    print(run("gh","release","create",tag,*files,manifest,"--target",sha,"--title",f"谱点 · ScoreBraille {tag}",
              "--notes-file","docs/release.md",*mode))


if __name__ == "__main__":
    main()
