"""Fetch the binary named in VERSION and verify the release checksum."""
import hashlib
from pathlib import Path
import re
import subprocess
import sys
import time


def main(asset):
    tag = Path("VERSION").read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"v\d+\.\d+\.\d+(?:-[a-z0-9.]+)?", tag):
        raise SystemExit("Invalid tag in VERSION")
    if asset not in {"ScoreBraille-release.apk", "ScoreBraille-win-x64.zip"}:
        raise SystemExit("Unknown release asset")
    manifest = "SHA256SUMS.txt"
    print(f"Checking {tag} / {asset}", flush=True)
    for attempt in range(3):
        proc = subprocess.run(["gh", "release", "download", tag, "--clobber",
                               "--pattern", asset, "--pattern", manifest], timeout=45)
        if proc.returncode == 0:
            break
        if attempt == 2:
            proc.check_returncode()
        time.sleep(5)
    rows = Path(manifest).read_text(encoding="utf-8").splitlines()
    expected = [row.split()[0] for row in rows if row.split()[1:] == [asset]]
    digest = hashlib.sha256(Path(asset).read_bytes()).hexdigest()
    if expected != [digest]:
        raise SystemExit(f"Missing, duplicate or incorrect checksum for {asset}")
    print(f"Verified {asset} ({digest})")


if __name__ == "__main__":
    main(sys.argv[1])
