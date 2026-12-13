"""
Login hero assets (founder 2026-12-13): realistic Indian coins and notes that fall INTO the jar.

1. jar-*.webp: the jar cut out of the hero photo itself (same pixels, same size as the photo,
   transparent elsewhere). It sits on top of the falling money, so a coin drops in through the
   mouth, is seen dimly through the empty glass and disappears into the coin pile. Because it is
   the photo's own jar at the same spot, there is never a second jar.
2. coin-*.png / note-*.png: coins (1, 2, 5, 10, 20 rupees: steel, brass, bimetallic, 12-sided)
   and notes (100, 200, 500 in their colours) drawn here. The notes are a look-alike in colour
   and value only (no RBI text, portrait or security marks), so they are not copies of real notes.

Run: python scripts/make-hero-money.py   (writes public/hero/)
"""
import math
import os

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = "public/hero"
os.makedirs(OUT, exist_ok=True)
FONT = "C:/Windows/Fonts/segoeuib.ttf"  # has the rupee sign


# ---------------------------------------------------------------- jar front layer
def jar_layer(src, out, neck, body, pile_top, glass_alpha=0.5):
    """neck/body = (x0, y0, x1, y1) in photo pixels; pile_top = y where the coin pile starts."""
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    mask = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(mask)
    g = int(255 * glass_alpha)
    nx0, ny0, nx1, ny1 = neck
    bx0, by0, bx1, by1 = body
    r = int((bx1 - bx0) * 0.16)
    # empty glass: neck + body, partly see-through
    d.rounded_rectangle((nx0, ny0, nx1, ny1 + r), radius=int((nx1 - nx0) * 0.06), fill=g)
    d.rounded_rectangle((bx0, by0, bx1, by1), radius=r, fill=g)
    # the coin pile: solid, so a coin that reaches it is "in"
    d.rounded_rectangle((bx0, pile_top, bx1, by1), radius=r, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(2.2))
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    layer.paste(im, (0, 0), mask)
    layer.save(out, "WEBP", quality=88, method=6)


# ---------------------------------------------------------------- coins
def radial(size, stops, center=(0.38, 0.32)):
    """Radial gradient disc image (RGBA) from colour stops [(t, (r,g,b)), ...]."""
    im = Image.new("RGBA", (size, size))
    px = im.load()
    cx, cy = center[0] * size, center[1] * size
    maxd = size * 0.85
    for y in range(size):
        for x in range(size):
            t = min(1.0, math.hypot(x - cx, y - cy) / maxd)
            for i in range(len(stops) - 1):
                t0, c0 = stops[i]
                t1, c1 = stops[i + 1]
                if t <= t1:
                    k = (t - t0) / max(1e-6, t1 - t0)
                    px[x, y] = tuple(int(c0[j] + (c1[j] - c0[j]) * k) for j in range(3)) + (255,)
                    break
            else:
                px[x, y] = stops[-1][1] + (255,)
    return im


STEEL = [(0, (250, 252, 255)), (0.35, (205, 210, 218)), (0.7, (150, 156, 166)), (1, (96, 102, 112))]
BRASS = [(0, (255, 246, 196)), (0.3, (238, 200, 108)), (0.68, (196, 146, 52)), (1, (122, 84, 20))]


def polygon(cx, cy, r, n, rot=0):
    return [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n)) for i in range(n)]


def coin(value, outer, inner=None, sides=0, size=128):
    tone = (inner or outer)[2][1]  # the metal's mid-dark tone for the raised letters
    S = size * 4  # draw big, shrink for smooth edges
    c = S / 2
    R = S * 0.47
    shape = Image.new("L", (S, S), 0)
    sd = ImageDraw.Draw(shape)
    if sides:
        sd.polygon(polygon(c, c, R, sides, -math.pi / 2), fill=255)
    else:
        sd.ellipse((c - R, c - R, c + R, c + R), fill=255)
    face = radial(S, outer)
    if inner:  # bimetallic centre
        ri = R * 0.66
        cm = Image.new("L", (S, S), 0)
        ImageDraw.Draw(cm).ellipse((c - ri, c - ri, c + ri, c + ri), fill=255)
        face.paste(radial(S, inner), (0, 0), cm)
    d = ImageDraw.Draw(face)
    # raised rim + inner ring line
    rim = R * 0.93
    d.ellipse((c - rim, c - rim, c + rim, c + rim), outline=(255, 255, 255, 120), width=int(S * 0.012))
    d.ellipse((c - rim + S * 0.012, c - rim + S * 0.012, c + rim + S * 0.012, c + rim + S * 0.012), outline=(0, 0, 0, 60), width=int(S * 0.01))
    # embossed rupee + value: dark shadow, light highlight, then the metal tone
    f1 = ImageFont.truetype(FONT, int(S * 0.2))
    f2 = ImageFont.truetype(FONT, int(S * (0.34 if len(value) == 1 else 0.28)))
    for dx, dy, col in ((S * 0.009, S * 0.011, (0, 0, 0, 110)), (-S * 0.007, -S * 0.008, (255, 255, 255, 170)), (0, 0, tuple(tone) + (255,))):
        d.text((c + dx, c - S * 0.15 + dy), "₹", font=f1, anchor="mm", fill=col)
        d.text((c + dx, c + S * 0.12 + dy), value, font=f2, anchor="mm", fill=col)
    # soft shine across the face
    shine = Image.new("L", (S, S), 0)
    ImageDraw.Draw(shine).ellipse((c - R * 0.9, c - R * 1.05, c + R * 0.35, c - R * 0.15), fill=70)
    shine = shine.filter(ImageFilter.GaussianBlur(S * 0.05))
    face = Image.composite(Image.new("RGBA", (S, S), (255, 255, 255, 255)), face, shine)
    out = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    out.paste(face, (0, 0), shape)
    # edge shading
    edge = Image.new("L", (S, S), 0)
    ImageDraw.Draw(edge).ellipse((c - R, c - R, c + R, c + R), outline=255, width=int(S * 0.02))
    out = Image.composite(Image.new("RGBA", (S, S), (60, 40, 10, 255)), out, edge.point(lambda v: v // 3)).copy()
    out.putalpha(shape)
    return out.resize((size, size), Image.LANCZOS)


# ---------------------------------------------------------------- notes
def note(value, base, dark, w=300, h=136):
    S = 3
    W, H = w * S, h * S
    im = Image.new("RGBA", (W, H), base + (255,))
    d = ImageDraw.Draw(im)
    # paper tone gradient + fine wavy lines (guilloche feel)
    for y in range(H):
        k = y / H
        col = tuple(int(base[i] * (1.04 - 0.1 * k)) for i in range(3))
        d.line((0, y, W, y), fill=tuple(min(255, v) for v in col) + (255,))
    for j in range(14):
        pts = [(x, H * 0.18 + j * H * 0.05 + math.sin(x / (W * 0.05) + j) * H * 0.03) for x in range(0, W, 6)]
        d.line(pts, fill=dark + (46,), width=2)
    # frame, watermark window, number panels
    d.rounded_rectangle((W * 0.02, H * 0.05, W * 0.98, H * 0.95), radius=H * 0.06, outline=dark + (150,), width=S * 2)
    d.ellipse((W * 0.06, H * 0.2, W * 0.28, H * 0.8), fill=tuple(min(255, v + 30) for v in base) + (255,), outline=dark + (90,), width=S)
    big = ImageFont.truetype(FONT, int(H * 0.36))
    small = ImageFont.truetype(FONT, int(H * 0.16))
    d.text((W * 0.62, H * 0.52), "₹" + value, font=big, anchor="mm", fill=dark + (235,))
    d.text((W * 0.9, H * 0.2), value, font=small, anchor="mm", fill=dark + (220,))
    d.text((W * 0.17, H * 0.5), value, font=small, anchor="mm", fill=dark + (120,))
    # security-thread look-alike stripe
    d.rectangle((W * 0.4, 0, W * 0.41, H), fill=(90, 110, 100, 140))
    im = im.resize((w, h), Image.LANCZOS)
    # slight paper curl shading
    shade = Image.linear_gradient("L").rotate(90).resize((w, h)).point(lambda v: int(v * 0.18))
    im = Image.composite(Image.new("RGBA", (w, h), (0, 0, 0, 255)), im, shade)
    return im


if __name__ == "__main__":
    # Jar geometry measured on the photos (pixels).
    jar_layer("public/auth-hero.webp", f"{OUT}/jar-wide.webp", neck=(1040, 527, 1183, 562), body=(1029, 560, 1195, 728), pile_top=612)
    jar_layer("public/auth-hero-phone.webp", f"{OUT}/jar-phone.webp", neck=(307, 532, 450, 562), body=(294, 560, 466, 738), pile_top=622)
    coin("1", STEEL).save(f"{OUT}/coin-1.png")
    coin("2", STEEL, sides=0).save(f"{OUT}/coin-2.png")
    coin("5", BRASS).save(f"{OUT}/coin-5.png")
    coin("10", BRASS, inner=STEEL).save(f"{OUT}/coin-10.png")
    coin("20", BRASS, inner=STEEL, sides=12).save(f"{OUT}/coin-20.png")
    note("100", (196, 182, 226), (74, 54, 120)).save(f"{OUT}/note-100.png")
    note("200", (246, 196, 92), (128, 74, 10)).save(f"{OUT}/note-200.png")
    note("500", (190, 196, 180), (66, 74, 62)).save(f"{OUT}/note-500.png")
    print("written", sorted(os.listdir(OUT)))
