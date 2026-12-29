#!/usr/bin/env python3
"""
End-to-end v2 verification for 브랜드 말잇기 — prerendered SSG + new modes.

Checks (built dist/, headless Chromium):
  • static raw HTML + no-JS home (rich Korean content, GenRank links, /b/ directory, FAQ, footer)
  • 1,320 static brand pages + sitemap.xml + robots.txt
  • fetch failure → clean retry UI
  • mobile 390x844: home above-the-fold, infinite game → summary (run insights + follow-up CTAs),
    틀린 브랜드 다시 도전, 약한 카테고리 집중 도전, 이번 주 데이터 tab (+ search + empty state),
    내 브랜드 도감 tab (+ search/filter + empty state), 오늘의 5문제 (deterministic, streak, countdown,
    emoji grid, reload persistence, replay), corrupt localStorage fallback, hash deep links
  • brand page (/b/다이소) mobile + desktop, killer brand page
  • desktop 1280x800 layout
  • screenshots: verification/v2-mobile-home.png · v2-mobile-summary.png · v2-mobile-daily.png ·
    v2-mobile-insights.png · v2-brand-page.png (plus v2-mobile-collection.png, v2-desktop-home.png)

Usage:
    npm run build
    python3 scripts/verify_v2.py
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
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = DIST / "data" / "brands.json"
OUT = ROOT / "verification"
PORT = 4189
SITE_URL = "https://brand-wordchain.vercel.app"

for _lib in (
    "/workspace/work/.chromium-libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/work/.playwright-libs/root/usr/lib/x86_64-linux-gnu",
):
    if Path(_lib).exists():
        os.environ["LD_LIBRARY_PATH"] = f"{_lib}:{os.environ.get('LD_LIBRARY_PATH', '')}"

from playwright.sync_api import sync_playwright  # noqa: E402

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


def kst_today() -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=9)).strftime("%Y-%m-%d")


class Checker:
    def __init__(self):
        self.failures: list[str] = []
        self.passes = 0

    def check(self, label: str, cond: bool, detail: str = "") -> bool:
        if cond:
            self.passes += 1
            print(f"  ok   {label}")
            return True
        msg = f"{label}{(' — ' + str(detail)) if detail else ''}"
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
    slug_by_name = {b["name"]: b["slug"] for b in brands}
    brand_by_slug = {b["slug"]: b for b in brands}
    pure_hangul = re.compile(r"^[가-힣]{2,}$")

    first_by_dueum: dict[str, list[str]] = {}
    for n in names:
        first_by_dueum.setdefault(dueum(n[0]), []).append(n)
    dead_names = {n for n in names if not any(x != n for x in first_by_dueum.get(dueum(n[-1]), []))}
    killer_brand = brand_by_slug[next(b["slug"] for b in brands if b["name"] in dead_names)]
    daiso = by_name["다이소"]

    def check_static_assets(ck: Checker) -> None:
        print("== static build artifacts ==")
        index_html = (DIST / "index.html").read_text(encoding="utf-8")
        page_count = sum(1 for p in (DIST / "b").glob("*/index.html"))
        ck.check("dist/b brand pages == 1,320", page_count == len(brands), str(page_count))
        ck.check("raw index.html contains <h1>브랜드 말잇기</h1>", "<h1>브랜드 말잇기</h1>" in index_html)
        ck.check("raw index.html has crisp one-line intro", "진짜 브랜드 1개 vs 짝퉁 2개" in index_html and "GenRank 1,320개 브랜드 끝말잇기" in index_html)
        ck.check("raw index.html contains real genrank.com/ko-kr/e links",
                 len(re.findall(r'href="https://www\.genrank\.com/ko-kr/[ec]/', index_html)) >= 30,
                 str(len(re.findall(r'href="https://www\.genrank\.com/ko-kr/[ec]/', index_html))))
        ck.check("raw index.html links brand directory /b/{slug}",
                 len(re.findall(r'href="/b/', index_html)) >= len(brands),
                 str(len(re.findall(r'href="/b/', index_html))))
        ck.check("raw index.html has FAQ + JSON-LD", "자주 묻는 질문" in index_html and '"@type":"FAQPage"' in index_html and "application/ld+json" in index_html)
        ck.check("raw index.html footer names GenRank + week",
                 "데이터 출처:" in index_html and "GenRank.com" in index_html and "2026-12-27 / 2026-53주" in index_html)
        ck.check("raw index.html keeps Vite entry script", "<script" in index_html and "/assets/" in index_html)

        sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8")
        ck.check("sitemap.xml valid with 1,321 urls", sitemap.startswith("<?xml") and sitemap.count("<loc>") == len(brands) + 1, str(sitemap.count("<loc>")))
        daiso_enc = urllib.parse.quote(daiso["slug"], safe="")
        ck.check("sitemap includes 다이소 brand URL", f"<loc>{SITE_URL}/b/{daiso_enc}</loc>" in sitemap)
        robots = (DIST / "robots.txt").read_text(encoding="utf-8")
        ck.check("robots.txt points to sitemap", f"Sitemap: {SITE_URL}/sitemap.xml" in robots and "Allow: /" in robots)
        ck.check("brand-page.css present in dist", (DIST / "brand-page.css").exists())
        daiso_page = (DIST / "b" / daiso["slug"] / "index.html").read_text(encoding="utf-8")
        ck.check("dist/b/다이소/index.html has h1 + canonical + JSON-LD",
                 f'<h1 class="bp-name">다이소</h1>' in daiso_page
                 and f'rel="canonical" href="{SITE_URL}/b/{daiso_enc}"' in daiso_page
                 and '"@type":"WebPage"' in daiso_page and '"@type":"BreadcrumbList"' in daiso_page)
        ck.check("dist/b/다이소/index.html links GenRank + next brands",
                 daiso["url"] in daiso_page and daiso_page.count('href="/b/') >= 6)
        ck.check("brand page embeds measurement week", "2026-12-27 / 2026-53주" in daiso_page)

    OUT.mkdir(parents=True, exist_ok=True)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            # Clean URLs: /b/{slug} (no trailing slash) serves /b/{slug}/index.html with HTTP 200.
            split = urllib.parse.urlsplit(self.path)
            p = urllib.parse.unquote(split.path)
            if not p.endswith("/") and (DIST / p.lstrip("/") / "index.html").is_file():
                self.path = split.path + "/" + (("?" + split.query) if split.query else "")
            super().do_GET()

    socketserver.TCPServer.allow_reuse_address = True
    handler = functools.partial(Handler, directory=str(DIST))
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{PORT}"

    ck = Checker()
    errors: list[str] = []
    bad_responses: list[str] = []
    allow_500_brands = {"on": False}

    def attach(page, tag: str):
        def on_console(m, _tag=tag):
            if m.type != "error":
                return
            if allow_500_brands["on"] and "500" in m.text:
                return
            errors.append(f"[{_tag}] console.{m.type}: {m.text}")
        page.on("console", on_console)
        page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
        page.on("requestfailed", lambda r: errors.append(f"[{tag}] requestfailed: {r.url} {r.failure}"))
        def on_resp(r):
            if r.status >= 400:
                if allow_500_brands["on"] and "data/brands.json" in r.url and r.status == 500:
                    return
                bad_responses.append(f"[{tag}] {r.status} {r.url}")
        page.on("response", on_resp)

    def read_choices(pg):
        return pg.eval_on_selector_all(
            ".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card",
            """els => els.map(e => ({
                idx: e.getAttribute('data-index'),
                name: e.querySelector('.choice-name').textContent.trim(),
            }))""",
        )

    def wait_choosing(pg, timeout: int = 9000):
        pg.wait_for_function(
            "() => document.querySelectorAll('.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card').length === 3",
            timeout=timeout,
        )

    def no_overflow(pg, label):
        ck.check(label, pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

    check_static_assets(ck)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ============ 1. No-JS static rendering (390 mobile) ============
        print("== no-JS static home + brand page (390x844) ==")
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR", java_script_enabled=False)
        page = mctx.new_page()
        attach(page, "nojs")
        page.goto(base + "/", wait_until="load")
        body_text = page.inner_text("body")
        ck.check("no-JS home shows intro + game hook", "진짜 브랜드 1개 vs 짝퉁 2개" in body_text and "시작하는 진짜 브랜드는?" in body_text)
        ck.check("no-JS home shows featured chain + weekly insights", "이번 주 대표 체인" in body_text and "이번 주 데이터 인사이트" in body_text)
        ck.check("no-JS home shows brand directory + FAQ", "브랜드 도감" in body_text and "자주 묻는 질문" in body_text)
        ck.check("no-JS home footer source", "데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 / 2026-53주)" in body_text, body_text[-200:])
        ck.check("no-JS home external GenRank links", page.locator('a[href^="https://www.genrank.com/ko-kr"]').count() >= 30, str(page.locator('a[href^="https://www.genrank.com/ko-kr"]').count()))
        ck.check("no-JS home internal /b/ links", page.locator('a[href^="/b/"]').count() >= 100, str(page.locator('a[href^="/b/"]').count()))
        no_overflow(page, "no-JS home no horizontal overflow")
        page.goto(base + f"/b/{urllib.parse.quote(killer_brand['slug'], safe='')}", wait_until="load")
        killer_text = page.inner_text("body")
        ck.check("no-JS killer brand page explains 한방", "한방 브랜드!" in killer_text and "+100점" in killer_text)
        mctx.close()

        # ============ 2. Fetch failure → retry ============
        print("== fetch failure → retry ==")
        ectx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        epage = ectx.new_page()
        attach(epage, "retry")
        allow_500_brands["on"] = True
        epage.route("**/data/brands.json", lambda route: route.fulfill(status=500, content_type="text/plain", body="boom"))
        epage.goto(base + "/", wait_until="domcontentloaded")
        epage.wait_for_selector("#boot-retry", timeout=8000)
        err_text = epage.inner_text(".boot")
        ck.check("brands.json failure shows clean error + retry", "데이터를 불러오지 못했어요" in err_text and "다시 시도" in err_text, err_text[:80])
        epage.unroute("**/data/brands.json")
        allow_500_brands["on"] = False
        epage.click("#boot-retry")
        epage.wait_for_selector(".chain-card", timeout=10000)
        epage.wait_for_selector(".choice-card", timeout=5000)
        ck.check("retry button reloads the game", epage.locator(".choice-card").count() == 3)
        ectx.close()

        # ============ 3. Mobile 390x844 full app flow ============
        print("== mobile 390x844 app flow ==")
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        page = mctx.new_page()
        attach(page, "mobile")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".chain-card", timeout=10000)
        page.wait_for_selector(".choice-card", timeout=5000)
        page.evaluate("document.fonts.ready")
        page.wait_for_timeout(300)

        # --- above the fold home ---
        intro = page.locator(".hero-intro")
        ck.check("intro visible above the fold", intro.is_visible() and intro.bounding_box()["y"] + intro.bounding_box()["height"] < 200)
        ck.check("intro one-line fits (no clipping)",
                 page.evaluate("() => { const e = document.querySelector('.hero-intro'); return e.scrollWidth <= e.clientWidth + 1; }"),
                 page.evaluate("() => { const e = document.querySelector('.hero-intro'); return e.scrollWidth + '/' + e.clientWidth; }"))
        ck.check("intro text names 진짜 브랜드 1개 vs 짝퉁 2개 + GenRank",
                 "진짜 브랜드 1개 vs 짝퉁 2개" in intro.inner_text() and "GenRank 1,320개 브랜드 끝말잇기" in intro.inner_text())
        pills = page.locator(".mode-pill")
        ck.check("4 mode pills visible", pills.count() == 4 and all(pills.nth(i).is_visible() for i in range(4)),
                 str([pills.nth(i).inner_text().strip() for i in range(4)]))
        ck.check("mode pill labels", [pills.nth(i).inner_text().strip().replace(" ", "") for i in range(4)] == ["무한도전", "오늘의5문제", "내도감", "이번주데이터"])
        ck.check("active pill is 무한 도전", "is-active" in (pills.nth(0).get_attribute("class") or ""))
        last_choice_box = page.locator(".choice-list .choice-card").last.bounding_box()
        ck.check("3 choices fit above the fold (bottom < 844)", last_choice_box["y"] + last_choice_box["height"] < 844, str(last_choice_box))
        options_box = page.locator(".game-options").bounding_box()
        ck.check("dueum switch fits above the fold", options_box["y"] + options_box["height"] <= 844, str(options_box))
        no_overflow(page, "mobile home no horizontal overflow")
        page.screenshot(path=str(OUT / "v2-mobile-home.png"))
        print(f"  saved {OUT / 'v2-mobile-home.png'}")

        # --- info modal v2 sections ---
        page.click("[data-open-info]")
        page.wait_for_selector(".modal", timeout=3000)
        modal_text = page.inner_text(".modal")
        ck.check("info modal includes v2 features", all(t in modal_text for t in ["오늘의 5문제", "내 브랜드 도감", "이번 주 데이터", "틀린 브랜드 다시 도전", "약한 카테고리 집중 도전"]))
        ck.check("info modal discloses AI tool scope", "AI 도구 사용 범위" in modal_text and "AI TTS" in modal_text)
        ck.check("info modal keeps original rules", "삼지선다" in modal_text and "한방" in modal_text and "두음법칙" in modal_text and "이번 주 스냅샷" in modal_text)
        page.click(".modal__close")
        page.wait_for_selector(".modal", state="detached", timeout=3000)
        wait_choosing(page)

        # --- infinite run: 1 correct + 3 wrong → summary ---
        missed_real: list[str] = []
        # turn 1: correct
        cs = read_choices(page)
        real = next(c for c in cs if c["name"] in by_name)
        page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{real["idx"]}"]')
        page.wait_for_selector(".choice-list.is-revealed", timeout=2000)
        ck.check("infinite: correct answer reveals emerald + banner", "진짜!" in page.inner_text(".beat-banner") or "한방 보너스" in page.inner_text(".beat-banner"))
        wait_choosing(page, timeout=5000)
        # turns 2-4: wrong
        for i in range(3):
            cs = read_choices(page)
            fake = next(c for c in cs if c["name"] not in by_name)
            page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{fake["idx"]}"]')
            page.wait_for_selector('.mode-panel:not([hidden]) .reveal-panel', timeout=3000)
            rev = page.inner_text('.mode-panel:not([hidden]) .reveal-panel')
            if i == 0:
                ck.check("infinite: wrong reveals 진짜는 + GenRank brand card", "진짜는" in rev and page.get_attribute('.mode-panel:not([hidden]) .reveal-panel .brand-card', 'href').startswith("https://www.genrank.com/ko-kr/e/"))
            rev_real = page.eval_on_selector('.mode-panel:not([hidden]) .reveal-panel .brand-card__name', 'e => e.textContent.trim()')
            missed_real.append(rev_real)
            btn_text = page.inner_text('.mode-panel:not([hidden]) .reveal-panel [data-action=advance]')
            page.click('.mode-panel:not([hidden]) .reveal-panel [data-action=advance]')
            if i < 2:
                wait_choosing(page, timeout=4000)
            else:
                ck.check("3rd heart → reveal button says 결과 보기", "결과 보기" in btn_text, btn_text)
        page.wait_for_selector(".summary", timeout=4000)
        sum_text = page.inner_text(".summary")
        ck.check("infinite summary reached", "하트 소진" in sum_text and "이번 판에서 발견한 GenRank 데이터" in sum_text, sum_text[:90])
        ck.check("summary run-insights card has 5 fact rows", page.locator(".run-insights .insight-row").count() == 5, str(page.locator(".run-insights .insight-row").count()))
        ck.check("run-insights facts labelled", ("이번 판 최고 상승" in sum_text or "이번 판 순위 변동" in sum_text) and all(t in sum_text for t in ["한방 브랜드", "최다 카테고리", "이어 치기 후보", "평균 주간 점수"]))
        ck.check("run-insights links to /b/ brand pages", page.locator('.run-insights a[href^="/b/"]').count() >= 1)
        ck.check("run-insights links to GenRank.com", page.locator('.run-insights a[href^="https://www.genrank.com/ko-kr"]').count() >= 2)
        ck.check("run-insights footer names measurement week", "2026-12-27 / 2026-53주" in page.inner_text(".run-insights__source"))
        ck.check("summary CTA: 틀린 브랜드 다시 도전 (3)", page.locator('.summary [data-action="retry-missed"]').count() == 1 and "틀린 브랜드 다시 도전" in page.inner_text('.summary [data-action="retry-missed"]') and "3" in page.inner_text('.summary [data-action="retry-missed"]'))
        ck.check("summary CTA: 약한 카테고리 집중 도전", page.locator('.summary [data-action="weak-category"]').count() == 1 and "약한 카테고리 집중 도전" in page.inner_text('.summary [data-action="weak-category"]'))
        ck.check("summary CTA: 오늘의 5문제 도전", page.locator('.summary [data-action="go-daily"]').count() == 1 and "오늘의 5문제 도전" in page.inner_text('.summary [data-action="go-daily"]'))
        ck.check("summary CTA: 다시 도전 kept", page.locator('.summary [data-action="restart"]').count() == 1)
        ck.check("summary misses are the 3 real brands", page.locator(".review-item.is-miss").count() == 3 and page.locator(".review-item.is-correct").count() == 1)
        no_overflow(page, "infinite summary no horizontal overflow")
        page.locator(".summary").screenshot(path=str(OUT / "v2-mobile-summary.png"))
        print(f"  saved {OUT / 'v2-mobile-summary.png'}")

        # --- 틀린 브랜드 다시 도전 (drill queue = 3 missed brands) ---
        page.click('.summary [data-action="retry-missed"]')
        wait_choosing(page)
        ctx_text = page.inner_text('.mode-panel:not([hidden]) .mode-context')
        ck.check("retry-missed drill starts with context pill", "틀린 브랜드 다시 도전" in ctx_text and "1/3" in page.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]'), ctx_text + " | " + page.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]'))
        ck.check("drill HUD replaces hearts with progress", page.locator('.mode-panel:not([hidden]) [id$="game-hearts"]').count() == 0 and page.locator('.mode-panel:not([hidden]) [id$="game-progress"]').count() == 1)
        drill_reals = []
        for i in range(3):
            wait_choosing(page)
            cs = read_choices(page)
            reals = [c for c in cs if c["name"] in by_name]
            ck.check(f"drill Q{i + 1}: 1 real + 2 fakes", len(reals) == 1 and sum(1 for c in cs if c["name"] not in by_name) == 2, str(cs))
            drill_reals.append(reals[0]["name"])
            page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{reals[0]["idx"]}"]')
            if i < 2:
                wait_choosing(page, timeout=5000)
            else:
                page.wait_for_selector(".summary--drill", timeout=5000)
        ck.check("retry-missed replays exactly the missed brands in order", drill_reals == missed_real, f"{drill_reals} vs {missed_real}")
        drill_sum = page.inner_text(".summary--drill")
        ck.check("drill summary: 3/3 정답 + 집중 도전 완료", "집중 도전 완료" in drill_sum and "3/3 정답" in drill_sum, drill_sum[:80])
        ck.check("drill summary has run-insights + back to infinite", page.locator(".summary--drill .run-insights").count() == 1 and page.locator('.summary--drill [data-action="request-infinite"]').count() == 1)

        # --- 약한 카테고리 집중 도전 (brands from one category) ---
        page.click('.summary--drill [data-action="weak-category"]')
        wait_choosing(page)
        ctx2 = page.inner_text('.mode-panel:not([hidden]) .mode-context')
        prog2 = page.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]')
        m2 = re.search(r"1/(\d+)", prog2)
        cat_total = int(m2.group(1)) if m2 else 0
        ck.check("weak-category drill context", "약한 카테고리 집중 도전" in ctx2 and "브랜드만" in ctx2 and cat_total >= 1, ctx2 + " | " + prog2)
        cat_drill_reals = []
        drill_wrong_idx = 1 if cat_total >= 2 else 0
        for i in range(cat_total):
            wait_choosing(page)
            cs = read_choices(page)
            reals = [c for c in cs if c["name"] in by_name]
            fakes = [c for c in cs if c["name"] not in by_name]
            ck.check(f"cat-drill Q{i + 1}: 1 real + 2 fakes", len(reals) == 1 and len(fakes) == 2)
            cat_drill_reals.append(reals[0]["name"])
            if i == drill_wrong_idx:
                page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{fakes[0]["idx"]}"]')
                page.wait_for_selector('.mode-panel:not([hidden]) .reveal-panel', timeout=3000)
                page.click('.mode-panel:not([hidden]) .reveal-panel [data-action=advance]')
            else:
                page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{reals[0]["idx"]}"]')
            if i < cat_total - 1:
                wait_choosing(page, timeout=5000)
        page.wait_for_selector(".summary--drill", timeout=5000)
        ck.check("weak-category brands share one category", len({by_name[n]["catName"] for n in cat_drill_reals}) == 1, str([by_name[n]["catName"] for n in cat_drill_reals]))
        cat_sum = page.inner_text(".summary--drill")
        expected_correct = cat_total - 1
        ck.check("weak-category summary correct count + retry-missed CTA", f"{expected_correct}/{cat_total} 정답" in cat_sum and page.locator('.summary--drill [data-action="retry-missed"]').count() == 1, cat_sum[:80])
        page.click('.summary--drill [data-action="request-infinite"]')
        wait_choosing(page)
        ck.check("request-infinite resets to fresh infinite game", page.locator('.mode-panel:not([hidden]) [id$="game-hearts"]').count() == 1 and page.locator(".chain-item").count() == 1 and page.inner_text('.mode-panel:not([hidden]) [id$="game-score"]').strip() == "0")

        # --- 이번 주 데이터 tab ---
        page.click('[data-tab="data"]')
        page.wait_for_selector("#data-title", timeout=3000)
        ck.check("data tab shows while game panel hidden", page.locator("#panel-game").is_hidden() and page.locator("#panel-data").is_visible())
        data_text = page.inner_text("#panel-data")
        ck.check("data tab headline + measurement week", "이번 주 데이터" in data_text and "GenRank 한국어 인덱스에서 찾은 이번 주 사실" in data_text and "2026-12-27 · 2026-53주" in data_text)
        ck.check("data tab stats show real snapshot numbers", "1,320" in data_text and "77.9%" in data_text and "292" in data_text)
        ck.check("data tab risers TOP 5 with prev→rank", page.locator(".riser-item").count() == 5 and data_text.count("지난주") >= 5 and "위 → 이번 주" in data_text)
        ck.check("data tab riser deltas are ▲", page.locator(".riser-item .delta--up").count() == 5)
        ck.check("data tab risers link internal /b/ + GenRank", page.locator('.riser-item a[href^="/b/"]').count() >= 5 and page.locator('.riser-item a[href^="https://www.genrank.com/ko-kr/e/"]').count() == 5)
        ck.check("data tab hub syllables lists", page.locator(".hub-item").count() == 10 and page.locator(".hub-tile").first.inner_text().strip() == "스")
        ck.check("data tab category bars TOP 8", page.locator(".cat-bar-row").count() == 8 and "패션 및 의류" in page.inner_text(".cat-bars"))
        ck.check("data tab many real GenRank links", page.locator('#panel-data a[href^="https://www.genrank.com/ko-kr"]').count() >= 20, str(page.locator('#panel-data a[href^="https://www.genrank.com/ko-kr"]').count()))
        # search
        page.fill("#data-search", "다이소")
        page.wait_for_selector(".search-item", timeout=2000)
        sr_text = page.inner_text("#data-search-results")
        ck.check("data search finds 다이소 with links", "다이소" in sr_text and page.locator('.search-item a[href^="/b/"]').count() >= 1 and page.locator('.search-item a[href^="https://www.genrank.com/ko-kr/e/"]').count() >= 1)
        page.fill("#data-search", "zzzz없는브랜드")
        page.wait_for_selector(".empty-state--filter", timeout=2000)
        ck.check("data search empty state", "일치하는 브랜드가 없어요" in page.inner_text("#data-search-results") and page.locator("#data-search-results [data-data-clear]").count() == 1)
        page.click("#data-search-results [data-data-clear]")
        page.wait_for_selector(".search-hint", timeout=2000)
        ck.check("data search clear restores hint & input", page.input_value("#data-search") == "" and page.locator(".search-item").count() == 0)
        no_overflow(page, "data tab no horizontal overflow")
        page.evaluate("window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / "v2-mobile-insights.png"))
        print(f"  saved {OUT / 'v2-mobile-insights.png'}")

        # --- 내 브랜드 도감 tab ---
        page.click('[data-tab="collection"]')
        page.wait_for_selector(".collection-panel", timeout=3000)
        col_text = page.inner_text(".collection-panel")
        ck.check("collection header + progress count", "내 브랜드 도감" in col_text and re.search(r"\d+ / 1,320", col_text) is not None, col_text[:80])
        ck.check("collection stats show mastered + fooled + killer", all(t in col_text for t in ["마스터", "속은 브랜드", "한방 발견", "도감 완성도"]))
        item_count = page.locator(".collect-item").count()
        ck.check("collection lists encountered brands", item_count >= 3, str(item_count))
        ck.check("collection items link /b/ + GenRank", page.locator('.collect-item a[href^="/b/"]').count() >= item_count and page.locator('.collect-item a[href^="https://www.genrank.com/ko-kr/e/"]').count() == item_count)
        ck.check("collection category progress bars", page.locator(".cat-progress-item").count() >= 1)
        first_seen_name = page.eval_on_selector(".collect-name", "e => e.textContent.replace('›', '').trim()")
        page.fill("#collection-search", first_seen_name[:2])
        page.wait_for_timeout(150)
        ck.check("collection search filters to matching brand", page.locator(".collect-item").count() >= 1 and first_seen_name in page.inner_text(".collect-list"))
        page.fill("#collection-search", "zzzz없는브랜드")
        page.wait_for_selector(".empty-state--filter", timeout=2000)
        ck.check("collection search empty state + clear button", "조건에 맞는 브랜드가 없어요" in page.inner_text("#collection-list-wrap") and page.locator("[data-collect-clear]").count() == 1)
        page.click("[data-collect-clear]")
        page.wait_for_selector(".collect-list", timeout=2000)
        ck.check("collection clear restores all items", page.locator(".collect-item").count() == item_count and page.input_value("#collection-search") == "")
        page.click('[data-collect-filter="mastered"]')
        page.wait_for_timeout(150)
        mastered_rows = page.locator(".collect-item").count()
        ck.check("collection filter mastered", mastered_rows >= 1 and page.locator(".collect-item .tag--mastered").count() == mastered_rows, str(mastered_rows))
        page.click('[data-collect-filter="fooled"]')
        page.wait_for_timeout(150)
        fooled_rows = page.locator(".collect-item").count()
        ck.check("collection filter fooled", fooled_rows >= 1 and page.locator(".collect-item .tag--fooled").count() == fooled_rows, str(fooled_rows))
        page.click('[data-collect-filter="all"]')
        page.wait_for_timeout(150)
        ck.check("collection filter all restores", page.locator(".collect-item").count() == item_count)
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('bw:collection') || '{}')")
        ck.check("collection persisted to localStorage", isinstance(stored, dict) and len(stored.get("brands", {})) >= 3, str(type(stored)))
        no_overflow(page, "collection tab no horizontal overflow")
        page.screenshot(path=str(OUT / "v2-mobile-collection.png"))
        print(f"  saved {OUT / 'v2-mobile-collection.png'}")

        # --- return to play: session resumed (paused while hidden) ---
        page.click('[data-tab="play"]')
        wait_choosing(page)
        ck.check("play tab resumes same infinite session", page.locator(".chain-item").count() == 1 and page.locator('.mode-panel:not([hidden]) [id$="game-hearts"]').count() == 1 and page.inner_text('.mode-panel:not([hidden]) [id$="game-score"]').strip() == "0")

        # --- 오늘의 5문제 ---
        today = kst_today()
        page.click('[data-tab="daily"]')
        wait_choosing(page)
        dctx_text = page.inner_text('.mode-panel:not([hidden]) .mode-context')
        ck.check("daily mode starts with KST date context", "오늘의 5문제" in dctx_text and today in dctx_text and "1/5" in page.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]'), dctx_text + " | " + page.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]'))
        ck.check("daily HUD shows 문항 1/5", "문항" in page.inner_text('.mode-panel:not([hidden]) .hud') and page.locator('.mode-panel:not([hidden]) [id$="game-hearts"]').count() == 0)
        daily_reals = []
        daily_pattern_expected = ["correct", "wrong", "correct", "correct", "wrong"]
        for i, kind in enumerate(daily_pattern_expected):
            wait_choosing(page)
            cs = read_choices(page)
            reals = [c for c in cs if c["name"] in by_name]
            fakes = [c for c in cs if c["name"] not in by_name]
            ck.check(f"daily Q{i + 1}: 1 real + 2 fakes & distinct", len(reals) == 1 and len(fakes) == 2 and len({c['name'] for c in cs}) == 3, str(cs))
            daily_reals.append(reals[0]["name"])
            if kind == "correct":
                page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{reals[0]["idx"]}"]')
                if i < 4:
                    wait_choosing(page, timeout=5000)
            else:
                page.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{fakes[0]["idx"]}"]')
                page.wait_for_selector('.mode-panel:not([hidden]) .reveal-panel', timeout=3000)
                btn = page.inner_text('.mode-panel:not([hidden]) .reveal-panel [data-action=advance]')
                if i == 4:
                    ck.check("daily last question wrong → 결과 보기", "결과 보기" in btn, btn)
                page.click('.mode-panel:not([hidden]) .reveal-panel [data-action=advance]')
                if i < 4:
                    wait_choosing(page, timeout=4000)
        page.wait_for_selector('.mode-panel:not([hidden]) .summary--daily', timeout=5000)
        dsum = page.inner_text('.mode-panel:not([hidden]) .summary--daily')
        ck.check("daily summary: 완료 badge + 3/5 정답", "오늘의 5문제 완료" in dsum and "3/5 정답" in dsum, dsum[:80])
        pat_label = page.get_attribute('.mode-panel:not([hidden]) .summary--daily .daily-pattern', 'aria-label') or ""
        ck.check("daily emoji grid 🟩🟥🟩🟩🟥", "🟩🟥🟩🟩🟥" in pat_label, pat_label)
        ck.check("daily streak shows 연속 도전 1일", "연속 도전" in dsum and "1일" in dsum)
        cd1 = page.inner_text('.mode-panel:not([hidden]) .summary--daily [data-daily-countdown]')
        ck.check("daily countdown HH:MM:SS", re.fullmatch(r"\d{2}:\d{2}:\d{2}", cd1) is not None, cd1)
        page.wait_for_timeout(1200)
        cd2 = page.inner_text('.mode-panel:not([hidden]) .summary--daily [data-daily-countdown]')
        ck.check("daily countdown ticks", cd1 != cd2, f"{cd1} → {cd2}")
        share_daily = page.inner_text("#daily-share-text")
        ck.check("daily share text has grid + streak + URL", "🟩🟥🟩🟩🟥 3/5" in share_daily and "연속 1일" in share_daily and "brand-wordchain.vercel.app" in share_daily, share_daily)
        ck.check("daily summary CTAs", page.locator('.summary--daily [data-action="retry-missed"]').count() == 1 and page.locator('.summary--daily [data-action="weak-category"]').count() == 1 and page.locator('.summary--daily [data-action="restart-daily"]').count() == 1 and page.locator('.summary--daily [data-action="request-infinite"]').count() == 1)
        ck.check("daily summary has run-insights card", page.locator('.mode-panel:not([hidden]) .summary--daily .run-insights').count() == 1 and "이번 판에서 발견한 GenRank 데이터" in dsum)
        stored_daily = page.evaluate("() => JSON.parse(localStorage.getItem('bw:daily') || '{}')")
        ck.check("daily record persisted (date/streak/pattern)",
                 stored_daily.get("lastDate") == today and stored_daily.get("streak") == 1
                 and (stored_daily.get("lastResult") or {}).get("pattern") == "🟩🟥🟩🟩🟥",
                 json.dumps(stored_daily, ensure_ascii=False))
        page.click('.mode-panel:not([hidden]) .summary--daily [data-action="copy-share"]')
        page.wait_for_timeout(500)
        ck.check("daily copy share toast", "복사" in (page.inner_text("#toast-root") if page.locator("#toast-root .toast").count() else ""))
        page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)
        page.locator('.mode-panel:not([hidden]) .summary--daily').screenshot(path=str(OUT / "v2-mobile-daily.png"))
        print(f"  saved {OUT / 'v2-mobile-daily.png'}")
        no_overflow(page, "daily summary no horizontal overflow")

        # reload → daily done view persists
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".chain-card", timeout=10000)
        page.click('[data-tab="daily"]')
        page.wait_for_selector(".summary--daily-done", timeout=3000)
        ddone = page.inner_text('.mode-panel:not([hidden]) .summary--daily-done')
        ck.check("reload: daily done view persists", "오늘의 5문제를 이미 풀었어요" in ddone and "3/5 정답" in ddone and "1일" in ddone, ddone[:80])
        ck.check("reload: done view keeps emoji grid", "🟩🟥🟩🟩🟥" in (page.get_attribute('.mode-panel:not([hidden]) .summary--daily-done .daily-pattern', 'aria-label') or ""))
        cd3 = page.inner_text('.mode-panel:not([hidden]) .summary--daily-done [data-daily-countdown]')
        page.wait_for_timeout(1200)
        cd4 = page.inner_text('.mode-panel:not([hidden]) .summary--daily-done [data-daily-countdown]')
        ck.check("reload: daily countdown ticks", re.fullmatch(r"\d{2}:\d{2}:\d{2}", cd3) is not None and cd3 != cd4, f"{cd3} → {cd4}")
        page.click('.mode-panel:not([hidden]) .summary--daily-done [data-action="restart-daily"]')
        wait_choosing(page)
        cs = read_choices(page)
        replay_real = next(c["name"] for c in cs if c["name"] in by_name)
        ck.check("same KST date → deterministic same first question after reload", replay_real == daily_reals[0], f"{replay_real} vs {daily_reals[0]}")
        ck.check("daily replay doesn't bump streak", page.evaluate("() => JSON.parse(localStorage.getItem('bw:daily') || '{}').streak") == 1)

        # hash deep links
        page.goto(base + "/#data", wait_until="networkidle")
        page.wait_for_selector("#data-title", timeout=8000)
        ck.check("hash deep link #data opens data tab", page.locator("#panel-data").is_visible())
        page.goto(base + "/#collection", wait_until="networkidle")
        page.wait_for_selector(".collection-panel", timeout=8000)
        ck.check("hash deep link #collection opens collection tab", page.locator("#panel-collection").is_visible())
        mctx.close()

        # ============ 4. corrupt localStorage fallback ============
        print("== corrupt localStorage fallback ==")
        cctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        cpage = cctx.new_page()
        attach(cpage, "corrupt")
        cpage.add_init_script("""
            localStorage.setItem('bw:collection', '{broken json');
            localStorage.setItem('bw:daily', 'not json at all');
            localStorage.setItem('bw:dueum', '!!!');
            localStorage.setItem('bw:chainBest', '{oops');
        """)
        cpage.goto(base + "/", wait_until="networkidle")
        cpage.wait_for_selector(".choice-card", timeout=10000)
        ck.check("corrupt storage: game still boots with 3 choices", cpage.locator(".choice-card").count() == 3)
        ck.check("corrupt storage: dueum defaults on", cpage.is_checked('.mode-panel:not([hidden]) [id$="game-dueum"]'))
        cpage.click('[data-tab="collection"]')
        cpage.wait_for_selector(".collection-panel", timeout=3000)
        ck.check("corrupt storage: empty collection state", "아직 모은 브랜드가 없어요" in cpage.inner_text(".collection-panel") and cpage.locator("[data-collect-play]").count() == 1)
        cpage.click("[data-collect-play]")
        wait_choosing(cpage)
        ck.check("empty collection CTA returns to play", cpage.locator("#panel-game").is_visible())
        cpage.click('[data-tab="daily"]')
        wait_choosing(cpage)
        ck.check("corrupt daily record: fresh daily challenge starts", "오늘의 5문제" in cpage.inner_text('.mode-panel:not([hidden]) .mode-context') and "1/5" in cpage.inner_text('.mode-panel:not([hidden]) [id$="game-progress"]'))
        cctx.close()

        # ============ 5. Brand page (390 mobile + 1280 desktop) ============
        print("== brand page /b/다이소 ==")
        bctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        bpage = bctx.new_page()
        attach(bpage, "brand")
        daiso_url = f"{base}/b/{urllib.parse.quote(daiso['slug'], safe='')}"
        resp = bpage.goto(daiso_url, wait_until="networkidle")
        ck.check("clean URL /b/다이소 returns HTTP 200", resp is not None and resp.status == 200, str(resp.status if resp else None))
        ck.check("brand page title + h1", "다이소" in bpage.title() and bpage.inner_text("h1").strip() == "다이소", bpage.title())
        btext = bpage.inner_text("body")
        ck.check("brand page shows category/rank/score/delta/한방여부", all(t in btext for t in ["제품", "GenRank #3", "주간 점수", "지난주 대비", "이어지는 브랜드", "2026-12-27 / 2026-53주"]))
        ck.check("brand page CTA → real GenRank brand URL", bpage.get_attribute(".bp-cta", "href") == daiso["url"], str(bpage.get_attribute(".bp-cta", "href")))
        next_links = bpage.eval_on_selector_all('.bp-next-list a[href^="/b/"]', "els => els.map(e => e.getAttribute('href'))")
        ck.check("brand page next chainable brands are internal /b/ links", len(next_links) >= 5, str(len(next_links)))
        ck.check("brand page has direct GenRank links for next brands", bpage.locator('.bp-next-list a[href^="https://www.genrank.com/ko-kr/e/"]').count() == len(next_links))
        ck.check("brand page quiz teaser: 3 choices, 1 real + 2 fakes", bpage.locator(".bp-quiz-choice").count() == 3 and bpage.locator(".bp-quiz-choice.is-real").count() == 1 and bpage.locator(".bp-quiz-choice.is-fake").count() == 2)
        ck.check("brand page quiz names 다이소/다잇소/다없소", "다이소" in bpage.inner_text(".bp-quiz") and "다잇소" in bpage.inner_text(".bp-quiz") and "다없소" in bpage.inner_text(".bp-quiz"))
        ck.check("brand page same-category links", bpage.locator(".bp-same-list a[href^='/b/']").count() >= 1)
        ld_scripts = bpage.eval_on_selector_all('script[type="application/ld+json"]', "els => els.map(e => e.textContent)")
        ld_ok = len(ld_scripts) >= 2
        ld_types = []
        for raw in ld_scripts:
            try:
                obj = json.loads(raw)
                ld_types.append(obj.get("@type"))
            except Exception:
                ld_ok = False
        ck.check("brand page JSON-LD valid (WebPage + BreadcrumbList)", ld_ok and "WebPage" in ld_types and "BreadcrumbList" in ld_types, str(ld_types))
        ck.check("brand page canonical", bpage.get_attribute('link[rel="canonical"]', "href") == f"{SITE_URL}/b/{urllib.parse.quote(daiso['slug'], safe='')}")
        ck.check("brand page footer source line", "데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 / 2026-53주)" in btext)
        no_overflow(bpage, "brand page mobile no horizontal overflow")
        bpage.screenshot(path=str(OUT / "v2-brand-page.png"), full_page=True)
        print(f"  saved {OUT / 'v2-brand-page.png'}")

        kslug = urllib.parse.quote(killer_brand["slug"], safe="")
        resp2 = bpage.goto(f"{base}/b/{kslug}", wait_until="networkidle")
        ktext = bpage.inner_text("body")
        ck.check("killer brand page HTTP 200 + 한방 explanation", resp2 is not None and resp2.status == 200 and "한방 브랜드" in ktext and "+100점" in ktext and "한방 브랜드!" in ktext, f"{killer_brand['name']} status {resp2.status if resp2 else None}")
        ck.check("killer brand page links to GenRank", bpage.locator('a[href^="https://www.genrank.com/ko-kr/e/"]').count() >= 1)
        resp3 = bpage.goto(f"{base}/b/{urllib.parse.quote(by_name['숨고']['slug'], safe='')}", wait_until="networkidle")
        ck.check("another brand page (/b/숨고) HTTP 200", resp3 is not None and resp3.status == 200 and bpage.inner_text("h1").strip() == "숨고")
        bctx.close()

        # ============ 6. Desktop 1280x800 ============
        print("== desktop 1280x800 ==")
        dctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        dpage = dctx.new_page()
        attach(dpage, "desktop")
        dpage.goto(base + "/", wait_until="networkidle")
        dpage.wait_for_selector(".chain-card", timeout=10000)
        dpage.wait_for_selector(".choice-card", timeout=5000)
        dpage.evaluate("document.fonts.ready")
        dpage.wait_for_timeout(300)
        ck.check("desktop: tabs + intro + 2-col layout", dpage.locator(".mode-pill").count() == 4 and dpage.locator(".hero-intro").is_visible() and dpage.evaluate("getComputedStyle(document.querySelector('.layout')).gridTemplateColumns.split(' ').length >= 2"))
        ck.check("desktop: side column shows risers TOP 3", "이번 주 순위 상승 TOP 3" in dpage.inner_text("#side-col"))
        ck.check("desktop: 3 choices", dpage.locator(".choice-card").count() == 3)
        no_overflow(dpage, "desktop home no horizontal overflow")
        dpage.screenshot(path=str(OUT / "v2-desktop-home.png"))
        print(f"  saved {OUT / 'v2-desktop-home.png'}")
        dpage.click('[data-tab="data"]')
        dpage.wait_for_selector("#data-title", timeout=3000)
        ck.check("desktop: data tab renders full insights", dpage.locator(".riser-item").count() == 5 and dpage.locator(".cat-bar-row").count() == 8)
        no_overflow(dpage, "desktop data tab no horizontal overflow")
        dpage.click('[data-tab="collection"]')
        dpage.wait_for_selector(".collection-panel", timeout=3000)
        ck.check("desktop: empty collection state clean", "아직 모은 브랜드가 없어요" in dpage.inner_text(".collection-panel"))
        no_overflow(dpage, "desktop collection no horizontal overflow")
        dpage.goto(f"{base}/b/{urllib.parse.quote(daiso['slug'], safe='')}", wait_until="networkidle")
        no_overflow(dpage, "desktop brand page no horizontal overflow")
        dctx.close()

        browser.close()

    httpd.shutdown()

    og = DIST / "og-image.png"
    ck.check("dist/og-image.png exists", og.exists())
    if og.exists():
        with og.open("rb") as f:
            head = f.read(24)
        ck.check("og-image.png is 1200x630", struct.unpack(">II", head[16:24]) == (1200, 630))

    required_shots = [
        "v2-mobile-home.png",
        "v2-mobile-summary.png",
        "v2-mobile-daily.png",
        "v2-mobile-insights.png",
        "v2-brand-page.png",
    ]
    for shot in required_shots:
        ck.check(f"screenshot exists: {shot}", (OUT / shot).exists() and (OUT / shot).stat().st_size > 5000)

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
    ck.check("zero unexpected 4xx/5xx responses", not bad_responses, "; ".join(bad_responses[:3]))

    print(f"\nRESULT: {ck.passes} passed, {len(ck.failures)} failed")
    if ck.failures:
        for f in ck.failures:
            print("  -", f)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
