#!/usr/bin/env python3
"""
End-to-end v4 verification for 브랜드 말잇기 — 60점 돌파 업그레이드.

Checks (built dist/, headless Chromium, 390×844 mobile first):
  • static v4 artifacts: target one-liner, retention card, quick cards, chain-calculator teaser, FAQ
  • first screen above the fold: 연속 도전 · 도감 수집률 N/1,320 · 다음 문제 카운트다운(틱) · 오늘의 테마
    + 게임 카드/선택지 3개/두음법칙 스위치, 4 mode tabs intact, no horizontal overflow
  • 내 브랜드 최장 체인 계산기: quick card → 다이소 계산, 최장 체인 길이·상위 N%·도달 가능·블랙홀 글자,
    체인 카드 8개 + 전체 펼치기(연결 두음법칙·중복 검증), 공유 문구 clipboard, 링크 CTA,
    /?chain=토스 딥링크, 0건 Empty State(이유 + 인기 브랜드 5 + 검색어 지우기) → 인기 브랜드 클릭 계산
  • Empty State 3곳: 계산기 검색 · 데이터 탭 브랜드 검색 · 도감 필터
  • 결과 퍼널: 오늘의 5문제(오답) → Primary 도전장(내 점수) · Secondary 틀린 문제 다시 풀기 · Link CTA,
    도전장 clipboard, 틀린 문제 다시 풀기(드릴) → 오답 0 → Secondary 방금 본 브랜드로 체인 계산 → 계산기,
    첫 화면 리텐션 카드의 연속 도전·도감 수집률 즉시 갱신
  • desktop 1280×800 sanity
  • screenshots: verification/v4-mobile-home.png · v4-mobile-chain.png · v4-mobile-result.png · v4-mobile-empty.png

Usage:
    npm run build
    python3 scripts/verify_v4.py
"""
from __future__ import annotations

import functools
import http.server
import json
import os
import re
import socketserver
import sys
import threading
import urllib.parse
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = DIST / "data" / "brands.json"
OUT = ROOT / "verification"
PORT = 4191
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
    brands_set = set(by_name)
    brand_count = len(brands)
    OUT.mkdir(parents=True, exist_ok=True)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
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

    def attach(page, tag: str):
        def on_console(m, _tag=tag):
            if m.type != "error":
                return
            errors.append(f"[{_tag}] console.{m.type}: {m.text}")

        page.on("console", on_console)
        page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
        page.on("requestfailed", lambda r: errors.append(f"[{tag}] requestfailed: {r.url} {r.failure}"))

        def on_resp(r):
            if r.status >= 400:
                bad_responses.append(f"[{tag}] {r.status} {r.url}")

        page.on("response", on_resp)

    def no_overflow(pg, label):
        ck.check(label, pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

    def read_clipboard(pg):
        for _ in range(6):
            try:
                txt = pg.evaluate("() => navigator.clipboard.readText()")
                if txt:
                    return txt
            except Exception:
                pass
            pg.wait_for_timeout(150)
        return ""

    def wait_choosing(pg, timeout: int = 9000):
        pg.wait_for_function(
            "() => document.querySelectorAll('.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card').length === 3",
            timeout=timeout,
        )

    def read_choices(pg):
        return pg.eval_on_selector_all(
            ".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card",
            """els => els.map(e => ({
                idx: e.getAttribute('data-index'),
                name: e.querySelector('.choice-name').textContent.trim(),
            }))""",
        )

    def play_queue(pg, correct: bool, total: int = 5):
        """Play all `total` questions of a queue (daily/drill). Returns real brand names."""
        reals: list[str] = []
        for i in range(total):
            wait_choosing(pg)
            cs = read_choices(pg)
            real = next((c for c in cs if c["name"] in brands_set), None)
            fake = next((c for c in cs if c["name"] not in brands_set), None)
            if real is None or fake is None:
                ck.check(f"Q{i + 1}: 1 real + 2 fakes", False, str(cs))
                return reals
            reals.append(real["name"])
            if correct:
                pg.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{real["idx"]}"]')
                if i < total - 1:
                    pg.wait_for_function(
                        "() => document.querySelectorAll('.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card').length === 3",
                        timeout=6000,
                    )
            else:
                pg.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{fake["idx"]}"]')
                pg.wait_for_selector(".mode-panel:not([hidden]) .reveal-panel", timeout=3000)
                pg.click(".mode-panel:not([hidden]) .reveal-panel [data-action=advance]")
        return reals

    # ============ 1. static v4 artifacts ============
    print("== static v4 artifacts ==")
    index_html = (DIST / "index.html").read_text(encoding="utf-8")
    ck.check("static home has target persona one-liner", "출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제" in index_html and 'class="hero-target"' in index_html)
    ck.check("static home has retention card markers", all(x in index_html for x in ['data-retention-card', 'data-retention-streak', 'data-retention-collection', 'data-retention-countdown', 'data-retention-theme']))
    ck.check("static home retention shows 도감 수집률 + N/1,320 + countdown", "도감 수집률" in index_html and f"0<small>/{brand_count:,}</small>" in index_html and bool(re.search(r"data-retention-countdown>\d{2}:\d{2}:\d{2}<", index_html)))
    ck.check("static home has quick cards → /#chain · /#data", 'href="/#chain"' in index_html and 'href="/#data"' in index_html and "최장 체인 계산기" in index_html and "발견 리포트" in index_html)
    ck.check("static home has chain-calculator teaser + ?chain= link", 'id="chain-calculator"' in index_html and '/?chain=' in index_html and "내 브랜드 최장 체인 계산기" in index_html)
    ck.check("static home FAQ covers calculator + target persona", "내 브랜드 최장 체인 계산기는 무엇인가요?" in index_html and "누구를 위한 게임인가요?" in index_html)
    ck.check("static home keeps v3 discovery report + challenge entry", index_html.count('data-discovery="') == 5 and '/?challenge=' in index_html)
    ck.check("static home has no NaN/undefined", "NaN" not in index_html and ">undefined<" not in index_html)

    # sample /b/ page meta (full audit runs in `npm run verify:seo`)
    for name in ["다이소", "토스", "스타벅스"]:
        b = by_name[name]
        page_html = (DIST / "b" / b["slug"] / "index.html").read_text(encoding="utf-8")
        enc = urllib.parse.quote(b["slug"], safe="")
        ck.check(
            f"/b/{name} has title/description/og:title/og:description/og:url/canonical",
            all(tok in page_html for tok in [
                "<title>", 'name="description" content="', 'property="og:title" content="', 'property="og:description" content="',
                f'property="og:url" content="{SITE_URL}/b/{enc}"', f'rel="canonical" href="{SITE_URL}/b/{enc}"',
            ]),
        )

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ============ 2. mobile 390x844 home above the fold ============
        print("== mobile 390x844 home (first screen) ==")
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR", permissions=["clipboard-read", "clipboard-write"])
        page = mctx.new_page()
        attach(page, "mobile-home")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".choice-card", timeout=10000)

        target = page.locator(".hero-target")
        tbox = target.bounding_box()
        ck.check("hero-target persona line visible above the fold", target.is_visible() and target.inner_text().strip() == "출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제" and tbox["y"] + tbox["height"] < 160, str(tbox))
        intro = page.locator(".hero-intro")
        ck.check("v3 hero-intro copy intact", intro.inner_text().strip() == "출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기", intro.inner_text())

        rc = page.locator("[data-retention-card]")
        rbox = rc.bounding_box()
        rtext = rc.inner_text()
        ck.check("retention card visible on first screen", rc.is_visible() and rbox["y"] + rbox["height"] < 844, str(rbox))
        ck.check("retention: 연속 도전 streak", "연속 도전" in rtext and "0일" in rtext, rtext)
        ck.check("retention: 도감 수집률 N/1,320", "도감 수집률 0%" in rtext and f"0/{brand_count:,}" in rtext, rtext)
        cd1 = page.inner_text("[data-retention-countdown]").strip()
        ck.check("retention: 다음 문제까지 HH:MM:SS countdown", bool(re.match(r"^\d{2}:\d{2}:\d{2}$", cd1)), cd1)
        page.wait_for_timeout(1250)
        cd2 = page.inner_text("[data-retention-countdown]").strip()
        ck.check("retention: countdown ticks every second", cd2 != cd1 and bool(re.match(r"^\d{2}:\d{2}:\d{2}$", cd2)), f"{cd1} → {cd2}")
        theme_text = page.inner_text("[data-retention-theme]")
        theme_brand_link = page.locator("[data-retention-theme] a.retention-theme__brand")
        ck.check("retention: 오늘의 날짜 + 테마 + 추천 브랜드 link", ("오늘의 테마" in theme_text and "추천 브랜드" in theme_text and "요일" in theme_text and theme_brand_link.count() == 1), theme_text)
        tbrand = theme_brand_link.inner_text().strip()
        ck.check("retention: theme brand exists in snapshot with /b/ link", tbrand in brands_set and theme_brand_link.get_attribute("href") == f"/b/{urllib.parse.quote(by_name[tbrand]['slug'], safe='')}", tbrand)

        qcards = page.locator(".quick-card")
        ck.check("2 quick cards visible above the fold", qcards.count() == 2 and page.evaluate("() => [...document.querySelectorAll('.quick-card')].every(e => e.getBoundingClientRect().bottom < 844 && e.getBoundingClientRect().height > 30)"))
        qt = page.locator(".quick-cards").inner_text()
        ck.check("quick cards: 최장 체인 계산기 + 발견 리포트", "최장 체인 계산기" in qt and "발견 리포트" in qt, qt)
        ck.check("4 mode tabs intact", page.locator(".mode-pill").count() == 4)
        choices = page.locator(".choice-list:not(.is-revealed) .choice-card")
        ck.check("3 choices above the fold", choices.count() == 3 and page.evaluate("() => { const e = document.querySelectorAll('.choice-list:not(.is-revealed) .choice-card'); const r = e[e.length-1].getBoundingClientRect(); return r.bottom < window.innerHeight; }"))
        opts = page.locator(".game-options")
        obox = opts.bounding_box()
        ck.check("dueum switch fits above the fold", obox["y"] + obox["height"] <= 844, str(obox))
        no_overflow(page, "mobile home no horizontal overflow")
        page.screenshot(path=str(OUT / "v4-mobile-home.png"))
        print(f"  saved {OUT / 'v4-mobile-home.png'}")

        # ============ 3. chain calculator ============
        print("== 내 브랜드 최장 체인 계산기 ==")
        page.click("[data-open-chain]")
        page.wait_for_selector('#panel-chain:not([hidden]) .calc-result[data-calc-brand="다이소"]', timeout=20000)
        ck.check("quick card opens chain calculator tab with 다이소 computed", page.locator("#panel-chain:not([hidden])").count() == 1 and page.locator("#home-extras").is_hidden())
        res = page.locator(".calc-result")
        rtext = res.inner_text()
        m_len = re.search(r"상위", rtext)
        length = int(page.inner_text("[data-calc-length]").replace(",", ""))
        rarity = page.inner_text("[data-calc-rarity]").strip()
        reach = int(re.search(r"([\d,]+)", page.inner_text("[data-calc-reachable]")).group(1).replace(",", ""))
        bh = page.inner_text("[data-calc-blackhole]").strip()
        ck.check("result: longest chain length >= 15 with '개 브랜드'", length >= 15 and "개 브랜드" in rtext, str(length))
        ck.check("result: rarity badge '상위 N%' (1..100)", bool(re.match(r"^상위 \d{1,3}%$", rarity)) and 1 <= int(rarity.split()[1][:-1]) <= 100, rarity)
        ck.check("result: reachable brand count + %", reach >= length and "전체의" in rtext, rtext[:200])
        ck.check("result: ending black-hole syllable quoted + follow-up count line", bool(re.match(r"^‘.’$", bh)) and "블랙홀 글자" in rtext and ("이어 줄 브랜드" in rtext or "한방 확정" in rtext), bh)
        steps = page.locator(".calc-step")
        ck.check("result: first 8 chain brand cards (+ full length shown)", steps.count() == 8 and "최장 체인" in rtext and ("외" in rtext or length <= 8), str(steps.count()))
        ck.check("result: funnel primary '이 체인 공유하기' + secondary + GenRank·/b/·report links",
                 page.locator(".calc-result [data-action='calc-share']").inner_text().strip() == "이 체인 공유하기"
                 and page.locator(".calc-result [data-calc-again]").count() == 1
                 and page.locator(".calc-result a[href^='https://www.genrank.com/ko-kr/']").count() >= 1
                 and page.locator(".calc-result a[href^='/b/']").count() >= 1
                 and page.locator(".calc-result [data-open-data]").count() == 1)
        # screenshot with the first chain cards in view (before expanding the full chain)
        try:
            page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=5000)
        except Exception:
            pass
        page.locator(".calc-chain-wrap").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / "v4-mobile-chain.png"))
        print(f"  saved {OUT / 'v4-mobile-chain.png'}")

        # expand full chain and verify every edge
        page.locator(".calc-chain-all summary").click()
        chain_names = page.eval_on_selector_all(".calc-chain-full a", "els => els.map(e => e.textContent.trim())")
        ck.check("full chain expands to exactly the reported length", len(chain_names) == length, f"{len(chain_names)} vs {length}")
        ck.check("full chain starts with 다이소, no duplicates, all exist in snapshot", chain_names[0] == "다이소" and len(set(chain_names)) == len(chain_names) and all(n in brands_set for n in chain_names))
        bad = [f"{chain_names[i-1]}→{chain_names[i]}" for i in range(1, len(chain_names)) if dueum(chain_names[i][0]) != dueum(chain_names[i-1][-1])]
        ck.check("every chain edge is a valid dueum word-chain link", not bad, "; ".join(bad[:3]))
        no_overflow(page, "chain calculator no horizontal overflow")

        # share → clipboard
        page.evaluate("() => window.scrollTo(0, 0)")
        page.click(".calc-result [data-action='calc-share']")
        page.wait_for_timeout(400)
        toast_txt = page.inner_text("#toast-root") if page.locator("#toast-root .toast").count() else ""
        ck.check("share click shows toast", "복사" in toast_txt, toast_txt)
        clip = read_clipboard(page)
        ck.check("clipboard holds chain share text + ?chain= URL",
                 "브랜드 말잇기 최장 체인" in clip and f"‘다이소’에서 {length}개 브랜드" in clip and f"상위 {rarity.split()[1]}" in clip
                 and f"{SITE_URL}/?chain={urllib.parse.quote('다이소')}" in clip, clip)
        try:
            page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=5000)
        except Exception:
            pass

        # calculator empty state + popular brand recovery
        page.evaluate("() => window.scrollTo(0, 0)")
        page.fill("#calc-search", "zzzz없는브랜드")
        page.wait_for_selector(".empty-state--calc[data-empty-state]", timeout=3000)
        est = page.inner_text(".empty-state--calc")
        ck.check("calculator empty state: reason with query", "‘zzzz없는브랜드’와 일치하는 브랜드가 없어요" in est)
        ck.check("calculator empty state: 5 popular brand buttons + clear button",
                 page.locator(".empty-state--calc [data-calc-pick]").count() == 5 and page.locator(".empty-state--calc [data-calc-clear]").count() == 1, est)
        no_overflow(page, "calculator empty state no horizontal overflow")
        try:
            page.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=5000)
        except Exception:
            pass
        page.locator(".empty-state--calc").scroll_into_view_if_needed()
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / "v4-mobile-empty.png"))
        print(f"  saved {OUT / 'v4-mobile-empty.png'}")
        page.click(".empty-state--calc [data-calc-pick='토스']")
        page.wait_for_selector('.calc-result[data-calc-brand="토스"]', timeout=15000)
        ck.check("popular brand button in empty state computes that brand", page.locator('.calc-result[data-calc-brand="토스"]').count() == 1)

        # clear button resets search
        page.fill("#calc-search", "qqqq없음")
        page.wait_for_selector(".empty-state--calc [data-calc-clear]", timeout=3000)
        page.click(".empty-state--calc [data-calc-clear]")
        page.wait_for_selector('.calc-result[data-calc-brand="토스"]', timeout=5000)
        ck.check("clear search restores previous result", page.locator('.calc-result[data-calc-brand="토스"]').count() == 1)

        # back to game
        page.click("[data-calc-back]")
        page.wait_for_selector(".choice-card", timeout=5000)
        ck.check("← 게임으로 returns to play tab with home extras", page.locator("#home-extras").is_visible() and page.locator('[data-tab="play"]').get_attribute("aria-selected") == "true")
        mctx.close()

        # ============ 4. /?chain= deep link + unknown brand empty state ============
        print("== /?chain= deep link ==")
        dctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        dpage = dctx.new_page()
        attach(dpage, "chain-deeplink")
        dpage.goto(base + "/?chain=" + urllib.parse.quote("토스"), wait_until="networkidle")
        dpage.wait_for_selector('.calc-result[data-calc-brand="토스"]', timeout=20000)
        ck.check("/?chain=토스 opens the calculator on that brand directly", dpage.locator('#panel-chain:not([hidden]) .calc-result').count() == 1)
        no_overflow(dpage, "chain deep link no horizontal overflow")
        dpage.goto(base + "/?chain=" + urllib.parse.quote("없는브랜드가나다"), wait_until="networkidle")
        dpage.wait_for_selector(".empty-state--calc[data-empty-state]", timeout=10000)
        ut = dpage.inner_text(".empty-state--calc")
        ck.check("unknown ?chain= shows empty state (reason + popular + reset)",
                 "‘없는브랜드가나다’ 브랜드를 찾을 수 없어요" in ut and dpage.locator(".empty-state--calc [data-calc-pick]").count() == 5 and dpage.locator(".empty-state--calc [data-calc-clear]").count() == 1, ut[:120])
        dctx.close()

        # ============ 5. data tab + collection empty states ============
        print("== brand search + collection filter empty states ==")
        ectx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        ectx.add_init_script(
            "(() => { try { if (!localStorage.getItem('bw:collection')) localStorage.setItem('bw:collection', JSON.stringify({version:1, brands:{'다이소':{seen:2, correct:1, wrong:1, killer:false, last:'2026-12-30T01:00:00.000Z'}}})); } catch (e) {} })()"
        )
        epage = ectx.new_page()
        attach(epage, "empty-states")
        epage.goto(base + "/", wait_until="networkidle")
        epage.wait_for_selector(".choice-card", timeout=10000)
        epage.click('[data-tab="data"]')
        epage.wait_for_selector("#data-title", timeout=10000)
        epage.fill("#data-search", "zzzz없는검색어")
        epage.wait_for_selector("#data-search-results .empty-state--filter[data-empty-state]", timeout=3000)
        dst = epage.inner_text("#data-search-results .empty-state--filter")
        ck.check("data search empty state: reason + 5 popular buttons + clear", "‘zzzz없는검색어’와 일치하는 브랜드가 없어요" in dst and epage.locator("#data-search-results [data-data-popular]").count() == 5 and epage.locator("#data-search-results [data-data-clear]").count() == 1, dst[:120])
        epage.click("#data-search-results [data-data-clear]")
        epage.wait_for_selector(".search-hint", timeout=3000)
        ck.check("data search clear restores hint", epage.locator(".search-hint").count() == 1)
        epage.fill("#data-search", "없는검색어2")
        epage.wait_for_selector("#data-search-results [data-data-popular]", timeout=3000)
        epage.click("#data-search-results [data-data-popular='다이소']")
        epage.wait_for_selector("#data-search-results .search-item", timeout=3000)
        ck.check("popular brand button runs the search", "다이소" in epage.inner_text("#data-search-results"))

        epage.click('[data-tab="collection"]')
        epage.wait_for_selector("#collection-title", timeout=5000)
        epage.click('[data-collect-filter="killer"]')
        epage.wait_for_selector("#collection-list-wrap .empty-state--filter[data-empty-state]", timeout=3000)
        cst = epage.inner_text("#collection-list-wrap .empty-state--filter")
        ck.check("collection filter empty state: reason + popular links + reset",
                 "조건에 맞는 브랜드가 없어요" in cst and epage.locator("#collection-list-wrap .chip--popular").count() == 4
                 and epage.locator("#collection-list-wrap .chip--popular[href^='/b/']").count() == 4 and epage.locator("#collection-list-wrap [data-collect-clear]").count() == 1, cst[:140])
        no_overflow(epage, "collection empty state no horizontal overflow")
        epage.click("#collection-list-wrap [data-collect-clear]")
        epage.wait_for_selector("#collection-list-wrap .collect-item", timeout=3000)
        ck.check("collection reset shows saved brand again", "다이소" in epage.inner_text("#collection-list-wrap"))
        ectx.close()

        # ============ 6. result funnel: daily (wrong) → drill (correct) → chain calc ============
        print("== result funnel: 오늘의 5문제 → 드릴 → 체인 계산 ==")
        fctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            permissions=["clipboard-read", "clipboard-write"],
        )
        fpage = fctx.new_page()
        attach(fpage, "funnel")
        fpage.goto(base + "/", wait_until="networkidle")
        fpage.wait_for_selector(".choice-card", timeout=10000)
        fpage.click('[data-tab="daily"]')
        wait_choosing(fpage)
        daily_reals = play_queue(fpage, correct=False, total=5)
        fpage.wait_for_selector(".mode-panel:not([hidden]) .summary--daily", timeout=6000)
        sum_text = fpage.inner_text(".summary--daily")
        m = re.search(r"(\d+)\s*/\s*5 정답 · ([\d,]+)점", sum_text)
        daily_score = int(m.group(2).replace(",", "")) if m else -1
        ck.check("daily summary shows score", daily_score >= 0, sum_text[:80])

        funnel = fpage.locator(".summary--daily [data-funnel]")
        ck.check("daily result has a funnel block", funnel.count() == 1)
        ck.check("funnel order: primary → secondary → links", fpage.evaluate(
            "() => { const f = document.querySelector('.summary--daily [data-funnel]'); const k = [...f.children].map(e => e.className); return k.length >= 3 && k[0].includes('funnel__primary') && k[1].includes('funnel__secondary') && k[2].includes('funnel__links'); }"))
        prim = fpage.locator(".summary--daily .funnel__primary")
        ck.check("primary CTA = 도전장 보내기 (내 점수)", prim.get_attribute("data-action") == "share-challenge" and "친구에게 같은 문제 보내기" in prim.inner_text() and f"({daily_score:,}점)" in prim.inner_text(), prim.inner_text())
        seed_attr = prim.get_attribute("data-seed")
        ck.check("primary seeds today's KST date + my score", seed_attr == kst_today().replace("-", "") and prim.get_attribute("data-target") == str(daily_score), f"{seed_attr}/{prim.get_attribute('data-target')}")
        sec = fpage.locator(".summary--daily .funnel__secondary")
        ck.check("secondary CTA = 틀린 문제 다시 풀기 (오답 수)", sec.get_attribute("data-action") == "retry-missed" and "틀린 문제 다시 풀기" in sec.inner_text() and "5" in sec.inner_text(), sec.inner_text())
        links_text = fpage.locator(".summary--daily .funnel__links").inner_text()
        ck.check("link CTA = 오늘 발견한 브랜드 GenRank + 발견 리포트 전체 보기",
                 "오늘 발견한 브랜드" in links_text and "GenRank에서 보기" in links_text and "발견 리포트 전체 보기" in links_text
                 and fpage.locator(".summary--daily .funnel__links a[href^='https://www.genrank.com/ko-kr/']").count() == 1
                 and fpage.locator(".summary--daily .funnel__links [data-open-data]").count() == 1, links_text)
        ck.check("daily share button count stays 1 for v3 compatibility", fpage.locator(".summary--daily [data-action='share-challenge']").count() == 1)

        prim.click()
        fpage.wait_for_timeout(400)
        clip = read_clipboard(fpage)
        expected = f"{SITE_URL}/?challenge={kst_today().replace('-', '')}&target={daily_score}"
        ck.check("daily primary copies challenge URL with my score", urllib.parse.unquote(clip.strip()) == expected, clip)
        try:
            fpage.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)
        except Exception:
            pass
        no_overflow(fpage, "daily result funnel no horizontal overflow")
        funnel.scroll_into_view_if_needed()
        fpage.wait_for_timeout(250)
        fpage.screenshot(path=str(OUT / "v4-mobile-result.png"))
        print(f"  saved {OUT / 'v4-mobile-result.png'}")

        # secondary → retry missed (drill), answer all correctly
        sec.click()
        fpage.wait_for_function("() => document.querySelector('.mode-panel:not([hidden]) .mode-context__pill--drill') !== null", timeout=5000)
        drill_reals = play_queue(fpage, correct=True, total=5)
        fpage.wait_for_selector(".mode-panel:not([hidden]) .summary--drill", timeout=6000)
        ck.check("drill replayed the 5 missed brands", drill_reals == daily_reals, f"{drill_reals} vs {daily_reals}")
        sec2 = fpage.locator(".summary--drill .funnel__secondary")
        ck.check("no-miss funnel secondary = 방금 본 브랜드로 체인 계산",
                 sec2.count() == 1 and sec2.get_attribute("data-action") == "chain-calc" and "방금 본 브랜드로 체인 계산" in sec2.inner_text(), sec2.inner_text() if sec2.count() else "")
        last_brand = sec2.get_attribute("data-brand")
        ck.check("chain-calc button points at the last brand seen", last_brand == drill_reals[-1], f"{last_brand} vs {drill_reals[-1]}")
        ck.check("drill funnel primary = 도전장 (내 점수)", "친구에게 5문제 도전장 보내기 (" in fpage.locator(".summary--drill .funnel__primary").inner_text(), fpage.locator(".summary--drill .funnel__primary").inner_text())
        sec2.click()
        fpage.wait_for_selector(f'.calc-result[data-calc-brand="{last_brand}"]', timeout=20000)
        ck.check("secondary CTA opens calculator for the brand just seen", fpage.locator("#panel-chain:not([hidden]) .calc-result").count() == 1)

        # back to home → retention reflects today's daily completion + collection progress
        fpage.click("[data-calc-back]")
        fpage.wait_for_selector(".choice-card", timeout=5000)
        rtext2 = fpage.inner_text("[data-retention-card]")
        ck.check("retention: streak updated to 1일 after today's daily", "1일" in rtext2 and "연속 도전" in rtext2, rtext2)
        coll_m = re.search(r"(\d+)/([\d,]+)", rtext2)
        ck.check("retention: collection count updated (N > 0)", bool(coll_m) and int(coll_m.group(1).replace(",", "")) > 0, rtext2)
        ck.check("retention: 도감 수집률 % no longer 0", "도감 수집률 0%" not in rtext2, rtext2)
        fctx.close()

        # ============ 7. desktop 1280x800 sanity ============
        print("== desktop 1280x800 ==")
        zctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        zpage = zctx.new_page()
        attach(zpage, "desktop")
        zpage.goto(base + "/", wait_until="networkidle")
        zpage.wait_for_selector(".choice-card", timeout=10000)
        ck.check("desktop: retention card + 2 quick cards visible", zpage.locator("[data-retention-card]").is_visible() and zpage.locator(".quick-card").count() == 2)
        no_overflow(zpage, "desktop home no horizontal overflow")
        zpage.click("[data-open-chain]")
        zpage.wait_for_selector('.calc-result[data-calc-brand="다이소"]', timeout=20000)
        no_overflow(zpage, "desktop calculator no horizontal overflow")
        zctx.close()

        browser.close()

    httpd.shutdown()

    required_shots = ["v4-mobile-home.png", "v4-mobile-chain.png", "v4-mobile-result.png", "v4-mobile-empty.png"]
    for shot in required_shots:
        ck.check(f"screenshot saved: verification/{shot}", (OUT / shot).is_file() and (OUT / shot).stat().st_size > 5000)

    ck.check("no console/page/request errors", not errors, "; ".join(errors[:4]))
    ck.check("no HTTP >= 400 responses", not bad_responses, "; ".join(bad_responses[:4]))

    print()
    if ck.failures:
        print(f"FAILED — {len(ck.failures)} failure(s), {ck.passes} passed")
        for f in ck.failures:
            print(f"  ✗ {f}")
        return 1
    print(f"PASS — {ck.passes} checks passed, 0 failed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
