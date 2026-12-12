"""Cut sprites from design/01-characters.png and design/03-ui-kit.png into frontend/public/sprites/.

The sheet has a flat light-gray background. Each crop is flood-filled from its border so only
background connected to the edge becomes transparent (interiors are protected by the outlines),
then trimmed to its bounding box and resized.

Usage: python3 scripts/cut-sprites.py   (needs Pillow)
"""
from collections import deque
from pathlib import Path

from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SHEETS = {"characters": ROOT / "design" / "01-characters.png", "kit": ROOT / "design" / "03-ui-kit.png"}
OUT = ROOT / "frontend" / "public" / "sprites"

BG = (213, 214, 214)
HARD = 22  # distance at or below which a border-connected pixel is background

# name: (left, top, right, bottom, max_width) in sheet pixels, from the characters sheet
SPRITES = {
    "dragon-asleep": (50, 120, 970, 715, 640),
    "dragon-peek": (1000, 120, 1915, 715, 640),
    "dragon-stirring": (1950, 60, 2850, 720, 640),
    "dragon-awake": (2860, 40, 3830, 730, 640),
    "thief-teal": (40, 820, 500, 1340, 260),
    "thief-teal-run": (520, 820, 1010, 1340, 260),
    "thief-orange": (1090, 820, 1510, 1340, 260),
    "thief-orange-run": (1505, 820, 1995, 1340, 260),
    "thief-purple": (2035, 800, 2450, 1340, 260),
    "thief-purple-run": (2440, 800, 2890, 1340, 260),
    "thief-yellow": (2915, 820, 3345, 1340, 260),
    "thief-yellow-run": (3345, 820, 3815, 1340, 260),
    "ghost": (60, 1410, 580, 2070, 260),
    "ghost-run": (700, 1410, 1300, 2070, 260),
    "coin": (1495, 1625, 1745, 1870, 96),
    "coin-pile": (1830, 1580, 2520, 1935, 360),
    "sack-empty": (2615, 1475, 3095, 1965, 200),
    "sack-full": (3175, 1385, 3835, 2090, 200),
}

# Icons from the UI kit (same flat gray background). Text-bearing elements are not cut:
# all text is rendered in HTML.
KIT_SPRITES = {
    "icon-grab": (2290, 1590, 2555, 1860, 128),
    "icon-peek": (2565, 1600, 2815, 1815, 128),
    "icon-flee": (2820, 1605, 3080, 1850, 128),
    "icon-lock": (3095, 1590, 3330, 1860, 128),
    "icon-wait": (3335, 1605, 3540, 1860, 128),
    "icon-check": (3545, 1590, 3805, 1865, 128),
}

# Full-bleed cave backdrop from the top of the UI kit (no keying).
BACKDROP = ("cave", (0, 0, 3840, 900), 1920)


def dist(c):
    return max(abs(c[0] - BG[0]), abs(c[1] - BG[1]), abs(c[2] - BG[2]))


def key_out(im):
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0))
        q.append((x, h - 1))
    for y in range(h):
        q.append((0, y))
        q.append((w - 1, y))
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if dist(px[x, y]) > HARD:
            continue
        px[x, y] = (0, 0, 0, 0)
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not seen[ny * w + nx]:
                q.append((nx, ny))
    # Soften the cut edge slightly.
    alpha = im.getchannel("A").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    im.putalpha(alpha)
    return im


def drop_border_fragments(im, min_share=0.05):
    """Remove small opaque pieces that touch the crop border (bits of neighbouring sprites)."""
    w, h = im.size
    a = im.getchannel("A").load()
    label = [0] * (w * h)
    comps = []  # (size, touches_border, pixels)
    for sy in range(h):
        for sx in range(w):
            if a[sx, sy] < 16 or label[sy * w + sx]:
                continue
            n = len(comps) + 1
            stack = [(sx, sy)]
            label[sy * w + sx] = n
            pixels = []
            border = False
            while stack:
                x, y = stack.pop()
                pixels.append((x, y))
                if x in (0, w - 1) or y in (0, h - 1):
                    border = True
                for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if 0 <= nx < w and 0 <= ny < h and a[nx, ny] >= 16 and not label[ny * w + nx]:
                        label[ny * w + nx] = n
                        stack.append((nx, ny))
            comps.append((len(pixels), border, pixels))
    if not comps:
        return im
    largest = max(c[0] for c in comps)
    px = im.load()
    for size, border, pixels in comps:
        if border and size < largest * min_share:
            for x, y in pixels:
                px[x, y] = (0, 0, 0, 0)
    return im


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    sheets = {k: Image.open(v).convert("RGBA") for k, v in SHEETS.items()}
    jobs = [(sheets["characters"], n, box) for n, box in SPRITES.items()]
    jobs += [(sheets["kit"], n, box) for n, box in KIT_SPRITES.items()]
    for sheet, name, (l, t, r, b, max_w) in jobs:
        im = drop_border_fragments(key_out(sheet.crop((l, t, r, b)).copy()))
        im = im.crop(im.getbbox())
        if im.width > max_w:
            im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
        im.save(OUT / f"{name}.webp", "WEBP", quality=88, method=6)
        print(f"{name}: {im.size}")

    name, box, width = BACKDROP
    cave = sheets["kit"].crop(box).convert("RGB")
    cave = cave.resize((width, round(cave.height * width / cave.width)), Image.LANCZOS)
    cave.save(OUT / f"{name}.webp", "WEBP", quality=80, method=6)
    print(f"{name}: {cave.size}")


if __name__ == "__main__":
    main()
