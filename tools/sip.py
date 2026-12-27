"""Add the coffee break to the atlases as row 13: hand on the mug, holding it, drinking (and a spare copy of holding).

art/source/sip-poses.png is Gemini's 3x2 sheet: rose hoodie on top, plum below, made from art/source/sip-ref.png.
Run it last: build_sprites.py, then dress.py, then this. Wherever Gemini left her unchanged, her own pixels stay."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
sheet = np.asarray(Image.open(ROOT / "art/source/sip-poses.png").convert("RGB")).astype(int)
ys = ((np.arange(160) + 0.5) * sheet.shape[0] / 160).astype(int)
xs = ((np.arange(240) + 0.5) * sheet.shape[1] / 240).astype(int)
small = np.median([sheet[np.ix_(ys + j, xs + i)] for j in (-1, 0, 1) for i in (-1, 0, 1)], axis=0).astype(int)
R, G, B = small[..., 0], small[..., 1], small[..., 2]
small = np.dstack([small, np.where((G > 90) & (G > R * 1.3) & (G > B * 1.3), 0, 255)])


def aligned(cell, ref):
    best = None
    for dy in range(-5, 3):
        for dx in range(-11, -5):
            out = np.zeros_like(ref)
            for y in range(80):
                if 0 <= y - dy < 80:
                    out[y] = cell[y - dy, -dx:-dx + 64]
            a, b = out[4:28, :, 3] > 0, ref[4:28, :, 3] > 0
            err = np.abs(out[4:28, :, :3] - ref[4:28, :, :3]).sum(-1)[a & b].mean() + (a != b).sum() * 0.3
            if best is None or err < best[0]:
                best = (err, dx, dy, out)
    return best


for r, file in enumerate(["companion-rose-hoodie", "companion"]):
    path = ROOT / f"public/sprites/{file}.png"
    atlas = np.asarray(Image.open(path).convert("RGBA")).astype(int)[:960]
    idle = atlas[:80, :64]
    row = np.zeros((80, 256, 4), int)
    y, x = np.mgrid[0:80, 0:64]
    for f, c in enumerate((0, 1, 2, 1)):
        err, dx, dy, new = aligned(small[r * 80:r * 80 + 80, c * 80:c * 80 + 80], idle)
        same = (new[..., 3] == idle[..., 3]) & (np.abs(new[..., :3] - idle[..., :3]).sum(-1) < 75)
        same |= y < 27                                          # hair above the eyes never changes
        same |= (x > 46) & (y > 26)                             # nor does her other side
        same |= ((x < 20) | (x > 46)) & (y < 46)
        cell = np.where(same[..., None], idle, new)
        green = (cell[..., 1] > cell[..., 0] * 1.15) & (cell[..., 1] > cell[..., 2] * 1.15)
        cell[green] = 0
        row[:, f * 64:f * 64 + 64] = cell
        print(f"{file:22} pose {c} shift {dx},{dy} fit {err:.1f}")
    Image.fromarray(np.vstack([atlas, row]).astype(np.uint8)).save(path, optimize=True)
