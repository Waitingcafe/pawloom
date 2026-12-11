#!/usr/bin/env python3
"""Editorial imagery for section backgrounds (material swatches, macro weave)."""
import os, math

OUT = os.path.join(os.path.dirname(__file__), "assets", "img")


def grain(uid, op=0.14):
    return f'<g filter="url(#g{uid})" opacity="{op}" style="mix-blend-mode:multiply"><rect width="100%" height="100%"/></g>'


def head(uid, bg1, bg2):
    return f'''<defs>
  <linearGradient id="bg{uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{bg1}"/><stop offset="1" stop-color="{bg2}"/></linearGradient>
  <radialGradient id="glow{uid}" cx="0.4" cy="0.25" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="sheen{uid}" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity=".08"/></linearGradient>
  <filter id="soft{uid}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="22"/></filter>
  <filter id="g{uid}"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="4" seed="5"/><feColorMatrix type="saturate" values="0"/></filter>
</defs>
<rect width="100%" height="100%" fill="url(#bg{uid})"/>
<rect width="100%" height="100%" fill="url(#glow{uid})"/>'''


def pat(uid, name, c1, c2):
    if name == "weave":
        return f'''<pattern id="p{uid}" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="2.4" opacity=".32"><path d="M0 4H16M0 12H16"/></g>
          <g stroke="{c2}" stroke-width="2.4" opacity=".22"><path d="M4 0V16M12 0V16"/></g></pattern>'''
    if name == "herringbone":
        s = 52
        return f'''<pattern id="p{uid}" width="{s}" height="{s}" patternUnits="userSpaceOnUse">
          <rect width="{s}" height="{s}" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="6" opacity=".45" fill="none"><path d="M0 26 L13 13 L26 26 L39 13 L52 26"/><path d="M0 52 L13 39 L26 52 L39 39 L52 52"/></g></pattern>'''
    if name == "waffle":
        return f'''<pattern id="p{uid}" width="38" height="38" patternUnits="userSpaceOnUse">
          <rect width="38" height="38" fill="{c1}"/>
          <g stroke="{c2}" stroke-width="4" opacity=".4" fill="none"><path d="M0 19H38M19 0V38"/><rect x="5" y="5" width="28" height="28" rx="3"/></g></pattern>'''
    return ""


def editorial1():
    uid = 91
    swatch = [
        ("weave", "#a8946f", "#4e3c26", -8, 300, 330, 470),
        ("herringbone", "#87947b", "#33402c", 6, 520, 470, 520),
        ("waffle", "#dfc6a6", "#8a5c33", -3, 380, 760, 460),
    ]
    layers = ""
    for name, c1, c2, rot, cx, cy, w in swatch:
        h = w * 0.86
        layers += f'''<g transform="translate({cx},{cy}) rotate({rot})">
          {pat(uid+hash(name)%50, name, c1, c2)}
          <rect x="{-w/2+6}" y="{-h/2+12}" width="{w}" height="{h}" rx="6" fill="#3A2B1C" opacity=".18" filter="url(#soft{uid})"/>
          <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="6" fill="{c1}"/>
          <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="6" fill="url(#p{uid+hash(name)%50})" opacity=".95"/>
          <rect x="{-w/2}" y="{-h/2}" width="{w}" height="{h}" rx="6" fill="url(#sheen{uid})" opacity=".5"/>
          <rect x="{-w/2+14}" y="{-h/2+14}" width="{w-28}" height="{h-28}" rx="4" fill="none" stroke="{c2}" stroke-opacity=".5" stroke-width="2" stroke-dasharray="2 8"/>
        </g>'''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1125" width="900" height="1125">
{head(uid, "#F1E8DA", "#E0D0B7")}
{layers}
{grain(uid)}
</svg>'''


def editorial2():
    uid = 92
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 1125" width="900" height="1125">
{head(uid, "#EDE4D2", "#D6C3A6")}
{pat(uid, "herringbone", "#87947b", "#33402c")}
<rect width="900" height="1125" fill="url(#p{uid})" opacity=".92"/>
<rect width="900" height="1125" fill="url(#sheen{uid})" opacity=".55"/>
<g opacity=".18" fill="none" stroke="#1e1a12" stroke-width="3">
  <path d="M-40 980 C 200 940 380 1010 600 970 C 760 940 840 980 940 960"/>
  <path d="M-40 1030 C 220 990 400 1060 620 1020 C 780 990 850 1030 950 1010"/>
</g>
{grain(uid)}
</svg>'''


open(os.path.join(OUT, "editorial-1.svg"), "w").write(editorial1())
open(os.path.join(OUT, "editorial-2.svg"), "w").write(editorial2())
print("editorial images written")
