"""Build and verify a portable, offline web bundle. No node_modules required."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json

root = Path(__file__).resolve().parents[1]
web = root / "web"
out = root / "outputs" / "ScoreBraille-web.zip"
out.parent.mkdir(exist_ok=True)
manifest = json.loads((web / "manifest.webmanifest").read_text(encoding="utf-8"))
assets = {"index.html", "app.css", "app.js", "score.js", "omr.js", "reader.js", "bar-check.js", "enhance.js", "multiscan.js", "model.js", "braille.js", "engine-i18n.js", "locale.js",
          "manifest.webmanifest", "sw.js", "icon.svg"}
assets.add("hands.js")
assets.update(Path(item["src"]).name for item in manifest["icons"])
with ZipFile(out, "w", ZIP_DEFLATED) as bundle:
    for name in sorted(assets):
        bundle.write(web / name, name)
    bundle.write(root / "LICENSE", "LICENSE")
    bundle.write(root / "docs" / "start.md", "README.md")
    bundle.write(root / "docs" / "guide.en.md", "guide.en.md")
with ZipFile(out) as bundle:
    assert bundle.testzip() is None
    for name in assets:
        assert bundle.read(name) == (web / name).read_bytes()
print(out.name, out.stat().st_size, "bytes")
