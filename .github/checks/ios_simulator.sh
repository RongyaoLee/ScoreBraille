#!/usr/bin/env bash
# Inspect the native iOS accessibility tree of Safari on a disposable iPhone.
# This test does not turn on VoiceOver or measure speech and rotor gestures.
set -euo pipefail
cd "$(dirname "$0")/../.."
test -f web/index.html
command -v xcodegen >/dev/null || HOMEBREW_NO_AUTO_UPDATE=1 brew install xcodegen
xcodebuild -version
tmp=$(mktemp -d)
phone=""
server=""
cleanup() {
  if [[ -n "$server" ]]; then kill "$server" 2>/dev/null || true; fi
  if [[ -n "$phone" ]]; then
    xcrun simctl shutdown "$phone" || true
    xcrun simctl delete "$phone" || true
  fi
}
trap cleanup EXIT

# Use an installed runtime and a compatible hardware profile. Never reuse a
# developer's existing device, which may have unrelated tabs and preferences.
xcrun simctl list devices available -j > "$tmp/devices.json"
python3 - "$tmp/devices.json" "$(xcrun --sdk iphonesimulator --show-sdk-version)" > "$tmp/target" <<'PY'
import json, sys
choices = []
sdk = tuple(map(int, sys.argv[2].split(".")[:2]))
for runtime, devices in json.load(open(sys.argv[1]))["devices"].items():
    if ".iOS-" not in runtime:
        continue
    version = tuple(map(int, runtime.split(".iOS-")[-1].split("-")[:2]))
    if (17, 0) <= version <= sdk:
        for device in devices:
            if device["name"].startswith("iPhone") and "deviceTypeIdentifier" in device:
                choices.append((version, "Max" in device["name"], device["deviceTypeIdentifier"], runtime))
if not choices:
    sys.exit("No available iPhone runtime for the selected Xcode (iOS 17 or later required)")
print(*max(choices)[2:])
PY
read -r model runtime < "$tmp/target"
echo "Testing Mobile Safari on $model, $runtime"
phone=$(xcrun simctl create "ScoreBraille-$$" "$model" "$runtime")
xcrun simctl boot "$phone"
python3 - "$tmp/port" <<'PY' &
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial
from pathlib import Path
import sys
http = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory="web"))
Path(sys.argv[1]).write_text(str(http.server_port))
http.serve_forever()
PY
server=$!
cd "$tmp"
mkdir Host SafariTests
cat > project.yml <<'YAML'
name: Reader
options:
  deploymentTarget:
    iOS: "17.0"
settings:
  GENERATE_INFOPLIST_FILE: YES
  SWIFT_VERSION: "5.0"
targets:
  Host:
    type: application
    platform: iOS
    sources: [Host]
    settings:
      PRODUCT_BUNDLE_IDENTIFIER: io.github.scorebraille.testhost
    scheme:
      testTargets: [SafariTests]
  SafariTests:
    type: bundle.ui-testing
    platform: iOS
    sources: [SafariTests]
    dependencies:
      - target: Host
    settings:
      PRODUCT_BUNDLE_IDENTIFIER: io.github.scorebraille.testhost.tests
      TEST_TARGET_NAME: Host
YAML
cat > Host/Host.swift <<'SWIFT'
import SwiftUI
@main struct Host: App {
    var body: some Scene { WindowGroup { Text("Safari test host") } }
}
SWIFT
cat > SafariTests/ReaderTests.swift <<'SWIFT'
import XCTest

final class ReaderTests: XCTestCase {
    @MainActor func testReaderInSafari() throws {
        continueAfterFailure = false
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        let url = URL(string: "http://127.0.0.1:PORT/?lang=en&reader=1&demo=lines")!
        XCUIDevice.shared.system.open(url)
        XCTAssertTrue(safari.wait(for: .runningForeground, timeout: 20))
        let page = safari.webViews.firstMatch
        func button(_ label: String) -> XCUIElement {
            page.buttons.matching(NSPredicate(format: "label BEGINSWITH[c] %@", label)).firstMatch
        }
        // New Safari versions can present a one-time welcome sheet.
        for _ in 0..<3 {
            let read = button("Read score")
            if read.waitForExistence(timeout: 4) && read.isHittable { break }
            let welcome = safari.buttons.matching(NSPredicate(
                format: "label IN %@", ["Continue", "Not Now", "Done", "Get Started"])).firstMatch
            if welcome.exists && welcome.isHittable {
                welcome.tap()
            } else if !page.exists {
                XCUIDevice.shared.system.open(url)
            }
        }
        func tap(_ label: String, up: Bool = true) {
            for _ in 0..<5 {
                let target = button(label)
                if target.waitForExistence(timeout: 2) && target.isHittable {
                    print("Safari button: \(target.label)")
                    target.tap()
                    return
                }
                if up { safari.swipeUp() } else { safari.swipeDown() }
            }
            XCTFail("Cannot activate \(label)\n\(safari.debugDescription)")
        }
        func expect(_ text: String) {
            let query = page.descendants(matching: .any).matching(
                NSPredicate(format: "label CONTAINS[c] %@", text))
            let node = query.firstMatch
            if !node.waitForExistence(timeout: 6) {
                XCTFail("Missing position \(text)\n\(safari.debugDescription)")
                return
            }
            print("Safari position: \(node.label)")
        }
        tap("Read score")
        expect("Line 1 of 3")
        expect("Bar 1")
        tap("Practice one note at a time")
        expect("Note 1 of 4")
        tap("Next note")
        expect("Note 2 of 4")
        tap("Next note")
        expect("Note 3 of 4")
        tap("Next bar")
        expect("Bar 2")
        expect("Note 1 of 3")
        tap("Back to full view", up: false)
        XCTAssertFalse(button("Back to whole bar").exists)
        expect("Bar 2")
        print("iPhone Safari accessibility tree passed. VoiceOver audio and gestures were not tested.")
    }
}
SWIFT
xcrun simctl bootstatus "$phone" >/dev/null
port=$(cat port)
curl --fail --silent "http://127.0.0.1:$port/index.html" -o /dev/null
sed -i '' "s/:PORT/:$port/g" SafariTests/ReaderTests.swift
xcodegen generate
xcodebuild test -project Reader.xcodeproj -scheme Host \
  -destination "platform=iOS Simulator,id=$phone" -parallel-testing-enabled NO \
  -derivedDataPath "$tmp/build" -testLanguage en -testRegion US
