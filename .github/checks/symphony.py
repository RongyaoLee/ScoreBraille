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
    # John Philip Sousa, The Washington Post. Harry Coleman, 1889.
    # Library of Congress piano edition (cover and advertisement included)
    # and historical wind band parts. All page numbers are PDF indices.
    "SousaPiano": (5, [1, 2, 3, 4, 5],
                   "https://tile.loc.gov/storage-services/public/music/musihas-200028287/musihas-200028287.pdf"),
    "SousaBand": (20, list(range(7, 21)),
                  "https://tile.loc.gov/storage-services/public/music/musihas-200028224/musihas-200028224.pdf"),
    # Universal Edition 1911, first edition, later printing.
    "Mahler8": (216, [5, 8, 12, 57, 203, 205, 206, 209, 210, 212, 213, 214],
                "https://s9.imslp.org/files/imglnks/usimg/7/7e/IMSLP17066-Mahler-Symphony8fs.pdf"),
    # Friedrich Hofmeister 1897, first edition reprint.
    "Mahler2": (209, [3, 19, 137, 162, 195, 197, 198, 200, 201, 203, 204, 207],
                "https://s9.imslp.org/files/imglnks/usimg/e/e2/IMSLP415748-PMLP49406-GMahler_Symphony_No.2_fe_UE_reprint_RSL1.pdf"),
    # Schlesinger S.8288, 1892.
    "Bruckner8": (135, [6, 12, 18, 53, 99, 121, 124, 126, 129, 130, 131, 132, 133],
                  "https://s9.imslp.org/files/imglnks/usimg/5/54/IMSLP925089-PMLP16220-WAB108-1892-Score.pdf"),
    # Breitkopf & Härtel B.9, 1864.
    "Beethoven9": (276, [8, 49, 179, 218, 252, 254, 255, 261, 262, 268, 271, 273],
                   "https://s9.imslp.org/files/imglnks/usimg/1/11/IMSLP516486-PMLP1607-Beethoven_Breitkopf_Serie_1_Band_3_B_9_1_%28etc%29.pdf"),
    # Berlioz Werke, Breitkopf & Härtel H.B.1, 1900.
    "Berlioz": (148, [1, 23, 76, 88, 89, 90, 91, 92, 115, 132, 139, 144],
                "https://ks15.imslp.org/files/imglnks/usimg/b/b6/IMSLP894499-PMLP03653-symphonie-fantastique-berlioz-fullscore-kalmus.pdf"),
}


# Fingerprint the first run. A changed scan requires fresh page selection.
EXPECTED = {
    "SousaPiano": "589efd126985bcfb4f09c2248ae7a99b35bf3cd71b688570ed5662ced3f94f73",
    "SousaBand": "7bf37241373a5b042c71d7ccdceb64ba3581053af9fd4edc1877a5666d4b0862",
    "Mahler8": "2ce7b4c367a87cb7ffafa0b96508043f0592dade93d29f8d4bb5a0c98a4eca75",
    "Mahler2": "e56f9fb7f1e6507483b8cee8d806e722d95d9be8a8c265adf509dcd0e7d5d3f6",
    "Bruckner8": "bb54c1d0426a93469fd268530d522cfda0f9d00e7885c283fd4ca4a8ab2f4a6d",
    "Beethoven9": "8cbf91e4eb1c552ea1252c57d522824812b18a33b76a11675d0e0245524bc74f",
    "Berlioz": "38344d32d3de4ea15d67ddf4f6a36a5562e01ff4a3d722ded71ff1524d56fbb5"
}
# Approximate line groups marked from 1-D horizontal darkness profiles at
# 2700 px. These are diagnostics for *stave location*, not note ground truth.
# One staff-space estimate followed by the five-line cluster midpoints.
AUDIT = {
    ("Mahler8", 5): (8.4, [222, 292, 361, 430, 508, 577, 658, 729, 798, 868, 944, 1016, 1097, 1179, 1244, 1308, 1391, 1469, 1556, 1646, 1740, 1817, 1896, 1996, 2119, 2206, 2284, 2362, 2432]),
    ("Mahler8", 212): (7.2, [167, 237, 297, 346, 406, 468, 517, 572, 627, 687, 748, 809, 873, 924, 980, 1042, 1092, 1157, 1210, 1263, 1325, 1392, 1444, 1512, 1564, 1623, 1695, 1778, 1851, 1938, 2025, 2099, 2176, 2262, 2346, 2476, 2547, 2610]),
    ("Mahler8", 214): (7.2, [160, 224, 288, 338, 399, 464, 515, 577, 633, 704, 759, 828, 882, 938, 993, 1042, 1107, 1171, 1226, 1282, 1331, 1396, 1483, 1581, 1686, 1772, 1864, 1953, 2052, 2155, 2286, 2351, 2421, 2512, 2571]),
    ("Mahler2", 204): (10.5, [216, 303, 404, 474, 558, 638, 713, 789, 876, 950, 1054, 1143, 1229, 1325, 1401, 1490, 1572, 1702, 1799, 1892, 1992, 2098, 2213, 2332, 2427, 2511]),
    ("Bruckner8", 133): (9.4, [210, 318, 428, 534, 640, 750, 842, 957, 1064, 1170, 1268, 1386, 1489, 1614, 1707, 1800, 1904, 2067, 2168, 2312, 2418, 2518]),
    ("Beethoven9", 268): (11, [223, 344, 445, 558, 669, 776, 864, 957, 1052, 1156, 1246, 1335, 1420, 1508, 1613, 1702, 1794, 1903, 2024, 2133, 2242, 2366, 2470]),
    ("Berlioz", 144): (10.2, [198, 334, 465, 576, 687, 798, 911, 1045, 1153, 1270, 1383, 1492, 1600, 1707, 1815, 2037, 2162, 2280, 2401, 2510]),
}


def group_check(positions, reference):
    gap, centers = reference
    used = set()
    for pos in positions:
        closest = min(centers, key=lambda c: abs(c-pos))
        if abs(closest-pos) <= .8*gap:
            used.add(closest)
    return [len(used), len(positions)-len(used)]


def source(name, root):
    expected, _, url = SCORES[name]
    path = root / (name + ".pdf")
    addresses = [url]
    if ".imslp.org/" in url:
        addresses.append(re.sub(r"^https://[^/]+/", "https://vmirror.imslp.org/", url))
    for address in addresses:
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
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest != EXPECTED[name]:
                print("Changed PDF bytes", name, digest)
                return None
            print("EDITION", name, total, digest)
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
            mode = "audit" if (name, number) in AUDIT else "pair"
            high = []
            if mode == "audit":
                # These audited pages are portrait. Render from the original PDF,
                # keeping each overlapping crop within the app's input budget.
                for y in (0, 1512):
                    base = Path(folder) / f"half-{y}"
                    subprocess.run(["pdftoppm", "-gray", "-singlefile", "-scale-to", "3600",
                                    "-y", str(y), "-H", "2088", "-f", str(number), "-l", str(number),
                                    path, base], check=True, timeout=35)
                    high.append(base.with_suffix(".pgm"))
            result = subprocess.check_output(["node", HERE / "symphony.cjs", *files, mode, *high], timeout=160)
            item = {"score":name, "page":number, **json.loads(result)}
            if mode == "audit":
                ref = AUDIT[name, number]
                item["groups"] = [group_check(pos, ref) for pos in item["centers"]]
            return item
    except (ValueError, OSError, subprocess.SubprocessError) as e:
        print("Failed", name, number, type(e).__name__)
        return None


def main():
    # Keep both groups runnable as a single local check as well.
    group = os.environ.get("SCOREBRAILLE_GROUP", "all")
    groups = {"symphonies": {"Mahler8", "Mahler2", "Beethoven9"},
              "orchestra-and-march": {"Bruckner8", "Berlioz", "SousaPiano", "SousaBand"}}
    names = set(SCORES) if group == "all" else groups[group]
    selected = {k:v for k,v in SCORES.items() if k in names}
    samples = []
    with TemporaryDirectory() as folder, ThreadPoolExecutor(max_workers=2) as pool:
        paths = dict(zip(selected, pool.map(lambda name: source(name, Path(folder)), selected)))
        tasks = [(name, paths[name], page) for name, (_, pages, _) in selected.items()
                 if paths.get(name) for page in pages]
        for row in pool.map(measure, tasks):
            if row:
                if "darkness" in row:
                    print("PROFILE", row["score"], row["page"], json.dumps(row.pop("darkness"), separators=(",",":")))
                print("PAIR", json.dumps(row))
                samples.append(row)
    report = ["## Score and part stability at two resolutions", "",
              "Rows are detected staves. Active means at least one candidate note. "
              "Same events are matching candidates across resolutions, not ground truth. "
              "Identical errors can match. No attempt to identify instruments or to validate concert pitch.", "",
              "| Score | PDF | 2700 active/rows | 1536 active/rows | Matching rows | Different index | Same events | Half-page rows / matched / same events |",
              "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for r in samples:
        a,b = r["large"],r["small"]
        tile = r["tile"]
        report.append(f"| {r['score']} | {r['page']} | {a['active']}/{a['rows']} | "
                      f"{b['active']}/{b['rows']} | {r['matched']} | {r['shift']} | {r['same']} | "
                      f"{tile['small']['rows']}/{tile['matched']}/{tile['same']} |")
    report.extend(["", "## Position checks on selected pages", "",
                   "Pairs give matched five-line clusters and extra detections. Clusters are estimated "
                   "from horizontal darkness, not verified voice assignments. The 3600 px crops "
                   "are rendered from the PDF, not by enlarging the 1536 px input.", "",
                   "| Score | PDF | Clusters | 2700 | 1536 | 1536 halves | 3600 halves | Layout warning 2700 / 1536 |",
                   "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    for row in samples:
        if "groups" not in row:
            continue
        key = (row["score"], row["page"])
        counts = " | ".join(f"{n} + {extra}" for n, extra in row["groups"])
        alerts = " / ".join("yes" if row[k].get("risk") else "no" for k in ("large", "small"))
        report.append(f"| {key[0]} | {key[1]} | {len(AUDIT[key][1])} | {counts} | {alerts} |")
    target = sum(len(pages) for _, pages, _ in selected.values())
    report.extend(["", f"{len(samples)} of {target} page pairs processed. "
                   "Zero-output pages are retained. Blank threshold: " +
                   ", ".join(f"{r['score']} p{r['page']}" for r in samples
                             if r["large"]["blank"] or r["small"]["blank"]) + ". Missing editions or failed jobs are not counted."])
    shifts = sum(r["shift"] for r in samples)
    matched = sum(r["matched"] for r in samples)
    report.extend(["", f"{matched} paired staff positions. {shifts} changed indices. "
                   "A placeholder preserves the row only. It does not imply successful note recognition."])
    print("\n".join(report))
    if "GITHUB_STEP_SUMMARY" in os.environ:
        Path(os.environ["GITHUB_STEP_SUMMARY"]).write_text("\n".join(report)+"\n", encoding="utf8")
    if len(samples) != target:
        raise SystemExit("Incomplete sample. See edition and page diagnostics.")
    counts = {("SousaPiano", 2): 10, ("Bruckner8", 126): 30, ("Mahler8", 203): 31}
    controls = {("Bruckner8", 6), ("SousaPiano", 1), ("SousaPiano", 5)}
    for row in samples:
        key = row["score"], row["page"]
        sizes = (row["large"], row["small"])
        if key in controls:
            if any(a["rows"] or a["notes"] for a in sizes):
                raise SystemExit(f"Unexpected recognition on negative control {key}")
            continue
        if row["shift"] or not row["matched"] or any(a["rows"] != row["matched"] for a in sizes):
            raise SystemExit(f"Unmatched or reindexed staff on {key}")
        if key in counts and any(a["rows"] != counts[key] for a in sizes):
            raise SystemExit(f"Check staff count on {key}")


if __name__ == "__main__":
    main()
