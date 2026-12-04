"""Turns raw phone captures into Google Play phone screenshots.

Usage: python scripts/screenshots/crop.py <raw dir> <out dir>
Reads <raw dir>/<lang>-<n>-<name>.png (1440x3200 from the Galaxy S20 Ultra),
writes <out dir>/<locale>/<n>-<name>.png at 1546x3090 (Play allows up to 2:1).

- Drops the status bar (time, notification icons, battery of the phone).
- Paints out the Samsung Edge panel handle on the right edge.
- Play accepts at most 2:1, so the edge columns are extended to the sides;
  the app's edges are plain background, so the extension is invisible.
"""
import sys
from pathlib import Path

from PIL import Image

RAW, OUT = Path(sys.argv[1]), Path(sys.argv[2])
LOCALES = {"en": "en-US", "ru": "ru-RU"}
STATUS_BAR = 110  # px at 1440 wide; icons end around y=90
HANDLE = (1418, 1050, 1440, 1700)  # x0, y0, x1, y1 of the Edge panel handle


def process(path: Path) -> Image.Image:
    im = Image.open(path).convert("RGB")
    assert im.size == (1440, 3200), f"{path.name}: unexpected size {im.size}"
    px = im.load()
    x0, y0, x1, y1 = HANDLE
    for y in range(y0, y1):
        for x in range(x0, x1):
            px[x, y] = px[x0 - 3, y]
    im = im.crop((0, STATUS_BAR, im.width, im.height))
    pad = (im.height // 2 - im.width + 1) // 2
    out = Image.new("RGB", (im.width + 2 * pad, im.height))
    out.paste(im, (pad, 0))
    out.paste(im.crop((0, 0, 1, im.height)).resize((pad, im.height)), (0, 0))
    out.paste(im.crop((im.width - 1, 0, im.width, im.height)).resize((pad, im.height)), (pad + im.width, 0))
    w, h = out.size
    assert h <= 2 * w and w <= 2 * h and min(w, h) >= 320 and max(w, h) <= 3840, out.size
    return out


for path in sorted(RAW.glob("*-*-*.png")):
    lang, rest = path.stem.split("-", 1)
    target = OUT / LOCALES[lang] / f"{rest}.png"
    target.parent.mkdir(parents=True, exist_ok=True)
    process(path).save(target, optimize=True)
    print(target, Image.open(target).size)
