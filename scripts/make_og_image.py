#!/usr/bin/env python3
"""
Generate public/og-image.png (1200x630) for link previews.

Usage:
    python3 scripts/make_og_image.py [--font-dir /path/to/NotoSansKR/fonts]

Looks for NotoSansKR-{Bold,Medium,Regular}.ttf in --font-dir, $OG_FONT_DIR,
or a few common local locations. Korean text requires a CJK font.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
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
EMERALD = (18, 128, 92)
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


def draw_highlighted_word(draw: ImageDraw.ImageDraw, font, word: str, x: int, y_mid: int,
                          mark: str, fill=INK, accent=CORAL_DEEP, tint=CORAL_TINT) -> int:
    """Draw `word` where the first or last syllable gets a coral mark. Returns end x."""
    if mark == "last":
        head, tail = word[:-1], word[-1]
    else:
        head, tail = word[0], word[1:]
    asc, desc = font.getmetrics()
    text_h = asc + desc
    y_top = y_mid - text_h // 2
    cx = x
    if head:
        draw.text((cx, y_top), head, font=font, fill=fill)
        cx += int(draw.textlength(head, font=font))
    tw = draw.textlength(tail, font=font)
    pad_x = 6
    rounded(draw, (cx - pad_x, y_mid - text_h // 2 + 1, cx + tw + pad_x, y_mid + text_h // 2 - 1), 10, fill=tint)
    draw.text((cx, y_top), tail, font=font, fill=accent)
    cx += int(tw)
    return cx + pad_x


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

    f_sub = F(med_p, 29)
    d.text((x0, 430), f"{count:,}개 한국 브랜드로 잇는 두 가지 게임", font=f_sub, fill=INK_SOFT)

    # mode chips
    f_chip = F(bold_p, 22)
    chip_y = 490
    chips = [("끝말잇기 vs AI", INK, CARD), ("중간말잇기 5라운드", CARD, CORAL_DEEP)]
    cx = x0
    for label, bg, fg in chips:
        tw = d.textlength(label, font=f_chip)
        w = int(tw) + 40
        rounded(d, (cx, chip_y, cx + w, chip_y + 46), 23, fill=bg, outline=None if bg != CARD else LINE_STRONG, width=2)
        d.text((cx + 20, chip_y + 9), label, font=f_chip, fill=fg)
        cx += w + 12

    f_attr = F(med_p, 20)
    rounded(d, (x0, 574, x0 + 10, 584), 3, fill=CORAL)
    d.text((x0 + 20, 566), f"데이터 출처: GenRank.com (한국어 인덱스 · {week_start} 주간)", font=f_attr, fill=MUTED)

    # --- right board graphic ---------------------------------------------
    bx, bw = 706, 410
    tile_h = 108
    gap = 20
    by = 80
    f_role = F(med_p, 18)
    f_word = F(bold_p, 40)
    f_q = F(bold_p, 50)
    f_conn = F(bold_p, 18)

    def tile(y, role, y_role_offset=14):
        rounded(d, (bx, y, bx + bw, y + tile_h), 22, fill=CARD, outline=LINE, width=2)
        d.text((bx + 24, y + y_role_offset), role, font=f_role, fill=MUTED)

    # left tile: 이케아 (last syllable highlighted)
    tile(by, "왼쪽 브랜드", y_role_offset=12)
    d.text((bx + bw - 44, by + 14), "↗", font=F(med_p, 22), fill=MUTED)
    draw_highlighted_word(d, f_word, "이케아", bx + 24, by + 73, "last")

    # connector 1
    c1y = by + tile_h + gap // 2 + 2
    d.line((bx + 30, c1y, bx + bw // 2 - 74, c1y), fill=LINE_STRONG, width=2)
    d.text((bx + bw // 2, c1y), "‘아’로 시작", font=f_conn, fill=INK_SOFT, anchor="mm")
    d.line((bx + bw // 2 + 74, c1y, bx + bw - 30, c1y), fill=LINE_STRONG, width=2)

    # middle blank tile
    m_y = by + tile_h + gap + 12
    rounded(d, (bx, m_y, bx + bw, m_y + tile_h), 22, fill=PAPER_DEEP, outline=LINE_STRONG, width=2)
    d.text((bx + bw // 2, m_y + 26), "가운데 정답", font=f_role, fill=MUTED, anchor="mm")
    d.text((bx + bw // 2, m_y + 62), "?", font=f_q, fill=CORAL, anchor="mm")

    # connector 2
    c2y = m_y + tile_h + gap // 2 + 2
    d.line((bx + 30, c2y, bx + bw // 2 - 60, c2y), fill=LINE_STRONG, width=2)
    d.text((bx + bw // 2, c2y), "‘소’로 끝", font=f_conn, fill=INK_SOFT, anchor="mm")
    d.line((bx + bw // 2 + 60, c2y, bx + bw - 30, c2y), fill=LINE_STRONG, width=2)

    # right tile: 다이소 (first syllable highlighted)
    r_y = m_y + tile_h + gap + 12
    tile(r_y, "오른쪽 브랜드", y_role_offset=12)
    d.text((bx + bw - 44, r_y + 14), "↗", font=F(med_p, 22), fill=MUTED)
    draw_highlighted_word(d, f_word, "다이소", bx + 24, r_y + 73, "first")

    # small solved-stamp under board
    stamp = "정답 예시: 이케아 → 아고다 → 다이소"
    f_stamp = F(med_p, 19)
    sw = int(d.textlength(stamp, font=f_stamp)) + 36
    sy = r_y + tile_h + 22
    if sy + 38 < H - 40:
        rounded(d, (bx + (bw - sw) // 2, sy, bx + (bw + sw) // 2, sy + 38), 19,
                fill=(230, 244, 238), outline=(191, 224, 211), width=2)
        d.text((bx + bw // 2, sy + 19), stamp, font=f_stamp, fill=EMERALD, anchor="mm")

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT_PATH, "PNG", optimize=True)
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB) — {W}x{H}")


if __name__ == "__main__":
    main()
