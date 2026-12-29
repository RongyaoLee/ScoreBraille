"""Inspect the published APK's WebView labels. Keep TalkBack probing separate."""
import os
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PACKAGE = "io.github.rongyaolee.scorebraille"
ACTIVITY = PACKAGE + "/.MainActivity"
TREE = "/sdcard/scorebraille-ui.xml"


def adb(*args, timeout=15):
    return subprocess.check_output(["adb", *args], text=True, encoding="utf-8",
                                   errors="replace", timeout=timeout).strip()


BLIND = r"^(?:盲人模式|Blind mode)"
CAMERA = r"^(?:拍照识谱|Scan with camera)"
ADVANCED = r"^(?:进阶示例|Advanced demo)$"
EIGHTHS = r"(?:\b4\s*个八分音符|\b4\s+eighth notes\b)"
SUSTAIN = r"^(?:附点长音示例|Dotted sustain demo)$"
OPEN_SUSTAIN = r"^(?:切换到附点长音|Review dotted sustains)"
RETURN_MAIN = r"^(?:返回常规读谱|Return to main reading)"
PAIRED = r"^(?:双谱表示例|Paired staff demo)$"
DEMO = r"^(?:三行示例|Three[- ]line demo)"
GUIDE = r"盲人模式已开启|Blind mode is on|跳至听读|Go to reader"
NEXT = r"^(?:下一行|Next line)"
READ = r"^(?:从头连读|Read all)\b"
SIMPLE = r"^(?:读屏简版|Simple reader)"
PRACTICE = r"^(?:逐音练习|Practice one note at a time)"
NEXT_NOTE = r"^(?:下一音|Next note)"
NEXT_BAR = r"^(?:下一小节|Next bar)"
FULL = r"^(?:返回完整版|Back to full view)"
BAR_TWO = r"(?:第\s*2\s*小节|\bBar\s+2\b)"


def visible(root, width, height):
    """Ignore offscreen WebView nodes and clip partially visible controls."""
    for node in root.iter("node"):
        if node.get("package") != PACKAGE:
            continue
        coords = list(map(int, re.findall(r"-?\d+", node.get("bounds", ""))))
        if len(coords) != 4:
            continue
        x1, y1, x2, y2 = coords
        x1, x2 = max(0, x1), min(width, x2)
        y1, y2 = max(0, y1), min(height, y2)
        if x2 - x1 < 8 or y2 - y1 < 8:
            continue
        for key in ("text", "content-desc"):
            label = " ".join(node.get(key, "").split())
            if label:
                yield label, ((x1 + x2) // 2, (y1 + y2) // 2), node.get("enabled") != "false"


def find(pattern, screen, *, scrolls=0, timeout=25, tap=False, upward=False):
    """Re-read the tree after each action and target only an observed control."""
    deadline = time.monotonic() + timeout
    width, height = screen
    last = "No readable accessibility tree"
    misses = 0
    empty = 0
    while time.monotonic() < deadline:
        time.sleep(0.7)
        try:
            report = adb("shell", "uiautomator", "dump", TREE)
            if "ERROR" in report.upper():
                last = report
                continue
            root = ET.fromstring(adb("exec-out", "cat", TREE))
            items = list(visible(root, width, height))
            if not items:
                empty += 1
                nodes = list(root.iter("node"))
                packages = sorted({n.get("package", "") for n in nodes})
                last = f"{len(nodes)} nodes, no visible app labels, packages={packages}"
                if empty in (1, 4, 8):
                    print(last, [n.get("class") for n in nodes[:10]], flush=True)
                    focus = adb("shell", "dumpsys", "window")
                    print([line.strip() for line in focus.splitlines()
                           if "mCurrentFocus" in line or "mFocusedApp" in line], flush=True)
                if packages == ["android"]:
                    dialog = " ".join(n.get("text", "") for n in nodes).strip()
                    print("Emulator system dialog:", dialog[:350], flush=True)
                    if re.search("ScoreBraille|谱点|"+re.escape(PACKAGE), dialog, re.I):
                        raise SystemExit(f"System dialog for app under test: {dialog[:350]}")
                    # Slow boot can stall the launcher or System UI. Only select Wait
                    # on that unrelated ANR. Never dismiss an app failure or permission.
                    if re.search(r"System UI|Pixel Launcher|Launcher3|Google Play services|system process",
                                 dialog, re.I):
                        for n in nodes:
                            if n.get("resource-id") != "android:id/aerr_wait" or n.get("text") != "Wait":
                                continue
                            left, top, right, bottom = map(int, re.findall(r"\d+", n.get("bounds", "")))
                            adb("shell", "input", "tap", str((left+right)//2), str((top+bottom)//2))
                            print("Waiting for the emulator system UI.", flush=True)
                            break
                if empty == 4 and pattern == BLIND and tap and PACKAGE not in packages:
                    # On a cold emulator the boot UI can take focus after am start.
                    # Only restore the initial activity, never restart during navigation.
                    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
                    adb("shell", "wm", "dismiss-keyguard")
                    adb("shell", "am", "start", "-W", "-n", ACTIVITY, timeout=45)
                continue
            last = " | ".join(label[:145] for label, _, _ in items[-26:])
            for label, (x, y), enabled in items:
                if not re.search(pattern, label, re.I) or (tap and not enabled):
                    continue
                print("Tap" if tap else "Found", label[:100], flush=True)
                if tap:
                    adb("shell", "input", "tap", str(x), str(y))
                return
            misses += 1
            if scrolls and misses >= 2:
                if pattern == EIGHTHS:
                    print("Seeking rhythm summary. Last visible label:", items[-1][0][:180], flush=True)
                # Short, overlapping swipes avoid skipping past the reader controls.
                x = str(width * 4 // 5)
                start, end = str(height * 3 // 4), str(height * 2 // 5)
                if upward:
                    start, end = end, start
                adb("shell", "input", "swipe", x, start, x, end, "550")
                scrolls -= 1
                misses = 0
        except (ET.ParseError, subprocess.SubprocessError) as exc:
            last = str(exc)
    raise SystemExit(f"Missing accessible control or text {pattern!r}. Last screen: {last}")


def row(number):
    # Match the selected line's count or the current note description, not a generic button.
    return (rf"(?:第\s*{number}\s*行\s*[，,]\s*(?:第|\d+\s*个音符)"
            rf"|Line\s+{number}\s*,\s*(?:Bar\b|\d+\s+notes\b)"
            rf"|第\s*{number}\s*行\s*，\s*共\s*\d+\s*行"
            rf"|Line\s+{number}\s+of\s+\d+\b)")


def simple_reader(screen):
    """Start in bar one of the three-line demo and return in bar two."""
    find(SIMPLE, screen, tap=True, scrolls=6, timeout=55, upward=True)
    find(PRACTICE, screen, tap=True, scrolls=5, timeout=50)
    for ordinal in (2, 3):
        find(NEXT_NOTE, screen, tap=True, scrolls=2)
        # Assert the current note, not just the presence of another button.
        find(rf"本小节第\s*{ordinal}\s*音|\bNote\s+{ordinal}\s+of\s+4\b",
             screen, scrolls=2, upward=True)
    find(NEXT_BAR, screen, tap=True, scrolls=2)
    find(BAR_TWO, screen, scrolls=2, upward=True)
    find(FULL, screen, tap=True, scrolls=5, timeout=45, upward=True)
    # The full reader counts notes across the score. The simple reader
    # calls this note 1 of 3, so an unchanged screen cannot pass.
    find(r"第\s*2\s*小节，\s*第\s*5\s*音|\bBar\s+2,\s*note\s+5\b", screen, scrolls=2)
    print("Simple reader: two note steps, bar change and full-view return verified.")


def talkback_probe():
    """Probe only preinstalled TalkBack on the disposable CI emulator.

    UI Automator can suppress accessibility services during a dump. Finish
    every tree assertion before enabling the service, and do not dump again.
    """
    if os.getenv("GITHUB_ACTIONS") != "true" or not any(
            adb("shell", "getprop", prop) == "1" for prop in ("ro.kernel.qemu", "ro.boot.qemu")):
        print("TalkBack skipped outside the disposable CI emulator.")
        return
    try:
        services = adb("shell", "cmd", "package", "query-services", "--components",
                       "-a", "android.accessibilityservice.AccessibilityService")
    except subprocess.SubprocessError:
        print("::warning::TalkBack availability unknown. Only the Android accessibility tree was tested.")
        return
    match = re.search(r"(?m)^\s*(com\.google\.android\.marvin\.talkback/"
                      r"(?:com\.google\.android\.marvin\.talkback)?\.TalkBackService)\s*$", services)
    if not match:
        print("TalkBack NOT preinstalled or disabled. Only the Android accessibility tree was tested.")
        return
    keys = ("enabled_accessibility_services", "accessibility_enabled")
    saved = {key: adb("shell", "settings", "get", "secure", key) for key in keys}
    if saved[keys[0]] not in ("null", "") or saved[keys[1]] not in ("null", "0"):
        print("TalkBack probe skipped to preserve existing accessibility settings.")
        return
    try:
        adb("shell", "settings", "put", "secure", keys[0], match[1])
        adb("shell", "settings", "put", "secure", keys[1], "1")
        for _ in range(10):
            time.sleep(1)
            report = adb("shell", "dumpsys", "accessibility")
            if (re.search(r"(?i)touchExplorationEnabled\s*=\s*true", report) and
                    "com.google.android.marvin.talkback" in adb("shell", "ps", "-A")):
                print("TalkBack process and touch exploration active. No gesture or speech verification.")
                return
        print("::warning::TalkBack found, but touch exploration was not confirmed.")
    finally:
        for key, value in saved.items():
            if not value or value == "null":
                adb("shell", "settings", "delete", "secure", key)
            else:
                adb("shell", "settings", "put", "secure", key, value)


def check():
    previous = Path("previous/ScoreBraille-release.apk")
    if previous.is_file():
        print("Installing signed v0.3.7 before the upgrade", adb("install", str(previous), timeout=60))
    print(adb("install", "-r", "ScoreBraille-release.apk", timeout=60))
    version = Path("VERSION").read_text(encoding="utf-8").strip().removeprefix("v").split("-")[0]
    package = adb("shell", "dumpsys", "package", PACKAGE)
    if not re.search(r"(?m)^\s*versionName=" + re.escape(version) + r"\s*$", package):
        raise SystemExit(f"Installed package does not match the requested release {version}")
    print("Verified installed version", version)
    size = re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size"))
    screen = tuple(map(int, size[-1]))
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    # Wait for the emulator launcher to settle before the first WebView load.
    try:
        adb("shell", "am", "wait-for-broadcast-idle", timeout=20)
    except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
        print("Boot broadcasts are still active, waiting for accessible labels.")
    print(adb("shell", "am", "start", "-W", "-n", ACTIVITY, timeout=45))
    find(BLIND, screen, timeout=90, tap=True)
    print("TalkBack packages in this image:", adb("shell", "pm", "list", "packages", "talkback") or "none")
    pid = adb("shell", "pidof", PACKAGE)
    find(CAMERA, screen, scrolls=2)  # Check presence only. Never launch a camera.
    # Selecting a demo now moves focus *past* the guide, to the reader.
    find(GUIDE, screen, scrolls=3)
    find(ADVANCED, screen, tap=True, scrolls=3, upward=True)
    # The added layout controls and reading guide move the visible summary
    # below the preview on a phone. Still require the exact count in the UI.
    find(EIGHTHS, screen, scrolls=12, timeout=105)

    def return_to_demos():
        # Return to the demo controls from the live announcement or summary.
        width, height = screen
        for _ in range(7):
            x = str(width * 4 // 5)
            adb("shell", "input", "swipe", x, str(height // 4), x, str(height * 4 // 5), "325")
        find(BLIND, screen)

    return_to_demos()
    find(DEMO, screen, tap=True, scrolls=2)
    find(row(1), screen, scrolls=4, timeout=45)
    simple_reader(screen)
    for number in (2, 3):
        find(NEXT, screen, scrolls=1, tap=True)
        find(row(number), screen, scrolls=1)
    find(READ, screen, scrolls=5, timeout=55)  # TTS availability varies across emulator images.
    return_to_demos()
    find(PAIRED, screen, scrolls=2, tap=True)
    find(row(1), screen, scrolls=5, timeout=55)
    find(NEXT, screen, scrolls=2, tap=True)
    find(row(3), screen, scrolls=2)
    print("Paired staff demo moved from source line 1 to 3.", flush=True)
    return_to_demos()
    find(SUSTAIN, screen, scrolls=3, tap=True, timeout=45)
    # The voice selector is directly above the now-focused position heading.
    find(OPEN_SUSTAIN, screen, scrolls=4, upward=True, tap=True, timeout=45)
    find(RETURN_MAIN, screen, scrolls=3, tap=True, timeout=40)
    find(OPEN_SUSTAIN, screen, scrolls=3, timeout=40)
    print("Dotted half-note review opened and returned to the main reading.", flush=True)
    activities = adb("shell", "dumpsys", "activity", "activities")
    foreground = any("resumedactivity" in line.lower() and PACKAGE in line
                     for line in activities.splitlines())
    if not foreground or not pid or adb("shell", "pidof", PACKAGE) != pid:
        raise SystemExit("MainActivity did not remain in the foreground")
    print(f"Blind mode and all three lines verified in the same app process (PID {pid}).")
    talkback_probe()


if __name__ == "__main__":
    try:
        check()
    except (SystemExit, subprocess.SubprocessError):
        print(adb("logcat", "-b", "crash", "-d", "-t", "80"))
        print(adb("logcat", "-b", "events", "-d", "-s", "am_anr", "am_crash"))
        raise
