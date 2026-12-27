"""Sample up to 96 distinct pages from the four historical editions in pages.py.

The only retained file is coverage.json. Never print or upload source scans,
recognized music, braille or individual notes. Run on an ephemeral CI runner.
"""
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stdout
import io
import json
import os
from pathlib import Path
import re
import runpy
import subprocess
import sys
import tempfile


HERE = Path(__file__).resolve().parent
TARGET = 96
MODES = ("simple", "advanced")
ANCHORS = {"burgmuller1903": 3, "sousa1889": 2, "schubert1885": 1, "czerny1910": 8}
# PDF page numbers, not printed page numbers. See docs/benchmarks.md.
# Do not treat the excluded blank page or an unavailable scan as a true negative.
NON_MUSIC = {"sousa1889": (5, {5}), "czerny1910": (36, {30, 31, 32, 34, 35, 36})}
MIN_ROWS = {"burgmuller1903": 10, "sousa1889": 10, "schubert1885": 16, "czerny1910": 8}
FIELDS = ("staff_rows", "rows_with_notes", "zero", "disagreement", "enhanced", "engine_error")


def fetch(folder):
    # Reuse the same source list, protocol and size limits, and initial page
    # checks as the small Audiveris benchmark. No search or alternate mirrors.
    previous = Path.cwd()
    try:
        os.chdir(folder)
        with redirect_stdout(io.StringIO()):
            sources = runpy.run_path(str(HERE / "pages.py"))["pages"]
        if len(sources) != 4 or {k: p for k, p, _ in sources} != ANCHORS:
            raise SystemExit("Re-verify the historical editions before changing the sample.")
    finally:
        os.chdir(previous)


def page_count(pdf):
    if not pdf.is_file():
        return 0
    try:
        info = subprocess.check_output(["pdfinfo", str(pdf)], stderr=subprocess.DEVNULL,
                                       timeout=25, env={**os.environ, "LC_ALL": "C"})
    except (OSError, subprocess.SubprocessError):
        return 0
    match = re.search(rb"^Pages:\s+(\d+)", info, re.MULTILINE)
    return int(match[1]) if match else 0


def sample_order(anchor, last):
    """Start with the reference page, then bisect the rest of the book."""
    if last < anchor:
        return
    yield anchor
    intervals = deque([(anchor + 1, last)])
    while intervals:
        start, end = intervals.popleft()
        if start > end:
            continue
        middle = (start + end) // 2
        yield middle
        intervals.extend(((start, middle - 1), (middle + 1, end)))


def scan(task):
    edition, page, path = task
    try:
        gray = subprocess.check_output(
            ["pdftoppm", "-gray", "-singlefile", "-scale-to", "2700",
             "-f", str(page), "-l", str(page), str(path)],
            stderr=subprocess.DEVNULL, timeout=35)
        if not gray.startswith(b"P5"):
            raise ValueError("Missing grayscale data")
    except (OSError, subprocess.SubprocessError, ValueError):
        return edition, page, {"render_error": True}
    try:
        data = subprocess.check_output(["node", str(HERE / "bulk-page.cjs")],
                                       input=gray, stderr=subprocess.DEVNULL, timeout=60)
        return edition, page, json.loads(data)
    except (OSError, subprocess.SubprocessError, ValueError):
        return edition, page, {"runner_error": True}


def empty():
    return dict(pages=0, blank=0, render_error=0, runner_error=0, both_returned=0,
                outputs_differ=0, only_one_returned=0, neither_returned=0,
                **{mode: dict.fromkeys(FIELDS, 0) for mode in MODES})


def count(stats, page):
    for reason in ("blank", "render_error", "runner_error"):
        if page.get(reason):
            stats[reason] += 1
            return
    stats["pages"] += 1
    for mode in MODES:
        for key in FIELDS:
            stats[mode][key] += page[mode][key]
    zero = sum(page[mode]["zero"] for mode in MODES)
    stats[("both_returned", "only_one_returned", "neither_returned")[zero]] += 1
    stats["outputs_differ"] += page.get("outputs_differ", 0)


def run(folder):
    totals = empty()
    editions, references, queue = {}, {}, deque()
    for key, anchor in ANCHORS.items():
        pdf = folder / (key + ".pdf")
        last = page_count(pdf)
        editions[key] = dict(empty(), pdf_pages=last, no_notes=[], skipped_blank=[])
        references[key] = dict(pdf_page=anchor, status="unavailable")
        queue.append((key, iter(sample_order(anchor, last)), pdf))

    # Balance by edition until its eligible pages run out. Blank pages and
    # failed rasterizations are recorded separately and replaced if possible.
    with ThreadPoolExecutor(max_workers=2) as pool:
        while queue and totals["pages"] < TARGET:
            batch = []
            while queue and len(batch) < min(8, TARGET - totals["pages"]):
                key, pages, pdf = queue.popleft()
                page = next(pages, None)
                if page is not None:
                    queue.append((key, pages, pdf))
                    batch.append((key, page, pdf))
            for key, number, result in pool.map(scan, batch):
                count(totals, result)
                count(editions[key], result)
                # Page numbers allow manual review of covers and advertising.
                # A recognizer failure alone is never grounds to exclude a page.
                if result.get("blank"):
                    editions[key]["skipped_blank"].append(number)
                elif all(result.get(mode, {}).get("zero") for mode in MODES):
                    editions[key]["no_notes"].append(number)
                if number == ANCHORS[key]:
                    ref = references[key]
                    ref["status"] = next((r for r in ("blank", "render_error", "runner_error")
                                          if result.get(r)), "checked")
                    if ref["status"] == "checked":
                        for mode in MODES:
                            ref[mode] = {k: result[mode][k] for k in ("staff_rows", "rows_with_notes", "zero")}
            print(f"Rendered and evaluated {totals['pages']} nonblank pages.", flush=True)
    for stats in [totals, *editions.values()]:
        for mode in MODES:
            stats[mode]["nonempty"] = stats["pages"] - stats[mode]["zero"]
    return {
        "target": TARGET, "scale_to": 2700, "enhancement": "auto",
        "model_present": (HERE.parents[1] / "web" / "model.js").is_file(),
        "definitions": {
            "pages": "Nonblank rasterized pages processed in both modes, including zero detections.",
            "nonempty": "Pages producing any candidate notes. This is coverage, not accuracy.",
            "staff_rows": "Detected staff rows in returned results. Failed scans contribute zero.",
            "rows_with_notes": "Detected rows containing at least one candidate note.",
            "disagreement": "Pages flagged for review after enhancement or a local scan changed a staff.",
            "no_notes": "PDF page numbers with no notes in either mode, retained in the denominator.",
            "outputs_differ": "Pages where simple and advanced both returned results but their XML differed.",
            "engine_error": "Unexpected recognition exceptions, included in zero.",
            "sampling": "Round-robin across editions. Begin with the previous reference page, then bisect later pages.",
            "excluded": "Rendering failures, runner failures and pages under 0.05% ink below gray 190.",
            "limitations": "Fixed treble clef and 4/4 settings. No reference alignments or pitch, rhythm or voice accuracy."
        },
        "totals": totals, "editions": editions, "reference_pages": references,
    }


def check_controls(report):
    """Compare against verified non-score pages and the four release baselines."""
    problems = []
    total = report["totals"]
    if total["pages"] != TARGET or total["render_error"] or total["runner_error"]:
        problems.append("Incomplete rendering or evaluation. Check the PDF downloads and workers.")
    for mode in MODES:
        if total[mode]["engine_error"]:
            problems.append(f"Unexpected recognition exception in {mode}.")
    for key, (last, pages) in NON_MUSIC.items():
        item = report["editions"][key]
        if item["pdf_pages"] != last or item["pages"] + item["blank"] != last - ANCHORS[key] + 1:
            problems.append(f"{key} has missing or changed control pages. Recheck this edition.")
            continue
        skipped = pages.intersection(item["skipped_blank"])
        if skipped:
            problems.append(f"{key} excluded controls as blank {sorted(skipped)}.")
        flagged = pages.difference(skipped, item["no_notes"])
        if flagged:
            problems.append(f"{key} emitted notes on non-score pages {sorted(flagged)}.")
    for key, baseline in MIN_ROWS.items():
        ref = report["reference_pages"][key]
        if ref["status"] != "checked":
            problems.append(f"{key} reference page unavailable.")
            continue
        for mode in MODES:
            if ref[mode]["rows_with_notes"] < baseline:
                problems.append(f"{key} {mode} fell below {baseline} rows with notes.")
    return problems


def summary(report):
    rows = ["## Local image recognition coverage", "",
            "Both modes use automatic enhancement. A nonempty page can still be transcribed incorrectly.", "",
            "| Edition | Pages | Simple nonempty | Advanced nonempty | Both empty | Simple / advanced scan disagreements |",
            "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for key, item in [*report["editions"].items(), ("Total", report["totals"])]:
        a, b = item["simple"], item["advanced"]
        rows.append(f"| {key} | {item['pages']} | {a['nonempty']} | {b['nonempty']} | "
                    f"{item['neither_returned']} | {a['disagreement']} / {b['disagreement']} |")
    rows.extend(["", "### PDF pages for manual review", "",
                 "The no-output list may include covers, ads or scores missed by both modes.", ""])
    for key, item in report["editions"].items():
        if item["no_notes"] or item["skipped_blank"]:
            rows.append(f"- {key} — no notes {sorted(item['no_notes'])}, "
                        f"excluded blank {sorted(item['skipped_blank'])}")
    rows.extend(["", "### Regression checks", "",
                 "Seven non-music pages (Sousa 5, Czerny 30–32 and 34–36) should return no notes.",
                 "The four reference pages must retain their baseline row coverage in both modes.", ""])
    problems = check_controls(report)
    rows.extend(f"- {p}" for p in (problems or ["All controls passed. This does not measure note accuracy."]))
    total = report["totals"]
    rows.extend(["", f"Mode outputs differed on {total['outputs_differ']} of {total['both_returned']} pages "
                 f"with two results. {total['only_one_returned']} pages produced a result in just one mode.",
                 "", f"Excluded {total['blank']} blank pages, {total['render_error']} rendering failures and "
                 f"{total['runner_error']} worker failures.", "",
                 "### Previous reference pages", "", "Rows with notes / detected rows", "",
                 "| Edition | PDF page | Simple | Advanced |", "| --- | ---: | ---: | ---: |"])
    for key, ref in report["reference_pages"].items():
        values = [f"{ref[m]['rows_with_notes']} / {ref[m]['staff_rows']}" if m in ref else ref["status"]
                  for m in MODES]
        rows.append(f"| {key} | {ref['pdf_page']} | {values[0]} | {values[1]} |")
    return "\n".join(rows) + "\n"


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="scorebraille-coverage-") as temp:
        fetch(temp)
        report = run(Path(temp) / "samples")
    Path("coverage.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    markdown = summary(report)
    print(markdown)
    print("METRICS", json.dumps(report["totals"], sort_keys=True))
    if os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as output:
            output.write(markdown)
    if check_controls(report):
        sys.exit("Historical regression checks failed. See the summary for the affected pages.")
