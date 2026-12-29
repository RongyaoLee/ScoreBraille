"""Test signed Android APKs on a disposable emulator. Never bundle these tools."""
import os
from pathlib import Path
import re
import subprocess
import time
import grpc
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


def natural(n):
    assert 0 <= n < 16384
    return bytes([n]) if n < 128 else bytes([128 | (n & 127), n >> 7])


def run_probe(mode):
    # Use the emulator touchscreen. Framework input injection and adb input
    # can reach the WebView directly without passing through touch exploration.
    emu = None
    protos = list((Path(os.environ["ANDROID_HOME"]) / "emulator").rglob("emulator_controller.proto"))
    if protos:
        proto = protos[0].read_text()
        print("Emulator touch configuration", re.findall(r"message Touch(?:Event)?\s*\{[^}]+}", proto)[:2])
        if 'message TouchEvent' in proto and 'message Touch ' in proto:
            from grpc_tools import protoc
            import grpc_tools
            proto_path = str(protos[0].parent)
            rc = protoc.main(["grpc_tools.protoc", "-I" + proto_path, "-I" + str(Path(grpc_tools.__file__).parent / "_proto"), "--python_out=.build", str(protos[0])])
            if rc == 0:
                sys.path.insert(0, str(Path(".build").resolve()))
                try:
                    import emulator_controller_pb2 as emu
                except ImportError:
                    pass
    with grpc.insecure_channel("127.0.0.1:8554") as channel:
        send = channel.unary_unary("/android.emulation.control.EmulatorController/sendTouch")
        proc = subprocess.Popen(["adb", "shell", "am", "instrument", "-w", "-r", "-e", "mode", mode,
                                 PROBE + "/.ReaderProbe"], text=True, stdout=subprocess.PIPE)
        transcript = []
        for line in proc.stdout:
            print(line.rstrip())
            transcript.append(line)
            match = re.search(r"INSTRUMENTATION_STATUS: touch=(\d+) (\d+) ([1234])", line)
            if not match:
                continue
            x, y, count = map(int, match.groups())
            def finger(px, py, pressure):
                if emu:
                    event = emu.TouchEvent()
                    field = next(f.name for f in event.DESCRIPTOR.fields if f.message_type and f.message_type.name=="Touch")
                    getattr(event,field).add(x=px,y=py,identifier=1,pressure=pressure)
                    send(event.SerializeToString(), timeout=4)
                    return
                touch = b"\x08" + natural(px) + b"\x10" + natural(py) + b"\x18\x01\x20" + natural(pressure)
                send(b"\x0a" + natural(len(touch)) + touch, timeout=4)
            if count == 1:
                finger(x,y,400)
                time.sleep(.3)
                finger(x+3, y+3, 420)
                time.sleep(.25)
                print("Emulator touch", "\n".join(z for z in adb('shell','dumpsys','input').splitlines()
                        if 'MotionEvent(' in z and 'action=' in z)[-650:])
                time.sleep(.15)
                finger(x+3, y+3, 0)
            elif count == 2:
                for _ in range(count):
                    finger(x,y,400)
                    time.sleep(.065)
                    finger(x,y,0)
                    time.sleep(.080)
            else:
                dx = 40 if count == 3 else -40
                for step in range(14):
                    finger(x+step*dx,y,400)
                    time.sleep(.012)
                finger(x+13*dx,y,0)
        proc.wait(timeout=10)
        return "".join(transcript)


def exercise(mode):
    print(adb("shell", "am", "start", "-S", "-W", "-n", ACTIVITY, timeout=45))
    result = run_probe(mode)
    if mode == 'talkback':
        time.sleep(1)
        lines = adb('logcat', '-d', '-v', 'raw', 'ReaderUtterance:I', '*:S')
        print('TalkBack to test TTS', lines[-4000:])
        if "READER_PASS_" in result:
            for expected in ("下一音", "第 2 音", "第 3 音", "上一音", "当前位置", "第 1 小节 · 本小节第 3 音", "第 2 小节 · 本小节第 1 音", "第 1 小节 · 本小节第 4 音"):
                assert expected.replace(" ","") in "".join(lines.split()), (expected, lines[-1000:])
            print("Verified simplified Chinese TalkBack utterances for notes 2 and 3, location, crossing into bar 2 and returning to bar 1.")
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
    print('Install 0.3.10', adb("install", "old/ScoreBraille-release.apk", timeout=60))
    print('Upgrade to 0.3.11', adb("install", "-r", "ScoreBraille-release.apk", timeout=60))
    version=adb('shell','dumpsys','package','io.github.rongyaolee.scorebraille')
    assert 'versionName=0.3.11' in version
    print('Verified Android in-place update to 0.3.11')
    print(adb("install", str(APK), timeout=60))
    adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
    adb("shell", "wm", "dismiss-keyguard")
    time.sleep(5)
    from android_ui import find
    print(adb("shell", "am", "start", "-S", "-W", "-n", ACTIVITY, timeout=45))
    screen = tuple(map(int, re.findall(r"(\d+)x(\d+)", adb("shell","wm","size"))[-1]))
    find(r"^(English|Language)\b", screen, tap=True, timeout=45, scrolls=2)
    find("^中文", screen, tap=True, timeout=20)
    find("^从当前音练习", screen, timeout=28, scrolls=0)
    time.sleep(2)
    adb("shell", "am", "force-stop", "io.github.rongyaolee.scorebraille")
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
    prefs = '<map><boolean name="first_time_user" value="false"/><boolean name="has_training_exit" value="true"/><boolean name="pref_update_welcome_16_2_shown_key" value="true"/><boolean name="has_onboarding_exit" value="true"/><boolean name="pref_update_multi_finger_gestures_shown_key" value="true"/></map>'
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
