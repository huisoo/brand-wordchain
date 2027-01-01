#!/usr/bin/env python3
"""
End-to-end v5 verification for 브랜드 말잇기 — 디자인 정교화 · /guide · 핵심 발견 카드.

Checks (built dist/, headless Chromium, 390×844 mobile first):
  • static: dist/guide/index.html (title · description · canonical · OG · HowTo/FAQ JSON-LD ·
    real STEP 1/2/3 examples · score formula · 두음법칙 · GenRank API v2 + weekly cron),
    sitemap lists /guide (1,322 URLs), static home header link + 4 highlight cards
  • mobile 390 home: 플레이 방법 link in header, 4 tabs intact, first fold still holds
    hero-target · retention card · quick cards · 3 choices · dueum switch (no v4 regressions)
  • /guide live: header link navigates to /guide, examples render, score example 45점,
    no horizontal overflow, screenshots v5-mobile-guide(.png) / v5-mobile-guide-example.png
  • play screen: solid-blue syllable tile, 7px timer bar, wrong-pick shake animation
    (choiceShake) + real-answer pop (choicePop), correct-pick pop + beat banner
  • data tab: highlights board rendered BEFORE the discovery report with 4 cards and
    bar widths that match value/max (327/1320, 122 vs 25, 7/9), screenshot v5-mobile-data.png
  • result: 다음에 뭘 할까요? next-step card, step numbers 1/2, funnel order intact
    (primary → secondary → links), screenshot v5-mobile-result.png
  • desktop 1280 sanity + no console/page/HTTP errors

Usage:
    npm run build
    python3 scripts/verify_v5.py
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
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = DIST / "data" / "brands.json"
OUT = ROOT / "docs" / "screenshots"
PORT = 4195
SITE_URL = "https://brand-wordchain.vercel.app"

for _lib in (
    "/workspace/work/.chromium-libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/work/.playwright-libs/root/usr/lib/x86_64-linux-gnu",
):
    if Path(_lib).exists():
        os.environ["LD_LIBRARY_PATH"] = f"{_lib}:{os.environ.get('LD_LIBRARY_PATH', '')}"

from playwright.sync_api import sync_playwright  # noqa: E402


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
    brands_set = {b["name"] for b in brands}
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
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=str(DIST)))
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
        page.on("requestfailed", lambda r: None if (r.failure or "").endswith("ERR_ABORTED") else errors.append(f"[{tag}] requestfailed: {r.url} {r.failure}"))

        def on_resp(r):
            if r.status >= 400:
                bad_responses.append(f"[{tag}] {r.status} {r.url}")

        page.on("response", on_resp)

    def no_overflow(pg, label):
        ck.check(label, pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))

    # ============ 1. static v5 artifacts ============
    print("== static v5 artifacts ==")
    guide_path = DIST / "guide" / "index.html"
    ck.check("dist/guide/index.html exists", guide_path.is_file())
    guide = guide_path.read_text(encoding="utf-8") if guide_path.is_file() else ""
    ck.check("guide: title + description + robots + canonical /guide + OG", all(tok in guide for tok in [
        "<title>플레이 방법", 'name="description" content="', 'name="robots" content="index,follow"',
        f'<link rel="canonical" href="{SITE_URL}/guide"', f'property="og:url" content="{SITE_URL}/guide"',
        'property="og:title"', 'property="og:image"', 'name="twitter:card" content="summary_large_image"',
    ]))
    ck.check("guide: HowTo + FAQPage + BreadcrumbList JSON-LD", all(t in guide for t in ['"@type":"HowTo"', '"@type":"FAQPage"', '"@type":"BreadcrumbList"']))
    ck.check("guide: STEP 1/2/3 example cards with real snapshot brands", all(t in guide for t in [
        'data-guide-step="1"', 'data-guide-step="2"', 'data-guide-step="3"', '>다이소<', '>다잇소<', '>다없소<',
        '‘소’로 시작하는 진짜 브랜드는?', '>소모임<', '한방 보너스 <strong>+100점</strong>',
    ]))
    ck.check("guide: score formula + worked example 45점", all(t in guide for t in ['기본', '+10', '1~3위', '+20', '4~10위', '+12', '11~30위', '+6', '콤보 × 5', '최대 +50', '10초 이상 남으면', '5초 이상 남으면', '45점']))
    ck.check("guide: 두음법칙 example + usage cards + data source and cron", all(t in guide for t in [
        'data-dueum-example', '유니클로', '노스페이스', '오늘의 5문제', '친구 도전장', '내 브랜드 최장 체인 계산기',
        '내 브랜드 도감', 'GenRank.com', 'API v2', 'language=ko', dataset["weekStart"], '매주 월요일 09:00 KST', "cron: '0 0 * * 1'", 'GENRANK_API_KEY',
    ]))
    ck.check("guide: no NaN/undefined/template leaks", not any(x in guide for x in ["NaN", ">undefined<", "${"]))
    ck.check("guide: links to styles", 'href="/brand-page.css"' in guide and 'href="/guide.css"' in guide)
    ck.check("guide.css served", (DIST / "guide.css").is_file() and (DIST / "brand-page.css").is_file())

    sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8")
    locs = re.findall(r"<loc>([^<]+)</loc>", sitemap)
    ck.check("sitemap: 1,322 URLs = home + /guide + 1,320 brand pages", len(locs) == brand_count + 2 and locs[0] == f"{SITE_URL}/" and locs[1] == f"{SITE_URL}/guide", f"{len(locs)} {locs[:2]}")
    ck.check("sitemap: every brand page listed", sum(1 for u in locs if "/b/" in u) == brand_count)
    ck.check("sitemap: /guide has priority 0.8", "<loc>" in sitemap and f"<loc>{SITE_URL}/guide</loc><lastmod>" in sitemap and "priority>0.8<" in sitemap)

    index_html = (DIST / "index.html").read_text(encoding="utf-8")
    ck.check("static home: header 플레이 방법 link → /guide", 'class="info-btn info-btn--guide" href="/guide">플레이 방법<' in index_html and 'class="info-btn" href="#faq">규칙<' in index_html)
    ck.check("static home: footer guide link", index_html.count('href="/guide"') >= 2)
    ck.check("static home: 4 highlight cards before the discovery report", index_html.count('data-highlight="') == 4 and index_html.index('data-highlights-board') < index_html.index('data-discovery="'))
    ck.check("static home: highlight headlines carry real numbers", all(t in index_html for t in [
        "GenRank 1위 ‘숨고’는 말잇기로 도달할 수 없어요", "‘스’로 끝나는 브랜드는 122개, 시작하는 브랜드는 25개뿐", "‘권’으로 끝나는 브랜드 9개 중 7개가 증권사",
    ]))
    ck.check("static home: no NaN/undefined", "NaN" not in index_html and ">undefined<" not in index_html)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ============ 2. mobile 390 home: header guide link + first fold ============
        print("== mobile 390x844 home ==")
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        page = mctx.new_page()
        attach(page, "mobile-home")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".choice-card", timeout=10000)

        gbtn = page.locator("a.info-btn--guide")
        ck.check("header: 플레이 방법 link visible with href=/guide", gbtn.count() == 1 and gbtn.is_visible() and gbtn.get_attribute("href") == "/guide" and gbtn.inner_text().strip() == "플레이 방법")
        ck.check("header: 규칙 button still present", page.locator("button.info-btn[data-open-info]").count() == 1)
        ck.check("4 mode tabs intact (no 5th tab)", page.locator(".mode-pill").count() == 4)
        ck.check("header fits on one row (390px)", page.evaluate("() => { const h=document.querySelector('.site-header'); const a=document.querySelector('.header-actions'); const r=a.getBoundingClientRect(); return r.right <= h.getBoundingClientRect().right + 1 && r.top < h.getBoundingClientRect().top + h.getBoundingClientRect().height; }"))
        target = page.locator(".hero-target")
        tbox = target.bounding_box()
        ck.check("hero-target persona line still above the fold (<160)", target.is_visible() and target.inner_text().strip() == "출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제" and tbox["y"] + tbox["height"] < 160, str(tbox))
        rc = page.locator("[data-retention-card]")
        rbox = rc.bounding_box()
        ck.check("retention card above the fold", rc.is_visible() and rbox["y"] + rbox["height"] < 844, str(rbox))
        qcards = page.locator(".quick-card")
        ck.check("2 quick cards above the fold", qcards.count() == 2 and page.evaluate("() => [...document.querySelectorAll('.quick-card')].every(e => e.getBoundingClientRect().bottom < 844)"))
        choices = page.locator(".choice-list:not(.is-revealed) .choice-card")
        ck.check("3 choices above the fold", choices.count() == 3 and page.evaluate("() => { const e = document.querySelectorAll('.choice-list:not(.is-revealed) .choice-card'); const r = e[e.length-1].getBoundingClientRect(); return r.bottom < window.innerHeight; }"))
        obox = page.locator(".game-options").bounding_box()
        ck.check("dueum switch above the fold", obox["y"] + obox["height"] <= 844, str(obox))
        no_overflow(page, "mobile home no horizontal overflow")
        page.screenshot(path=str(OUT / "v5-mobile-home.png"))
        print(f"  saved {OUT / 'v5-mobile-home.png'}")

        # play screen styling: solid blue syllable tile, 7px timer bar
        tile_bg = page.evaluate("() => getComputedStyle(document.querySelector('.mode-panel:not([hidden]) .syllable-tile')).backgroundColor")
        ck.check("play: syllable tile is solid Toss blue", tile_bg == "rgb(49, 130, 246)", tile_bg)
        tb_h = page.evaluate("() => document.querySelector('.mode-panel:not([hidden]) .timer-bar').getBoundingClientRect().height")
        ck.check("play: timer bar is 7px tall", abs(tb_h - 7) < 0.6, str(tb_h))

        # wrong pick → shake on the picked card + pop on the real card
        cur = page.eval_on_selector_all(".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card", "els => els.map(e => ({idx:e.getAttribute('data-index'), name:e.querySelector('.choice-name').textContent.trim()}))")
        fake = next(c for c in cur if c["name"] not in brands_set)
        real = next(c for c in cur if c["name"] in brands_set)
        page.click(f'.mode-panel:not([hidden]) .choice-card[data-index="{fake["idx"]}"]')
        page.wait_for_selector(".mode-panel:not([hidden]) .reveal-panel", timeout=3000)
        anims = page.evaluate("""() => {
            const wrong = document.querySelector('.choice-card--revealed.is-picked-wrong');
            const ok = document.querySelector('.choice-card--revealed.is-real');
            const b = document.querySelector('.reveal-panel .brand-card');
            return { wrong: wrong ? getComputedStyle(wrong).animationName : '', ok: ok ? getComputedStyle(ok).animationName : '', brand: !!b, text: document.querySelector('.reveal-title')?.textContent || '' };
        }""")
        ck.check("play: wrong pick shakes (choiceShake) and the real answer pops (choicePop)", anims["wrong"] == "choiceShake" and anims["ok"] == "choicePop", str(anims))
        ck.check("play: reveal panel shows the real brand card", anims["brand"] and real["name"] in anims["text"], anims["text"])
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(350)
        page.locator(".mode-panel:not([hidden]) .play-area").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / "v5-mobile-play.png"))
        print(f"  saved {OUT / 'v5-mobile-play.png'}")

        # new game → correct pick → choicePop on picked-right + beat banner
        page.click('.mode-panel:not([hidden]) [data-action="restart"]')
        page.wait_for_selector(".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card", timeout=5000)
        cur = page.eval_on_selector_all(".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card", "els => els.map(e => ({idx:e.getAttribute('data-index'), name:e.querySelector('.choice-name').textContent.trim()}))")
        real = next(c for c in cur if c["name"] in brands_set)
        page.click(f'.mode-panel:not([hidden]) .choice-card[data-index="{real["idx"]}"]')
        page.wait_for_selector(".mode-panel:not([hidden]) .beat-banner", timeout=3000)
        anim_ok = page.evaluate("() => { const el = document.querySelector('.choice-card--revealed.is-picked-right'); const bb = document.querySelector('.beat-banner'); return { card: el ? getComputedStyle(el).animationName : '', banner: bb ? bb.textContent.trim() : '' }; }")
        ck.check("play: correct pick pops (choicePop) + beat banner with score", anim_ok["card"] == "choicePop" and "+" in anim_ok["banner"] and ("점" in anim_ok["banner"] or "한방 보너스" in anim_ok["banner"]), str(anim_ok))

        # ============ 3. /guide through the header link ============
        print("== /guide ==")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".choice-card", timeout=10000)
        page.click("a.info-btn--guide")
        page.wait_for_url("**/guide", timeout=10000)
        page.wait_for_selector(".gd-h1", timeout=10000)
        ck.check("header link opens /guide", page.url.rstrip("/").endswith("/guide"))
        ck.check("guide h1 + lead", page.locator(".gd-h1").inner_text().strip() == "브랜드 말잇기, 이렇게 해요" and "삼지선다 끝말잇기" in page.locator(".gd-hero").inner_text())
        steps = page.locator("[data-guide-step]")
        ck.check("guide renders 3 guided example cards", steps.count() == 3 and [steps.nth(i).get_attribute("data-guide-step") for i in range(3)] == ["1", "2", "3"])
        s1 = steps.nth(0).inner_text()
        ck.check("STEP 1: 다이소 real vs 다잇소·다없소 fakes", all(x in s1 for x in ["다이소", "다잇소", "다없소", "진짜 ✓", "짝퉁", "‘다’로 시작하는 진짜 브랜드는?"]), s1[:120])
        s2 = steps.nth(1).inner_text()
        ck.check("STEP 2: ‘소’ prompt → 소모임 real + two fakes", all(x in s2 for x in ["‘소’로 시작하는 진짜 브랜드는?", "소모임", "소몽임", "소머임"]), s2[:120])
        s3 = steps.nth(2).inner_text()
        ck.check("STEP 3: 한방 보너스 +100 with syllable ‘임’ 0개", all(x in s3 for x in ["한방 보너스", "+100점", "‘임’으로 시작하는 GenRank 브랜드", "0개", "새 인기 브랜드로 자동 점프"]), s3[:140])
        score_text = page.locator("[data-score-example]").inner_text()
        ck.check("score worked example = 45점 (10+20+5+10)", "기본 10 + 카테고리 순위 20 + 콤보 5 + 시간 10 = 45점" in score_text.replace("\n", " "), score_text[:120])
        ck.check("두음법칙 example 유니클로 → 노스페이스", page.locator("[data-dueum-example]").count() == 1 and "유니클로" in page.locator("[data-dueum-example]").inner_text() and "노스페이스" in page.locator("[data-dueum-example]").inner_text())
        ck.check("guide has no horizontal overflow", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), str(page.evaluate("document.documentElement.scrollWidth")))
        ck.check("guide primary CTA back to game (/)", page.locator('.gd-hero a.bp-cta[href="/"]').count() == 1 and page.locator('.gd-final a.bp-cta[href="/"]').count() == 1)
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(200)
        page.screenshot(path=str(OUT / "v5-mobile-guide.png"))
        print(f"  saved {OUT / 'v5-mobile-guide.png'}")
        page.locator("#gd-example-title").scroll_into_view_if_needed()
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / "v5-mobile-guide-example.png"))
        print(f"  saved {OUT / 'v5-mobile-guide-example.png'}")
        # CTA starts the game
        page.locator(".gd-final a.bp-cta").click()
        page.wait_for_selector(".choice-card", timeout=10000)
        ck.check("guide CTA returns to the game with 3 choices", page.locator(".choice-list:not(.is-revealed) .choice-card").count() == 3)
        mctx.close()

        # ============ 4. data tab highlights ============
        print("== data tab: 핵심 발견 카드 ==")
        dctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        dpage = dctx.new_page()
        attach(dpage, "data")
        dpage.goto(base + "/", wait_until="networkidle")
        dpage.wait_for_selector(".choice-card", timeout=10000)
        dpage.click('[data-tab="data"]')
        dpage.wait_for_selector("[data-highlights-board] .hl-card", timeout=20000)
        board = dpage.locator("[data-highlights-board]")
        ck.check("data tab: highlights board is the first panel card", dpage.evaluate("() => { const p = document.querySelector('#panel-data .insights-panel'); return p && p.firstElementChild && p.firstElementChild.hasAttribute('data-highlights-board'); }"))
        ck.check("board comes before the discovery report", dpage.evaluate("() => document.querySelector('[data-highlights-board]').getBoundingClientRect().top < document.querySelector('#discovery-report').getBoundingClientRect().top"))
        cards = dpage.locator("[data-highlights-board] .hl-card")
        ck.check("4 highlight cards with expected ids", cards.count() == 4 and dpage.eval_on_selector_all("[data-highlights-board] .hl-card", "els => els.map(e => e.getAttribute('data-highlight'))") == ["unreachable-highlight", "blackhole-highlight", "syllable-category-highlight", "chain-highlight"])
        titles = dpage.eval_on_selector_all("[data-highlights-board] .hl-title", "els => els.map(e => e.textContent.trim())")
        ck.check("card 1: GenRank 1위 ‘숨고’는 말잇기로 도달할 수 없어요 + 327", "GenRank 1위 ‘숨고’는 말잇기로 도달할 수 없어요" in titles[0] and "327" in cards.nth(0).inner_text(), titles[0])
        ck.check("card 2: ‘스’ 122 vs 25", "‘스’로 끝나는 브랜드는 122개, 시작하는 브랜드는 25개뿐" == titles[1], titles[1])
        ck.check("card 3: ‘권’ 9개 중 7개가 증권사", "‘권’으로 끝나는 브랜드 9개 중 7개가 증권사" == titles[2], titles[2])
        ck.check("card 4: 최장 체인 124 이케아 → 아파트멘터리", "124" in cards.nth(3).inner_text() and "이케아" in titles[3] and "아파트멘터리" in titles[3], titles[3])
        ratios = dpage.evaluate("""() => [...document.querySelectorAll('[data-highlights-board] .hl-card')].map(c => [...c.querySelectorAll('.hl-bar')].map(bar => { const f = bar.querySelector('.hl-bar-fill'); return Math.round((f.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 1000) / 10; }))""")
        ck.check("bar widths match value/max (327/1320=24.8, 25/122=20.5, 7/9=77.8)", abs(ratios[0][0] - 24.8) < 1.2 and abs(ratios[1][1] - 20.5) < 1.2 and abs(ratios[2][0] - 77.8) < 1.2, str(ratios))
        ck.check("data tab highlights board no horizontal overflow", dpage.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        dpage.evaluate("() => window.scrollTo(0, 0)")
        dpage.wait_for_timeout(200)
        dpage.screenshot(path=str(OUT / "v5-mobile-data.png"))
        print(f"  saved {OUT / 'v5-mobile-data.png'}")
        # discovery report still intact below
        ck.check("discovery report keeps 5 cards below the highlights", dpage.locator("#discovery-report .discovery-card").count() == 5)
        dctx.close()

        # ============ 5. result screen: next-step guidance ============
        print("== result: 다음에 뭘 할까요? ==")
        rctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR", permissions=["clipboard-read", "clipboard-write"])
        rpage = rctx.new_page()
        attach(rpage, "result")
        rpage.goto(base + "/", wait_until="networkidle")
        rpage.wait_for_selector(".choice-card", timeout=10000)
        rpage.click('[data-tab="daily"]')

        def wait_choosing(pg, timeout=9000):
            pg.wait_for_function("() => document.querySelectorAll('.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card').length === 3", timeout=timeout)

        for i in range(5):
            wait_choosing(rpage)
            cs = rpage.eval_on_selector_all(".mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card", "els => els.map(e => ({idx:e.getAttribute('data-index'), name:e.querySelector('.choice-name').textContent.trim()}))")
            fake = next(c for c in cs if c["name"] not in brands_set)
            rpage.click(f'.mode-panel:not([hidden]) .choice-card[data-index="{fake["idx"]}"]')
            rpage.wait_for_selector(".mode-panel:not([hidden]) .reveal-panel", timeout=3000)
            rpage.click(".mode-panel:not([hidden]) .reveal-panel [data-action=advance]")
        rpage.wait_for_selector(".mode-panel:not([hidden]) .summary--daily", timeout=6000)
        ns = rpage.locator(".summary--daily [data-next-step]")
        ck.check("daily result has 다음에 뭘 할까요? next-step card", ns.count() == 1 and "다음에 뭘 할까요?" in ns.inner_text() and "1번을 누르면" in ns.inner_text(), ns.inner_text()[:100] if ns.count() else "")
        ck.check("next-step: primary has step 1, secondary has step 2", rpage.locator(".summary--daily .funnel__primary .step-num").inner_text().strip() == "1" and rpage.locator(".summary--daily .funnel__secondary .step-num").inner_text().strip() == "2")
        ck.check("funnel order intact: primary → secondary → links", rpage.evaluate("() => { const f = document.querySelector('.summary--daily [data-funnel]'); const k = [...f.children].map(e => e.className); return k.length >= 3 && k[0].includes('funnel__primary') && k[1].includes('funnel__secondary') && k[2].includes('funnel__links'); }"))
        ck.check("primary CTA = 친구에게 같은 문제 보내기 (0점)", rpage.locator(".summary--daily .funnel__primary").inner_text().replace("\n", " ").strip().endswith("친구에게 같은 문제 보내기 (0점)"))
        ck.check("secondary CTA = 틀린 문제 다시 풀기 5", "틀린 문제 다시 풀기" in rpage.locator(".summary--daily .funnel__secondary").inner_text() and "5" in rpage.locator(".summary--daily .funnel__secondary").inner_text())
        no_overflow(rpage, "result screen no horizontal overflow")
        rpage.locator(".summary--daily [data-next-step]").scroll_into_view_if_needed()
        rpage.wait_for_timeout(300)
        rpage.screenshot(path=str(OUT / "v5-mobile-result.png"))
        print(f"  saved {OUT / 'v5-mobile-result.png'}")
        rctx.close()

        # ============ 6. desktop sanity ============
        print("== desktop 1280x900 ==")
        zctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1, locale="ko-KR")
        zpage = zctx.new_page()
        attach(zpage, "desktop")
        zpage.goto(base + "/", wait_until="networkidle")
        zpage.wait_for_selector(".choice-card", timeout=10000)
        no_overflow(zpage, "desktop home no horizontal overflow")
        zpage.screenshot(path=str(OUT / "v5-desktop-home.png"))
        zpage.click('[data-tab="data"]')
        zpage.wait_for_selector("[data-highlights-board] .hl-card", timeout=20000)
        no_overflow(zpage, "desktop data tab no horizontal overflow")
        zpage.goto(base + "/guide", wait_until="networkidle")
        zpage.wait_for_selector(".gd-h1", timeout=10000)
        no_overflow(zpage, "desktop guide no horizontal overflow")
        zctx.close()

        browser.close()

    httpd.shutdown()

    required = [
        "v5-mobile-home.png", "v5-mobile-play.png", "v5-mobile-result.png",
        "v5-mobile-guide.png", "v5-mobile-guide-example.png", "v5-mobile-data.png", "v5-desktop-home.png",
    ]
    for shot in required:
        ck.check(f"screenshot saved: docs/screenshots/{shot}", (OUT / shot).is_file() and (OUT / shot).stat().st_size > 5000)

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
