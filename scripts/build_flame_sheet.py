"""Generate a seamless, looping flame sprite sheet for the flying football.

The flame points right (towards the ball) and streams left. Each frame is a
temperature field: a teardrop-shaped core eroded by fractal noise that scrolls
down the tail. Every noise octave scrolls a whole number of periods over the
loop, so the last frame flows straight back into the first.

Output: src/assets/football/flame-sheet.webp (4 x 4 grid of FRAME_W x FRAME_H).
The ball centre sits at (HEAD_X, CY) in every frame, with radius BALL_R.

Run: python3 scripts/build_flame_sheet.py [preview.png]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

FRAME_W, FRAME_H = 512, 224
COLS, ROWS = 4, 4
FRAMES = COLS * ROWS
HEAD_X, CY, BALL_R = 400, 112, 48
SS = 2  # supersample for smooth edges

rng = np.random.default_rng(7)


def tile_noise(w, h, cells_x, cells_y, phase):
    """Value noise, periodic in x, sampled with an x offset of `phase` cells."""
    grid = rng.random((cells_y + 2, cells_x))
    xs = (np.arange(w) / w) * cells_x + phase
    ys = (np.arange(h) / h) * cells_y
    x0 = np.floor(xs).astype(int)
    y0 = np.floor(ys).astype(int)
    fx = xs - x0
    fy = ys - y0
    fx = fx * fx * (3 - 2 * fx)
    fy = fy * fy * (3 - 2 * fy)
    x0m = x0 % cells_x
    x1m = (x0 + 1) % cells_x
    g00 = grid[y0][:, x0m]
    g10 = grid[y0][:, x1m]
    g01 = grid[y0 + 1][:, x0m]
    g11 = grid[y0 + 1][:, x1m]
    top = g00 + (g10 - g00) * fx[None, :]
    bot = g01 + (g11 - g01) * fx[None, :]
    return top + (bot - top) * fy[:, None]


# fixed random grids per octave, so frames only differ by scroll phase
OCTAVES = [  # cells_x, cells_y, weight, loops scrolled per cycle
    # more cells across than along the flow, so features stretch into streaks
    (4, 7, 0.45, 1),
    (8, 14, 0.28, 2),
    (16, 26, 0.17, 3),
    (32, 48, 0.10, 5),
]
_grids = []
for cx, cy, _, _ in OCTAVES:
    _grids.append(rng.random((cy + 2, cx)))


def fbm(w, h, t, yshift=0.0):
    out = np.zeros((h, w))
    for (cx, cy, wgt, loops), grid in zip(OCTAVES, _grids):
        # x increases towards the head; noise flows towards -x (down the tail)
        phase = t * loops * cx
        xs = (np.arange(w) / w) * cx + phase
        ys = (np.arange(h) / h) * cy + yshift * cy
        x0 = np.floor(xs).astype(int)
        y0 = np.clip(np.floor(ys).astype(int), 0, cy)
        fx = xs - np.floor(xs)
        fy = ys - np.floor(ys)
        fx = fx * fx * (3 - 2 * fx)
        fy = fy * fy * (3 - 2 * fy)
        a, b = x0 % cx, (x0 + 1) % cx
        r0, r1 = grid[y0], grid[np.clip(y0 + 1, 0, cy + 1)]
        top = r0[:, a] + (r0[:, b] - r0[:, a]) * fx[None, :]
        bot = r1[:, a] + (r1[:, b] - r1[:, a]) * fx[None, :]
        out += wgt * (top + (bot - top) * fy[:, None])
    return out  # roughly 0..1


# blackbody-ish ramp: temperature -> rgb
RAMP = np.array([
    [0.00, 60, 8, 2],
    [0.18, 150, 22, 4],
    [0.34, 225, 70, 8],
    [0.52, 255, 140, 25],
    [0.70, 255, 200, 70],
    [0.86, 255, 238, 170],
    [1.00, 255, 252, 235],
], dtype=float)


def colourise(temp):
    t = np.clip(temp, 0, 1)
    rgb = np.zeros(t.shape + (3,))
    for c in range(3):
        rgb[..., c] = np.interp(t, RAMP[:, 0], RAMP[:, c + 1])
    return rgb


def frame(k):
    w, h = FRAME_W * SS, FRAME_H * SS
    t = k / FRAMES
    x = np.arange(w)[None, :] / SS
    y = np.arange(h)[:, None] / SS
    n1 = fbm(w, h, t)
    n2 = fbm(w, h, t + 0.37, yshift=0.31)

    # distance down the tail: 0 at the ball centre, 1 at the tail tip
    length = HEAD_X - 18
    d = np.clip((HEAD_X - x) / length, -0.6, 1.4)
    # waviness: the tail sways more the further it gets from the ball
    sway = (n2 - 0.5) * 70 * np.clip(d, 0, 1) ** 1.2
    dy = (y - CY) - sway
    # flame half-width: hugs the ball, swells just behind it, tapers to a point
    dd = np.clip(d, 0, 1)
    half = BALL_R * (1.08 + 0.35 * np.sin(np.pi * np.clip(dd * 1.6, 0, 1)) ) * (1 - dd) ** 0.75 + 2
    # in front of the ball's centre the fire only wraps the back hemisphere
    front = np.clip(-d * length / BALL_R, 0, None)
    half = np.where(d < 0, BALL_R * np.sqrt(np.clip(1.15 - front ** 2, 0, None)) * 1.05, half)
    half = np.maximum(half, 0.5)
    radial = np.abs(dy) / np.maximum(half, 1e-3)

    # a wider envelope than the solid core, so noise can lick flames outside it
    shape = np.clip(1 - radial / 1.35, 0, 1)
    cool = np.clip(1 - dd, 0, 1)
    # ridged noise gives thin bright tongue edges
    ridge = 1 - np.abs(2 * n1 - 1)
    flick = np.clip((n1 - 0.5) * 3.0 + 0.5, 0, 1) * 0.7 + ridge * 0.3
    # how much the envelope is eaten away: little at the ball, a lot at the tail
    eat = 0.3 + 1.0 * dd
    body = np.clip(shape * 1.25 - eat * (1 - flick) - (1 - shape) * 0.2, 0, None)
    temp = body ** 0.85 * (0.32 + 0.72 * cool ** 2.2) + (n2 - 0.5) * 0.08 * body
    temp = np.clip(temp, 0, 1.0)

    rgb = colourise(temp)
    alpha = np.clip((temp - 0.06) / 0.28, 0, 1) ** 1.2
    # fade the far tail out completely so it never clips at the frame edge
    alpha *= np.clip((1.02 - d) / 0.3, 0, 1)
    alpha *= np.clip((x - 4) / 40, 0, 1)
    alpha *= front < 1.0

    img = np.dstack([rgb, alpha * 255]).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(img, 'RGBA')
    return im.resize((FRAME_W, FRAME_H), Image.LANCZOS)


def main():
    root = Path(__file__).resolve().parent.parent
    sheet = Image.new('RGBA', (FRAME_W * COLS, FRAME_H * ROWS))
    n = int(sys.argv[2]) if len(sys.argv) > 2 else FRAMES
    for k in range(n):
        sheet.paste(frame(k), ((k % COLS) * FRAME_W, (k // COLS) * FRAME_H))
    out = root / 'src/assets/football/flame-sheet.webp'
    sheet.save(out, 'WEBP', quality=88, method=6)
    print('wrote', out, sheet.size)
    if len(sys.argv) > 1:
        bg = Image.new('RGBA', sheet.size, (18, 30, 60, 255))
        Image.alpha_composite(bg, sheet).convert('RGB').save(sys.argv[1])


if __name__ == '__main__':
    main()
