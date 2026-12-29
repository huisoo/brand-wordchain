#!/usr/bin/env python3
"""
End-to-end v3 verification for 브랜드 말잇기 — 발견 리포트 + 친구 도전장.

Checks (built dist/, headless Chromium):
  • static v3 artifacts: discovery report + challenge entry + new intro in dist/index.html,
    tailored OG image alt on brand pages
  • mobile 390x844: new one-line intro + hero-sub, game card stays above the fold
  • 이번 주 데이터 tab: 「이번 주 발견 리포트」 at the top (5 discovery cards, real numbers,
    full longest chain expanded and verified edge-by-edge, /b/ + GenRank links, no overflow)
  • friend challenge: /?challenge=20261230&target=118&name=휘수 banner + deterministic replay,
    win summary + share-back URL copied to clipboard, revenge link, lose → 재도전 + restart,
    no-target challenge, invalid query fallback, exit to 무한 도전
  • daily summary “친구에게 같은 문제 보내기” link replays the exact daily 5 questions
  • infinite summary “친구에게 5문제 도전장 보내기” button + clipboard URL
  • desktop 1280x800: discovery report + no overflow
  • screenshots: verification/v3-mobile-home.png · v3-mobile-report.png ·
    v3-mobile-challenge.png · v3-mobile-summary.png (+ v3-desktop-report.png)

Usage:
    npm run build
    python3 scripts/verify_v3.py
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
PORT = 4190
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

    def read_clipboard(pg):
        for _ in range(5):
            try:
                txt = pg.evaluate("() => navigator.clipboard.readText()")
                if txt:
                    return txt
            except Exception:
                pass
            pg.wait_for_timeout(150)
        return ""

    def play_challenge(pg, all_correct=True):
        """Play all 5 questions of the current queue (infinite not supported). Returns (reals, choice_seqs)."""
        reals: list[str] = []
        choice_seqs: list[list[str]] = []
        for i in range(5):
            wait_choosing(pg)
            cs = read_choices(pg)
            choice_seqs.append([c["name"] for c in cs])
            real = next((c for c in cs if c["name"] in brands_set), None)
            fake = next((c for c in cs if c["name"] not in brands_set), None)
            if real is None or fake is None:
                ck.check(f"Q{i + 1}: 1 real + 2 fakes", False, str(cs))
                return reals, choice_seqs
            reals.append(real["name"])
            if all_correct:
                pg.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{real["idx"]}"]')
                if i < 4:
                    wait_choosing(pg, timeout=5000)
            else:
                pg.click(f'.mode-panel:not([hidden]) .choice-list:not(.is-revealed) .choice-card[data-index="{fake["idx"]}"]')
                pg.wait_for_selector(".mode-panel:not([hidden]) .reveal-panel", timeout=3000)
                pg.click(".mode-panel:not([hidden]) .reveal-panel [data-action=advance]")
                if i < 4:
                    wait_choosing(pg, timeout=4000)
        return reals, choice_seqs

    # ============ 1. static v3 artifacts ============
    print("== static v3 artifacts ==")
    index_html = (DIST / "index.html").read_text(encoding="utf-8")
    ck.check("raw index.html has v3 one-line intro", "출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기" in index_html)
    ck.check("raw index.html has hero sub copy", "아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결" in index_html)
    ck.check("raw index.html has 이번 주 발견 리포트 section", 'id="discovery-report"' in index_html and "이번 주 발견 리포트" in index_html)
    ck.check("raw index.html has 5 discovery cards", index_html.count('data-discovery="') == 5, str(index_html.count('data-discovery="')))
    m_chain = re.search(r"‘([^’]+)’에서 ‘([^’]+)’까지 — ([\d,]+)개 브랜드를 연달아 이을 수 있어요", index_html)
    ck.check("static discovery 1: longest chain headline with real numbers", m_chain is not None, (m_chain.group(0) if m_chain else ""))
    m_bh = re.search(r"‘([^’]+)’로 끝나는 브랜드는 ([\d,]+)개, 이어 줄 브랜드는 ([\d,]+)개", index_html)
    ck.check("static discovery 2: black-hole syllable headline", m_bh is not None, (m_bh.group(0) if m_bh else ""))
    m_un = re.search(r"브랜드 ([\d,]+)개\(([\d.]+)%\)는 다른 브랜드 뒤에 이을 수 없어요", index_html)
    ck.check("static discovery 3: unreachable brands headline", m_un is not None, (m_un.group(0) if m_un else ""))
    ck.check("static discovery 5: top 10% vs rest headline", "상위 10% 평균 다음 후보" in index_html and "vs 나머지" in index_html)
    ck.check("static home has challenge entry link", 'href="/?challenge=' in index_html and "친구 도전장은 어떻게 보내나요?" in index_html)
    ck.check("static home has no NaN/undefined", "NaN" not in index_html and ">undefined<" not in index_html)

    daiso = by_name["다이소"]
    daiso_page = (DIST / "b" / daiso["slug"] / "index.html").read_text(encoding="utf-8")
    ck.check("brand page: tailored title includes rank + connections",
             ("제품 GenRank #3" in daiso_page) and ("이어지는 브랜드" in daiso_page) and ("· 브랜드 말잇기</title>" in daiso_page))
    ck.check("brand page: og:image + og:image:alt + twitter:image:alt + canonical",
             f'property="og:image" content="{SITE_URL}/og-image.png"' in daiso_page
             and 'property="og:image:alt" content="' in daiso_page
             and 'name="twitter:image:alt" content="' in daiso_page
             and f'rel="canonical" href="{SITE_URL}/b/{urllib.parse.quote(daiso["slug"], safe="")}"' in daiso_page)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ============ 2. mobile 390x844 home above the fold ============
        print("== mobile 390x844 home (first screen) ==")
        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        page = mctx.new_page()
        attach(page, "mobile-home")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".choice-card", timeout=10000)

        intro = page.locator(".hero-intro")
        ibox = intro.bounding_box()
        ck.check("hero-intro visible above the fold", intro.is_visible() and ibox["y"] + ibox["height"] < 200, str(ibox))
        ck.check("hero-intro fits on one line", page.evaluate("() => { const e = document.querySelector('.hero-intro'); return e.scrollWidth <= e.clientWidth + 1; }"),
                 page.evaluate("() => { const e = document.querySelector('.hero-intro'); return e.scrollWidth + '/' + e.clientWidth; }"))
        ck.check("hero-intro copy is crisp 1-liner", intro.inner_text().strip() == "출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기", intro.inner_text())
        sub = page.locator(".hero-sub")
        sbox = sub.bounding_box()
        ck.check("hero-sub visible above the fold (moment + friend challenge)",
                 sub.is_visible() and "아는 줄 알았던 브랜드의 진짜 이름 찾기" in sub.inner_text() and "친구와 같은 5문제 대결" in sub.inner_text() and sbox["y"] + sbox["height"] < 220, str(sbox))
        choices = page.locator(".choice-list:not(.is-revealed) .choice-card")
        ck.check("3 choices above the fold", choices.count() == 3 and page.evaluate("() => { const e = document.querySelectorAll('.choice-list:not(.is-revealed) .choice-card'); const r = e[e.length-1].getBoundingClientRect(); return r.bottom < window.innerHeight; }"))
        opts = page.locator(".game-options")
        obox = opts.bounding_box()
        ck.check("dueum switch fits above the fold", obox["y"] + obox["height"] <= 844, str(obox))
        ck.check("4 mode tabs intact", page.locator(".mode-pill").count() == 4)
        no_overflow(page, "mobile home no horizontal overflow")
        page.screenshot(path=str(OUT / "v3-mobile-home.png"))
        print(f"  saved {OUT / 'v3-mobile-home.png'}")

        # ============ 3. 이번 주 발견 리포트 ============
        print("== 이번 주 데이터: 이번 주 발견 리포트 ==")
        page.click('[data-tab="data"]')
        page.wait_for_selector("#discovery-report", timeout=10000)
        first_in_panel = page.evaluate("() => document.querySelector('#panel-data .insights-panel').firstElementChild.id")
        ck.check("discovery report is the first section of the data tab", first_in_panel == "discovery-report", first_in_panel)
        cards = page.locator("#discovery-report .discovery-card")
        ck.check("5 discovery cards render", cards.count() == 5, str(cards.count()))
        discovery_ids = page.eval_on_selector_all("#discovery-report .discovery-card", "els => els.map(e => e.getAttribute('data-discovery'))")
        ck.check("discovery ids in order", discovery_ids == ["longest-chain", "syllable-blackhole", "unreachable", "category-dead-end", "score-tier"], str(discovery_ids))
        rep_text = page.inner_text("#discovery-report")
        ck.check("report title + lead mention graph", "이번 주 발견 리포트" in rep_text and "방향 그래프" in rep_text)
        ck.check("discovery 1 headline has chain count", bool(re.search(r"‘[^’]+’에서 ‘[^’]+’까지 — [\d,]+개 브랜드를 연달아 이을 수 있어요", rep_text)), rep_text[:120])
        ck.check("discovery 2 headline has black-hole numbers", bool(re.search(r"‘[^’]+’로 끝나는 브랜드는 [\d,]+개, 이어 줄 브랜드는 [\d,]+개", rep_text)))
        ck.check("discovery 3 headline has unreachable count + %", bool(re.search(r"브랜드 [\d,]+개\([\d.]+%\)는 다른 브랜드 뒤에 이을 수 없어요", rep_text)))
        ck.check("discovery 4 headline has category dead-end %", bool(re.search(r"한방 비율 1위 ‘[^’]+’ [\d.]+% \(\d+/\d+\)", rep_text)))
        ck.check("discovery 5 headline has top 10% vs rest", "상위 10% 평균 다음 후보" in rep_text and "vs 나머지" in rep_text)
        ck.check("summary graph line present", "그래프 요약:" in rep_text and "방향 엣지" in rep_text)

        ck.check("discovery report has no NaN/undefined", "NaN" not in rep_text and "undefined" not in rep_text)
        no_overflow(page, "discovery report no horizontal overflow")
        page.evaluate("() => window.scrollTo(0, 0)")
        page.screenshot(path=str(OUT / "v3-mobile-report.png"))
        print(f"  saved {OUT / 'v3-mobile-report.png'}")

        # full chain expansion: every edge valid under the game's dueum rule
        page.locator("#discovery-report .discovery-chain-all summary").first.click()
        chain_names = page.eval_on_selector_all("#discovery-report .discovery-chain-full a", "els => els.map(e => e.textContent.trim())")
        ck.check("full longest chain has >= 15 brands", len(chain_names) >= 15, str(len(chain_names)))
        ck.check("longest chain has no duplicates", len(chain_names) == len(set(chain_names)))
        ck.check("longest chain brands all exist in dataset + /b/ links",
                 all(n in brands_set for n in chain_names) and page.locator("#discovery-report .discovery-chain-full a").count() == len(chain_names))
        bad_links = [f"{chain_names[i-1]}→{chain_names[i]}" for i in range(1, len(chain_names)) if dueum(chain_names[i][0]) != dueum(chain_names[i - 1][-1])]
        ck.check("every longest-chain edge is a valid dueum word-chain link", not bad_links, "; ".join(bad_links[:3]))
        chip_count = page.locator("#discovery-report .discovery-chain .chain-chip").count()
        ck.check("chain preview chips render", chip_count >= 6, str(chip_count))

        ext_links = page.locator("#discovery-report a[href^='https://www.genrank.com/ko-kr/']").count()
        int_links = page.locator("#discovery-report a[href^='/b/']").count()
        ck.check("discovery report links to /b/ pages and GenRank.com", int_links >= 15 and ext_links >= 15, f"/b/={int_links} genrank={ext_links}")
        no_overflow(page, "discovery report expanded chain no horizontal overflow")

        # existing data sections still intact below the report
        page.wait_for_selector("#data-title", timeout=3000)
        ck.check("existing data sections still render (risers 5, hubs 10, cats 8)",
                 page.locator(".riser-item").count() == 5 and page.locator(".hub-item").count() == 10 and page.locator(".cat-bar-row").count() == 8)
        mctx.close()

        # ============ 4. friend challenge — 20261230 / target 118 / name 휘수 ============
        print("== friend challenge: /?challenge=20261230&target=118&name=휘수 ==")
        cctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            permissions=["clipboard-read", "clipboard-write"],
        )
        cpage = cctx.new_page()
        attach(cpage, "challenge")
        cpage.goto(base + "/?challenge=20261230&target=118&name=" + urllib.parse.quote("휘수"), wait_until="networkidle")
        cpage.wait_for_selector(".challenge-banner", timeout=10000)
        wait_choosing(cpage)
        banner_text = cpage.inner_text(".challenge-banner")
        ck.check("challenge banner copy", "휘수의 도전장 · 목표 118점 — 같은 5문제로 승부!" in banner_text, banner_text)
        ck.check("play tab label switches to 친구 도전", cpage.inner_text("#tab-play").strip() == "친구 도전", cpage.inner_text("#tab-play"))
        ck.check("challenge HUD shows 문항 1/5 without hearts",
                 "1/5" in cpage.inner_text(".mode-panel:not([hidden]) [id$='game-progress']") and cpage.locator(".mode-panel:not([hidden]) [id$='game-hearts']").count() == 0)
        ck.check("challenge question eyebrow says 친구 도전 · 1/5", "친구 도전 · 1/5" in cpage.inner_text(".mode-panel:not([hidden]) .chain-prompt"))
        ck.check("challenge first screen: 3 choices visible", cpage.locator(".choice-list:not(.is-revealed) .choice-card").count() == 3)
        no_overflow(cpage, "challenge screen no horizontal overflow")
        cpage.screenshot(path=str(OUT / "v3-mobile-challenge.png"))
        print(f"  saved {OUT / 'v3-mobile-challenge.png'}")

        reals, choice_seqs = play_challenge(cpage, all_correct=True)
        cpage.wait_for_selector(".mode-panel:not([hidden]) .summary--challenge", timeout=6000)
        ck.check("challenge played exactly 5 questions", len(reals) == 5 and len(set(reals)) == 5, str(reals))
        c_page_state = cpage.evaluate("() => ({ outcome: document.querySelector('.summary--challenge').getAttribute('data-challenge-outcome'), text: document.querySelector('.summary--challenge').innerText })")
        outcome = c_page_state["outcome"]
        sum_text = c_page_state["text"]
        score_m = re.search(r"내 점수\s+([\d,]+)", sum_text)
        score = int(score_m.group(1).replace(",", "")) if score_m else -1
        expected_outcome = "win" if score > 118 else ("draw" if score == 118 else "lose")
        ck.check("challenge outcome matches score vs target 118", outcome == expected_outcome and score >= 0, f"score={score} outcome={outcome}")
        label_map = {"win": "승리", "draw": "무승부", "lose": "재도전"}
        ck.check("challenge summary shows 승리/무승부/재도전 badge", label_map.get(outcome, "?") in sum_text and "친구 도전 완료" in sum_text, sum_text[:100])
        ck.check("challenge summary shows 5-question emoji grid", "🟩🟩🟩🟩🟩" in (cpage.get_attribute(".summary--challenge .daily-pattern", "aria-label") or ""))
        expected_back = f"{SITE_URL}/?challenge=20261230&target={score}&name={urllib.parse.quote('휘수')}"
        share_url_dom = cpage.inner_text("#challenge-share-url").strip()
        ck.check("share-back URL in DOM carries my score as new target", urllib.parse.unquote(share_url_dom) == urllib.parse.unquote(expected_back), share_url_dom)
        cpage.click("#challenge-share-url ~ button[data-action='share-challenge']")
        cpage.wait_for_timeout(400)
        toast_txt = cpage.inner_text("#toast-root") if cpage.locator("#toast-root .toast").count() else ""
        ck.check("share-back click shows toast", "복사" in toast_txt, toast_txt)
        clip = read_clipboard(cpage)
        ck.check("clipboard holds share-back challenge URL", urllib.parse.unquote(clip.strip()) == urllib.parse.unquote(expected_back), clip)
        try:
            cpage.wait_for_function("() => !document.querySelector('#toast-root .toast')", timeout=4000)
        except Exception:
            pass
        cck = cpage.locator(".summary--challenge")
        cck.scroll_into_view_if_needed()
        cck.screenshot(path=str(OUT / "v3-mobile-summary.png"))
        print(f"  saved {OUT / 'v3-mobile-summary.png'}")
        no_overflow(cpage, "challenge summary no horizontal overflow")
        ck.check("challenge summary offers 재도전/무한 도전 actions",
                 cpage.locator(".summary--challenge [data-action='restart-challenge']").count() == 1 and cpage.locator(".summary--challenge [data-action='exit-challenge']").count() == 1)
        # challenge completion should not write the daily streak record
        ck.check("challenge does not touch daily streak record", cpage.evaluate("() => localStorage.getItem('bw:daily')") is None)

        # deterministic replay: same URL → same 5 questions and same choice order
        p2 = cctx.new_page()
        attach(p2, "challenge-replay")
        p2.goto(base + "/?challenge=20261230&target=118&name=" + urllib.parse.quote("휘수"), wait_until="networkidle")
        p2.wait_for_selector(".challenge-banner", timeout=10000)
        reals2, choice_seqs2 = play_challenge(p2, all_correct=True)
        ck.check("same challenge URL replays identical 5 real brands", reals2 == reals, f"{reals2} vs {reals}")
        ck.check("same challenge URL replays identical Choice A/B/C order", choice_seqs2 == choice_seqs)
        p2.wait_for_selector(".summary--challenge", timeout=6000)
        p2_score_m = re.search(r"내 점수\s+([\d,]+)", p2.inner_text(".summary--challenge"))
        p2_score = int(p2_score_m.group(1).replace(",", "")) if p2_score_m else -2
        ck.check("same answers → same deterministic score", p2_score == score, f"{p2_score} vs {score}")
        p2.close()

        # revenge link (target = my score) opens a challenge with the new target on the banner
        p3 = cctx.new_page()
        attach(p3, "challenge-revenge")
        p3.goto(base + f"/?challenge=20261230&target={score}&name=" + urllib.parse.quote("휘수"), wait_until="networkidle")
        p3.wait_for_selector(".challenge-banner", timeout=10000)
        ck.check("revenge link banner shows my score as target", f"목표 {score:,}점" in p3.inner_text(".challenge-banner"), p3.inner_text(".challenge-banner"))
        # exit to infinite from the banner
        p3.click(".challenge-banner [data-action='exit-challenge']")
        p3.wait_for_selector(".mode-panel:not([hidden]) .hud .stat__value--hearts", timeout=5000)
        ck.check("exit challenge removes banner + clears URL query",
                 p3.locator(".challenge-banner").count() == 0 and "challenge=" not in p3.url and "target=" not in p3.url, p3.url)
        ck.check("exit challenge restores 무한 도전 tab + hearts", p3.inner_text("#tab-play").strip() == "무한 도전" and p3.locator(".mode-panel:not([hidden]) [id$='game-hearts']").count() == 1)
        p3.close()
        cpage.close()
        cctx.close()

        # ============ 5. losing → 재도전 + restart-challenge ============
        print("== challenge lose → 재도전 / restart ==")
        lctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        lpage = lctx.new_page()
        attach(lpage, "challenge-lose")
        lpage.goto(base + "/?challenge=20261230&target=9999", wait_until="networkidle")
        lpage.wait_for_selector(".challenge-banner", timeout=10000)
        ck.check("no-name banner keeps exact compact copy", "도전장 · 목표 9,999점 — 같은 5문제로 승부!" in lpage.inner_text(".challenge-banner"), lpage.inner_text(".challenge-banner"))
        lose_reals, _ = play_challenge(lpage, all_correct=True)
        lpage.wait_for_selector(".summary--challenge", timeout=6000)
        lsum = lpage.inner_text(".summary--challenge")
        ck.check("target 9999 → 재도전 outcome", lpage.get_attribute(".summary--challenge", "data-challenge-outcome") == "lose" and "재도전" in lsum and "목표 9,999점까지" in lsum, lsum[:160])
        ck.check("재도전 summary keeps same 5 questions + restart button", lose_reals == reals and lpage.locator(".summary--challenge [data-action='restart-challenge']").count() == 1)
        lpage.click(".summary--challenge [data-action='restart-challenge']")
        wait_choosing(lpage)
        ck.check("restart-challenge resets to question 1/5 with same first question",
                 "1/5" in lpage.inner_text(".mode-panel:not([hidden]) [id$='game-progress']") and "친구 도전 · 1/5" in lpage.inner_text(".mode-panel:not([hidden]) .chain-prompt"))
        cs_again = read_choices(lpage)
        ck.check("restart-challenge replays the same first question", cs_again[0]["name"] == choice_seqs[0][0] and [c["name"] for c in cs_again] == choice_seqs[0])
        lctx.close()

        # ============ 6. no-target challenge + invalid query fallback ============
        print("== challenge variants ==")
        vctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR")
        vpage = vctx.new_page()
        attach(vpage, "challenge-variants")
        vpage.goto(base + "/?challenge=abc12", wait_until="networkidle")
        vpage.wait_for_selector(".challenge-banner", timeout=10000)
        ck.check("no-target challenge banner", "도전장 · 같은 5문제로 승부!" in vpage.inner_text(".challenge-banner"), vpage.inner_text(".challenge-banner"))
        wait_choosing(vpage)
        ck.check("no-target challenge still plays 5 questions", "1/5" in vpage.inner_text(".mode-panel:not([hidden]) [id$='game-progress']"))
        vpage.goto(base + "/?challenge=bad%20seed&target=118", wait_until="networkidle")
        vpage.wait_for_selector(".choice-card", timeout=10000)
        ck.check("invalid challenge seed falls back to normal infinite game",
                 vpage.locator(".challenge-banner").count() == 0 and vpage.locator(".mode-panel:not([hidden]) [id$='game-hearts']").count() == 1 and vpage.inner_text("#tab-play").strip() == "무한 도전")
        vctx.close()

        # ============ 7. daily summary share → same 5 questions ============
        print("== daily summary '친구에게 같은 문제 보내기' ==")
        dctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            permissions=["clipboard-read", "clipboard-write"],
        )
        dpage = dctx.new_page()
        attach(dpage, "daily-share")
        dpage.goto(base + "/", wait_until="networkidle")
        dpage.wait_for_selector(".choice-card", timeout=10000)
        dpage.click('[data-tab="daily"]')
        wait_choosing(dpage)
        daily_reals, daily_choices = play_challenge(dpage, all_correct=True)
        dpage.wait_for_selector(".mode-panel:not([hidden]) .summary--daily", timeout=6000)
        dscore_m = re.search(r"(\d+)\s*/\s*5 정답 · ([\d,]+)점", dpage.inner_text(".summary--daily"))
        dscore = int(dscore_m.group(2).replace(",", "")) if dscore_m else -1
        today_seed = kst_today().replace("-", "")
        share_btn = dpage.locator(".summary--daily [data-action='share-challenge']")
        ck.check("daily summary has 친구에게 같은 문제 보내기 button", share_btn.count() == 1 and "친구에게 같은 문제 보내기" in share_btn.inner_text(), share_btn.inner_text() if share_btn.count() else "")
        ck.check("daily share button seeds today's KST date + daily score",
                 share_btn.get_attribute("data-seed") == today_seed and share_btn.get_attribute("data-target") == str(dscore), f"seed={share_btn.get_attribute('data-seed')} target={share_btn.get_attribute('data-target')} dscore={dscore}")
        share_btn.click()
        dpage.wait_for_timeout(400)
        dclip = read_clipboard(dpage)
        expected_daily_url = f"{SITE_URL}/?challenge={today_seed}&target={dscore}"
        ck.check("daily share clipboard URL", urllib.parse.unquote(dclip.strip()) == expected_daily_url, dclip)
        # open that shared link → plays the exact same 5 daily questions
        dpage.goto(dclip.strip().replace(SITE_URL, base), wait_until="networkidle")
        dpage.wait_for_selector(".challenge-banner", timeout=10000)
        ck.check("daily challenge link banner shows target", f"목표 {dscore:,}점" in dpage.inner_text(".challenge-banner"), dpage.inner_text(".challenge-banner"))
        shared_reals, shared_choices = play_challenge(dpage, all_correct=True)
        ck.check("daily challenge link replays the exact same 5 questions", shared_reals == daily_reals, f"{shared_reals} vs {daily_reals}")
        ck.check("daily challenge link replays the same choice order", shared_choices == daily_choices)
        dpage.wait_for_selector(".summary--challenge", timeout=6000)
        ck.check("daily challenge link ends with comparison summary (draw = same score)", dpage.get_attribute(".summary--challenge", "data-challenge-outcome") == "draw")
        dctx.close()

        # ============ 8. infinite summary "친구에게 5문제 도전장 보내기" ============
        print("== infinite summary share button ==")
        ictx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            permissions=["clipboard-read", "clipboard-write"],
        )
        ipage = ictx.new_page()
        attach(ipage, "infinite-share")
        ipage.goto(base + "/", wait_until="networkidle")
        ipage.wait_for_selector(".choice-card", timeout=10000)
        for i in range(3):
            wait_choosing(ipage)
            cs = read_choices(ipage)
            fake = next(c for c in cs if c["name"] not in brands_set)
            ipage.click(f'.choice-list:not(.is-revealed) .choice-card[data-index="{fake["idx"]}"]')
            ipage.wait_for_selector(".mode-panel:not([hidden]) .reveal-panel", timeout=3000)
            ipage.click(".mode-panel:not([hidden]) .reveal-panel [data-action=advance]")
        ipage.wait_for_selector(".mode-panel:not([hidden]) .summary--done", timeout=5000)
        ishare = ipage.locator(".summary--done [data-action='share-challenge']")
        ck.check("infinite summary has 5-problem challenge share button", ishare.count() == 1 and "친구에게 5문제 도전장 보내기" in ishare.inner_text(), ishare.inner_text() if ishare.count() else "")
        ck.check("infinite share button seeds today + score",
                 ishare.get_attribute("data-seed") == today_seed and ishare.get_attribute("data-target") == "0", f"seed={ishare.get_attribute('data-seed')} target={ishare.get_attribute('data-target')}")
        ishare.click()
        ipage.wait_for_timeout(400)
        iclip = read_clipboard(ipage)
        ck.check("infinite share clipboard URL", iclip.strip() == f"{SITE_URL}/?challenge={today_seed}&target=0", iclip)
        ictx.close()

        # ============ 9. desktop 1280x800 ============
        print("== desktop 1280x800 ==")
        dzctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        dz = dzctx.new_page()
        attach(dz, "desktop")
        dz.goto(base + "/", wait_until="networkidle")
        dz.wait_for_selector(".choice-card", timeout=10000)
        dz.click('[data-tab="data"]')
        dz.wait_for_selector("#discovery-report", timeout=10000)
        ck.check("desktop: discovery report renders 5 cards + summary", dz.locator("#discovery-report .discovery-card").count() == 5 and "그래프 요약:" in dz.inner_text("#discovery-report"))
        no_overflow(dz, "desktop discovery report no horizontal overflow")
        dz.evaluate("() => window.scrollTo(0, 0)")
        dz.screenshot(path=str(OUT / "v3-desktop-report.png"))
        print(f"  saved {OUT / 'v3-desktop-report.png'}")
        dzctx.close()

        browser.close()

    httpd.shutdown()

    required_shots = ["v3-mobile-home.png", "v3-mobile-report.png", "v3-mobile-challenge.png", "v3-mobile-summary.png"]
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
