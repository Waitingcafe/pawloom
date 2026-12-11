#!/usr/bin/env python3
"""PawLoom product artwork generator — flat-lay studio illustrations (SVG)."""
import os, math

OUT = os.path.join(os.path.dirname(__file__), "assets", "img")
os.makedirs(OUT, exist_ok=True)
W, H = 900, 1125


def defs(uid, bg1, bg2, grain=0.10):
    return f'''<defs>
  <linearGradient id="bg{uid}" x1="0" y1="0" x2="0.9" y2="1">
    <stop offset="0" stop-color="{bg1}"/><stop offset="1" stop-color="{bg2}"/>
  </linearGradient>
  <radialGradient id="glow{uid}" cx="0.45" cy="0.28" r="0.8">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.55"/>
    <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="sheen{uid}" x1="0" y1="0" x2="0.4" y2="1">
    <stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/>
    <stop offset="0.5" stop-color="#ffffff" stop-opacity="0"/>
    <stop offset="1" stop-color="#000000" stop-opacity="0.10"/>
  </linearGradient>
  <filter id="soft{uid}" x="-40%" y="-40%" width="180%" height="180%">
    <feGaussianBlur stdDeviation="24"/>
  </filter>
  <filter id="grain{uid}">
    <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="4" seed="11"/>
    <feColorMatrix type="saturate" values="0"/>
  </filter>
</defs>
<rect width="{W}" height="{H}" fill="url(#bg{uid})"/>
<rect width="{W}" height="{H}" fill="url(#glow{uid})"/>'''


def grain(uid, op=0.13):
    return f'<g filter="url(#grain{uid})" opacity="{op}" style="mix-blend-mode:multiply"><rect width="{W}" height="{H}"/></g>'


def pattern(uid, kind, c1, c2, scale=40):
    if not kind:
        return ""
    if kind == "stripe":
        return f'''<pattern id="p{uid}" width="{scale}" height="{scale}" patternUnits="userSpaceOnUse">
          <rect width="{scale}" height="{scale}" fill="{c1}"/>
          <rect width="{scale*0.42}" height="{scale}" fill="{c2}" opacity="0.55"/></pattern>'''
    if kind == "herringbone":
        s = 56
        return f'''<pattern id="p{uid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="{s}" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="6" opacity="0.5" fill="none" stroke-linecap="square">
            <path d="M0 28 L14 14 L28 28 L42 14 L56 28"/>
            <path d="M0 56 L14 42 L28 56 L42 42 L56 56"/></g></pattern>'''
    if kind == "waffle":
        s = 44
        return f'''<pattern id="p{uid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="{s}" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="5" opacity="0.45" fill="none">
            <path d="M0 22H44M22 0V44"/><rect x="6" y="6" width="32" height="32" rx="4"/></g></pattern>'''
    if kind == "boucle":
        s = 46
        return f'''<pattern id="p{uid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="{s}" fill="{c1}"/>
          <g fill="none" stroke="{c2}" stroke-width="2.6" opacity="0.55">
            <circle cx="11" cy="11" r="8"/><circle cx="35" cy="28" r="9" stroke-dasharray="2 4"/>
            <circle cx="8" cy="36" r="5"/><circle cx="30" cy="8" r="4"/></g></pattern>'''
    if kind == "weave":
        s = 22
        return f'''<pattern id="p{uid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="{s}" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="3" opacity="0.30"><path d="M0 5H22M0 16H22"/></g>
          <g stroke="{c2}" stroke-width="3" opacity="0.22"><path d="M5 0V22M16 0V22"/></g></pattern>'''
    if kind == "knit":
        s = 46
        return f'''<pattern id="p{uid}" width="{s}" height="30" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="30" fill="{c1}"/>
          <g fill="none" stroke="{c2}" stroke-width="5" opacity="0.45" stroke-linecap="round">
            <path d="M0 24 C 7 24 7 6 14 6 C 21 6 21 24 28 24 C 35 24 35 6 42 6"/></g></pattern>'''
    return ""


def paw(cx, cy, s, color, op=1.0):
    return f'''<g transform="translate({cx},{cy}) scale({s})" fill="{color}" opacity="{op}">
      <ellipse cx="-31" cy="-22" rx="15" ry="18" transform="rotate(-18 -31 -22)"/>
      <ellipse cx="-9" cy="-36" rx="14" ry="17" transform="rotate(-6 -9 -36)"/>
      <ellipse cx="17" cy="-36" rx="14" ry="17" transform="rotate(6 17 -36)"/>
      <ellipse cx="37" cy="-18" rx="14" ry="17" transform="rotate(20 37 -18)"/>
      <path d="M-41 10 C -41 -4 -29 -12 -15 -14 C 0 -16 14 -12 24 -4 C 36 6 41 22 31 34 C 21 46 -3 50 -19 42 C -33 35 -41 24 -41 10 Z"/>
    </g>'''


def shadow(cx, cy, rx, ry, uid, op=0.26):
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="#3A2B1C" opacity="{op}" filter="url(#soft{uid})"/>'


# ------------------------------------------------------------------ mat
def mat(uid, base, accent, pat, bg):
    w, h, cx, cy = 580, 410, 450, 555
    fringe = "".join(
        f'<path d="M{-w/2+i*10} {h/2-2} v18" />' for i in range(1, 9))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
{defs(uid, bg[0], bg[1])}
{pattern(uid, pat, base, accent)}
{shadow(cx+10, cy+252, 290, 40, uid, 0.30)}
<g transform="translate({cx},{cy}) rotate(-7)">
  <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="26" fill="{base}"/>
  <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="26" fill="url(#p{uid})" opacity="0.95"/>
  <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="26" fill="url(#sheen{uid})" opacity="0.5"/>
  <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="26" fill="none" stroke="{accent}" stroke-opacity="0.55" stroke-width="3.5"/>
  <rect x="{-w/2+26}" y="{-h/2+26}" width="{w-52}" height="{h-52}" rx="14" fill="none"
        stroke="{accent}" stroke-opacity="0.55" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round"/>
  <g stroke="{accent}" stroke-opacity="0.55" stroke-width="4" stroke-linecap="round">{fringe}</g>
  {paw(-4, -6, 1.2, accent, 0.92)}
</g>
{grain(uid)}
</svg>'''


# ------------------------------------------------------------------ round
def rnd(uid, base, accent, pat, bg):
    r, cx, cy = 275, 450, 545
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
{defs(uid, bg[0], bg[1])}
{pattern(uid, pat, base, accent)}
{shadow(470, 880, 270, 36, uid, 0.26)}
<g transform="translate({cx},{cy})">
  <circle r="{r}" fill="{base}"/>
  <circle r="{r}" fill="url(#p{uid})" opacity="0.95"/>
  <circle r="{r}" fill="url(#sheen{uid})" opacity="0.45"/>
  <circle r="{r}" fill="none" stroke="{accent}" stroke-opacity="0.6" stroke-width="5"/>
  <circle r="{r-48}" fill="none" stroke="{accent}" stroke-opacity="0.55" stroke-width="3" stroke-dasharray="2 12"/>
  <circle r="{r-104}" fill="{accent}" opacity="0.12"/>
  <circle r="{r-104}" fill="none" stroke="{accent}" stroke-opacity="0.45" stroke-width="2.5"/>
  {paw(0, 12, 1.02, accent, 0.9)}
</g>
{grain(uid)}
</svg>'''


# ------------------------------------------------------------------ folded blanket
def blanket(uid, base, accent, pat, bg):
    defs_pat = pattern(uid, pat, base, accent)
    layers = ""
    tiers = [(-70, 630, 140, -1.6), (66, 600, 132, 0.8), (196, 566, 118, 2.2)]
    for i, (dy, w, hh, rot) in enumerate(tiers):
        shade = 0.0 + i * 0.05
        layers += f'''<g transform="translate(450,{520+dy}) rotate({rot})">
          <rect x="{-w/2}" y="{-hh/2}" width="{w}" height="{hh}" rx="18" fill="{base}"/>
          <rect x="{-w/2}" y="{-hh/2}" width="{w}" height="{hh}" rx="18" fill="url(#p{uid})" opacity="0.92"/>
          <rect x="{-w/2}" y="{-hh/2}" width="{w}" height="{hh}" rx="18" fill="#3A2B1C" opacity="{shade}"/>
          <rect x="{-w/2}" y="{-hh/2}" width="{w}" height="{hh}" rx="18" fill="url(#sheen{uid})" opacity="0.5"/>
          <rect x="{-w/2}" y="{-hh/2}" width="{w}" height="{hh}" rx="18" fill="none" stroke="{accent}" stroke-opacity="0.3" stroke-width="2"/>
          <rect x="{-w/2+16}" y="{hh/2-14}" width="{w-32}" height="7" rx="3.5" fill="#ffffff" opacity="0.35"/>
        </g>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
{defs(uid, bg[0], bg[1])}
{defs_pat}
{shadow(455, 872, 300, 40, uid, 0.26)}
{layers}
<g transform="translate(450,455)">
  <rect x="-290" y="-62" width="580" height="124" rx="22" fill="{base}"/>
  <rect x="-290" y="-62" width="580" height="124" rx="22" fill="url(#p{uid})" opacity="0.92"/>
  <rect x="-290" y="-62" width="580" height="124" rx="22" fill="url(#sheen{uid})" opacity="0.6"/>
  <rect x="-290" y="-62" width="580" height="124" rx="22" fill="none" stroke="{accent}" stroke-opacity="0.45" stroke-width="2.5"/>
  <g transform="translate(-6,0)">
    <rect x="-84" y="-20" width="168" height="40" rx="4" fill="#F8F2E7" opacity="0.96"/>
    <text x="0" y="9" text-anchor="middle" font-family="ui-sans-serif,Helvetica" font-size="14"
      letter-spacing="5" fill="{accent}" opacity="0.85">PAWLOOM</text>
  </g>
  <g opacity="0.5" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round">
    {''.join(f'<path d="M{-270+i*18} 52 v10" />' for i in range(30))}
  </g>
</g>
{grain(uid)}
</svg>'''


# ------------------------------------------------------------------ drape
def drape(uid, base, accent, pat, bg):
    d = ("M235 300 C 340 258 545 258 665 300 C 694 455 706 615 682 748 "
         "C 634 768 606 742 566 762 C 528 782 488 756 452 778 "
         "C 412 802 372 770 330 782 C 292 793 250 770 240 744 C 220 610 214 430 235 300 Z")
    folds = f'''
      <g fill="none" stroke="{accent}" stroke-opacity="0.30" stroke-width="10" stroke-linecap="round">
        <path d="M330 330 C 356 470 356 660 330 770"/>
        <path d="M420 318 C 448 470 448 668 424 783"/>
        <path d="M512 318 C 540 470 540 668 514 783"/>
        <path d="M596 330 C 622 470 622 660 598 770"/>
      </g>
      <g fill="none" stroke="#ffffff" stroke-opacity="0.30" stroke-width="4" stroke-linecap="round">
        <path d="M370 330 C 396 470 396 660 370 770"/>
        <path d="M462 318 C 490 470 490 668 466 783"/>
        <path d="M554 318 C 582 470 582 668 556 783"/>
      </g>'''
    fringe = "".join(f'<circle cx="{240+i*19}" cy="{758+6*math.sin(i*0.9)}" r="4.5"/>' for i in range(24))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
{defs(uid, bg[0], bg[1])}
{pattern(uid, pat, base, accent)}
{shadow(455, 872, 250, 36, uid, 0.24)}
<g transform="translate(2,40)">
  <path d="{d}" fill="{base}"/>
  <path d="{d}" fill="url(#p{uid})" opacity="0.95"/>
  <path d="{d}" fill="url(#sheen{uid})" opacity="0.55"/>
  <path d="{d}" fill="none" stroke="{accent}" stroke-opacity="0.45" stroke-width="3"/>
  {folds}
  <g fill="{accent}" opacity="0.7">{fringe}</g>
</g>
{grain(uid)}
</svg>'''


# ------------------------------------------------------------------ wall panel
def panel(uid, base, accent, pat, bg):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
{defs(uid, bg[0], bg[1])}
{pattern(uid, pat, base, accent, 28)}
{shadow(455, 902, 200, 28, uid, 0.22)}
<g transform="translate(450,545)">
  <rect x="-190" y="-330" width="380" height="660" rx="16" fill="{base}"/>
  <rect x="-190" y="-330" width="380" height="660" rx="16" fill="url(#p{uid})" opacity="0.95"/>
  <rect x="-190" y="-330" width="380" height="660" rx="16" fill="url(#sheen{uid})" opacity="0.5"/>
  <rect x="-190" y="-330" width="380" height="660" rx="16" fill="none" stroke="{accent}" stroke-opacity="0.5" stroke-width="3"/>
  <g stroke="{accent}" stroke-opacity="0.35" stroke-width="2">
    {''.join(f'<path d="M-160 {-292+i*40} H160"/>' for i in range(16))}
  </g>
  <rect x="-66" y="-58" width="132" height="132" rx="14" fill="none" stroke="{accent}" stroke-opacity="0.35" stroke-dasharray="3 8"/>
  {paw(0, 8, 0.74, accent, 0.85)}
</g>
{grain(uid)}
</svg>'''


def hero():
    uid = 4242
    pat = pattern(uid, "waffle", "#B7A183", "#7E6446", 46)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 1120" width="1500" height="1120">
{defs(uid, "#EFE4D2", "#D8C4A8")}
{pat}
<g opacity="0.85">
  <rect x="0" y="800" width="1500" height="320" fill="#D5C1A2"/>
  <rect x="0" y="800" width="1500" height="5" fill="#9C8464" opacity="0.45"/>
</g>
<g opacity="0.55">
  <path d="M900 0 L1290 0 L1290 800 L1050 800 Z" fill="#F7EFE0" opacity="0.5"/>
</g>
{shadow(560, 838, 330, 34, uid, 0.28)}
<g transform="translate(520,650) rotate(-6)">
  <rect x="-330" y="-222" width="660" height="444" rx="22" fill="#A99273"/>
  <rect x="-330" y="-222" width="660" height="444" rx="22" fill="url(#p{uid})" opacity="0.55"/>
  <rect x="-330" y="-222" width="660" height="444" rx="22" fill="url(#sheen{uid})" opacity="0.5"/>
  <rect x="-300" y="-192" width="600" height="384" rx="14" fill="none" stroke="#5A4630" stroke-opacity="0.4" stroke-dasharray="2 10" stroke-width="3"/>
  {paw(0, 0, 1.3, "#46543C", 0.9)}
</g>
{shadow(1085, 900, 200, 28, uid, 0.24)}
<g transform="translate(1075,610)">
  <path d="M-150 -250 C -60 -278 70 -278 150 -244 C 176 -70 184 110 160 240 C 118 264 84 236 38 252 C -8 268 -54 240 -96 252 C -132 261 -152 232 -155 204 C -172 60 -172 -150 -150 -250 Z" fill="#6F7C60"/>
  <path d="M-150 -250 C -60 -278 70 -278 150 -244 C 176 -70 184 110 160 240 C 118 264 84 236 38 252 C -8 268 -54 240 -96 252 C -132 261 -152 232 -155 204 C -172 60 -172 -150 -150 -250 Z" fill="url(#sheen{uid})" opacity="0.6"/>
  <g fill="none" stroke="#EFE8D8" stroke-opacity="0.28" stroke-width="12" stroke-linecap="round">
    <path d="M-96 -215 C -72 -40 -72 140 -92 245"/><path d="M0 -226 C 26 -40 26 150 4 252"/>
    <path d="M96 -220 C 122 -40 122 140 100 245"/>
  </g>
  <g fill="#EFE8D8" opacity="0.55">
    {''.join(f'<circle cx="{-155+i*27}" cy="{238+5*math.sin(i*0.8)}" r="3.6"/>' for i in range(12))}
  </g>
</g>
<g opacity="0.55">
  <circle cx="1330" cy="130" r="78" fill="#FBF5E9"/>
  <circle cx="1330" cy="130" r="78" fill="none" stroke="#B25C3B" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="3 8"/>
</g>
{grain(uid, 0.14)}
</svg>'''


PAL = {
    "bone": ("#F2EADC", "#E0D0B8"),
    "sage": ("#EDEBDD", "#D3D5C0"),
    "clay": ("#F3E5DA", "#E0C6B2"),
    "grey": ("#EFEBE4", "#D6CFC4"),
}

ART = [
    ("everyday-mat", mat, "#A8946F", "#4E3C26", "weave", PAL["bone"]),
    ("everyday-mat-2", mat, "#9C8863", "#463521", "weave", PAL["bone"]),
    ("cloud-loop", rnd, "#CBBCA2", "#6E5638", "boucle", PAL["bone"]),
    ("cloud-loop-2", rnd, "#C3B399", "#664F32", "boucle", PAL["bone"]),
    ("ripple-wave", mat, "#8B9A7C", "#38452F", "stripe", PAL["sage"]),
    ("ripple-wave-2", mat, "#829273", "#33402B", "stripe", PAL["sage"]),
    ("wall-panel", panel, "#B7A88D", "#5C4A31", "weave", PAL["bone"]),
    ("corner-arc", panel, "#CBBCA3", "#6B563A", "weave", PAL["bone"]),
    ("travel-fold", mat, "#C4B095", "#5E4A32", "weave", PAL["bone"]),
    ("marshmallow", blanket, "#DFC6A6", "#8A5C33", "stripe", PAL["clay"]),
    ("marshmallow-2", drape, "#DFC6A6", "#8A5C33", "stripe", PAL["clay"]),
    ("herringbone", blanket, "#87947B", "#33402C", "herringbone", PAL["sage"]),
    ("herringbone-2", drape, "#87947B", "#33402C", "herringbone", PAL["sage"]),
    ("ribbed-knit", blanket, "#C98F6B", "#6C3C22", "knit", PAL["clay"]),
    ("waffle-summer", drape, "#E2D2B6", "#8B6A44", "waffle", PAL["bone"]),
    ("cat-nap", blanket, "#B99C79", "#4F3A25", "boucle", PAL["bone"]),
    ("cat-nap-2", drape, "#B99C79", "#4F3A25", "boucle", PAL["bone"]),
    ("studio-clay", mat, "#C2825F", "#7A3F26", "weave", PAL["clay"]),
    ("studio-sage", mat, "#93A383", "#41513A", "weave", PAL["sage"]),
    ("studio-charcoal", mat, "#847D71", "#2F2B25", "weave", PAL["grey"]),
    ("custom-mat", mat, "#D3BE9D", "#7C5734", "weave", PAL["bone"]),
    ("custom-blanket", drape, "#D6BF9F", "#7B5433", "waffle", PAL["bone"]),
]

for name, fn, base, accent, pat, bg in ART:
    uid = abs(hash(name)) % 99999
    open(os.path.join(OUT, name + ".svg"), "w").write(fn(uid, base, accent, pat, bg))

open(os.path.join(OUT, "hero.svg"), "w").write(hero())

open(os.path.join(OUT, "mark.svg"), "w").write(
    f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#17150F"/>'
    + paw(32, 34, 0.42, "#F7F1E6") + '</svg>')

print("wrote", len(ART) + 2, "files")
