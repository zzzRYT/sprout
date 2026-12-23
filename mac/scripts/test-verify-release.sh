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
# Simulate signed metadata and remote refs without modifying the notarized pair.
cat >"$tmp/plutil" <<'STUB'
#!/bin/sh
if [ "$2" = SproutBuildCommit ]; then
  test -n "$BUILD" || exit 1
  echo "$BUILD"
else
  exec /usr/bin/plutil "$@"
fi
STUB
cat >"$tmp/git" <<'STUB'
#!/bin/sh
set -eu
test "$1" = ls-remote
test "$5" = "refs/tags/v$(cat VERSION)"
test "$6" = "$5^{}"
test -n "$DIRECT" || exit 2
echo "$DIRECT $5"
if [ -n "$PEELED" ]; then echo "$PEELED $6"; fi
STUB
chmod +x "$tmp/git" "$tmp/plutil"
export BUILD= DIRECT= PEELED=
reject "$INPUT"
BUILD=1111111111111111111111111111111111111111
reject "$INPUT"
DIRECT=2222222222222222222222222222222222222222
reject "$INPUT"
PEELED=$BUILD
scripts/verify-release.sh "$INPUT" --draft
grep -q "^release create v$(cat VERSION) --repo zzzRYT/sprout --draft --verify-tag " "$CALLS"
rm "$CALLS"
PEELED=$DIRECT
DIRECT=$BUILD
reject "$INPUT"
PEELED=
scripts/verify-release.sh "$INPUT" --draft
test -s "$CALLS"
