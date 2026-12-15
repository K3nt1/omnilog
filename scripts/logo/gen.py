# Logo Omnilog (v1.0) : le Ω, une bobine immobile au centre, un chapeau de paille au premier plan et une manette qui jaillissent.
# « python3 gen.py <dossier> » écrit les SVG (icône arrondie, plein cadre pour iPhone, maskable pour Android), en sombre et en clair ;
# les PNG de public/icons se font avec rsvg-convert.
import math
HAT, PAD, REEL = "#f2c14e", "#3ccf8e", "#ff5d4d"
CX, CY, R, W = 58, 54, 27, 10
a1, a2 = math.radians(125), math.radians(55)
lx, ly = CX + R*math.cos(a1), CY + R*math.sin(a1); rx = CX + R*math.cos(a2)
OMEGA = f'M15 89 H{lx:.1f} V{ly:.1f} A{R} {R} 0 1 1 {rx:.1f} {ly:.1f} V89 H101'

def shape(kind, x, y, rot, sc, near=False, far=False):
    sx, sy = (sc*0.85, sc) if (kind == "pad" and near) else (sc, sc)
    op = ' opacity=".9"' if far else ""
    g = f'<g transform="translate({x} {y}) rotate({rot}) scale({sx:.2f} {sy:.2f})"{op}>'
    shadow = ""
    if kind == "hat":
        if near: shadow = '<ellipse cx="2" cy="8.5" rx="16" ry="4.5" fill="#000" opacity=".28"/>'
        body = f'''<ellipse cx="0" cy="4.5" rx="17" ry="5.2" fill="{HAT}"/><path d="M-9.5 3.8 C-10 -9.5 10 -9.5 9.5 3.8 Z" fill="#f8d46e"/><path d="M-9.8 0.4 C-3 1.8 3 1.8 9.8 0.4 L9.7 3.6 C3 5 -3 5 -9.7 3.6 Z" fill="#8c4a2f"/><path d="M-14.5 6.8 C-5 9.8 5 9.8 14.5 6.8" fill="none" stroke="#c9962f" stroke-width=".9"/>'''
    elif kind == "pad":
        P = "M-12 -7 H12 C17.5 -7 19.5 -1.5 20 4 C20.5 10 16.5 12 13.5 9 L10 5.5 H-10 L-13.5 9 C-16.5 12 -20.5 10 -20 4 C-19.5 -1.5 -17.5 -7 -12 -7 Z"
        if near: shadow = f'<path d="{P}" transform="translate(1.5 3)" fill="#000" opacity=".3"/>'
        body = f'''<path d="{P}" fill="{PAD}"/><path d="M-12 -7 H12 C16 -7 18 -4.5 19 -1.5 C13 -3.5 -13 -3.5 -19 -1.5 C-18 -4.5 -16 -7 -12 -7 Z" fill="#fff" opacity=".22"/><path d="M-11.5 -2.5 V4 M-14.8 0.8 H-8.2" stroke="#10121d" stroke-width="2.4" stroke-linecap="round"/><circle cx="9" cy="-1.5" r="2.1" fill="#10121d"/><circle cx="13.4" cy="2.3" r="2.1" fill="#10121d"/>'''
    else:
        if near: shadow = '<circle cx="1.5" cy="2.5" r="10" fill="#000" opacity=".3"/>'
        body = f'''<circle r="10" fill="{REEL}"/><circle r="10" fill="none" stroke="#fff" stroke-opacity=".2" stroke-width="1.2" stroke-dasharray="14 60" transform="rotate(200)"/><g fill="#10121d"><circle cy="-5.2" r="2.4"/><circle cx="4.95" cy="-1.6" r="2.4"/><circle cx="3.05" cy="4.2" r="2.4"/><circle cx="-3.05" cy="4.2" r="2.4"/><circle cx="-4.95" cy="-1.6" r="2.4"/></g>'''
    return g + shadow + body + "</g>"

def build(objs, dark=True, name="x", rx=27, inner=1.0):
    BG0, BG1 = ("#262b4c", "#0f111c") if dark else ("#fffaf1", "#efe5d3")
    INK = "#f6efe2" if dark else "#1f2033"
    defs, back, front = [], [], []
    for i, o in enumerate(objs):
        color = {"hat": HAT, "pad": PAD, "reel": REEL}[o["kind"]]
        ox, oy = o["from"]; tx, ty = o["at"]
        dx, dy = tx-ox, ty-oy; L = math.hypot(dx, dy); px, py = -dy/L, dx/L
        w0, w1, op = (1.2, 4, .7) if o.get("far") else ((1.5, 13, .6) if o.get("near") else (1.5, 7, .85))
        pts = [(ox+px*w0, oy+py*w0), (tx+px*w1, ty+py*w1), (tx-px*w1, ty-py*w1), (ox-px*w0, oy-py*w0)]
        gid = f"{name}c{i}"
        defs.append(f'<linearGradient id="{gid}" gradientUnits="userSpaceOnUse" x1="{ox}" y1="{oy}" x2="{tx}" y2="{ty}"><stop offset="0" stop-color="{color}" stop-opacity="0"/><stop offset=".75" stop-color="{color}" stop-opacity="{op*.55:.2f}"/><stop offset="1" stop-color="{color}" stop-opacity="{op}"/></linearGradient>')
        cone = '<path d="M' + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + f' Z" fill="url(#{gid})"/>'
        obj = shape(o["kind"], tx, ty, o["rot"], o["scale"], o.get("near"), o.get("far"))
        if o.get("still"):
            cone = ""
        (back if o.get("far") else front).append(cone + obj)
    star = lambda x, y, s, c: f'<path d="M{x} {y-s} Q{x} {y} {x+s} {y} Q{x} {y} {x} {y+s} Q{x} {y} {x-s} {y} Q{x} {y} {x} {y-s} Z" fill="{c}"/>'
    stars = "".join(star(*s) for s in objs[0].get("stars", []))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><defs><clipPath id="{name}t"><rect width="120" height="120" rx="{rx}"/></clipPath><radialGradient id="{name}bg" cx="48%" cy="45%" r="75%"><stop offset="0" stop-color="{BG0}"/><stop offset="1" stop-color="{BG1}"/></radialGradient>{''.join(defs)}</defs><g clip-path="url(#{name}t)"><rect width="120" height="120" fill="url(#{name}bg)"/><g transform="translate(60 60) scale({inner}) translate(-60 -60)">{''.join(back)}<path d="{OMEGA}" fill="none" stroke="{INK}" stroke-width="{W}" stroke-linejoin="round" stroke-linecap="round"/>{stars}{''.join(front)}</g></g></svg>'''

LAYOUTS = {
 "final": [dict(kind="hat", at=(32, 98), **{"from": (52, 62)}, rot=-12, scale=1.2, near=True, stars=[(104, 18, 2.2, PAD), (16, 34, 1.6, "#f6efe2"), (90, 108, 1.8, HAT)]),
       dict(kind="pad", at=(95, 24), **{"from": (66, 48)}, rot=18, scale=.82),
       dict(kind="reel", at=(58, 54), **{"from": (58, 70)}, rot=0, scale=1.05, still=True)],
 # 1 : le chapeau au premier plan en bas à gauche, la manette en haut à droite, la bobine au loin dans l'arche.
 "1": [dict(kind="hat", at=(32, 98), **{"from": (52, 62)}, rot=-12, scale=1.2, near=True, stars=[(104, 18, 2.2, PAD), (16, 34, 1.6, "#f6efe2"), (90, 108, 1.8, HAT)]),
       dict(kind="pad", at=(95, 24), **{"from": (66, 48)}, rot=18, scale=.82),
       dict(kind="reel", at=(58, 49), **{"from": (58, 70)}, rot=0, scale=.55, far=True)],
 # 2 : la bobine au premier plan en bas à droite, la manette en haut à gauche, le chapeau au loin dans l'arche.
 "2": [dict(kind="reel", at=(93, 94), **{"from": (64, 62)}, rot=-20, scale=1.45, near=True, stars=[(100, 22, 2.2, REEL), (18, 64, 1.6, "#f6efe2"), (40, 106, 1.8, PAD)]),
       dict(kind="pad", at=(26, 24), **{"from": (50, 48)}, rot=-20, scale=.82),
       dict(kind="hat", at=(58, 50), **{"from": (58, 72)}, rot=6, scale=.55, far=True)],
 # 3 : éventail vers le haut, le chapeau à gauche, la bobine au centre au loin, la manette à droite au premier plan.
 "3": [dict(kind="pad", at=(88, 33), **{"from": (64, 54)}, rot=20, scale=1.12, near=True, stars=[(58, 10, 1.8, REEL), (14, 60, 1.6, "#f6efe2"), (106, 66, 1.8, PAD)]),
       dict(kind="hat", at=(24, 26), **{"from": (50, 50)}, rot=-24, scale=.9),
       dict(kind="reel", at=(58, 50), **{"from": (58, 72)}, rot=0, scale=.5, far=True)],
}
import sys
if len(sys.argv) > 1:
    out = sys.argv[1]
    final = LAYOUTS["final"]
    for theme, dark in (("sombre", True), ("clair", False)):
        open(f"{out}/icon-{theme}.svg", "w").write(build(final, dark, f"i{theme[0]}"))
        open(f"{out}/plein-{theme}.svg", "w").write(build(final, dark, f"p{theme[0]}", rx=0))
        open(f"{out}/maskable-{theme}.svg", "w").write(build(final, dark, f"m{theme[0]}", rx=0, inner=.8))
    raise SystemExit
for k, objs in LAYOUTS.items():
    open(f"agencement-{k}.svg", "w").write(build(objs, True, f"a{k}"))
    open(f"agencement-{k}-clair.svg", "w").write(build(objs, False, f"b{k}"))
