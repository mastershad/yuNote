"""Renders the Google Play feature graphic (1024x500, no transparency).

Usage: python assets/branding/render_feature_graphic.py .
Writes assets/branding/feature-graphic-en.png and feature-graphic-ru.png.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(sys.argv[1])
SRC = ROOT / "assets/branding/yunote-icon-source.png"
OUT = ROOT / "assets/branding"
FONT = "C:/Windows/Fonts/Roboto-Regular.ttf"  # Apache 2.0

W, H = 1024, 500
EDGE = (0x16, 0x21, 0x2F)  # icon artwork edge colour (same as ic_launcher_background)
DEEP = (0x0A, 0x12, 0x1C)
WHITE = (0xF4, 0xF7, 0xFB)
MUTED = (0x9F, 0xB3, 0xC8)
ACCENT = (0x3D, 0x8B, 0xFF)

COPY = {
    "en": ("Offline notes & checklists", "No account, no cloud."),
    "ru": ("Заметки и списки офлайн", "Без аккаунта и облака."),
}


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def background():
    # Horizontal gradient: icon edge colour behind the artwork, deeper navy to the right.
    bg = Image.new("RGB", (W, H))
    px = bg.load()
    for x in range(W):
        c = lerp(EDGE, DEEP, min(1.0, max(0.0, (x - 300) / 724)))
        for y in range(H):
            px[x, y] = c
    # Soft blue glow behind the artwork.
    glow = Image.new("L", (W, H), 0)
    ImageDraw.Draw(glow).ellipse((40, 30, 440, 470), fill=110)
    glow = glow.filter(ImageFilter.GaussianBlur(90))
    blue = Image.new("RGB", (W, H), (0x1E, 0x5B, 0xD8))
    return Image.composite(blue, bg, glow)


def artwork(size):
    src = Image.open(SRC).convert("RGB")
    s = src.width
    m = int(s * 0.03)  # keep the neon glow, drop most of the dark margin
    tile = src.crop((m, m, s - m, s - m)).resize((size, size), Image.LANCZOS)
    # Feather the square edge into the background.
    mask = Image.new("L", (size, size), 0)
    inset = int(size * 0.035)
    ImageDraw.Draw(mask).rounded_rectangle(
        (inset, inset, size - inset, size - inset), radius=int(size * 0.2), fill=255
    )
    mask = mask.filter(ImageFilter.GaussianBlur(size * 0.025))
    return tile, mask


def bold_text(draw, xy, text, font, fill, weight):
    draw.text(xy, text, font=font, fill=fill, stroke_width=weight, stroke_fill=fill)


def render(lang):
    img = background()
    tile, mask = artwork(380)
    img.paste(tile, (70, (H - 380) // 2), mask)

    draw = ImageDraw.Draw(img)
    x = 485
    title_font = ImageFont.truetype(FONT, 118)
    line1_font = ImageFont.truetype(FONT, 38)
    line2_font = ImageFont.truetype(FONT, 32)
    line1, line2 = COPY[lang]

    bold_text(draw, (x, 120), "yuNote", title_font, WHITE, 3)
    draw.rounded_rectangle((x + 4, 268, x + 124, 274), radius=3, fill=ACCENT)
    bold_text(draw, (x + 2, 296), line1, line1_font, WHITE, 1)
    draw.text((x + 2, 352), line2, font=line2_font, fill=MUTED)

    # Fail loudly if any copy runs past the right safe margin.
    for text, font, y in ((line1, line1_font, 296), (line2, line2_font, 352)):
        right = draw.textbbox((x + 2, y), text, font=font)[2]
        assert right <= W - 40, f"{lang}: '{text}' ends at {right}px"

    out = OUT / f"feature-graphic-{lang}.png"
    img.convert("RGB").save(out, optimize=True)
    print(out, img.size, img.mode)


for lang in COPY:
    render(lang)
