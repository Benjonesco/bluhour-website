#!/usr/bin/env python3
"""Build demo/demo-show.js: "Afterglow", a made-up nightclub for the website demo.

    python3 tools/make_show.py path/to/fixture-defs.json

fixture-defs.json is the "defs" block of any BluHour show export (fixture profiles only).
Everything else here (rooms, lights, groups, looks) is invented.
"""
import json, pathlib, sys

defs_all = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"))
out = pathlib.Path(__file__).resolve().parent.parent / "demo" / "demo-show.js"

CH = {  # fixture id -> (mode, channels)
    "clay-paky/sharpy": ("Standard", 16),
    "chauvet-dj/intimidator-spot-375z-irc": ("15 channel", 15),
    "betopper/lm0740d": ("23CH", 23),
    "betopper/lb150": ("12 Channel", 12),
    "generic/led-wash-10ch-drgbw": ("10-channel", 10),
    "shehds/led-flat-par-18x18w": ("6-channel", 6),
    "rockville/stage-panel-864": ("11-channel", 11),
    "generic/rgbw-fader": ("8 bit", 4),
    "generic/co2-jet-relay": ("1-channel", 1),
    "chauvet-dj/hurricane-haze-4d": ("2-channel", 2),
    "generic/fogger-rgb-15ch-unmapped": ("15-channel", 15),
}

areas = [
    {"id": "A1", "name": "Main room", "kind": "room", "w": 18, "d": 22, "h": 6.2, "truss": 5.6, "noTruss": True, "floor": "concrete", "wall": "paint", "x": 0, "y": 0,
     "props": [{"kind": "dj", "x": 0.5, "y": 0.07, "face": 1},
               {"kind": "speaker", "x": 0.3, "y": 0.05, "rot": 0}, {"kind": "speaker", "x": 0.7, "y": 0.05, "rot": 0},
               {"kind": "booth", "x": 0.05, "y": 0.3, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "booth", "x": 0.05, "y": 0.52, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "booth", "x": 0.05, "y": 0.74, "rot": 270, "len": 3.2, "tone": "red"},
               {"kind": "table", "x": 0.3, "y": 0.9, "stools": 3}, {"kind": "table", "x": 0.5, "y": 0.92, "stools": 4},
               {"kind": "table", "x": 0.68, "y": 0.9, "stools": 3},
               {"kind": "bar", "x": 0.9, "y": 0.6, "len": 10.0, "dir": "y", "back": 1, "led": "M_BAR"}]},
    {"id": "A2", "name": "Velvet lounge", "kind": "room", "w": 9, "d": 11, "h": 3.4, "truss": 3.2, "noTruss": True, "floor": "wood", "wall": "brick", "x": 20, "y": 5,
     "props": [{"kind": "pool", "x": 0.5, "y": 0.6, "dir": "y"},
               {"kind": "sofa", "x": 0.1, "y": 0.45, "rot": 270, "len": 2.6, "tone": "red"},
               {"kind": "sofa", "x": 0.1, "y": 0.78, "rot": 270, "len": 2.6, "tone": "red"},
               {"kind": "sofa", "x": 0.9, "y": 0.45, "rot": 90, "len": 2.6, "tone": "black"},
               {"kind": "sofa", "x": 0.9, "y": 0.78, "rot": 90, "len": 2.6, "tone": "black"},
               {"kind": "bar", "x": 0.5, "y": 0.12, "len": 5.0, "dir": "x", "back": -1, "led": "L_BAR"}]},
    {"id": "A3", "name": "Sky lounge", "kind": "room", "w": 12, "d": 14, "h": 4.2, "truss": 4.0, "noTruss": True, "floor": "wood", "wall": "paint", "x": -14.5, "y": 4,
     "props": [{"kind": "glass", "x0": 0.04, "x1": 0.96, "door": 0.5, "doorW": 1.6},
               {"kind": "booth", "x": 0.05, "y": 0.25, "rot": 270, "len": 3.0, "tone": "tan"},
               {"kind": "booth", "x": 0.05, "y": 0.55, "rot": 270, "len": 3.0, "tone": "tan"},
               {"kind": "sofa", "x": 0.93, "y": 0.3, "rot": 90, "len": 2.4, "tone": "blue"},
               {"kind": "table", "x": 0.4, "y": 0.35, "stools": 4}, {"kind": "table", "x": 0.62, "y": 0.5, "stools": 3},
               {"kind": "dining", "x": 0.35, "y": 0.62}, {"kind": "dining", "x": 0.62, "y": 0.22},
               {"kind": "bar", "x": 0.5, "y": 0.86, "len": 7.0, "dir": "x", "back": 1, "led": "T_BAR"}]},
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
row("MB", "clay-paky/sharpy", "Beam", "Beams", "A1", grid(6, 2, 0.14, 0.86, 0.26, 0.5), 1, mount="truss")
row("MS", "chauvet-dj/intimidator-spot-375z-irc", "Spot", "Spots", "A1",
    [(0.2, 0.38), (0.4, 0.38), (0.6, 0.38), (0.8, 0.38), (0.2, 0.66), (0.4, 0.66), (0.6, 0.66), (0.8, 0.66)], 1, mount="truss")
row("MW", "generic/led-wash-10ch-drgbw", "Floor wash", "Dance floor", "A1", grid(4, 4, 0.16, 0.84, 0.22, 0.82), 1, mount="ceiling", aim="down")
row("ME", "betopper/lm0740d", "Bee eye", "Bee Eyes", "A1",
    [(0.1, 0.3), (0.3, 0.2), (0.7, 0.2), (0.9, 0.3), (0.1, 0.72), (0.3, 0.82), (0.7, 0.82), (0.9, 0.72)], 2, mount="truss")
row("MP", "rockville/stage-panel-864", "Strobe panel", "Strobe Panels", "A1", [(0.2, 0.04), (0.4, 0.04), (0.6, 0.04), (0.8, 0.04)], 2, mount="ceiling", aim="level")
row("MD", "betopper/lb150", "Booth spot", "DJ booth", "A1", [(0.38, 0.14), (0.62, 0.14)], 2, mount="ceiling")
row("MU", "shehds/led-flat-par-18x18w", "Wall wash", "Wall washes", "A1",
    [(0.03, 0.15), (0.03, 0.4), (0.03, 0.65), (0.03, 0.9), (0.97, 0.15), (0.3, 0.98), (0.5, 0.98), (0.7, 0.98)], 2, mount="ceiling")
add("M_BAR", "generic/rgbw-fader", "Main bar glow", "Bars", "A1", 0.9, 0.6, 2, strip=True, mount="ceiling")
add("M_CO2A", "generic/co2-jet-relay", "CO2 cannon left", "", "A1", 0.3, 0.12, 2, atmos={"kind": "co2"}, mount="ceiling")
add("M_CO2B", "generic/co2-jet-relay", "CO2 cannon right", "", "A1", 0.7, 0.12, 2, atmos={"kind": "co2"}, mount="ceiling")
add("M_HAZE", "chauvet-dj/hurricane-haze-4d", "Hazer", "", "A1", 0.08, 0.08, 2, mount="ceiling")
add("M_FOG", "generic/fogger-rgb-15ch-unmapped", "Fogger", "", "A1", 0.92, 0.08, 2, atmos={"kind": "smoke", "ch": 1}, mount="ceiling")

# ── Velvet lounge: universe 3 ──
row("LW", "generic/led-wash-10ch-drgbw", "Lounge wash", "Lounge", "A2", grid(3, 3, 0.18, 0.82, 0.25, 0.85), 3, mount="ceiling", aim="down")
row("LS", "betopper/lb150", "Lounge spot", "Lounge spots", "A2", [(0.25, 0.4), (0.75, 0.4), (0.25, 0.75), (0.75, 0.75)], 3, mount="ceiling")
add("L_BAR", "generic/rgbw-fader", "Lounge bar glow", "Bars", "A2", 0.5, 0.12, 3, strip=True, mount="ceiling")

# ── Sky lounge: universe 4 ──
row("TP", "shehds/led-flat-par-18x18w", "Sky lounge wash", "Sky lounge", "A3",
    [(0.05, 0.1), (0.05, 0.3), (0.05, 0.5), (0.05, 0.7), (0.05, 0.9), (0.95, 0.1), (0.95, 0.3), (0.95, 0.5), (0.95, 0.7), (0.95, 0.9)], 4, mount="ceiling", aim="down")
row("TB", "clay-paky/sharpy", "Sky beam", "Sky beams", "A3", [(0.25, 0.25), (0.5, 0.25), (0.75, 0.25), (0.25, 0.6), (0.5, 0.6), (0.75, 0.6)], 4, mount="ceiling")
add("T_BAR", "generic/rgbw-fader", "Sky bar glow", "Bars", "A3", 0.5, 0.86, 4, strip=True)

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
    look(1, "Doors", "#F08C00", C(255, 150, 60, 90), dim=0.5, gl={"Beams": 0, "Spots": 0.3, "Bee Eyes": 0.2, "Strobe Panels": 0}),
    look(2, "Warm Up", "#E8590C", AMBER, dim=0.75, pattern="circle", speed=0.3, size=0.45, chase="wave", rate=0.3,
         gc={"Beams": PINK, "Bee Eyes": C(255, 90, 0), "Lounge": C(255, 120, 40, 60)}),
    look(3, "Afterglow", "#F06595", PINK, pattern="eight", speed=0.45, size=0.6, chase="wave_fb", rate=0.4,
         gc={"Beams": AMBER, "Spots": VIOLET, "Dance floor": C(255, 40, 120), "Wall washes": C(255, 110, 0), "Sky lounge": C(255, 90, 60), "Sky beams": AMBER}),
    look(4, "Peak Hour", "#7048E8", VIOLET, pattern="eight", speed=0.7, size=0.75, chase="wave", rate=0.65,
         gc={"Beams": CYAN, "Bee Eyes": MAG, "Spots": C(255, 255, 255, 255), "Dance floor": MAG, "Wall washes": C(60, 0, 255), "Sky beams": MAG}),
    look(5, "Neon", "#12B886", C(0, 255, 160), pattern="sweep", speed=0.6, size=0.7, chase="alternate", rate=0.6,
         gc={"Beams": MAG, "Bee Eyes": LIME, "Dance floor": CYAN, "Wall washes": MAG, "Sky lounge": C(0, 255, 200)}),
    look(6, "Deep Blue", "#1C7ED6", C(0, 60, 255), pattern="circle", speed=0.35, size=0.6, chase="ripple", rate=0.35,
         gc={"Beams": C(160, 220, 255, 120), "Bee Eyes": CYAN, "Wall washes": C(0, 0, 255)}),
    look(7, "Inferno", "#E03131", C(255, 20, 0), pattern="sweep", speed=0.75, size=0.7, chase="chase", rate=0.7,
         gc={"Beams": C(255, 120, 0), "Bee Eyes": C(255, 200, 0), "Wall washes": C(255, 0, 0)}),
    look(8, "Ice", "#66D9E8", C(120, 220, 255, 140), pattern="hollywood", speed=1.2, size=0.8, chase="sparkle", rate=0.6,
         gc={"Beams": C(255, 255, 255, 255), "Wall washes": CYAN}),
    look(9, "Ultraviolet", "#9C36B5", C(170, 0, 255), pattern="random", speed=0.5, size=0.7, chase="pulse", rate=0.5,
         gc={"Beams": C(255, 0, 255), "Bee Eyes": C(90, 0, 255)}),
    look(10, "Disco", "#FCC419", C(255, 200, 0), pattern="circle", speed=0.8, size=0.7, chase="rainbow", rate=0.5),
    look(11, "Lounge Only", "#AE3EC9", C(200, 40, 160), dim=0.7,
         gl={"Beams": 0, "Spots": 0, "Bee Eyes": 0, "Dance floor": 0.15, "Strobe Panels": 0, "Sky beams": 0}, gc={"Lounge": C(255, 60, 120, 30), "Bars": AMBER}),
    look(12, "Last Call", "#E8590C", C(255, 140, 40, 80), dim=0.5, gl={"Beams": 0, "Bee Eyes": 0.2}),
    look(13, "Lights Up", "#DEE2E6", C(255, 255, 255, 255), dim=1.0, gl={"Beams": 0, "Strobe Panels": 0}),
]

# Aim every moving head somewhere of its own, so beams fan across the room and never hang straight down.
HEADS = ("clay-paky/sharpy", "chauvet-dj/intimidator-spot-375z-irc", "betopper/lm0740d", "betopper/lb150")
aims = {}
for n, f in enumerate(x for x in fixtures if x["fixtureId"] in HEADS):
    side = -1 if f["x"] < 0.5 else 1
    aims[f["uid"]] = {"pan": round(0.5 + side * (0.07 + 0.05 * (n % 3)), 3), "tilt": round(0.5 + (0.13 + 0.035 * (n % 4)) * (1 if n % 2 else -1), 3)}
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
    "auto": {"on": True, "tz": "America/New_York", "lat": 40.7128, "lon": -74.006, "place": "New York, NY", "resume": True},
    "schedules": [
        {"id": "S1", "name": "Doors", "on": True, "days": [4, 5, 6], "when": {"type": "sunset", "time": "20:00", "offset": 30}, "do": {"type": "look", "id": "LK01", "fade": 5}},
        {"id": "S2", "name": "Peak hour", "on": True, "days": [5, 6], "when": {"type": "time", "time": "23:30", "offset": 0}, "do": {"type": "look", "id": "LK04", "fade": 2}},
        {"id": "S3", "name": "Last call", "on": True, "days": [], "when": {"type": "time", "time": "01:45", "offset": 0}, "do": {"type": "look", "id": "LK12", "fade": 8}},
        {"id": "S4", "name": "Lights up", "on": True, "days": [], "when": {"type": "time", "time": "02:15", "offset": 0}, "do": {"type": "look", "id": "LK13", "fade": 4}},
    ],
    "autoGroup": False, "chases": [], "looks": looks,
    "defs": {k: defs_all[k] for k in CH}, "master": 0.85, "fade": 0.6, "curve": "smooth",
}
out.write_text("// Demo show for the website: a made-up nightclub. Built by tools/make_show.py.\nwindow.__DEMO_SHOW = "
               + json.dumps(show, separators=(",", ":")) + ";\n", encoding="utf-8")
print(len(fixtures), "lights,", len(groups), "groups,", len(looks), "looks; channels used per universe:", {u: a - 1 for u, a in addr.items()})
