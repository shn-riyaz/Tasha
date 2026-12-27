"""Cut Gemini's outfit sheets (art/source/outfits1-3.png, 240x160 real pixels each) into sprites and show each one in the room.
Output: art/outfits/<name>.png (transparent, 80x80), art/outfits/room-<name>.png and art/outfits/all-<sheet>.png."""
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "art/outfits"
SHEETS = [
    ["rose-hoodie", "cable-knit", "green-cardigan", "striped-sweater", "denim-jacket", "scarf-and-coat"],
    ["varsity-jacket", "lavender-pyjamas", "tweed-blazer", "breton-stripes", "yellow-raincoat", "plaid-flannel"],
    ["dungarees", "snowflake-sweater", "indigo-kimono", "wizard-cloak", "astronaut", "teddy-fleece"],
]
ys, xs = ((np.arange(160) + 0.5) * 5.2).astype(int), ((np.arange(240) + 0.5) * 5.2).astype(int)
room = Image.open(ROOT / "public/sprites/room.png").convert("RGBA")


def keep_her(mask):
    """Only the figure itself: drops loose specks such as Gemini's corner mark."""
    seen, todo = np.zeros_like(mask), [(40, 40)]
    while todo:
        y, x = todo.pop()
        if 0 <= y < 80 and 0 <= x < 80 and mask[y, x] and not seen[y, x]:
            seen[y, x] = True
            todo += [(y + j, x + i) for j in (-1, 0, 1) for i in (-1, 0, 1)]
    return seen


for k, names in enumerate(SHEETS, 1):
    sheet = np.asarray(Image.open(ROOT / f"art/source/outfits{k}.png").convert("RGB")).astype(int)
    small = np.median([sheet[np.ix_(ys + j, xs + i)] for j in (-1, 0, 1) for i in (-1, 0, 1)], axis=0)
    shots = []
    for n, name in enumerate(names):
        r, c = divmod(n, 3)
        rgb = small[r * 80:r * 80 + 80, c * 80:c * 80 + 80].copy()
        R, G, B = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        alpha = keep_her(~((G > 110) & (G > R * 1.35) & (G > B * 1.35)))
        if name != "green-cardigan":                               # leftover background between hands and sleeves
            alpha &= ~((G > R * 1.2) & (G > B * 1.2))
        edge = alpha & ~(np.roll(alpha, 1, 0) & np.roll(alpha, -1, 0) & np.roll(alpha, 1, 1) & np.roll(alpha, -1, 1))
        spill = edge & (G > np.maximum(R, B))
        rgb[..., 1] = np.where(spill, np.maximum(R, B), G)
        sprite = np.dstack([rgb, alpha * 255]).astype(np.uint8)
        Image.fromarray(sprite).save(OUT / f"{name}.png")

        lit = sprite.astype(float)                                 # lamp on the right edge, window on the left, as in stage.js
        gone_r, gone_l, gone_t = ~np.roll(alpha, -1, 1), ~np.roll(alpha, 1, 1), ~np.roll(alpha, 1, 0)
        x = np.arange(80)[None, :]
        warm = alpha & (gone_r | ((x > 42) & gone_t))
        cool = alpha & ~warm & (gone_l | gone_t)
        lit[warm, :3] += (np.array([236, 160, 118]) - lit[warm, :3]) * 0.5
        lit[cool, :3] += (np.array([138, 130, 178]) - lit[cool, :3]) * 0.3
        shot = room.copy()
        shade = Image.new("RGBA", shot.size); shade.paste((42, 16, 41, 90), (66, 85, 110, 88)); shot.alpha_composite(shade)
        shot.alpha_composite(Image.fromarray(lit.astype(np.uint8)), (48, 7))
        shot = shot.convert("RGB"); shots.append(shot)
        shot.resize((176 * 8, 99 * 8), Image.NEAREST).save(OUT / f"room-{name}.png")
        print(name, "rows", np.where(alpha.any(1))[0][[0, -1]], "cols", np.where(alpha.any(0))[0][[0, -1]])

    board = Image.new("RGB", (3 * 96 + 4, 2 * 84 + 3), (49, 20, 47))
    for n, shot in enumerate(shots):
        board.paste(shot.crop((40, 5, 136, 89)), ((n % 3) * 98, (n // 3) * 87))
    board.resize((board.width * 5, board.height * 5), Image.NEAREST).save(OUT / f"all-{k}.png")
