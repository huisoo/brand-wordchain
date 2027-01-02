#!/usr/bin/env python3
"""
Weekly snapshot archive & week-over-week diff for 브랜드 말잇기.

Usage:
    python3 scripts/diff_snapshots.py [--root DIR]

What it does
------------
1. Reads the current week's playable dataset (public/data/brands.json, falling
   back to data/brands-snapshot.json) and writes a *lightweight* archive to
   data/history/{weekKey}.json — only brand name, rank, score and category, so
   the repository stays small (no URLs, no fake choices, no raw API payloads).
   The same week is overwritten in place (idempotent re-runs).
2. Looks at every archive in data/history/:
   - 1 week saved  -> public/data/weekly-diff.json with hasComparison: false
                      (honest "tracking started" state, zero invented numbers).
   - 2+ weeks saved -> compares the previous week vs the latest week and writes
                      public/data/weekly-diff.json with hasComparison: true:
                      brandCountDelta, addedBrands (top 10), removedBrands
                      (top 10), risers (rank up TOP 5), newBridges (1-step
                      bridges that involve a newly added brand), and real graph
                      metrics (edges / dead ends / unreachable / longest chain).

Graph rules mirror the game and src/graph-report.js exactly:
    A → B  iff  A != B and dueum(A.last) == dueum(B.first)   (두음법칙 ON)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
from collections import defaultdict
from functools import cmp_to_key
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
GENRANK_BASE = "https://www.genrank.com/ko-kr"
GENRANK_BRAND_BASE = "https://www.genrank.com/ko-kr/e/"
WEEK_KEY_RE = re.compile(r"^\d{4}-\d{2}$")

ADDED_LIMIT = 10
REMOVED_LIMIT = 10
RISERS_LIMIT = 5
BRIDGES_LIMIT = 5
NEXT_UPDATE_NOTE = "다음 월요일(09:00 KST) 수집부터 새로 생긴 다리·신규 진입 브랜드가 자동으로 비교돼요."

# Same bounded-DFS settings as CHAIN_SEARCH in src/graph-report.js so the
# longest-chain metric is apples-to-apples with the discovery report.
CHAIN_STARTS = 12
CHAIN_BRANCH = 8
CHAIN_MAX_DEPTH = 150
CHAIN_BUDGET = 1_000_000

# ---- Hangul 두음법칙 (must match src/hangul.js) -----------------------------
CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
L_TO_N = set("ㅏㅐㅗㅚㅜㅡ")
L_TO_ZERO = set("ㅑㅕㅖㅛㅠㅣ")
N_TO_ZERO = set("ㅑㅕㅖㅛㅠㅣ")


def dueum(syllable: str) -> str:
    if not syllable:
        return syllable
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


def brand_url(name: str) -> str:
    return GENRANK_BRAND_BASE + quote(name, safe="")


def week_label_from_start(week_start: str) -> str:
    """2026-12-27(일) → 2026-53주 (GenRank 주간 시작일 다음 날의 ISO 주차)."""
    try:
        d = dt.date.fromisoformat(week_start) + dt.timedelta(days=1)
        iso = d.isocalendar()
        return f"{iso.year}-{iso.week:02d}주"
    except Exception:
        return ""


def week_key(week_label: str) -> str:
    key = (week_label or "").replace("주", "").strip()
    return key if WEEK_KEY_RE.match(key) else ""


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


# ---- Loading / archive -----------------------------------------------------

def load_current(root: Path) -> dict:
    """Current week's brands from the playable dataset (fallback: raw snapshot)."""
    game_path = root / "public" / "data" / "brands.json"
    snap_path = root / "data" / "brands-snapshot.json"
    if game_path.exists():
        data = json.loads(game_path.read_text(encoding="utf-8"))
        week_start = data.get("weekStart") or ""
        week_label = data.get("weekLabel") or week_label_from_start(week_start)
        brands = []
        for b in data.get("brands", []):
            name = (b.get("name") or "").strip()
            if not name:
                continue
            brands.append(
                {
                    "name": name,
                    "rank": b.get("rank"),
                    "score": b.get("score"),
                    "category": b.get("catName") or "",
                }
            )
        return {
            "weekStart": week_start,
            "weekLabel": week_label,
            "generatedAt": data.get("generatedAt") or "",
            "brands": brands,
        }
    if snap_path.exists():
        data = json.loads(snap_path.read_text(encoding="utf-8"))
        week_start = data.get("weekStart") or ""
        week_label = week_label_from_start(week_start)
        brands = []
        for b in data.get("brands", []):
            name = (b.get("name") or "").strip()
            if not name:
                continue
            brands.append(
                {
                    "name": name,
                    "rank": b.get("rank"),
                    "score": b.get("score"),
                    "category": b.get("categoryName") or "",
                }
            )
        return {
            "weekStart": week_start,
            "weekLabel": week_label,
            "generatedAt": data.get("generatedAt") or "",
            "brands": brands,
        }
    raise FileNotFoundError(f"No dataset found under {root}")


def build_archive(current: dict) -> dict:
    brands = sorted(
        current["brands"],
        key=lambda b: (b["rank"] if isinstance(b.get("rank"), (int, float)) else 10**9, -(b.get("score") or 0), b["name"]),
    )
    return {
        "source": "GenRank.com",
        "weekStart": current["weekStart"],
        "weekLabel": current["weekLabel"],
        "archivedAt": current.get("generatedAt") or utc_now(),
        "count": len(brands),
        "brands": brands,
    }


def write_json(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def load_archives(history_dir: Path) -> list[dict]:
    rows = []
    if not history_dir.is_dir():
        return rows
    for path in sorted(history_dir.glob("*.json")):
        if not WEEK_KEY_RE.match(path.stem):
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            continue
        if not isinstance(data, dict) or not isinstance(data.get("brands"), list):
            continue
        rows.append(
            {
                "key": path.stem,
                "weekStart": data.get("weekStart") or "",
                "weekLabel": data.get("weekLabel") or f"{path.stem}주",
                "brands": data["brands"],
                "path": path,
            }
        )
    rows.sort(key=lambda a: (a["weekStart"], a["key"]))
    return rows


# ---- Graph metrics (mirror of src/graph-report.js) -------------------------

def build_graph(brands: list[dict]) -> dict:
    names = [b["name"] for b in brands]
    n = len(names)
    by_first = defaultdict(list)
    for i, name in enumerate(names):
        by_first[dueum(name[0])].append(i)
    out: list[list[int]] = [[] for _ in range(n)]
    indeg = [0] * n
    for i, name in enumerate(names):
        target = dueum(name[-1])
        cands = by_first.get(target, ())
        row = []
        for j in cands:
            if j == i:
                continue
            row.append(j)
            indeg[j] += 1
        out[i] = row
    outdeg = [len(r) for r in out]
    return {"names": names, "out": out, "outdeg": outdeg, "indeg": indeg}


def find_longest_chain(names: list[str], scores: list[float], out: list[list[int]], outdeg: list[int]) -> int:
    n = len(names)
    if n == 0:
        return 0
    order = sorted(range(n), key=lambda i: (-outdeg[i], -scores[i], names[i]))
    adj = [sorted(row, key=lambda j: (-outdeg[j], -scores[j], names[j])) for row in out]
    visited = bytearray(n)
    path: list[int] = []
    best = 0
    steps = 0
    budget = CHAIN_BUDGET
    branch = CHAIN_BRANCH
    max_depth = CHAIN_MAX_DEPTH

    def dfs(u: int, depth: int) -> None:
        nonlocal best, steps
        steps += 1
        if steps > budget:
            return
        path.append(u)
        if len(path) > best:
            best = len(path)
        if depth < max_depth:
            nbrs = adj[u]
            lim = len(nbrs) if len(nbrs) < branch else branch
            for k in range(lim):
                v = nbrs[k]
                if visited[v]:
                    continue
                visited[v] = 1
                dfs(v, depth + 1)
                visited[v] = 0
                if steps > budget:
                    break
        path.pop()

    for s in order[:CHAIN_STARTS]:
        if steps > budget:
            break
        visited[s] = 1
        dfs(s, 0)
        visited[s] = 0
    return best


def graph_metrics(brands: list[dict]) -> dict:
    g = build_graph(brands)
    scores = [float(b.get("score") or 0) for b in brands]
    return {
        "edges": sum(g["outdeg"]),
        "deadEnds": sum(1 for d in g["outdeg"] if d == 0),
        "unreachable": sum(1 for d in g["indeg"] if d == 0),
        "longestChain": find_longest_chain(g["names"], scores, g["out"], g["outdeg"]),
    }


# ---- Diff pieces -----------------------------------------------------------

def rank_key(b: dict, rank_field: str = "rank"):
    r = b.get(rank_field)
    return (r if isinstance(r, (int, float)) else 10**9, -(b.get("score") or 0), b["name"])


def brand_ref(b: dict, *, added: bool = False, previous: bool = False) -> dict:
    name = b["name"]
    ref = {
        "name": name,
        "slug": name,
        "rank": b.get("rank"),
        "score": b.get("score"),
        "category": b.get("category") or "",
        "url": brand_url(name),
    }
    if added:
        ref["added"] = True
    if previous:
        ref["previousRank"] = b.get("previousRank")
    return ref


def compute_bridges(current_brands: list[dict], added_names: set[str]) -> list[dict]:
    """1-step bridges A → M → B that involve a newly added brand (prefer M = new)."""
    if not added_names:
        return []
    by_first = defaultdict(list)
    by_last = defaultdict(list)
    for b in current_brands:
        by_first[dueum(b["name"][0])].append(b)
        by_last[dueum(b["name"][-1])].append(b)
    for bucket in by_first.values():
        bucket.sort(key=rank_key)
    for bucket in by_last.values():
        bucket.sort(key=rank_key)

    seen: set[tuple[str, str, str]] = set()
    candidates: list[dict] = []

    def add_bridge(a: dict, m: dict, b: dict, role: str) -> None:
        key = (a["name"], m["name"], b["name"])
        if key in seen:
            return
        seen.add(key)
        candidates.append(
            {
                "role": role,
                "left": brand_ref(a, added=a["name"] in added_names),
                "middle": brand_ref(m, added=m["name"] in added_names),
                "right": brand_ref(b, added=b["name"] in added_names),
                "familiarity": min(rank_key(a)[0], rank_key(m)[0], rank_key(b)[0]),
            }
        )

    def try_middle(m: dict, role: str, exclude: str | None = None) -> bool:
        lefts = [a for a in by_last.get(dueum(m["name"][0]), ()) if a["name"] != m["name"] and a["name"] != exclude]
        rights = [b for b in by_first.get(dueum(m["name"][-1]), ()) if b["name"] != m["name"] and b["name"] != exclude]
        if not lefts or not rights:
            return False
        a = lefts[0]
        b = next((x for x in rights if x["name"] != a["name"]), None)
        if b is None:
            return False
        add_bridge(a, m, b, role)
        return True

    added_sorted = sorted((b for b in current_brands if b["name"] in added_names), key=rank_key)
    # 1) new brand as the bridge answer (middle)   2) new brand as a side
    for m in added_sorted[:40]:
        try_middle(m, "middle")
    for x in added_sorted[:40]:
        # new brand as LEFT: X → M → B
        for m in by_first.get(dueum(x["name"][-1]), ())[:15]:
            if m["name"] == x["name"]:
                continue
            if try_middle(m, "left", exclude=x["name"]):
                break
        # new brand as RIGHT: A → M → X
        for m in by_last.get(dueum(x["name"][0]), ())[:15]:
            if m["name"] == x["name"]:
                continue
            if try_middle(m, "right", exclude=x["name"]):
                break

    role_priority = {"middle": 0, "left": 1, "right": 1}
    candidates.sort(key=lambda c: (role_priority.get(c["role"], 9), c["familiarity"]))
    result = []
    for c in candidates[:BRIDGES_LIMIT]:
        result.append(
            {
                "left": c["left"],
                "middle": c["middle"],
                "right": c["right"],
                "addedRole": c["role"],
            }
        )
    return result


def compute_comparison(previous: dict, current: dict) -> dict:
    prev_brands = previous["brands"]
    cur_brands = current["brands"]
    prev_by_name = {b["name"]: b for b in prev_brands}
    cur_by_name = {b["name"]: b for b in cur_brands}

    added = [b for b in cur_brands if b["name"] not in prev_by_name]
    removed = [b for b in prev_brands if b["name"] not in cur_by_name]
    added.sort(key=rank_key)
    removed.sort(key=rank_key)

    risers = []
    for b in cur_brands:
        old = prev_by_name.get(b["name"])
        if not old:
            continue
        old_rank = old.get("rank")
        new_rank = b.get("rank")
        if not isinstance(old_rank, (int, float)) or not isinstance(new_rank, (int, float)):
            continue
        delta = int(old_rank) - int(new_rank)
        if delta <= 0:
            continue
        risers.append(
            {
                "name": b["name"],
                "slug": b["name"],
                "previousRank": int(old_rank),
                "rank": int(new_rank),
                "delta": delta,
                "score": b.get("score"),
                "category": b.get("category") or "",
                "url": brand_url(b["name"]),
            }
        )
    risers.sort(key=lambda r: (-r["delta"], r["rank"], r["name"]))

    bridges = compute_bridges(cur_brands, {b["name"] for b in added})
    cur_metrics = graph_metrics(cur_brands)
    prev_metrics = graph_metrics(prev_brands)

    return {
        "hasComparison": True,
        "previousWeek": previous["weekLabel"],
        "previousWeekStart": previous["weekStart"],
        "previousBrandCount": len(prev_brands),
        "brandCount": len(cur_brands),
        "brandCountDelta": len(cur_brands) - len(prev_brands),
        "addedBrandCount": len(added),
        "addedBrands": [brand_ref(b, added=True) for b in added[:ADDED_LIMIT]],
        "removedBrandCount": len(removed),
        "removedBrands": [{**brand_ref(b), "previousRank": b.get("rank")} for b in removed[:REMOVED_LIMIT]],
        "risers": risers[:RISERS_LIMIT],
        "newBridges": bridges,
        "edges": cur_metrics["edges"],
        "previousEdges": prev_metrics["edges"],
        "edgeDelta": cur_metrics["edges"] - prev_metrics["edges"],
        "deadEnds": cur_metrics["deadEnds"],
        "previousDeadEnds": prev_metrics["deadEnds"],
        "deadEndsDelta": cur_metrics["deadEnds"] - prev_metrics["deadEnds"],
        "unreachable": cur_metrics["unreachable"],
        "previousUnreachable": prev_metrics["unreachable"],
        "unreachableDelta": cur_metrics["unreachable"] - prev_metrics["unreachable"],
        "longestChain": cur_metrics["longestChain"],
        "previousLongestChain": prev_metrics["longestChain"],
        "longestChainDelta": cur_metrics["longestChain"] - prev_metrics["longestChain"],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Archive weekly snapshot and build weekly-diff.json")
    parser.add_argument("--root", default=str(ROOT), help="repository root (default: this script's repo)")
    args = parser.parse_args()
    root = Path(args.root).resolve()

    current_data = load_current(root)
    key = week_key(current_data["weekLabel"])
    if not key:
        raise SystemExit(f"invalid weekLabel: {current_data['weekLabel']!r}")

    archive = build_archive(current_data)
    history_dir = root / "data" / "history"
    write_json(history_dir / f"{key}.json", archive)

    archives = load_archives(history_dir)
    generated_at = utc_now()

    if len(archives) < 2:
        latest = archives[-1] if archives else {"weekLabel": archive["weekLabel"], "weekStart": archive["weekStart"]}
        diff = {
            "generatedAt": generated_at,
            "hasComparison": False,
            "currentWeek": latest["weekLabel"],
            "currentWeekStart": latest["weekStart"],
            "savedWeeks": [a["weekLabel"] for a in archives],
            "brandCount": archive["count"],
            "nextUpdateNote": NEXT_UPDATE_NOTE,
        }
    else:
        previous, current = archives[-2], archives[-1]
        diff = {
            "generatedAt": generated_at,
            **compute_comparison(previous, current),
            "currentWeek": current["weekLabel"],
            "currentWeekStart": current["weekStart"],
            "savedWeeks": [a["weekLabel"] for a in archives],
        }

    out_path = root / "public" / "data" / "weekly-diff.json"
    write_json(out_path, diff)
    print(f"archive: {history_dir / (key + '.json')} ({archive['count']} brands)")
    print(f"weekly-diff: {out_path} (hasComparison={diff['hasComparison']}, weeks={len(archives)})")
    if diff["hasComparison"]:
        print(
            f"  {diff['previousWeek']} → {diff['currentWeek']} · brands {diff['brandCountDelta']:+d}"
            f" · added {diff['addedBrandCount']} · removed {diff['removedBrandCount']}"
            f" · risers {len(diff['risers'])} · newBridges {len(diff['newBridges'])}"
        )


if __name__ == "__main__":
    main()
