import './styles.css';
import { createEngine, formatNumber, BRIDGE_ROUNDS } from './engine.js';
import { esc, icon } from './ui/dom.js';
import { mountChain } from './ui/chain.js';
import { mountBridge } from './ui/bridge.js';

const appEl = document.getElementById('app');

const DUEUM_KEY = 'bw:dueum';
const GENRANK_URL = 'https://www.genrank.com/ko-kr';
const API_DOCS_URL = 'https://www.genrank.com/data/api';

let dataset = null;
let engine = null;
let mode = location.hash === '#bridge' ? 'bridge' : 'chain';
let dueumOn = readStoredBool(DUEUM_KEY, true);
let modalOpen = false;
let lastFocusedBeforeModal = null;

const controllers = { chain: null, bridge: null };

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

function logoMark(size = 38) {
  return `<svg class="logo-mark" width="${size}" height="${size}" viewBox="0 0 38 38" aria-hidden="true">
    <rect x="1" y="1" width="36" height="36" rx="11" fill="#E84C3D"/>
    <rect x="7.5" y="10" width="13" height="18" rx="3.5" fill="#FAF8F4"/>
    <rect x="17.5" y="10" width="13" height="18" rx="3.5" fill="#18181B" stroke="#FAF8F4" stroke-width="1.6"/>
    <circle cx="24" cy="19" r="2.1" fill="#FAF8F4"/>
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

      <nav class="mode-tabs" role="tablist" aria-label="게임 모드">
        <button type="button" class="mode-tab" role="tab" id="tab-chain" data-mode="chain" aria-controls="panel-chain" aria-selected="false" tabindex="-1">
          <span class="mode-tab__dot" aria-hidden="true"></span>
          <span class="mode-tab__label">끝말잇기</span>
          <small>vs AI</small>
        </button>
        <button type="button" class="mode-tab" role="tab" id="tab-bridge" data-mode="bridge" aria-controls="panel-bridge" aria-selected="false" tabindex="-1">
          <span class="mode-tab__dot" aria-hidden="true"></span>
          <span class="mode-tab__label">중간말잇기</span>
          <small>5라운드</small>
        </button>
      </nav>

      <main class="layout">
        <section class="game-col">
          <div class="mode-head" id="mode-head"></div>
          <div id="panel-chain" class="mode-panel" role="tabpanel" aria-labelledby="tab-chain" hidden></div>
          <div id="panel-bridge" class="mode-panel" role="tabpanel" aria-labelledby="tab-bridge" hidden></div>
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
  const bridgeBest = readBest('bw:bridgeBest');
  const bestRows = [];
  if (chainBest) {
    bestRows.push(`<li><span>끝말잇기 최고</span><strong>${formatNumber(chainBest.score)}점 <small>${esc(chainBest.moves)}개</small></strong></li>`);
  }
  if (bridgeBest) {
    bestRows.push(`<li><span>중간말잇기 최고</span><strong>${formatNumber(bridgeBest.score)}점 <small>${esc(bridgeBest.correct)}/${BRIDGE_ROUNDS}</small></strong></li>`);
  }
  el.innerHTML = `
    <section class="side-card">
      <p class="eyebrow">이번 주 GenRank 스냅샷</p>
      <div class="side-big"><strong>${formatNumber(dataset.count)}</strong><span>한국어 브랜드</span></div>
      <dl class="side-stats">
        <div><dt>이어지는 브랜드</dt><dd>${s.chainablePct}%</dd></div>
        <div><dt>한방 브랜드</dt><dd>${formatNumber(s.deadEnds)}</dd></div>
        <div><dt>중간말잇기 퍼즐</dt><dd>${formatNumber(s.bridgePuzzles)}</dd></div>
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
      <p>‘리·로·녀’처럼 첫소리가 ㄹ·ㄴ인 브랜드는 ‘이·노·여’로 바꿔 이어도 인정해요. 끝말잇기에서는 설정에서 끌 수 있어요.</p>
      <button type="button" class="inline-link" data-open-info>규칙 전체 보기</button>
    </section>`;
}

function renderModeHead() {
  const el = document.getElementById('mode-head');
  if (!el) return;
  const heads = {
    chain: {
      badge: 'AI 대결',
      title: '브랜드 끝말잇기',
      desc: '앞 브랜드의 끝 글자로 시작하는 브랜드를 30초 안에 이어 보세요. AI가 이을 브랜드를 찾지 못하면 승리!',
    },
    bridge: {
      badge: '오늘의 5문제',
      title: '두 칸 중간말잇기',
      desc: '왼쪽 브랜드의 끝 글자로 시작해, 오른쪽 브랜드의 첫 글자로 끝나는 가운데 브랜드를 찾아보세요.',
    },
  };
  const h = heads[mode];
  el.innerHTML = `
    <div class="mode-head__top">
      <span class="mode-head__badge">${esc(h.badge)}</span>
      <h2>${esc(h.title)}</h2>
    </div>
    <p>${esc(h.desc)}</p>`;
}

function ensureController(key) {
  if (controllers[key]) return controllers[key];
  const root = document.getElementById(key === 'chain' ? 'panel-chain' : 'panel-bridge');
  controllers[key] = key === 'chain'
    ? mountChain(root, engine, app)
    : mountBridge(root, engine, app);
  return controllers[key];
}

function updateActiveControllers() {
  for (const key of ['chain', 'bridge']) {
    const ctrl = controllers[key];
    if (!ctrl) continue;
    ctrl.setActive(key === mode && !document.hidden);
  }
}

function switchMode(next, { updateHash = true } = {}) {
  if (next !== 'chain' && next !== 'bridge') next = 'chain';
  mode = next;
  document.querySelectorAll('.mode-tab').forEach((btn) => {
    const selected = btn.getAttribute('data-mode') === mode;
    btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    btn.tabIndex = selected ? 0 : -1;
  });
  const chainPanel = document.getElementById('panel-chain');
  const bridgePanel = document.getElementById('panel-bridge');
  if (chainPanel) chainPanel.hidden = mode !== 'chain';
  if (bridgePanel) bridgePanel.hidden = mode !== 'bridge';
  renderModeHead();
  ensureController(mode);
  updateActiveControllers();
  if (updateHash) {
    history.replaceState(null, '', `#${mode}`);
  }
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
            <h3>이번 주 스냅샷 <span class="info-tag">${esc(dataset.weekLabel)}</span></h3>
            <p>GenRank.com API v2에서 <code>language=ko</code> · <code>weekStart=${esc(dataset.weekStart)}</code> 기준으로 28개 카테고리의 주간 상위 100위와 카테고리 리더를 모았습니다. 소비재·서비스·소프트웨어·조직·식당 카테고리만 남기고, 주간 점수 ${esc(minScore)}점 이상인 순수 한글 이름 ${formatNumber(dataset.count)}개를 게임 데이터로 정리했습니다.</p>
            <ul class="info-stats">
              <li><strong>${formatNumber(dataset.count)}</strong><span>게임 브랜드</span></li>
              <li><strong>${s.chainablePct}%</strong><span>이어지는 브랜드</span></li>
              <li><strong>${formatNumber(s.deadEnds)}</strong><span>한방 브랜드</span></li>
              <li><strong>${formatNumber(s.bridgePuzzles)}</strong><span>중간말잇기 퍼즐</span></li>
            </ul>
            <p>스냅샷은 매주 월요일 09:00 KST에 GitHub Actions가 다시 받아 갱신합니다. GenRank API 키는 GitHub 저장소 Secrets(<code>GENRANK_API_KEY</code>)에만 저장되고, 브라우저에는 브랜드 이름·순위 같은 공개 데이터만 내려갑니다.</p>
          </section>
          <section class="info-section">
            <h3>끝말잇기 <span class="info-tag">vs AI</span></h3>
            <ul class="info-list">
              <li>앞 브랜드의 마지막 글자로 시작하는 GenRank 등록 브랜드를 30초 안에 입력하면 이어집니다. 시간은 이동할 때마다 30초로 다시 채워집니다.</li>
              <li>점수 = 기본 10 + 글자수 보너스(최대 30) + 인지도 보너스(5·12·20) + 콤보 보너스(콤보×5) + 시간 보너스(10·5).</li>
              <li>두음법칙(리→이, 로→노, 녀→여 …)은 설정에서 켜고 끌 수 있고, 기본값은 켜짐입니다.</li>
              <li>AI는 GenRank 주간 점수가 높은 브랜드를 우선 고르고, 플레이어가 바로 막히지 않는 수를 먼저 찾습니다. 그래도 이을 브랜드가 없으면 플레이어 승리!</li>
              <li><b>한방</b> 배지는 이번 주 데이터에 그 끝 글자로 시작하는 다른 브랜드가 없는 브랜드에 붙습니다. AI의 다음 수를 막는 결정타로 쓸 수 있어요.</li>
            </ul>
          </section>
          <section class="info-section">
            <h3>중간말잇기 <span class="info-tag">5라운드</span></h3>
            <ul class="info-list">
              <li>왼쪽 브랜드의 끝 글자로 시작하고, 오른쪽 브랜드의 첫 글자로 끝나는 가운데 브랜드를 맞히면 정답입니다. 조건만 맞으면 데이터에 있는 어떤 브랜드든 정답으로 인정합니다.</li>
              <li>매일 5문제가 새로 나오고, 라운드마다 30초가 주어집니다. 두음법칙은 항상 허용합니다.</li>
              <li>힌트는 3단계: ① 카테고리·GenRank 순위 ② 초성·글자수 ③ 정답 공개(이번 라운드 0점).</li>
              <li>점수 = 기본 100 + 남은 시간×2(최대 60) + 힌트 미사용 30(1개 사용 15) + 연속 정답 보너스(개당 20, 최대 60).</li>
            </ul>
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
  const modal = root.querySelector('.modal');
  if (modal) modal.focus({ preventScroll: true });
}

function closeInfoModal() {
  if (!modalOpen) return;
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
  modalOpen = false;
  document.body.classList.remove('modal-open');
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
    return;
  }
  const tab = event.target.closest('.mode-tab');
  if (tab) {
    switchMode(tab.getAttribute('data-mode'));
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && modalOpen) {
    closeInfoModal();
    return;
  }
  const tab = event.target.closest && event.target.closest('.mode-tab');
  if (tab && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault();
    switchMode(mode === 'chain' ? 'bridge' : 'chain');
    const nextTab = document.querySelector(`.mode-tab[data-mode="${mode}"]`);
    if (nextTab) nextTab.focus();
  }
});

window.addEventListener('hashchange', () => {
  const next = location.hash === '#bridge' ? 'bridge' : 'chain';
  if (next !== mode && dataset) switchMode(next, { updateHash: false });
});

document.addEventListener('visibilitychange', updateActiveControllers);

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
    switchMode(mode, { updateHash: false });
  } catch (error) {
    renderBootError(error);
  }
}

boot();
