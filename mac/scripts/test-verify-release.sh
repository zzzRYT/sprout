#!/bin/sh
# Integration test with a notarized pair and the local Sparkle key.
set -eu
src=$(cd "$1" && pwd -P)
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PATH="$tmp:$PATH" CALLS="$tmp/calls"
cat >"$tmp/gh" <<'STUB'
#!/bin/sh
set -eu
echo "$*" >>"$CALLS"
case "$1" in
  api) test "${MISSING_TAG:-0}" = 0 ;;
  release)
    test "$#" = 13
    test "$6 $7" = '--draft --verify-tag'
    cmp "${12}" "$INPUT/Sprout-macOS.zip"
    cmp "${13}" "$INPUT/appcast.xml" ;;
  *) exit 1 ;;
esac
STUB
chmod +x "$tmp/gh"
export INPUT="$tmp/verified"
mkdir "$INPUT"
cp "$src/Sprout-macOS.zip" "$src/appcast.xml" "$INPUT/"
touch "$INPUT/extra.txt"
reject() {
  if scripts/verify-release.sh "$1" --draft; then exit 1; fi
  test ! -e "$CALLS"
}
mkdir "$tmp/assets"
reject "$tmp/assets"
sed -i '' 's|<title>Sprout</title>|<title>sprout</title>|' "$INPUT/appcast.xml"
reject "$INPUT"
cp "$src/appcast.xml" "$INPUT/"
printf x | dd of="$INPUT/Sprout-macOS.zip" conv=notrunc 2>/dev/null
reject "$INPUT"
cp "$src/Sprout-macOS.zip" "$INPUT/"
scripts/verify-release.sh "$INPUT"
test ! -e "$CALLS"
if MISSING_TAG=1 scripts/verify-release.sh "$INPUT" --draft; then exit 1; fi
test "$(cat "$CALLS")" = "api repos/zzzRYT/sprout/git/ref/tags/v$(cat VERSION) --silent"
scripts/verify-release.sh "$INPUT" --draft
grep -q "^release create v$(cat VERSION) --repo zzzRYT/sprout --draft --verify-tag " "$CALLS"
