#!/usr/bin/env python3
"""
Generate public/og-image.png (1200x630) for link previews.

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
PAPER = (250, 248, 244)
CARD = (255, 255, 255)
INK = (24, 24, 27)
INK_SOFT = (63, 59, 54)
MUTED = (110, 104, 94)
LINE = (229, 225, 216)
LINE_STRONG = (211, 205, 192)
CORAL = (232, 76, 61)
CORAL_DEEP = (201, 58, 44)
CORAL_TINT = (253, 236, 233)
CORAL_LINE = (246, 201, 194)
EMERALD = (18, 128, 92)
EMERALD_TINT = (230, 244, 238)
EMERALD_LINE = (191, 224, 211)
EMERALD_WASH = (247, 251, 249)
PAPER_DEEP = (241, 236, 226)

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


def draw_logo(img: Image.Image, x: int, y: int, size: int = 54) -> None:
    d = ImageDraw.Draw(img)
    rounded(d, (x, y, x + size, y + size), int(size * 0.29), fill=CORAL)
    pad = int(size * 0.17)
    tw = int(size * 0.34)
    th = int(size * 0.48)
    ty = y + (size - th) // 2
    rounded(d, (x + pad, ty, x + pad + tw, ty + th), int(size * 0.09), fill=PAPER)
    rounded(d, (x + pad + int(size * 0.27), ty, x + pad + int(size * 0.27) + tw, ty + th),
            int(size * 0.09), fill=INK, outline=PAPER, width=max(2, size // 24))
    r = max(2, int(size * 0.055))
    cx = x + pad + int(size * 0.27) + tw // 2
    cy = ty + th // 2
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=PAPER)


def draw_word(draw: ImageDraw.ImageDraw, font, word: str, x: int, y_mid: int,
              mark_index: int | None = None, fill=INK, accent=CORAL_DEEP, tint=CORAL_TINT) -> int:
    """Draw `word`, optionally highlighting the syllable at `mark_index`. Returns end x."""
    asc, desc = font.getmetrics()
    text_h = asc + desc
    y_top = y_mid - text_h // 2
    cx = x
    for i, ch in enumerate(word):
        tw = draw.textlength(ch, font=font)
        if mark_index is not None and i == mark_index:
            pad = 5
            rounded(draw, (cx - pad, y_mid - text_h // 2 + 1, cx + tw + pad, y_mid + text_h // 2 - 1), 9, fill=tint)
            draw.text((cx, y_top), ch, font=font, fill=accent)
        else:
            draw.text((cx, y_top), ch, font=font, fill=fill)
        cx += int(tw)
    return cx


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--font-dir", default=None)
    args = parser.parse_args()

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    count = data.get("count", 1320)
    week_label = data.get("weekLabel", "2026-53주")
    week_start = data.get("weekStart", "2026-12-27")

    bold_p = find_font("bold", args.font_dir)
    med_p = find_font("medium", args.font_dir)

    img = Image.new("RGB", (W, H), PAPER)
    d = ImageDraw.Draw(img)

    # subtle frame accent
    rounded(d, (40, 40, W - 40, H - 40), 34, outline=LINE, width=2)

    # --- left column -------------------------------------------------------
    x0 = 84
    draw_logo(img, x0, 84, 52)
    f_eyebrow = F(med_p, 23)
    d.text((x0 + 68, 96), f"GenRank.com Dev Contest 2027 · {week_label}", font=f_eyebrow, fill=MUTED)

    f_title = F(bold_p, 104)
    d.text((x0 - 4, 168), "브랜드", font=f_title, fill=INK)
    d.text((x0 - 4, 282), "말잇기", font=f_title, fill=CORAL)

    f_sub = F(med_p, 28)
    d.text((x0, 430), f"{count:,}개 한국 브랜드로 노는 삼지선다 끝말잇기", font=f_sub, fill=INK_SOFT)

    # mode chips
    f_chip = F(bold_p, 22)
    chip_y = 490
    chips = [("진짜 1개 vs 짝푸 2개", INK, CARD, None), ("하트 3개 · 15초", CORAL_DEEP, CARD, LINE_STRONG)]
    cx = x0
    for label, fg, bg, outline in chips:
        tw = d.textlength(label, font=f_chip)
        w = int(tw) + 40
        rounded(d, (cx, chip_y, cx + w, chip_y + 46), 23, fill=bg, outline=outline, width=2 if outline else 0)
        d.text((cx + 20, chip_y + 9), label, font=f_chip, fill=fg)
        cx += w + 12

    f_attr = F(med_p, 20)
    rounded(d, (x0, 574, x0 + 10, 584), 3, fill=CORAL)
    d.text((x0 + 20, 566), f"데이터 출처: GenRank.com (한국어 인덱스 · {week_start} 주간)", font=f_attr, fill=MUTED)

    # --- right board: 삼지선다 choice cards -------------------------------
    bx, bw = 706, 410

    f_head = F(bold_p, 24)
    d.text((bx + 4, 86), "3개 중 진짜 브랜드는?", font=f_head, fill=INK)
    # 15초 pill on the right of the header
    f_pill = F(bold_p, 18)
    pill_label = "15초"
    pw = int(d.textlength(pill_label, font=f_pill)) + 26
    rounded(d, (bx + bw - pw - 4, 84, bx + bw - 4, 84 + 34), 17, fill=CORAL_TINT, outline=CORAL_LINE, width=2)
    d.text((bx + bw - 4 - pw // 2 - 13, 91), pill_label, font=f_pill, fill=CORAL_DEEP)

    card_h = 94
    gap = 14
    top = 138
    f_letter = F(bold_p, 22)
    f_word = F(bold_p, 40)
    f_tag = F(bold_p, 17)

    # A = 진짜 다이소, B = 짝푸 다잇소, C = 짝푸 다없소
    cards = [
        {"letter": "A", "word": "다이소", "mark": None, "real": True},
        {"letter": "B", "word": "다잇소", "mark": 1, "real": False},
        {"letter": "C", "word": "다없소", "mark": 1, "real": False},
    ]

    for idx, card in enumerate(cards):
        y = top + idx * (card_h + gap)
        if card["real"]:
            rounded(d, (bx, y, bx + bw, y + card_h), 20, fill=EMERALD_WASH, outline=EMERALD, width=3)
        else:
            rounded(d, (bx, y, bx + bw, y + card_h), 20, fill=CARD, outline=LINE_STRONG, width=2)

        # letter circle
        cx_c = bx + 40
        cy_c = y + card_h // 2
        r = 20
        if card["real"]:
            d.ellipse((cx_c - r, cy_c - r, cx_c + r, cy_c + r), fill=EMERALD)
            d.text((cx_c, cy_c), card["letter"], font=f_letter, fill=CARD, anchor="mm")
        else:
            d.ellipse((cx_c - r, cy_c - r, cx_c + r, cy_c + r), fill=PAPER_DEEP)
            d.text((cx_c, cy_c), card["letter"], font=f_letter, fill=INK_SOFT, anchor="mm")

        # brand name
        draw_word(d, f_word, card["word"], bx + 74, y + card_h // 2 + 2,
                  mark_index=card["mark"] if not card["real"] else None,
                  fill=INK, accent=CORAL_DEEP, tint=CORAL_TINT)

        # tag pill
        tag = "진짜 ✓" if card["real"] else "짝푸"
        tw = d.textlength(tag, font=f_tag)
        tw_box = int(tw) + 26
        tx0 = bx + bw - tw_box - 20
        ty0 = y + card_h // 2 - 15
        if card["real"]:
            rounded(d, (tx0, ty0, tx0 + tw_box, ty0 + 30), 15, fill=EMERALD_TINT, outline=EMERALD_LINE, width=2)
            d.text((tx0 + tw_box // 2, ty0 + 15), tag, font=f_tag, fill=EMERALD, anchor="mm")
        else:
            rounded(d, (tx0, ty0, tx0 + tw_box, ty0 + 30), 15, fill=CORAL_TINT, outline=CORAL_LINE, width=2)
            d.text((tx0 + tw_box // 2, ty0 + 15), tag, font=f_tag, fill=CORAL_DEEP, anchor="mm")

    # solved stamp under the cards
    stamp = "진짜는 ‘다이소’! 짝푸는 ‘다잇소’ · ‘다없소’"
    f_stamp = F(med_p, 17)
    sw = int(d.textlength(stamp, font=f_stamp)) + 34
    sy = top + 3 * card_h + 2 * gap + 20
    if sy + 38 < H - 44:
        rounded(d, (bx + (bw - sw) // 2, sy, bx + (bw + sw) // 2, sy + 38), 19,
                fill=EMERALD_TINT, outline=EMERALD_LINE, width=2)
        d.text((bx + bw // 2, sy + 19), stamp, font=f_stamp, fill=EMERALD, anchor="mm")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT_PATH, "PNG", optimize=True)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB) — {W}x{H}")


if __name__ == "__main__":
    main()
