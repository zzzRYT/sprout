#!/bin/sh
set -eu
usage() { echo 'Usage: verify-release.sh path/to/verified [--draft]' >&2; exit 2; }
case $# in
  1) ;;
  2) [ "$2" = --draft ] || usage ;;
  *) usage ;;
esac
src=$(cd "$1" && pwd -P)
[ "${src##*/}" = verified ] || { echo 'Expected verified directory, not preview assets' >&2; exit 1; }
cd "$(dirname "$0")/.."
version=$(cat VERSION)
printf '%s\n' "$version" | grep -Exq '[0-9]+\.[0-9]+\.[0-9]+'
tag=v$version
repo=zzzRYT/sprout
base=https://github.com/$repo/releases
account=com.jinjinstar.sprout.mac
tools=.build/artifacts/sparkle/Sparkle/bin

# Upload the same private copies we checked, even if the source directory changes.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
zip="$tmp/Sprout-macOS.zip"
feed="$tmp/appcast.xml"
cp "$src/Sprout-macOS.zip" "$zip"
cp "$src/appcast.xml" "$feed"

"$tools/sign_update" --account "$account" --verify "$feed"
xml() { xmllint --nonet --xpath "$1" "$feed"; }
check() { [ "$1" = "$2" ] || { echo "Mismatch: $3" >&2; exit 1; }; }
check "$(xml 'count(//item)')" 1 item
check "$(xml 'count(//enclosure)')" 1 enclosure
for key in version shortVersionString; do
  check "$(xml "string(/rss/channel/item/*[local-name()='$key'])")" "$version" "$key"
done
check "$(xml 'string(/rss/channel/item/enclosure/@url)')" "$base/download/$tag/Sprout-macOS.zip" URL
check "$(xml 'string(//enclosure/@length)')" "$(stat -f %z "$zip")" length
signature=$(xml 'string(//enclosure/@*[local-name()="edSignature"])')
test -n "$signature"
"$tools/sign_update" --account "$account" --verify "$zip" "$signature"

ditto -x -k "$zip" "$tmp/unpacked"
app="$tmp/unpacked/Sprout.app"
codesign --verify --deep --strict --all-architectures "$app"
codesign -dvv "$app" 2>&1 | grep -q '^Authority=Developer ID Application:'
info() { plutil -extract "$1" raw "$app/Contents/Info.plist"; }
check "$(info CFBundleIdentifier)" "$account" CFBundleIdentifier
check "$(info CFBundleVersion)" "$version" CFBundleVersion
check "$(info CFBundleShortVersionString)" "$version" CFBundleShortVersionString
check "$(info SUFeedURL)" "$base/latest/download/appcast.xml" SUFeedURL
check "$(info SURequireSignedFeed)" true SURequireSignedFeed
public=$("$tools/generate_keys" --account "$account" -p)
test -n "$public"
check "$(info SUPublicEDKey)" "$public" SUPublicEDKey
xcrun stapler validate "$app"
spctl --assess --type execute "$app"
echo "Verified $tag"
if [ "${2:-}" = --draft ]; then
  export GH_HOST=github.com
  commit=$(info SproutBuildCommit) || { echo "Missing signed build commit" >&2; exit 1; }
  [ "${#commit}" = 40 ] && printf '%s\n' "$commit" | grep -Eq '^[0-9a-f]{40}$' || exit 1
  ref="refs/tags/$tag"
  refs=$(git ls-remote --exit-code --tags "https://github.com/$repo.git" "$ref" "$ref^{}")
  # Git advertises the fully peeled target of annotated tags as ref^{}.
  target=$(printf '%s\n' "$refs" | awk -v ref="$ref" '
    $2 == ref { direct = $1 }
    $2 == ref "^{}" { peeled = $1 }
    END { print peeled ? peeled : direct }')
  check "$target" "$commit" "remote tag $tag and signed build commit"
  gh release create "$tag" --repo "$repo" --draft --verify-tag --title "Sprout Mac $tag" --notes '' "$zip" "$feed"
fi
