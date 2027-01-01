#!/bin/sh
# No arguments builds locally. A matching version tag requires Developer ID.
# A bundle is needed for "로그인 시 시작" (SMAppService) and for a stable Full Disk Access entry.
set -eu
cd "$(dirname "$0")/.."
clean_commit() {
  changes=$(git status --porcelain --untracked-files=all) || return 1
  [ -z "$changes" ] || { echo "Release build requires a clean checkout" >&2; return 1; }
  git rev-parse --verify HEAD
}
if [ "$#" -gt 0 ]; then commit=$(clean_commit); fi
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
if [ "$#" -gt 0 ]; then app=.build/candidate/Sprout.app; fi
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
framework="$app/Contents/Frameworks/Sparkle.framework"
mkdir -p "$app/Contents/Frameworks"
ditto "$bin/Sparkle.framework" "$framework"
install_name_tool -add_rpath @executable_path/../Frameworks "$app/Contents/MacOS/Sprout"
identity=-
if [ "$#" -gt 0 ]; then
  identity=$(security find-identity -v -p codesigning "$HOME/Library/Keychains/login.keychain-db" |
    awk '/"Developer ID Application:/ {print $2; n++} END {if (n != 1) exit 1}') ||
    { echo "Expected one Developer ID Application identity" >&2; exit 1; }
  plist="$app/Contents/Info.plist"
  current=$(clean_commit)
  [ "$current" = "$commit" ] || { echo "HEAD changed during build" >&2; exit 1; }
  plutil -insert SproutBuildCommit -string "$commit" "$plist"
  plutil -insert SUFeedURL -string https://github.com/zzzRYT/sprout/releases/latest/download/appcast.xml "$plist"
  plutil -insert SUPublicEDKey -string 'KfEp7EnIAzdjjsmyW5vskd1MwTSb8cS0+TpISwYp+zk=' "$plist"
  plutil -insert SURequireSignedFeed -bool YES "$plist"
  nested="$framework/Versions/Current"
  for item in "$nested"/XPCServices/*.xpc "$nested/Autoupdate" "$nested/Updater.app" "$framework"; do
    codesign --force --timestamp --options runtime --sign "$identity" "$item"
  done
  set -- --timestamp --options runtime
fi
codesign --force --sign "$identity" "$@" --entitlements scripts/Sprout.entitlements "$app"
codesign --verify --strict --deep --all-architectures "$app"
archs=$(lipo -archs "$app/Contents/MacOS/Sprout")
for arch in arm64 x86_64; do
  case " $archs " in *" $arch "*) ;; *) exit 1 ;; esac
done
echo "$app"
