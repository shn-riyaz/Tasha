"""Her coffee mug, 9x9 pixels, handle to the left. Shared by the room, the sip poses and the preview sheets."""
from PIL import Image

ROWS = ["  ooooooo",
        "  occccco",
        "ooleeeeso",
        "o olmmmso",
        "o olmmmso",
        "ooolmmmso",
        "  olmmmso",
        "  ommmsso",
        "   ooooo "]
KEY = {"o": (92, 58, 66), "c": (74, 40, 38), "e": (232, 212, 198), "l": (240, 224, 210), "m": (222, 198, 184), "s": (184, 150, 142)}


def mug():
    im = Image.new("RGBA", (9, 9))
    for y, row in enumerate(ROWS):
        for x, ch in enumerate(row):
            if ch in KEY:
                im.putpixel((x, y), KEY[ch] + (255,))
    return im
