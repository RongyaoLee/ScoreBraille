#!/usr/bin/env bash
# Build only Google's phone variant for a disposable x86_64 emulator.
# Prerequisites: a separate checkout of google/talkback, JDK 17, Gradle 8.13.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root/tb-src"
revision=229212fdf5842191d0a93fc95d9ca1423b346866
if [[ "$(git rev-parse HEAD)" != "$revision" ]]; then
    echo "Unexpected TalkBack revision. Check the pinned checkout and its ABI filters." >&2
    exit 1
fi

sdk="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
"$sdk" 'platforms;android-36' 'build-tools;35.0.0' 'ndk;21.4.7075529'
printf 'sdk.dir=%s\n' "$ANDROID_HOME" > local.properties

# Both brltty and liblouis use ndk-build, with the ABI set in shared.gradle.
# Change only the native target. Leave service, speech and gesture code intact.
python3 - <<'PY'
from pathlib import Path
shared = Path("shared.gradle")
source = shared.read_text(encoding="utf-8")
arm = 'abiFilters "armeabi-v7a", "arm64-v8a"'
x64 = 'abiFilters "x86_64"'
if source.count(arm) != 1 and source.count(x64) != 1:
    raise SystemExit("Unexpected ABI configuration in the upstream source")
shared.write_text(source.replace(arm, x64), encoding="utf-8")
PY

# The application lives at the project root. :talkback is a library.
gradle --no-daemon --max-workers=3 --console=plain :assemblePhoneDebug
shopt -s nullglob
apks=(build/outputs/apk/phone/debug/*.apk)
if (( ${#apks[@]} != 1 )); then
    echo "Expected exactly one TalkBack phone debug APK." >&2
    exit 1
fi
apk="${apks[0]}"
tools="$ANDROID_HOME/build-tools/35.0.0"
"$tools/apksigner" verify "$apk"
"$tools/aapt" dump badging "$apk" | grep -E "^(package|native-code):" > build/talkback-badging.txt
cat build/talkback-badging.txt
grep -Fq "package: name='com.android.talkback'" build/talkback-badging.txt
grep -Fq "native-code: 'x86_64'" build/talkback-badging.txt
cp "$apk" "$root/TalkBack.apk"
sha256sum "$root/TalkBack.apk"
