// 게임 설명 페이지 (/guide) — static, prerendered HTML built from the live snapshot.
// Every example card (real brand, two 짝퉁 fakes, 한방 wording, score math, 두음법칙
// pair) is derived from public/data/brands.json at build time — no hand-typed names.

import { CURATED_COUNT, buildFakeChoices } from '../fakes.js';
import { formatNumber } from '../engine.js';
import { decompose, dueumSyllable } from '../hangul.js';
import { esc } from './dom.js';

const GENRANK_URL = 'https://www.genrank.com/ko-kr';

function roParticle(syllable) {
  const d = decompose(syllable);
  return d && d.jong ? '으로' : '로';
}

function eunNeun(word) {
  const d = decompose(String(word || '').slice(-1) || '');
  return d && d.jong ? '은' : '는';
}

const EUN_NEUN_HTML = (word) => `‘${esc(word)}’${eunNeun(word)}`;

function jsonLd(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

const LOGO = `<span class="bp-logo" aria-hidden="true">말</span>`;

/**
 * Build the real-data examples the guide shows.
 * Throws nothing — falls back to the best available snapshot brand if a
 * preferred name ever drops out of the weekly ranking.
 */
export function buildGuideExamples(ctx) {
  const { dataset, engine } = ctx;
  const allNames = ctx.allNames || new Set(dataset.brands.map((b) => b.name));
  const fakeOf = (name) => buildFakeChoices(name, { allNames });

  // Round 1 — '다'로 시작하는 진짜 브랜드: 다이소 (짝퉁: 다잇소 · 다없소)
  const round1Real = engine.getBrand('다이소') || dataset.brands[0];
  const round1Fakes = fakeOf(round1Real.name);

  // Round 2 — 다이소의 끝 글자로 이어 치기: 한방 브랜드가 나오도록 고른다.
  const last1 = round1Real.name[round1Real.name.length - 1];
  const r2Candidates = engine.candidatesFor(last1, { used: new Set([round1Real.name]), dueum: true });
  const preferred2 = ['소모임', '소프라움', '소화가잘되는우유'];
  let round2Real =
    preferred2.map((n) => r2Candidates.find((c) => c.name === n)).find((b) => b && engine.isDeadEnd(b.name) && fakeOf(b.name).length >= 2) ||
    r2Candidates.find((c) => engine.isDeadEnd(c.name) && fakeOf(c.name).length >= 2) ||
    r2Candidates.find((c) => fakeOf(c.name).length >= 2) ||
    r2Candidates[0];
  let round2Fakes = round2Real ? fakeOf(round2Real.name) : [];
  if (!round2Real || round2Fakes.length < 2) {
    round2Real = round1Real;
    round2Fakes = round1Fakes;
  }
  const last2 = round2Real.name[round2Real.name.length - 1];
  const hanbangNext = engine.candidatesFor(last2, { used: new Set([round1Real.name, round2Real.name]), dueum: true }).length;
  const round2IsDeadEnd = engine.isDeadEnd(round2Real.name);

  // 한방 브랜드로 유명한 다른 예시 (쿠팡 등) — 눈에 익은 이름을 먼저, 모자라면 점수순
  const preferredFamous = ['쿠팡', '네이버웹툰', '삼성화재', '캡컷', '탑텐', '김과외'];
  const deadAll = dataset.brands.filter((b) => engine.isDeadEnd(b.name));
  const preferredHits = preferredFamous
    .map((n) => deadAll.find((b) => b.name === n))
    .filter((b) => b && fakeOf(b.name).length >= 2);
  const famousDeadEnds = [
    ...preferredHits,
    ...deadAll
      .filter((b) => !preferredHits.includes(b))
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .filter((b) => fakeOf(b.name).length >= 2),
  ].slice(0, 3);

  // 두음법칙 예시 — '로'로 끝나는 브랜드 → '노'로 시작하는 브랜드
  const dueumPrev = engine.getBrand('유니클로') || dataset.brands.find((b) => b.name.endsWith('로')) || null;
  let dueumNext = null;
  if (dueumPrev) {
    const last = dueumPrev.name[dueumPrev.name.length - 1];
    const changed = dueumSyllable(last);
    if (changed !== last) {
      dueumNext = engine.candidatesFor(last, { used: new Set([dueumPrev.name]), dueum: true }).find((b) => b.name[0] === changed) || null;
    }
  }

  // 점수 예시 — 첫 정답(콤보 1), 12초 남음
  const scoreBrand = round1Real;
  const scoreBreakdown = engine.scoreCorrect({ brand: scoreBrand, combo: 1, remainingSec: 12 });

  // 오늘의 5문제 · 친구 도전장 (날짜 기반 시드)
  return {
    round1: { real: round1Real, fakes: round1Fakes, syllable: round1Real.name[0] },
    round2: { real: round2Real, fakes: round2Fakes, syllable: last1, isDeadEnd: round2IsDeadEnd },
    hanbang: { syllable: last2, nextCount: hanbangNext, isDeadEnd: round2IsDeadEnd, famous: famousDeadEnds },
    dueum: dueumPrev && dueumNext ? { prev: dueumPrev, next: dueumNext, from: dueumPrev.name[dueumPrev.name.length - 1], to: dueumNext.name[0] } : null,
    score: { brand: scoreBrand, combo: 1, remainingSec: 12, ...scoreBreakdown },
  };
}

function quizCard({ step, tile, question, real, fakes, note, extraTag = '' }) {
  return `
        <div class="gd-example" data-guide-step="${esc(step)}">
          <div class="gd-example__head">
            <span class="gd-step-badge">STEP ${esc(step)}</span>
            <span class="gd-example__tag">${esc(extraTag)}</span>
          </div>
          <div class="bp-quiz">
            <div class="bp-quiz-prompt">
              <div class="bp-quiz-tile" aria-hidden="true">${esc(tile)}</div>
              <p class="bp-quiz-q"><small>삼지선다 · 진짜는 1개</small>${esc(question)}</p>
            </div>
            <ol class="bp-quiz-choices">
              <li><span class="bp-quiz-choice is-fake"><span class="bp-quiz-letter" aria-hidden="true">A</span><span>${esc(fakes[0])}</span><span class="bp-quiz-tag">짝퉁</span></span></li>
              <li><a class="bp-quiz-choice is-real" href="${esc(real.url)}" target="_blank" rel="noopener noreferrer"><span class="bp-quiz-letter" aria-hidden="true">B</span><span>${esc(real.name)}</span><span class="bp-quiz-tag">진짜 ✓</span></a></li>
              <li><span class="bp-quiz-choice is-fake"><span class="bp-quiz-letter" aria-hidden="true">C</span><span>${esc(fakes[1])}</span><span class="bp-quiz-tag">짝퉁</span></span></li>
            </ol>
            <p class="bp-quiz-note">${note}</p>
          </div>
        </div>`;
}

export function renderGuidePage(ctx) {
  const { dataset, engine } = ctx;
  const siteUrl = ctx.siteUrl || 'https://brand-wordchain.vercel.app';
  const ex = buildGuideExamples(ctx);
  const weekStart = dataset.weekStart || '';
  const weekLabel = dataset.weekLabel || '';
  const weekText = `${weekStart} / ${weekLabel}`;
  const count = dataset.count || dataset.brands.length;
  const minScore = dataset.stats?.minScore ?? 30;
  const methodology = dataset.methodologyVersion || '';
  const pageUrl = `${siteUrl}/guide`;
  const r1 = ex.round1;
  const r2 = ex.round2;

  const title = '플레이 방법 — 15초 삼지선다 끝말잇기 규칙·점수·한방 보너스 | 브랜드 말잇기';
  const description = `브랜드 말잇기 플레이 방법: 앞 브랜드 끝 글자로 시작하는 진짜 GenRank 브랜드 1개와 짝퉁 오타 2개 중 15초 안에 진짜를 고르세요. 하트 3개, 한방 보너스 +100점, 두음법칙, 점수 계산 공식(기본·카테고리 순위·콤보·시간), 오늘의 5문제·친구 도전장·내 브랜드 최장 체인 계산기 활용법까지 실제 예시(${r1.real.name} → ${r1.fakes[0]} / ${r1.fakes[1]})로 설명합니다. 데이터 출처 GenRank.com (${weekText}).`;

  // ---- example notes (every quoted name comes from the snapshot) ----------
  const round1Note = `진짜는 <b>‘${esc(r1.real.name)}’</b>! ‘${esc(r1.fakes[0])}’, ‘${esc(r1.fakes[1])}’은 실제 GenRank 브랜드에 없는 짝퉁 오타예요. <b>${esc(r1.real.catName)} · GenRank #${esc(r1.real.rank)}</b> · 주간 점수 ${formatNumber(Math.round(r1.real.score || 0))}점.`;
  const round2Note = `${EUN_NEUN_HTML(r2.real.name)} ‘${esc(r2.syllable)}’${roParticle(r2.syllable)} 시작하는 진짜 브랜드예요. 짝퉁 ‘${esc(r2.fakes[0])}’, ‘${esc(r2.fakes[1])}’ 대신 진짜를 고르면 콤보가 2로 오르고 점수가 더 쌓여요.${r2.isDeadEnd ? ` 그리고 ${EUN_NEUN_HTML(r2.real.name)} 끝 글자 ‘${esc(ex.hanbang.syllable)}’${roParticle(ex.hanbang.syllable)} 시작하는 브랜드가 없어 <b>한방 브랜드</b>예요.` : ''}`;

  const dueumHtml = ex.dueum
    ? `
        <div class="gd-dueum" data-dueum-example>
          <span class="gd-dueum__brand">${esc(ex.dueum.prev.name)}</span>
          <span class="gd-dueum__arrow" aria-hidden="true">→</span>
          <span class="gd-dueum__rule">끝 글자 ‘${esc(ex.dueum.from)}’ → ‘${esc(ex.dueum.to)}’</span>
          <span class="gd-dueum__arrow" aria-hidden="true">→</span>
          <span class="gd-dueum__brand gd-dueum__brand--blue">${esc(ex.dueum.next.name)}</span>
        </div>
        <p class="gd-note">‘${esc(ex.dueum.prev.name)}’ 뒤에는 ‘${esc(ex.dueum.from)}’${roParticle(ex.dueum.from)} 바꾼 ‘${esc(ex.dueum.to)}’로 시작하는 <b>${esc(ex.dueum.next.name)}</b>(${esc(ex.dueum.next.catName)} #${esc(ex.dueum.next.rank)})도 이어져요. 게임 아래 <b>두음법칙</b> 스위치로 끄고 켤 수 있고, 기본값은 켜짐이에요.</p>`
    : '<p class="gd-note">‘리·로·녀’처럼 첫소리가 ㄹ·ㄴ인 브랜드는 ‘이·노·여’로 바꿔 이어도 인정해요. 게임 아래 <b>두음법칙</b> 스위치로 끄고 켤 수 있어요.</p>';

  const famousNames = ex.hanbang.famous.map((b) => `‘${esc(b.name)}’(끝 ‘${esc(b.name[b.name.length - 1])}’)`).join(' · ');

  const hanbangBlock = r2.isDeadEnd
    ? `
        <div class="gd-example gd-example--hanbang" data-guide-step="3">
          <div class="gd-example__head">
            <span class="gd-step-badge gd-step-badge--green">STEP 3</span>
            <span class="gd-example__tag">한방 보너스</span>
          </div>
          <div class="gd-hanbang">
            <p class="gd-hanbang__line"><span class="gd-hanbang__live">진짜 ✓</span> <b>${esc(r2.real.name)}</b> → 끝 글자 <span class="gd-hanbang__tile">${esc(ex.hanbang.syllable)}</span></p>
            <p class="gd-hanbang__big">한방 보너스 <strong>+100점</strong></p>
            <p class="gd-hanbang__desc">‘${esc(ex.hanbang.syllable)}’${roParticle(ex.hanbang.syllable)} 시작하는 GenRank 브랜드가 이번 주 데이터에 <b>${formatNumber(ex.hanbang.nextCount)}개</b>라서, 맞히면 +100점을 더 받고 <b>새 인기 브랜드로 자동 점프</b>해 게임을 이어 가요.</p>
            ${famousNames ? `<p class="gd-hanbang__more">${famousNames}도 한방 브랜드예요.</p>` : ''}
          </div>
        </div>`
    : '';

  const stepsList = [
    ['끝 글자를 이어 치기', `앞 브랜드의 마지막 글자로 시작하는 <b>진짜 GenRank 브랜드 1개</b>와, 그럴듯한 <b>짝퉁 오타 2개</b> 중 진짜를 고르면 이어져요. (예: ‘${esc(r1.syllable)}’ → ${esc(r1.real.name)} / ${esc(r1.fakes[0])} / ${esc(r1.fakes[1])})`],
    ['15초 · 하트 3개', '한 문제에 <b>15초</b>. 짝퉁을 고르거나 시간이 다 되면 <b>하트 -1</b>·콤보 초기화. 진짜 브랜드(카테고리·순위·GenRank 링크)가 공개되고 <b>그 끝 글자로 이어서 계속</b>해요. 하트 3개를 모두 잃으면 한 판이 끝나요.'],
    ['한방 보너스 +100점', `고른 진짜 브랜드의 끝 글자로 이을 브랜드가 데이터에 없으면 <b>한방 보너스 +100점</b>. 새 인기 브랜드로 자동 점프해 계속 이어 가요.`],
  ];

  const howToLd = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: '브랜드 말잇기 플레이 방법',
    description,
    inLanguage: 'ko',
    totalTime: 'PT3M',
    url: pageUrl,
    supply: [{ '@type': 'HowToSupply', name: `GenRank 한국어 인덱스 스냅샷 ${count}개 브랜드` }],
    step: [
      { '@type': 'HowToStep', position: 1, name: '끝 글자 확인', text: `앞 브랜드의 마지막 글자로 시작하는 진짜 브랜드를 찾습니다. 예: ‘${r1.syllable}’로 시작하는 ${r1.real.name}.` },
      { '@type': 'HowToStep', position: 2, name: '삼지선다에서 진짜 고르기', text: `진짜 브랜드 1개와 짝퉁 오타 2개(${r1.fakes[0]}, ${r1.fakes[1]}) 중 15초 안에 진짜를 고릅니다.` },
      { '@type': 'HowToStep', position: 3, name: '점수와 콤보 쌓기', text: '기본 10점 + 카테고리 순위 보너스 + 콤보×5(최대 50) + 시간 보너스(10·5)를 받고, 끝 글자로 이어 계속합니다.' },
      { '@type': 'HowToStep', position: 4, name: '한방 보너스', text: `이어 줄 브랜드가 없는 한방 브랜드(${r2.isDeadEnd ? r2.real.name : '쿠팡'})를 고르면 +100점을 받고 새 인기 브랜드로 점프합니다.` },
      { '@type': 'HowToStep', position: 5, name: '하트 3개를 지키며 기록 도전', text: '하트 3개가 모두 사라지면 한 판이 끝납니다. 오늘의 5문제, 친구 도전장, 내 브랜드 최장 체인 계산기로 이어서 즐겨 보세요.' },
    ],
  };

  const faqs = [
    ['15초가 지나거나 짝퉁을 고르면 어떻게 되나요?', `하트가 1개 줄고 콤보가 0으로 초기화돼요. 진짜 브랜드(카테고리·순위·GenRank 링크)가 공개되고, 그 브랜드의 끝 글자로 이어서 계속 도전합니다. 하트 3개를 모두 잃으면 한 판이 끝나요.`],
    ['한방 보너스는 언제 받나요?', `고른 진짜 브랜드의 끝 글자로 시작하는 브랜드가 이번 주 스냅샷에 없으면 +100점을 더 받고 새 인기 브랜드로 자동 점프해요. ‘${esc(r2.real.name)}’ 뒤 ‘${esc(ex.hanbang.syllable)}’처럼 이어 줄 브랜드가 0개인 경우예요.`],
    ['짝퉁 오타는 어떻게 만드나요?', `유명 브랜드 ${formatNumber(CURATED_COUNT)}개의 수제 짝퉁 사전(예: ${r1.real.name} → ${r1.fakes[0]}, ${r1.fakes[1]})과 한글 자모 변형 규칙(된소리·거센소리·모음·받침)으로 만들어요. 실제 GenRank 브랜드와 겹치는 짝퉁은 나오지 않습니다.`],
    ['설치나 로그인이 필요한가요?', '아니요. 브라우저에서 바로 플레이하고, 연속 도전일·내 브랜드 도감 같은 기록은 이 기기(localStorage)에만 저장돼요. 서버나 로그인이 없어요.'],
    ['데이터는 어디서 오고 언제 바뀌나요?', `GenRank.com API v2(language=ko, weekStart=${weekStart}, methodology v${methodology})에서 이번 주(${weekText}) 한국어 인덱스 상위 브랜드를 받아 정리한 ${formatNumber(count)}개 브랜드예요. GitHub Actions가 매주 월요일 09:00 KST(cron 0 0 * * 1)에 자동으로 갱신합니다.`],
    ['오늘의 5문제와 친구 도전장은 어떻게 다른가요?', '오늘의 5문제는 KST 날짜로 정해지는 5문제를 하루 한 번 풀고 연속 도전일을 쌓는 데일리 모드예요. 친구 도전장은 결과 화면에서 링크(?challenge=시드&target=내 점수)를 복사해 보내면 친구가 같은 5문제를 풀고 내 점수와 승부를 보는 방식입니다. 둘 다 서버 없이 URL만으로 동작해요.'],
  ];
  const faqLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  const crumbLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: '브랜드 말잇기', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: '플레이 방법', item: pageUrl },
    ],
  };

  const faqHtml = faqs
    .map(([q, a], i) => `
        <details${i === 0 ? ' open' : ''}>
          <summary>${esc(q)}</summary>
          <p>${esc(a)}</p>
        </details>`)
    .join('');

  const exploreCards = [
    { title: '오늘의 5문제', desc: '매일 자정(KST) 새 5문제. 하루 한 번 풀면 연속 도전일이 쌓이고 <span class="gd-nowrap">🟩🟥</span> 그리드로 공유해요.', href: '/#daily', cta: '오늘의 5문제 →' },
    { title: '친구 도전장', desc: '결과 화면에서 링크를 복사해 보내면 친구가 같은 5문제로 내 점수에 도전해요.', href: '/', cta: '게임에서 도전장 보내기 →' },
    { title: '내 브랜드 최장 체인 계산기', desc: `브랜드 1개에서 출발하는 가장 긴 체인 경로, 블랙홀 글자, 상위 N%를 즉시 계산해요.`, href: '/#chain', cta: '체인 계산기 →' },
    { title: '내 브랜드 도감 · 이번 주 데이터', desc: `플레이하며 만난 브랜드를 기록하고, ${formatNumber(count)}개 브랜드의 발견 리포트를 봐요.`, href: '/#data', cta: '이번 주 발견 보기 →' },
  ];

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
    <link rel="stylesheet" href="/guide.css" />
    <link rel="stylesheet" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />

    <meta property="og:type" content="article" />
    <meta property="og:locale" content="ko_KR" />
    <meta property="og:site_name" content="브랜드 말잇기" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${esc(pageUrl)}" />
    <meta property="og:image" content="${esc(siteUrl)}/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="브랜드 말잇기 플레이 방법 — 진짜 브랜드 1개와 짝퉁 오타 2개 삼지선다 끝말잇기" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${esc(siteUrl)}/og-image.png" />

    <script type="application/ld+json">${jsonLd(howToLd)}</script>
    <script type="application/ld+json">${jsonLd(faqLd)}</script>
    <script type="application/ld+json">${jsonLd(crumbLd)}</script>
  </head>
  <body>
    <div class="bp-page gd-page">
      <header class="bp-header">
        <a class="bp-lockup" href="/">
          ${LOGO}
          <span><strong>브랜드 말잇기</strong><span>GenRank 주간 랭킹 끝말잇기</span></span>
        </a>
        <a class="bp-header-link" href="/">게임하기 →</a>
      </header>

      <nav class="bp-breadcrumb" aria-label="breadcrumb">
        <a href="/">홈</a><span aria-hidden="true">›</span>
        <span aria-current="page">플레이 방법</span>
      </nav>

      <main>
        <article class="bp-card gd-hero">
          <p class="bp-eyebrow">플레이 방법 · 출근길 3분</p>
          <h1 class="gd-h1">브랜드 말잇기, 이렇게 해요</h1>
          <p class="bp-lead">앞 브랜드의 <b>끝 글자</b>로 시작하는 <b>진짜 GenRank 브랜드 1개</b>를, 그럴듯한 <b>짝퉁 오타 2개</b> 사이에서 골라 이어 가는 삼지선다 끝말잇기예요. 한 문제 <b>15초</b>, 하트 <b>3개</b>로 시작해 오래 이어 갈수록 점수가 쌓여요.</p>
          <div class="bp-badges">
            <span class="bp-badge bp-badge--blue">진짜 1개 vs 짝퉁 2개</span>
            <span class="bp-badge">15초 · 하트 3개</span>
            <span class="bp-badge bp-badge--green">한방 +100</span>
          </div>
          <div class="bp-cta-row">
            <a class="bp-cta" href="/">지금 바로 플레이하기 →</a>
            <a class="bp-cta bp-cta--ghost" href="/#daily">오늘의 5문제 보기</a>
          </div>
          <p class="bp-cta-sub">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)})</p>
        </article>

        <section class="bp-section" aria-labelledby="gd-summary-title">
          <h2 id="gd-summary-title">한눈에 보기</h2>
          <ol class="gd-steps">${stepsList
            .map(
              ([t, d], i) => `
            <li class="gd-step">
              <span class="gd-step__num" aria-hidden="true">${i + 1}</span>
              <div><strong>${esc(t)}</strong><p>${d}</p></div>
            </li>`,
            )
            .join('')}
          </ol>
        </section>

        <section class="bp-section" aria-labelledby="gd-example-title">
          <h2 id="gd-example-title">실제 데이터로 따라 하기</h2>
          <p class="bp-section__lead">이번 주 스냅샷(${esc(weekText)})의 실제 브랜드와 짝퉁으로 만든 예시예요. 화면에서도 똑같이 나와요.</p>
          ${quizCard({ step: '1', tile: r1.syllable, question: `‘${r1.syllable}’${roParticle(r1.syllable)} 시작하는 진짜 브랜드는?`, real: r1.real, fakes: r1.fakes, note: round1Note, extraTag: '진짜 브랜드 찾기' })}
          ${quizCard({ step: '2', tile: r2.syllable, question: `‘${r2.syllable}’${roParticle(r2.syllable)} 시작하는 진짜 브랜드는?`, real: r2.real, fakes: r2.fakes, note: round2Note, extraTag: '끝 글자로 이어 치기' })}
          ${hanbangBlock}
        </section>

        <section class="bp-section" aria-labelledby="gd-score-title">
          <h2 id="gd-score-title">점수는 이렇게 쌓여요</h2>
          <p class="bp-section__lead">진짜 브랜드를 고를 때마다 아래 항목이 더해져요. 콤보는 연속 정답 수, 시간은 남은 초 기준이에요.</p>
          <dl class="gd-score">
            <div><dt>기본</dt><dd><b>+10</b></dd></div>
            <div><dt>카테고리 순위 보너스</dt><dd>1~3위 <b>+20</b> · 4~10위 <b>+12</b> · 11~30위 <b>+6</b> · 그 외 <b>+3</b></dd></div>
            <div><dt>콤보 보너스</dt><dd>콤보 × 5 <b>(최대 +50)</b></dd></div>
            <div><dt>시간 보너스</dt><dd>10초 이상 남으면 <b>+10</b> · 5초 이상 남으면 <b>+5</b></dd></div>
            <div><dt>한방 보너스</dt><dd>끝 글자로 이을 브랜드가 없을 때 <b>+100</b></dd></div>
          </dl>
          <div class="gd-calc" data-score-example>
            <p class="gd-calc__label">예시 · ‘${esc(ex.score.brand.name)}’(${esc(ex.score.brand.catName)} #${esc(ex.score.brand.rank)}) 첫 정답, ${ex.score.remainingSec}초 남음</p>
            <p class="gd-calc__formula">기본 ${ex.score.base} + 카테고리 순위 ${ex.score.rankBonus} + 콤보 ${ex.score.comboBonus} + 시간 ${ex.score.timeBonus} = <strong>${ex.score.total}점</strong></p>
            <p class="gd-calc__note">콤보가 2, 3으로 이어지면 콤보 보너스가 10, 15로 커지고, 10콤보면 최대 +50이에요.</p>
          </div>
        </section>

        <section class="bp-section" aria-labelledby="gd-dueum-title">
          <h2 id="gd-dueum-title">두음법칙</h2>
          <p class="bp-section__lead">‘리·로·녀’처럼 첫소리가 ㄹ·ㄴ인 브랜드는 ‘이·노·여’로 바꿔 이어도 인정해요.</p>
          ${dueumHtml}
        </section>

        <section class="bp-section" aria-labelledby="gd-more-title">
          <h2 id="gd-more-title">더 즐기는 법</h2>
          <div class="gd-explore">${exploreCards
            .map(
              (c) => `
            <a class="gd-explore__card" href="${esc(c.href)}">
              <strong>${esc(c.title)}</strong>
              <span>${c.desc}</span>
              <em>${esc(c.cta)}</em>
            </a>`,
            )
            .join('')}
          </div>
        </section>

        <section class="bp-section" aria-labelledby="gd-data-title">
          <h2 id="gd-data-title">데이터 출처와 갱신</h2>
          <p class="bp-section__lead">브랜드 이름·카테고리·순위·주간 점수는 <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> 주간 인덱스에서 가져와요. 모든 브랜드 카드는 GenRank.com의 실제 브랜드 페이지로 연결됩니다.</p>
          <ul class="gd-data-list">
            <li><b>API v2</b> — <code>language=ko</code> · <code>weekStart=${esc(weekStart)}</code> · 방법론 v${esc(methodology)} (${esc(weekLabel)})</li>
            <li><b>수집</b> — 한국어 인덱스의 소비재·서비스·소프트웨어·조직·식당 카테고리 ${'28'}개 주간 상위 100위와 카테고리 리더</li>
            <li><b>정제</b> — 주간 점수 ${esc(minScore)}점 이상 · 순수 한글 2~8글자 · 중복 제거 → <b>${formatNumber(count)}개 브랜드</b></li>
            <li><b>자동 갱신</b> — GitHub Actions <code>cron: '0 0 * * 1'</code> · 매주 월요일 09:00 KST</li>
            <li><b>키 보호</b> — GenRank API 키는 GitHub 저장소 Secrets(<code>GENRANK_API_KEY</code>)에만 있고, 브라우저에는 공개 브랜드 데이터만 내려가요.</li>
          </ul>
          <p class="gd-note">스냅샷 ${esc((dataset.generatedAt || '').slice(0, 10))} · 이번 주 순위 상승 1위와 카테고리·글자 분포는 <a href="/#data">이번 주 데이터</a>에서 확인하세요.</p>
        </section>

        <section class="bp-section" id="gd-faq" aria-labelledby="gd-faq-title">
          <h2 id="gd-faq-title">자주 묻는 질문</h2>
          <div class="faq-list gd-faq">${faqHtml}
          </div>
        </section>

        <section class="gd-final" aria-label="지금 플레이하기">
          <p>준비됐다면, ‘${esc(r1.syllable)}’${roParticle(r1.syllable)} 시작하는 진짜 브랜드부터 맞혀 보세요.</p>
          <a class="bp-cta gd-final__cta" href="/">지금 바로 플레이하기 →</a>
        </section>
      </main>

      <footer class="bp-footer">
        <p class="bp-footer__source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)} / ${esc(weekLabel)})</p>
        <p>브랜드 이름·카테고리·순위·점수는 GenRank.com 주간 인덱스 스냅샷(${esc(weekLabel)}, methodology v${esc(methodology)}) 기준입니다. 매주 월요일 09:00 KST 자동 갱신 · <a href="/">브랜드 말잇기 홈</a> · <a href="/sitemap.xml">사이트맵</a></p>
      </footer>
    </div>
  </body>
</html>
`;
}
