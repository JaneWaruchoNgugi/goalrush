#!/usr/bin/env python3
"""Build the fireball sprite sheet: the football from football-crash-sheet.png
composited with the green flame from green-flame-sheet.png, one image per frame.

Each of the 16 frames has the flame's head anchored on the ball centre, the ball
rotated a further 22.5 degrees (one full spin per loop), and the flame's inner
glow wrapped over the ball's back edge so ball and fire read as one object.

Output: design-assets/fireball-sheet.png and src/assets/football/fireball-sheet.webp
(4x4 grid of 600x190 frames, ball centre at (530, 95), ball radius 50).
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "design-assets"
FW, FH = 600, 190
CX, CY, R = 530, 95, 50
GW, GH = 543, 181
# flame head anchors (x, y) inside each green flame frame
ANCHORS = [(438, 88.3), (440, 81.6), (440, 84.1), (450, 85.6), (468, 82.6), (472, 82.9), (478, 81.1), (482, 85.8),
           (491, 82.0), (498, 81.8), (494, 82.3), (506, 76.7), (516, 79.8), (512, 80.2), (509, 84.7), (503, 87.3)]

flames = Image.open(SRC / "green-flame-sheet.png").convert("RGBA")
crash = Image.open(SRC / "football-crash-sheet.png").convert("RGBA")

# cut the ball out of frame 0 of the football sheet (centre 311,106, radius 66)
f0 = np.asarray(crash.crop((0, 0, 384, 256))).astype(float)
yy, xx = np.mgrid[0:256, 0:384]
d = np.sqrt((xx - 311) ** 2 + (yy - 106) ** 2)
rgb = f0[..., :3].copy()
orange = (rgb[..., 0] > rgb[..., 1] * 1.3) & (rgb[..., 0] > rgb[..., 2] * 1.5)
lum = rgb.mean(axis=2, keepdims=True)
rgb = np.where(orange[..., None], np.repeat(lum * 0.9, 3, axis=2), rgb)
alpha = np.clip(66 - d + 0.5, 0, 1) * f0[..., 3]
ball = Image.fromarray(np.dstack([rgb, alpha]).astype(np.uint8)[106 - 68:106 + 69, 311 - 68:311 + 69], "RGBA")
ball_size = int(round(2 * R * 69 / 66))
ball = ball.resize((ball_size, ball_size), Image.LANCZOS)

fy, fx = np.mgrid[0:FH, 0:FW]
dist = np.sqrt((fx - CX) ** 2 + (fy - CY) ** 2)
inside = dist < R
# how far towards the back (left) of the ball a pixel is: 1 at the back rim, 0 at the centre line
backness = np.clip((CX - fx) / R, 0, 1)

sheet = Image.new("RGBA", (FW * 4, FH * 4), (0, 0, 0, 0))
for i in range(16):
    gx, gy = (i % 4) * GW, (i // 4) * GH
    flame = flames.crop((gx, gy, gx + GW, gy + GH))
    ax, ay = ANCHORS[i]
    layer = Image.new("RGBA", (FW, FH), (0, 0, 0, 0))
    layer.alpha_composite(flame, (int(round(CX - ax)), int(round(CY - ay))))

    frame = layer.copy()
    spun = ball.rotate(-22.5 * i, resample=Image.BICUBIC)
    frame.alpha_composite(spun, (CX - ball_size // 2, CY - ball_size // 2))

    # wrap the fire over the back of the ball
    lay = np.asarray(layer).astype(float)
    wrap = lay.copy()
    wrap[..., 3] *= np.where(inside, np.clip(backness * 1.4 - 0.1, 0, 1) ** 1.5 * 0.85, 0)
    frame.alpha_composite(Image.fromarray(wrap.astype(np.uint8), "RGBA"))

    # green rim light on the back edge
    fr = np.asarray(frame).astype(float)
    rim = np.clip((dist - (R - 10)) / 10, 0, 1) * inside * backness
    glow = np.array([120, 255, 90])
    fr[..., :3] = fr[..., :3] * (1 - rim[..., None] * 0.6) + glow * rim[..., None] * 0.6
    frame = Image.fromarray(np.clip(fr, 0, 255).astype(np.uint8), "RGBA")

    sheet.alpha_composite(frame, ((i % 4) * FW, (i // 4) * FH))

sheet.save(SRC / "fireball-sheet.png")
sheet.save(ROOT / "src" / "assets" / "football" / "fireball-sheet.webp", "WEBP", quality=88, method=4)
print("fireball sheet written", sheet.size)
