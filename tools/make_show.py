#!/usr/bin/env python3
"""Build demo/demo-show.js: "Afterglow", a made-up nightclub for the website demo.

    python3 tools/make_show.py path/to/bluhour-vX.YY.html

The fixture profiles come from the library built into that panel build.
Everything else here (rooms, lights, groups, looks) is invented.
"""
import base64, gzip, json, pathlib, re, sys

_html = pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")
_lib = re.search(r'<script id="library"[^>]*>(.*?)</script>', _html, re.S).group(1).strip()
defs_all = {f["id"]: f for f in json.loads(gzip.decompress(base64.b64decode(_lib)))["fixtures"]}
out = pathlib.Path(__file__).resolve().parent.parent / "demo" / "demo-show.js"

CH = {  # fixture id -> (mode, channels)
    "clay-paky/sharpy": ("Standard", 16),
    "martin/mac-quantum-profile": ("Basic", 19),
    "martin/mac-aura": ("Standard", 14),
    "martin/rush-mh1-profile": ("Standard 16bit", 17),
    "martin/rush-par-2-rgbw-zoom": ("9-channel", 9),
    "martin/rush-par-1-rgbw": ("5-Channel", 5),
    "martin/atomic-3000-led": ("4-Channel", 4),
    "generic/rgbw-fader": ("8 bit", 4),
    "generic/co2-jet-relay": ("1-channel", 1),
    "chauvet-dj/hurricane-haze-4d": ("2-channel", 2),
    "generic/fogger-rgb-15ch-unmapped": ("15-channel", 15),
}
for _k, (_m, _n) in CH.items():   # stop early if a build renames a profile or a mode
    _d = defs_all.get(_k) or sys.exit("the library has no " + _k)
    _mm = next((m for m in _d["modes"] if m["name"] == _m), None) or sys.exit(_k + " has no mode " + _m)
    if len(_mm["channels"]) != _n: sys.exit(f"{_k} {_m} is {len(_mm['channels'])} channels, not {_n}")

areas = [
    # One building: the main room, with two lounges side by side across its far end. "open" lists the walls left out
    # (0 back, 1 right, 2 front, 3 left), so the main room's front wall and both lounges' back walls are open archways.
    # x is each room's centre line and y its back wall, in metres. Furniture sits clear of every wall.
    {"id": "A1", "name": "Main room", "kind": "room", "w": 18, "d": 22, "h": 6.2, "truss": 5.6, "noTruss": True, "floor": "concrete", "wall": "paint", "x": 0, "y": 0, "open": [2],
     "props": [{"kind": "dj", "x": 0.5, "y": 0.07, "face": 1},
               {"kind": "speaker", "x": 0.3, "y": 0.05, "rot": 0}, {"kind": "speaker", "x": 0.7, "y": 0.05, "rot": 0},
               {"kind": "booth", "x": 0.06, "y": 0.3, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "booth", "x": 0.06, "y": 0.52, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "booth", "x": 0.06, "y": 0.74, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "table", "x": 0.3, "y": 0.86, "stools": 3}, {"kind": "table", "x": 0.5, "y": 0.88, "stools": 4},
               {"kind": "table", "x": 0.68, "y": 0.86, "stools": 3},
               {"kind": "bar", "x": 0.9, "y": 0.55, "len": 10.0, "dir": "y", "back": 1, "led": "M_BAR"}]},
    {"id": "A2", "name": "Velvet lounge", "kind": "room", "w": 9, "d": 11, "h": 3.4, "truss": 3.2, "noTruss": True, "floor": "wood", "wall": "brick", "x": -4.5, "y": 22, "open": [0],
     "props": [{"kind": "pool", "x": 0.52, "y": 0.5, "dir": "y"},
               {"kind": "sofa", "x": 0.86, "y": 0.3, "rot": 90, "len": 2.6, "tone": "red"},
               {"kind": "sofa", "x": 0.86, "y": 0.68, "rot": 90, "len": 2.6, "tone": "red"},
               {"kind": "bar", "x": 0.1, "y": 0.55, "len": 6.0, "dir": "y", "back": -1, "led": "L_BAR"}]},
    {"id": "A3", "name": "Sky lounge", "kind": "room", "w": 9, "d": 11, "h": 4.2, "truss": 4.0, "noTruss": True, "floor": "wood", "wall": "paint", "x": 4.5, "y": 22, "open": [0],
     "props": [{"kind": "booth", "x": 0.11, "y": 0.3, "rot": 270, "len": 3.0, "tone": "tan"},
               {"kind": "booth", "x": 0.11, "y": 0.62, "rot": 270, "len": 3.0, "tone": "tan"},
               {"kind": "table", "x": 0.42, "y": 0.3, "stools": 4}, {"kind": "table", "x": 0.58, "y": 0.52, "stools": 3},
               {"kind": "dining", "x": 0.42, "y": 0.78},
               {"kind": "bar", "x": 0.9, "y": 0.55, "len": 6.0, "dir": "y", "back": 1, "led": "T_BAR"}]},
]

fixtures, groups, addr = [], {}, {1: 1, 2: 1, 3: 1, 4: 1}

def add(uid, fid, name, group, area, x, y, uni, **kw):
    mode, n = CH[fid]
    if addr[uni] + n - 1 > 512:
        raise SystemExit(f"universe {uni} is full at {name}")
    f = {"uid": uid, "fixtureId": fid, "name": name, "mode": mode, "address": addr[uni], "group": group, "area": area,
         "x": round(x, 3), "y": round(y, 3)}
    if uni != 1: f["universe"] = uni
    f.update(kw); addr[uni] += n
    fixtures.append(f)
    if group: groups.setdefault(group, []).append(uid)

def row(prefix, fid, label, group, area, pts, uni, **kw):
    for i, (x, y) in enumerate(pts, 1):
        add(f"{prefix}{i:02d}", fid, f"{label} {i}", group, area, x, y, uni, **kw)

def grid(nx, ny, x0, x1, y0, y1):
    return [(x0 + (x1 - x0) * i / max(1, nx - 1), y0 + (y1 - y0) * j / max(1, ny - 1)) for j in range(ny) for i in range(nx)]

# ── Main room: universes 1 and 2 ──
row("MB", "clay-paky/sharpy", "Beam", "Beams", "A1", grid(6, 2, 0.14, 0.86, 0.26, 0.5), 1, mount="ceiling")
row("MS", "martin/mac-quantum-profile", "Spot", "Spots", "A1",
    [(0.2, 0.38), (0.4, 0.38), (0.6, 0.38), (0.8, 0.38), (0.2, 0.66), (0.4, 0.66), (0.6, 0.66), (0.8, 0.66)], 1, mount="ceiling")
row("MW", "martin/rush-par-2-rgbw-zoom", "Floor wash", "Dance floor", "A1", grid(4, 4, 0.16, 0.84, 0.22, 0.82), 1, mount="ceiling", aim="down")
row("ME", "martin/mac-aura", "Aura", "Auras", "A1",
    [(0.1, 0.3), (0.3, 0.2), (0.7, 0.2), (0.9, 0.3), (0.1, 0.72), (0.3, 0.82), (0.7, 0.82), (0.9, 0.72)], 2, mount="ceiling")
row("MP", "martin/atomic-3000-led", "Strobe", "Strobes", "A1", [(0.2, 0.04), (0.4, 0.04), (0.6, 0.04), (0.8, 0.04)], 2, mount="ceiling", aim="level")
row("MQ", "martin/atomic-3000-led", "Floor strobe", "Strobes", "A1", [(0.3, 0.44), (0.7, 0.44), (0.3, 0.6), (0.7, 0.6)], 2, mount="ceiling", aim="down")
row("MD", "martin/rush-mh1-profile", "Booth spot", "DJ booth", "A1", [(0.38, 0.14), (0.62, 0.14)], 2, mount="ceiling")
row("MU", "martin/rush-par-1-rgbw", "Wall wash", "Wall washes", "A1",
    [(0.03, 0.15), (0.03, 0.4), (0.03, 0.65), (0.03, 0.9), (0.97, 0.12), (0.97, 0.92), (0.35, 0.02), (0.65, 0.02)], 2, mount="ceiling")
add("M_BAR", "generic/rgbw-fader", "Main bar glow", "Bars", "A1", 0.9, 0.6, 2, strip=True, mount="ceiling")
# CO2 cannons: four across the front of the DJ booth and one at each corner of the dance floor
row("MC", "generic/co2-jet-relay", "CO2 cannon", "", "A1", [(0.2, 0.13), (0.4, 0.13), (0.6, 0.13), (0.8, 0.13), (0.22, 0.34), (0.78, 0.34), (0.22, 0.7), (0.78, 0.7)], 2, atmos={"kind": "co2"}, mount="ceiling")
add("M_HAZE", "chauvet-dj/hurricane-haze-4d", "Hazer", "", "A1", 0.08, 0.08, 2, mount="ceiling")
# smoke jets: two by the DJ, two at the sides of the floor
row("MF", "generic/fogger-rgb-15ch-unmapped", "Smoke jet", "", "A1", [(0.12, 0.1), (0.88, 0.1), (0.12, 0.55), (0.82, 0.3)], 2, atmos={"kind": "smoke", "ch": 1}, mount="ceiling")

# ── Velvet lounge: universe 3 ──
row("LW", "martin/rush-par-2-rgbw-zoom", "Lounge wash", "Lounge", "A2", grid(3, 3, 0.18, 0.82, 0.15, 0.8), 3, mount="ceiling", aim="down")
row("LS", "martin/rush-mh1-profile", "Lounge spot", "Lounge spots", "A2", [(0.25, 0.22), (0.75, 0.22), (0.25, 0.62), (0.75, 0.62)], 3, mount="ceiling")
add("L_BAR", "generic/rgbw-fader", "Lounge bar glow", "Bars", "A2", 0.1, 0.55, 3, strip=True, mount="ceiling")

# ── Sky lounge: universe 4 ──
row("TP", "martin/rush-par-1-rgbw", "Sky lounge wash", "Sky lounge", "A3",
    [(0.05, 0.1), (0.05, 0.3), (0.05, 0.5), (0.05, 0.7), (0.05, 0.9), (0.95, 0.1), (0.95, 0.3), (0.95, 0.5), (0.95, 0.7), (0.95, 0.9)], 4, mount="ceiling", aim="down")
row("TB", "clay-paky/sharpy", "Sky beam", "Sky beams", "A3", [(0.25, 0.25), (0.5, 0.25), (0.75, 0.25), (0.25, 0.6), (0.5, 0.6), (0.75, 0.6)], 4, mount="ceiling")
add("T_BAR", "generic/rgbw-fader", "Sky bar glow", "Bars", "A3", 0.9, 0.55, 4, strip=True)

def C(r, g, b, w=0): return {"r": r, "g": g, "b": b, "w": w, "a": 0, "uv": 0}
def look(i, name, chip, color, dim=1.0, pattern="home", speed=0.5, size=0.5, chase="none", rate=0.5, gc=None, gl=None):
    st = {"dimmer": dim, "color": color,
          "move": {"pattern": pattern, "pan": 0.5, "tilt": 0.5, "speed": speed, "size": size, "per": {}, "only": None},
          "fx": {"strobe": 0, "chase": chase, "rate": rate, "only": None}, "macros": {}, "soundColors": False}
    if gc: st["groupColors"] = gc
    if gl: st["groupLevels"] = gl
    return {"id": f"LK{i:02d}", "name": name, "color": chip, "state": st}

MAG, CYAN, VIOLET, AMBER, PINK, LIME = C(255, 0, 170), C(0, 210, 255), C(130, 0, 255), C(255, 140, 20, 40), C(255, 60, 140), C(140, 255, 0)
looks = [
    look(1, "Doors", "#F08C00", C(255, 150, 60, 90), dim=0.5, gl={"Beams": 0, "Spots": 0.3, "Auras": 0.2, "Strobes": 0}),
    look(2, "Warm Up", "#E8590C", AMBER, dim=0.75, pattern="circle", speed=0.3, size=0.45, chase="wave", rate=0.3,
         gc={"Beams": PINK, "Auras": C(255, 90, 0), "Lounge": C(255, 120, 40, 60)}),
    look(3, "Afterglow", "#F06595", PINK, pattern="eight", speed=0.45, size=0.6, chase="wave_fb", rate=0.4,
         gc={"Beams": AMBER, "Spots": VIOLET, "Dance floor": C(255, 40, 120), "Wall washes": C(255, 110, 0), "Sky lounge": C(255, 90, 60), "Sky beams": AMBER}),
    look(4, "Peak Hour", "#7048E8", VIOLET, pattern="eight", speed=0.2, size=0.75,   # the demo opens on this look, with slow movement (Ben)
         chase="wave", rate=0.65,
         gc={"Beams": CYAN, "Auras": MAG, "Spots": C(255, 255, 255, 255), "Dance floor": MAG, "Wall washes": C(60, 0, 255), "Sky beams": MAG}),
    look(5, "Neon", "#12B886", C(0, 255, 160), pattern="sweep", speed=0.6, size=0.7, chase="alternate", rate=0.6,
         gc={"Beams": MAG, "Auras": LIME, "Dance floor": CYAN, "Wall washes": MAG, "Sky lounge": C(0, 255, 200)}),
    look(6, "Deep Blue", "#1C7ED6", C(0, 60, 255), pattern="circle", speed=0.35, size=0.6, chase="ripple", rate=0.35,
         gc={"Beams": C(160, 220, 255, 120), "Auras": CYAN, "Wall washes": C(0, 0, 255)}),
    look(7, "Inferno", "#E03131", C(255, 20, 0), pattern="sweep", speed=0.75, size=0.7, chase="chase", rate=0.7,
         gc={"Beams": C(255, 120, 0), "Auras": C(255, 200, 0), "Wall washes": C(255, 0, 0)}),
    look(8, "Ice", "#66D9E8", C(120, 220, 255, 140), pattern="hollywood", speed=1.2, size=0.8, chase="sparkle", rate=0.6,
         gc={"Beams": C(255, 255, 255, 255), "Wall washes": CYAN}),
    look(9, "Ultraviolet", "#9C36B5", C(170, 0, 255), pattern="random", speed=0.5, size=0.7, chase="pulse", rate=0.5,
         gc={"Beams": C(255, 0, 255), "Auras": C(90, 0, 255)}),
    look(10, "Disco", "#FCC419", C(255, 200, 0), pattern="circle", speed=0.8, size=0.7, chase="rainbow", rate=0.5),
    look(11, "Lounge Only", "#AE3EC9", C(200, 40, 160), dim=0.7,
         gl={"Beams": 0, "Spots": 0, "Auras": 0, "Dance floor": 0.15, "Strobes": 0, "Sky beams": 0}, gc={"Lounge": C(255, 60, 120, 30), "Bars": AMBER}),
    look(12, "Last Call", "#E8590C", C(255, 140, 40, 80), dim=0.5, gl={"Beams": 0, "Auras": 0.2}),
    look(13, "Lights Up", "#DEE2E6", C(255, 255, 255, 255), dim=1.0, gl={"Beams": 0, "Strobes": 0}),
]

# Aim the moving heads the way a designer would focus the rig: each group makes one clean, mirrored picture.
# Targets are points in the room (x across from the centre line, y from the DJ wall, z up, in metres);
# the pan and tilt that reach them are worked out the same way the panel's own "aim at" does.
import math
HEADS = ("clay-paky/sharpy", "martin/mac-quantum-profile", "martin/mac-aura", "martin/rush-mh1-profile")
AREA = {a["id"]: a for a in areas}
def aim_at(f, tx, ty, tz=0.0):
    A = AREA[f["area"]]; ph = defs_all[f["fixtureId"]].get("physical") or {}
    pan_r, tilt_r = math.radians(ph.get("pan") or 540), math.radians(ph.get("tilt") or 270)
    ox, oy, oz = (f["x"] - 0.5) * A["w"], f["y"] * A["d"], A["h"] - 0.3
    vx, vy, vz = tx - ox, ty - oy, tz - oz
    a, b = -math.atan2(vx, vy), math.atan2(math.hypot(vx, vy), -vz)
    return {"pan": round(0.5 + a / pan_r, 3), "tilt": round(0.5 + b / tilt_r, 3)}
def target(f):
    A = AREA[f["area"]]; W, D = A["w"], A["d"]; x, y, g = (f["x"] - 0.5) * W, f["y"] * D, f["group"]
    if g == "Beams":        return (x * 1.7, y + 0.34 * D, 0)                  # two rows fanning out over the crowd
    if g == "Spots":        return (-x * 0.55, y + 0.1 * D, 0)                 # crossing onto the dance floor
    if g == "Auras":     return (x * 0.35, 0.5 * D + (y - 0.5 * D) * 0.35, 0)   # the ring leans in to the middle of the floor
    if g == "DJ booth":     return (-x * 0.4, 0.07 * D, 1.3)                   # crossed on the DJ
    if g == "Lounge spots": return (x * 0.3 + 0.2, 0.5 * D + (y - 0.5 * D) * 0.3, 0.8)   # the pool table
    if g == "Sky beams":    return (x * 1.5, 0.45 * D, 0)                      # two rows meeting over the tables
    return (x, y + 2, 0)
aims = {f["uid"]: aim_at(f, *target(f)) for f in fixtures if f["fixtureId"] in HEADS}
for l in looks:
    l["state"]["move"]["per"] = dict(aims)

show = {
    "version": 1, "startLook": "LK04", "venue": "Afterglow", "showName": "Saturday night", "pin": "1234", "server": "",
    "fixtures": fixtures,
    "universes": [{"id": i, "name": n, "shield": False, "artnet": {"on": True, "target": f"10.0.0.{20 + i}", "universe": i}, "sacn": {"on": False, "universe": i}}
                  for i, n in ((1, "Main room A"), (2, "Main room B"), (3, "Velvet lounge"), (4, "Sky lounge"))],
    "areas": areas,
    "groups": [{"name": k, "uids": v} for k, v in groups.items()],
    "home": {"order": ["preview", "looks", "colors", "effects", "movement", "gobos", "soundcard", "perform", "now", "positions", "strobe"],
             "hidden": ["now", "positions", "strobe"],
             "seen": ["preview", "looks", "colors", "effects", "movement", "gobos", "soundcard", "perform", "now", "positions", "strobe"], "v": 5},
    "goboWithPrism": True, "soundCalm": 0.45,
    "perform": {"atmos": {"co2": {"burst": 2}}},   # a CO2 blast lasts 2 seconds
    "auto": {"on": True, "tz": "America/New_York", "lat": 40.7128, "lon": -74.006, "place": "New York, NY", "resume": True},
    "schedules": [
        {"id": "S1", "name": "Doors", "on": True, "days": [4, 5, 6], "when": {"type": "sunset", "time": "20:00", "offset": 30}, "do": {"type": "look", "id": "LK01", "fade": 5}},
        {"id": "S5", "name": "Warm up", "on": True, "days": [4, 5, 6], "when": {"type": "time", "time": "21:00", "offset": 0}, "do": {"type": "sequence", "id": "Q1"}},
        {"id": "S6", "name": "Dance floor", "on": True, "days": [5, 6], "when": {"type": "time", "time": "22:15", "offset": 0}, "do": {"type": "sequence", "id": "Q2"}},
        {"id": "S2", "name": "Peak hour", "on": True, "days": [5, 6], "when": {"type": "time", "time": "23:30", "offset": 0}, "do": {"type": "look", "id": "LK04", "fade": 2}},
        {"id": "S3", "name": "Last call", "on": True, "days": [], "when": {"type": "time", "time": "01:45", "offset": 0}, "do": {"type": "look", "id": "LK12", "fade": 8}},
        {"id": "S4", "name": "Lights up", "on": True, "days": [], "when": {"type": "time", "time": "02:15", "offset": 0}, "do": {"type": "look", "id": "LK13", "fade": 4}},
    ],
    # sequences step through looks on a timer; the schedule starts two of them
    "sequences": [
        {"id": "Q1", "name": "Early evening", "loop": True, "unit": "min", "steps": [{"look": "LK01", "hold": 900, "fade": 20}, {"look": "LK02", "hold": 900, "fade": 20}, {"look": "LK03", "hold": 900, "fade": 20}]},
        {"id": "Q2", "name": "Dance floor rotation", "loop": True, "unit": "min", "steps": [{"look": k, "hold": 600, "fade": 4} for k in ("LK04", "LK05", "LK06", "LK07", "LK09")]},
        {"id": "Q3", "name": "Wind down", "loop": False, "unit": "min", "steps": [{"look": "LK06", "hold": 600, "fade": 15}, {"look": "LK12", "hold": 600, "fade": 15}]},
        # a cue list: each look waits for the Go button
        {"id": "Q4", "name": "Headline set", "kind": "cues", "loop": False, "unit": "s", "steps": [
            {"look": "LK06", "fade": 4, "name": "Walk on"}, {"look": "LK04", "fade": 1, "name": "First drop"}, {"look": "LK08", "fade": 6, "name": "Breakdown"},
            {"look": "LK07", "fade": 2, "name": "Finale"}, {"look": "LK03", "fade": 5, "name": "Encore"}]},
    ],
    "autoGroup": False, "chases": [], "looks": looks,
    "defs": {k: defs_all[k] for k in CH}, "master": 0.85, "fade": 0.6, "curve": "smooth",
}
out.write_text("// Demo show for the website: a made-up nightclub. Built by tools/make_show.py.\nwindow.BLUHOUR_PREVIEW = true;   // the panel's preview mode: no controller needed, and the Perform pads work\nwindow.__DEMO_SHOW = "
               + json.dumps(show, separators=(",", ":")) + ";\n", encoding="utf-8")
print(len(fixtures), "lights,", len(groups), "groups,", len(looks), "looks; channels used per universe:", {u: a - 1 for u, a in addr.items()})
