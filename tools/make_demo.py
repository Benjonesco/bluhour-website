#!/usr/bin/env python3
"""Rebuild demo/index.html from a BluHour standalone panel build.

    python3 tools/make_demo.py path/to/bluhour-vX.YY.html

Two small patches make the panel a self-contained demo:
  0. build the show first with tools/make_show.py
  1. it loads demo/demo-show.js and always opens on that show, whatever a visitor saved in their browser last time
  2. it never looks for a board, so it shows "Preview only" instead of "Not connected"
  3. it exposes window.__demoMic() so the website's "Use my microphone" button can start sound-reactive mode
  4. show files cannot be exported or imported, and the diagnostics download is not offered
Each patch is matched on exact text and the script stops if the text is not found.
"""
import pathlib, sys

src = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
out = pathlib.Path(__file__).resolve().parent.parent / "demo" / "index.html"

HOOK = r"""
/* website demo: the page around the demo can ask it to listen. Audio is analysed in the browser and never leaves it. */
/* website demo: the Custom tab on Home opens on the panel's own suggested layout (colored buttons under headings) in place of an empty screen */
if (window.__DEMO_SHOW && !(show.myScreen || []).length) { try { show.myScreen = mineStarter().filter(it => it.k === 'head' || mineButton(it)); } catch (e) {} }
/* website demo: start on a lively look so the room is lit and the moving heads are aimed around it, unless the visitor already changed things */
if (window.__DEMO_SHOW && !window.__DEMO_NO_START && !live.look) { try { const l0 = show.looks.find(l => l.id === window.__DEMO_SHOW.startLook); if (l0) { applyLook(l0); live.look = l0.id; renderMain(); } } catch (e) {} }
/* website demo: opened full screen (not inside the site's frame), it offers a way back to the site */
if (window.top === window.self) { try {
  const st = document.createElement('style'); st.textContent = '.exitdemo{position:fixed;z-index:90;left:50%;top:0;transform:translateX(-50%);display:flex;align-items:center;gap:6px;height:26px;padding:0 14px;border-radius:0 0 12px 12px;background:#FAB005;color:#0B1A2B;font:700 12.5px/1 inherit;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.45)}.exitdemo:active{filter:brightness(.9)}';
  document.head.appendChild(st);
  const a = document.createElement('a'); a.className = 'exitdemo'; a.href = '../live-demo.html'; a.textContent = '\u2190 Exit live demo'; document.body.appendChild(a);
} catch (e) {} }
GOBOS_READY.then(() => setTimeout(() => { try { renderMain(); } catch (e) {} }, 400));
window.__demoMic = async function(want){   /* since 1.83 Sound reactive may have started the microphone by itself, so the page says which way it wants it */
  if (micClient.active && !want) { micClient.stop(); if (live.sound) $('#soundBtn').click(); renderMain(); return false; }
  if (!micClient.active) { const ok = await micClient.start(); if (ok === false || !micClient.active) return false; }
  if (!live.sound) $('#soundBtn').click(); renderMain(); return true;
};
"""

def patch(text, old, new):
    if text.count(old) != 1:
        sys.exit("Could not find exactly one copy of: " + old[:70])
    return text.replace(old, new)

# the demo always opens on the demo show: whatever a visitor changed or saved last time must not replace it
src = patch(src, "function loadShow(){ try {", "function loadShow(){ if (window.__DEMO_SHOW) return Object.assign({}, DEFAULT_SHOW, structuredClone(window.__DEMO_SHOW)); try {")
src = patch(src, "function serverUrl(){\n", "function serverUrl(){\n  if (window.__DEMO_SHOW) return '';   /* website demo: no board */\n")
import hashlib
_show = hashlib.md5((out.parent / "demo-show.js").read_bytes()).hexdigest()[:8]   # a changed show gets a new address, so no browser keeps the old one
src = src.replace("<head>", '<head>\n<script src="demo-show.js?v=' + _show + '"></script>', 1)   # demo-show.js also switches on the panel's own preview mode
src = src.replace("<title>BluHour</title>", "<title>BluHour live demo</title>", 1)
i = src.rindex("</script>")
src = src[:i] + HOOK + src[i:]
# the public demo names no internal parts: plain words for the audio input
for old, new in (("the UNO Media Carrier", "the controller"), ("UNO Media Carrier", "controller"), ("Media Carrier mic jack", "mic jack"),
                 ("the Media Carrier", "the controller"), ("Media Carrier", "controller")):
    src = src.replace(old, new)
# The panel and the phone remote find each other on a shared channel. The page gives both the same ?s= value, so a visitor
# with the demo open in two tabs gets two separate pairs (one shared channel made the remote flicker between them).
if src.count("'bluhour-preview'") != 1: sys.exit("could not find the preview channel name")
src = src.replace("'bluhour-preview'", "('bluhour-preview-' + (new URLSearchParams(location.search).get('s') || ''))")
src = src.replace("Venue name, e.g. The Avenue", "Venue name")   # no example venue names in the public demo
src = src.replace("Dev" + "olve", "a venue")   # code comments name the first install
# The public demo cannot export or import show files: the two functions do nothing but say so, their buttons are left
# off the Shows page, and the diagnostics download (which carries the show file) is not offered.
import re
for fn in ("exportShow", "importShow"):
    m = re.findall(r"^function " + fn + r"\(\)\{.*$", src, flags=re.M)
    if len(m) != 1: sys.exit("could not find " + fn)
    src = src.replace(m[0], "function " + fn + "(){ toast('Show files are switched off in the online demo'); }")
src = patch(src, "acts.append(sv, sa, ex, im, nw);", "acts.append(sv, sa, nw);")
src = patch(src, "if (BJP.transport.connected || location.protocol.startsWith('http')) { const dg = el('a', 'btn', 'Download diagnostics');",
                 "if (false) { const dg = el('a', 'btn', 'Download diagnostics');")
src = patch(src, " <b>Export show file</b> in Setup → Shows saves a copy to this device.'));", " Exporting a show file is switched off in this online demo.'));")
src = patch(src, " Exported files open on any panel with <b>Import file</b>, and on an iPad they go to the Files app.'));", " Exporting and importing show files is switched off in this online demo.'));")
src = patch(src, "const sh_ = el('button', 'btn', 'Save, open or export shows →');", "const sh_ = el('button', 'btn', 'Save or open shows →');")
# Smart bulbs: the public demo names no brand that is still being tested
src = patch(src, "'Smart bulbs (WiZ and Govee)'", "'Smart bulbs'")
m = re.findall(r" <b>Govee lights</b> work the same way:.*?then tap Find smart bulbs\.", src)
if len(m) != 1: sys.exit("could not find the Govee setup line")
src = src.replace(m[0], "")
m = re.findall(r" For Govee, check [^']*?\.(?= |')", src)
if len(m) != 1: sys.exit("could not find the Govee search hint")
src = src.replace(m[0], "")
src = patch(src, "No WiZ bulbs or Govee lights answered.", "No smart bulbs answered.")
# The demo has no gobo files beside it, only the pictures packed into the page: wait for those, then draw the gobo buttons again
src = patch(src, "async function goboSvg(key){ ", "async function goboSvg(key){ if (!GOBOS.loaded) await GOBOS_READY; ")
# One hint in Settings is reworded for the public demo
src, n = re.subn(r"for a small computer such as the \w\\'s own display\.", "for a screen on a small or older computer.", src)
if n > 1: sys.exit("the small computer hint appears more than once")
out.write_text(src, encoding="utf-8")
print("wrote", out, len(src), "bytes")
