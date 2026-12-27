#!/usr/bin/env bash
# Run as a separate step on a fresh GitHub-hosted ubuntu-24.04 x64 runner.
set -euo pipefail

test -n "$GITHUB_ENV"
test -n "$RUNNER_TEMP"
test "$(dpkg --print-architecture)" = amd64
grep -Eq '^VERSION_ID="?24\.04"?$' /etc/os-release

version=5.11.0
package="Audiveris-$version-ubuntu24.04-x86_64.deb"
sha256=f20113aaa33b3149ec8d6a09b2a7963360e65fafd92d69389987a85bbc3ec7a3
work=$(mktemp -d "$RUNNER_TEMP/audiveris.XXXXXXXX")
cd "$work"
fetch() {
  curl --proto '=https' --proto-redir '=https' --fail --silent --show-error \
    --location --retry 4 --retry-all-errors --connect-timeout 20 --max-time 180 \
    --output "$2" "$1"
}
fetch "https://github.com/Audiveris/audiveris/releases/download/$version/$package" "$package"
printf '%s  %s\n' "$sha256" "$package" | sha256sum --check -
test "$(dpkg-deb --field "$package" Architecture)" = amd64

# The official installer includes its own JRE. Xvfb also supports Java font/AWT setup.
sudo apt-get -o Acquire::Retries=3 update -qq
sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  "$work/$package" xvfb xauth fonts-dejavu-core fontconfig tesseract-ocr
test -x /opt/audiveris/bin/Audiveris

# Audiveris needs legacy OCR data, which the distro's LSTM-only model lacks.
# Use the official tagged Tesseract model and check the legacy engine on a blank image.
mkdir "$work/tessdata"
export TESSDATA_PREFIX="$work/tessdata"
fetch 'https://raw.githubusercontent.com/tesseract-ocr/tessdata/4.1.0/eng.traineddata' \
  "$TESSDATA_PREFIX/eng.traineddata"
python3 -c 'import sys; sys.stdout.buffer.write(b"P5\n128 128\n255\n" + bytes([255])*16384)' \
  | tesseract stdin stdout -l eng --oem 0 --psm 6 >/dev/null

cat > "$work/scorebraille-audiveris" <<'LAUNCH'
#!/usr/bin/env bash
set -euo pipefail
export TESSDATA_PREFIX="$(dirname "$0")/tessdata"
exec xvfb-run -a /opt/audiveris/bin/Audiveris "$@"
LAUNCH
chmod 700 "$work/scorebraille-audiveris"
export AUDIVERIS="$work/scorebraille-audiveris"
timeout 90 "$AUDIVERIS" -version 2>&1 | tee "$work/version.log"
grep -Fq "$version" "$work/version.log"
printf 'AUDIVERIS=%s\n' "$AUDIVERIS" >> "$GITHUB_ENV"
