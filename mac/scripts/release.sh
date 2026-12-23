#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
app=.build/candidate/Sprout.app
plist="$app/Contents/Info.plist"
tag=v$(cat VERSION)
tools=.build/artifacts/sparkle/Sparkle/bin
account=com.jinjinstar.sprout.mac
test "$tag" = "v$(plutil -extract CFBundleVersion raw "$plist")"
test "$("$tools/generate_keys" --account "$account" -p)" = "$(plutil -extract SUPublicEDKey raw "$plist")"
codesign --verify --deep --strict --all-architectures "$app"
codesign -dvv "$app" 2>&1 | grep -q '^Authority=Developer ID Application:'
out=$(mktemp -d "$PWD/.build/preview.XXXXXX")
case "${1:-}" in
  --notarize)
    ditto -c -k --keepParent "$app" "$out/submission.zip"
    xcrun notarytool submit "$out/submission.zip" --keychain-profile Sprout-Notary --wait --output-format plist > "$out/result.plist"
    test "$(plutil -extract status raw "$out/result.plist")" = Accepted
    xcrun stapler staple "$app"
    xcrun stapler validate "$app"
    codesign --verify --deep --strict --all-architectures "$app"
    spctl --assess --type execute "$app"
    ;;
  --preview) ;;
  *) echo 'Use --preview or --notarize' >&2; exit 1 ;;
esac
mkdir "$out/assets"
zip="$out/assets/Sprout-macOS.zip"
feed="$out/assets/appcast.xml"
ditto -c -k --keepParent "$app" "$zip"
prefix="https://github.com/zzzRYT/sprout/releases/download/$tag/"
"$tools/generate_appcast" --account "$account" --maximum-deltas 0 --download-url-prefix "$prefix" "$out/assets"
"$tools/sign_update" --account "$account" --verify "$feed"
test "$(xmllint --xpath 'string(//enclosure/@url)' "$feed")" = "${prefix}Sprout-macOS.zip"
signature=$(xmllint --xpath 'string(//enclosure/@*[local-name()="edSignature"])' "$feed")
"$tools/sign_update" --account "$account" --verify "$zip" "$signature"
if [ "$1" = --notarize ]; then
  mv "$out/assets" "$out/verified"
  echo "$out/verified"
else
  echo "Preview only: $out/assets"
fi
