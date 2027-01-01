#!/bin/sh
# Builds mac/.build/Sprout.app (release, ad-hoc signed) for local use.
# A bundle is needed for "로그인 시 시작" (SMAppService) and for a stable Full Disk Access entry.
set -eu
cd "$(dirname "$0")/.."
version=$(cat VERSION)
if ! printf '%s\n' "$version" | awk -F. '
    NR != 1 || NF != 3 { exit 1 }
    { for (i = 1; i <= 3; i++) if ($i !~ /^(0|[1-9][0-9]*)$/) exit 1 }
'; then
  echo "mac/VERSION must contain one major.minor.patch version" >&2
  exit 1
fi
if [ "$#" -gt 0 ] && [ "$1" != "v$version" ]; then
  echo "Release tag must match mac/VERSION (v$version)" >&2
  exit 1
fi

swift build -c release --arch arm64 --arch x86_64
app=.build/Sprout.app
rm -rf "$app"
bin=$(swift build -c release --arch arm64 --arch x86_64 --show-bin-path)
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
cp "$bin/Sprout" "$app/Contents/MacOS/Sprout"
cp -R "$bin/SproutMac_SproutTown.bundle" "$bin/SproutMac_SproutMac.bundle" "$app/Contents/Resources/"
cat > "$app/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleIdentifier</key><string>com.jinjinstar.sprout.mac</string>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleLocalizations</key><array><string>en</string><string>ko</string><string>ja</string><string>zh-Hans</string></array>
  <key>CFBundleName</key><string>Sprout</string>
  <key>CFBundleExecutable</key><string>Sprout</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$version</string>
  <key>CFBundleVersion</key><string>$version</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST
codesign --force --sign - --entitlements scripts/Sprout.entitlements "$app"
echo "$app"
