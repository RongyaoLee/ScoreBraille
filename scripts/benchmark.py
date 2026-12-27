#!/usr/bin/env python3
"""Run local Audiveris and ScoreBraille on one pre-split PNG or PDF per page.

    AUDIVERIS=/path/to/Audiveris python3 scripts/benchmark.py pages/*.png page.pdf
    python3 scripts/benchmark.py -o results.json --timeout 240 --strict pages/*.png

Python 3.9+, Node.js and the installed Audiveris CLI are required. No scores,
note sequences, part names, lyrics or braille cells are written to the report.
Counts describe the recognizer's output. They do not measure correctness.
"""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
import xml.etree.ElementTree as ET
import zipfile
import zlib

if __package__:
    from . import convert
else:
    import convert


# A single Node process checks all staves in a movement. Discard the braille
# in memory before writing any data to stdout, even when a staff fails.
CHECK_STAVES = r"""
const core = require(process.argv[1]);
const width = Number(process.argv[2]);
const xml = require('node:fs').readFileSync(0, 'utf8');
const rows = [];
try {
  const parts = core.inspect(xml);
  for (let part=0; part<parts.length; ++part) {
    for (let staff=1; staff<=parts[part].staves; ++staff) {
      const row = {part:part+1, staff, converted:false, warnings:[]};
      try {
        const {unicode,brf,warnings} = core.convert(xml,{part,staff,width});
        row.converted = !!brf.trim() && /[\u2801-\u283f]/.test(unicode);
        row.warnings = warnings;
        if (!row.converted) row.error = 'Empty transcription';
      } catch (err) { row.error = err.message; }
      rows.push(row);
    }
  }
  process.stdout.write(JSON.stringify({rows}));
} catch (err) { process.stdout.write(JSON.stringify({error:err.message})); }
"""

COUNTS = ("parts", "staves", "measures", "part_measures", "note_elements",
          "notes", "rests", "unpitched", "chords", "chord_notes", "keys",
          "times", "clefs", "accidentals", "dots", "beams", "ties", "slurs",
          "tuplets", "grace_notes", "attempted_staves", "converted_staves",
          "staves_with_warnings")

DEFINITIONS = {
    "scope": "One input file per page. Counts describe recognized MusicXML, not a reference score.",
    "parts_staves": "Part and staff instances are summed across separately exported movements.",
    "measures": "Maximum measure count across parallel parts, summed over movements.",
    "part_measures": "All measure elements across all parts, including parallel parts.",
    "notes": "Non-rest note elements, including chord members, grace notes and unpitched notes.",
    "chords": "Groups with a chord marker. chord_notes counts the added notes with this marker.",
    "keys_times": "Counts of key and time declarations, including repetitions across parts.",
    "converted_staves": "Nonempty Unicode and BRF output. Warnings and omissions are possible.",
    "status": "ok means all staves produced output. partial means some did. failed means none did.",
    "accuracy": "Not measured. Recognition and transcription need comparison with a verified reference.",
}


def empty():
    return dict.fromkeys(COUNTS, 0)


def add_counts(total, item):
    for key in COUNTS:
        total[key] += item[key]


def structure(xml):
    """Count elements, without collecting individual note or signature values."""
    if "<!ENTITY" in xml or "\x00" in xml:
        raise ValueError("Unsupported XML declarations")
    root = ET.fromstring(xml)
    for el in root.iter():
        el.tag = el.tag.rsplit("}", 1)[-1]
    if root.tag != "score-partwise" or root.find("part") is None:
        raise ValueError("No partwise score in export")
    result = empty()
    for part in root.findall("part"):
        result["parts"] += 1
        staves = 1
        measures = part.findall("measure")
        result["measures"] = max(result["measures"], len(measures))
        result["part_measures"] += len(measures)
        for measure in measures:
            for tag in ("key", "time", "clef"):
                result[tag + "s"] += len(measure.findall("attributes/" + tag))
            for el in measure.findall("attributes/staves") + measure.findall("note/staff"):
                number = int(el.text or 1)
                if not 1 <= number <= 128:
                    raise ValueError("Staff number out of range")
                staves = max(staves, number)
            in_chord = False
            for note in measure.findall("note"):
                result["note_elements"] += 1
                result["rests" if note.find("rest") is not None else "notes"] += 1
                result["unpitched"] += int(note.find("unpitched") is not None)
                result["grace_notes"] += int(note.find("grace") is not None)
                chord = note.find("chord") is not None
                result["chord_notes"] += int(chord)
                result["chords"] += int(chord and not in_chord)
                in_chord = chord
                for tag in ("accidental", "dot", "beam"):
                    result[tag + "s"] += len(note.findall(tag))
                for tag in ("slur", "tuplet"):
                    result[tag + "s"] += len(note.findall(f"notations/{tag}[@type='start']"))
                result["ties"] += int(note.find("tie[@type='start']") is not None or
                                      note.find("notations/tied[@type='start']") is not None)
        result["staves"] += staves
    return result


def check_movement(path, index, node, width):
    report = dict(empty(), movement=index, staff_results=[], warnings=[], errors=[])
    try:
        # Reuse the CLI's bounded MXL reader and declared rootfile selection.
        xml = convert.read_score(path)
        report.update(structure(xml))
        run = subprocess.run([node, "-e", CHECK_STAVES, str(convert.CORE), str(width)],
                             input=xml.encode("utf-8"), capture_output=True, timeout=120)
        if run.returncode:
            report["errors"].append(f"Node exited with code {run.returncode}")
            return report
        result = json.loads(run.stdout)
        if "error" in result:
            report["errors"].append(result["error"])
            return report
        rows = result["rows"]
        report["staff_results"] = rows
        report["attempted_staves"] = len(rows)
        report["converted_staves"] = sum(row["converted"] for row in rows)
        report["staves_with_warnings"] = sum(bool(row["warnings"]) for row in rows)
        for row in rows:
            report["warnings"].extend(row["warnings"])
            if "error" in row:
                report["errors"].append(f"Part {row['part']}, staff {row['staff']}: {row['error']}")
        report["warnings"] = list(dict.fromkeys(report["warnings"]))
        if len(rows) != report["staves"]:
            report["errors"].append("Staff count differs between the XML and braille readers")
    except subprocess.TimeoutExpired:
        report["errors"].append("Braille engine timed out")
    except (ValueError, OSError, ET.ParseError, zipfile.BadZipFile, zlib.error, RuntimeError) as exc:
        # Do not echo file contents or fragments of malformed XML in CI logs.
        report["errors"].append(f"Could not process exported score ({type(exc).__name__})")
    return report


def run_page(source, binary, node, width, timeout):
    started = time.monotonic()
    page = dict(empty(), file=source.name, status="failed", movements=[], warnings=[], errors=[])
    temporary = Path(tempfile.gettempdir()).resolve()
    work = temporary / ("scorebraille-benchmark-" + uuid.uuid4().hex)
    try:
        if source.suffix.lower() not in {".png", ".pdf"} or not source.is_file():
            page["errors"].append("Expected an existing single-page PNG or PDF")
            return page
        if not binary or not node or not convert.CORE.is_file():
            page["errors"].append("Missing Audiveris, Node.js or the ScoreBraille engine")
            return page
        work.mkdir(mode=0o777 if os.name == "nt" else 0o700)
        scan = work / ("page" + source.suffix.lower())
        output = work / "exports"
        output.mkdir()
        shutil.copyfile(source, scan)
        args = [binary, "-batch", "-export", "-output", str(output), "--", str(scan)]
        run = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, timeout=timeout)
        page["audiveris_exit_code"] = run.returncode
        if run.returncode:
            page["errors"].append(f"Audiveris exited with code {run.returncode}")
        files = sorted((p for p in output.rglob("*") if p.is_file() and p.suffix.lower() in convert.SCORES),
                       key=lambda p: [int(s) if s.isdigit() else s for s in re.split(r"(\d+)", p.name.lower())])
        if not files:
            page["errors"].append("Audiveris did not export a MusicXML score")
        for i, path in enumerate(files, 1):
            movement = check_movement(path, i, node, width)
            page["movements"].append(movement)
            add_counts(page, movement)
            page["warnings"].extend(movement["warnings"])
            page["errors"].extend(f"Movement {i}: {error}" for error in movement["errors"])
        page["warnings"] = list(dict.fromkeys(page["warnings"]))
        if page["converted_staves"]:
            complete = page["converted_staves"] == page["staves"] and not page["errors"]
            page["status"] = "ok" if complete else "partial"
    except subprocess.TimeoutExpired:
        page["errors"].append(f"Audiveris timed out after {timeout} seconds")
    except (OSError, ValueError, subprocess.SubprocessError) as exc:
        page["errors"].append(f"Could not run this page ({type(exc).__name__})")
    finally:
        if work.is_dir() and work.resolve() == work and work.parent == temporary:
            shutil.rmtree(work, ignore_errors=True)
        page["seconds"] = round(time.monotonic() - started, 3)
    return page


def save_report(target, pages, width):
    summary = dict(empty(), pages=len(pages), ok=0, partial=0, failed=0)
    for page in pages:
        add_counts(summary, page)
        summary[page["status"]] += 1
    payload = {"schema": 1, "width": width, "definitions": DEFINITIONS,
               "summary": summary, "pages": pages}
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=target.parent, encoding="utf-8", delete=False) as fp:
        json.dump(payload, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    os.replace(fp.name, target)


def main():
    parser = argparse.ArgumentParser(description="Report recognition and transcription coverage, not accuracy.")
    parser.add_argument("files", type=Path, nargs="+", help="One PNG or single-page PDF per input")
    parser.add_argument("--audiveris", default=os.environ.get("AUDIVERIS", "audiveris"))
    parser.add_argument("-o", "--output", type=Path, default=Path("results.json"))
    parser.add_argument("--width", type=int, default=32)
    parser.add_argument("--timeout", type=int, default=240, help="Audiveris time limit per page (seconds)")
    parser.add_argument("--strict", action="store_true", help="Exit 1 if any page is partial or failed")
    args = parser.parse_args()
    if args.timeout < 1 or not 8 <= args.width <= 200:
        parser.error("Use a positive timeout and a width of 8 to 200 cells")
    if args.output.suffix.lower() != ".json" or args.output.resolve() in {p.resolve() for p in args.files}:
        parser.error("Choose a separate .json report file")
    binary = shutil.which(args.audiveris)
    node = shutil.which("node")
    pages = []
    for i, path in enumerate(args.files, 1):
        print(f"[{i}/{len(args.files)}] {path.name}", flush=True)
        page = run_page(path, binary, node, args.width, args.timeout)
        pages.append(page)
        # Checkpoint each completed page in case a later CI job is interrupted.
        save_report(args.output, pages, args.width)
        print(f"{page['status']}: {page['parts']} parts, {page['measures']} measures, "
              f"{page['converted_staves']}/{page['staves']} staves produced braille, "
              f"{len(page['warnings'])} distinct warnings, {len(page['errors'])} errors", flush=True)
    print(f"Saved {args.output}. Counts alone do not establish accuracy.")
    return int(args.strict and any(page["status"] != "ok" for page in pages))


if __name__ == "__main__":
    sys.exit(main())
