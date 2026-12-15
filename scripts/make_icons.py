#!/usr/bin/env python3
"""Generate the Formula Pal extension icons (16/48/128 px).

Draws a rounded-rect gradient tile with a white radical/sum glyph, then
downsamples from a high-resolution master so small sizes stay crisp.
Run:  python3 scripts/make_icons.py
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "extension", "icons")
S = 1024  # master size


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def find_font(size):
    candidates = [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/SFNS.ttf",
        "/Library/Fonts/Arial Bold.ttf",
    ]
    for c in candidates:
        if os.path.exists(c):
            try:
                return ImageFont.truetype(c, size)
            except Exception:
                pass
    return ImageFont.load_default()


def make_master():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    # vertical/diagonal gradient
    grad = Image.new("RGB", (S, S))
    d = grad.load()
    c1, c2 = (79, 140, 255), (157, 123, 255)
    for y in range(S):
        for x in range(0, S, 4):  # step for speed
            t = (x + y) / (2 * S)
            col = lerp(c1, c2, t)
            for dx in range(4):
                if x + dx < S:
                    d[x + dx, y] = col
    # rounded-rect mask
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    img.paste(grad, (0, 0), mask)

    draw = ImageDraw.Draw(img)
    # radical glyph  √x  -> use a "√" plus a small x
    font = find_font(int(S * 0.62))
    glyph = "√"
    bbox = draw.textbbox((0, 0), glyph, font=font)
    gw, gh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((S - gw) / 2 - bbox[0], (S - gh) / 2 - bbox[1] - S * 0.02),
              glyph, font=font, fill=(255, 255, 255, 255))
    font2 = find_font(int(S * 0.34))
    draw.text((S * 0.60, S * 0.42), "x", font=font2, fill=(255, 255, 255, 235))
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    master = make_master()
    for size in (16, 48, 128):
        master.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"icon{size}.png"))
    print("wrote icons to", os.path.abspath(OUT))


if __name__ == "__main__":
    main()
