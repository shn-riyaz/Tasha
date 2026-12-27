"""Build the extra gestures: public/sprites/poses-rose-hoodie.png, 6 columns x 6 rows of 80x80.

art/source/poses-1.png to poses-6.png are Gemini's 3x2 sheets, made from art/source/poses-ref.png. The order of the
36 poses is POSES in public/stage.js. Her head is taken from her own idle frame wherever Gemini left it alone, so it
is identical in every pose and her eyes and mouth can be animated on top."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
idle = np.zeros((80, 80, 4), int)
idle[:, 8:72] = np.asarray(Image.open(ROOT / "public/sprites/companion-rose-hoodie.png").convert("RGBA")).astype(int)[:80, :64]
y, x = np.mgrid[0:80, 0:80]
KEEPS_FACE = {7, 8, 14, 16,                                    # stretch, yawn, cheek on fist, cheer: Gemini's whole head
              18, 19, 20, 23, 24, 25, 26, 27, 29, 30}          # headphones, music, cookie, love; startled to woke; dance
LOW = {28, 34}                                                 # nap, slump: head down on the table, nothing to line up with
OWN_HEAD = {2}                                                 # Gemini tilted the head here: use hers, keep the arms


def read(path):
    sheet = np.asarray(Image.open(path).convert("RGB")).astype(int)
    ys = ((np.arange(160) + 0.5) * sheet.shape[0] / 160).astype(int)
    xs = ((np.arange(240) + 0.5) * sheet.shape[1] / 240).astype(int)
    small = np.median([sheet[np.ix_(ys + j, xs + i)] for j in (-1, 0, 1) for i in (-1, 0, 1)], axis=0).astype(int)
    R, G, B = small[..., 0], small[..., 1], small[..., 2]
    leafy = (B > R * 1.15) & (G < 200)                         # her little plant is green too, but bluish and dark
    return np.dstack([small, np.where((G > 90) & (G > R * 1.25) & (G > B * 1.25) & ~leafy, 0, 255)])


def moved(cell, dx, dy):
    out = np.zeros_like(cell)
    ys, xs = np.where(cell[..., 3] > 0)
    ok = (ys + dy >= 0) & (ys + dy < 80) & (xs + dx >= 0) & (xs + dx < 80)
    out[ys[ok] + dy, xs[ok] + dx] = cell[ys[ok], xs[ok]]
    return out


def differ(a, b):
    return np.where((a[..., 3] > 0) != (b[..., 3] > 0), 765, np.abs(a[..., :3] - b[..., :3]).sum(-1) * ((a[..., 3] > 0) & (b[..., 3] > 0)))


def blobs(mask):
    left, found = mask.copy(), []
    while left.any():
        part, todo = np.zeros_like(mask), [tuple(np.argwhere(left)[0])]
        while todo:
            j, i = todo.pop()
            if 0 <= j < 80 and 0 <= i < 80 and left[j, i]:
                left[j, i], part[j, i] = False, True
                todo += [(j + b, i + a) for a in (-1, 0, 1) for b in (-1, 0, 1)]
        found.append(part)
    return found


out = np.zeros((480, 480, 4), int)
for s in range(6):
    path = ROOT / f"art/source/poses-{s + 1}.png"
    if not path.exists():
        print("missing", path.name); continue
    sheet = read(path)
    for n in range(6):
        cell = sheet[n // 3 * 80:n // 3 * 80 + 80, n % 3 * 80:n % 3 * 80 + 80]
        fits = [(np.minimum(differ(moved(cell, dx, dy), idle)[4:26], 300).mean(), dx, dy) for dy in range(-6, 4) for dx in range(-4, 5)]
        err, dx, dy = min(fits)
        if s * 6 + n in LOW:
            foot = np.where(cell[..., 3].sum(1) > 0)[0].max()
            err, dx, dy = 0, 0, 77 - foot
        new, k = moved(cell, dx, dy), s * 6 + n
        # Changes to the head count only where they are big, connected pieces: a hand, a sleeve, a pen.
        changed = differ(new, idle) > 110
        keep = np.zeros((80, 80), bool)
        for part in blobs(changed):
            reach = np.where(part.any(1))[0]
            if part.sum() > 14 and reach.max() > 44:
                keep |= part
        near = keep.copy()
        for j, i in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            near |= np.roll(keep, (j, i), (0, 1))
        head = (y < 48) | ((y < 52) & (abs(x - 39) > 14))
        eyes = (y >= 28) & (y < 41) & (x >= 29) & (x < 58)
        from_idle = head & ~near
        if k in KEEPS_FACE | LOW:
            from_idle[:] = False
        else:
            from_idle |= eyes & (differ(new, idle) < 330) & ~((new[..., 0] > 215) & (idle[..., 0] < 120))
        if k == 32:                                            # paper plane: her head was turned a little, so use her own face
            from_idle |= (y >= 20) & (y < 48) & (x >= 27) & (x < 60)
        if k in OWN_HEAD:
            from_idle |= head
        final = np.where(from_idle[..., None], idle, new)
        green = (final[..., 1] > final[..., 0] * 1.12) & (final[..., 1] > final[..., 2] * 1.12) & ~((k == 33) & (x > 52) & (y > 50) & (final[..., 1] < 170))
        final[green] = 0
        for part in blobs(final[..., 3] > 0):                  # loose specks, such as Gemini's corner mark
            if part.sum() < 30:
                final[part] = 0
        out[s * 80:s * 80 + 80, n * 80:n * 80 + 80] = final
        print(f"pose {k:2} shift {dx},{dy} fit {err:.1f} new pixels in head area {int((head & ~from_idle).sum())}")
Image.fromarray(out.astype(np.uint8)).save(ROOT / "public/sprites/poses-rose-hoodie.png", optimize=True)
