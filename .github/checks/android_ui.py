"""Exercise the published APK through accessible labels, without playing audio or taking a photo."""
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


def find(pattern, screen, *, scrolls=0, timeout=25, tap=False):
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
                adb("shell", "input", "swipe", x, str(height * 3 // 4),
                    x, str(height * 2 // 5), "550")
                scrolls -= 1
                misses = 0
        except (ET.ParseError, subprocess.SubprocessError) as exc:
            last = str(exc)
    raise SystemExit(f"Missing accessible control or text {pattern!r}. Last screen: {last}")


def row(number):
    # Match the selected line's count or the current note description, not a generic button.
    return (rf"(?:第\s*{number}\s*行\s*[，,]\s*(?:第|\d+\s*个音符)"
            rf"|Line\s+{number}\s*,\s*(?:Bar\b|\d+\s+notes\b))")


def check():
    previous = Path("previous/ScoreBraille-release.apk")
    if previous.is_file():
        print("Installing signed v0.3.4 before the upgrade", adb("install", str(previous), timeout=60))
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
    pid = adb("shell", "pidof", PACKAGE)
    find(CAMERA, screen, scrolls=2)  # Check presence only. Never launch a camera.
    find(ADVANCED, screen, tap=True)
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
    find(r"^(?:跳至打印与装订|Go to printing and binding)", screen, scrolls=4, tap=True, timeout=50)
    find(r"^(?:打印与装订|Printing and binding)", screen, scrolls=2, tap=True)
    find(r"(?:正文每行最多 29 方|29 music cells per line)", screen, scrolls=5, timeout=50)
    find(r"(?:导出首页试压 BRF|Test first page)", screen, scrolls=2)
    find(r"(?:导出装订版 BRF|Export bound BRF)", screen, scrolls=2)
    find(r"(?:导出 A4 校样 PDF|Export A4 proof)", screen, scrolls=2)
    print("Verified binding controls and tactile test-page actions.", flush=True)
    return_to_demos()
    find(DEMO, screen, tap=True, scrolls=2)
    find(GUIDE, screen, scrolls=3)
    find(row(1), screen, scrolls=4, timeout=45)
    for number in (2, 3):
        find(NEXT, screen, scrolls=1, tap=True)
        find(row(number), screen, scrolls=1)
    find(READ, screen, scrolls=3)  # TTS availability varies across emulator images.
    return_to_demos()
    find(PAIRED, screen, scrolls=2, tap=True)
    find(GUIDE, screen, scrolls=3)
    find(row(1), screen, scrolls=5, timeout=55)
    find(NEXT, screen, scrolls=2, tap=True)
    find(row(3), screen, scrolls=2)
    print("Paired staff demo moved from source line 1 to 3.", flush=True)
    return_to_demos()
    find(SUSTAIN, screen, scrolls=3, tap=True, timeout=45)
    find(OPEN_SUSTAIN, screen, scrolls=9, tap=True, timeout=75)
    find(RETURN_MAIN, screen, scrolls=3, tap=True, timeout=40)
    find(OPEN_SUSTAIN, screen, scrolls=3, timeout=40)
    print("Dotted half-note review opened and returned to the main reading.", flush=True)
    activities = adb("shell", "dumpsys", "activity", "activities")
    foreground = any("resumedactivity" in line.lower() and PACKAGE in line
                     for line in activities.splitlines())
    if not foreground or not pid or adb("shell", "pidof", PACKAGE) != pid:
        raise SystemExit("MainActivity did not remain in the foreground")
    print(f"Blind mode and all three lines verified in the same app process (PID {pid}).")


if __name__ == "__main__":
    try:
        check()
    except (SystemExit, subprocess.SubprocessError):
        print(adb("logcat", "-b", "crash", "-d", "-t", "80"))
        print(adb("logcat", "-b", "events", "-d", "-s", "am_anr", "am_crash"))
        raise
