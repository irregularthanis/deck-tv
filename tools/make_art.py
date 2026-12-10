#!/usr/bin/env python3
"""Draw the Steam library artwork for the two entries into deck/art/.

Plain tiles: the service's colour, a play symbol and its name. Run on the
desktop (needs Pillow and Noto Sans); the PNGs are committed.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

FONT = "/usr/share/fonts/noto/NotoSans-Black.ttf"
OUT = Path(__file__).resolve().parent.parent / "deck" / "art"

APPS = {
    "youtube": {"name": "YouTube", "top": (230, 33, 23), "bottom": (120, 10, 8)},
    "twitch": {"name": "Twitch", "top": (145, 70, 255), "bottom": (60, 20, 120)},
}

# Steam's file suffixes and sizes for a shortcut's artwork.
SIZES = {
    "p": (600, 900),       # portrait capsule (library grid)
    "": (920, 430),        # wide capsule (recent games)
    "_hero": (1920, 620),  # banner on the game's page
    "_logo": (800, 300),   # logo over the banner, transparent
    "_icon": (256, 256),   # shortcut icon
}


def gradient(size, top, bottom):
    w, h = size
    img = Image.new("RGB", size)
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(h - 1, 1)
        draw.line([(0, y), (w, y)], fill=tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    return img


def play_symbol(draw, cx, cy, r, fill):
    draw.polygon([(cx - r * 0.6, cy - r), (cx - r * 0.6, cy + r), (cx + r, cy)], fill=fill)


def fitted_font(text, max_w, max_h):
    size = max_h
    while size > 8:
        font = ImageFont.truetype(FONT, size)
        l, t, r, b = font.getbbox(text)
        if r - l <= max_w and b - t <= max_h:
            return font
        size -= 2
    return ImageFont.truetype(FONT, 8)


def text_centered(draw, text, cx, cy, max_w, max_h, fill):
    font = fitted_font(text, max_w, max_h)
    draw.text((cx, cy), text, font=font, fill=fill, anchor="mm")


def draw(app, suffix, size):
    w, h = size
    white = (255, 255, 255)
    if suffix == "_logo":
        img = Image.new("RGBA", size, (0, 0, 0, 0))
        text_centered(ImageDraw.Draw(img), app["name"], w / 2, h / 2, w * 0.95, h * 0.7, white)
        return img
    img = gradient(size, app["top"], app["bottom"])
    d = ImageDraw.Draw(img)
    if suffix == "_icon":
        play_symbol(d, w * 0.52, h / 2, w * 0.3, white)
    elif suffix == "p":
        play_symbol(d, w / 2, h * 0.38, w * 0.18, white)
        text_centered(d, app["name"], w / 2, h * 0.66, w * 0.85, h * 0.12, white)
    elif suffix == "":
        play_symbol(d, w * 0.17, h / 2, h * 0.18, white)
        text_centered(d, app["name"], w * 0.62, h / 2, w * 0.52, h * 0.3, white)
    # the hero stays a plain gradient: Steam draws the logo over it
    return img


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for key, app in APPS.items():
        for suffix, size in SIZES.items():
            draw(app, suffix, size).save(OUT / f"{key}{suffix}.png", optimize=True)
            print(OUT / f"{key}{suffix}.png")


if __name__ == "__main__":
    main()
