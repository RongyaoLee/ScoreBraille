"""Publish checksummed bundles. Android distribution requires offline signing."""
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


def verify_signed(spec, repo, root):
    tag = spec["tag"]
    blob = spec["signed_apk_blob"]
    require(re.fullmatch("[0-9a-f]{40}", blob), "Invalid APK blob")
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
    for scheme in ("v1", "v2", "v3"):
        require(re.search(rf"^Verified using {scheme} scheme .*: true$", certificate, re.M),
                f"Missing Android {scheme} signing scheme")
    run(buildtools / "zipalign","-c","4",apk)
    details = run(buildtools / "aapt2","dump","badging",apk)
    manifest = run("gh","api", f"repos/{repo}/contents/android/AndroidManifest.xml?ref={spec['source']}",
                   "-H","Accept: application/vnd.github.raw+json")
    code = re.search(r'android:versionCode="(\d+)"', manifest)
    require(code and f"versionCode='{code[1]}'" in details and
            "package: name='io.github.rongyaolee.scorebraille'" in details
            and f"versionName='{tag[1:].split('-')[0]}'" in details and "application-debuggable" not in details,
            "Unexpected app identity, version or debug flag")
    signed = read_assets(apk, "")
    require(signed == read_assets(root/"android-unsigned"/"ScoreBraille-unsigned.apk", ""),
            "The app changed while signing")
    return apk, signed


def add_android(repo, tag, sha, apk, web, win, manifest):
    """Only extend the verified portable release. Never replace app binaries."""
    ref = json.loads(run("gh", "api", f"repos/{repo}/git/ref/tags/{tag}"))
    require(ref["object"]["sha"] == sha, "The release tag changed")
    release = json.loads(run("gh", "api", f"repos/{repo}/releases/tags/{tag}"))
    require(not release["draft"] and not release.get("immutable"), "Release cannot be extended")
    current = {item["name"] for item in release["assets"]}
    expected = {web.name, win.name, manifest.name}
    require(current in (expected, expected | {apk.name}), "Unexpected existing assets")
    run("gh", "release", "download", tag, "--dir", "existing")
    folder = Path("existing")
    for item in (web, win):
        require((folder / item.name).read_bytes() == item.read_bytes(), "Package mismatch")
    if apk.name in current:
        require((folder / apk.name).read_bytes() == apk.read_bytes(), "A different APK exists")
    else:
        run("gh", "release", "upload", tag, apk)
    if (folder / manifest.name).read_bytes() != manifest.read_bytes():
        run("gh", "release", "upload", tag, manifest, "--clobber")
    print(run("gh", "release", "edit", tag, "--notes-file", "docs/release.md"))


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    spec = json.loads(Path(".github/release.json").read_text(encoding="utf8"))
    tag = Path("VERSION").read_text().strip()
    require(re.fullmatch(r"v\d+\.\d+\.\d+(-[a-z0-9.]+)?", tag) and tag == spec["tag"], "Wrong release tag")
    run_id = str(int(spec["run"]))
    sha = spec["source"]
    require(re.fullmatch("[0-9a-f]{40}", sha), "Invalid source commit")
    portable = spec.get("platforms") == ["web", "windows"]
    if portable:
        require(not spec.get("add_android") and "signed_apk_blob" not in spec,
                "Portable releases cannot publish Android packages")
    result = json.loads(run("gh", "api", f"repos/{repo}/actions/runs/{run_id}"))
    require(result["head_branch"] == "main" and result["event"] in ("push","workflow_dispatch")
            and result["head_sha"] == sha and result["path"] == ".github/workflows/build.yml"
            and result["conclusion"] == "success", "Expected a successful build of the approved main commit")
    require(run("gh", "api", f"repos/{repo}/contents/VERSION?ref={sha}", "-H", "Accept: application/vnd.github.raw+json") == tag,
            "Build version mismatch")
    run("gh","run","download",run_id,"--dir","staged")
    root = Path("staged")
    if portable:
        unsigned = root / "android-unsigned" / "ScoreBraille-unsigned.apk"
        require(hashlib.sha256(unsigned.read_bytes()).hexdigest() == spec["unsigned_apk_sha256"],
                "Unexpected Android build input")
        reference = read_assets(unsigned, "")
    else:
        apk, reference = verify_signed(spec, repo, root)
    web=root/"web"/"ScoreBraille-web.zip"
    win=root/"windows"/"ScoreBraille-win-x64.zip"
    require((win.is_file() and web.is_file()), "Missing platform")
    app_web = {k[7:]: v for k,v in reference.items() if k.startswith("assets/")}
    bundle=read_assets(web, "")
    desktop=read_assets(win,"web/")
    require("index.html" in app_web and desktop.keys() == app_web.keys() and
            all(bundle.get(k)==v and desktop_matches(k, desktop[k], v) for k,v in app_web.items()),
            "Inconsistent bundled web app")
    files = [web, win] if portable else [apk, web, win]
    manifest=Path("SHA256SUMS.txt")
    manifest.write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in files))
    print(manifest.read_text())
    if spec.get("add_android"):
        add_android(repo, tag, sha, apk, web, win, manifest)
    else:
        mode = ["--prerelease","--latest=false"] if "-" in tag else ["--latest"]
        print(run("gh","release","create",tag,*files,manifest,"--target",sha,"--title",f"谱点 · ScoreBraille {tag}",
                  "--notes-file","docs/release.md",*mode))
    released = json.loads(run("gh", "api", f"repos/{repo}/releases/tags/{tag}"))
    require(not released["draft"] and released["prerelease"] == ("-" in tag), "Release state mismatch")
    if "-" not in tag:
        latest = run("gh", "api", f"repos/{repo}/releases/latest", "--jq", ".tag_name")
        print("Latest release", latest)
        require(latest == tag, "Unexpected latest tag")
    run("gh", "release", "download", tag, "--dir", "published")
    for item in [*files, manifest]:
        require((Path("published") / item.name).read_bytes() == item.read_bytes(), "Asset mismatch")
        print("Verified public download", item.name)


if __name__ == "__main__":
    main()
