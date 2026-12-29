#!/usr/bin/env python3
"""
End-to-end UI verification for the built app (dist/).

Serves dist/ on a local port and drives headless Chromium:
  - mobile 390x844: plays 3 real turns of 끝말잇기, waits out one timeout,
    solves/hints/wrong-answers all 5 rounds of 중간말잇기, opens the info modal
  - desktop 1280x800: loads the home screen
  - captures verification/{mobile-endchain,mobile-bridge,desktop-home}.png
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
import socketserver
import sys
import threading
from pathlib import Path
from urllib.parse import unquote, urlparse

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


def main() -> int:
    if not DIST.exists() or not DATA.exists():
        print("ERROR: dist/ not built. Run `npm run build` first.", file=sys.stderr)
        return 2
    dataset = json.loads(DATA.read_text(encoding="utf-8"))
    brands = dataset["brands"]
    by_name = {b["name"]: b for b in brands}
    names = [b["name"] for b in brands]

    def bridge_answers(left: str, right: str) -> list[dict]:
        out = []
        for b in brands:
            n = b["name"]
            if n in (left, right):
                continue
            if dueum(n[0]) == dueum(left[-1]) and dueum(n[-1]) == dueum(right[0]):
                out.append(b)
        out.sort(key=lambda b: -(b.get("score") or 0))
        return out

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
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(300)

        ck.check("title", "브랜드 말잇기" in page.title(), page.title())
        ck.check("header subtitle 2026-53주 · GenRank.com", "2026-53주 · GenRank.com" in page.inner_text(".site-header"))
        ck.check("visible GenRank attribution in header", "GenRank.com" in page.inner_text(".lockup__sub"))
        footer_text = page.inner_text(".site-footer")
        ck.check(
            "footer attribution text",
            "데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 주간)" in footer_text,
            footer_text[:120],
        )
        ck.check("header pill links to GenRank", page.get_attribute(".lockup__sub", "href") == "https://www.genrank.com/ko-kr" if page.locator(".lockup__sub").count() else False)
        ck.check("no horizontal overflow (mobile home)", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        ck.check("start chain has 1 item", page.locator(".chain-item").count() == 1)
        target = page.inner_text(".syllable-tile").strip()
        ck.check("prompt shows one syllable tile", len(target) == 1, target)

        # --- info modal ---
        page.click("[data-open-info]")
        page.wait_for_selector(".modal", timeout=3000)
        modal_text = page.inner_text(".modal")
        ck.check("info modal explains snapshot", "이번 주 스냅샷" in modal_text and "GenRank API" in modal_text)
        ck.check("info modal links API docs", page.locator('.modal a[href="https://www.genrank.com/data/api"]').count() >= 1)
        ck.check("info modal shows rules", "한방" in modal_text and "두음법칙" in modal_text and "힌트" in modal_text)
        page.keyboard.press("Escape")
        page.wait_for_timeout(150)
        ck.check("info modal closes on Escape", page.locator(".modal").count() == 0)

        # --- invalid move ---
        page.fill("#chain-input", "가나다라마바사")
        page.click("#chain-form button[type=submit]")
        page.wait_for_timeout(200)
        fb = page.inner_text("#chain-feedback")
        ck.check("unknown brand gets error feedback", "데이터에 없어요" in fb, fb)

        # --- 3 real moves via hints ---
        for turn in range(1, 4):
            if page.locator(".hint-chip").count() == 0:
                page.click("[data-action=hint]")
                page.wait_for_selector(".hint-chip", timeout=2000)
            if turn == 1:
                mask_text = page.inner_text(".hint-chip .hint-chip__mask")
                ck.check("hint chips are masked (○)", "○" in mask_text, mask_text)
                ck.check("hint chip shows length", "글자" in page.inner_text(".hint-chip .hint-chip__meta"))
            page.locator(".hint-chip").first.click()
            page.wait_for_timeout(150)
            chosen = page.input_value("#chain-input")
            ck.check(f"turn {turn}: hint chip fills a dataset brand", chosen in by_name, chosen)
            if chosen in dead_names:
                # A 한방 brand would end the game immediately — pick a live move instead.
                target_now = page.inner_text(".syllable-tile").strip()
                used_now = set(chain_names_on_page(page))
                live = next(
                    (b for b in brands
                     if b["name"] not in used_now and b["name"] not in dead_names
                     and dueum(b["name"][0]) == dueum(target_now)),
                    None,
                )
                ck.check(f"turn {turn}: live fallback move available", live is not None)
                if live:
                    page.fill("#chain-input", live["name"])
                    chosen = live["name"]
            before = page.locator(".chain-item").count()
            page.click("#chain-form button[type=submit]")
            page.wait_for_function(
                "(before) => document.querySelectorAll('.chain-item').length >= before + 2 || !!document.querySelector('.summary')",
                arg=before,
                timeout=6000,
            )
            if page.locator(".summary").count():
                ck.check(f"turn {turn}: game unexpectedly ended early", False)
                break
            ck.check(f"turn {turn}: player + AI items added", page.locator(".chain-item").count() == before + 2)
            ck.check(f"turn {turn}: player item has score bubble", page.locator(".chain-item--player .chain-points").count() == turn)

        ck.check("chain has 3 player moves", page.locator(".chain-item--player").count() == 3, str(page.locator(".chain-item--player").count()))
        ck.check("chain has AI replies", page.locator(".chain-item--ai").count() >= 1)
        score_text = page.inner_text("#chain-score")
        ck.check("score increased", score_text not in ("0", ""), score_text)
        ck.check("combo shows 3", page.inner_text("#chain-combo").strip().startswith("3"), page.inner_text("#chain-combo"))

        hrefs = page.eval_on_selector_all(
            ".chain-name",
            "els => els.map(e => ({href: e.getAttribute('href'), target: e.getAttribute('target'), rel: e.getAttribute('rel')}))",
        )
        ck.check("all chain names link to GenRank brand pages", len(hrefs) >= 3 and all(h["href"] and h["href"].startswith("https://www.genrank.com/ko-kr/e/") for h in hrefs))
        ck.check("chain links open in new tab safely", all(h["target"] == "_blank" and "noopener" in (h["rel"] or "") for h in hrefs))
        meta_text = page.inner_text(".chain-item.is-latest .chain-card__meta")
        ck.check("chain item shows category + rank + delta", "GenRank #" in meta_text, meta_text)
        ck.check("no horizontal overflow after moves", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

        # --- dueum toggle ---
        before_dueum = page.is_checked("#chain-dueum")
        page.locator(".switch").click()
        page.wait_for_timeout(150)
        after_dueum = page.is_checked("#chain-dueum")
        ck.check("dueum toggle flips", before_dueum != after_dueum)
        if page.is_checked("#chain-dueum") != before_dueum:
            page.locator(".switch").click()
            page.wait_for_timeout(150)
        ck.check("dueum toggle restores", page.is_checked("#chain-dueum") == before_dueum)

        # screenshot: mobile 끝말잇기
        page.screenshot(path=str(OUT / "mobile-endchain.png"))
        print(f"  saved {OUT / 'mobile-endchain.png'}")

        # --- timeout → summary (30s) ---
        print("  waiting 31s for the chain timeout summary…")
        page.click("[data-action=restart]")
        page.wait_for_timeout(1200)
        ck.check("restart resets the chain", page.locator(".chain-item").count() == 1 and page.inner_text("#chain-score") == "0")
        page.wait_for_selector("#chain-share-text", timeout=36000)
        summary_text = page.inner_text(".summary")
        ck.check("timeout summary appears", "시간 초과" in summary_text, summary_text[:100])
        share_text = page.inner_text("#chain-share-text")
        ck.check("chain share text has source", "출처: GenRank.com" in share_text and "브랜드 말잇기" in share_text, share_text)
        ck.check("summary has 다시 도전", page.locator(".summary [data-action=restart]").count() == 1)
        page.click("[data-action=copy-share]")
        page.wait_for_timeout(600)
        toast_txt = page.inner_text("#toast-root") if page.locator("#toast-root .toast").count() else ""
        ck.check("copy share shows toast", "복사" in toast_txt, toast_txt)
        page.click(".summary [data-action=restart]")
        page.wait_for_timeout(500)
        ck.check("restart after summary starts a new game", page.locator(".chain-item").count() == 1 and page.locator(".summary").count() == 0)

        # ================= mobile 중간말잇기 =================
        page.click("#tab-bridge")
        page.wait_for_selector(".bridge-board", timeout=5000)
        page.wait_for_timeout(300)
        page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)
        ck.check("bridge tab activates", page.get_attribute("#tab-bridge", "aria-selected") == "true")
        ck.check("mode head switches to 중간말잇기", "중간말잇기" in page.inner_text("#mode-head"))
        ck.check("bridge blank tile shows ?", page.inner_text(".bridge-tile--blank .bridge-tile__name").strip() == "?")
        ck.check("bridge HUD shows round 1/5", "1" in page.inner_text("#bridge-round") and "/5" in page.inner_text("#bridge-round"))

        def read_edges():
            edges = page.locator(".bridge-tile--edge .bridge-tile__name")
            return edges.nth(0).inner_text().replace("\n", "").strip(), edges.nth(1).inner_text().replace("\n", "").strip()

        left, right = read_edges()
        ck.check("bridge left/right are dataset brands", left in by_name and right in by_name, f"{left} / {right}")
        ck.check("bridge guide visible", "끝 글자" in page.inner_text("#mode-head") and "첫 글자" in page.inner_text("#mode-head"))
        edge_links = page.eval_on_selector_all(".bridge-tile--edge", "els => els.map(e => e.getAttribute('href'))")
        ck.check("bridge edge tiles link to GenRank", all(h and h.startswith("https://www.genrank.com/ko-kr/e/") for h in edge_links))

        # hint 1 → screenshot mobile bridge
        page.click("#panel-bridge [data-action=hint]")
        page.wait_for_timeout(250)
        ck.check("hint 1 opens category + rank", page.locator(".hint-step.is-open").count() == 1 and "위" in page.inner_text(".hint-step.is-open"))
        ck.check("hint counter shows 1/3", "1/3" in page.inner_text(".hint-panel .eyebrow"))
        page.screenshot(path=str(OUT / "mobile-bridge.png"))
        print(f"  saved {OUT / 'mobile-bridge.png'}")

        def solve_round():
            l, r = read_edges()
            answers = bridge_answers(l, r)
            return l, r, answers

        # round 1: correct via dataset answer
        l1, r1, a1 = solve_round()
        ck.check("bridge round 1 has an answer", len(a1) >= 1, f"{l1} → ? → {r1}")
        if a1:
            page.fill("#bridge-input", a1[0]["name"])
            page.click("#bridge-form button[type=submit]")
            page.wait_for_selector(".reveal-panel", timeout=3000)
            rev = page.inner_text(".reveal-panel")
            ck.check("round 1 solved → 정답 reveal", "정답" in rev and a1[0]["name"] in rev, rev[:80])
            ck.check("reveal shows point breakdown", "기본 100" in rev)
            ck.check("reveal brand card links to GenRank", page.get_attribute(".reveal-panel .brand-card", "href").startswith("https://www.genrank.com/ko-kr/e/"))
            ck.check("reveal shows next button", page.locator(".reveal-panel [data-action=next-round]").count() == 1)
        page.click(".reveal-panel [data-action=next-round]")
        page.wait_for_timeout(300)

        # round 2: wrong real brand
        l2, r2, a2 = solve_round()
        answer_names = {b["name"] for b in a2}
        wrong = next(n for n in names if n not in answer_names and n not in (l2, r2) and dueum(n[0]) != dueum(l2[-1]))
        page.fill("#bridge-input", wrong)
        page.click("#bridge-form button[type=submit]")
        page.wait_for_selector(".reveal-panel", timeout=3000)
        rev2 = page.inner_text(".reveal-panel")
        ck.check("round 2 wrong → miss reveal", "아쉬워요" in rev2 and "0점" in rev2, rev2[:80])
        ck.check("wrong reveal names the canonical answer", "정답은" in rev2)
        page.click(".reveal-panel [data-action=next-round]")
        page.wait_for_timeout(300)

        # round 3: reveal via third hint
        page.click("#panel-bridge [data-action=hint]")
        page.wait_for_timeout(180)
        page.click("#panel-bridge [data-action=hint]")
        page.wait_for_timeout(180)
        open_steps = page.locator(".hint-step.is-open").count()
        step2_text = page.locator(".hint-step.is-open").nth(1).inner_text() if open_steps >= 2 else ""
        ck.check("hint 2 opens choseong + length", open_steps == 2 and "글자" in step2_text, step2_text)
        page.click("#panel-bridge [data-action=hint]")
        page.wait_for_selector(".reveal-panel", timeout=3000)
        rev3 = page.inner_text(".reveal-panel")
        ck.check("round 3 third hint reveals answer (skip)", "정답 공개" in rev3 and "0점" in rev3, rev3[:80])
        page.click(".reveal-panel [data-action=next-round]")
        page.wait_for_timeout(300)

        # round 4: correct
        l4, r4, a4 = solve_round()
        if a4:
            page.fill("#bridge-input", a4[0]["name"])
            page.click("#bridge-form button[type=submit]")
            page.wait_for_selector(".reveal-panel", timeout=3000)
            ck.check("round 4 solved", "정답" in page.inner_text(".reveal-panel"))
        page.click(".reveal-panel [data-action=next-round]")
        page.wait_for_timeout(300)

        # round 5: correct → summary
        l5, r5, a5 = solve_round()
        if a5:
            page.fill("#bridge-input", a5[0]["name"])
            page.click("#bridge-form button[type=submit]")
            page.wait_for_selector(".reveal-panel", timeout=3000)
            ck.check("round 5 solved", "정답" in page.inner_text(".reveal-panel"))
        ck.check("last round button says 결과 보기", "결과 보기" in page.inner_text(".reveal-panel [data-action=next-round]"))
        page.click(".reveal-panel [data-action=next-round]")
        page.wait_for_selector(".summary--done", timeout=3000)
        sum_text = page.inner_text(".summary--done")
        ck.check("bridge summary shows 3/5 correct", "3/5" in sum_text, sum_text[:120])
        ck.check("bridge summary review has 5 rows", page.locator(".review-item").count() == 5)
        bshare = page.inner_text("#bridge-share-text")
        ck.check("bridge share text", "중간말잇기 5문제 중 3개 정답" in bshare and "출처: GenRank.com" in bshare, bshare)
        ck.check("no horizontal overflow (bridge)", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        page.evaluate("document.querySelector('.summary--done').scrollIntoView({block: 'start'})")
        page.wait_for_timeout(450)
        page.screenshot(path=str(OUT / "mobile-bridge-summary.png"))
        print(f"  saved {OUT / 'mobile-bridge-summary.png'}")
        mctx.close()

        # ================= desktop 1280x800 =================
        print("== desktop 1280x800 ==")
        dctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        dpage = dctx.new_page()
        attach(dpage, "desktop")
        dpage.goto(base_url, wait_until="networkidle")
        dpage.wait_for_selector(".chain-card", timeout=10000)
        dpage.evaluate("document.fonts.ready")
        dpage.wait_for_timeout(400)
        ck.check("desktop side column visible", dpage.locator(".side-col .side-card").count() >= 1)
        ck.check("desktop shows stats count", f"{dataset['count']:,}" in dpage.inner_text(".side-big"), dpage.inner_text(".side-big"))
        ck.check("desktop no horizontal overflow", dpage.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        ck.check("desktop two-column layout", dpage.evaluate("getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length >= 2"))
        dpage.screenshot(path=str(OUT / "desktop-home.png"))
        print(f"  saved {OUT / 'desktop-home.png'}")
        dctx.close()
        browser.close()

    httpd.shutdown()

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
