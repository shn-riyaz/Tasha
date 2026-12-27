"""Turn Gemini's painted room (art/source/room.png) into the 176x99 pixel background, public/sprites/room.png."""
from pathlib import Path
from mug import mug
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
room = Image.open(ROOT / "art/source/room.png").convert("RGB")
small = room.resize((192, 108), Image.BOX).filter(ImageFilter.UnsharpMask(1, 60, 2))
small = ImageEnhance.Color(small).enhance(1.15).crop((8, 9, 184, 108))
# Take the painted mug off the desk: hers is a separate sprite now, within reach (mug.py).
px = small.load()
for y in range(68, 90):
    a, b = px[139, y], px[160 if y < 73 else 159, y]
    for x in range(140, 159):
        k = (x - 139) / 20
        px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * k * 0.6) for i in range(3))
small.quantize(160, method=Image.MEDIANCUT, kmeans=3, dither=Image.NONE).save(ROOT / "public/sprites/room.png", optimize=True)
mug().save(ROOT / "public/sprites/mug.png")
