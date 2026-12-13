"""
Chat theme picture wallpapers (founder 2026-12-13: realistic ones like WhatsApp's photo themes).
Made here from maths (smooth noise, light and shading), so they are our own and free to use:
silk folds, ocean with sky, clouds, petal bokeh, dark fabric. 720x1280 portrait webp + a small
thumbnail for the picker.
Run: python scripts/make-chat-wallpapers.py   (writes public/chat/)
"""
import os

import numpy as np
from PIL import Image, ImageFilter

OUT = "public/chat"
os.makedirs(OUT, exist_ok=True)
W, H = 720, 1280
rng = np.random.default_rng(13)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
X, Y = xx / W, yy / H


def noise(scale, octaves=4, seed=0):
    """Smooth value noise in [0, 1] (bilinear upsampled random grids)."""
    r = np.random.default_rng(seed)
    out = np.zeros((H, W), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        gw, gh = max(2, int(scale * 2**o * W / H)), max(2, int(scale * 2**o))
        grid = Image.fromarray((r.random((gh, gw)) * 255).astype(np.uint8))
        out += amp * np.asarray(grid.resize((W, H), Image.BICUBIC), np.float32) / 255
        tot += amp
        amp *= 0.5
    return out / tot


def mix(a, b, t):
    t = np.clip(t, 0, 1)[..., None]
    return a * (1 - t) + b * t


def save(name, rgb, blur=0):
    im = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8))
    if blur:
        im = im.filter(ImageFilter.GaussianBlur(blur))
    # a touch of film grain so it reads as a photo, not a gradient
    g = (rng.normal(0, 3.2, (H, W, 1))).astype(np.float32)
    im = Image.fromarray(np.clip(np.asarray(im, np.float32) + g, 0, 255).astype(np.uint8))
    im.save(f"{OUT}/{name}.webp", "WEBP", quality=72, method=6)
    im.resize((180, 320), Image.LANCZOS).save(f"{OUT}/{name}-thumb.webp", "WEBP", quality=70)


def silk(name, c1, c2, c3, seed):
    """Folded satin: warped sine folds with highlights."""
    n = noise(2.2, 3, seed)
    warp = noise(1.4, 2, seed + 1)
    f = np.sin((X * 3.2 + Y * 2.1 + warp * 2.6 + n * 1.4) * np.pi * 1.6)
    light = (f + 1) / 2
    spec = (np.clip(f, 0.7, 1) - 0.7) / 0.3
    rgb = mix(np.array(c1, np.float32), np.array(c2, np.float32), light)
    rgb = mix(rgb, np.array(c3, np.float32), noise(1.2, 2, seed + 2) * 0.55)
    rgb = mix(rgb, np.array(c2, np.float32) * 0.6 + 255 * 0.4, spec**2 * 0.45)
    save(name, rgb, blur=5)


def ocean(name):
    """Sea with a soft sky and horizon, gentle waves and a beach line."""
    horizon = 0.46
    sky = mix(np.array([196, 222, 240], np.float32), np.array([238, 236, 230], np.float32), Y / horizon)
    clouds = noise(3, 4, 5)
    sky = mix(sky, np.array([250, 250, 252], np.float32), np.clip((clouds - 0.52) * 3, 0, 1) * (Y < horizon))
    d = np.clip((Y - horizon) / (1 - horizon), 0, 1)
    sea = mix(np.array([62, 160, 170], np.float32), np.array([20, 96, 128], np.float32), d)
    waves = np.sin((Y - horizon) * 260 / (0.15 + d) + noise(6, 3, 6) * 6) * (0.05 + d * 0.12)
    sea += waves[..., None] * 255 * 0.25
    sand = Y > 0.86 + noise(3, 2, 7) * 0.04
    sea = mix(sea, np.array([226, 206, 176], np.float32), sand.astype(np.float32))
    rgb = np.where((Y < horizon)[..., None], sky, sea)
    save(name, rgb, blur=1.4)


def clouds(name):
    sky = mix(np.array([112, 160, 214], np.float32), np.array([190, 214, 236], np.float32), Y)
    c = noise(2.4, 5, 11)
    c = np.clip((c - 0.42) * 3.4, 0, 1) * np.clip(1.2 - Y * 0.6, 0, 1)
    shade = noise(2.4, 3, 12)
    cloud = mix(np.array([255, 255, 255], np.float32), np.array([190, 198, 214], np.float32), shade * 0.8)
    save(name, mix(sky, cloud, c), blur=1.2)


def bokeh(name, base_top, base_bot, dots, seed):
    rgb = mix(np.array(base_top, np.float32), np.array(base_bot, np.float32), Y)
    r = np.random.default_rng(seed)
    for _ in range(46):
        cx, cy = r.random() * W, r.random() * H
        rad = r.uniform(30, 120)
        col = np.array(dots[r.integers(len(dots))], np.float32)
        m = np.clip(1 - np.hypot(xx - cx, yy - cy) / rad, 0, 1) ** 0.6 * r.uniform(0.25, 0.6)
        rgb = mix(rgb, col, m)
    save(name, rgb, blur=6)


if __name__ == "__main__":
    silk("lavender-silk", (150, 120, 210), (238, 222, 252), (214, 160, 222), 1)
    silk("peach-silk", (236, 150, 80), (255, 226, 176), (246, 182, 120), 2)
    silk("charcoal-silk", (24, 24, 28), (92, 92, 100), (48, 48, 56), 3)
    silk("night-wave", (4, 4, 8), (52, 52, 60), (14, 14, 22), 4)
    silk("mint-silk", (120, 196, 170), (226, 248, 238), (160, 214, 200), 5)
    ocean("ocean")
    clouds("sky")
    bokeh("petals", (250, 214, 222), (236, 168, 186), [(255, 240, 244), (246, 150, 176), (255, 210, 220)], 21)
    bokeh("sunset", (255, 196, 140), (196, 96, 140), [(255, 236, 190), (255, 160, 120), (240, 120, 160)], 22)
    print(sorted(f for f in os.listdir(OUT)))
