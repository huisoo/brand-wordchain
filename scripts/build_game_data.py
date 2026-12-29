#!/usr/bin/env python3
"""
Build the playable brand-wordchain dataset (public/data/brands.json)
from the weekly GenRank.com snapshot (data/brands-snapshot.json).

Usage:
    python3 scripts/build_game_data.py

The output is compact JSON meant for the browser; it contains no API key
and no raw API payloads — only brand names, rank metadata and public
GenRank.com links.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT_PATH = ROOT / "data" / "brands-snapshot.json"
OUT_PATH = ROOT / "public" / "data" / "brands.json"

METHODOLOGY_VERSION = "1.0"
MIN_SCORE = 30.0
HANGUL_ONLY_RE = re.compile(r"^[가-힣]{2,8}$")

# Categories that are real consumer / service / software / product / org brands.
ALLOWED_EXACT = {
    "services",
    "software",
    "products",
    "organizations",
    "places-cafes",
    "places-workspaces",
    "places-entertainment",
    "places-study-cafes",
    "places-accommodations",
}
ALLOWED_PREFIXES = (
    "services-",
    "software-",
    "products-",
    "orgs-",
    "places-dining",
)

# Names that slipped in as generic concepts rather than brands.
GENERIC_NAMES = {
    "법무법인",
    "아이돌봄서비스",
    "보드게임카페",
    "방탈출",
    "노래방",
    "템플스테이",
    "전기기능사",
    "패러글라이딩",
}

# ---- Hangul helpers (must match src/hangul.js) ----------------------------
CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
L_TO_N = set("ㅏㅐㅗㅚㅜㅡ")
L_TO_ZERO = set("ㅑㅕㅖㅛㅠㅣ")
N_TO_ZERO = set("ㅑㅕㅖㅛㅠㅣ")


def dueum(syllable: str) -> str:
    """두음법칙: 려→여, 로→노, 녀→여 처럼 첫소리를 바꾼 대표 형태."""
    code = ord(syllable) - 0xAC00
    if code < 0 or code > 11171:
        return syllable
    cho_idx = code // 588
    jung_idx = (code % 588) // 28
    jong_idx = code % 28
    cho = CHO[cho_idx]
    jung = JUNG[jung_idx]
    new_cho = None
    if cho == "ㄹ":
        if jung in L_TO_ZERO:
            new_cho = "ㅇ"
        elif jung in L_TO_N:
            new_cho = "ㄴ"
    elif cho == "ㄴ" and jung in N_TO_ZERO:
        new_cho = "ㅇ"
    if new_cho is None:
        return syllable
    return chr(0xAC00 + CHO.index(new_cho) * 588 + jung_idx * 28 + jong_idx)


def allowed_category(key: str) -> bool:
    return key in ALLOWED_EXACT or key.startswith(ALLOWED_PREFIXES)


def week_label(week_start: str) -> str:
    """GenRank 주간 시작일(일요일) 다음 날(월요일)의 ISO 주차 라벨.

    2026-12-27(일) → 2026-53주 (2026-12-28 월요일이 속한 ISO 주차).
    """
    try:
        d = dt.date.fromisoformat(week_start) + dt.timedelta(days=1)
        iso = d.isocalendar()
        return f"{iso.year}-{iso.week:02d}주"
    except Exception:
        return ""


def main() -> None:
    snapshot = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    raw_brands = snapshot.get("brands", [])
    week_start = snapshot.get("weekStart") or ""
    methodology = str(snapshot.get("methodologyVersion") or "")

    kept: list[dict] = []
    removed_category = 0
    removed_name = 0
    removed_low_score = 0
    seen: set[str] = set()

    for b in raw_brands:
        name = (b.get("name") or "").strip()
        cat_key = b.get("categoryKey") or ""
        if not allowed_category(cat_key):
            removed_category += 1
            continue
        if (
            name in GENERIC_NAMES
            or not HANGUL_ONLY_RE.match(name)
            or name.endswith("앱")
            or "브랜드" in name
            or name in seen
        ):
            removed_name += 1
            continue
        score = b.get("score")
        if score is None or float(score) < MIN_SCORE:
            removed_low_score += 1
            continue
        seen.add(name)
        kept.append(b)

    # Sort by weekly GenRank score (recognizability), then category rank, then name.
    kept.sort(key=lambda x: (-(float(x.get("score") or 0)), int(x.get("rank") or 999), x["name"]))

    names = [b["name"] for b in kept]
    n = len(names)
    dueum_first_idx = defaultdict(list)
    dueum_last_idx = defaultdict(list)
    strict_first_idx = defaultdict(list)
    for i, name in enumerate(names):
        dueum_first_idx[dueum(name[0])].append(i)
        dueum_last_idx[dueum(name[-1])].append(i)
        strict_first_idx[name[0]].append(i)

    # Chainable: does the brand have at least one different brand to follow it?
    chainable_dueum = 0
    chainable_strict = 0
    dead_end = [False] * n
    for i, name in enumerate(names):
        last = name[-1]
        has_dueum = any(j != i for j in dueum_first_idx[dueum(last)])
        has_strict = any(j != i for j in strict_first_idx.get(last, []))
        chainable_dueum += 1 if has_dueum else 0
        chainable_strict += 1 if has_strict else 0
        dead_end[i] = not has_dueum

    slots = {(name[0], name[-1]) for name in names}

    # Bridge puzzles: (left, answer, right) with answer bridging left's last
    # syllable to right's first syllable. `strict` also requires the canonical
    # answer to match without 두음법칙 so it stays valid when the toggle is off.
    bridge_dueum = 0
    bridge_strict = 0
    answer_brands = set()

    def bridge_count(dueum_on: bool) -> tuple[int, set[int]]:
        total = 0
        answers: set[int] = set()
        first_idx = dueum_first_idx if dueum_on else strict_first_idx
        last_idx = dueum_last_idx if dueum_on else strict_first_idx_last

        def norm(s: str) -> str:
            return dueum(s) if dueum_on else s

        for x, name in enumerate(names):
            lefts = [a for a in last_idx.get(norm(name[0]), []) if a != x]
            rights = [b for b in first_idx.get(norm(name[-1]), []) if b != x]
            if not lefts or not rights:
                continue
            answers.add(x)
            for a in lefts:
                for b in rights:
                    if a != b:
                        total += 1
        return total, answers

    strict_first_idx_last = defaultdict(list)
    for i, name in enumerate(names):
        strict_first_idx_last[name[-1]].append(i)

    bridge_dueum, _ = bridge_count(True)
    bridge_strict, answer_brands = bridge_count(False)

    # Compact browser payload.
    brands_out = []
    for b in kept:
        brands_out.append(
            {
                "id": b["id"],
                "name": b["name"],
                "slug": b.get("slug") or b["name"],
                "rank": b.get("rank"),
                "prev": b.get("previousRank"),
                "score": round(float(b.get("score") or 0), 2),
                "catKey": b.get("categoryKey") or "",
                "catName": b.get("categoryName") or "",
                "url": b.get("url") or "",
                "catUrl": b.get("categoryUrl") or "",
            }
        )

    pct_dueum = round(100 * chainable_dueum / n, 1) if n else 0.0
    pct_strict = round(100 * chainable_strict / n, 1) if n else 0.0

    payload = {
        "source": "GenRank.com",
        "sourceUrl": "https://www.genrank.com/ko-kr",
        "apiDocsUrl": "https://www.genrank.com/data/api",
        "language": "ko",
        "weekStart": week_start,
        "weekLabel": week_label(week_start),
        "methodologyVersion": methodology,
        "scoreFormulaVersion": METHODOLOGY_VERSION,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "count": len(brands_out),
        "stats": {
            "inputCount": len(raw_brands),
            "chainablePct": pct_dueum,
            "chainablePctStrict": pct_strict,
            "slots": len(slots),
            "deadEnds": sum(1 for x in dead_end if x),
            "bridgePuzzles": bridge_dueum,
            "bridgePuzzlesStrict": bridge_strict,
            "bridgeAnswerBrands": len(answer_brands) if bridge_strict else 0,
            "minScore": MIN_SCORE,
        },
        "brands": brands_out,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    size_kb = OUT_PATH.stat().st_size / 1024

    print("=== brand-wordchain game dataset ===")
    print(f"Snapshot weekStart={week_start}  methodology={methodology}  input={len(raw_brands)}")
    print(f"  removed: category={removed_category}  name/dup={removed_name}  score<{MIN_SCORE:g}={removed_low_score}")
    print(f"Kept brands: {len(brands_out)}")
    print(f"Chainable (dueum): {chainable_dueum}/{n} ({pct_dueum}%)  |  strict: {chainable_strict}/{n} ({pct_strict}%)")
    print(f"Unique (first,last) slots: {len(slots)}")
    print(f"Dead-end (한방) brands: {payload['stats']['deadEnds']}")
    print(f"Bridge puzzles (left,answer,right): dueum={bridge_dueum:,}  strict={bridge_strict:,}  answer brands={len(answer_brands):,}")
    print(f"weekLabel: {payload['weekLabel']}")
    print(f"Output: {OUT_PATH} ({size_kb:.1f} KB)")

    if n < 800:
        print("ERROR: dataset too small (<800)", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
