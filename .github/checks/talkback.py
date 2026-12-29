"""Exercise Google's PhoneDebug TalkBack on a fresh API 35 CI emulator.

Use the service's own TreeDebug dump. UIAutomator could suspend TalkBack.
This checks accessibility focus and activation, not synthesized audio.
"""
import os
import re
import shlex
import subprocess
import time

APP = "io.github.rongyaolee.scorebraille"
TB = "com.android.talkback"
SERVICE = TB + "/com.google.android.marvin.talkback.TalkBackService"
PRACTICE = r"Practice from this note|从当前音练习"
NEXT = r"Next note|下一音"


def shell(*args, timeout=20):
    return subprocess.check_output(["adb", "shell", shlex.join(args)], timeout=timeout,
                                   encoding="utf-8", errors="replace").strip()


def tree():
    report = shell("dumpsys", "activity", "service", "TalkBackService", "node_hierarchy")
    if "Current Node Hierarchy:" not in report:
        print(report[:1100])
        raise RuntimeError("TalkBack node_hierarchy unavailable. Need a userdebug/eng image.")
    return report


def focus(report):
    return " ".join(label for line in report.splitlines() if ":accessibilityFocused" in line
                    for label in re.findall(r":(?:TEXT|CONTENT)\{([^}]*)", line))


def seek(pattern, width, height):
    previous = focus(tree())
    stalled = 0
    changed = 0
    for _ in range(26):
        if re.search(pattern, previous, re.I):
            print("Reached", previous[:110], "using", changed, "verified focus moves")
            return
        if stalled < 2:
            action = "swipe right"
            shell("input", "touchscreen", "swipe", str(width // 4), str(height // 2),
                  str(3 * width // 4), str(height // 2), "130")
        else:
            modifier = "ALT_LEFT" if stalled == 2 else "META_LEFT"
            action = modifier + " + Right"
            shell("input", "keycombination", "KEYCODE_" + modifier, "KEYCODE_DPAD_RIGHT")
        time.sleep(1)
        current = focus(tree())
        print(action, "TalkBack accessibility focus:", current[:110] or "(no label)", flush=True)
        if previous != current and current:
            changed += 1
            stalled = 0
        else:
            stalled += 1
        if stalled >= 4:
            break
        previous = current
    raise RuntimeError("Could not move TalkBack focus to " + pattern)


def activate(control, ordinal, width, height):
    # Tap away from the focused button. Only a changed bar/ordinal in the
    # TalkBack tree can confirm activation. Avoid retrying after a focus loss.
    pattern = rf"Note\s+{ordinal}\s+of\s+4\b|本小节第\s*{ordinal}\s*音"
    for gesture in ("double tap", "ALT_LEFT", "META_LEFT"):
        before = tree()
        if not re.search(control, focus(before), re.I) or re.search(pattern, before, re.I):
            raise RuntimeError("Unexpected starting position or lost TalkBack focus")
        if gesture == "double tap":
            tap = f"input touchscreen tap {width // 2} {height * 4 // 5}"
            shell("sh", "-c", tap + "; sleep 0.055; " + tap)
        else:
            shell("input", "keycombination", "KEYCODE_" + gesture, "KEYCODE_ENTER")
        time.sleep(1)
        after = tree()
        entry = next((line for line in after.splitlines() if re.search(pattern, line, re.I)), None)
        if entry:
            label = re.findall(r":(?:TEXT|CONTENT)\{([^}]*)", entry)
            print("Observed", gesture, "on", focus(before)[:70], "=>", str(label)[:160],
                  "focus:", focus(after)[:100], flush=True)
            return
    raise RuntimeError("Could not verify activation for note " + str(ordinal))


def main():
    if (os.environ.get("GITHUB_ACTIONS") != "true" or
            not any(shell("getprop", p) == "1" for p in ("ro.kernel.qemu", "ro.boot.qemu")) or
            shell("getprop", "ro.build.version.sdk") != "35"):
        raise SystemExit("Requires a fresh, disposable API 35 CI emulator")
    keys = ("enabled_accessibility_services", "accessibility_enabled", "touch_exploration_enabled")
    saved = {k: shell("settings", "get", "secure", k) for k in keys}
    if saved[keys[0]] not in ("null", "") or any(saved[k] not in ("null", "0") for k in keys[1:]):
        raise SystemExit("Refusing to change existing accessibility settings")
    width, height = map(int, re.findall(r"(\d+)x(\d+)", shell("wm", "size"))[-1])
    print("Emulator:", width, height, shell("getprop", "ro.build.type"))
    shell("input", "keyevent", "KEYCODE_WAKEUP")
    shell("wm", "dismiss-keyguard")
    # Google's TalkBackService.shouldShowTutorial() at 229212f. The service
    # migrates default preferences into device-protected storage at startup.
    prefs = "shared_prefs/" + TB + "_preferences.xml"
    de = "/data/user_de/0/" + TB + "/" + prefs
    # Google 16.2 only exposes node_hierarchy at Android Log.VERBOSE.
    xml = ('<map><string name="pref_log_level">2</string><boolean name="first_time_user" value="false"/>'
           '<boolean name="pref_update_welcome_16_2_shown_key" value="true"/>'
           '<boolean name="pref_update_multi_finger_gestures_shown_key" value="true"/>'
           '<int name="pref_notify_new_keymap_key" value="1"/>'
           '<boolean name="has_training_exit" value="true"/>'
           '<boolean name="has_onboarding_exit" value="true"/></map>')
    shell("run-as", TB, "sh", "-c",
          f"test ! -e {prefs} && test ! -e {de} && mkdir -p shared_prefs && "
          f"mkdir -p {de.rsplit('/', 1)[0]} && echo {shlex.quote(xml)} > {prefs} && cp {prefs} {de}")
    try:
        # A package installed through adb starts stopped until first launch.
        print(shell("am","start","-W","-n",TB+"/.TalkBackPreferencesActivity",timeout=45))
        shell("input", "keyevent", "KEYCODE_HOME")
        time.sleep(2)
        shell("settings", "put", "secure", keys[0], SERVICE)
        shell("settings", "put", "secure", keys[1], "1")
        for i in range(45):
            time.sleep(1)
            status = shell("dumpsys", "accessibility")
            if i==18 and TB not in status:
                shell("settings", "put", "secure", keys[0], SERVICE)
                shell("settings", "put", "secure", keys[1], "1")
            if TB in status and re.search(r"touchExplorationEnabled\s*=\s*true", status, re.I):
                break
        else:
            print(status[:2800])
            raise RuntimeError("TalkBack touch exploration not confirmed")
        print("TalkBack touch exploration enabled. Starting WebView test.")
        print(shell("dumpsys", "activity", "service", "TalkBackService", "basic_info")[:900])
        time.sleep(3)
        shell("am", "start", "-W", "-n", APP + "/.MainActivity", timeout=45)
        time.sleep(5)
        for _ in range(8):
            if re.search(PRACTICE+"|"+NEXT, tree(), re.I):
                break
            time.sleep(1)
        else:
            raise RuntimeError("Practice action not found in TalkBack's node hierarchy")
        if re.search(PRACTICE,tree(),re.I):
            seek(PRACTICE, width, height)
            activate(PRACTICE, 1, width, height)
        else:
            print("Touch exploration entered note practice directly.")
        seek(NEXT, width, height)
        for number in (2, 3):
            activate(NEXT, number, width, height)
            if not re.search(NEXT, focus(tree()), re.I):
                raise RuntimeError("Next note lost TalkBack focus")
        print("TalkBack focus and two successive note activations verified. Audio not tested.")
    except Exception:
        # The emulator contains only the built-in demo. Retain diagnostic
        # labels for missing-focus and first-run dialog regressions.
        print(shell("dumpsys", "activity", "service", "TalkBackService","node_hierarchy")[:5500])
        print(shell("logcat", "-d", "-b", "crash", "-t", "20")[-1800:])
        raise
    finally:
        for k, v in saved.items():
            if v in ("null", ""):
                shell("settings", "delete", "secure", k)
            else:
                shell("settings", "put", "secure", k, v)
        shell("am", "force-stop", TB)
        shell("run-as", TB, "rm", "-f", prefs, de)


if __name__ == "__main__":
    main()
