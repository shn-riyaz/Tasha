"""Dress her: python tools/dress.py rose-hoodie  ->  public/sprites/companion-rose-hoodie.png

Needs two Gemini pictures of the outfit: art/outfits/<name>.png (arms folded, from build_outfits.py) and
art/source/poses-<name>.png (the six poses of art/source/poses-for-outfit.png wearing it, same layout).
Only clothing is taken from them. Face, hair, hands and props stay the original animation frames."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from states import STATES

ROOT = Path(__file__).resolve().parent.parent
name = sys.argv[1]
atlas = np.asarray(Image.open(ROOT / "public/sprites/companion.png").convert("RGBA")).astype(int)
POSES = ["thinking", "working", "success", "error", "asking", "reading"]


def key(rgb):
    R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    return np.dstack([rgb, np.where((G > 90) & (G > R * 1.3) & (G > B * 1.3), 0, 255)])


def aligned(cell, ref):
    """Shift an 80x80 cell onto a 64x80 frame where the heads match best."""
    best = None
    for dy in range(-6, 3):
        for dx in range(-11, -5):
            out = np.zeros_like(ref)
            for y in range(80):
                if 0 <= y - dy < 80:
                    out[y] = cell[y - dy, -dx:-dx + 64]
            both = (out[4:46, :, 3] > 0) & (ref[4:46, :, 3] > 0)
            miss = ((out[4:46, :, 3] > 0) != (ref[4:46, :, 3] > 0)).sum()
            err = np.abs(out[4:46, :, :3] - ref[4:46, :, :3]).sum(-1)[both].mean() + miss * 0.2
            if best is None or err < best[0]:
                best = (err, dx, dy, out)
    return best


sheet = np.asarray(Image.open(ROOT / f"art/source/poses-{name}.png").convert("RGB")).astype(int)
sy, sx = sheet.shape[0] / 160, sheet.shape[1] / 240
ys, xs = ((np.arange(160) + 0.5) * sy).astype(int), ((np.arange(240) + 0.5) * sx).astype(int)
small = np.median([sheet[np.ix_(ys + j, xs + i)] for j in (-1, 0, 1) for i in (-1, 0, 1)], axis=0).astype(int)
folded = np.asarray(Image.open(ROOT / f"art/outfits/{name}.png")).astype(int)

def grow(mask):
    m = np.pad(mask, 1)
    return (m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1))[1:-1, 1:-1]


def main_part(mask):
    """The largest connected area: drops look-alike pixels in her hair."""
    left, best = mask.copy(), np.zeros_like(mask)
    while left.any():
        part, todo = np.zeros_like(mask), [tuple(np.argwhere(left)[0])]
        while todo:
            y, x = todo.pop()
            if 0 <= y < mask.shape[0] and 0 <= x < mask.shape[1] and left[y, x]:
                left[y, x], part[y, x] = False, True
                todo += [(y + j, x + i) for j in (-1, 0, 1) for i in (-1, 0, 1)]
        if part.sum() > best.sum():
            best = part
    return best


near = lambda px, c, d: np.abs(px[..., :3] - np.array(c)).sum(-1) < d
out = atlas.copy()
rows, cols = np.arange(80)[:, None], np.arange(64)[None, :]
for r, state in enumerate(STATES):
    ref = atlas[r * 80:r * 80 + 80, :64]
    pose = {"greeting": "asking", "explaining": "asking"}.get(state, state)
    if pose in POSES:
        n = POSES.index(pose)
        cell = key(small[n // 3 * 80:n // 3 * 80 + 80, n % 3 * 80:n % 3 * 80 + 80])
        like = atlas[STATES.index(pose) * 80:STATES.index(pose) * 80 + 80, :64]
    else:
        cell, like = folded, atlas[:80, :64]
    err, dx, dy, worn = aligned(cell, like)
    seen, had = worn[..., 3] > 0, ref[..., 3] > 0
    plum = had & (near(ref, (61, 46, 73), 34) | near(ref, (53, 38, 64), 22) | near(ref, (78, 62, 92), 20)) & (rows >= 40)
    plum |= had & near(ref, (47, 20, 44), 40) & (rows >= 52)
    R, G, B = worn[..., 0], worn[..., 1], worn[..., 2]
    cloth = main_part(seen & (rows >= 38) & (R > 105) & (R - G > 30) & (B > G - 8))
    if pose == "reading":                                      # Gemini's corner mark sits on this shoulder
        mark = seen & (rows > 46) & (rows < 64) & (cols > 40) & (R > 95) & (R - G < 42) & grow(grow(grow(cloth)))
        worn = worn.copy()
        worn[mark, :3] = np.median(worn[cloth][:, :3], axis=0)
        cloth |= mark
    trim = seen & (rows >= 47) & grow(grow(cloth)) & (np.abs(worn[..., :3] - ref[..., :3]).sum(-1) > 60)
    skin = had & (ref[..., 0] > 200) & (ref[..., 1] > 150)
    prop = np.zeros_like(had)
    if state == "working":
        prop = had & (rows >= 63) & (cols >= 40.5 - (rows - 63) / 3)
    if state == "reading":
        prop = had & (rows >= 63) & (ref[..., 0] > 100)
    mask = (plum | cloth | (trim & ~skin)) & ~prop
    if pose == "asking":                                       # each of these three has a raised hand of its own
        mask &= ~((cols >= 47) & (rows < 63) & ~cloth)
        mask &= ~((cols >= 47) & (rows < 63) & skin)
    for f in range(4):
        frame = atlas[r * 80:r * 80 + 80, f * 64:f * 64 + 64]
        moved = (frame[..., 3] > 0) & (frame[..., 0] > 200) & (np.abs(frame - ref).sum(-1) > 60)    # e.g. a waving hand
        put = mask & ~moved
        out[r * 80:r * 80 + 80, f * 64:f * 64 + 64][put] = np.where(seen[..., None], worn, 0)[put]
    print(f"{state:11} from {pose:9} shift {dx},{dy}  fit {err:.1f}")
Image.fromarray(out.astype(np.uint8)).save(ROOT / f"public/sprites/companion-{name}.png", optimize=True)
