"""Fresh CI emulator only. Test a debug build, never ship the test tools."""
import os
from pathlib import Path
import re
import subprocess
import time
from zipfile import ZipFile

import sys
sys.path.insert(0, str(Path('.github/checks').resolve()))
from android_ui import ACTIVITY, adb

OUT = Path(".build/reader")
PROBE = "org.scorebraille.probe"
APK = OUT / "probe.apk"


def build_probe():
    sdk = Path(os.environ["ANDROID_HOME"])
    platform = sdk / "platforms/android-35/android.jar"
    tools = sdk / "build-tools/35.0.0"
    OUT.mkdir(parents=True, exist_ok=True)
    manifest = OUT / "AndroidManifest.xml"
    manifest.write_text(f'''<manifest xmlns:android="http://schemas.android.com/apk/res/android"
        package="{PROBE}"><uses-sdk android:minSdkVersion="30" android:targetSdkVersion="35"/>
        <queries><package android:name="com.android.talkback"/><package android:name="io.github.rongyaolee.scorebraille"/></queries>
        <application android:label="Reader check"/>
        <instrumentation android:name=".ReaderProbe" android:targetPackage="{PROBE}"/>
        </manifest>''')
    subprocess.check_call([tools / "aapt2", "link", "--manifest", manifest, "-I", platform, "-o", APK])
    subprocess.check_call(["javac", "--release", "8", "-classpath", platform, "-d", OUT,
                           Path('.github/checks/ReaderProbe.java')])
    subprocess.check_call([tools / "d8", "--lib", platform, "--min-api", "30", "--output", OUT,
                           *OUT.glob("org/scorebraille/probe/*.class")])
    with ZipFile(APK, "a") as z:
        z.write(OUT / "classes.dex", "classes.dex")
    subprocess.check_call([tools / "zipalign", "-f", "4", APK, OUT / "aligned.apk"])
    subprocess.check_call([tools / "apksigner", "sign", "--ks", ".build/android/debug.p12",
                           "--ks-pass", "pass:android", "--out", APK, OUT / "aligned.apk"])


def exercise(mode):
    print(adb("shell", "am", "start", "-S", "-W", "-n", ACTIVITY, timeout=45))
    result = adb("shell", "am", "instrument", "-w", "-e", "mode", mode,
                 PROBE + "/.ReaderProbe", timeout=150)
    print(result)
    if mode == 'talkback':
        time.sleep(1)
        lines = adb('logcat', '-d', '-v', 'raw', 'ReaderUtterance:I', '*:S')
        print('TalkBack to test TTS', lines[-4000:])
        if not lines:
            print(adb("shell", "settings", "get", "secure", "tts_default_synth"))
            print(adb("logcat", "-d", "-v", "brief", "TextToSpeech:V", "FailoverTextToSpeech:V", "*:S")[-2500:])
    if "READER_PASS_" + mode not in result:
        print(adb("logcat", "-b", "crash", "-d", "-t", "40"))
        raise SystemExit(mode + " did not complete.")


def main():
    if os.environ.get("GITHUB_ACTIONS") != "true" or adb("shell", "getprop", "ro.kernel.qemu") != "1":
        raise SystemExit("Requires the disposable GitHub Actions emulator")
    build_probe()
    print(adb("install", ".build/android/ScoreBraille-debug.apk", timeout=60))
    print(adb("install", str(APK), timeout=60))
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    time.sleep(5)
    print(adb("install", "tts/sink.apk", timeout=60))
    print(adb("install", "download/talkback-test.apk", timeout=90))
    pkg = "com.android.talkback"
    service = pkg + "/com.google.android.marvin.talkback.TalkBackService"
    print(adb("shell", "pm", "list", "packages", "-s", "talkback") or "No preinstalled TalkBack")
    services=adb("shell", "cmd", "package", "query-services", "--components", "-a",
              "android.accessibilityservice.AccessibilityService", "-p", pkg)
    print(services)
    for line in services.splitlines():
        if line.strip().startswith(pkg+"/") and line.strip().endswith("TalkBackService"):
            service=line.strip()
    print("TalkBack component", service)
    print(adb("shell","dumpsys package com.android.talkback | grep -iE 'TalkBackService|PreferencesActivity|stopped=' | head -30"))
    prefs = '<map><boolean name="first_time_user" value="false"/><boolean name="has_training_exit" value="true"/></map>'
    for parent in ["/data/user_de/0/", "/data/user/0/"]:
        folder = parent + pkg + "/shared_prefs"
        adb("shell", "run-as", pkg, "mkdir", "-p", folder)
        subprocess.run(["adb", "shell", "-T", "run-as", pkg, "tee", folder + "/" + pkg + "_preferences.xml"],
                       input=prefs, text=True, check=True)
    # This throwaway AVD must send only synthetic demo text to the local sink.
    # Some images prefer the system TTS after installing a new engine.
    subprocess.run(["adb", "shell", "pm", "disable-user", "--user", "0", "com.google.android.tts"], timeout=20)
    print(adb("shell", "cmd", "package", "query-services", "--components", "-a",
              "android.intent.action.TTS_SERVICE"))
    adb("shell", "settings", "put", "secure", "tts_default_synth", "org.example.speechtest")
    print(adb("shell", "am", "start", "-W", "-n", "org.example.speechtest/.Prime", timeout=45))
    time.sleep(6)
    print("Voice self-test", adb('logcat', '-d', '-v', 'raw', 'ReaderUtterance:I', '*:S')[-300:])
    adb("shell", "input", "keyevent", "KEYCODE_BACK")
    # A newly installed service can still be stopped. Launch its own settings first.
    subprocess.run(['adb','shell','am','start','-W','-n',pkg+'/.TalkBackPreferencesActivity'],timeout=45)
    print(adb('shell','dumpsys package com.android.talkback | grep stopped='))
    adb("shell", "input", "keyevent", "KEYCODE_HOME")
    for attempt in range(3):
        adb("shell", "settings", "put", "secure", "enabled_accessibility_services", service)
        adb("shell", "settings", "put", "secure", "accessibility_enabled", "1")
        time.sleep(13)
        status = adb("shell", "dumpsys", "accessibility")
        print("Enabled", adb("shell", "settings", "get", "secure", "enabled_accessibility_services"))
        print(status[:2600])
        if "touchExplorationEnabled=true" in status:
            break
        adb("shell", "settings", "delete", "secure", "enabled_accessibility_services")
        time.sleep(2)
    else:
        lines = adb("logcat", "-d", "-t", "2000")
        print("\n".join(x for x in lines.splitlines() if re.search("accessibility|talkback|exception", x, re.I))[-4600:])
        exercise("tree")
        raise SystemExit("Tree check passed, TalkBack touch exploration not enabled.")
    print("Before app", adb("logcat", "-d", "-v", "brief", "TextToSpeech:V", "ReaderUtterance:I", "*:S")[-1800:])
    adb("logcat", "-c")
    exercise("talkback")
    print("TalkBack focus and double tap verified. Speech audio and physical gestures not tested.")


if __name__ == "__main__":
    main()
