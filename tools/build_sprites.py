"""Turn the three Gemini sheets (art/source/sheet1-3.png) into true pixel sprites, 64 wide and 80 tall.

Gemini drew every sheet on an exact 4 px grid with 256 px cells, so one sprite pixel is one 4x4 block.
Steps: sample each block, key out the green, remove frame-to-frame shimmer, snap to one shared palette,
then seat her at the desk (seat.py).
Output: public/sprites/<atlas>.png, 4 columns (frames) x 12 rows (states). Row order = STATES.
"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from seat import TALL, seat
from states import STATES

ROOT = Path(__file__).resolve().parent.parent
CELL, COLOURS, SHIMMER = 64, 24, 60
def sample(path):
    a = np.asarray(Image.open(path).convert("RGB")).astype(int)
    assert a.shape == (1024, 1024, 3), f"{path}: expected 1024x1024, got {a.shape}"
    blocks = a.reshape(256, 4, 256, 4, 3).transpose(0, 2, 1, 3, 4)
    return np.median(blocks[:, :, 1:3, 1:3].reshape(256, 256, 4, 3), axis=2)


def kmeans(px, k, rounds=40):
    rng = np.random.default_rng(7)
    c = [px[rng.integers(len(px))]]
    for _ in range(k - 1):                       # farthest-point start keeps small accents (mouth, book)
        d = np.min([((px - q) ** 2).sum(1) for q in c], axis=0)
        c.append(px[rng.choice(len(px), p=d / d.sum())])
    c = np.array(c, float)
    for _ in range(rounds):
        lab = ((px[:, None] - c[None]) ** 2).sum(2).argmin(1)
        for i in range(k):
            if (lab == i).any():
                c[i] = px[lab == i].mean(0)
    return c.round()


frames = np.zeros((12, 4, CELL, CELL, 3))
for s in range(3):
    sheet = sample(ROOT / f"art/source/sheet{s + 1}.png")
    for r in range(4):
        for f in range(4):
            frames[s * 4 + r, f] = sheet[r * 64:r * 64 + 64, f * 64:f * 64 + 64]

R, G, B = frames[..., 0], frames[..., 1], frames[..., 2]
alpha = ~((G > 110) & (G > R * 1.35) & (G > B * 1.35))
spill = G > np.maximum(R, B)                     # no green belongs in the art
frames[..., 1] = np.where(spill, np.maximum(R, B), G)

# Shimmer: where a frame is almost the same as frame 0 of its state, make it exactly the same.
near = np.abs(frames - frames[:, :1]).sum(-1) < SHIMMER
near &= alpha & alpha[:, :1]
frames = np.where(near[..., None], np.broadcast_to(frames[:, :1], frames.shape), frames)


# ---- Motion fixes. Gemini kept these parts still, so move its own pixels. All upright states share
# one head position, which is what makes the patches line up.
row = {s: i for i, s in enumerate(STATES)}
EYES, MOUTH = (slice(28, 41), slice(21, 50)), (slice(41, 48), slice(29, 45))


def patch(dst, src, box):
    frames[dst][box], alpha[dst][box] = frames[src][box].copy(), alpha[src][box].copy()


# Talking: only the mouth moves, so visemes can be picked freely from the audio level.
for state in ("talking", "explaining"):
    r = row[state]
    mouths = [frames[r, f][MOUTH].copy() for f in range(4)]
    for f in range(1, 4):
        frames[r, f], alpha[r, f] = frames[r, 0].copy(), alpha[r, 0].copy()
        frames[r, f][MOUTH] = mouths[f]

# Greeting: lean the hand left and right around the wrist, over the idle body.
r, base = row["greeting"], (row["idle"], 0)
hand_rgb, hand_a = frames[r, 0].copy(), alpha[r, 0].copy()
zone = np.zeros((CELL, CELL), bool)
zone[44:, 48:] = True
hand = zone & hand_a & (~alpha[base] | (np.abs(hand_rgb - frames[base]).sum(-1) > SHIMMER))
for f, lean in enumerate((-3, 0, 2, 0)):
    img, a = frames[r, f].copy(), alpha[r, f].copy()
    img[zone], a[zone] = frames[base][zone], alpha[base][zone]
    for y, x in zip(*np.where(hand)):
        nx = x + round(lean * (CELL - 1 - y) / 18)
        if nx < CELL:
            img[y, nx], a[y, nx] = hand_rgb[y, x], True
    frames[r, f], alpha[r, f] = img, a

# Working: eyes on the screen, fingers tapping in turn, blink on frame 3.
r = row["working"]
blink, body = frames[r, 3][EYES].copy(), frames[r, 1].copy()
body_a = alpha[r, 1].copy()
for f, lift in enumerate((slice(24, 31), None, slice(31, 38), None)):
    img = body.copy()
    if lift:
        img[55:61, lift] = body[56:62, lift]
    if f == 3:
        img[EYES] = blink
    frames[r, f], alpha[r, f] = img, body_a

# Reading: lowered eyes that drift along the line.
r = row["reading"]
patch((r, 0), (row["working"], 1), EYES)
patch((r, 1), (row["idle"], 1), EYES)
patch((r, 2), (row["idle"], 3), EYES)

# Listening: Gemini's hand-to-ear pose is replaced by the calm upright one. Neutral, a hint of a smile, blinks.
# The nods themselves are movement, in stage.js.
r = row["listening"]
for f in range(4):
    frames[r, f], alpha[r, f] = frames[row["idle"], 0].copy(), alpha[row["idle"], 0].copy()
    if f in (1, 2):
        patch((r, f), (row["greeting"], 1), MOUTH)
    if f in (2, 3):
        patch((r, f), (row["idle"], 2), EYES)

pal = kmeans(frames[alpha], COLOURS)
idx = ((frames[..., None, :] - pal) ** 2).sum(-1).argmin(-1)
out = np.zeros((12 * TALL, 4 * CELL, 4), np.uint8)
idle = np.dstack([pal[idx[0, 0]], alpha[0, 0] * 255]).astype(np.uint8)
for r in range(12):
    for f in range(4):
        cell = np.dstack([pal[idx[r, f]], alpha[r, f] * 255]).astype(np.uint8)
        cell[~alpha[r, f]] = 0
        out[r * TALL:(r + 1) * TALL, f * CELL:(f + 1) * CELL] = seat(cell, STATES[r], idle)
name = sys.argv[1] if len(sys.argv) > 1 else "companion"
Image.fromarray(out).save(ROOT / f"public/sprites/{name}.png", optimize=True)
for r, s in enumerate(STATES):
    d = [int((idx[r, f] != idx[r, 0]).sum()) for f in range(4)]
    ys, xs = np.where(alpha[r].any(0))
    print(f"{s:11} changed vs frame0 {d}  bbox x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()}")
print("colours", len(pal), ["#%02x%02x%02x" % tuple(int(v) for v in c) for c in pal])
