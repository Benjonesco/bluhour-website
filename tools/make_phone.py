#!/usr/bin/env python3
"""Build demo/phone.html, the phone remote shown beside the live demo, from a build's phone remote page.

    python3 tools/make_phone.py path/to/bluhour-phone-vX.YY.html

The page is used as it is: opened with ?preview=1 it drives the demo panel on the same page and needs no controller.
"""
import pathlib, sys
src = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
out = pathlib.Path(__file__).resolve().parent.parent / "demo" / "phone.html"
src = src.replace("BJP Lighting", "BluHour")   # the public demo carries the product name only
out.write_text(src, encoding="utf-8")
print("wrote", out, len(src), "bytes")
