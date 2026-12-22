#!/usr/bin/env python3
"""Build demo/phone.html, the phone remote shown beside the live demo, from a build's phone remote page.

    python3 tools/make_phone.py path/to/bluhour-phone-vX.YY.html

The page is used as it is: opened with ?preview=1 it drives the demo panel on the same page and needs no controller.
"""
import pathlib, sys
src = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
out = pathlib.Path(__file__).resolve().parent.parent / "demo" / "phone.html"
# The panel and the phone remote find each other on a shared channel. The page gives both the same ?s= value, so a visitor
# with the demo open in two tabs gets two separate pairs (one shared channel made the remote flicker between them).
if src.count("'bluhour-preview'") != 1: sys.exit("could not find the preview channel name")
src = src.replace("'bluhour-preview'", "('bluhour-preview-' + (new URLSearchParams(location.search).get('s') || ''))")
# On a real phone the remote reopens on the tab last used. On the website it always opens on Hits, the blast pads.
tab = "k = localStorage.getItem('bluhour.phoneTab') || 'hits';"
if src.count(tab) != 1: sys.exit("could not find the opening tab")
src = src.replace(tab, "k = 'hits';")
src = src.replace("BJP Lighting", "BluHour")   # the public demo carries the product name only
out.write_text(src, encoding="utf-8")
print("wrote", out, len(src), "bytes")
