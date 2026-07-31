"""Regenerate every app icon from brand/logo-source.png.

Run from the repo root:  python3 brand/generate-icons.py

The source is the real Expenger logo with a transparent background. PWA icons
must be opaque, so everything here composites onto the brand navy.
"""
from PIL import Image

SRC = 'brand/logo-source.png'
NAVY = (13, 27, 46, 255)  # accent-deep #0d1b2e
SS = 4                    # supersample, then downsample for clean edges

logo = Image.open(SRC).convert('RGBA')


def fit(canvas_px, scale):
    """Logo scaled to `scale` of the canvas, centred, aspect preserved."""
    target = int(canvas_px * scale)
    w, h = logo.size
    ratio = min(target / w, target / h)
    im = logo.resize((max(1, int(w * ratio)), max(1, int(h * ratio))), Image.LANCZOS)
    layer = Image.new('RGBA', (canvas_px, canvas_px), (0, 0, 0, 0))
    layer.paste(im, ((canvas_px - im.size[0]) // 2, (canvas_px - im.size[1]) // 2), im)
    return layer


def icon(size, scale, radius_ratio=None):
    big = size * SS
    if radius_ratio is None:
        base = Image.new('RGBA', (big, big), NAVY)          # full bleed
    else:
        base = Image.new('RGBA', (big, big), (0, 0, 0, 0))   # rounded tile
        from PIL import ImageDraw
        ImageDraw.Draw(base).rounded_rectangle(
            [0, 0, big - 1, big - 1], radius=radius_ratio * big, fill=NAVY)
    base.alpha_composite(fit(big, scale))
    return base.resize((size, size), Image.LANCZOS)


def save(im, path):
    """Palette-quantize before writing. This artwork is a 3D render, which
    full-colour PNG stores terribly — the 512 icon was 219KB and drops to
    30KB quantized, with no visible difference at any size it's displayed."""
    im.quantize(colors=256, method=Image.FASTOCTREE,
                dither=Image.FLOYDSTEINBERG).save(path, optimize=True)


# Rounded tiles for contexts that don't apply their own mask.
save(icon(192, 0.74, radius_ratio=112 / 512), 'public/icon-192.png')
save(icon(512, 0.74, radius_ratio=112 / 512), 'public/icon-512.png')
# Maskable: full bleed, logo held inside the ~80% safe zone so Android's
# shape mask can crop the edges without ever clipping the artwork.
save(icon(512, 0.58), 'public/icon-maskable-512.png')
# iOS applies its own squircle, so ship this full bleed too.
save(icon(180, 0.72), 'public/apple-touch-icon.png')
# Small favicon — detail is lost this small regardless, so scale up a little.
save(icon(48, 0.82, radius_ratio=10 / 48), 'public/favicon.png')

# Web-optimised logo for in-app use (largest render is ~120px, so 320px
# covers 2x retina). The full-res source stays out of public/ — shipping it
# cost 416KB of precache for pixels nothing displays.
w, h = logo.size
save(logo.resize((320, max(1, int(320 * h / w))), Image.LANCZOS), 'public/logo.png')
print('icons + UI logo written')
