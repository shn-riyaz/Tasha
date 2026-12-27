"""Seat her at the desk. Gemini's sprites stop at the chest, so this adds 16 rows: a longer torso, sleeves and
hands resting on the desk, drawn in her own colours. Row DESK of the taller cell meets the desk's back edge;
everything below it lies on the desk top."""
import numpy as np
from PIL import Image, ImageDraw

TALL, DESK = 80, 72
CLOTH, FOLD, LINE, LIGHT = (61, 46, 73), (53, 38, 64), (47, 20, 44), (78, 62, 92)
SKIN, SKIN2, SKIN3 = (254, 231, 207), (228, 175, 151), (138, 82, 82)


def poly(img, pts, fill=CLOTH, line=LINE):
    ImageDraw.Draw(img).polygon(pts, fill=fill + (255,), outline=line + (255,))


def dots(img, pts, c):
    for p in pts:
        img.putpixel(p, c + (255,))


def hand(img, x, y, flip=False):
    """A relaxed hand, 9x6, fingers towards the right (or left)."""
    rows = [" ooooo   ", "osssssoo ", "ossssssso", "osstsstso", "ottstttso", " ooooooo "]
    key = {"o": SKIN3, "s": SKIN, "t": SKIN2}
    for j, r in enumerate(rows):
        for i, ch in enumerate(r[::-1] if flip else r):
            if ch != " ":
                img.putpixel((x + i, y + j), key[ch] + (255,))


def rest_left(img, reach=27):
    poly(img, [(13, 66), (11, 70), (11, 75), (14, 77), (reach, 77), (reach, 72), (24, 70), (21, 66)])
    ImageDraw.Draw(img).line([(14, 66), (20, 66)], fill=CLOTH + (255,))            # no seam where the sleeve carries on
    ImageDraw.Draw(img).line([(14, 76), (reach - 1, 76)], fill=FOLD + (255,))
    dots(img, [(20, 72), (21, 73), (16, 74), (17, 75)], FOLD)


def rest_right(img, reach=36):
    poly(img, [(49, 66), (51, 70), (51, 75), (48, 77), (reach, 77), (reach, 72), (39, 70), (42, 66)])
    ImageDraw.Draw(img).line([(43, 66), (48, 66)], fill=CLOTH + (255,))
    ImageDraw.Draw(img).line([(reach + 1, 76), (48, 76)], fill=FOLD + (255,))
    dots(img, [(43, 72), (42, 73), (47, 74), (46, 75)], FOLD)


def lift_out(img, idle, state):
    """Take the laptop or the book off her chest: returns her plain body, and the item lowered onto the desk."""
    a, b = np.array(img), np.array(idle)
    y, x = np.mgrid[0:a.shape[0], 0:64]
    seen, bright = (a[..., 3] > 0) & (y < 64), a[..., 0] > 100
    if state == "working":
        laptop = (y >= 51) & (x >= 41 - (y - 50) / 3 - 0.5)
        typing = (y >= 56) & (x >= 23) & (x <= 37) & bright
        mask, down = seen & (laptop | typing), 13
    else:
        book = (y >= 54) & (x >= 30) & bright
        fingers = (y >= 60) & (x >= 25) & bright
        mask, down = seen & (book | fingers), 12
    item = np.zeros_like(a)
    ys, xs = np.where(mask)
    item[ys + down, xs] = a[ys, xs]
    a[51:64] = b[51:64]
    a[50, 40:] = b[50, 40:]                                    # the laptop's top edge
    return Image.fromarray(a), Image.fromarray(item)


def seat(cell, state, idle):
    """cell, idle: 64x64 RGBA arrays. Returns the 64x80 RGBA array."""
    def tall(c):
        im = Image.new("RGBA", (64, TALL)); im.paste(Image.fromarray(c), (0, 0)); return im
    img, item = tall(cell), None
    if state in ("working", "reading"):
        img, item = lift_out(img, tall(idle), state)

    a = np.array(img)                                          # carry the lowest row down behind the desk
    for y in range(64, DESK):
        a[y] = a[63]
    solid = a[64:DESK, :, 3] > 0
    grey = np.abs(a[64:DESK, :, :3].astype(int) - FOLD).sum(-1) < 30
    a[64:DESK][solid & grey] = CLOTH + (255,)
    gap = {"success": (22, 25)}.get(state)
    if gap:                                                    # one clean edge between raised arm and torso
        a[64:DESK, gap[0]:gap[1] + 1] = CLOTH + (255,)
        a[64:DESK, gap[0]] = LINE + (255,)
    img = Image.fromarray(a)
    for x in range(64):                                        # soft shade where the torso meets the desk
        for y in (DESK - 2, DESK - 1):
            if img.getpixel((x, y))[:3] == CLOTH and img.getpixel((x, y))[3]:
                img.putpixel((x, y), FOLD + (255,))

    if state in ("idle", "talking", "sleeping", "listening"):
        rest_right(img); hand(img, 29, 72, True); rest_left(img, 26); hand(img, 25, 71)
    elif state == "thinking":
        rest_left(img, 31)
        poly(img, [(36, 59), (43, 59), (51, 71), (51, 75), (48, 77), (41, 77), (38, 74)])   # forearm up to the chin
        dots(img, [(37, 60), (38, 61), (39, 61), (40, 61), (41, 61), (42, 61), (43, 60)], LIGHT)
        dots(img, [(41, 68), (42, 70), (43, 72), (43, 74), (46, 75), (47, 75)], FOLD)
        hand(img, 30, 72)
    elif state == "success":
        poly(img, [(9, 62), (9, 74), (11, 77), (20, 77), (22, 74), (21, 62)])
        ImageDraw.Draw(img).line([(10, 62), (20, 62)], fill=CLOTH + (255,))
        dots(img, [(18, 70), (17, 72), (12, 75), (13, 76), (18, 76)], FOLD)
        rest_right(img, 34); hand(img, 26, 72, True)
    elif state in ("asking", "greeting", "explaining"):
        poly(img, [(49, 62), (48, 74), (50, 77), (57, 77), (59, 74), (58, 62)])
        ImageDraw.Draw(img).line([(50, 62), (57, 62)], fill=CLOTH + (255,))
        dots(img, [(51, 70), (52, 72), (55, 75), (56, 76), (51, 76)], FOLD)
        rest_left(img, 29); hand(img, 28, 72)
    elif state == "error":
        rest_left(img, 29); hand(img, 28, 72)
    elif state == "working":
        rest_left(img, 25); img.alpha_composite(item)
    elif state == "reading":
        poly(img, [(45, 63), (49, 63), (56, 71), (55, 76), (49, 76), (44, 70)])
        rest_left(img, 27); img.alpha_composite(item)
    return np.array(img)
