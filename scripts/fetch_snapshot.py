#!/usr/bin/env python3
"""
Fetch a weekly snapshot of Korean brands from GenRank.com API v2
and build the word-chain dictionary JSON for brand-wordchain.

Reads GENRANK_API_KEY from environment only. Never writes the key anywhere.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BASE = "https://www.genrank.com/api/v2"
ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
RAW_CATS = DATA_DIR / "raw_categories.json"
OUT_SNAPSHOT = DATA_DIR / "brands-snapshot.json"

TARGET_LEVEL2 = [
    # Services (consumer-facing well-known brands)
    "services-financial",
    "services-travel",
    "services-education",
    "services-beauty",
    "services-fitness",
    "services-home",
    "services-auto",
    "services-pets",
    "places-dining",
    # Software & Apps
    "software-ecommerce",
    "software-ai",
    "software-productivity",
    "software-education",
    "software-social",
    "software-finance",
    "software-travel",
    "software-media",
    # Products
    "products-food",
    "products-beauty",
    "products-fashion",
    "products-electronics",
    "products-home",
    "products-baby",
    "products-sports",
    "products-vehicles",
    "products-health",
    "products-pets",
    "products-office",
    # Organizations & Content
    "organizations-tech",
    "organizations-media",
    "organizations-finance",
    "organizations-retail",
    "organizations-education",
]

# Also accept any extra category keys from raw_categories.json matching popular roots
HANGUL_ONLY_RE = re.compile(r"^[가-힣]+$")


def api_get(path: str, api_key: str) -> dict:
    url = f"{BASE}{path}"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Accept": "application/json",
            "User-Agent": "brand-wordchain-snapshot/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize_hangul(name: str) -> str | None:
    s = name.strip()
    # Skip descriptions in parentheses like "코지마 (안마의자 브랜드)" -> take head before "("
    if "(" in s:
        s = s.split("(", 1)[0].strip()
    s_nospace = re.sub(r"\s+", "", s)
    if 2 <= len(s_nospace) <= 8 and HANGUL_ONLY_RE.match(s_nospace):
        return s_nospace
    return None


def main() -> None:
    api_key = os.environ.get("GENRANK_API_KEY", "").strip()
    if not api_key:
        print("ERROR: GENRANK_API_KEY is not set", file=sys.stderr)
        sys.exit(1)

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if RAW_CATS.exists():
        raw_cats = json.loads(RAW_CATS.read_text(encoding="utf-8"))
    else:
        raw_cats = api_get("/categories?language=ko&limit=1000", api_key)
        RAW_CATS.write_text(json.dumps(raw_cats, ensure_ascii=False), encoding="utf-8")
        time.sleep(2.2)

    all_cats = {c["key"]: c for c in raw_cats.get("categories", [])}
    valid_targets = [k for k in TARGET_LEVEL2 if k in all_cats]
    # Add other high-brand software/services/organizations level-2 categories not yet included
    for c in raw_cats.get("categories", []):
        if c["level"] == 2 and c["brands"] >= 150 and c["key"] not in valid_targets:
            if c["key"].startswith(("software-", "services-", "orgs-", "places-")):
                if c["key"] not in ("services-legal", "services-health", "services-care"):
                    valid_targets.append(c["key"])
    valid_targets = valid_targets[:28]

    print(f"Target categories ({len(valid_targets)}): {valid_targets}")

    entities: dict[str, dict] = {}
    week_start = None
    methodology_version = None
    fetched_cats = []

    def upsert(item: dict, cat_key: str, cat_name: str, rank: int | None, prev_rank: int | None, score: float | None, wk: str | None) -> None:
        raw_name = item.get("name", "")
        clean = normalize_hangul(raw_name)
        if not clean:
            return
        eid = item["id"]
        slug = item.get("slug") or urllib.parse.quote(raw_name)
        existing = entities.get(eid)
        if existing is None or (score is not None and (existing["score"] is None or score > existing["score"])):
            entities[eid] = {
                "id": eid,
                "name": clean,
                "rawName": raw_name,
                "slug": slug,
                "rank": rank,
                "previousRank": prev_rank,
                "score": round(score, 2) if score is not None else None,
                "categoryKey": cat_key,
                "categoryName": cat_name,
                "weekStart": wk,
                "url": f"https://www.genrank.com/ko-kr/e/{urllib.parse.quote(slug)}",
                "categoryUrl": f"https://www.genrank.com/ko-kr/c/{urllib.parse.quote(cat_key)}",
            }

    # 1. Harvest all leaders already in raw_categories.json (0 extra API calls)
    for c in raw_cats.get("categories", []):
        cat_key = c["key"]
        cat_name = c["name_ko"]
        if cat_key.startswith(("people", "content-music-", "concepts-", "animals-")):
            continue
        for idx, l in enumerate(c.get("leaders") or [], start=1):
            upsert(l, cat_key, cat_name, idx, None, l.get("score"), None)

    print(f"After free leaders harvest: {len(entities)} pure Hangul entities")

    # 2. Fetch top 100 rankings for target categories (2.2s gap for 30 req/min safety)
    for i, key in enumerate(valid_targets, start=1):
        try:
            res = api_get(f"/categories/{key}/rankings?language=ko&limit=100", api_key)
        except urllib.error.HTTPError as e:
            print(f"  [{i}/{len(valid_targets)}] {key} HTTP {e.code}")
            if e.code == 429:
                time.sleep(10)
            continue
        except Exception as e:
            print(f"  [{i}/{len(valid_targets)}] {key} ERR {e}")
            continue

        wk = res.get("week_start") or (res.get("meta") or {}).get("week_start")
        if wk and not week_start:
            week_start = wk
        mv = res.get("methodology_version") or (res.get("meta") or {}).get("methodology_version")
        if mv and not methodology_version:
            methodology_version = mv

        cat = res.get("category") or {}
        cat_name = cat.get("name_ko") or all_cats[key]["name_ko"]
        rankings = res.get("rankings") or []
        before = len(entities)
        for r in rankings:
            upsert(r, key, cat_name, r.get("rank"), r.get("previous_rank"), r.get("score"), wk)
        print(f"  [{i}/{len(valid_targets)}] {key} ({cat_name}): got {len(rankings)}, +{len(entities)-before} new (total {len(entities)})")
        fetched_cats.append({"key": key, "name": cat_name, "total": res.get("total", len(rankings)), "weekStart": wk})
        time.sleep(2.2)

    # Deduplicate by clean Hangul name, keeping highest score
    by_name: dict[str, dict] = {}
    for e in entities.values():
        prev = by_name.get(e["name"])
        if prev is None or ((e["score"] or 0) > (prev["score"] or 0)):
            by_name[e["name"]] = e

    # Fill weekStart on leader-only items
    for e in by_name.values():
        if not e["weekStart"]:
            e["weekStart"] = week_start

    brands = sorted(by_name.values(), key=lambda x: -(x["score"] or 0))
    snapshot = {
        "source": "GenRank.com",
        "sourceUrl": "https://www.genrank.com/ko-kr",
        "language": "ko",
        "weekStart": week_start,
        "methodologyVersion": methodology_version,
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "categoriesFetched": fetched_cats,
        "count": len(brands),
        "brands": brands,
    }
    OUT_SNAPSHOT.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nSaved {len(brands)} unique Hangul brands -> {OUT_SNAPSHOT}")


if __name__ == "__main__":
    main()
