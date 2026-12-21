"""Render a football turning a full 360 degrees in 3D, as a sprite sheet.

The ball is a real truncated icosahedron pattern (12 black pentagons, 20 white
hexagons, stitched seams) mapped onto a sphere and rotated about a tilted axis,
so panels come round from behind the ball instead of the picture just turning
flat. Only the surface colour (with soft seam shadows) is baked: the game adds
lighting on top, which stays fixed while the ball turns.

Output: src/assets/football/ball-spin.webp, COLS x ROWS frames of SIZE px.
The ball's radius in each frame is RADIUS px.

Run: python3 scripts/build_ball_spin.py [preview.png]
"""
import itertools
import sys
from pathlib import Path

import numpy as np
from PIL import Image

SIZE, RADIUS = 128, 61
COLS, ROWS = 6, 6
FRAMES = COLS * ROWS
SS = 3
AXIS = np.array([0.32, 0.86, 0.40])  # tilted, so the tumble shows off new panels

phi = (1 + 5 ** 0.5) / 2
# icosahedron vertices -> pentagon centres
ico = []
for a, b in itertools.product((-1, 1), repeat=2):
    ico += [(0, a, b * phi), (a, b * phi, 0), (b * phi, 0, a)]
ico = np.array(ico, float)
ico /= np.linalg.norm(ico, axis=1, keepdims=True)
# dodecahedron vertices -> hexagon centres
dod = [p for p in itertools.product((-1, 1), repeat=3)]
for a, b in itertools.product((-1, 1), repeat=2):
    # same cyclic order as the icosahedron, so these sit at its face centres
    dod += [(0, a * phi, b / phi), (a / phi, 0, b * phi), (a * phi, b / phi, 0)]
dod = np.array(dod, float)
dod /= np.linalg.norm(dod, axis=1, keepdims=True)

# face-plane distances of a truncated icosahedron with unit edges
D_PENT, D_HEX = 2.3274, 2.2672
CENTRES = np.vstack([ico, dod])
DIST = np.array([D_PENT] * len(ico) + [D_HEX] * len(dod))
IS_PENT = np.array([True] * len(ico) + [False] * len(dod))


def rotation(axis, angle):
    k = axis / np.linalg.norm(axis)
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(angle) * K + (1 - np.cos(angle)) * K @ K


def frame(angle):
    n = SIZE * SS
    c = (n - 1) / 2
    ys, xs = np.mgrid[0:n, 0:n]
    px = (xs - c) / (RADIUS * SS)
    py = -(ys - c) / (RADIUS * SS)
    rr = px * px + py * py
    inside = rr <= 1
    pz = np.sqrt(np.clip(1 - rr, 0, 1))
    pts = np.stack([px, py, pz], -1).reshape(-1, 3)
    # turn the ball: sample the pattern at the inverse-rotated point
    pts = pts @ rotation(AXIS, angle)
    score = (pts @ CENTRES.T) / DIST  # larger = closer face plane
    order = np.argsort(score, axis=1)
    best = order[:, -1]
    s1 = np.take_along_axis(score, order[:, -1:], 1)[:, 0]
    s2 = np.take_along_axis(score, order[:, -2:-1], 1)[:, 0]
    gap = (s1 - s2) * 60  # ~distance to the nearest seam, in arbitrary units

    pent = IS_PENT[best]
    base = np.where(pent[:, None], np.array([28, 28, 32.0]), np.array([246, 246, 242.0]))
    # panels bulge slightly: darker towards the seams
    bulge = np.clip(gap / 1.6, 0, 1) ** 0.5
    col = base * (0.82 + 0.18 * bulge[:, None])
    # stitched seam line
    seam = np.clip(1 - gap / 0.35, 0, 1)
    col = col * (1 - seam[:, None] * 0.65) + np.array([60, 60, 66.0]) * seam[:, None] * 0.65

    col = col.reshape(n, n, 3)
    edge = np.clip((1 - np.sqrt(rr)) * RADIUS * SS / 1.5, 0, 1)
    alpha = (inside * edge * 255)[..., None]
    img = np.concatenate([np.clip(col, 0, 255), alpha], -1).astype(np.uint8)
    return Image.fromarray(img, 'RGBA').resize((SIZE, SIZE), Image.LANCZOS)


def main():
    root = Path(__file__).resolve().parent.parent
    sheet = Image.new('RGBA', (SIZE * COLS, SIZE * ROWS))
    for k in range(FRAMES):
        sheet.paste(frame(2 * np.pi * k / FRAMES), ((k % COLS) * SIZE, (k // COLS) * SIZE))
    out = root / 'src/assets/football/ball-spin.webp'
    sheet.save(out, 'WEBP', quality=92, method=6)
    print('wrote', out, sheet.size)
    if len(sys.argv) > 1:
        bg = Image.new('RGBA', sheet.size, (30, 60, 120, 255))
        Image.alpha_composite(bg, sheet).convert('RGB').save(sys.argv[1])


if __name__ == '__main__':
    main()
