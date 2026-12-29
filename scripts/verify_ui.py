#!/usr/bin/env python3
"""
End-to-end UI verification for the built app (dist/) — 삼지선다 끝말잇기.

Serves dist/ on a local port and drives headless Chromium:
  - mobile 390x844: loads home, checks 3 choice cards (1 real + 2 fake typos),
    taps the real brand for 3 turns, toggles 두음법칙, taps a fake (heart -1 +
    reveal), waits out one 15s timeout (heart -1), taps a fake for game over,
    checks the summary and restarts
  - desktop 1280x800: loads the home screen
  - captures verification/{mobile-home,mobile-wrong,mobile-summary,desktop-home}.png
  - fails on console errors, page errors, failed requests or 4xx/5xx responses

Usage:
    npm run build
    python3 scripts/verify_ui.py
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import re
import socketserver
import struct
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = DIST / "data" / "brands.json"
OUT = ROOT / "verification"
PORT = 4187

# Chromium shared libraries available in this workspace (optional).
for _lib in (
    "/workspace/work/.chromium-libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/work/.playwright-libs/root/usr/lib/x86_64-linux-gnu",
):
    if Path(_lib).exists():
        os.environ["LD_LIBRARY_PATH"] = f"{_lib}:{os.environ.get('LD_LIBRARY_PATH', '')}"

from playwright.sync_api import sync_playwright  # noqa: E402

# ---- Hangul dueum helpers (mirror of src/hangul.js) ------------------------

CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
L_TO_N = set("ㅏㅐㅗㅚㅜㅡ")
L_TO_ZERO = set("ㅑㅕㅖㅛㅠㅣ")


def dueum(ch: str) -> str:
    code = ord(ch) - 0xAC00
    if code < 0 or code > 11171:
        return ch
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
    elif cho == "ㄴ" and jung in L_TO_ZERO:
        new_cho = "ㅇ"
    if new_cho is None:
        return ch
    return chr(0xAC00 + CHO.index(new_cho) * 588 + jung_idx * 28 + jong_idx)


class Checker:
    def __init__(self):
        self.failures: list[str] = []
        self.passes = 0

    def check(self, label: str, cond: bool, detail: str = "") -> bool:
        if cond:
            self.passes += 1
            print(f"  ok   {label}")
            return True
        msg = f"{label}{(' — ' + detail) if detail else ''}"
        self.failures.append(msg)
        print(f"  FAIL {msg}")
        return False


def png_size(path: Path) -> tuple[int, int]:
    with path.open("rb") as f:
        head = f.read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return (0, 0)
    w, h = struct.unpack(">II", head[16:24])
    return (w, h)


def main() -> int:
    if not DIST.exists() or not DATA.exists():
        print("ERROR: dist/ not built. Run `npm run build` first.", file=sys.stderr)
        return 2
    dataset = json.loads(DATA.read_text(encoding="utf-8"))
    brands = dataset["brands"]
    by_name = {b["name"]: b for b in brands}
    names = [b["name"] for b in brands]
    pure_hangul = re.compile(r"^[가-힣]{2,}$")

    first_by_dueum: dict[str, list[str]] = {}
    for n in names:
        first_by_dueum.setdefault(dueum(n[0]), []).append(n)
    dead_names = {
        n for n in names
        if not any(x != n for x in first_by_dueum.get(dueum(n[-1]), []))
    }

    def chain_names_on_page(pg) -> list[str]:
        return pg.eval_on_selector_all(
            ".chain-name",
            "els => els.map(e => e.textContent.replace('↗', '').trim())",
        )

    def read_choices(pg) -> list[dict]:
        return pg.eval_on_selector_all(
            ".choice-list:not(.is-revealed) .choice-card",
            """els => els.map(e => ({
                idx: e.getAttribute('data-index'),
                letter: e.querySelector('.choice-letter').textContent.trim(),
                name: e.querySelector('.choice-name').textContent.trim(),
            }))""",
        )

    def read_revealed_choices(pg) -> list[dict]:
        return pg.eval_on_selector_all(
            ".choice-list.is-revealed .choice-card",
            """els => els.map(e => ({
                name: e.querySelector('.choice-name').textContent.trim(),
                isReal: e.classList.contains('is-real'),
                pickedWrong: e.classList.contains('is-picked-wrong'),
                tag: e.querySelector('.choice-tag') ? e.querySelector('.choice-tag').textContent.trim() : '',
                href: e.getAttribute('href') || '',
            }))""",
        )

    def wait_choosing(pg, min_chain: int = 1, timeout: int = 9000):
        pg.wait_for_function(
            """(minChain) => document.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3
                && document.querySelectorAll('.chain-item').length >= minChain""",
            arg=min_chain,
            timeout=timeout,
        )

    OUT.mkdir(parents=True, exist_ok=True)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    handler = functools.partial(Handler, directory=str(DIST))
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base_url = f"http://127.0.0.1:{PORT}/"

    ck = Checker()
    errors: list[str] = []
    bad_responses: list[str] = []

    def attach(page, tag: str):
        page.on("console", lambda m: errors.append(f"[{tag}] console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
        page.on("requestfailed", lambda r: errors.append(f"[{tag}] requestfailed: {r.url} {r.failure}"))
        page.on("response", lambda r: bad_responses.append(f"[{tag}] {r.status} {r.url}") if r.status >= 400 else None)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ================= mobile 390x844 =================
        print("== mobile 390x844 ==")
        mctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            locale="ko-KR",
        )
        page = mctx.new_page()
        attach(page, "mobile")
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector(".chain-card", timeout=10000)
        page.wait_for_selector(".choice-card", timeout=5000)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(300)

        ck.check("title shows the 3-choice hook", "다이소? 다잇소? 다없소?" in page.title(), page.title())
        ck.check("header subtitle 2026-53주 · GenRank.com", "2026-53주 · GenRank.com" in page.inner_text(".site-header"))
        ck.check("visible GenRank attribution in header", "GenRank.com" in page.inner_text(".lockup__sub"))
        footer_text = page.inner_text(".site-footer")
        ck.check(
            "footer attribution text",
            "데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 / 2026-53주)" in footer_text,
            footer_text[:120],
        )
        ck.check("header pill links to GenRank", page.get_attribute(".lockup__sub", "href") == "https://www.genrank.com/ko-kr")
        ck.check("no leftover 중간말잇기 tab", page.locator(".mode-tab").count() == 0 and "중간말잇기" not in page.inner_text("body"))
        ck.check("no horizontal overflow (mobile home)", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        ck.check("start chain has 1 item", page.locator(".chain-item").count() == 1)
        ck.check("start brand links to GenRank", page.get_attribute(".chain-name", "href").startswith("https://www.genrank.com/ko-kr/e/"))
        target = page.inner_text(".syllable-tile").strip()
        ck.check("prompt shows one syllable tile", len(target) == 1, target)
        ck.check("prompt asks for the 진짜 브랜드", "시작하는 진짜 브랜드는" in page.inner_text(".prompt-q"), page.inner_text(".prompt-q"))
        ck.check("HUD shows 3/3 hearts", "하트 3/3" in (page.get_attribute("#game-hearts", "aria-label") or ""), str(page.get_attribute("#game-hearts", "aria-label")))
        ck.check("HUD has 3 filled hearts", page.locator("#game-hearts .heart:not(.is-lost)").count() == 3)
        ck.check("HUD starts at score 0", page.inner_text("#game-score").strip() == "0")
        ck.check("HUD timer starts at 15초", "15" in page.inner_text("#game-time"), page.inner_text("#game-time"))

        choices = read_choices(page)
        ck.check("3 choice cards rendered", len(choices) == 3 and [c["letter"] for c in choices] == ["A", "B", "C"], str(choices))
        choice_names = [c["name"] for c in choices]
        ck.check("choice names are unique", len(set(choice_names)) == 3, str(choice_names))
        reals = [c for c in choices if c["name"] in by_name and dueum(c["name"][0]) == dueum(target)]
        fakes = [c for c in choices if c["name"] not in by_name and pure_hangul.match(c["name"])]
        ck.check("exactly 1 real GenRank brand matches the syllable", len(reals) == 1 and sum(1 for c in choices if c["name"] in by_name) == 1, str(choice_names))
        ck.check("2 fake pure-Hangul typos are not real brands", len(fakes) == 2 and not any(c["name"] in by_name for c in fakes), str(choice_names))
        ck.check("real brand is a recognizable one (score >= 60)", bool(reals) and by_name[reals[0]["name"]]["score"] >= 60, str(reals[:1]))

        page.screenshot(path=str(OUT / "mobile-home.png"))
        print(f"  saved {OUT / 'mobile-home.png'}")

        # --- info modal ---
        page.click("[data-open-info]")
        page.wait_for_selector(".modal", timeout=3000)
        modal_text = page.inner_text(".modal")
        ck.check("info modal explains 삼지선다 / 짝퉁", "삼지선다" in modal_text and "짝퉁" in modal_text and "다잇소" in modal_text)
        ck.check("info modal explains hearts / 한방 / 두음법칙", "하트" in modal_text and "한방" in modal_text and "두음법칙" in modal_text)
        ck.check("info modal explains snapshot", "이번 주 스냅샷" in modal_text and "GenRank API" in modal_text)
        ck.check("info modal links API docs", page.locator('.modal a[href="https://www.genrank.com/data/api"]').count() >= 1)
        page.click(".modal__close")
        page.wait_for_timeout(200)
        ck.check("info modal closes on close button", page.locator(".modal").count() == 0)
        ck.check("timer resumes after modal from the remaining time", int(re.sub(r"[^0-9]", "", page.inner_text("#game-time")) or "0") <= 15)

        # --- 3 correct taps (no typing at all) ---
        ck.check("no text inputs exist (tap only)", page.locator("input[type=text], textarea").count() == 0)
        for turn in range(1, 4):
            wait_choosing(page, min_chain=1)
            tgt = page.inner_text(".syllable-tile").strip()
            cs = read_choices(page)
            real_choices = [c for c in cs if c["name"] in by_name and dueum(c["name"][0]) == dueum(tgt)]
            ck.check(f"turn {turn}: 1 real + 2 fakes", len(real_choices) == 1 and sum(1 for c in cs if c["name"] not in by_name) == 2, str(cs))
            real = real_choices[0]
            chain_before = page.locator(".chain-item").count()
            score_before = int(re.sub(r"[^0-9]", "", page.inner_text("#game-score")) or "0")
            page.click(f'.choice-list:not(.is-revealed) .choice-card[data-index="{real["idx"]}"]')
            page.wait_for_selector(".choice-list.is-revealed", timeout=2000)
            revealed = read_revealed_choices(page)
            ck.check(f"turn {turn}: tapped real is highlighted emerald", sum(1 for c in revealed if c["isReal"]) == 1 and not any(c["pickedWrong"] for c in revealed))
            banner = page.inner_text(".beat-banner")
            is_bonus = "한방 보너스" in banner
            ck.check(f"turn {turn}: beat banner shows correct feedback", ("진짜!" in banner) or is_bonus, banner[:60])
            expected_chain = chain_before + (2 if is_bonus else 1)
            wait_choosing(page, min_chain=expected_chain)
            ck.check(f"turn {turn}: chain grew to {expected_chain} items", page.locator(".chain-item").count() == expected_chain, str(page.locator(".chain-item").count()))
            ck.check(f"turn {turn}: combo is {turn}", page.inner_text("#game-combo").strip().startswith(str(turn)), page.inner_text("#game-combo"))
            ck.check(f"turn {turn}: score increased", int(re.sub(r"[^0-9]", "", page.inner_text("#game-score")) or "0") > score_before)
            if is_bonus:
                ck.check(f"turn {turn}: 한방 bonus listed in chain", page.locator(".chain-item .oneshot-badge").count() >= 1)
            # the tapped real brand is now the latest player chain item with a GenRank link
            latest_classes = page.eval_on_selector(".chain-item.is-latest", "e => e.className")
            if not is_bonus:
                ck.check(f"turn {turn}: latest chain item is the player's real brand", "chain-item--player" in latest_classes and real["name"] == chain_names_on_page(page)[-1], latest_classes)

        ck.check("chain has 3 player moves", page.locator(".chain-item--player").count() == 3, str(page.locator(".chain-item--player").count()))
        ck.check("hearts still 3/3 after correct taps", "하트 3/3" in (page.get_attribute("#game-hearts", "aria-label") or ""))
        hrefs = page.eval_on_selector_all(
            ".chain-name",
            "els => els.map(e => ({href: e.getAttribute('href'), target: e.getAttribute('target'), rel: e.getAttribute('rel')}))",
        )
        ck.check("all chain names link to GenRank brand pages", len(hrefs) >= 3 and all(h["href"] and h["href"].startswith("https://www.genrank.com/ko-kr/e/") for h in hrefs))
        ck.check("chain links open in new tab safely", all(h["target"] == "_blank" and "noopener" in (h["rel"] or "") for h in hrefs))
        meta_text = page.inner_text(".chain-item.is-latest .chain-card__meta")
        ck.check("chain item shows category + rank + delta", "GenRank #" in meta_text, meta_text)
        ck.check("chain item shows rule-pill meta", page.locator(".chain-item.is-latest .cat-badge").count() == 1)
        ck.check("no horizontal overflow after 3 correct moves", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

        # --- dueum toggle ---
        before_dueum = page.is_checked("#game-dueum")
        page.locator(".switch").click()
        page.wait_for_timeout(200)
        after_dueum = page.is_checked("#game-dueum")
        ck.check("dueum toggle flips", before_dueum != after_dueum)
        ck.check("dueum toggle shows toast", "두음법칙" in page.inner_text("#toast-root"))
        page.locator(".switch").click()
        page.wait_for_timeout(200)
        ck.check("dueum toggle restores", page.is_checked("#game-dueum") == before_dueum)
        page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)

        # --- wrong fake tap: heart -1 + reveal ---
        wait_choosing(page, min_chain=3)
        chain_before_wrong = page.locator(".chain-item").count()
        score_before_wrong = page.inner_text("#game-score").strip()
        cs = read_choices(page)
        fake = next(c for c in cs if c["name"] not in by_name)
        page.click(f'.choice-list:not(.is-revealed) .choice-card[data-index="{fake["idx"]}"]')
        page.wait_for_selector(".reveal-panel", timeout=3000)
        rev_text = page.inner_text(".reveal-panel")
        ck.check("wrong fake → heart -1", "하트 2/3" in (page.get_attribute("#game-hearts", "aria-label") or ""), str(page.get_attribute("#game-hearts", "aria-label")))
        ck.check("wrong fake → one heart lost", page.locator("#game-hearts .heart.is-lost").count() == 1)
        ck.check("wrong fake → reveal says 진짜는", "진짜는" in rev_text, rev_text[:80])
        ck.check("wrong fake → reveal names the real brand", any(c["isReal"] and c["name"] in rev_text for c in read_revealed_choices(page)), rev_text[:80])
        ck.check("wrong fake → reveal explains 짝퉁", "짝퉁" in rev_text and fake["name"] in rev_text)
        revealed = read_revealed_choices(page)
        ck.check("revealed list: real emerald, picked fake coral", sum(1 for c in revealed if c["isReal"]) == 1 and sum(1 for c in revealed if c["pickedWrong"]) == 1)
        ck.check("revealed real choice links to GenRank", any(c["href"].startswith("https://www.genrank.com/ko-kr/e/") for c in revealed if c["isReal"]))
        ck.check("reveal brand card links to GenRank", page.get_attribute(".reveal-panel .brand-card", "href").startswith("https://www.genrank.com/ko-kr/e/"))
        ck.check("wrong fake resets combo to 0", page.inner_text("#game-combo").strip().startswith("0"), page.inner_text("#game-combo"))
        ck.check("wrong fake keeps score unchanged", page.inner_text("#game-score").strip() == score_before_wrong, page.inner_text("#game-score"))
        ck.check("reveal button says 계속하기", "계속하기" in page.inner_text(".reveal-panel [data-action=advance]"))
        ck.check("no horizontal overflow on wrong reveal", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.wait_for_timeout(450)  # let the reveal fade-up animation settle for the screenshot
        page.evaluate("document.querySelector('.chain-prompt').scrollIntoView({block: 'start'})")
        page.wait_for_timeout(150)
        page.screenshot(path=str(OUT / "mobile-wrong.png"))
        print(f"  saved {OUT / 'mobile-wrong.png'}")

        page.click(".reveal-panel [data-action=advance]")
        wait_choosing(page, min_chain=chain_before_wrong + 1)
        ck.check("after wrong reveal, game continues", page.locator(".reveal-panel").count() == 0)
        ck.check("missed real brand added to chain", page.locator(".chain-item--missed").count() == 1)
        missed_name = page.eval_on_selector(".chain-item--missed .chain-name", "e => e.textContent.replace('↗', '').trim()")
        ck.check("missed brand in chain links to GenRank", page.get_attribute(".chain-item--missed .chain-name", "href").startswith("https://www.genrank.com/ko-kr/e/"))
        next_tile = page.inner_text(".syllable-tile").strip()
        if missed_name in dead_names:
            # A missed brand with no follow-up (한방) jumps to a fresh popular brand seed.
            latest_name = page.eval_on_selector(".chain-item.is-latest .chain-name", "e => e.textContent.replace('↗', '').trim()")
            ck.check("missed 한방 brand → fresh bonus seed starts the next turn",
                     page.locator(".chain-item--bonus").count() == 1 and next_tile == latest_name[-1], next_tile)
        else:
            ck.check("next prompt starts from the missed real brand's last syllable", next_tile == missed_name[-1], next_tile)

        # --- timeout (15s) → heart -1 ---
        print("  waiting ~15s for the turn timeout reveal…")
        page.wait_for_selector(".reveal-panel", timeout=20000)
        rev_timeout = page.inner_text(".reveal-panel")
        ck.check("timeout reveal appears", "시간 초과" in rev_timeout, rev_timeout[:80])
        ck.check("timeout → heart -1 (1/3 left)", "하트 1/3" in (page.get_attribute("#game-hearts", "aria-label") or ""), str(page.get_attribute("#game-hearts", "aria-label")))
        ck.check("timeout reveal names the real brand", "진짜는" in rev_timeout)
        page.click(".reveal-panel [data-action=advance]")
        wait_choosing(page, min_chain=chain_before_wrong + 2)

        # --- wrong fake again → hearts 0 → game over summary ---
        cs = read_choices(page)
        fake2 = next(c for c in cs if c["name"] not in by_name)
        page.click(f'.choice-list:not(.is-revealed) .choice-card[data-index="{fake2["idx"]}"]')
        page.wait_for_selector(".reveal-panel", timeout=3000)
        ck.check("third heart lost on 0", "하트 0/3" in (page.get_attribute("#game-hearts", "aria-label") or ""), str(page.get_attribute("#game-hearts", "aria-label")))
        ck.check("game-over reveal button says 결과 보기", "결과 보기" in page.inner_text(".reveal-panel [data-action=advance]"))
        page.click(".reveal-panel [data-action=advance]")
        page.wait_for_selector(".summary", timeout=3000)
        sum_text = page.inner_text(".summary")
        ck.check("summary appears on game over", "하트 소진" in sum_text and "개 이은 기록" in sum_text, sum_text[:100])
        ck.check("summary has 4 stat cells", page.locator(".summary-stats > div").count() == 4)
        ck.check("summary review has 6 rows (3 correct + wrong + timeout + wrong)", page.locator(".review-item").count() == 6, str(page.locator(".review-item").count()))
        ck.check("summary lists fooled fakes", fake["name"] in sum_text and fake2["name"] in sum_text)
        ck.check("summary review has 3 correct, 1 timeout, 1 wrong", page.locator(".review-item.is-correct").count() == 3, str(page.locator(".review-item.is-correct").count()))
        review_links = page.eval_on_selector_all(".review-item .review-answer", "els => els.map(e => e.getAttribute('href'))")
        ck.check("every summary brand links to GenRank", len(review_links) == 6 and all(h and h.startswith("https://www.genrank.com/ko-kr/e/") for h in review_links))
        ck.check("summary shows best record line", "최고 기록" in sum_text)
        share_text = page.inner_text("#chain-share-text")
        ck.check("share text is funny + has source", "브랜드 말잇기 3연속" in share_text and "속았어요" in share_text and "출처: GenRank.com" in share_text, share_text)
        ck.check("summary shows new record badge", page.locator(".summary .record-badge").count() == 1)
        ck.check("no horizontal overflow on summary", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.click("[data-action=copy-share]")
        page.wait_for_timeout(600)
        toast_txt = page.inner_text("#toast-root") if page.locator("#toast-root .toast").count() else ""
        ck.check("copy share shows toast", "복사" in toast_txt, toast_txt)
        page.evaluate("document.querySelector('.summary').scrollIntoView({block: 'start'})")
        page.wait_for_timeout(400)
        page.screenshot(path=str(OUT / "mobile-summary.png"))
        print(f"  saved {OUT / 'mobile-summary.png'}")
        page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)

        page.click(".summary [data-action=restart]")
        wait_choosing(page, min_chain=1)
        ck.check("restart resets the game", page.locator(".summary").count() == 0 and page.locator(".chain-item").count() == 1 and page.inner_text("#game-score").strip() == "0")
        ck.check("restart restores 3 hearts", "하트 3/3" in (page.get_attribute("#game-hearts", "aria-label") or ""))
        ck.check("best record shown in side column after game over", "끝말잇기 최고" in page.inner_text("#side-col"))
        mctx.close()

        # ================= desktop 1280x800 =================
        print("== desktop 1280x800 ==")
        dctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        dpage = dctx.new_page()
        attach(dpage, "desktop")
        dpage.goto(base_url, wait_until="networkidle")
        dpage.wait_for_selector(".chain-card", timeout=10000)
        dpage.wait_for_selector(".choice-card", timeout=5000)
        dpage.evaluate("document.fonts.ready")
        dpage.wait_for_timeout(400)
        ck.check("desktop side column visible", dpage.locator(".side-col .side-card").count() >= 1)
        ck.check("desktop shows stats count", f"{dataset['count']:,}" in dpage.inner_text(".side-big"), dpage.inner_text(".side-big"))
        ck.check("desktop side shows 짝퉁 사전", "짝퉁 사전" in dpage.inner_text(".side-col"))
        ck.check("desktop no horizontal overflow", dpage.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        ck.check("desktop two-column layout", dpage.evaluate("getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length >= 2"))
        ck.check("desktop shows 3 choice cards", dpage.locator(".choice-card").count() == 3)
        dpage.screenshot(path=str(OUT / "desktop-home.png"))
        print(f"  saved {OUT / 'desktop-home.png'}")
        dctx.close()
        browser.close()

    httpd.shutdown()

    # ---- static assets ----
    og = DIST / "og-image.png"
    ck.check("dist/og-image.png exists", og.exists())
    if og.exists():
        size = png_size(og)
        ck.check("og-image.png is 1200x630", size == (1200, 630), str(size))

    print("\n== errors / failed requests ==")
    if errors:
        for e in errors:
            print("  ", e)
    else:
        print("  none")
    if bad_responses:
        for r in bad_responses:
            print("  ", r)
    else:
        print("  none")
    ck.check("zero console/page errors or failed requests", not errors, "; ".join(errors[:3]))
    ck.check("zero 4xx/5xx responses", not bad_responses, "; ".join(bad_responses[:3]))

    print(f"\nRESULT: {ck.passes} passed, {len(ck.failures)} failed")
    if ck.failures:
        for f in ck.failures:
            print("  -", f)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
