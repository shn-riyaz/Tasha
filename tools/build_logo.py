"""The logo: the word TASHA in pixel letters with her coffee mug on top. Writes docs/wordmark.png (transparent) and public/icon.png."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
INK, ROSE, SHADE, LIGHT = (47, 20, 44, 255), (208, 134, 140, 255), (168, 92, 108, 255), (246, 206, 200, 255)
FONT = {
    "T": ["#######", "#######", "..###..", "..###..", "..###..", "..###..", "..###..", "..###..", "..###.."],
    "A": [".#####.", "#######", "###.###", "##...##", "##...##", "#######", "#######", "##...##", "##...##"],
    "S": [".######", "#######", "##.....", "######.", "#######", ".######", ".....##", "#######", "######."],
    "H": ["##...##", "##...##", "##...##", "#######", "#######", "#######", "##...##", "##...##", "##...##"],
}
S = 2                                                          # letter blocks are 2x2 of her pixels
word = "TASHA"
W, H = len(word) * 8 * S - S + 6, 9 * S + 6
text = Image.new("RGBA", (W, H))
fill = {(3 + i * 8 * S + x * S + a, 2 + y * S + b) for i, ch in enumerate(word) for y, r in enumerate(FONT[ch])
        for x, c in enumerate(r) if c == "#" for a in range(S) for b in range(S)}
for x, y in fill:                                              # outline, with a thicker lower edge
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1, 2):
            text.putpixel((x + dx, y + dy), INK)
for x, y in fill:
    top, low = (x, y - 1) not in fill, (x, y + 1) not in fill or (x, y + 2) not in fill
    text.putpixel((x, y), LIGHT if top else SHADE if low else ROSE)

her = Image.open(ROOT / "public/sprites/companion-rose-hoodie.png")
mug = Image.open(ROOT / "public/sprites/mug.png")
logo = Image.new("RGBA", (W, H + 16))
logo.alpha_composite(text, (0, 16))
logo.alpha_composite(mug, (W - 22, 9))                          # standing on the last A
steam = [(W - 17, 6), (W - 17, 5), (W - 16, 4), (W - 16, 3), (W - 14, 5), (W - 14, 4), (W - 13, 3), (W - 13, 2)]
# A thin light edge, so the dark outline also reads on dark pages.
padded = Image.new("RGBA", (logo.width + 2, logo.height + 2)); padded.alpha_composite(logo, (1, 1))
edge = Image.new("RGBA", padded.size)
for y in range(padded.height):
    for x in range(padded.width):
        if padded.getpixel((x, y))[3] == 0 and any(
                0 <= x + i < padded.width and 0 <= y + j < padded.height and padded.getpixel((x + i, y + j))[3] for i, j in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            edge.putpixel((x, y), (255, 236, 220, 255))
edge.alpha_composite(padded)
for x, y in steam:
    edge.putpixel((x + 1, y + 1), (214, 176, 170, 255))
logo = edge.crop(edge.getbbox())
logo.resize((logo.width * 6, logo.height * 6), Image.NEAREST).save(ROOT / "docs/wordmark.png", optimize=True)

icon = Image.new("RGBA", (56, 56), (227, 34, 114, 255))
icon.alpha_composite(her.crop((3, 1, 59, 57)))
icon.resize((224, 224), Image.NEAREST).save(ROOT / "public/icon.png", optimize=True)
