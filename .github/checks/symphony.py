"""Paired resolution checks on fixed public-domain orchestral editions.
The scans, individual notes and XML are never published or cached.
Page numbers are 1-based PDF indices, not necessarily printed page numbers.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from concurrent.futures import ThreadPoolExecutor

HERE = Path(__file__).resolve().parent
# Credit, expected PDF length, fixed sample, publisher/edition below.
SCORES = {
    # Universal Edition 1911, first edition, later printing.
    "Mahler8": (216, [5, 8, 12, 57, 205, 209, 212, 214],
                "https://s9.imslp.org/files/imglnks/usimg/7/7e/IMSLP17066-Mahler-Symphony8fs.pdf"),
    # Friedrich Hofmeister 1897, first edition reprint.
    "Mahler2": (209, [3, 19, 137, 162, 197, 201, 204, 207],
                "https://s9.imslp.org/files/imglnks/usimg/e/e2/IMSLP415748-PMLP49406-GMahler_Symphony_No.2_fe_UE_reprint_RSL1.pdf"),
    # Schlesinger S.8288, 1892.
    "Bruckner8": (135, [6, 18, 53, 99, 124, 129, 131, 133],
                  "https://s9.imslp.org/files/imglnks/usimg/5/54/IMSLP925089-PMLP16220-WAB108-1892-Score.pdf"),
    # Breitkopf & Härtel B.9, 1864.
    "Beethoven9": (276, [8, 49, 179, 218, 254, 261, 268, 273],
                   "https://s9.imslp.org/files/imglnks/usimg/1/11/IMSLP516486-PMLP1607-Beethoven_Breitkopf_Serie_1_Band_3_B_9_1_%28etc%29.pdf"),
    # Berlioz Werke, Breitkopf & Härtel H.B.1, 1900.
    "Berlioz": (148, [1, 23, 76, 91, 115, 132, 139, 144],
                "https://ks15.imslp.org/files/imglnks/usimg/b/b6/IMSLP894499-PMLP03653-symphonie-fantastique-berlioz-fullscore-kalmus.pdf"),
}


def source(name, root):
    expected, _, url = SCORES[name]
    path = root / (name + ".pdf")
    for address in dict.fromkeys([url, re.sub(r"^https://[^/]+/", "https://vmirror.imslp.org/", url)]):
        try:
            subprocess.run(["curl", "-fsSL", "--proto", "=https", "--proto-redir", "=https",
                            "--max-filesize", "58000000", "--max-time", "70", "-o", path, address],
                           timeout=75, check=True)
            with path.open("rb") as f:
                if not f.read(5) == b"%PDF-":
                    continue
            info = subprocess.check_output(["pdfinfo", path], env={**os.environ,"LC_ALL":"C"},
                                           timeout=15)
            total = int(re.search(rb"(?m)^Pages:\s+(\d+)", info)[1])
            if total != expected:
                print("Changed edition", name, total, "expected", expected)
                return None
            print("EDITION", name, total, hashlib.sha256(path.read_bytes()).hexdigest())
            return path
        except (OSError, subprocess.SubprocessError, TypeError):
            continue
    print("Unavailable", name)
    return None


def measure(task):
    name, path, number = task
    try:
        with TemporaryDirectory() as folder:
            files = []
            for size in (2700, 1536):
                base = Path(folder) / str(size)
                subprocess.run(["pdftoppm", "-gray", "-singlefile", "-scale-to", str(size),
                                "-f", str(number), "-l", str(number), path, base], check=True, timeout=35)
                files.append(base.with_suffix(".pgm"))
            result = subprocess.check_output(["node", HERE / "symphony.cjs", *files], timeout=90)
            return {"score":name, "page":number, **json.loads(result)}
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        print("Failed", name, number, type(e).__name__)
        return None


def main():
    samples = []
    with TemporaryDirectory() as folder, ThreadPoolExecutor(max_workers=2) as pool:
        paths = dict(zip(SCORES, pool.map(lambda name: source(name, Path(folder)), SCORES)))
        tasks = [(name, paths[name], page) for name, (_, pages, _) in SCORES.items()
                 if paths.get(name) for page in pages]
        for row in pool.map(measure, tasks):
            if row:
                print("PAIR", json.dumps(row))
                samples.append(row)
    report = ["## Advanced full-score scan stability", "",
              "Rows are detected staves. Active means at least one candidate note. "
              "Same events are matching candidates across resolutions, not ground truth. "
              "Identical errors can match. No attempt to identify instruments or to validate concert pitch.", "",
              "| Score | PDF | 2700 active/rows | 1536 active/rows | Matching rows | Different index | Same events |",
              "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for r in samples:
        a,b = r["large"],r["small"]
        report.append(f"| {r['score']} | {r['page']} | {a['active']}/{a['rows']} | "
                      f"{b['active']}/{b['rows']} | {r['matched']} | {r['shift']} | {r['same']} |")
    target = sum(len(pages) for _, pages, _ in SCORES.values())
    report.extend(["", f"{len(samples)} of {target} page pairs processed. "
                   "Zero-output pages are retained. Missing editions or failed jobs are not counted."])
    print("\n".join(report))
    if "GITHUB_STEP_SUMMARY" in os.environ:
        Path(os.environ["GITHUB_STEP_SUMMARY"]).write_text("\n".join(report)+"\n", encoding="utf8")
    if len(samples) != target:
        raise SystemExit("Incomplete sample. See edition and page diagnostics.")


if __name__ == "__main__":
    main()
