#!/bin/sh
# Refresh the site from a new panel build:   sh tools/update.sh path/to/bluhour-vX.YY.html
# Rebuilds the live demo, minifies it, and retakes the home page screenshots. Then review, commit and push.
set -e
cd "$(dirname "$0")/.."
[ -f "$1" ] || { echo "usage: sh tools/update.sh path/to/bluhour-vX.YY.html"; exit 1; }
[ -d tools/node_modules ] || (cd tools && npm i --no-save terser puppeteer-core)
python3 tools/make_show.py "$1"   # the demo club, patched from this build's fixture library
python3 tools/make_demo.py "$1"
node tools/minify_demo.js
node tools/shots.js
node tools/clips.js   # the short looping clips on the home page (needs ffmpeg)
if [ -f "$2" ]; then   # optional: the phone remote page from the same build (bluhour-phone-vX.YY.html)
  python3 tools/make_phone.py "$2"
  node tools/minify_demo.js demo/phone.html --keep-names
  node tools/phone_shot.js "$2"   # the still picture shown before the demo is loaded
fi
# the two panel close-ups on the What it does page are cut from the home screenshot (needs ImageMagick)
if command -v convert >/dev/null; then
  convert assets/screen-home.webp -crop 522x210+536+172 +repage -quality 88 assets/theory-color.webp
  convert assets/screen-home.webp -crop 516x300+1066+296 +repage -quality 88 assets/theory-sound.webp
fi
echo "Done. Check index.html in a browser, then: git add -A && git commit -m 'Update to new panel build' && git push"
