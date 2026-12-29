#!/usr/bin/env python3
"""
Generate public/og-image.png (1200x630) for link previews.

Toss-style Light Clean theme: soft #F2F4F6 canvas, crisp white rounded cards
with hairline #E5E8EB borders, single #3182F6 blue accent, Pretendard/Noto Sans KR.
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

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT / "public" / "data" / "brands.json"
OUT_PATH = ROOT / "public" / "og-image.png"

W, H = 1200, 630

CANVAS = (242, 244, 246)   # #F2F4F6
CARD = (255, 255, 255)     # #FFFFFF
FILL = (249, 250, 251)     # #F9FAFB
LINE = (229, 232, 235)     # #E5E8EB
INK = (25, 31, 40)         # #191F28
INK_2 = (78, 89, 104)      # #4E5968
INK_3 = (139, 149, 161)    # #8B95A1

BLUE = (49, 130, 246)      # #3182F6
BLUE_WASH = (232, 243, 255)  # #E8F3FF
GREEN = (5, 150, 105)      # #059669
GREEN_FILL = (231, 248, 241)  # #E7F8F1
GREEN_LINE = (183, 228, 209)
RED = (240, 68, 82)        # #F04452
RED_FILL = (255, 235, 238)  # #FFEBEE
RED_LINE = (250, 199, 204)
CIRCLE = (236, 239, 242)   # #ECEFF2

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


def soft_shadow(img: Image.Image, box, radius: int, blur: int = 18, offset_y: int = 8, alpha: int = 26) -> None:
    """Whisper-soft drop shadow under a rounded card."""
    x0, y0, x1, y1 = box
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((x0, y0 + offset_y, x1, y1 + offset_y), radius=radius, fill=(25, 31, 40, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    img.alpha_composite(layer) if img.mode == "RGBA" else img.paste(layer, (0, 0), layer)


def pill(draw: ImageDraw.ImageDraw, x: int, y: int, text: str, font, fill, fg,
         pad_x: int = 18, height: int = 44) -> tuple[int, int]:
    tw = draw.textlength(text, font=font)
    w = int(tw) + pad_x * 2
    draw.rounded_rectangle((x, y, x + w, y + height), radius=height // 2, fill=fill)
    draw.text((x + pad_x, y + height // 2 - 1), text, font=font, fill=fg, anchor="lm")
    return w, height


def draw_word(draw: ImageDraw.ImageDraw, font, word: str, x: int, y_mid: int,
              mark_index: int | None = None, fill=INK, mark_fill=RED, mark_wash=RED_FILL) -> int:
    """Draw `word`; optionally highlight the syllable at `mark_index` with a soft red wash."""
    asc, desc = font.getmetrics()
    text_h = asc + desc
    y_top = y_mid - text_h // 2
    cx = x
    for i, ch in enumerate(word):
        tw = draw.textlength(ch, font=font)
        if mark_index is not None and i == mark_index:
            pad_x, pad_y = 6, 8
            box = (cx - pad_x, y_mid - text_h // 2 + pad_y - 2, cx + tw + pad_x, y_mid + text_h // 2 - pad_y + 2)
            draw.rounded_rectangle(box, radius=12, fill=mark_wash)
            draw.text((cx, y_top), ch, font=font, fill=mark_fill)
        else:
            draw.text((cx, y_top), ch, font=font, fill=fill)
        cx += int(tw)
    return cx


def choice_card(bold_p: str) -> Image.Image:
    """Right-hand clean white card with the 3 choice rows, drawn on an RGBA layer."""
    CW, CH = 478, 498
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)

    # card background
    d.rounded_rectangle((0, 0, CW - 1, CH - 1), radius=28, fill=CARD + (255,), outline=LINE + (255,), width=2)

    # header row
    f_head = F(bold_p, 22)
    d.text((26, 24), "3개 중 진짜 브랜드는?", font=f_head, fill=INK + (255,), anchor="la")
    f_pill = F(bold_p, 16)
    ptext = "15초"
    pw = int(d.textlength(ptext, font=f_pill)) + 28
    px = CW - 26 - pw
    d.rounded_rectangle((px, 20, px + pw, 20 + 34), radius=17, fill=BLUE_WASH + (255,))
    d.text((px + pw // 2, 36), ptext, font=f_pill, fill=BLUE + (255,), anchor="mm")

    rows = [
        {"letter": "A", "word": "다이소", "mark": None, "real": True},
        {"letter": "B", "word": "다잇소", "mark": 1, "real": False},
        {"letter": "C", "word": "다없소", "mark": 1, "real": False},
    ]

    rx, rw, rh, gap = 26, CW - 52, 116, 14
    top = 75
    f_letter = F(bold_p, 17)
    f_word = F(bold_p, 40)
    f_tag = F(bold_p, 16)

    for idx, row in enumerate(rows):
        y = top + idx * (rh + gap)
        if row["real"]:
            d.rounded_rectangle((rx, y, rx + rw, y + rh), radius=20, fill=GREEN_FILL + (255,), outline=GREEN_LINE + (255,), width=2)
        else:
            d.rounded_rectangle((rx, y, rx + rw, y + rh), radius=20, fill=FILL + (255,), outline=LINE + (255,), width=2)

        # letter circle (monochrome; green on the real row)
        cr = 19
        cx = rx + 22 + cr
        cy = y + rh // 2
        if row["real"]:
            d.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=GREEN + (255,))
            lfg = (255, 255, 255, 255)
        else:
            d.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=CIRCLE + (255,))
            lfg = INK_2 + (255,)
        d.text((cx, cy - 1), row["letter"], font=f_letter, fill=lfg, anchor="mm")

        # brand word
        draw_word(d, f_word, row["word"], rx + 74, cy + 1,
                  mark_index=row["mark"] if not row["real"] else None,
                  fill=INK + (255,), mark_fill=RED + (255,), mark_wash=RED_FILL + (255,))

        # tag pill
        tag = "진짜" if row["real"] else "짝퉁"
        tw = int(d.textlength(tag, font=f_tag)) + 30
        th = 36
        tx = rx + rw - tw - 16
        ty = cy - th // 2
        if row["real"]:
            tfill, tfg = GREEN + (255,), (255, 255, 255, 255)
        else:
            tfill, tfg = RED_FILL + (255,), RED + (255,)
        d.rounded_rectangle((tx, ty, tx + tw, ty + th), radius=th // 2, fill=tfill)
        d.text((tx + tw // 2, ty + th // 2 - 1), tag, font=f_tag, fill=tfg, anchor="mm")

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

    img = Image.new("RGBA", (W, H), CANVAS + (255,))
    d = ImageDraw.Draw(img)

    # ---- left column -------------------------------------------------------
    x0 = 72

    f_eyebrow = F(bold_p, 20)
    pill(d, x0, 86, f"GenRank.com · {week_label}", f_eyebrow, BLUE, (255, 255, 255), pad_x=22, height=46)

    f_title = F(bold_p, 84)
    d.text((x0 - 4, 172), "브랜드 말잇기", font=f_title, fill=INK, anchor="la")

    f_sub = F(med_p, 26)
    d.text((x0, 300), f"{count:,}개 한국 브랜드 · 진짜는 딱 하나", font=f_sub, fill=INK_2, anchor="la")

    # crisp source attribution
    f_attr = F(bold_p, 19)
    f_attr_med = F(med_p, 19)
    ay = 392
    label = "데이터 출처: "
    link = "GenRank.com"
    lw = d.textlength(label, font=f_attr_med)
    gx = x0 + 18 + int(lw)
    gw = d.textlength(link, font=f_attr)
    total_w = int(lw + gw) + 36
    d.rounded_rectangle((x0, ay, x0 + total_w, ay + 44), radius=12, fill=CARD, outline=LINE, width=2)
    d.text((x0 + 18, ay + 22 - 1), label, font=f_attr_med, fill=INK_3, anchor="lm")
    d.text((gx, ay + 22 - 1), link, font=f_attr, fill=BLUE, anchor="lm")

    # ---- right card --------------------------------------------------------
    card_w, card_h = 478, 498
    cx0, cy0 = W - 72 - card_w, 66
    soft_shadow(img, (cx0, cy0, cx0 + card_w, cy0 + card_h), 28)
    board = choice_card(bold_p)
    img.paste(board, (cx0, cy0), board)
    d = ImageDraw.Draw(img)

    out = img.convert("RGB")
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    out.save(OUT_PATH, "PNG", optimize=True)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB) — {W}x{H}")


if __name__ == "__main__":
    main()
