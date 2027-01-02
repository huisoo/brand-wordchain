#!/usr/bin/env python3
"""
End-to-end v7 verification for 브랜드 말잇기 — 다리 잇기 (1칸 브리지) · 한 흐름 오늘의 5문제.

Checks (built dist/, headless Chromium, 390×844 mobile first):
  • 오늘의 5문제 한 흐름: 1~3번 끝말잇기(STEP 1 워밍업) → 연습 1문제 자동 삽입 → 4~5번 다리 잇기 실전
  • 연습 카드: `연습 · 하트 보호` · `타이머 OFF` · `[이케아] → [ ? ] → [스포애니]` 3칸 슬롯 ·
    선택지 3개(아디다스 + 짝퉁 2) · `이 연습 건너뛰기` — 타이머 정지·점수/하트 불변 확인,
    한 번 탭 → 정답/해설(연결 근거) → `4번 실전 시작`
  • 4번 실전: `STEP 2 · 다리 잇기 (보너스 ×1.5)` 배지 · 하트 3 · 15초 타이머 동작 · 3칸 브리지 ·
    정답 시 `×1.5` 보너스 배너 + 실제 GenRank 연결 근거(A(순위) → M(순위) → B(순위) + 링크)
  • 5번 실전: 오답 시 `하트 -1`(하트 2) · 연결 근거 · `결과 보기`
  • 결과 화면: `다리 잇기 성공 1/2` 한 줄 · 공유 문구 · 되돌아보기 다리 row 2개 · localStorage 저장
  • 친구 도전장(날짜 시드 20270102): 오늘의 5문제와 같은 선택지 순서 · 같은 다리 문제 재현
  • 무한 도전: 5연속마다 다리 잇기 보너스 1문제(×1.5) · 정답 브랜드 끝 글자로 체인 계속
  • 390px 가로 넘침 없음 · 콘솔/페이지/HTTP 오류 없음 · 데스크톱 1280 sanity
  • 스크린샷 3장: verification/v7-mobile-bridge-practice.png ·
    verification/v7-mobile-bridge-play.png · verification/v7-mobile-result.png

Usage:
    npm run build
    python3 scripts/verify_v7.py
"""
from __future__ import annotations

import datetime as dt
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
OUT = ROOT / "verification"
PORT = 4197
SITE_URL = "https://brand-wordchain.vercel.app"

for _lib in (
    "/workspace/work/.chromium-libs/root/usr/lib/x86_64-linux-gnu",
    "/workspace/work/.playwright-libs/root/usr/lib/x86_64-linux-gnu",
):
    if Path(_lib).exists():
        os.environ["LD_LIBRARY_PATH"] = f"{_lib}:{os.environ.get('LD_LIBRARY_PATH', '')}"

from playwright.sync_api import sync_playwright  # noqa: E402

TODAY_KST = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=9)).strftime("%Y-%m-%d")
VISIBLE = ".mode-panel:not([hidden])"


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

    def attach(page, tag: str):
        def on_console(m, _tag=tag):
            if m.type != "error":
                return
            errors.append(f"[{_tag}] console.{m.type}: {m.text}")

        page.on("console", on_console)
        page.on("pageerror", lambda e, _tag=tag: errors.append(f"[{_tag}] pageerror: {e}"))
        page.on(
            "requestfailed",
            lambda r, _tag=tag: None
            if (r.failure or "").endswith("ERR_ABORTED")
            else errors.append(f"[{_tag}] requestfailed: {r.url} {r.failure}"),
        )
        page.on(
            "response",
            lambda r, _tag=tag: errors.append(f"[{_tag}] HTTP {r.status} {r.url}") if r.status >= 400 else None,
        )

    def no_overflow(pg, label):
        ck.check(
            label,
            pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
            pg.evaluate("document.documentElement.scrollWidth + ' > ' + window.innerWidth"),
        )

    def choices(pg):
        return pg.eval_on_selector_all(
            f"{VISIBLE} .choice-list:not(.is-revealed) .choice-card",
            "els => els.map(e => ({idx: e.getAttribute('data-index'), name: e.querySelector('.choice-name').textContent.trim()}))",
        )

    def wait_choosing(pg, timeout=9000):
        pg.wait_for_function(
            """() => {
                const panel = document.querySelector('.mode-panel:not([hidden])');
                if (!panel || document.querySelector('[data-bridge-practice]')) return false;
                return panel.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3;
            }""",
            timeout=timeout,
        )

    def pick_real(pg):
        cs = choices(pg)
        reals = [c for c in cs if c["name"] in brands_set]
        fakes = [c for c in cs if c["name"] not in brands_set]
        return reals, fakes, cs

    def click_choice(pg, idx):
        pg.click(f'{VISIBLE} .choice-list:not(.is-revealed) .choice-card[data-index="{idx}"]')

    def scroll_shot(pg, selector, path, offset=70, wait=280):
        pg.evaluate(
            """(args) => { const el = document.querySelector(args.sel); if (!el) return; const y = el.getBoundingClientRect().top + window.scrollY - args.offset; window.scrollTo(0, Math.max(0, y)); }""",
            {"sel": selector, "offset": offset},
        )
        pg.wait_for_timeout(wait)
        pg.screenshot(path=str(path))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])

        # ============ 1. 오늘의 5문제 한 흐름 (390×844) ============
        print("== mobile 390x844: 오늘의 5문제 한 흐름 ==")
        mctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR"
        )
        page = mctx.new_page()
        attach(page, "daily")
        page.goto(base + "/", wait_until="networkidle")
        page.wait_for_selector(".choice-card", timeout=10000)
        page.click('[data-tab="daily"]')
        wait_choosing(page)

        ck.check("4 tabs unchanged (no separate bridge tab)", page.locator(".mode-pill").count() == 4, page.locator(".mode-pill").count())
        ctx_text = page.inner_text(f"{VISIBLE} .mode-context")
        ck.check("daily starts with KST date context today", "오늘의 5문제" in ctx_text and TODAY_KST in ctx_text and "1/5" in ctx_text, ctx_text)
        ck.check("Q1 eyebrow marks STEP 1 끝말잇기", "STEP 1 끝말잇기" in page.inner_text(f"{VISIBLE} .eyebrow"), page.inner_text(f"{VISIBLE} .eyebrow"))
        reals, fakes, cs = pick_real(page)
        ck.check("Q1 is a word-chain 삼지선다 (1 real + 2 fakes)", len(reals) == 1 and len(fakes) == 2, str(cs))
        q1_choice_sig = [(c["idx"], c["name"]) for c in cs]

        # Q1 correct → auto advance
        click_choice(page, reals[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} .beat-banner--ok", timeout=3000)
        wait_choosing(page)
        ck.check("Q1 correct auto-advances to Q2", "2/5" in page.inner_text(f"{VISIBLE} .mode-context"), page.inner_text(f"{VISIBLE} .mode-context"))

        # Q2 wrong → reveal panel → advance (word-chain turn: no heart UI in daily)
        reals, fakes, cs = pick_real(page)
        click_choice(page, fakes[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} .reveal-panel", timeout=3000)
        ck.check(
            "Q2 wrong (word-chain warm-up) has no heart penalty text",
            "하트 -1" not in page.inner_text(f"{VISIBLE} .reveal-panel"),
            page.inner_text(f"{VISIBLE} .reveal-panel")[:80],
        )
        page.click(f"{VISIBLE} .reveal-panel [data-action=advance]")
        wait_choosing(page)
        ck.check("Q3 starts after Q2 reveal", "3/5" in page.inner_text(f"{VISIBLE} .mode-context"), page.inner_text(f"{VISIBLE} .mode-context"))

        # Q3 correct → practice card is inserted automatically (no question 4 yet)
        reals, fakes, cs = pick_real(page)
        click_choice(page, reals[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} [data-bridge-practice]", timeout=5000)

        # ---- practice card checks ----
        print("== practice card: 연습 · 하트 보호 · 타이머 OFF ==")
        practice_text = page.inner_text(f"{VISIBLE} [data-bridge-practice]")
        ck.check("practice badge `연습 · 하트 보호`", "연습 · 하트 보호" in practice_text, practice_text[:80])
        ck.check("practice badge `타이머 OFF`", "타이머 OFF" in practice_text)
        ck.check("practice has `이 연습 건너뛰기` skip button", page.locator(f"{VISIBLE} [data-action=practice-skip]").count() == 1)
        hud_text = page.inner_text(f"{VISIBLE} .hud")
        ck.check("HUD timer shows OFF & 문항 연습", "OFF" in page.inner_text(f"{VISIBLE} [id$='game-time']") and "연습" in page.inner_text(f"{VISIBLE} [id$='game-progress']"), hud_text)
        ck.check("practice HUD has hud--practice class", page.locator(f"{VISIBLE} .hud.hud--practice").count() == 1)
        slots = page.eval_on_selector_all(
            f"{VISIBLE} [data-bridge-slots] .bridge-slot",
            "els => els.map(e => ({role: e.querySelector('.bridge-slot__role').textContent.trim(), name: e.querySelector('.bridge-slot__name').textContent.trim(), cls: e.className}))",
        )
        ck.check(
            "practice 3-slot bridge = [이케아] → [ ? ] → [스포애니]",
            len(slots) == 3 and slots[0]["name"] == "이케아" and slots[1]["name"] == "?" and slots[2]["name"] == "스포애니"
            and "bridge-slot--blank" in slots[1]["cls"],
            json.dumps(slots, ensure_ascii=False),
        )
        p_reals, p_fakes, p_cs = pick_real(page)
        ck.check(
            "practice choices = 아디다스 + 짝퉁 2개 (아디다쓰 · 아디닥스)",
            len(p_reals) == 1 and p_reals[0]["name"] == "아디다스" and sorted(f["name"] for f in p_fakes) == ["아디다쓰", "아디닥스"],
            str(p_cs),
        )
        score_before = page.inner_text(f"{VISIBLE} [id$='game-score']")
        time_before = page.inner_text(f"{VISIBLE} [id$='game-time']")
        page.wait_for_timeout(1250)
        time_after = page.inner_text(f"{VISIBLE} [id$='game-time']")
        score_after = page.inner_text(f"{VISIBLE} [id$='game-score']")
        ck.check(
            "practice timer stays OFF and score does not move while waiting",
            time_after == "OFF" == time_before and score_after == score_before,
            f"time {time_before} → {time_after}, score {score_before} → {score_after}",
        )
        ck.check("practice replaces the question card (no word prompt, no revealed choice yet)", page.locator(f"{VISIBLE} .chain-prompt").count() == 0 and page.locator(f"{VISIBLE} .choice-list.is-revealed").count() == 0)
        no_overflow(page, "practice screen no horizontal overflow")
        scroll_shot(page, f"{VISIBLE} [data-bridge-practice]", OUT / "v7-mobile-bridge-practice.png", offset=64)
        ck.check("screenshot saved: verification/v7-mobile-bridge-practice.png", (OUT / "v7-mobile-bridge-practice.png").is_file() and (OUT / "v7-mobile-bridge-practice.png").stat().st_size > 5000)

        # tap one choice → answer + evidence + `4번 실전 시작`; hearts/score untouched
        click_choice(page, p_reals[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} [data-bridge-evidence]", timeout=3000)
        p_reveal_text = page.inner_text(f"{VISIBLE} [data-bridge-practice]")
        ck.check("practice tap reveals 정답/해설 + 연결 근거", "정답! 이렇게 이어요" in p_reveal_text and "실제 GenRank 연결 근거" in p_reveal_text)
        ck.check("practice reveal CTA is `4번 실전 시작`", "4번 실전 시작" in page.inner_text(f"{VISIBLE} [data-action=practice-start]"), page.inner_text(f"{VISIBLE} [data-action=practice-start]"))
        ck.check("practice reveal never adds score", page.inner_text(f"{VISIBLE} [id$='game-score']") == score_before)
        ev_steps = page.eval_on_selector_all(f"{VISIBLE} [data-bridge-evidence] .bridge-evidence__step", "els => els.length")
        ck.check("practice evidence shows 3 steps A → M → B", ev_steps == 3, ev_steps)

        # ---- 4번 실전 ----
        print("== Q4 bridge 실전: STEP 2 · 보너스 ×1.5 ==")
        page.click(f"{VISIBLE} [data-action=practice-start]")
        page.wait_for_selector(f"{VISIBLE} [data-bridge-card]", timeout=4000)
        ck.check("practice finishes into Q4 실전 (no practice card left)", page.locator(f"{VISIBLE} [data-bridge-practice]").count() == 0)
        ctx4 = page.inner_text(f"{VISIBLE} .mode-context")
        ck.check("Q4 context is 4/5", "4/5" in ctx4, ctx4)
        badge4 = page.inner_text(f"{VISIBLE} .bridge-badge")
        ck.check("Q4 badge `STEP 2 · 다리 잇기 (보너스 ×1.5)`", badge4.strip() == "STEP 2 · 다리 잇기 (보너스 ×1.5)", badge4)
        ck.check("Q4 HUD progress 4/5", page.inner_text(f"{VISIBLE} [id$='game-progress']").startswith("4"), page.inner_text(f"{VISIBLE} [id$='game-progress']"))
        hearts4 = page.eval_on_selector_all(f"{VISIBLE} .bridge-hearts .heart:not(.is-lost)", "els => els.length")
        ck.check("Q4 hearts visible (3 full hearts)", hearts4 == 3, hearts4)
        q4_slots = page.eval_on_selector_all(
            f"{VISIBLE} [data-bridge-slots] .bridge-slot",
            "els => els.map(e => ({name: e.querySelector('.bridge-slot__name').textContent.trim(), cls: e.className}))",
        )
        ck.check(
            "Q4 3-slot bridge: two real brands + blank ?",
            len(q4_slots) == 3 and q4_slots[0]["name"] in brands_set and q4_slots[1]["name"] == "?" and q4_slots[2]["name"] in brands_set,
            json.dumps(q4_slots, ensure_ascii=False),
        )
        q4_left, q4_right = q4_slots[0]["name"], q4_slots[2]["name"]
        q4_sig = (q4_left, q4_right)
        t0 = page.inner_text(f"{VISIBLE} [id$='game-time']")
        page.wait_for_timeout(1150)
        t1 = page.inner_text(f"{VISIBLE} [id$='game-time']")
        ck.check("Q4 15s timer is running (counts down)", t0 != t1 and "초" in t1, f"{t0} → {t1}")
        q4_reals, q4_fakes, q4_cs = pick_real(page)
        ck.check("Q4 3 choices = 1 real middle + 2 fakes", len(q4_reals) == 1 and len(q4_fakes) == 2, str(q4_cs))
        q4_middle = q4_reals[0]["name"]
        click_choice(page, q4_reals[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} [data-bridge-evidence]", timeout=3000)
        banner = page.inner_text(f"{VISIBLE} .beat-banner--bridge")
        ck.check("Q4 correct → `다리 완성! +N점 ×1.5` bonus banner", "다리 완성!" in banner and "×1.5" in banner and "보너스" in banner, banner)
        ck.check("Q4 correct keeps 3 hearts", page.eval_on_selector_all(f"{VISIBLE} .bridge-hearts .heart:not(.is-lost)", "els => els.length") == 3)
        filled = page.inner_text(f"{VISIBLE} .bridge-slot--blank.is-filled")
        ck.check("Q4 blank fills with the real middle brand (green)", q4_middle in filled and page.locator(f"{VISIBLE} .bridge-slot--blank.is-correct").count() == 1, filled)
        ev = page.eval_on_selector_all(
            f"{VISIBLE} [data-bridge-evidence] .bridge-evidence__step",
            "els => els.map(e => ({name: e.querySelector('.bridge-evidence__name').textContent.replace('↗','').trim(), href: e.querySelector('.bridge-evidence__name').getAttribute('href'), meta: e.querySelector('.bridge-evidence__meta').textContent.trim()}))",
        )
        ck.check(
            "Q4 evidence = A(순위) → M(순위) → B(순위) with real GenRank links",
            len(ev) == 3
            and ev[0]["name"] == q4_left
            and ev[1]["name"] == q4_middle
            and ev[2]["name"] == q4_right
            and all(e["href"].startswith("https://www.genrank.com/ko-kr/e/") for e in ev)
            and all("#" in e["meta"] for e in ev),
            json.dumps(ev, ensure_ascii=False),
        )
        ck.check("Q4 evidence note spells out the two syllable links", "끝 글자" in page.inner_text(f"{VISIBLE} .bridge-evidence__note"), page.inner_text(f"{VISIBLE} .bridge-evidence__note"))
        ck.check("Q4 next button = `5번 문제로`", "5번 문제로" in page.inner_text(f"{VISIBLE} .bridge-next-btn"), page.inner_text(f"{VISIBLE} .bridge-next-btn"))
        no_overflow(page, "bridge play screen no horizontal overflow")
        scroll_shot(page, f"{VISIBLE} [data-bridge-card]", OUT / "v7-mobile-bridge-play.png", offset=54)
        ck.check("screenshot saved: verification/v7-mobile-bridge-play.png", (OUT / "v7-mobile-bridge-play.png").is_file() and (OUT / "v7-mobile-bridge-play.png").stat().st_size > 5000)

        page.click(f"{VISIBLE} .bridge-next-btn")
        page.wait_for_function(
            "() => { const p = document.querySelector('.mode-panel:not([hidden])'); return p && p.querySelector('.mode-context') && p.querySelector('.mode-context').textContent.includes('5/5') && p.querySelector('[data-bridge-card]') && p.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3; }",
            timeout=4000,
        )
        ck.check("Q5 looks like Q4 (same badge)", page.inner_text(f"{VISIBLE} .bridge-badge").strip() == "STEP 2 · 다리 잇기 (보너스 ×1.5)")

        # ---- Q5 wrong → heart -1, evidence, 결과 보기 ----
        q5_reals, q5_fakes, q5_cs = pick_real(page)
        click_choice(page, q5_fakes[0]["idx"])
        page.wait_for_selector(f"{VISIBLE} .reveal-panel--bridge", timeout=3000)
        rp = page.inner_text(f"{VISIBLE} .reveal-panel--bridge")
        ck.check("Q5 wrong → `짝퉁에 속았어요 · 하트 -1` + 진짜 middle", "하트 -1" in rp and f"‘{q5_reals[0]['name']}’" in rp, rp[:120])
        lost = page.eval_on_selector_all(f"{VISIBLE} .bridge-hearts .heart.is-lost", "els => els.length")
        ck.check("Q5 wrong costs exactly 1 heart (2 left)", lost == 1, lost)
        ck.check("Q5 wrong still shows the connection evidence", page.locator(f"{VISIBLE} [data-bridge-evidence] .bridge-evidence__step").count() == 3)
        ck.check("Q5 wrong last-question CTA = `결과 보기`", "결과 보기" in page.inner_text(f"{VISIBLE} .reveal-panel--bridge [data-action=advance]"), page.inner_text(f"{VISIBLE} .reveal-panel--bridge [data-action=advance]"))
        page.click(f"{VISIBLE} .reveal-panel--bridge [data-action=advance]")
        page.wait_for_selector(f"{VISIBLE} .summary--daily", timeout=5000)

        # ---- 결과 화면 ----
        print("== result: 다리 잇기 성공 N/2 ==")
        dsum = page.inner_text(f"{VISIBLE} .summary--daily")
        bridge_line = page.inner_text(f"{VISIBLE} [data-bridge-result]")
        ck.check("result has `다리 잇기 성공 1/2` line", "다리 잇기 성공 1/2" in bridge_line, bridge_line)
        ck.check("result pattern is 5 emoji cells", len(page.eval_on_selector_all(f"{VISIBLE} .daily-pattern .pattern-cell", "els => els")) == 5)
        ck.check("result review lists 5 rows incl. 2 bridge rows", page.locator(f"{VISIBLE} .review-item").count() == 5 and page.locator(f"{VISIBLE} .review-item--bridge").count() == 2, f"{page.locator(f'{VISIBLE} .review-item').count()} rows")
        review_bridge = page.inner_text(f"{VISIBLE} .review-item--bridge")
        ck.check("bridge review row shows A → M → B and ×1.5", "다리 잇기" in review_bridge and "×1.5" in review_bridge and "→" in review_bridge, review_bridge[:100])
        share_text = page.inner_text("#daily-share-text")
        ck.check("share text includes `다리 잇기 성공 1/2` line", "다리 잇기 성공 1/2" in share_text and f"오늘의 5문제 · {TODAY_KST}" in share_text and "brand-wordchain.vercel.app" in share_text, share_text)
        ck.check("v5 next-step card still present in v7 result", page.locator(f"{VISIBLE} .summary--daily [data-next-step]").count() == 1)
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('bw:daily') || '{}')")
        lr = stored.get("lastResult") or {}
        ck.check("daily record stores bridgeCorrect=1 / bridgeTotal=2", lr.get("bridgeCorrect") == 1 and lr.get("bridgeTotal") == 2, json.dumps(lr, ensure_ascii=False))
        no_overflow(page, "result screen no horizontal overflow")
        scroll_shot(page, f"{VISIBLE} .summary--daily", OUT / "v7-mobile-result.png", offset=56)
        ck.check("result screenshot shows the summary header with the bridge line", page.evaluate("() => { const el = document.querySelector('.summary--daily [data-bridge-result]'); if (!el) return false; const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; }"))
        ck.check("screenshot saved: verification/v7-mobile-result.png", (OUT / "v7-mobile-result.png").is_file() and (OUT / "v7-mobile-result.png").stat().st_size > 5000)

        mctx.close()

        # ============ 2. 친구 도전장 (날짜 시드) 재현 ============
        print("== challenge replay: ?challenge=20270102 ==")
        cctx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR"
        )
        cpage = cctx.new_page()
        attach(cpage, "challenge")
        seed = TODAY_KST.replace("-", "")
        cpage.goto(f"{base}/?challenge={seed}&target=200", wait_until="networkidle")
        wait_choosing(cpage)
        ck.check("challenge banner is shown", cpage.locator("[data-challenge-banner]").count() == 1, cpage.inner_text("[data-challenge-banner]")[:80])
        c1 = choices(cpage)
        ck.check("challenge Q1 choices identical to today's daily Q1", [(c["idx"], c["name"]) for c in c1] == q1_choice_sig, f"{[(c['idx'], c['name']) for c in c1]} vs {q1_choice_sig}")
        for i in range(3):
            reals, _, _ = pick_real(cpage)
            click_choice(cpage, reals[0]["idx"])
            if i < 2:
                cpage.wait_for_function(
                    """() => {
                        const panel = document.querySelector('.mode-panel:not([hidden])');
                        return panel && !panel.querySelector('.beat-banner--ok') && panel.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3;
                    }""",
                    timeout=6000,
                )
            else:
                cpage.wait_for_selector(f"{VISIBLE} [data-bridge-practice]", timeout=6000)
        ck.check("challenge flow also shows the practice card after Q3", "연습 · 하트 보호" in cpage.inner_text(f"{VISIBLE} [data-bridge-practice]"))
        cpage.click(f"{VISIBLE} [data-action=practice-skip]")
        cpage.wait_for_selector(f"{VISIBLE} [data-bridge-card]", timeout=4000)
        ck.check("`이 연습 건너뛰기` jumps straight into Q4 bridge", cpage.inner_text(f"{VISIBLE} [id$='game-progress']").startswith("4") and "STEP 2 · 다리 잇기" in cpage.inner_text(f"{VISIBLE} .bridge-badge"), cpage.inner_text(f"{VISIBLE} [id$='game-progress']"))
        c_slots = cpage.eval_on_selector_all(f"{VISIBLE} [data-bridge-slots] .bridge-slot .bridge-slot__name", "els => els.map(e => e.textContent.trim())")
        ck.check("challenge Q4 bridge matches today's daily bridge (same A, ?, B)", (c_slots[0], c_slots[2]) == q4_sig and c_slots[1] == "?", f"{c_slots} vs {q4_sig}")
        c_reals, c_fakes, _ = pick_real(cpage)
        c_choices = [c["name"] for c in choices(cpage)]
        ck.check("challenge Q4 includes the same real middle brand", c_reals[0]["name"] == q4_middle, f"{c_choices}")
        click_choice(cpage, c_reals[0]["idx"])
        cpage.wait_for_selector(f"{VISIBLE} .bridge-next-btn", timeout=3000)
        cpage.click(f"{VISIBLE} .bridge-next-btn")
        cpage.wait_for_function(
            "() => { const p = document.querySelector('.mode-panel:not([hidden])'); const g = p && p.querySelector('[id$=\"game-progress\"]'); return p && g && g.textContent.trim().startsWith('5') && p.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3; }",
            timeout=4000,
        )
        c_reals, _, _ = pick_real(cpage)
        click_choice(cpage, c_reals[0]["idx"])
        cpage.wait_for_selector(f"{VISIBLE} .bridge-next-btn", timeout=3000)
        ck.check("challenge Q5 last CTA = `결과 보기`", "결과 보기" in cpage.inner_text(f"{VISIBLE} .bridge-next-btn"))
        cpage.click(f"{VISIBLE} .bridge-next-btn")
        cpage.wait_for_selector(f"{VISIBLE} .summary--challenge", timeout=5000)
        csum = cpage.inner_text(f"{VISIBLE} .summary--challenge")
        ck.check("challenge summary carries `다리 잇기 성공 2/2`", "다리 잇기 성공 2/2" in csum, csum[:120])
        cctx.close()

        # ============ 3. 무한 도전: 5연속 다리 잇기 보너스 ============
        print("== infinite: 5연속 bridge bonus ==")
        ictx = browser.new_context(
            viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR"
        )
        ipage = ictx.new_page()
        attach(ipage, "infinite")
        ipage.goto(base + "/", wait_until="networkidle")
        wait_choosing(ipage)
        for i in range(5):
            reals, _, _ = pick_real(ipage)
            click_choice(ipage, reals[0]["idx"])
            if i < 4:
                ipage.wait_for_function(
                    """() => {
                        const panel = document.querySelector('.mode-panel:not([hidden])');
                        return panel && !panel.querySelector('.reveal-panel') && panel.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3;
                    }""",
                    timeout=6000,
                )
        ipage.wait_for_selector(f"{VISIBLE} [data-bridge-card]", timeout=6000)
        ibadge = ipage.inner_text(f"{VISIBLE} .bridge-badge")
        ck.check("infinite 5-combo → bridge bonus card appears", "다리 잇기 보너스 · 5연속 달성" in ibadge and "×1.5" in ibadge, ibadge)
        ireals, _, _ = pick_real(ipage)
        click_choice(ipage, ireals[0]["idx"])
        ipage.wait_for_selector(f"{VISIBLE} .beat-banner--bridge", timeout=3000)
        ck.check("infinite bridge correct → ×1.5 bonus banner", "×1.5" in ipage.inner_text(f"{VISIBLE} .beat-banner--bridge"))
        ck.check("infinite bridge shows evidence", ipage.locator(f"{VISIBLE} [data-bridge-evidence] .bridge-evidence__step").count() == 3)
        mname = ireals[0]["name"]
        ipage.click(f"{VISIBLE} .bridge-next-btn")
        ipage.wait_for_function(
            """() => {
                const panel = document.querySelector('.mode-panel:not([hidden])');
                return panel && panel.querySelector('.chain-prompt') && panel.querySelectorAll('.choice-list:not(.is-revealed) .choice-card').length === 3;
            }""",
            timeout=5000,
        )
        ck.check("after the bridge bonus the word chain continues (chain-prompt back)", ipage.locator(f"{VISIBLE} .chain-prompt").count() == 1, mname)
        no_overflow(ipage, "infinite bridge screen no horizontal overflow")
        ictx.close()

        # ============ 4. desktop 1280 sanity ============
        print("== desktop 1280x900 sanity ==")
        zctx = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1, locale="ko-KR")
        zpage = zctx.new_page()
        attach(zpage, "desktop")
        zpage.goto(base + "/", wait_until="networkidle")
        wait_choosing(zpage)
        ck.check("desktop home loads with 3 choices", len(choices(zpage)) == 3)
        zctx.close()

        browser.close()

    httpd.shutdown()

    print("\n== summary ==")
    ck.check("no console / page / HTTP errors", len(errors) == 0, "; ".join(errors[:6]))
    print(f"passed: {ck.passes}  failed: {len(ck.failures)}")
    for name in ("v7-mobile-bridge-practice.png", "v7-mobile-bridge-play.png", "v7-mobile-result.png"):
        exists = (OUT / name).is_file()
        print(f"  screenshot verification/{name}: {'ok' if exists else 'MISSING'} ({(OUT / name).stat().st_size if exists else 0} bytes)")
    if ck.failures:
        print("\nFAILURES:", file=sys.stderr)
        for f in ck.failures:
            print(" -", f, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
