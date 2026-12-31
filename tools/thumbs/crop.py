"""Crops each still in public/thumbs to the figure and its equipment, square, with a little margin. Safe to re-run."""
import glob, sys
from PIL import Image

SIZE = 128
for f in glob.glob("public/thumbs/*.webp"):
    im = Image.open(f).convert("RGBA")
    box = im.getchannel("A").point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        continue
    l, t, r, b = box
    side = max(r - l, b - t)
    pad = int(side * 0.08)
    side += 2 * pad
    cx, cy = (l + r) // 2, (t + b) // 2
    square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    square.paste(im.crop((cx - side // 2, cy - side // 2, cx - side // 2 + side, cy - side // 2 + side)), (0, 0))
    square.resize((SIZE, SIZE), Image.LANCZOS).save(f, "WEBP", quality=74, method=6)
print("cropped")
