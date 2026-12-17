"""Connected, slanted FTW mark + mono tagline variants (prototype)."""
import sys, os
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen

MONO, OUT = sys.argv[1], sys.argv[2]
INDIGO, INDIGO_L, VIOLET, PINK, CHAR, CLOUD, INK, INK_L = "#4338CA", "#8B83F5", "#7C3AED", "#FF2D87", "#0F1123", "#F4F5FF", "#171629", "#ECEBF7"
SKEW = -10  # degrees

# Geometry: cap height 100, stroke 22. One shared top bar runs from the F into the W.
BAR = "M0 0H166L161 22H0Z"            # top bar, tapers into the W's first stroke
F = "M0 0H22V100H0Z M0 42H58V62H0Z"   # stem + middle arm
T = "M78 0H100V100H78Z"               # stem (its crossbar is the shared bar)
W = "M144 0H166L182 66L196 22H212L226 66L242 0H264L238 100H216L204 58L192 100H170Z"
MARK_W, MARK_H = 264, 100

def mark(ft, w, grad_from, uid, single=False):
    if single:
        bar_fill = ft
    else:
        bar_fill = f"url(#g{uid})"
    mid = f'<stop offset="0.5" stop-color="{VIOLET}"/>' if grad_from == INDIGO else ""
    defs = "" if single else (
        f'<defs><linearGradient id="g{uid}" x1="100" x2="144" y1="0" y2="0" gradientUnits="userSpaceOnUse">'
        f'<stop offset="0" stop-color="{grad_from}"/>{mid}'
        f'<stop offset="1" stop-color="{w}"/></linearGradient></defs>')
    # skew about the baseline so letters lean right
    body = (f'<g transform="translate(18 0) skewX({SKEW}) translate(0 0)">'
            f'<path fill="{ft}" d="{F} {T}"/><path fill="{bar_fill}" d="{BAR}"/><path fill="{w}" d="{W}"/></g>')
    return defs, body

def mono_text(text, size, tracking=0.0):
    f = TTFont(MONO); gs = f.getGlyphSet(); cmap = f.getBestCmap(); s = size / f["head"].unitsPerEm
    x = 0; out = []; bb = [1e9, 1e9, -1e9, -1e9]
    for ch in text:
        g = gs[cmap[ord(ch)]]
        pen = SVGPathPen(gs); g.draw(TransformPen(pen, (s, 0, 0, -s, x, 0)))
        bp = BoundsPen(gs); g.draw(TransformPen(bp, (s, 0, 0, -s, x, 0)))
        if bp.bounds:
            b = bp.bounds; bb = [min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3])]
        out.append((ch, pen.getCommands()))
        x += g.width * s + tracking * size
    return out, bb, x

def tagline(variant, tag, w):
    if variant == "plain":
        text, colors = "For The Wynne", None
    elif variant == "prompt":
        text, colors = "> For The Wynne_", None
    else:  # wynne pink
        text, colors = "For The Wynne", None
    glyphs, bb, adv = mono_text(text, 17)
    paths = []
    for i, (ch, d) in enumerate(glyphs):
        c = tag
        if variant == "prompt" and ch in ">_" and i in (0, len(text) - 1): c = w
        if variant == "pink" and i >= 8: c = w
        cls = ' class="cursor"' if (variant == "prompt" and ch == "_" and i == len(text) - 1) else ""
        if d: paths.append(f'<path{cls} fill="{c}" d="{d}"/>')
    return paths, bb

BLINK = ("<style>.cursor{animation:ftw-blink 1.06s steps(1,end) infinite}"
         "@keyframes ftw-blink{50%{opacity:0}}"
         "@media (prefers-reduced-motion:reduce){.cursor{animation:none}}</style>")

def lockup(name, ft, w, tag, grad_from, variant, uid, single=False):
    defs, body = mark(ft, w, grad_from, uid, single)
    paths, bb = tagline(variant, tag, w)
    tw = bb[2] - bb[0]
    pad = 24; gap = 20
    Wd = MARK_W + 18 + pad * 2  # skew offset
    tx = pad + (MARK_W + 18 - tw) / 2 - bb[0]
    ty = pad + MARK_H + gap - bb[1]
    H = ty + bb[3] + pad
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {Wd:.0f} {H:.0f}" role="img" aria-label="For The Wynne">'
           f'<title>For The Wynne</title>{BLINK}{defs}<g transform="translate({pad} {pad})">{body}</g>'
           f'<g transform="translate({tx:.2f} {ty:.2f})">{"".join(paths)}</g></svg>\n')
    open(os.path.join(OUT, name), "w", encoding="utf-8").write(svg)

def icon(name, ft, w, grad_from, bg, uid, box=512, fill=0.80):
    defs, body = mark(ft, w, grad_from, uid)
    k = box * fill / (MARK_W + 18)
    dx = (box - (MARK_W + 18) * k) / 2; dy = (box - MARK_H * k) / 2
    bgr = f'<rect width="{box}" height="{box}" rx="{0 if uid == 'sq' else round(box*0.22)}" fill="{bg}"/>' if bg else ""
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {box} {box}" role="img" aria-label="FTW"><title>FTW</title>'
           f'{defs}{bgr}<g transform="translate({dx:.2f} {dy:.2f}) scale({k:.4f})">{body}</g></svg>\n')
    open(os.path.join(OUT, name), "w", encoding="utf-8").write(svg)

os.makedirs(OUT, exist_ok=True)
lockup("logo.svg", INDIGO, PINK, INK, INDIGO, "prompt", "l")
lockup("logo-dark.svg", INDIGO_L, PINK, INK_L, INDIGO_L, "prompt", "d")
lockup("logo-white.svg", "#FFFFFF", "#FFFFFF", "#FFFFFF", None, "prompt", "w", single=True)
lockup("logo-ink.svg", INK, INK, INK, None, "prompt", "i", single=True)
icon("ftw-icon.svg", INDIGO_L, PINK, INDIGO_L, CHAR, "ic")
icon("ftw-icon-light.svg", INDIGO, PINK, INDIGO, CLOUD, "il")
icon("ftw.svg", INDIGO, PINK, INDIGO, None, "m", fill=0.94)
print("done")
icon("ftw-dark.svg", INDIGO_L, PINK, INDIGO_L, None, "md", fill=0.94)
icon("ftw-icon-square.svg", INDIGO_L, PINK, INDIGO_L, CHAR, "sq")  # full-bleed for Apple/Android masks

# Tight-cropped monograms for headers (no square padding)
def tight(name, ft, w, grad_from, uid):
    defs, body = mark(ft, w, grad_from, uid)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {MARK_W + 18} {MARK_H}" role="img" aria-label="FTW"><title>FTW</title>'
           f'{defs}{body}</svg>\n')
    open(os.path.join(OUT, name), "w", encoding="utf-8").write(svg)
tight("ftw-tight.svg", INDIGO, PINK, INDIGO, "t")
tight("ftw-tight-dark.svg", INDIGO_L, PINK, INDIGO_L, "td")
# Maskable (Android adaptive) icon: full-bleed, letters inside the 80% safe circle
icon("ftw-icon-maskable.svg", INDIGO_L, PINK, INDIGO_L, CHAR, "sq", fill=0.60)
