#!/bin/sh
# Builds mac/.build/Sprout.app (release, ad-hoc signed) for local use.
# A bundle is needed for "로그인 시 시작" (SMAppService) and for a stable Full Disk Access entry.
set -eu
cd "$(dirname "$0")/.."
swift build -c release --arch arm64 --arch x86_64
app=.build/Sprout.app
rm -rf "$app"
bin=$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$bin/Sprout" "$app/Contents/MacOS/Sprout"
cp -R "$bin/SproutMac_SproutTown.bundle" "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>com.jinjinstar.sprout.mac</string>
  <key>CFBundleName</key><string>Sprout</string>
  <key>CFBundleExecutable</key><string>Sprout</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.2.0</string>
  <key>CFBundleVersion</key><string>2</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST
codesign --force --sign - --entitlements scripts/Sprout.entitlements "$app"
echo "$app"
