"""Regenerate every app icon: the Wallet E logo, once per colour theme.

Run from the repo root:  python3 brand/generate-icons.py

In the app the logo is an SVG coloured by the active theme (src/components/
Logo.tsx). These PNGs are what the OS shows on the home screen and in the tab:
one set per theme under public/icons/<palette>/, in that theme's light colours
read from src/index.css. index.html links the set for the saved theme.
Shapes are in the same 100-unit grid as Logo.tsx; keep the two in step.
"""
import os
import re
from PIL import Image, ImageDraw

PALETTES = ['evergreen', 'navy', 'graphite', 'ledger']  # src/lib/palettes.ts
SS = 4  # supersample, then downsample for clean edges
CSS = open('src/index.css').read()


def colours(palette):
    block = re.search(r'\[data-palette="%s"\]\[data-theme="light"\]\s*\{([^}]*)\}' % palette, CSS).group(1)
    def var(name):
        r, g, b = re.search(r'--%s:\s*(\d+) (\d+) (\d+);' % name, block).groups()
        return (int(r), int(g), int(b), 255)
    return {name: var(name) for name in ('accent', 'steel', 'on-accent', 'highlight')}


def mark(c):
    """(shape, colour, x, y, w, h, radius) in Logo.tsx's 100x100 grid."""
    return [
        ('rect', c['steel'], 26, 19, 44, 18, 5),
        ('rect', c['on-accent'], 16, 29, 66, 50, 10),
        ('rect', c['accent'], 27, 40, 6, 28, 2),
        ('rect', c['accent'], 27, 40, 22, 6, 2),
        ('rect', c['accent'], 27, 51, 17, 6, 2),
        ('rect', c['accent'], 27, 62, 22, 6, 2),
        ('rect', c['highlight'], 58, 43, 30, 22, 11),
        ('circle', c['accent'], 70, 54, 4, 4, 0),
    ]


def icon(c, size, scale=1.0, rounded=True):
    """The tile fills the canvas (rounded, or full bleed for OS-masked icons);
    `scale` shrinks the wallet about the centre to keep it in a safe zone."""
    big = size * SS
    im = Image.new('RGBA', (big, big), (0, 0, 0, 0) if rounded else c['accent'])
    draw = ImageDraw.Draw(im)
    if rounded:
        draw.rounded_rectangle([0, 0, big - 1, big - 1], radius=0.22 * big, fill=c['accent'])
    u = big / 100 * scale
    at = lambda v: big / 2 + (v - 50) * u
    for kind, colour, x, y, w, h, r in mark(c):
        if kind == 'circle':
            draw.ellipse([at(x - w), at(y - h), at(x + w), at(y + h)], fill=colour)
        else:
            draw.rounded_rectangle([at(x), at(y), at(x + w), at(y + h)], radius=r * u, fill=colour)
    return im.resize((size, size), Image.LANCZOS)


for palette in PALETTES:
    c = colours(palette)
    out = f'public/icons/{palette}'
    os.makedirs(out, exist_ok=True)
    icon(c, 192).save(f'{out}/icon-192.png', optimize=True)
    icon(c, 512).save(f'{out}/icon-512.png', optimize=True)
    # Maskable: full bleed, the wallet held inside the ~80% safe zone so
    # Android's shape mask can crop the edges without clipping it.
    icon(c, 512, 0.8, rounded=False).save(f'{out}/icon-maskable-512.png', optimize=True)
    # iOS applies its own squircle, so ship this full bleed too.
    icon(c, 180, 0.92, rounded=False).save(f'{out}/apple-touch-icon.png', optimize=True)
    icon(c, 48).save(f'{out}/favicon.png', optimize=True)
print('icons written for', ', '.join(PALETTES))
