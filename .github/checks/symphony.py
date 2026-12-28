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
    "Bruckner8": (135, [6, 12, 18, 53, 99, 124, 129, 131, 133],
                  "https://s9.imslp.org/files/imglnks/usimg/5/54/IMSLP925089-PMLP16220-WAB108-1892-Score.pdf"),
    # Breitkopf & Härtel B.9, 1864.
    "Beethoven9": (276, [8, 49, 179, 218, 254, 261, 268, 273],
                   "https://s9.imslp.org/files/imglnks/usimg/1/11/IMSLP516486-PMLP1607-Beethoven_Breitkopf_Serie_1_Band_3_B_9_1_%28etc%29.pdf"),
    # Berlioz Werke, Breitkopf & Härtel H.B.1, 1900.
    "Berlioz": (148, [1, 23, 76, 91, 115, 132, 139, 144],
                "https://ks15.imslp.org/files/imglnks/usimg/b/b6/IMSLP894499-PMLP03653-symphonie-fantastique-berlioz-fullscore-kalmus.pdf"),
}


# Fingerprint the first run. A changed scan requires fresh page selection.
EXPECTED = {
    "Mahler8": "2ce7b4c367a87cb7ffafa0b96508043f0592dade93d29f8d4bb5a0c98a4eca75",
    "Mahler2": "e56f9fb7f1e6507483b8cee8d806e722d95d9be8a8c265adf509dcd0e7d5d3f6",
    "Bruckner8": "bb54c1d0426a93469fd268530d522cfda0f9d00e7885c283fd4ca4a8ab2f4a6d",
    "Beethoven9": "8cbf91e4eb1c552ea1252c57d522824812b18a33b76a11675d0e0245524bc74f",
    "Berlioz": "38344d32d3de4ea15d67ddf4f6a36a5562e01ff4a3d722ded71ff1524d56fbb5"
}

SCORES["SousaPiano"] = (5,[1,2,3,4,5],"https://tile.loc.gov/storage-services/public/music/musihas-200028287/musihas-200028287.pdf")
EXPECTED["SousaPiano"] = "589efd126985bcfb4f09c2248ae7a99b35bf3cd71b688570ed5662ced3f94f73"
SCORES["SousaBand"] = (20,[7,8,9,10,11,12,13,14,15,16,17,18,19,20],"https://tile.loc.gov/storage-services/public/music/musihas-200028224/musihas-200028224.pdf")
EXPECTED["SousaBand"]="7bf37241373a5b042c71d7ccdceb64ba3581053af9fd4edc1877a5666d4b0862"
for name,extra in dict(Mahler8=[203,206,210,213],Mahler2=[195,198,200,203],Bruckner8=[121,126,130,132],Beethoven9=[252,255,262,271],Berlioz=[88,89,90,92]).items():
    SCORES[name][1].extend(extra)

def source(name, root):
    expected, _, url = SCORES[name]
    path = root / (name + ".pdf")
    for address in [url] if name.startswith("Sousa") else dict.fromkeys([url, re.sub(r"^https://[^/]+/", "https://vmirror.imslp.org/", url)]):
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
            if expected and total != expected:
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
            for size in (1536, 1280):
                base = Path(folder) / str(size)
                subprocess.run(["pdftoppm", "-gray", "-singlefile", "-scale-to", str(size),
                                "-f", str(number), "-l", str(number), path, base], check=True, timeout=35)
                files.append(base.with_suffix(".pgm"))
            data = json.loads(subprocess.check_output(["node", HERE/"symphony.cjs",*files], timeout=120))
            print("REAL",json.dumps(dict(name=name,page=number,**data),separators=(',',':')))
    except Exception as e:
        print(str(e))
        raise

import sys
name=sys.argv[1]
with TemporaryDirectory() as root:
    path=source(name,Path(root))
    if not path: raise RuntimeError("Missing scan")
    with ThreadPoolExecutor(2) as pool:
        list(pool.map(measure,[(name,path,p) for p in {'SousaPiano':[2],'Mahler8':[203],'Bruckner8':[126]}[name]]))
