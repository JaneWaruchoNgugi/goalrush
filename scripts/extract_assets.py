#!/usr/bin/env python3
"""Slice the supplied GoalRush artwork into game-ready assets.

Inputs (design-assets/):
  worlds-sheet.png          Stadium / Sky / Space artwork board (RGB, 1536x1024)
  football-crash-sheet.png  Flaming football + crash sprite sheet (RGBA, 4x4 grid of 384x256)

Outputs (src/assets/):
  football/football-sheet.webp   the sprite sheet, re-encoded (frames unchanged)
  football/ball.webp             the ball alone, circular cut-out used for spinning
  backgrounds/*.webp             backdrop panels and keyed layers (clouds, crowd, planets)
  backgrounds/thumb-*.webp       theme selector thumbnails

Run:  python3 scripts/extract_assets.py      (needs Pillow + numpy)
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "design-assets"
OUT = ROOT / "src" / "assets"
(OUT / "football").mkdir(parents=True, exist_ok=True)
(OUT / "backgrounds").mkdir(parents=True, exist_ok=True)


def smoothstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save_rgba(rgb, alpha, path, quality=88):
    rgba = np.dstack([np.clip(rgb, 0, 255).astype(np.uint8), (np.clip(alpha, 0, 1) * 255).astype(np.uint8)])
    Image.fromarray(rgba, "RGBA").save(path, "WEBP", quality=quality, method=4)


def edge_fade(alpha, left=0.0, right=0.0, top=0.0, bottom=0.0):
    h, w = alpha.shape
    xs = np.linspace(0, 1, w)[None, :]
    ys = np.linspace(0, 1, h)[:, None]
    f = np.ones_like(alpha)
    if left:
        f = f * smoothstep(xs, 0, left)
    if right:
        f = f * smoothstep(1 - xs, 0, right)
    if top:
        f = f * smoothstep(ys, 0, top)
    if bottom:
        f = f * smoothstep(1 - ys, 0, bottom)
    return alpha * f


# ---------------------------------------------------------------- football
sheet = Image.open(SRC / "football-crash-sheet.png").convert("RGBA")
assert sheet.size == (1536, 1024), sheet.size
sheet.save(OUT / "football" / "football-sheet.webp", "WEBP", quality=90, method=4)

arr = np.asarray(sheet).astype(float)
cx, cy, r = 311, 106, 66  # ball centre/radius inside frame 0 (measured from the black outline)
frame0 = arr[0:256, 0:384]
yy, xx = np.mgrid[0:256, 0:384]
dist = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2)
alpha = np.clip(r - dist + 0.5, 0, 1) * frame0[..., 3] / 255
rgb = frame0[..., :3].copy()
# remove the orange flame glow that bleeds onto the ball's left rim
orange = (rgb[..., 0] > rgb[..., 1] * 1.3) & (rgb[..., 0] > rgb[..., 2] * 1.5)
lum = rgb.mean(axis=2, keepdims=True)
rgb = np.where(orange[..., None], np.repeat(lum * 0.9, 3, axis=2), rgb)
pad = 2
sl = (slice(cy - r - pad, cy + r + pad + 1), slice(cx - r - pad, cx + r + pad + 1))
save_rgba(rgb[sl], alpha[sl], OUT / "football" / "ball.webp", quality=92)

# flame-only flight frames: the ball is removed so the spinning ball can be
# drawn underneath and the fire licks over its back edge
FLIGHT_CENTRES = [(311, 106), (314, 102), (309, 106), (304, 102), (307, 104)]
strip = np.zeros((256, 384 * len(FLIGHT_CENTRES), 4))
for i, (fx, fy) in enumerate(FLIGHT_CENTRES):
    r_, c_ = divmod(i, 4)
    f = arr[r_ * 256:(r_ + 1) * 256, c_ * 384:(c_ + 1) * 384].copy()
    d = np.sqrt((xx - fx) ** 2 + (yy - fy) ** 2)
    red, green, blue = f[..., 0], f[..., 1], f[..., 2]
    flame = smoothstep(red - np.maximum(green * 1.2, blue * 1.5), 0, 60) * smoothstep(red, 110, 170)
    keep = np.maximum(smoothstep(d, r - 4, r + 1), flame * 0.9)
    f[..., 3] *= keep
    strip[:, i * 384:(i + 1) * 384] = f
save_rgba(strip[..., :3], strip[..., 3] / 255, OUT / "football" / "flames.webp", quality=90)

# ---------------------------------------------------------------- worlds
worlds = Image.open(SRC / "worlds-sheet.png").convert("RGB")
assert worlds.size == (1536, 1024), worlds.size
W = np.asarray(worlds).astype(float)


def crop(box):
    x0, y0, x1, y1 = box
    return W[y0:y1, x0:x1]


OPAQUE = {
    "stadium": (12, 12, 553, 358),
    "sky": (12, 389, 560, 651),
    "space": (12, 681, 558, 1005),
    "nebula": (576, 681, 973, 806),
    "galaxy": (1274, 904, 1524, 1005),
}
for name, box in OPAQUE.items():
    Image.fromarray(crop(box).astype(np.uint8)).save(OUT / "backgrounds" / f"{name}.webp", "WEBP", quality=88, method=4)

# theme thumbnails
for name, box in {"stadium": OPAQUE["stadium"], "sky": OPAQUE["sky"], "space": OPAQUE["space"]}.items():
    im = Image.fromarray(crop(box).astype(np.uint8))
    im.thumbnail((160, 100))
    im.save(OUT / "backgrounds" / f"thumb-{name}.webp", "WEBP", quality=85)

# clouds keyed out of the blue sky strips
CLOUDS = {
    "cloud-a": (576, 389, 858, 488),
    "cloud-b": (576, 503, 858, 580),
    "cloud-c": (872, 389, 1180, 488),
    "cloud-d": (872, 503, 1180, 580),
}
for name, box in CLOUDS.items():
    c = crop(box)
    a = smoothstep(c[..., 0], 95, 215)
    a = edge_fade(a, left=0.12, right=0.12, top=0.05, bottom=0.3)
    col = c * 0.6 + np.array([235, 242, 255]) * 0.4
    save_rgba(col, a, OUT / "backgrounds" / f"{name}.webp")

# supporter silhouettes keyed out of the bright sky
for name, box in {"crowd-a": (569, 269, 879, 358), "crowd-b": (893, 269, 1084, 358)}.items():
    c = crop(box)
    a = smoothstep(c[..., 2], 175, 110)
    col = np.minimum(c, np.array([30, 40, 90])) * 0.6
    save_rgba(col, a, OUT / "backgrounds" / f"{name}.webp")

# planets cut from the planets panel with circular masks
px0, py0 = 1238, 681
P = crop((px0, py0, 1524, 890))
H, Wd = P.shape[:2]
yy, xx = np.mgrid[0:H, 0:Wd]
PLANETS = {"jupiter": (54, 63.5, 46.5), "mars": (255.5, 81, 30.5), "earth": (119.5, 164.5, 37.5), "moon": (196.5, 121.5, 15.5)}
for name, (pcx, pcy, pr) in PLANETS.items():
    d = np.sqrt((xx - pcx) ** 2 + (yy - pcy) ** 2)
    a = np.clip(pr - d + 0.5, 0, 1)
    x0, y0 = max(int(pcx - pr - 2), 0), max(int(pcy - pr - 2), 0)
    x1, y1 = int(pcx + pr + 3), int(pcy + pr + 3)
    save_rgba(P[y0:y1, x0:x1], a[y0:y1, x0:x1], OUT / "backgrounds" / f"planet-{name}.webp", quality=92)

print("assets written to", OUT)
