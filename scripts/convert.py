#!/usr/bin/env python3
"""ScoreBraille CLI. Python 3.9+, Node.js 18+ and optionally Audiveris.

    python scripts/convert.py score.musicxml -o out
    python scripts/convert.py score.mxl --list-parts
    python scripts/convert.py score.mxl --part 1 --staff 2 --width 40
    python scripts/convert.py scan.pdf --audiveris /path/to/audiveris -o out

All processing is local. MusicXML/MXL input does not require Audiveris.
"""

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import xml.etree.ElementTree as ET
import zipfile
import zlib


CORE = Path(__file__).resolve().parents[1] / "web" / "braille.js"
SCORES = {".xml", ".musicxml", ".mxl"}
SCANS = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".pdf"}
MAX_XML = 12 * 1024 * 1024
MAX_MXL = 64 * 1024 * 1024

# The source, part names and XML never become code or command-line arguments.
NODE_DRIVER = """
const core = require(process.argv[1]);
const xml = require('node:fs').readFileSync(0, 'utf8');
const opts = JSON.parse(process.argv[2]);
try {
  const result = opts.list ? {parts: core.inspect(xml)} : core.convert(xml, opts);
  process.stdout.write(JSON.stringify(result));
} catch (err) {
  process.stderr.write(err.message);
  process.exitCode = 1;
}
"""


def warn(message):
    print("提示：" + message, file=sys.stderr)


def decode(data):
    """Accept the usual UTF-8 and BOM-prefixed UTF-16 score encodings."""
    return data.decode("utf-16" if data.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")


def entry(archive, name, limit):
    # Read an exact member in memory. Never unzip arbitrary paths to disk.
    if not name or "\\" in name or PurePosixPath(name).is_absolute() or ".." in PurePosixPath(name).parts:
        raise ValueError("MXL 中的文件路径无效。")
    matches = [f for f in archive.infolist() if f.filename == name]
    if len(matches) != 1 or matches[0].is_dir():
        raise ValueError("MXL 指定的文件不存在或重名。")
    info = matches[0]
    if info.flag_bits & 1 or info.file_size > limit:
        raise ValueError("MXL 内部文件过大或已加密。")
    if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
        raise ValueError("MXL 压缩方式不受支持，请使用标准 ZIP Deflate。")
    with archive.open(info) as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError("MXL 解压结果过大。")
    return decode(data)


def read_score(path):
    if path.suffix.lower() != ".mxl":
        with path.open("rb") as stream:
            data = stream.read(MAX_XML + 1)
        if len(data) > MAX_XML:
            raise ValueError("MusicXML 超过 12 MiB，请分段导出。")
        return decode(data)
    if path.stat().st_size > MAX_MXL:
        raise ValueError("MXL 超过 64 MiB，请分段导出。")
    with zipfile.ZipFile(path) as archive:
        manifest = "META-INF/container.xml"
        names = archive.namelist()
        if manifest in names:
            text = entry(archive, manifest, 256 * 1024)
            if "<!ENTITY" in text or "\x00" in text:
                raise ValueError("MXL 索引不能包含自定义实体。")
            root = ET.fromstring(text)
            # MusicXML 4.0: the first rootfile is the score. Other rootfiles
            # may be individual parts, alternate renderings, or a PDF.
            main = root.find("./{*}rootfiles/{*}rootfile")
            if main is None or not main.get("full-path"):
                raise ValueError("MXL 索引缺少主乐谱路径。")
            score_name = main.get("full-path")
        else:
            xml_files = [n for n in names if not n.startswith("META-INF/")
                         and PurePosixPath(n).suffix.lower() in {".xml", ".musicxml"}]
            if len(xml_files) != 1:
                raise ValueError("MXL 缺少索引，无法确定主乐谱。")
            warn("MXL 缺少索引，使用压缩包中唯一的乐谱文件。")
            score_name = xml_files[0]
        return entry(archive, score_name, MAX_XML)


def recognize(source, folder, executable):
    """Use the installed Audiveris CLI, without invoking a command shell.

    https://audiveris.github.io/audiveris/_pages/guides/advanced/cli/
    """
    binary = shutil.which(executable)
    if not binary:
        raise ValueError("图片或 PDF 需要本机安装 Audiveris。请用 --audiveris 指定其启动程序，"
                         "或改用 MusicXML / MXL 文件。")
    # A fixed basename avoids option syntax and special characters in Windows
    # launchers. Leave the user's scan and adjacent .omr projects untouched.
    scan = folder / ("scan" + source.suffix.lower())
    shutil.copyfile(source, scan)
    exports = folder / "exports"
    exports.mkdir()
    cmd = [binary, "-batch", "-export", "-output", str(exports), "--", str(scan)]
    run = subprocess.run(cmd, stdin=subprocess.DEVNULL, stdout=sys.stderr, timeout=1800)
    if run.returncode:
        raise ValueError(f"Audiveris 识别失败（退出码 {run.returncode}），请查看上面的识别日志。")
    files = [p for p in exports.rglob("*") if p.is_file() and p.suffix.lower() in SCORES]
    if not files:
        raise ValueError("Audiveris 未导出乐谱，请检查原图质量或用图形界面校对后再导出。")
    warn("图片识别结果需与原谱逐小节核对，尤其是变音、休止和声部。")
    # Books can yield a separate export per movement. Preserve numeric order.
    return sorted(files, key=lambda p: [int(s) if s.isdigit() else s
                                        for s in re.split(r"(\d+)", p.name.lower())])


@contextmanager
def score_files(source, audiveris):
    if source.suffix.lower() in SCORES:
        yield [source]
        return
    # On Windows inherit the per-user temp folder ACL, including the app's
    # sandbox identity. Python 3.13's explicit 0700 ACL can lock it out.
    base = Path(tempfile.gettempdir()).resolve()
    folder = base / ("scorebraille-" + uuid.uuid4().hex)
    folder.mkdir(mode=0o777 if os.name == "nt" else 0o700)
    try:
        yield recognize(source, folder, audiveris)
    finally:
        if folder.resolve() == folder and folder.parent == base:
            shutil.rmtree(folder)


def transcribe(xml, args, node):
    options = json.dumps({"part": args.part - 1, "staff": args.staff,
                          "width": args.width, "list": args.list_parts})
    result = subprocess.run([node, "-e", NODE_DRIVER, str(CORE), options],
                            input=xml.encode("utf-8"), capture_output=True, timeout=120)
    if result.returncode:
        raise ValueError(result.stderr.decode("utf-8", "replace").strip() or "音乐盲文转写失败。")
    return json.loads(result.stdout)


def export(result, directory, stem, force):
    brf = directory / (stem + ".brf")
    txt = directory / (stem + ".txt")
    directory.mkdir(parents=True, exist_ok=True)
    for target in (brf, txt):
        if target.is_symlink() or (target.exists() and not target.is_file()):
            raise ValueError(f"输出目标不是常规文件：{target}")
        if target.exists() and not force:
            raise ValueError(f"{target} 已存在，请选择其他输出目录或指定 --force 覆盖。")
    # Keep BRF ASCII + CRLF and plain Unicode UTF-8 + LF on every OS.
    mode = "wb" if force else "xb"
    for target, data in ((brf, result["brf"].encode("ascii")), (txt, result["unicode"].encode("utf-8"))):
        with target.open(mode) as stream:
            stream.write(data)
    print(f"{result['measures']} 小节 → {brf} / {txt}")


def main():
    parser = argparse.ArgumentParser(description="将五线谱转成 Unicode 音乐盲文与 BRF。")
    parser.add_argument("input", type=Path, help="MusicXML、MXL 或本地乐谱图片 / PDF")
    parser.add_argument("-o", "--output", type=Path, help="输出目录，默认与输入文件相同")
    parser.add_argument("--part", type=int, default=1, help="声部序号，从 1 开始")
    parser.add_argument("--staff", type=int, default=1, help="谱表序号，从 1 开始")
    parser.add_argument("--width", type=int, default=32, help="每行 8 至 200 方，默认 32")
    parser.add_argument("--list-parts", action="store_true", help="只列出声部及谱表数")
    parser.add_argument("--audiveris", default=os.environ.get("AUDIVERIS", "audiveris"),
                        help="Audiveris 可执行文件路径，默认从 AUDIVERIS 或 PATH 查找")
    parser.add_argument("--force", action="store_true", help="覆盖已有同名输出文件")
    args = parser.parse_args()
    if args.part < 1 or args.staff < 1 or not 8 <= args.width <= 200:
        parser.error("声部、谱表序号须大于零，行宽须为 8 至 200。")
    source = args.input.expanduser().resolve()
    if not source.is_file():
        parser.error("请提供存在的乐谱文件。")
    if source.suffix.lower() not in SCORES | SCANS:
        parser.error("支持 .musicxml、.xml、.mxl、.png、.jpg、.jpeg、.tif、.tiff、.bmp、.pdf。")
    node = shutil.which("node")
    if not node or not CORE.is_file():
        parser.error("需要 Node.js 和项目内的 web/braille.js。")
    directory = args.output.expanduser() if args.output else source.parent
    with score_files(source, args.audiveris) as sources:
        for i, path in enumerate(sources, 1):
            stem = source.stem if len(sources) == 1 else f"{source.stem}-{i:02d}"
            result = transcribe(read_score(path), args, node)
            parts = result["parts"]
            if args.list_parts:
                print(stem)
                for n, part in enumerate(parts, 1):
                    name = "".join(ch for ch in part["name"] if ch.isprintable())
                    print(f"  {n}. {name}（{part['staves']} 个谱表）")
                continue
            if len(parts) > 1 or parts[args.part - 1]["staves"] > 1:
                warn(f"仅导出声部 {args.part} 的第 {args.staff} 个谱表。可用 --list-parts 查看其他声部。")
            for message in result["warnings"]:
                warn(message)
            export(result, directory, stem, args.force)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, ET.ParseError, zipfile.BadZipFile, zlib.error, subprocess.SubprocessError) as error:
        print(f"转换失败：{error}", file=sys.stderr)
        sys.exit(1)
