# Génère les SVG du logo Ω d'Omnilog (icône, maskable, favicon simplifié) ; les PNG de public/icons se font avec rsvg-convert.
# Parts de 60° autour du centre (60, 60), dans le sens horaire depuis le bas : films, séries, mangas, animés, jeux, comics.
# Chaque part déborde d'1° sur la suivante : pas de liseré clair entre deux parts à l'affichage.
import math
def wedge(start):
    pts = ["60,60"]
    for a in (start - 1, start + 30, start + 61):
        r = math.radians(a)
        pts.append(f"{60 + 200 * math.cos(r):.1f},{60 + 200 * math.sin(r):.1f}")
    return " ".join(pts)
WEDGES = {name: wedge(start) for name, start in [("films", 90), ("series", 150), ("mangas", 210), ("animes", 270), ("jeux", 330), ("comics", 30)]}
OM = "M33 86 H46.2 V75.7 A24 24 0 1 1 73.8 75.7 V86 H87"

def svg(kind):
    rich = kind != "favicon"
    rounded = kind in ("icon", "favicon")
    scale = 0.82 if kind == "maskable" else 1
    w = 9 if rich else 12
    defs = [f'<clipPath id="t"><rect width="120" height="120" rx="{26 if rounded else 0}"/></clipPath>']
    defs += [f'<clipPath id="w-{k}"><polygon points="{p}"/></clipPath>' for k, p in WEDGES.items()]
    if rich:
        defs += [
          '<pattern id="pS" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="3" fill="#0d1a1c"/><rect y="2" width="3" height="1" fill="#1d3538"/></pattern>',
          '<pattern id="pC" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#2d6cdf"/><circle cx="3" cy="3" r="1.3" fill="#ffffff" fill-opacity=".28"/></pattern>',
          '<pattern id="pJ" width="10" height="10" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="#100726"/><path d="M0 .5 H10 M.5 0 V10" stroke="#ff3fd2" stroke-opacity=".45" stroke-width="1"/></pattern>',
          '<pattern id="pA" width="9" height="14" patternUnits="userSpaceOnUse"><rect width="9" height="14" fill="#0b0c1f"/><path d="M4 1 V7" stroke="#b9bde6" stroke-opacity=".35" stroke-width=".8"/></pattern>',
          '<radialGradient id="gF" cx="30%" cy="85%" r="60%"><stop offset="0" stop-color="#5a4320"/><stop offset="1" stop-color="#100b0a"/></radialGradient>',
        ]
    defs.append(f'<path id="om" d="{OM}" fill="none"/>')
    bg = {
      "films": "url(#gF)" if rich else "#2a1f12", "series": "url(#pS)" if rich else "#0d1a1c", "mangas": "#f5f2eb",
      "animes": "url(#pA)" if rich else "#0b0c1f", "jeux": "url(#pJ)" if rich else "#100726", "comics": "url(#pC)" if rich else "#2d6cdf",
    }
    om = lambda stroke, width, extra="": f'<use href="#om" stroke="{stroke}" stroke-width="{width}"{extra}/>'
    styles = {
      "films":  om("#e2bd72", w) + (om("#fff3cf", 2.4, ' stroke-dasharray="0 5" stroke-linecap="round"') if rich else ""),
      "series": om("#ff9a76", w),
      "mangas": (('<g stroke="#141414" stroke-opacity=".18" stroke-width="1"><line x1="60" y1="60" x2="-20" y2="-10"/><line x1="60" y1="60" x2="0" y2="-40"/><line x1="60" y1="60" x2="25" y2="-50"/><line x1="60" y1="60" x2="-40" y2="20"/></g>') if rich else "") + om("#141414", w),
      "animes": (om("#ff5fa8", 16, ' stroke-opacity=".35"') if rich else "") + om("#ff5fa8", w) + (om("#ffe1f0", 3.5) if rich else ""),
      "jeux":   om("#3fe3e8", w, ' transform="translate(2.5,2.5)"') + om("#ff3fd2", w),
      "comics": om("#141414", w + 3) + om("#ffd84a", w - 3),
    }
    tr = f' transform="translate(60 60) scale({scale}) translate(-60 -60)"' if scale != 1 else ""
    parts = "".join(f'<g clip-path="url(#w-{k})"><rect x="-1" y="-1" width="122" height="122" fill="{bg[k]}"/><g{tr}>{styles[k]}</g></g>' for k in WEDGES)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><title>Omnilog</title><defs>{"".join(defs)}</defs><g clip-path="url(#t)">{parts}</g></svg>\n'

for kind in ("icon", "maskable", "favicon"):
    open(f"{kind}.svg", "w").write(svg(kind))
