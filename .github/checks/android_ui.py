"""Verify the installed release through Android's accessibility tree."""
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


def labels(root):
    for node in root.iter("node"):
        if node.get("package") != PACKAGE:
            continue
        label = " ".join(node.get(key, "") for key in ("text", "content-desc")).strip()
        if label:
            yield label


def check():
    print(adb("install", "-r", "ScoreBraille-debug.apk", timeout=60))
    adb("shell", "wm", "dismiss-keyguard")
    print(adb("shell", "am", "start", "-W", "-n", ACTIVITY, timeout=45))
    deadline = time.monotonic() + 65
    last = "No readable accessibility tree"
    while time.monotonic() < deadline:
        time.sleep(2)
        try:
            adb("shell", "uiautomator", "dump", TREE)
            root = ET.fromstring(adb("exec-out", "cat", TREE))
            names = list(labels(root))
            last = " | ".join(names[:20])
            button = next((name for name in names if re.search(
                r"盲人模式|blind (?:user )?mode|screen[- ]reader mode|accessibility mode",
                name, re.I)), None)
            if not button or not any(re.search(
                    r"谱点|五线谱|导入乐谱|ScoreBraille|import score|sheet music", name, re.I)
                    for name in names):
                continue
            pid = adb("shell", "pidof", PACKAGE)
            time.sleep(2)
            activities = adb("shell", "dumpsys", "activity", "activities")
            foreground = any("resumedactivity" in line.lower() and PACKAGE in line
                             for line in activities.splitlines())
            if foreground and pid and adb("shell", "pidof", PACKAGE) == pid:
                print(f"Release remained in foreground (PID {pid}). Accessible control: {button}")
                print(last)
                return
            last = "MainActivity did not stay in the foreground"
        except (ET.ParseError, subprocess.SubprocessError) as exc:
            last = str(exc)
    raise SystemExit("Android UI check failed. " + last)


if __name__ == "__main__":
    try:
        check()
    except (SystemExit, subprocess.SubprocessError):
        print(adb("logcat", "-b", "crash", "-d", "-t", "80"))
        raise
