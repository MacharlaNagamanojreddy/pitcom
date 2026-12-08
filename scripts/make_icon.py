"""Draw the Pitcom app icon as a 1024px PNG. Same shapes as assets/pitcom-icon.svg."""
import math
import sys

from PIL import Image, ImageDraw, ImageFilter

S = 3                      # supersample
W = 1024 * S
TILE = (100 * S, 924 * S)  # Apple's icon grid leaves a margin for the shadow


def main(out):
    a, b = TILE
    side = b - a
    unit = side / 64

    shape = Image.new("L", (W, W), 0)
    ImageDraw.Draw(shape).rounded_rectangle([a, a, b, b], radius=int(side * 0.225), fill=255)
    img = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    img.paste((0, 0, 0, 120), (0, 14 * S), shape)
    img = img.filter(ImageFilter.GaussianBlur(14 * S))
    ramp = Image.new("RGBA", (1, 64))
    for y in range(64):
        t = y / 63
        ramp.putpixel((0, y), tuple(round(p + (q - p) * t) for p, q in zip((0x26, 0x26, 0x2E), (9, 9, 12))) + (255,))
    tile = Image.new("RGBA", (W, W))
    tile.paste(ramp.resize((side, side), Image.BILINEAR), (a, a))
    img.paste(tile, (0, 0), shape)

    skew = math.tan(math.radians(-7))

    def pt(x, y):      # logo units to pixels: lean, then shrink about the centre
        x = x + 0.6 + skew * y
        return (a + ((x - 31) * 0.95 + 32) * unit, a + ((y - 32) * 0.95 + 32) * unit)

    def arc(cx, cy, r, frm, to, n=120):
        return [(cx + r * math.cos(math.radians(frm + (to - frm) * i / n)), cy + r * math.sin(math.radians(frm + (to - frm) * i / n)))
                for i in range(n + 1)]

    d = ImageDraw.Draw(img)
    p = [(15.5, 53)] + arc(20, 15, 4.5, 180, 270) + arc(37, 28, 17.5, -90, 90) + arc(37, 28, 8.5, 90, -90) + [(24.5, 19.5), (24.5, 53)]
    d.polygon([pt(*q) for q in p], fill="#ffffff")
    x, y = pt(31.2, 41)
    r = 4.3 * 0.95 * unit
    d.ellipse([x - r, y - r, x + r, y + r], fill="#ff2a1c")
    img.resize((1024, 1024), Image.LANCZOS).save(out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "icon.png")
