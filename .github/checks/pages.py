"""Render one page of each verified historical edition on an ephemeral runner.
See docs/benchmarks.md. Only aggregate metrics are retained by the workflow.
"""
from pathlib import Path
import hashlib
import subprocess
import sys

pages = [
    ("burgmuller1903", 3, "https://vmirror.imslp.org/files/imglnks/usimg/8/8c/IMSLP337046-SIBLEY1802.25365.14c6-39087009887755score.pdf"),
    ("sousa1889", 2, "https://tile.loc.gov/storage-services/public/music/musihas-200028287/musihas-200028287.pdf"),
    ("schubert1885", 1, "https://s9.imslp.org/files/imglnks/usimg/c/ca/IMSLP515582-PMLP25688-Schubert_Symphony_5%2C_D.485_Allegro_%28etc%29.pdf"),
    ("czerny1910", 8, "https://s9.imslp.org/files/imglnks/usimg/7/78/IMSLP586847-PMLP3452-schoolofvelocity1299czer.pdf"),
]
folder = Path('samples')
folder.mkdir(exist_ok=True)
for name, page, url in pages:
    pdf = folder / (name + ".pdf")
    try:
        subprocess.run(["curl", "-fLsS", "--proto", "=https", "--proto-redir", "=https",
                        "--max-filesize", "60000000", "--max-time", "80", "--retry", "2",
                        "--output", pdf, url], check=True, timeout=100)
        if not pdf.read_bytes().startswith(b"%PDF-"):
            raise ValueError("Expected a PDF scan")
        print(name, page, hashlib.sha256(pdf.read_bytes()).hexdigest(), flush=True)
        subprocess.run(["pdftoppm", "-singlefile", "-gray", "-scale-to", "3800",
                        "-f", str(page), "-l", str(page), "-png", pdf, folder/name],
                       check=True, timeout=45)
    except (ValueError, OSError, subprocess.SubprocessError) as exc:
        print(name, exc, file=sys.stderr)
if not list(folder.glob("*.png")):
    sys.exit("None of the four pages could be rendered.")
