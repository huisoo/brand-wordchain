import './styles.css';
import { createEngine, formatNumber } from './engine.js';
import { CURATED_COUNT } from './fakes.js';
import { esc, icon } from './ui/dom.js';
import { mountGame } from './ui/chain.js';

const appEl = document.getElementById('app');

const DUEUM_KEY = 'bw:dueum';
const GENRANK_URL = 'https://www.genrank.com/ko-kr';
const API_DOCS_URL = 'https://www.genrank.com/data/api';

let dataset = null;
let engine = null;
let dueumOn = readStoredBool(DUEUM_KEY, true);
let modalOpen = false;
let lastFocusedBeforeModal = null;
let gameCtrl = null;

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

function readBest(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const app = {
  get dueum() {
    return dueumOn;
  },
  setDueum(value) {
    dueumOn = Boolean(value);
    try {
      localStorage.setItem(DUEUM_KEY, dueumOn ? '1' : '0');
    } catch {
      // storage unavailable — keep in-memory value
    }
  },
  openInfo() {
    openInfoModal();
  },
  onRecord() {
    renderSide();
  },
};

function logoMark(size = 40) {
  return `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
    <rect x="6" y="6" width="31" height="31" rx="8" fill="#111111"/>
    <rect x="3" y="3" width="31" height="31" rx="8" fill="#FFE135" stroke="#111111" stroke-width="4"/>
    <text x="18.5" y="26.5" text-anchor="middle" font-family="'Black Han Sans', 'Pretendard Variable', sans-serif" font-size="21" font-weight="400" fill="#111111">말</text>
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
    <div class="boot">
      ${logoMark(52)}
      <p class="boot__title">데이터를 불러오지 못했어요</p>
      <p class="boot__msg">${esc(error?.message || '알 수 없는 오류')}</p>
      <button type="button" class="primary-btn" id="boot-retry">다시 시도</button>
    </div>`;
  const retry = document.getElementById('boot-retry');
  if (retry) retry.addEventListener('click', () => boot());
}

function renderShell() {
  const weekLabel = dataset.weekLabel || '';
  const weekStart = dataset.weekStart || '';
  appEl.innerHTML = `
    <div class="page">
      <header class="site-header">
        <div class="lockup">
          ${logoMark(40)}
          <div class="lockup__text">
            <h1>브랜드 말잇기</h1>
            <a class="lockup__sub" href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">${esc(weekLabel)} · GenRank.com</a>
          </div>
        </div>
        <button type="button" class="info-btn" data-open-info>데이터 &amp; 규칙</button>
      </header>

      <main class="layout">
        <section class="game-col">
          <div class="mode-head" id="mode-head">
            <div class="mode-head__top">
              <span class="mode-head__badge">삼지선다 끝말잇기</span>
              <h2>다이소? 다잇소? 다없소?</h2>
            </div>
            <p>3개 중 진짜 GenRank 브랜드는 1개, 나머지 2개는 짝푸 오타! 15초 안에 진짜를 고르면 콤보가 쌓이고, 속으면 하트가 하나 줄어요. 하트 3개로 최대한 오래 이어 가세요.</p>
          </div>
          <div id="panel-game" class="mode-panel"></div>
        </section>
        <aside class="side-col" id="side-col" aria-label="이번 주 데이터"></aside>
      </main>

      <footer class="site-footer">
        <p class="site-footer__source">데이터 출처: <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(weekStart)} 주간)</p>
        <p class="site-footer__fine">브랜드 이름·카테고리·순위·점수는 GenRank.com 주간 인덱스 스냅샷(${esc(weekLabel)}) 기준입니다. 모든 브랜드 카드는 GenRank.com의 실제 페이지로 연결됩니다. · GenRank.com Dev Contest 2027 출품작</p>
      </footer>
    </div>
    <div id="modal-root"></div>
    <div id="toast-root" aria-live="polite"></div>`;

  renderSide();
}

function renderSide() {
  const el = document.getElementById('side-col');
  if (!el || !dataset) return;
  const s = dataset.stats;
  const chainBest = readBest('bw:chainBest');
  const bestRows = [];
  if (chainBest && chainBest.score) {
    const chained = chainBest.chained ?? chainBest.moves ?? 0;
    bestRows.push(`<li><span>끝말잇기 최고</span><strong>${formatNumber(chainBest.score)}점 <small>${esc(chained)}개${chainBest.maxCombo ? ` · ${esc(chainBest.maxCombo)}콤보` : ''}</small></strong></li>`);
  }
  el.innerHTML = `
    <section class="side-card">
      <p class="eyebrow">이번 주 GenRank 스냅샷</p>
      <div class="side-big"><strong>${formatNumber(dataset.count)}</strong><span>한국어 브랜드</span></div>
      <dl class="side-stats">
        <div><dt>이어지는 브랜드</dt><dd>${s.chainablePct}%</dd></div>
        <div><dt>한방 브랜드</dt><dd>${formatNumber(s.deadEnds)}</dd></div>
        <div><dt>짝푸 사전</dt><dd>${formatNumber(CURATED_COUNT)}</dd></div>
        <div><dt>고유 (첫·끝) 글자</dt><dd>${formatNumber(s.slots)}</dd></div>
      </dl>
      <p class="side-note">${esc(dataset.weekStart)} 주간 · ${esc(dataset.weekLabel)} · 매주 월요일 09:00 KST 자동 갱신</p>
      <a class="side-link" href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com에서 이번 주 랭킹 보기 <span aria-hidden="true">↗</span></a>
    </section>
    ${bestRows.length ? `
    <section class="side-card side-card--best">
      <p class="eyebrow">내 최고 기록</p>
      <ul class="best-list">${bestRows.join('')}</ul>
    </section>` : ''}
    <section class="side-card side-card--quiet">
      <p class="eyebrow">두음법칙</p>
      <p>‘리·로·녀’처럼 첫소리가 ㄹ·ㄴ인 브랜드는 ‘이·노·여’로 바꿔 이어도 인정해요. 게임 아래 스위치로 끌 수 있어요.</p>
      <button type="button" class="inline-link" data-open-info>규칙 전체 보기</button>
    </section>`;
}

function mountController() {
  if (gameCtrl) return gameCtrl;
  const root = document.getElementById('panel-game');
  gameCtrl = mountGame(root, engine, app);
  return gameCtrl;
}

function updateActiveController() {
  if (gameCtrl) gameCtrl.setActive(!document.hidden);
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
          <section class="info-section">
            <h3>삼지선다 끝말잇기 <span class="info-tag">진짜 1개 vs 짝푸 2개</span></h3>
            <ul class="info-list">
              <li>앞 브랜드의 마지막 글자로 시작하는 <b>진짜 GenRank 브랜드 1개</b>와, 그럴듯한 <b>짝푸 오타 2개</b>가 나옵니다. 15초 안에 진짜를 탭하면 이어집니다. (예: 다이소 / 다잇소 / 다없소)</li>
              <li>진짜를 고르면 <b>기본 10 + 카테고리 순위 보너스(1~3위 20 · 4~10위 12 · 11~30위 6 · 그 외 3) + 콤보×5(최대 50) + 시간 보너스(10·5)</b> 점수가 쌓이고 콤보가 오릅니다.</li>
              <li>짝푸를 고르면 <b>하트 -1 · 콤보 초기화</b>, 진짜 브랜드(카테고리·순위·GenRank 링크)가 공개되고 그 끝 글자로 이어서 계속합니다. 15초가 지나도 하트 -1. 하트 3개가 모두 닳으면 게임 종료!</li>
              <li><b>한방 보너스</b>: 고른 진짜 브랜드의 끝 글자로 이을 브랜드가 이번 주 데이터에 없으면 <b>+100점</b>을 더하고, 새 인기 브랜드로 자동 점프해 게임을 이어 갑니다.</li>
              <li>진짜 브랜드는 GenRank 주간 점수가 높고 이름이 짧은 유명 브랜드가 먼저 나오도록 가중치를 둡니다. 짝푸는 유명 브랜드 ${formatNumber(CURATED_COUNT)}개의 수제 짝푸 사전과, 나머지 브랜드를 위한 한글 자모 변형 규칙(된소리·거센소리·모음·받침)으로 만듭니다. 실제 GenRank 브랜드와 겹치는 짝푸는 나오지 않습니다.</li>
              <li>두음법칙(리→이, 로→노, 녀→여 …)은 게임 아래 스위치로 켜고 끌 수 있고 기본값은 켜짐입니다.</li>
            </ul>
          </section>
          <section class="info-section">
            <h3>이번 주 스냅샷 <span class="info-tag">${esc(dataset.weekLabel)}</span></h3>
            <p>GenRank.com API v2에서 <code>language=ko</code> · <code>weekStart=${esc(dataset.weekStart)}</code> 기준으로 28개 카테고리의 주간 상위 100위와 카테고리 리더를 모았습니다. 소비재·서비스·소프트웨어·조직·식당 카테고리만 남기고, 주간 점수 ${esc(minScore)}점 이상인 순수 한글 이름 ${formatNumber(dataset.count)}개를 게임 데이터로 정리했습니다.</p>
            <ul class="info-stats">
              <li><strong>${formatNumber(dataset.count)}</strong><span>게임 브랜드</span></li>
              <li><strong>${s.chainablePct}%</strong><span>이어지는 브랜드</span></li>
              <li><strong>${formatNumber(s.deadEnds)}</strong><span>한방 브랜드</span></li>
              <li><strong>${formatNumber(CURATED_COUNT)}</strong><span>짝푸 사전</span></li>
            </ul>
            <p>스냅샷은 매주 월요일 09:00 KST에 GitHub Actions가 다시 받아 갱신합니다. GenRank API 키는 GitHub 저장소 Secrets(<code>GENRANK_API_KEY</code>)에만 저장되고, 브라우저에는 브랜드 이름·순위 같은 공개 데이터만 내려갑니다.</p>
          </section>
          <section class="info-section">
            <h3>출처 &amp; 대회</h3>
            <p>브랜드 이름·카테고리·순위·점수는 <a href="${GENRANK_URL}" target="_blank" rel="noopener noreferrer">GenRank.com</a> 주간 인덱스에서 가져왔습니다. 모든 브랜드 카드는 GenRank.com의 실제 브랜드 페이지로 연결됩니다.</p>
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
  const modal = root.querySelector('.modal');
  if (modal) modal.focus({ preventScroll: true });
}

function closeInfoModal() {
  if (!modalOpen) return;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  modalOpen = false;
  document.body.classList.remove('modal-open');
  if (gameCtrl) gameCtrl.setActive(!document.hidden);
  if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
    lastFocusedBeforeModal.focus({ preventScroll: true });
  }
  lastFocusedBeforeModal = null;
}

// ---- global listeners ------------------------------------------------------

document.addEventListener('click', (event) => {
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
  }
});

document.addEventListener('visibilitychange', updateActiveController);

// ---- boot -----------------------------------------------------------------

async function boot() {
  renderBoot();
  try {
    const url = `${import.meta.env.BASE_URL}data/brands.json`;
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    dataset = await res.json();
    engine = createEngine(dataset.brands);
    renderShell();
    mountController();
    updateActiveController();
  } catch (error) {
    renderBootError(error);
  }
}

boot();
