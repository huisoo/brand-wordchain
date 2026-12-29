#!/usr/bin/env python3
"""
Generate public/og-image.png (1200x630) for link previews.

Arcade Neo-Brutalism theme: bright dot-grid canvas, thick black borders,
hard offset shadows, electric yellow / mint / hot pink palette.
Showcases the single 삼지선다 끝말잇기 mode: 다이소? 다잇소? 다없소?

Usage:
    python3 scripts/make_og_image.py [--font-dir /path/to/NotoSansKR/fonts]

Looks for NotoSansKR-{Bold,Medium,Regular}.ttf in --font-dir, $OG_FONT_DIR,
or a few common local locations. Korean text requires a CJK font.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "public" / "data" / "brands.json"
OUT_PATH = ROOT / "public" / "og-image.png"

W, H = 1200, 630

CANVAS = (244, 247, 255)   # #F4F7FF
DOT = (208, 213, 226)      # crisp grid dots
INK = (17, 17, 17)         # #111111
CARD = (255, 255, 255)
INK_SOFT = (43, 43, 51)
MUTED = (75, 85, 99)
YELLOW = (255, 225, 53)    # #FFE135
YELLOW_WASH = (255, 251, 224)
MINT = (0, 217, 126)       # #00D97E
MINT_WASH = (217, 255, 238)
PINK = (255, 71, 126)      # #FF477E
PINK_WASH = (255, 227, 236)
CYAN = (56, 189, 248)      # #38BDF8
CYAN_WASH = (224, 242, 254)

FONT_CANDIDATES = [
    os.environ.get("OG_FONT_DIR", ""),
    "/workspace/career/build/fonts",
    str(ROOT / "scripts" / "fonts"),
    "/usr/share/fonts/pickle-hwp",
    "/usr/share/fonts/truetype/nanum",
]


def find_font(weight: str, extra_dir: str | None) -> str:
    names = {
        "bold": ["NotoSansKR-Bold.ttf", "NotoSansCJKkr-Bold.otf", "NanumGothic-Bold.ttf"],
        "medium": ["NotoSansKR-Medium.ttf", "NotoSansKR-Regular.ttf", "NotoSansCJKkr-Regular.otf", "NanumGothic-Regular.ttf"],
        "regular": ["NotoSansKR-Regular.ttf", "NotoSansCJKkr-Regular.otf", "NanumGothic-Regular.ttf"],
    }[weight]
    dirs = ([extra_dir] if extra_dir else []) + FONT_CANDIDATES
    for d in dirs:
        if not d:
            continue
        for n in names:
            p = Path(d) / n
            if p.exists():
                return str(p)
    raise SystemExit("ERROR: Korean font not found. Pass --font-dir with NotoSansKR-*.ttf")


def F(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def rounded(draw: ImageDraw.ImageDraw, box, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=width)


def hard_card(draw: ImageDraw.ImageDraw, box, radius, fill, outline=INK, border=4, shadow=6):
    """Neo-brutalist card: black hard offset shadow + fill + thick black border."""
    x0, y0, x1, y1 = box
    rounded(draw, (x0 + shadow, y0 + shadow, x1 + shadow, y1 + shadow), radius, fill=INK)
    rounded(draw, box, radius, fill=fill, outline=outline, width=border)


def sticker_pill(draw: ImageDraw.ImageDraw, x: int, y: int, text: str, font, fill, fg=INK,
                 border=3, shadow=4, pad_x: int = 18, height: int = 44, radius: int | None = None) -> tuple[int, int]:
    """Draw a neo-brutalist pill starting at (x, y). Returns (width, height)."""
    tw = draw.textlength(text, font=font)
    w = int(tw) + pad_x * 2
    r = radius if radius is not None else height // 2
    rounded(draw, (x + shadow, y + shadow, x + w + shadow, y + height + shadow), r, fill=INK)
    rounded(draw, (x, y, x + w, y + height), r, fill=fill, outline=INK, width=border)
    draw.text((x + pad_x, y + height // 2), text, font=font, fill=fg, anchor="lm")
    return w, height


def draw_dots(img: Image.Image, box, step: int = 26, radius: float = 2.0, color=DOT) -> None:
    d = ImageDraw.Draw(img)
    x0, y0, x1, y1 = box
    y = y0 + 10
    row = 0
    while y < y1:
        x = x0 + 14 + (step // 2 if row % 2 else 0)
        while x < x1:
            d.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)
            x += step
        y += step
        row += 1


def draw_word(draw: ImageDraw.ImageDraw, font, word: str, x: int, y_mid: int,
              mark_index: int | None = None, fill=INK) -> int:
    """Draw `word`; optionally highlight the syllable at `mark_index` with a pink sticker box."""
    asc, desc = font.getmetrics()
    text_h = asc + desc
    y_top = y_mid - text_h // 2
    cx = x
    for i, ch in enumerate(word):
        tw = draw.textlength(ch, font=font)
        if mark_index is not None and i == mark_index:
            pad_x, pad_y = 5, 4
            box = (cx - pad_x + 3, y_mid - text_h // 2 + pad_y + 4, cx + tw + pad_x + 3, y_mid + text_h // 2 - pad_y + 4)
            rounded(draw, box, 9, fill=INK)
            box2 = (cx - pad_x, y_mid - text_h // 2 + pad_y, cx + tw + pad_x, y_mid + text_h // 2 - pad_y)
            rounded(draw, box2, 9, fill=PINK, outline=INK, width=3)
            draw.text((cx, y_top), ch, font=font, fill=INK)
        else:
            draw.text((cx, y_top), ch, font=font, fill=fill)
        cx += int(tw)
    return cx


def tilted_board(bold_p: str) -> Image.Image:
    """Right-hand tilted white board with the 3 choice cards, drawn on an RGBA layer."""
    LW, LH = 480, 452
    layer = Image.new("RGBA", (LW, LH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # header row
    f_head = F(bold_p, 24)
    d.text((14, 8), "3개 중 진짜 브랜드는?", font=f_head, fill=INK + (255,))
    f_pill = F(bold_p, 17)
    pill_label = "15초"
    pw = int(d.textlength(pill_label, font=f_pill)) + 26
    px = LW - 14 - pw
    sticker_pill(d, px, 4, pill_label, f_pill, YELLOW + (255,), border=3, shadow=3,
                 pad_x=13, height=32)

    card_x, card_w, card_h, gap = 14, 430, 92, 14
    top = 52
    f_letter = F(bold_p, 21)
    f_word = F(bold_p, 40)
    f_tag = F(bold_p, 17)

    cards = [
        {"letter": "A", "word": "다이소", "mark": None, "real": True},
        {"letter": "B", "word": "다잇소", "mark": 1, "real": False},
        {"letter": "C", "word": "다없소", "mark": 1, "real": False},
    ]

    for idx, card in enumerate(cards):
        y = top + idx * (card_h + gap)
        box = (card_x, y, card_x + card_w, y + card_h)
        if card["real"]:
            hard_card(d, box, 18, MINT + (255,), border=4, shadow=6)
        else:
            hard_card(d, box, 18, CARD + (255,), border=4, shadow=6)

        # letter badge (chunky rounded square)
        lb = 44
        lx = card_x + 16
        ly = y + (card_h - lb) // 2
        if card["real"]:
            lfill, lfg = INK + (255,), YELLOW + (255,)
        else:
            lfill, lfg = CYAN + (255,), INK + (255,)
        rounded(d, (lx + 3, ly + 3, lx + lb + 3, ly + lb + 3), 12, fill=INK + (255,))
        rounded(d, (lx, ly, lx + lb, ly + lb), 12, fill=lfill, outline=INK + (255,), width=3)
        d.text((lx + lb // 2, ly + lb // 2), card["letter"], font=f_letter, fill=lfg, anchor="mm")

        # word
        draw_word(d, f_word, card["word"], card_x + 76, y + card_h // 2 + 1,
                  mark_index=card["mark"] if not card["real"] else None, fill=INK + (255,))

        # tag
        tag = "진짜 ✓" if card["real"] else "짝푸"
        tw = d.textlength(tag, font=f_tag)
        th = 32
        tw_box = int(tw) + 24
        tx = card_x + card_w - tw_box - 16
        ty = y + (card_h - th) // 2
        if card["real"]:
            tfill, tfg = INK + (255,), YELLOW + (255,)
        else:
            tfill, tfg = PINK + (255,), INK + (255,)
        rounded(d, (tx + 3, ty + 3, tx + tw_box + 3, ty + th + 3), th // 2, fill=INK + (255,))
        rounded(d, (tx, ty, tx + tw_box, ty + th), th // 2, fill=tfill, outline=INK + (255,), width=3)
        d.text((tx + tw_box // 2, ty + th // 2), tag, font=f_tag, fill=tfg, anchor="mm")

    # solved stamp
    stamp = "진짜는 ‘다이소’! 짝푸는 ‘다잇소’ · ‘다없소’"
    f_stamp = F(bold_p, 17)
    sw = int(d.textlength(stamp, font=f_stamp)) + 34
    sx = (LW - sw) // 2
    sy = top + 3 * card_h + 2 * gap + 16
    sticker_pill(d, sx, sy, stamp, f_stamp, YELLOW + (255,), border=3, shadow=4,
                 pad_x=17, height=36)

    return layer


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--font-dir", default=None)
    args = parser.parse_args()

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    count = data.get("count", 1320)
    week_label = data.get("weekLabel", "2026-53주")

    bold_p = find_font("bold", args.font_dir)
    med_p = find_font("medium", args.font_dir)

    img = Image.new("RGB", (W, H), CANVAS)
    d = ImageDraw.Draw(img)
    draw_dots(img, (0, 0, W, H))

    # ---- outer panel: hard black shadow + thick black frame ----------------
    panel = (26, 24, 1150, 596)
    rounded(d, (panel[0] + 12, panel[1] + 12, panel[2] + 12, panel[3] + 12), 28, fill=INK)
    rounded(d, panel, 28, fill=CANVAS)
    draw_dots(img, (panel[0] + 4, panel[1] + 4, panel[2] - 4, panel[3] - 4))
    rounded(d, panel, 28, outline=INK, width=6)

    # ---- left column -------------------------------------------------------
    x0 = 74

    # chunky yellow badge
    f_eyebrow = F(bold_p, 21)
    sticker_pill(d, x0, 62, f"GenRank.com Dev Contest 2027 · {week_label}", f_eyebrow, YELLOW,
                 border=4, shadow=5, pad_x=22, height=50)

    # huge title: 브랜드 / 말잇기 (tilted yellow highlighter behind 말잇기)
    f_title = F(bold_p, 106)
    d.text((x0 - 6, 146), "브랜드", font=f_title, fill=INK, anchor="la")

    title2_x, title2_y = x0 - 6, 268
    bbox = d.textbbox((title2_x, title2_y), "말잇기", font=f_title, anchor="la")
    bx0, by0, bx1, by1 = bbox
    pad_x, pad_top, pad_bottom = 20, 12, 8
    hw = (bx1 - bx0) + pad_x * 2
    hh = (by1 - by0) + pad_top + pad_bottom
    box_layer = Image.new("RGBA", (hw + 60, hh + 60), (0, 0, 0, 0))
    bd = ImageDraw.Draw(box_layer)
    rounded(bd, (36 + 8, 36 + 8, 36 + hw + 8, 36 + hh + 8), 22, fill=INK + (255,))
    rounded(bd, (36, 36, 36 + hw, 36 + hh), 22, fill=YELLOW + (255,), outline=INK + (255,), width=5)
    box_rot = box_layer.rotate(-3, resample=Image.BICUBIC, expand=True)
    bcx = (bx0 + bx1) // 2 - pad_x + pad_x  # center of the padded box
    bcx = bx0 - pad_x + hw // 2
    bcy = by0 - pad_top + hh // 2
    img.paste(box_rot, (int(bcx - box_rot.width / 2), int(bcy - box_rot.height / 2)), box_rot)
    d = ImageDraw.Draw(img)
    d.text((title2_x, title2_y), "말잇기", font=f_title, fill=INK, anchor="la")

    # subtitle
    f_sub = F(bold_p, 27)
    d.text((x0, 476), f"{count:,}개 한국 브랜드 · 삼지선다 끝말잇기", font=f_sub, fill=INK, anchor="la")

    # crisp source line as a sticker pill
    f_attr = F(bold_p, 21)
    sticker_pill(d, x0, 524, "출처: GenRank.com", f_attr, CARD, border=3, shadow=4,
                 pad_x=18, height=42)

    # ---- right board: tilted white neo-brutalist choice board --------------
    board = tilted_board(bold_p)
    board_rot = board.rotate(-2, resample=Image.BICUBIC, expand=True)
    cx, cy = 892, 312
    img.paste(board_rot, (int(cx - board_rot.width / 2), int(cy - board_rot.height / 2)), board_rot)

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT_PATH, "PNG", optimize=True)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB) — {W}x{H}")


if __name__ == "__main__":
    main()
