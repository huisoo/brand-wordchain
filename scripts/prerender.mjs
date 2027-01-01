#!/usr/bin/env node
// Post-build SSG / prerender for 브랜드 말잇기.
//   • dist/index.html  ← rich semantic home HTML injected inside <div id="app"> (app still hydrates/replaces it)
//   • dist/b/{slug}/index.html ← 1,320 static per-brand SEO pages
//   • dist/sitemap.xml · dist/robots.txt
// Wired into `npm run build` (vite build && node scripts/prerender.mjs).

import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { createEngine, createRng, formatNumber, rankDelta } from '../src/engine.js';
import { buildFakeChoices, CURATED_COUNT } from '../src/fakes.js';
import { decompose, dueumSyllable } from '../src/hangul.js';
import { computeWeeklyInsights, safeBrandUrl } from '../src/insights.js';
import { computeGraphReport } from '../src/graph-report.js';
import { discoveryCardsHTML, discoverySummaryHTML } from '../src/ui/discovery.js';
import { highlightsBoardHTML } from '../src/ui/highlights.js';
import { renderGuidePage } from '../src/ui/guide.js';
import { retentionCardHTML, quickCardsHTML } from '../src/ui/retention.js';
import { defaultChallengeSeed } from '../src/challenge.js';
import { formatCountdown, kstDateKey, msUntilNextKstMidnight, pickDailyTheme } from '../src/daily.js';

export const SITE_URL = 'https://brand-wordchain.vercel.app';
const GENRANK_URL = 'https://www.genrank.com/ko-kr';
const SLUG_RE = /^[가-힣a-zA-Z0-9-]+$/;

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function roParticle(syllable) {
  const d = decompose(syllable);
  return d && d.jong ? '으로' : '로';
}

function eunNeun(word) {
  const d = decompose(String(word || '').at(-1) || '');
  return d && d.jong ? '은' : '는';
}

export function brandHref(slug) {
  return `/b/${encodeURIComponent(slug)}`;
}

function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function extLink(url, label = 'GenRank ↗') {
  return `<a class="bp-ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
}

const LOGO_SVG = (size = 32) => `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#3182F6"/>
    <text x="20" y="27.5" text-anchor="middle" font-family="'Pretendard Variable', Pretendard, sans-serif" font-size="20" font-weight="800" fill="#FFFFFF">말</text>
  </svg>`;

// ---- featured chain ---------------------------------------------------------

export function buildFeaturedChain(engine, length = 5) {
  // Greedy highest-familiarity chain from a recognizable weekly leader.
  const starts = ['유니클로', '라코스테', '무신사'];
  const makeChain = (startName) => {
    const first = engine.getBrand(startName);
    if (!first) return [];
    const used = new Set([first.name]);
    const chain = [first];
    let cur = first;
    let guard = 0;
    while (chain.length < length && guard < 16) {
      guard += 1;
      const last = cur.name[cur.name.length - 1];
      const cands = engine.candidatesFor(last, { used, dueum: true });
      if (!cands.length) break;
      let best = cands[0];
      for (const c of cands) {
        const wc = engine.familiarityWeight(c);
        const wb = engine.familiarityWeight(best);
        if (wc > wb || (wc === wb && (c.score || 0) > (best.score || 0))) best = c;
      }
      used.add(best.name);
      chain.push(best);
      cur = best;
    }
    return chain;
  };
  for (const s of starts) {
    const chain = makeChain(s);
    if (chain.length >= length) return chain;
  }
  return makeChain(starts[0]).length ? makeChain(starts[0]) : [];
}

// ---- home static HTML -------------------------------------------------------

export function buildHomeStatic(ctx) {
  const { dataset, engine, insights } = ctx;
  const report = ctx.graphReport || computeGraphReport(dataset, { engine });
  const snap = insights.snapshot;
  const weekLabel = snap.weekLabel;
  const weekStart = snap.weekStart;
  const weekText = `${weekStart} / ${weekLabel}`;

  const example = engine.getBrand('아고다') || dataset.brands.find((b) => b.name.length === 3) || dataset.brands[0];
  const exampleFakes = buildFakeChoices(example.name, { allNames: ctx.allNames });
  const featured = buildFeaturedChain(engine, 5);

  const todayKey = kstDateKey();
  const dailyTheme = pickDailyTheme(engine, todayKey);
  const retentionHtml = retentionCardHTML({
    theme: dailyTheme,
    streak: 0,
    collection: { seen: 0, total: engine.count, pct: 0 },
    countdown: formatCountdown(msUntilNextKstMidnight()),
  });
  const calcExample = engine.getBrand('다이소') || dataset.brands[0];

  const topBrands = dataset.brands.slice(0, 64);
  const restBrands = dataset.brands.slice(64);
  const dirLink = (b) => `<a class="directory-link" href="${brandHref(b.slug)}">${esc(b.name)}</a>`;

  const risersHtml = insights.risers.map((r) => `
        <li class="riser-item">
          <span class="riser-rank" aria-hidden="true">${esc(r.delta)}</span>
          <div class="riser-main">
            <a class="insight-brand" href="${brandHref(r.slug)}">${esc(r.name)}</a>
            <span class="delta delta--up">▲${formatNumber(r.delta)}</span>
            <span class="insight-meta">지난주 ${formatNumber(r.prev)}위 → 이번 주 ${formatNumber(r.rank)}위 · ${esc(r.catName)}</span>
          </div>
          ${extLink(r.url)}
        </li>`).join('');

  const lastSyllablesHtml = insights.lastSyllables.map((h) => `
        <li class="hub-item">
          <span class="hub-tile" aria-hidden="true">${esc(h.syllable)}</span>
          <div class="hub-main">
            <strong>${formatNumber(h.count)}개 브랜드</strong>
            <span class="insight-meta">대표 <a href="${brandHref(h.sample.slug)}">${esc(h.sample.name)}</a> · <a href="${esc(h.sample.url)}" target="_blank" rel="noopener noreferrer">GenRank ↗</a></span>
          </div>
        </li>`).join('');

  const firstSyllablesHtml = insights.firstSyllables.map((h) => `
        <li class="hub-item">
          <span class="hub-tile hub-tile--sm" aria-hidden="true">${esc(h.syllable)}</span>
          <div class="hub-main">
            <strong>${formatNumber(h.count)}개</strong>
            <span class="insight-meta">대표 <a href="${brandHref(h.sample.slug)}">${esc(h.sample.name)}</a> · <a href="${esc(h.sample.url)}" target="_blank" rel="noopener noreferrer">GenRank ↗</a></span>
          </div>
        </li>`).join('');

  const catBarsHtml = insights.topCategories.map((c) => `
        <li class="cat-bar-row">
          <div class="cat-bar-top">
            <a class="cat-bar-name" href="${brandHref(c.leader.slug)}">${esc(c.catName)}</a>
            <span class="cat-bar-num">${formatNumber(c.count)}개 · ${c.sharePct}%</span>
          </div>
          <div class="cat-bar" aria-hidden="true"><span style="width:${Math.max(4, Math.round((c.count / insights.topCategories[0].count) * 100))}%"></span></div>
          <span class="cat-bar-sub">1위 <a href="${brandHref(c.leader.slug)}">${esc(c.leader.name)}</a> · 평균 점수 ${formatNumber(c.avgScore)} · <a href="${esc(c.catUrl)}" target="_blank" rel="noopener noreferrer">GenRank 카테고리 ↗</a></span>
        </li>`).join('');

  const featuredHtml = featured.map((b, i) => `
        <li>
          <span class="featured-step" aria-hidden="true">${i + 1}</span>
          <a class="featured-brand" href="${brandHref(b.slug)}">${esc(b.name)}</a>
          <span class="featured-meta">‘${esc(b.name[b.name.length - 1])}’${roParticle(b.name[b.name.length - 1])} 시작 · ${esc(b.catName)} · GenRank #${esc(b.rank)}</span>
          <a class="featured-ext" href="${esc(safeBrandUrl(b.url))}" target="_blank" rel="noopener noreferrer">GenRank.com ↗</a>
        </li>`).join('');

  const faqs = [
    ['브랜드 말잇기는 어떤 게임인가요?',
      '출근길·쉬는 시간 30초, 아는 줄 알았던 브랜드의 진짜 이름을 찾는 삼지선다 끝말잇기입니다. 앞 브랜드의 마지막 글자로 시작하는 진짜 GenRank 브랜드 1개와 그럴듯한 짝퉁 오타 2개가 삼지선다로 나옵니다. 15초 안에 진짜를 탭하면 끝말잇기가 이어지고, 하트 3개를 모두 잃으면 한 판이 끝납니다.'],
    ['친구 도전장은 어떻게 보내나요?',
      '결과 화면의 “친구에게 같은 문제 보내기”를 누르면 /?challenge=시드&target=점수&name=닉네임 링크가 복사됩니다. 친구가 링크를 열면 같은 5문제(날짜 시드는 오늘의 5문제와 동일)를 풀고 목표 점수와 비교한 승리·무승부·재도전 결과를 받아 내 점수로 다시 도전장을 보낼 수 있습니다. 서버나 로그인이 필요 없습니다.'],
    ['이번 주 발견 리포트는 무엇인가요?',
      `${weekText} 스냅샷의 ${formatNumber(dataset.count)}개 브랜드를 ‘끝 글자 → 첫 글자’ 방향 그래프로 놓고 계산한 데이터 발견입니다. 최장 체인 ${report.longestChain.length}개 브랜드, 블랙홀 글자 TOP 3, 도달 불가 브랜드 ${formatNumber(report.unreachable.count)}개(${report.unreachable.pct}%), 카테고리별 한방 비율, 점수 상위 10% vs 나머지 90% 비교를 숫자와 /b/브랜드·GenRank.com 링크로 보여 줍니다.`],
    ['짝퉁 오타는 어떻게 만드나요?',
      `유명 브랜드 ${formatNumber(CURATED_COUNT)}개의 수제 짝퉁 사전(예: 다이소 → 다잇소, 다없소)과 한글 자모 변형 규칙(된소리·거센소리·모음·받침)으로 만듭니다. 실제 GenRank 브랜드와 겹치는 짝퉁은 나오지 않습니다.`],
    ['한방 보너스가 뭔가요?',
      '고른 진짜 브랜드의 끝 글자로 이을 브랜드가 이번 주 데이터에 없으면 한방 브랜드로 +100점을 더하고 새 인기 브랜드로 자동 점프해 게임을 이어 갑니다.'],
    ['오늘의 5문제와 내 브랜드 도감은 어떻게 동작하나요?',
      '오늘의 5문제는 KST 날짜로 정해지는 5문제 데일리 스프린트입니다. 하루 한 번 풀면 연속 도전 일수가 쌓이고 🟩🟥 이모지 그리드로 공유할 수 있습니다. 내 브랜드 도감은 플레이하며 만난 브랜드를 이 기기의 localStorage에 마스터·속음·한방으로 기록합니다.'],
    ['내 브랜드 최장 체인 계산기는 무엇인가요?',
      `브랜드 하나를 고르면 ${formatNumber(dataset.count)}개 브랜드를 ‘끝 글자 → 첫 글자’ 방향 그래프로 놓고 그 브랜드에서 출발하는 가장 긴 체인 경로, 끝나는 블랙홀 글자와 이어 줄 브랜드 수, 도달 가능한 브랜드 수, 전체에서 상위 N%를 즉시 계산합니다. 결과는 “이 체인 공유하기”로 링크·텍스트를 복사하거나 /?chain=브랜드 주소로 친구에게 바로 보낼 수 있습니다.`],
    ['누구를 위한 게임인가요?',
      '출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제입니다. 첫 화면의 연속 도전일·도감 수집률(N/1,320)·다음 문제까지 남은 시간·오늘의 테마로 다시 찾아올 이유를 바로 보여 주고, 결과 화면에서는 친구 도전장 보내기 → 틀린 문제 다시 풀기/방금 본 브랜드로 체인 계산 → GenRank·발견 리포트로 이어지는 흐름을 제공합니다.'],
    ['데이터는 어디서 오고 언제 갱신되나요?',
      `GenRank.com API v2(language=ko, weekStart=${weekStart}, methodology v${snap.methodologyVersion})에서 이번 주(${weekText}) 한국어 인덱스 상위 브랜드를 받아 정리했습니다. GitHub Actions가 매주 월요일 09:00 KST에 스냅샷을 자동 갱신합니다.`],
    ['브랜드별 순위와 실제 GenRank 페이지는 어디서 보나요?',
      '모든 브랜드 이름과 카드는 GenRank.com의 실제 브랜드 페이지로 연결됩니다. 브랜드별 도감 페이지(/b/브랜드)에서 카테고리 순위·주간 점수·지난주 대비 변동·이어지는 다음 브랜드·짝퉁 퀴즈 미리보기를 볼 수 있습니다.'],
  ];

  const faqHtml = faqs.map(([q, a], i) => `
        <details${i === 0 ? ' open' : ''}>
          <summary>${esc(q)}</summary>
          <p>${esc(a)}</p>
        </details>`).join('');

  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([q, a]) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };

  const siteLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: '브랜드 말잇기',
    alternateName: '브랜드 말잇기 — 다이소? 다잇소? 다없소?',
    url: `${SITE_URL}/`,
    inLanguage: 'ko',
    description: `출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제 — 출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기. GenRank ${formatNumber(dataset.count)}개 브랜드 주간 랭킹 · 친구 도전장 · 내 브랜드 최장 체인 계산기 · 이번 주 발견 리포트 5종 · /b/브랜드 도감. 매주 월요일 09:00 KST 자동 갱신 · 데이터 출처: GenRank.com (한국어 인덱스 · ${weekText}).`,
    publisher: { '@type': 'Organization', name: '브랜드 말잇기' },
    about: { '@type': 'Thing', name: 'GenRank.com', url: GENRANK_URL },
  };

  const html = `
    <div class="page">
      <header class="site-header">
        <div class="lockup">
          ${LOGO_SVG(32)}
          <div class="lockup__text">
            <h1>브랜드 말잇기</h1>
            <a class="lockup__sub" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">${esc(weekLabel)} · GenRank.com</a>
          </div>
        </div>
        <div class="header-actions">
          <a class="info-btn info-btn--guide" href="/guide">플레이 방법</a>
          <a class="info-btn" href="#faq">규칙</a>
        </div>
      </header>

      <p class="hero-intro"><strong>출근길 30초</strong> · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기</p>
      <p class="hero-target">출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제</p>
      <p class="hero-sub">아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결</p>
      <nav class="mode-tabs" aria-label="게임 모드">
        <a class="mode-pill is-active" href="/">무한 도전</a>
        <a class="mode-pill" href="/#daily">오늘의 5문제</a>
        <a class="mode-pill" href="/#collection">내 도감</a>
        <a class="mode-pill" href="/#data">이번 주 데이터</a>
      </nav>
      ${retentionHtml}
      ${quickCardsHTML({ linkMode: true })}

      <main class="layout">
        <section class="game-col">
          <article class="game-card home-static">
            <div class="play-area">
              <p class="eyebrow">삼지선다 끝말잇기 · 진짜는 1개</p>
              <h2>‘${esc(example.name[0])}’${roParticle(example.name[0])} 시작하는 진짜 브랜드는?</h2>
              <p>진짜 GenRank 브랜드 1개와 짝퉁 오타 2개, 15초 안에 진짜를 고르세요. 맞히면 끝 글자로 이어지고, 짝퉁을 고르면 하트가 하나 사라져요.</p>
              <div class="static-choices">
                <span class="static-choice"><span class="choice-letter" aria-hidden="true">A</span>${esc(exampleFakes[0])}</span>
                <a class="static-choice is-real" href="${esc(safeBrandUrl(example.url))}" target="_blank" rel="noopener noreferrer"><span class="choice-letter" aria-hidden="true">B</span>${esc(example.name)}<span class="static-choice__tag">진짜 ✓ · GenRank #${esc(example.rank)} ↗</span></a>
                <span class="static-choice"><span class="choice-letter" aria-hidden="true">C</span>${esc(exampleFakes[1])}</span>
              </div>
              <p>짝퉁에 속으면 진짜 브랜드(카테고리·순위·GenRank 링크)가 공개되고, 한방 브랜드로 이으면 +100점! 게임은 위 화면에서 바로 시작됩니다.</p>
              <p class="static-challenge"><a href="/?challenge=${esc(defaultChallengeSeed(kstDateKey()))}">친구와 같은 5문제로 대결 — 도전장 보내기 →</a></p>
            </div>
          </article>

          <section class="static-section calc-teaser" id="chain-calculator" aria-labelledby="calc-teaser-title">
            <h2 id="calc-teaser-title">내 브랜드 최장 체인 계산기 — 브랜드 1개로 최장 경로 · 블랙홀 글자 · 상위 %</h2>
            <p class="static-lead">브랜드 하나를 고르면 ${formatNumber(dataset.count)}개 브랜드 ‘끝 글자 → 첫 글자’ 방향 그래프에서 그 브랜드로 시작하는 가장 긴 체인 경로, 끝나는 블랙홀 글자와 이어 줄 브랜드 수, 도달 가능한 브랜드 수, 전체에서 상위 몇 %인지 즉시 계산합니다. 결과는 “이 체인 공유하기” 링크(<code>/?chain=브랜드</code>)로 친구에게 바로 보낼 수 있어요.</p>
            <p class="static-challenge"><a href="/?chain=${encodeURIComponent(calcExample.name)}">‘${esc(calcExample.name)}’ 최장 체인 계산해 보기 →</a> · <a href="/#chain">다른 브랜드로 계산하기</a></p>
          </section>

          <section class="static-section" aria-labelledby="featured-title">
            <h2 id="featured-title">이번 주 대표 체인 — 진짜 브랜드로 이어 보기</h2>
            <p class="static-lead">${esc(weekText)} GenRank 한국어 인덱스에서 실제로 이어지는 브랜드 ${featured.length}개입니다. 브랜드를 누르면 도감 페이지와 GenRank.com 실제 페이지로 이어져요.</p>
            <ol class="featured-chain">${featuredHtml}
            </ol>
            <p class="static-source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekText)}) · <a href="/#data">이번 주 데이터 전체 보기 →</a></p>
          </section>
        </section>

        <aside class="side-col" aria-label="이번 주 데이터">
          <section class="side-card">
            <p class="eyebrow">이번 주 스냅샷</p>
            <div class="side-big"><strong>${formatNumber(dataset.count)}</strong><span>브랜드</span></div>
            <dl class="side-stats">
              <div><dt>이어지는 브랜드</dt><dd>${insights.chainablePct}%</dd></div>
              <div><dt>한방 브랜드</dt><dd>${formatNumber(insights.deadEnds)}</dd></div>
              <div><dt>짝퉁 사전</dt><dd>${formatNumber(CURATED_COUNT)}</dd></div>
              <div><dt>고유 (첫·끝) 글자</dt><dd>${formatNumber(insights.slots)}</dd></div>
            </dl>
            <p class="side-note">${esc(weekStart)} 주간 · ${esc(weekLabel)} · 매주 월요일 09:00 KST 자동 갱신</p>
            <a class="side-link" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com 주간 랭킹 <span aria-hidden="true">↗</span></a>
          </section>

          <section class="side-card side-card--risers">
            <p class="eyebrow">이번 주 순위 상승 TOP 5</p>
            <ul class="best-list">
              ${insights.risers.map((r) => `<li><span><a class="side-brand" href="${brandHref(r.slug)}">${esc(r.name)}</a></span><strong class="delta delta--up">▲${formatNumber(r.delta)}</strong></li>`).join('')}
            </ul>
            <p class="side-note">지난주 300위 이내 · 카테고리 순위 · ${esc(weekText)}</p>
            <a class="side-link" href="/#data">이번 주 데이터 전체 보기 →</a>
          </section>

          <section class="side-card">
            <p class="eyebrow">가장 많이 끝나는 글자 TOP 5</p>
            <ul class="hub-list hub-list--compact">${lastSyllablesHtml}
            </ul>
          </section>
        </aside>
      </main>

      <section class="static-section discovery-report" id="discovery-report" aria-labelledby="discovery-title">
        ${highlightsBoardHTML(report, { id: 'home-highlights-title' })}
        <h2 id="discovery-title">이번 주 발견 리포트 — ${formatNumber(report.nodes)}개 브랜드를 그래프로 보니</h2>
        <p class="static-lead">GenRank 한국어 인덱스 스냅샷(${esc(weekText)})의 브랜드 이름만으로 ‘끝 글자 → 첫 글자’ 방향 그래프(${formatNumber(report.nodes)}개 노드 · ${formatNumber(report.edges)}개 엣지)를 만들어 계산한 발견 ${report.discoveries.length}가지입니다.</p>
        ${discoveryCardsHTML(report)}
        ${discoverySummaryHTML(report)}
        <p class="static-source">모든 수치는 <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekText)}) 스냅샷에서 계산했습니다. · <a href="/#data">이번 주 데이터 탭에서 더 보기 →</a></p>
      </section>

      <section class="static-section" id="brand-directory" aria-labelledby="directory-title">
        <h2 id="directory-title">브랜드 도감 — GenRank 한국어 인덱스 ${formatNumber(dataset.count)}개</h2>
        <p class="static-lead">브랜드 이름을 누르면 카테고리 순위·주간 점수·지난주 대비 변동·한방 여부와 이어지는 다음 브랜드를 볼 수 있어요. 모든 브랜드 페이지는 GenRank.com 실제 페이지로 연결됩니다.</p>
        <div class="directory-links">${topBrands.map(dirLink).join('')}</div>
        <details class="directory-all">
          <summary>전체 ${formatNumber(dataset.count)}개 브랜드 목록 펼치기</summary>
          <div class="directory-links">${restBrands.map(dirLink).join('')}</div>
        </details>
        <h3>카테고리로 찾기 (상위 8개)</h3>
        <div class="directory-cats">
          ${insights.topCategories.map((c) => `<p><a href="${brandHref(c.leader.slug)}">${esc(c.catName)}</a> ${formatNumber(c.count)}개 · 1위 <a href="${brandHref(c.leader.slug)}">${esc(c.leader.name)}</a> · <a href="${esc(c.catUrl)}" target="_blank" rel="noopener noreferrer">GenRank 카테고리 ↗</a></p>`).join('')}
        </div>
      </section>

      <section class="static-section" id="weekly-insights" aria-labelledby="insights-title">
        <h2 id="insights-title">이번 주 데이터 인사이트</h2>
        <p class="static-lead">${esc(weekText)} 스냅샷에서 직접 계산한 사실입니다. 평균 주간 점수 ${formatNumber(insights.avgScore)}점 · 카테고리 ${formatNumber(insights.categoryCount)}개 · 카테고리 1위 브랜드 ${formatNumber(insights.rankOneCount)}개.</p>
        <h3>이번 주 순위 상승 TOP 5</h3>
        <ol class="riser-list">${risersHtml}
        </ol>
        <h3>가장 많이 끝나는 글자 TOP 5</h3>
        <ul class="hub-list">${lastSyllablesHtml}
        </ul>
        <h3>가장 많이 시작하는 글자 TOP 5</h3>
        <ul class="hub-list hub-list--compact">${firstSyllablesHtml}
        </ul>
        <h3>카테고리 분포 TOP 8</h3>
        <ul class="cat-bars">${catBarsHtml}
        </ul>
        <p class="static-source">모든 수치는 public/data/brands.json 스냅샷에서 계산했습니다. 데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekText)}) · API v2 <code>language=ko</code> · methodology v${esc(snap.methodologyVersion)} · 스냅샷 ${esc((snap.generatedAt || '').slice(0, 10))}</p>
      </section>

      <section class="static-section" id="faq" aria-labelledby="faq-title">
        <h2 id="faq-title">자주 묻는 질문</h2>
        <div class="faq-list">${faqHtml}
        </div>
      </section>

      <footer class="site-footer">
        <p class="site-footer__source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)} / ${esc(weekLabel)})</p>
        <p class="site-footer__fine">브랜드 이름·카테고리·순위·점수는 GenRank.com 주간 인덱스 스냅샷(${esc(weekLabel)}) 기준입니다. 모든 브랜드 카드는 GenRank.com의 실제 페이지로 연결됩니다. · 브랜드별 도감 페이지 /b/{브랜드} · <a href="/guide">플레이 방법</a> · GenRank.com Dev Contest 2027 출품작</p>
      </footer>
    </div>`;

  return { html, jsonLd: [jsonLd(siteLd), jsonLd(faqLd)] };
}

// ---- per-brand static page --------------------------------------------------

export function renderBrandPage(brand, ctx) {
  const { dataset, engine, allNames } = ctx;
  const siteUrl = ctx.siteUrl || SITE_URL;
  const slug = brand.slug;
  if (!SLUG_RE.test(slug)) throw new Error(`unsafe slug: ${slug}`);
  const pageUrl = `${siteUrl}/b/${encodeURIComponent(slug)}`;
  const genrankUrl = safeBrandUrl(brand.url);
  const catUrl = safeBrandUrl(brand.catUrl);
  const weekStart = dataset.weekStart;
  const weekLabel = dataset.weekLabel;
  const weekText = `${weekStart} / ${weekLabel}`;
  const delta = rankDelta(brand);
  const dead = engine.isDeadEnd(brand.name);
  const last = brand.name[brand.name.length - 1];
  const first = brand.name[0];
  const nextAll = dead
    ? []
    : engine.candidatesFor(last, { used: new Set([brand.name]), dueum: true });
  const nextCount = nextAll.length;
  const nextBrands = nextAll.slice(0, 8);
  const fakes = buildFakeChoices(brand.name, { allNames });
  const score = formatNumber(Math.round(brand.score));

  const rng = createRng(`quiz:${slug}`);
  const quizItems = [
    { name: brand.name, isReal: true },
    { name: fakes[0], isReal: false },
    { name: fakes[1], isReal: false },
  ];
  for (let i = quizItems.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [quizItems[i], quizItems[j]] = [quizItems[j], quizItems[i]];
  }

  const sameCat = dataset.brands
    .filter((b) => b.catName === brand.catName && b.name !== brand.name)
    .sort((a, b) => (b.score || 0) - (a.score || 0) || a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, 6);

  let deltaText;
  if (delta.dir === 'new') deltaText = 'NEW';
  else if (delta.dir === 'up') deltaText = `▲${formatNumber(brand.prev - brand.rank)}`;
  else if (delta.dir === 'down') deltaText = `▼${formatNumber(brand.rank - brand.prev)}`;
  else deltaText = '–';

  let movementSentence;
  if (brand.prev == null) movementSentence = '이번 주 순위에 새로 진입했어요.';
  else if (brand.prev > brand.rank) movementSentence = `지난주 ${formatNumber(brand.prev)}위에서 이번 주 ${formatNumber(brand.rank)}위로 ▲${formatNumber(brand.prev - brand.rank)} 올랐어요.`;
  else if (brand.prev < brand.rank) movementSentence = `지난주 ${formatNumber(brand.prev)}위에서 이번 주 ${formatNumber(brand.rank)}위로 ▼${formatNumber(brand.rank - brand.prev)} 내렸어요.`;
  else movementSentence = `지난주와 같은 ${formatNumber(brand.rank)}위를 지켰어요.`;

  const lead = `‘${brand.name}’${eunNeun(brand.name)} ${brand.catName} 카테고리 GenRank #${brand.rank}위, 주간 점수 ${score}점(${weekText})입니다. ${movementSentence} ${
    dead
      ? `끝 글자 ‘${last}’로 시작하는 다른 브랜드가 없어 이어 치면 한방 보너스 +100점을 받는 한방 브랜드예요.`
      : `끝 글자 ‘${last}’로 이어지는 진짜 GenRank 브랜드가 ${nextCount}개 있어요.`
  }`;

  const connectionLabel = dead ? '한방 브랜드' : `이어지는 브랜드 ${nextCount}개`;
  const movementShort =
    delta.dir === 'new'
      ? '이번 주 신규 진입'
      : delta.dir === 'up'
        ? `지난주 ${formatNumber(brand.prev)}위 → 이번 주 ${formatNumber(brand.rank)}위 (▲${formatNumber(brand.prev - brand.rank)})`
        : delta.dir === 'down'
          ? `지난주 ${formatNumber(brand.prev)}위 → 이번 주 ${formatNumber(brand.rank)}위 (▼${formatNumber(brand.rank - brand.prev)})`
          : `지난주와 같은 ${formatNumber(brand.rank)}위`;
  const title = `${brand.name} — ${brand.catName} GenRank #${brand.rank} · ${connectionLabel} · 브랜드 말잇기`;
  const description = `‘${brand.name}’ ${brand.catName} 카테고리 GenRank #${brand.rank}위 · 주간 점수 ${score}점 · ${weekText} · ${movementShort}. ${
    dead ? `끝 글자 ‘${last}’로 이을 브랜드가 없어 한방 보너스 +100점!` : `끝 글자 ‘${last}’로 이어지는 진짜 브랜드 ${nextCount}개.`
  } 짝퉁 오타 ‘${fakes[0]}’, ‘${fakes[1]}’와 비교해 진짜를 고르고 GenRank.com에서 실제 순위를 확인하세요.`;
  const ogAlt = `‘${brand.name}’ GenRank ${brand.catName} #${brand.rank} · ${connectionLabel} · 브랜드 말잇기`;

  const pageLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: title,
    description,
    url: pageUrl,
    inLanguage: 'ko',
    isPartOf: { '@type': 'WebSite', name: '브랜드 말잇기', url: `${siteUrl}/` },
    about: { '@type': 'Thing', name: brand.name, url: genrankUrl },
    dateModified: weekStart,
    publisher: { '@type': 'Organization', name: '브랜드 말잇기' },
    significantLink: genrankUrl,
  };
  const crumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '브랜드 말잇기', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: `${brand.catName} · GenRank #${brand.rank}`, item: `${siteUrl}/#data` },
      { '@type': 'ListItem', position: 3, name: brand.name, item: pageUrl },
    ],
  };

  const dueumLast = dueumSyllable(last);
  const nextHtml = dead
    ? `<p class="bp-killer-note">한방 브랜드!<span>끝 글자 ‘${esc(last)}’로 시작하는 브랜드가 이번 주 데이터에 없어요. 게임에서 이 브랜드를 고르면 한방 보너스 +100점을 받고 새 인기 브랜드로 자동 점프해요.</span></p>`
    : `<ul class="bp-next-list">${nextBrands.map((b) => `
        <li class="bp-next-item">
          <span class="bp-next-syllable" aria-hidden="true">${esc(b.name[0])}</span>
          <div class="bp-next-main">
            <a class="bp-brand-link" href="${brandHref(b.slug)}">${esc(b.name)}</a>
            <span class="bp-meta">${esc(b.catName)} · GenRank #${esc(b.rank)}${b.prev != null && b.prev > b.rank ? ` · ▲${formatNumber(b.prev - b.rank)}` : ''}</span>
          </div>
          ${extLink(safeBrandUrl(b.url), 'GenRank.com ↗')}
        </li>`).join('')}
      </ul>
      <p class="bp-section__lead" style="margin:10px 0 0">${dueumLast !== last ? `두음법칙을 켜면 ‘${esc(dueumLast)}’처럼 바뀐 첫 글자 브랜드도 이어집니다. · ` : ''}<a class="bp-ext" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com 주간 랭킹 ↗</a></p>`;

  const quizHtml = quizItems.map((it, i) => {
    const letter = 'ABC'[i];
    if (it.isReal) {
      return `<li><a class="bp-quiz-choice is-real" href="${esc(genrankUrl)}" target="_blank" rel="noopener noreferrer"><span class="bp-quiz-letter" aria-hidden="true">${letter}</span><span>${esc(it.name)}</span><span class="bp-quiz-tag">진짜 ✓</span></a></li>`;
    }
    return `<li><span class="bp-quiz-choice is-fake"><span class="bp-quiz-letter" aria-hidden="true">${letter}</span><span>${esc(it.name)}</span><span class="bp-quiz-tag">짝퉁</span></span></li>`;
  }).join('\n          ');

  const sameCatHtml = sameCat.length
    ? `<section class="bp-section" aria-labelledby="same-title">
        <h2 id="same-title">같은 카테고리 ‘${esc(brand.catName)}’ 브랜드</h2>
        <p class="bp-section__lead">${esc(brand.catName)} 카테고리에는 ${formatNumber(dataset.brands.filter((b) => b.catName === brand.catName).length)}개 브랜드가 이번 주 스냅샷에 있어요.</p>
        <ul class="bp-same-list">${sameCat.map((b) => `
          <li class="bp-same-item">
            <div class="bp-next-main">
              <a class="bp-brand-link" href="${brandHref(b.slug)}">${esc(b.name)}</a>
              <span class="bp-meta">GenRank #${esc(b.rank)} · 주간 점수 ${formatNumber(Math.round(b.score))}</span>
            </div>
            ${extLink(safeBrandUrl(b.url), 'GenRank.com ↗')}
          </li>`).join('')}
        </ul>
      </section>`
    : '';

  return `<!doctype html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="theme-color" content="#F2F4F6" />
    <meta name="robots" content="index,follow" />
    <link rel="canonical" href="${esc(pageUrl)}" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="stylesheet" href="/brand-page.css" />
    <link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />

    <meta property="og:type" content="article" />
    <meta property="og:locale" content="ko_KR" />
    <meta property="og:site_name" content="브랜드 말잇기" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(pageUrl)}" />
    <meta property="og:image" content="${siteUrl}/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(ogAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${siteUrl}/og-image.png" />
    <meta name="twitter:image:alt" content="${esc(ogAlt)}" />

    <script type="application/ld+json">${jsonLd(pageLd)}</script>
    <script type="application/ld+json">${jsonLd(crumbLd)}</script>
  </head>
  <body>
    <div class="bp-page">
      <header class="bp-header">
        <a class="bp-lockup" href="/">
          <span class="bp-logo" aria-hidden="true">말</span>
          <span><strong>브랜드 말잇기</strong><span>GenRank 주간 랭킹 끝말잇기</span></span>
        </a>
        <a class="bp-header-link" href="/">게임하기 →</a>
      </header>

      <nav class="bp-breadcrumb" aria-label="breadcrumb">
        <a href="/">홈</a><span aria-hidden="true">›</span>
        <a href="/#collection">브랜드 도감</a><span aria-hidden="true">›</span>
        <span aria-current="page">${esc(brand.name)}</span>
      </nav>

      <main>
        <article class="bp-card">
          <div class="bp-hero">
            <p class="bp-eyebrow">GenRank 한국어 인덱스 · ${esc(weekStart)} (${esc(weekLabel)})</p>
            <h1 class="bp-name">${esc(brand.name)}</h1>
            <div class="bp-badges">
              <span class="bp-badge bp-badge--blue">${esc(brand.catName)}</span>
              <span class="bp-badge">GenRank #${esc(brand.rank)}</span>
              <span class="bp-badge bp-badge--${esc(delta.dir)}">${esc(deltaText)}</span>
              ${dead ? '<span class="bp-badge bp-badge--green">한방 브랜드</span>' : `<span class="bp-badge">이어지는 브랜드 ${nextCount}개</span>`}
            </div>
            <p class="bp-lead">${esc(lead)}</p>
          </div>
          <dl class="bp-facts">
            <div><dt>주간 점수</dt><dd>${esc(score)}</dd></div>
            <div><dt>${esc(brand.catName)} 순위</dt><dd>#${esc(brand.rank)}</dd></div>
            <div><dt>지난주 대비</dt><dd>${esc(deltaText)}</dd></div>
            <div><dt>이어지는 브랜드</dt><dd>${dead ? '0<small>한방</small>' : `${nextCount}<small>개</small>`}</dd></div>
          </dl>
          <div class="bp-cta-row">
            <a class="bp-cta" href="${esc(genrankUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com에서 ‘${esc(brand.name)}’ 실제 순위 보기 ↗</a>
            <a class="bp-cta bp-cta--ghost" href="/">지금 브랜드 말잇기로 만나 보기 →</a>
          </div>
          <p class="bp-cta-sub">카테고리 페이지: <a href="${esc(catUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com ‘${esc(brand.catName)}’ ↗</a> · 측정 주간 ${esc(weekStart)} (${esc(weekLabel)})</p>
        </article>

        <section class="bp-section" aria-labelledby="next-title">
          <h2 id="next-title">‘${esc(brand.name)}’ 뒤에 이어지는 진짜 브랜드</h2>
          ${dead
            ? nextHtml
            : `<p class="bp-section__lead">끝 글자 ‘${esc(last)}’${roParticle(last)} 시작하는 GenRank 브랜드 ${nextCount}개 중 ${nextBrands.length}개입니다. 브랜드를 누르면 도감 페이지로, GenRank 링크를 누르면 실제 순위 페이지로 이어져요.</p>
          ${nextHtml}`}
        </section>

        <section class="bp-section" aria-labelledby="quiz-title">
          <h2 id="quiz-title">짝퉁 오타 퀴즈 미리보기</h2>
          <p class="bp-section__lead">브랜드 말잇기에서는 진짜 GenRank 브랜드 1개와 짝퉁 오타 2개가 삼지선다로 나옵니다. 15초 안에 진짜를 고르세요.</p>
          <div class="bp-quiz">
            <div class="bp-quiz-prompt">
              <div class="bp-quiz-tile" aria-hidden="true">${esc(first)}</div>
              <p class="bp-quiz-q"><small>삼지선다 · 진짜는 1개</small>‘${esc(first)}’${roParticle(first)} 시작하는 진짜 브랜드는?</p>
            </div>
            <ol class="bp-quiz-choices">
          ${quizHtml}
            </ol>
            <p class="bp-quiz-note">진짜는 <b>‘${esc(brand.name)}’</b>! 짝퉁은 ‘${esc(fakes[0])}’, ‘${esc(fakes[1])}’이에요. ${dead ? '이 브랜드는 뒤가 막힌 한방 브랜드라 맞히면 +100점이에요.' : `끝 글자 ‘${esc(last)}’로 이어서 계속 도전!`}</p>
          </div>
        </section>

        ${sameCatHtml}
      </main>

      <footer class="bp-footer">
        <p class="bp-footer__source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)} / ${esc(weekLabel)})</p>
        <p>브랜드 이름·카테고리·순위·점수는 GenRank.com 주간 인덱스 스냅샷(${esc(weekLabel)}, methodology v${esc(dataset.methodologyVersion)}) 기준입니다. 매주 월요일 09:00 KST 자동 갱신 · <a href="/">브랜드 말잇기 홈</a> · <a href="/sitemap.xml">사이트맵</a></p>
      </footer>
    </div>
  </body>
</html>
`;
}

// ---- sitemap · robots -------------------------------------------------------

export function buildSitemap(dataset) {
  const lastmod = dataset.weekStart || new Date().toISOString().slice(0, 10);
  const urls = [
    `  <url><loc>${SITE_URL}/</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
    `  <url><loc>${SITE_URL}/guide</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
    ...dataset.brands.map((b) => `  <url><loc>${SITE_URL}/b/${encodeURIComponent(b.slug)}</loc><lastmod>${lastmod}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>`),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function buildRobots() {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
}

// ---- injection + full site build -------------------------------------------

export function injectHome(indexHtml, staticHtml, jsonLdBlocks = []) {
  let out = indexHtml.replace(/<div id="app">\s*<\/div>/, () => `<div id="app">${staticHtml}</div>`);
  if (!out.includes('id="app"')) throw new Error('prerender: could not find <div id="app"></div> in index.html');
  const ld = jsonLdBlocks.map((block) => `<script type="application/ld+json">${block}</script>`).join('\n    ');
  if (ld) out = out.replace('</head>', () => `    ${ld}\n  </head>`);
  return out;
}

/**
 * Build every static output into `distDir` (already containing Vite's assets).
 * Returns a summary { brandPages, sitemapUrls, homeBytes, brandPageBytes }.
 */
export function generateSite({ dataset, distDir, indexHtmlPath }) {
  const engine = createEngine(dataset.brands);
  const insights = computeWeeklyInsights(dataset);
  const graphReport = computeGraphReport(dataset, { engine });
  const allNames = new Set(dataset.brands.map((b) => b.name));
  const ctx = { dataset, engine, insights, graphReport, allNames, siteUrl: SITE_URL };

  const indexPath = indexHtmlPath || path.join(distDir, 'index.html');
  const indexHtml = readFileSync(indexPath, 'utf-8');
  const { html, jsonLd: ldBlocks } = buildHomeStatic(ctx);
  const homeHtml = injectHome(indexHtml, html, ldBlocks);
  writeFileSync(path.join(distDir, 'index.html'), homeHtml);

  const bRoot = path.join(distDir, 'b');
  rmSync(bRoot, { recursive: true, force: true });
  mkdirSync(bRoot, { recursive: true });
  let brandPageBytes = 0;
  for (const brand of dataset.brands) {
    if (!SLUG_RE.test(brand.slug)) throw new Error(`unsafe slug: ${brand.slug}`);
    const dir = path.join(bRoot, brand.slug);
    mkdirSync(dir, { recursive: true });
    const page = renderBrandPage(brand, ctx);
    brandPageBytes += Buffer.byteLength(page);
    writeFileSync(path.join(dir, 'index.html'), page);
  }

  writeFileSync(path.join(distDir, 'sitemap.xml'), buildSitemap(dataset));
  writeFileSync(path.join(distDir, 'robots.txt'), buildRobots());

  // static game guide (/guide) — same snapshot, same Toss clean system
  const guideDir = path.join(distDir, 'guide');
  mkdirSync(guideDir, { recursive: true });
  const guideHtml = renderGuidePage(ctx);
  writeFileSync(path.join(guideDir, 'index.html'), guideHtml);

  return {
    brandPages: dataset.brands.length,
    sitemapUrls: dataset.brands.length + 2,
    homeBytes: Buffer.byteLength(homeHtml),
    brandPageBytes,
    guideBytes: Buffer.byteLength(guideHtml),
    graphReport,
  };
}

// ---- CLI -------------------------------------------------------------------

function main() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = path.resolve(here, '..');
  const distDir = path.join(root, 'dist');
  const dataPath = path.join(distDir, 'data', 'brands.json');
  const indexPath = path.join(distDir, 'index.html');

  if (!existsSync(distDir) || !existsSync(indexPath)) {
    console.error('prerender: dist/index.html not found — run `vite build` first.');
    process.exit(1);
  }
  if (!existsSync(dataPath)) {
    console.error('prerender: dist/data/brands.json not found.');
    process.exit(1);
  }
  const dataset = JSON.parse(readFileSync(dataPath, 'utf-8'));
  const t0 = Date.now();
  const result = generateSite({ dataset, distDir, indexHtmlPath: indexPath });
  console.log(
    `prerender: ${result.brandPages} brand pages + home (${(result.homeBytes / 1024).toFixed(1)} kB) + guide (${(result.guideBytes / 1024).toFixed(1)} kB) + sitemap (${result.sitemapUrls} urls) + robots.txt in ${Date.now() - t0} ms`,
  );
}

const isCli = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isCli) main();
