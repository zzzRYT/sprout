#!/bin/sh
# Rebuilds town-mock.html from the app's own drawing engine, the rotation patch and src/.
set -e
here=$(cd "$(dirname "$0")" && pwd); work=$(mktemp -d); mkdir "$work/js"
cp "$here"/../../mac/Sources/SproutTown/JS/*.js "$here"/src/places*.js "$here/src/quarters.js" "$work/js/"
cp "$here/src/app.js" "$here/src/page.mjs" "$here/src/patch.py" "$work/"
cd "$work" && python3 patch.py && node page.mjs && cp town-mock.html "$here/"
