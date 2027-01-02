import './styles.css';
import { createEngine, formatNumber, rankDelta } from './engine.js';
import { CURATED_COUNT } from './fakes.js';
import { esc, icon, linkAttrs } from './ui/dom.js';
import { mountGame } from './ui/chain.js';
import { computeWeeklyInsights } from './insights.js';
import {
  COLLECTION_KEY,
  collectionSummary,
  parseCollection,
  popularBrands,
  recordResult,
} from './collection.js';
import {
  DAILY_STORAGE_KEY,
  applyDailyResult,
  createEmptyDailyRecord,
  effectiveStreak,
  formatCountdown,
  kstDateKey,
  msUntilNextKstMidnight,
  parseDailyRecord,
  pickDailyTheme,
} from './daily.js';
import { createCollectionView, brandHref } from './ui/collection.js';
import { createInsightsView } from './ui/insights.js';
import { createChainCalcView } from './ui/chain-calc.js';
import { retentionCardHTML, quickCardsHTML } from './ui/retention.js';
import { parseChallengeQuery } from './challenge.js';
import { buildBrandGraph, computeGraphReport } from './graph-report.js';
import { parseChainQuery } from './chain-calc.js';

const appEl = document.getElementById('app');

const DUEUM_KEY = 'bw:dueum';
const GENRANK_URL = 'https://www.genrank.com/ko-kr';
const API_DOCS_URL = 'https://www.genrank.com/data/api';
const TABS = ['play', 'daily', 'collection', 'chain', 'data'];

let dataset = null;
let engine = null;
let insights = null;
let graphReport = null;
let calcGraph = null;
let weeklyDiff = null;
let challengeQuery = null;
let playTabChallenge = false;
let dueumOn = readStoredBool(DUEUM_KEY, true);
let modalOpen = false;
let lastFocusedBeforeModal = null;
let gameCtrl = null;
let dailyCtrl = null;
let collectionView = null;
let insightsView = null;
let chainView = null;
let pendingChainBrand = null;
let retentionTicker = null;
let retentionDay = null;
let currentTab = 'play';
let collection = parseCollection(null);
let dailyRecord = createEmptyDailyRecord();

function readStoredBool(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === '0' || raw === 'false') return false;
    if (raw === '1' || raw === 'true') return true;
    return fallback;
  } catch {
    return fallback;
  }
}

function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeRaw(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode / quota) — keep in-memory state
  }
}

function loadLocalState() {
  collection = parseCollection(readRaw(COLLECTION_KEY));
  dailyRecord = parseDailyRecord(readRaw(DAILY_STORAGE_KEY));
}

function saveCollection() {
  writeRaw(COLLECTION_KEY, JSON.stringify(collection));
}

function saveDaily() {
  writeRaw(DAILY_STORAGE_KEY, JSON.stringify(dailyRecord));
}

function readBest(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const app = {
  snapshot: { weekStart: '', weekLabel: '', sourceUrl: GENRANK_URL },
  get dueum() {
    return dueumOn;
  },
  setDueum(value) {
    dueumOn = Boolean(value);
    writeRaw(DUEUM_KEY, dueumOn ? '1' : '0');
  },
  openInfo() {
    openInfoModal();
  },
  onRecord() {
    renderSide();
  },
  onChallengeActive(active) {
    playTabChallenge = Boolean(active);
    updatePlayTabLabel();
  },
  exitChallenge() {
    challengeQuery = null;
    clearChallengeQueryFromUrl();
    playTabChallenge = false;
    updatePlayTabLabel();
    if (gameCtrl) gameCtrl.newGame();
  },
  getGraphReport() {
    if (!graphReport && dataset && engine) graphReport = computeGraphReport(dataset, { engine });
    return graphReport;
  },
  getCalcGraph() {
    if (!calcGraph && engine) calcGraph = buildBrandGraph(engine);
    return calcGraph;
  },
  onResolve({ brand, correct, timedOut, deadEnd }) {
    collection = recordResult(collection, brand, {
      correct,
      timedOut,
      deadEnd,
      at: new Date().toISOString(),
    });
    saveCollection();
    updateCollectionBadge();
    refreshRetention();
    renderSide();
  },
  onDailyComplete({ dateKey, correct, total, score, pattern, bridgeCorrect = 0, bridgeTotal = 0 }) {
    // v7: 다리 잇기 성공 N/2 를 기록·공유 문구·이미 완료 화면까지 유지한다.
    dailyRecord = applyDailyResult(dailyRecord, dateKey, { correct, total, score, pattern, bridgeCorrect, bridgeTotal });
    saveDaily();
    refreshRetention();
    return dailyRecord;
  },
  getDailyRecord() {
    return dailyRecord;
  },
  getCollection() {
    return collection;
  },
  switchTab(tab) {
    switchTab(tab);
  },
  openChainCalc(name = null) {
    let target = name;
    if (!target && engine) {
      target = engine.getBrand('다이소') ? '다이소' : popularBrands(engine.brands, 1)[0]?.name || null;
    }
    pendingChainBrand = target;
    switchTab('chain');
  },
  requestInfinite() {
    if (playTabChallenge || challengeQuery) {
      challengeQuery = null;
      clearChallengeQueryFromUrl();
      playTabChallenge = false;
      updatePlayTabLabel();
    }
    switchTab('play');
    if (gameCtrl) gameCtrl.newGame();
  },
};

function updatePlayTabLabel() {
  const btn = document.getElementById('tab-play');
  if (!btn) return;
  btn.textContent = playTabChallenge ? '친구 도전' : '무한 도전';
  btn.classList.toggle('is-challenge', playTabChallenge);
}

function clearChallengeQueryFromUrl() {
  try {
    const url = new URL(location.href);
    ['challenge', 'target', 'name'].forEach((k) => url.searchParams.delete(k));
    const search = url.searchParams.toString();
    history.replaceState(null, '', `${url.pathname}${search ? `?${search}` : ''}${url.hash}`);
  } catch {
    // history API unavailable — the game still works
  }
}

function logoMark(size = 40) {
  return `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
    <rect width="40" height="40" rx="11" fill="#3182F6"/>
    <text x="20" y="27.5" text-anchor="middle" font-family="'Pretendard Variable', Pretendard, sans-serif" font-size="20" font-weight="800" fill="#FFFFFF">말</text>
  </svg>`;
}

function renderBoot() {
  appEl.innerHTML = `
    <div class="boot">
      ${logoMark(52)}
      <p class="boot__title">브랜드 말잇기</p>
      <p class="boot__msg">이번 주 GenRank 랭킹을 불러오는 중…</p>
    </div>`;
}

function renderBootError(error) {
  appEl.innerHTML = `
    <div class="boot" role="alert">
      ${logoMark(52)}
      <p class="boot__title">데이터를 불러오지 못했어요</p>
      <p class="boot__msg">${esc(error?.message || '알 수 없는 오류')}<br />잠시 후 다시 시도해 주세요. 문제가 계속되면 <a class="inline-link" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a>에서 이번 주 순위를 볼 수 있어요.</p>
      <button type="button" class="primary-btn" id="boot-retry">다시 시도</button>
    </div>`;
  const retry = document.getElementById('boot-retry');
  if (retry) retry.addEventListener('click', () => boot());
}

// 빈 결과(Empty State): 요청은 성공했지만 스냅샷의 brands 배열이 비어 있을 때.
// 실패(renderBootError)와 구분해 안내하고, 같은 요청을 다시 보내는 복구 액션을 준다.
function renderBootEmpty() {
  appEl.innerHTML = `
    <div class="boot boot--empty" role="status" data-empty-state="snapshot">
      ${logoMark(52)}
      <p class="boot__title">아직 불러온 브랜드가 없어요</p>
      <p class="boot__msg">이번 주 GenRank 스냅샷의 브랜드 목록이 비어 있어요. 잠시 후 다시 시도해 주세요.<br />문제가 계속되면 <a class="inline-link" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a>에서 이번 주 순위를 확인할 수 있어요.</p>
      <button type="button" class="primary-btn" id="boot-retry" data-retry-load>다시 불러오기</button>
    </div>`;
  const retry = document.getElementById('boot-retry');
  if (retry) retry.addEventListener('click', () => boot());
}

function tabsHTML() {
  const tabs = [
    { id: 'play', label: '무한 도전' },
    { id: 'daily', label: '오늘의 5문제' },
    { id: 'collection', label: '내 도감', badge: true },
    { id: 'data', label: '이번 주 데이터' },
  ];
  return `
    <nav class="mode-tabs" role="tablist" aria-label="게임 모드">
      ${tabs.map((t) => `
        <button type="button" class="mode-pill ${t.id === 'play' ? 'is-active' : ''}" role="tab" id="tab-${t.id}" data-tab="${t.id}" aria-controls="panel-${t.id}" aria-selected="${t.id === 'play' ? 'true' : 'false'}" tabindex="${t.id === 'play' ? '0' : '-1'}">${t.label}${t.badge ? '<span class="pill-badge" id="tab-collection-count" hidden></span>' : ''}</button>`).join('')}
    </nav>`;
}

function renderShell() {
  const weekLabel = dataset.weekLabel || '';
  const weekStart = dataset.weekStart || '';
  appEl.innerHTML = `
    <div class="page">
      <header class="site-header">
        <div class="lockup">
          ${logoMark(32)}
          <div class="lockup__text">
            <h1>브랜드 말잇기</h1>
            <a class="lockup__sub" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">${esc(weekLabel)} · GenRank.com</a>
          </div>
        </div>
        <div class="header-actions">
          <a class="info-btn info-btn--guide" href="/guide">플레이 방법</a>
          <button type="button" class="info-btn" data-open-info>규칙</button>
        </div>
      </header>

      <p class="hero-intro"><strong>출근길 30초</strong> · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기</p>
      <p class="hero-target">출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제</p>
      <p class="hero-sub">아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결</p>
      ${tabsHTML()}
      <div id="home-extras">
        ${retentionCardHTML(retentionData())}
        ${quickCardsHTML()}
      </div>

      <main class="layout">
        <section class="game-col">
          <div id="panel-game" class="mode-panel" role="tabpanel" aria-labelledby="tab-play"></div>
          <div id="panel-daily" class="mode-panel" role="tabpanel" aria-labelledby="tab-daily" hidden></div>
          <div id="panel-collection" class="mode-panel" role="tabpanel" aria-labelledby="tab-collection" hidden></div>
          <div id="panel-chain" class="mode-panel" role="region" aria-label="최장 체인 계산기" hidden></div>
          <div id="panel-data" class="mode-panel" role="tabpanel" aria-labelledby="tab-data" hidden></div>
        </section>
        <aside class="side-col" id="side-col" aria-label="이번 주 데이터"></aside>
      </main>

      <footer class="site-footer">
        <p class="site-footer__source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)} / ${esc(weekLabel)})</p>
        <p class="site-footer__fine">브랜드 이름·카테고리·순위·점수는 GenRank.com 주간 인덱스 스냅샷(${esc(weekLabel)}) 기준입니다. 모든 브랜드 카드는 GenRank.com의 실제 페이지로 연결됩니다. · 브랜드별 도감 페이지 /b/{브랜드} · <a href="/guide">플레이 방법</a> · GenRank.com Dev Contest 2027 출품작 · AI 도구 사용 범위는 규칙에서 확인할 수 있어요.</p>
      </footer>
    </div>
    <div id="modal-root"></div>
    <div id="toast-root" aria-live="polite"></div>`;

  collectionView = createCollectionView(document.getElementById('panel-collection'), engine, app);
  insightsView = createInsightsView(document.getElementById('panel-data'), dataset, insights, engine, app, () => app.getGraphReport(), () => weeklyDiff);
  renderSide();
  updateCollectionBadge();
  updatePlayTabLabel();
  startRetentionTicker();
}

// ---- 첫 화면 리텐션 카드 (연속 도전 · 도감 수집률 · 다음 문제 카운트다운 · 오늘의 테마) ----

function retentionData(now = Date.now()) {
  const today = kstDateKey(now);
  retentionDay = today;
  return {
    theme: pickDailyTheme(engine, today),
    streak: effectiveStreak(dailyRecord, today),
    collection: collectionSummary(collection, engine.count),
    countdown: formatCountdown(msUntilNextKstMidnight(now)),
  };
}

function refreshRetention() {
  if (!engine || !document.querySelector('[data-retention-card]')) return;
  const holder = document.createElement('div');
  holder.innerHTML = retentionCardHTML(retentionData());
  const next = holder.firstElementChild;
  const prev = document.querySelector('[data-retention-card]');
  if (next && prev) prev.replaceWith(next);
}

function startRetentionTicker() {
  if (retentionTicker) clearInterval(retentionTicker);
  retentionTicker = window.setInterval(() => {
    const now = Date.now();
    if (kstDateKey(now) !== retentionDay) {
      refreshRetention();
      return;
    }
    const text = formatCountdown(msUntilNextKstMidnight(now));
    document.querySelectorAll('[data-retention-countdown]').forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
  }, 1000);
}

function renderSide() {
  const el = document.getElementById('side-col');
  if (!el || !dataset) return;
  const s = dataset.stats;
  const chainBest = readBest('bw:chainBest');
  const colSummary = collectionSummary(collection, engine.count);
  const bestRows = [];
  if (chainBest && chainBest.score) {
    const chained = chainBest.chained ?? chainBest.moves ?? 0;
    bestRows.push(`<li><span>끝말잇기 최고</span><strong>${formatNumber(chainBest.score)}점 <small>${esc(chained)}개${chainBest.maxCombo ? ` · ${esc(chainBest.maxCombo)}콤보` : ''}</small></strong></li>`);
  }
  if (colSummary.seen > 0) {
    bestRows.push(`<li><span>내 도감</span><strong>${formatNumber(colSummary.seen)} / ${formatNumber(colSummary.total)} <small>${colSummary.pct}%</small></strong></li>`);
  }
  el.innerHTML = `
    <section class="side-card">
      <p class="eyebrow">이번 주 스냅샷</p>
      <div class="side-big"><strong>${formatNumber(dataset.count)}</strong><span>브랜드</span></div>
      <dl class="side-stats">
        <div><dt>이어지는 브랜드</dt><dd>${s.chainablePct}%</dd></div>
        <div><dt>한방 브랜드</dt><dd>${formatNumber(s.deadEnds)}</dd></div>
        <div><dt>짝퉁 사전</dt><dd>${formatNumber(CURATED_COUNT)}</dd></div>
        <div><dt>고유 (첫·끝) 글자</dt><dd>${formatNumber(s.slots)}</dd></div>
      </dl>
      <p class="side-note">${esc(dataset.weekStart)} 주간 · ${esc(dataset.weekLabel)} · 매주 월요일 09:00 KST 자동 갱신</p>
      <a class="side-link" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com 주간 랭킹 <span aria-hidden="true">↗</span></a>
    </section>
    ${bestRows.length ? `
    <section class="side-card side-card--best">
      <p class="eyebrow">내 기록</p>
      <ul class="best-list">${bestRows.join('')}</ul>
    </section>` : ''}
    <section class="side-card side-card--risers">
      <p class="eyebrow">이번 주 순위 상승 TOP 3</p>
      <ul class="best-list">
        ${insights.risers.slice(0, 3).map((r) => `
          <li>
            <span><a class="side-brand" href="${brandHref(r.slug)}">${esc(r.name)}</a></span>
            <strong class="delta delta--up">▲${formatNumber(r.delta)}</strong>
          </li>`).join('')}
      </ul>
      <button type="button" class="inline-link" data-open-data>이번 주 데이터 전체 보기 →</button>
    </section>
    <section class="side-card side-card--quiet">
      <p class="eyebrow">두음법칙</p>
      <p>‘리·로·녀’처럼 첫소리가 ㄹ·ㄴ인 브랜드는 ‘이·노·여’로 바꿔 이어도 인정해요. 게임 아래 스위치로 끄고 켤 수 있어요.</p>
      <button type="button" class="inline-link" data-open-info>규칙 전체 보기</button>
    </section>`;
}

function updateCollectionBadge() {
  const badge = document.getElementById('tab-collection-count');
  if (!badge || !engine) return;
  const summary = collectionSummary(collection, engine.count);
  if (summary.seen > 0) {
    badge.hidden = false;
    badge.textContent = `${summary.seen}`;
  } else {
    badge.hidden = true;
    badge.textContent = '';
  }
}

function mountController(autoStart = true) {
  if (gameCtrl) return gameCtrl;
  const root = document.getElementById('panel-game');
  gameCtrl = mountGame(root, engine, app, { autoStart });
  return gameCtrl;
}

// ---- tabs -----------------------------------------------------------------

function switchTab(tab, { updateHash = true } = {}) {
  if (!TABS.includes(tab)) tab = 'play';
  currentTab = tab;
  document.querySelectorAll('.mode-pill[data-tab]').forEach((btn) => {
    const on = btn.getAttribute('data-tab') === tab;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
  });
  const panels = {
    play: document.getElementById('panel-game'),
    daily: document.getElementById('panel-daily'),
    collection: document.getElementById('panel-collection'),
    chain: document.getElementById('panel-chain'),
    data: document.getElementById('panel-data'),
  };
  for (const [key, el] of Object.entries(panels)) {
    if (el) el.hidden = key !== tab;
  }
  const homeExtras = document.getElementById('home-extras');
  if (homeExtras) homeExtras.hidden = tab !== 'play';

  if (tab === 'play') {
    if (dailyCtrl) dailyCtrl.setActive(false);
    if (gameCtrl) gameCtrl.setActive(true);
  } else if (tab === 'daily') {
    if (gameCtrl) gameCtrl.setActive(false);
    if (!dailyCtrl) {
      dailyCtrl = mountGame(panels.daily, engine, app, { autoStart: false, idPrefix: 'daily-' });
      dailyCtrl.openDaily();
    }
    dailyCtrl.setActive(true);
  } else if (tab === 'collection') {
    if (gameCtrl) gameCtrl.setActive(false);
    if (dailyCtrl) dailyCtrl.setActive(false);
    if (collectionView) collectionView.render();
  } else if (tab === 'chain') {
    if (gameCtrl) gameCtrl.setActive(false);
    if (dailyCtrl) dailyCtrl.setActive(false);
    if (!chainView && panels.chain) {
      chainView = createChainCalcView(panels.chain, engine, app, () => app.getCalcGraph());
    }
    if (chainView) {
      if (pendingChainBrand) {
        chainView.render();
        chainView.openFromQuery(pendingChainBrand);
      } else {
        chainView.open(null);
      }
      pendingChainBrand = null;
    }
  } else if (tab === 'data') {
    if (gameCtrl) gameCtrl.setActive(false);
    if (dailyCtrl) dailyCtrl.setActive(false);
    if (insightsView) insightsView.render();
  }

  updateCollectionBadge();
  if (updateHash) {
    try {
      const url = new URL(location.href);
      if (tab !== 'chain') url.searchParams.delete('chain');
      const search = url.searchParams.toString();
      const base = `${url.pathname}${search ? `?${search}` : ''}`;
      if (tab === 'play') {
        history.replaceState(null, '', base);
      } else {
        history.replaceState(null, '', `${base}#${tab}`);
      }
    } catch {
      // history API unavailable — tabs still work
    }
  }
  window.scrollTo(0, 0);
}

function updateActiveController() {
  const visible = !document.hidden;
  if (gameCtrl) gameCtrl.setActive(visible && currentTab === 'play');
  if (dailyCtrl) dailyCtrl.setActive(visible && currentTab === 'daily');
}

// ---- info modal -----------------------------------------------------------

function infoModalHTML() {
  const s = dataset.stats;
  const minScore = s.minScore != null ? s.minScore : 30;
  return `
    <div class="modal-backdrop" data-close-modal>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="info-title" tabindex="-1">
        <div class="modal__head">
          <div>
            <p class="eyebrow">데이터 &amp; 규칙</p>
            <h2 id="info-title">브랜드 말잇기는 이렇게 동작해요</h2>
          </div>
          <button type="button" class="modal__close" data-close-modal aria-label="닫기">${icon('close', 20)}</button>
        </div>
        <div class="modal__body">
          <p class="info-guide-link"><a class="inline-link" href="/guide">예시 카드·점수 공식·활용법을 그림처럼 정리한 <b>플레이 방법 페이지</b> 보기 →</a></p>
          <section class="info-section">
            <h3>삼지선다 끝말잇기 <span class="info-tag">진짜 1개 vs 짝퉁 2개</span></h3>
            <ul class="info-list">
              <li>앞 브랜드의 마지막 글자로 시작하는 <b>진짜 GenRank 브랜드 1개</b>와, 그럴듯한 <b>짝퉁 오타 2개</b>가 나옵니다. 15초 안에 진짜를 탭하면 이어집니다. (예: 다이소 / 다잇소 / 다없소)</li>
              <li>진짜를 고르면 <b>기본 10 + 카테고리 순위 보너스(1~3위 20 · 4~10위 12 · 11~30위 6 · 그 외 3) + 콤보×5(최대 50) + 시간 보너스(10·5)</b> 점수가 쌓이고 콤보가 오릅니다.</li>
              <li>짝퉁을 고르면 <b>하트 -1 · 콤보 초기화</b>, 진짜 브랜드(카테고리·순위·GenRank 링크)가 공개되고 그 끝 글자로 이어서 계속합니다. 15초가 지나도 하트 -1. 하트 3개가 모두 닳으면 게임 종료!</li>
              <li><b>한방 보너스</b>: 고른 진짜 브랜드의 끝 글자로 이을 브랜드가 이번 주 데이터에 없으면 <b>+100점</b>을 더하고, 새 인기 브랜드로 자동 점프해 게임을 이어 갑니다.</li>
              <li>진짜 브랜드는 GenRank 주간 점수가 높고 이름이 짧은 유명 브랜드가 먼저 나오도록 가중치를 둡니다. 짝퉁은 유명 브랜드 ${formatNumber(CURATED_COUNT)}개의 수제 짝퉁 사전과, 나머지 브랜드를 위한 한글 자모 변형 규칙(된소리·거센소리·모음·받침)으로 만듭니다. 실제 GenRank 브랜드와 겹치는 짝퉁은 나오지 않습니다.</li>
              <li>두음법칙(리→이, 로→노, 녀→여 …)은 게임 아래 스위치로 켜고 끌 수 있고 기본값은 켜짐입니다.</li>
            </ul>
          </section>
          <section class="info-section">
            <h3>새 기능 <span class="info-tag">오늘의 5문제 · 최장 체인 계산기 · 내 도감 · 이번 주 데이터</span></h3>
            <ul class="info-list">
              <li><b>첫 화면 리텐션 카드</b>: <b>연속 도전일</b>, <b>내 도감 수집률(N/1,320)</b>, <b>다음 오늘의 문제까지 남은 시간</b>, <b>오늘의 날짜·테마</b>(매일 바뀌는 시드 기반 추천 카테고리·브랜드)가 첫 화면에 바로 보입니다. 아래 두 미니 카드로 <b>최장 체인 계산기</b>와 <b>그래프 발견 리포트 5종</b>으로 바로 갈 수 있어요.</li>
              <li><b>내 브랜드 최장 체인 계산기</b>: 브랜드 1개를 검색해 고르면 그 브랜드에서 출발하는 <b>가장 긴 끝말잇기 경로</b>(최대 8개 카드 + 전체 길이), 끝나는 <b>블랙홀 글자</b>, <b>도달 가능한 브랜드 수</b>, 전체에서 <b>상위 N%</b>를 즉시 계산해요. <code>/?chain=브랜드</code> 링크나 공유 문구로 친구에게 바로 보낼 수 있고, 결과가 0건이면 인기 브랜드 추천과 초기화 버튼이 나와요.</li>
              <li><b>오늘의 5문제</b>: KST 날짜로 정해지는 5문제 데일리 스프린트. 하루 한 번 풀면 <b>연속 도전 일수</b>가 쌓이고, 결과를 <code>🟩🟥</code> 이모지 그리드로 공유할 수 있어요. 다음 날 자정(KST)까지 남은 시간이 카운트다운으로 보입니다.</li>
              <li><b>내 브랜드 도감</b>: 플레이하며 만난 진짜 브랜드를 이 기기(localStorage)에 기록합니다. 맞히면 마스터, 틀리면 속음, 끝 글자로 이을 브랜드가 없으면 한방으로 모아요. 카드를 누르면 브랜드별 도감 페이지(<code>/b/브랜드</code>)로 이동합니다.</li>
              <li><b>이번 주 데이터</b>: 이번 주 스냅샷에서 계산한 순위 상승 TOP 5, 가장 많이 끝나는/시작하는 글자 허브, 카테고리 분포를 보여 주고, 1,320개 브랜드를 바로 검색할 수 있어요.</li>
              <li><b>이번 주 발견 리포트</b>: 1,320개 브랜드를 ‘끝 글자 → 첫 글자’ 그래프로 놓고 계산한 발견 5가지 — 최장 체인(현재 스냅샷 기준 최대 100개 이상), 블랙홀 글자, 도달 불가 브랜드, 카테고리별 한방 비율, 점수 상위 10% vs 나머지 90% 비교를 숫자와 링크로 보여 줘요.</li>
              <li><b>친구 도전장</b>: 결과 화면의 <b>친구에게 같은 문제 보내기</b>가 <code>/?challenge=시드&amp;target=점수</code> 링크를 복사합니다. 친구가 열면 같은 5문제(날짜 시드는 오늘의 5문제와 동일)를 풀고 목표 점수와 비교해 <b>승리·무승부·재도전</b>을 확인하며, 내 점수로 도전장을 다시 보낼 수 있어요. 서버·로그인 없이 URL만으로 동작합니다.</li>
              <li><b>결과 화면 퍼널</b>: 한 판이 끝나면 ① <b>친구 도전장 보내기(내 점수)</b> 또는 <b>이 체인 공유하기</b>가 가장 눈에 띄는 기본 행동이고, ② 오답이 있으면 <b>틀린 문제 다시 풀기</b>, 없으면 <b>방금 본 브랜드로 체인 계산</b>, ③ 오늘 발견한 브랜드의 <b>GenRank에서 보기</b>·<b>발견 리포트 전체 보기</b> 링크로 이어집니다.</li>
              <li><b>결과 화면</b>: 한 판이 끝나면 <b>틀린 문제 다시 풀기</b>, <b>약한 카테고리 집중 도전</b>, <b>오늘의 5문제</b>로 바로 이어 갈 수 있고, 이번 판에 나온 브랜드로 발견한 실제 데이터(최고 상승·한방·최다 카테고리·이어 치기 후보)를 숫자와 링크로 확인할 수 있어요.</li>
            </ul>
          </section>
          <section class="info-section">
            <h3>이번 주 스냅샷 <span class="info-tag">${esc(dataset.weekLabel)}</span></h3>
            <p>GenRank.com API v2에서 <code>language=ko</code> · <code>weekStart=${esc(dataset.weekStart)}</code> 기준으로 28개 카테고리의 주간 상위 100위와 카테고리 리더를 모았습니다. 소비재·서비스·소프트웨어·조직·식당 카테고리만 남기고, 주간 점수 ${esc(minScore)}점 이상인 순수 한글 이름 ${formatNumber(dataset.count)}개를 게임 데이터로 정리했습니다.</p>
            <ul class="info-stats">
              <li><strong>${formatNumber(dataset.count)}</strong><span>게임 브랜드</span></li>
              <li><strong>${s.chainablePct}%</strong><span>이어지는 브랜드</span></li>
              <li><strong>${formatNumber(s.deadEnds)}</strong><span>한방 브랜드</span></li>
              <li><strong>${formatNumber(CURATED_COUNT)}</strong><span>짝퉁 사전</span></li>
            </ul>
            <p>스냅샷은 매주 월요일 09:00 KST에 GitHub Actions가 다시 받아 갱신합니다. GenRank API 키는 GitHub 저장소 Secrets(<code>GENRANK_API_KEY</code>)에만 저장되고, 브라우저에는 브랜드 이름·순위 같은 공개 데이터만 내려갑니다.</p>
          </section>
          <section class="info-section">
            <h3>출처 · AI 도구 사용 범위 · 대회</h3>
            <p>브랜드 이름·카테고리·순위·점수는 <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> 주간 인덱스에서 가져왔습니다. 모든 브랜드 카드는 GenRank.com의 실제 브랜드 페이지로 연결됩니다.</p>
            <p><b>AI 도구 사용 범위</b>: 코드 작성·리팩터링·테스트·문서 초안에 AI 코딩 어시스턴트의 도움을 받았고, 게임 규칙·점수·UX·짝퉁 사전 ${formatNumber(CURATED_COUNT)}개의 큐레이션과 최종 검수는 사람이 직접 했습니다. 데모 영상 내레이션은 AI TTS로 합성했습니다.</p>
            <p>GenRank.com Dev Contest 2027 출품작 · 마감 2027-01-11 23:59 KST · 결과 발표 2027-01-19.</p>
            <p><a class="inline-link" href="${API_DOCS_URL}" target="_blank" rel="noopener noreferrer">GenRank API v2 문서 보기 <span aria-hidden="true">↗</span></a></p>
          </section>
        </div>
      </div>
    </div>`;
}

function openInfoModal() {
  if (modalOpen) return;
  const root = document.getElementById('modal-root');
  if (!root) return;
  lastFocusedBeforeModal = document.activeElement;
  root.innerHTML = infoModalHTML();
  modalOpen = true;
  document.body.classList.add('modal-open');
  if (gameCtrl) gameCtrl.setActive(false);
  if (dailyCtrl) dailyCtrl.setActive(false);
  const modal = root.querySelector('.modal');
  if (modal) modal.focus({ preventScroll: true });
}

function closeInfoModal() {
  if (!modalOpen) return;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  modalOpen = false;
  document.body.classList.remove('modal-open');
  updateActiveController();
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  }
  lastFocusedBeforeModal = null;
}

// ---- global listeners ------------------------------------------------------

document.addEventListener('click', (event) => {
  const tabBtn = event.target.closest('.mode-pill[data-tab]');
  if (tabBtn) {
    switchTab(tabBtn.getAttribute('data-tab'));
    return;
  }
  if (event.target.closest('[data-open-data]')) {
    switchTab('data');
    return;
  }
  if (event.target.closest('[data-open-chain]')) {
    app.openChainCalc(null);
    return;
  }
  if (event.target.closest('[data-open-info]')) {
    openInfoModal();
    return;
  }
  if (modalOpen && event.target.closest('[data-close-modal]')) {
    // Only close when the backdrop itself or the close button is clicked.
    if (event.target === event.target.closest('.modal-backdrop') || event.target.closest('.modal__close')) {
      closeInfoModal();
    }
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modalOpen) {
    closeInfoModal();
    return;
  }
  const tabBtn = event.target.closest && event.target.closest('.mode-pill[data-tab]');
  if (tabBtn && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault();
    const idx = TABS.indexOf(currentTab);
    const next = TABS[(idx + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    switchTab(next);
    const nextBtn = document.querySelector(`.mode-pill[data-tab="${next}"]`);
    if (nextBtn) nextBtn.focus();
  }
});

document.addEventListener('visibilitychange', updateActiveController);
window.addEventListener('hashchange', () => {
  if (!engine) return;
  const h = (location.hash || '').replace('#', '');
  if (['daily', 'collection', 'chain', 'data'].includes(h)) switchTab(h, { updateHash: false });
  else if (!h) switchTab('play', { updateHash: false });
});

// ---- boot -----------------------------------------------------------------

// 주간 변화 카드(public/data/weekly-diff.json)는 있으면 좋은 보조 정보 — 없다고 앱이 깨지면 안 된다.
async function loadWeeklyDiff() {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/weekly-diff.json`, { cache: 'no-cache' });
    if (!res.ok) return null;
    const data = await res.json();
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

async function boot() {
  renderBoot();
  try {
    const url = `${import.meta.env.BASE_URL}data/brands.json`;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    dataset = await res.json();
    // 빈 결과: 응답은 왔지만 브랜드가 0개면 게임을 만들 수 없으므로 전용 Empty State로 안내한다.
    const brands = Array.isArray(dataset?.brands) ? dataset.brands : [];
    if (brands.length === 0) {
      renderBootEmpty();
      return;
    }
    engine = createEngine(brands);
    insights = computeWeeklyInsights(dataset);
    weeklyDiff = await loadWeeklyDiff();
    app.snapshot = {
      weekStart: dataset.weekStart || '',
      weekLabel: dataset.weekLabel || '',
      sourceUrl: dataset.sourceUrl || GENRANK_URL,
    };
    loadLocalState();
    renderShell();
    challengeQuery = parseChallengeQuery(location.search);
    const chainQuery = parseChainQuery(location.search);
    if (challengeQuery) {
      mountController(false);
      updateActiveController();
      switchTab('play', { updateHash: false });
      gameCtrl.startChallenge(challengeQuery);
    } else if (chainQuery) {
      mountController(true);
      updateActiveController();
      pendingChainBrand = chainQuery;
      switchTab('chain', { updateHash: false });
    } else {
      mountController(true);
      updateActiveController();
      const hash = (location.hash || '').replace('#', '');
      if (['daily', 'collection', 'chain', 'data'].includes(hash)) switchTab(hash, { updateHash: false });
      else switchTab('play', { updateHash: false });
    }
    scheduleGraphReport();
  } catch (error) {
    renderBootError(error);
  }
}

function scheduleGraphReport() {
  const run = () => {
    try {
      app.getGraphReport();
    } catch {
      // report is optional for the game flow — it recomputes lazily on the data tab
    }
  };
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 2000 });
  else window.setTimeout(run, 80);
}

boot();
