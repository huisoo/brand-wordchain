// 끝말잇기 (vs AI) view controller.

import {
  TURN_SECONDS,
  MAX_HINTS,
  maskBrandName,
  createRng,
  formatNumber,
} from '../engine.js';
import {
  esc,
  metaHTML,
  copyToClipboard,
  toast,
  roParticle,
  linkAttrs,
} from './dom.js';

const BEST_KEY = 'bw:chainBest';
const AI_DELAY_MS = 620;

export function mountChain(root, engine, app) {
  let state = null;
  let timerHandle = null;
  let active = true;
  let pendingAi = null;

  function readBest() {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeBest(value) {
    try {
      localStorage.setItem(BEST_KEY, JSON.stringify(value));
    } catch {
      // storage can be unavailable in private mode — the game still works
    }
  }

  function currentBrand() {
    return state.chain[state.chain.length - 1].brand;
  }

  function targetSyllable() {
    const name = currentBrand().name;
    return name[name.length - 1];
  }

  // ---- lifecycle ---------------------------------------------------------

  function newGame() {
    clearPendingAi();
    stopTimer();
    const rng = createRng(`${Date.now()}-${Math.random()}`);
    const start = engine.pickStartBrand({ rng, dueum: app.dueum });
    state = {
      status: 'playing',
      chain: [{ brand: start, by: 'start', points: 0 }],
      used: new Set([start.name]),
      score: 0,
      combo: 0,
      maxCombo: 0,
      moves: 0,
      remaining: TURN_SECONDS,
      deadline: 0,
      aiThinking: false,
      hints: [],
      hintsVisible: false,
      revealedHints: new Set(),
      feedback: null,
      inputValue: '',
      result: null,
      isRecord: false,
      best: readBest(),
      lastPoints: null,
    };
    render();
    if (active) startTimer();
  }

  function clearPendingAi() {
    if (pendingAi) {
      clearTimeout(pendingAi);
      pendingAi = null;
    }
  }

  // ---- timer -------------------------------------------------------------

  function startTimer() {
    stopTimer();
    if (!state || state.status !== 'playing' || state.aiThinking) return;
    state.deadline = Date.now() + state.remaining * 1000;
    timerHandle = window.setInterval(tick, 100);
    syncTimerView();
  }

  function stopTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function pauseTimer() {
    if (!state || state.status !== 'playing' || state.aiThinking) {
      stopTimer();
      return;
    }
    if (timerHandle) {
      state.remaining = Math.max(0, (state.deadline - Date.now()) / 1000);
      stopTimer();
    }
  }

  function tick() {
    if (!state || state.status !== 'playing' || state.aiThinking) return;
    state.remaining = Math.max(0, (state.deadline - Date.now()) / 1000);
    syncTimerView();
    if (state.remaining <= 0) finish('timeout');
  }

  function syncTimerView() {
    if (!state) return;
    const secs = Math.max(0, Math.ceil(state.remaining));
    const timeEl = root.querySelector('#chain-time');
    if (timeEl) timeEl.innerHTML = `${secs}<small>초</small>`;
    const fill = root.querySelector('#chain-timer-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (state.remaining / TURN_SECONDS) * 100))}%`;
    const hud = root.querySelector('.hud');
    if (hud) hud.classList.toggle('is-urgent', state.status === 'playing' && state.remaining <= 10);
  }

  // ---- game flow ---------------------------------------------------------

  function finish(reason) {
    stopTimer();
    clearPendingAi();
    if (!state || state.status !== 'playing') return;
    state.status = 'over';
    state.aiThinking = false;
    state.result = reason;
    state.remaining = Math.max(0, state.remaining);
    state.feedback = null;
    state.hints = [];
    state.hintsVisible = false;

    const best = readBest();
    const isRecord = state.score > 0 && (!best || state.score > (best.score || 0));
    if (isRecord) {
      writeBest({
        score: state.score,
        moves: state.moves,
        combo: state.maxCombo,
        at: new Date().toISOString(),
      });
      state.best = readBest();
      if (typeof app.onRecord === 'function') app.onRecord();
    }
    state.isRecord = isRecord;
    render();
  }

  function submitCurrent() {
    if (!state || state.status !== 'playing' || state.aiThinking) return;
    const prev = currentBrand();
    const lastSyl = prev.name[prev.name.length - 1];
    const res = engine.isValidMove(state.inputValue, lastSyl, {
      used: state.used,
      dueum: app.dueum,
    });
    if (!res.ok) {
      state.feedback = { tone: 'error', text: res.message };
      render({ focus: true, shake: true });
      return;
    }

    const brand = res.brand;
    const remainingSec = Math.max(0, state.remaining);
    state.combo += 1;
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.moves += 1;
    const pts = engine.scoreChainMove({ brand, combo: state.combo, remainingSec });
    state.score += pts.total;
    state.lastPoints = pts;
    state.used.add(brand.name);
    state.chain.push({ brand, by: 'player', points: pts.total });
    state.inputValue = '';
    state.feedback = { tone: 'ok', text: `+${pts.total}점 · ${state.combo}콤보` };
    state.hints = [];
    state.hintsVisible = false;
    state.revealedHints = new Set();
    state.aiThinking = true;
    stopTimer();
    render();

    const playerLast = brand.name[brand.name.length - 1];
    pendingAi = window.setTimeout(() => {
      pendingAi = null;
      if (!state || state.status !== 'playing' || !state.aiThinking) return;
      const aiBrand = engine.aiPick(playerLast, {
        used: new Set(state.used),
        dueum: app.dueum,
        rng: Math.random,
      });
      if (!aiBrand) {
        // Player played a 한방 brand — the AI has no reply.
        state.aiThinking = false;
        state.remaining = Math.max(0, state.remaining);
        finish('win');
        return;
      }
      state.used.add(aiBrand.name);
      state.chain.push({ brand: aiBrand, by: 'ai', points: 0 });
      state.aiThinking = false;
      state.remaining = TURN_SECONDS;

      const nextLast = aiBrand.name[aiBrand.name.length - 1];
      const options = engine.candidatesFor(nextLast, { used: state.used, dueum: app.dueum });
      if (options.length === 0) {
        finish('stuck');
        return;
      }
      state.feedback = null;
      render({ focus: active });
      if (active) startTimer();
    }, AI_DELAY_MS);
  }

  // ---- rendering ---------------------------------------------------------

  function chainStripHTML() {
    return state.chain.map((item, i) => {
      const b = item.brand;
      const isLatest = i === state.chain.length - 1;
      const who = item.by === 'player' ? '나' : item.by === 'ai' ? 'AI' : '시작';
      const dead = engine.isDeadEnd(b.name);
      const points = item.by === 'player' && item.points
        ? `<span class="chain-points">+${item.points}</span>`
        : '';
      return `
        <li class="chain-item chain-item--${item.by} ${isLatest ? 'is-latest' : ''}">
          <div class="chain-rail"><span class="chain-avatar">${who}</span></div>
          <div class="chain-card">
            <div class="chain-card__top">
              <a class="chain-name" ${linkAttrs(b.url)} title="GenRank.com에서 보기">${esc(b.name)}<span class="chain-name__go" aria-hidden="true">↗</span></a>
              ${points}
            </div>
            <div class="chain-card__meta">${metaHTML(b, { deadEnd: dead })}</div>
          </div>
        </li>`;
    }).join('');
  }

  function hintsHTML() {
    const visible = state.hintsVisible && state.hints.length > 0;
    const revealed = state.revealedHints.size;
    const label = state.hints.length === 0
      ? '힌트 보기'
      : visible
        ? `힌트 ${revealed}/${state.hints.length}`
        : '힌트 다시 보기';
    const chips = visible
      ? state.hints.map((h, i) => {
        const rev = state.revealedHints.has(i);
        return `
          <button type="button" class="hint-chip ${rev ? 'is-revealed' : ''}" data-action="hint-chip" data-index="${i}" title="${rev ? '입력창에 넣기' : '눌러서 정답 확인'}">
            <span class="hint-chip__mask">${rev ? esc(h.name) : esc(maskBrandName(h.name))}</span>
            <span class="hint-chip__meta">${rev ? '입력됨' : `${h.name.length}글자`}</span>
          </button>`;
      }).join('')
      : '';
    return `
      <div class="hint-row">
        <button type="button" class="ghost-chip" data-action="hint" ${state.aiThinking ? 'disabled' : ''}>${esc(label)}</button>
        <div class="hint-chips">${chips}</div>
      </div>`;
  }

  function playAreaHTML() {
    const target = targetSyllable();
    const fb = state.feedback;
    const disabled = state.aiThinking ? 'disabled' : '';
    return `
      <div class="play-area">
        <div class="chain-prompt">
          <div class="syllable-tile" aria-hidden="true">${esc(target)}</div>
          <div class="prompt-copy">
            <p class="eyebrow">${state.aiThinking ? 'AI 차례' : '이어야 할 시작 글자'}</p>
            <p class="prompt-q"><strong>‘${esc(target)}’</strong>${roParticle(target)} 시작하는 브랜드?</p>
          </div>
        </div>
        <form class="answer-form" id="chain-form" autocomplete="off" novalidate>
          <div class="answer-field">
            <input id="chain-input" class="answer-input" type="text" inputmode="text" enterkeyhint="done"
              placeholder="${esc(target)}${roParticle(target)} 시작하는 브랜드"
              maxlength="12" aria-label="브랜드 이름" autocomplete="off" autocapitalize="off" spellcheck="false"
              value="${esc(state.inputValue)}" ${disabled} />
            <ul class="suggest" id="chain-suggest" hidden></ul>
          </div>
          <button class="primary-btn" type="submit" ${disabled}>${state.aiThinking ? 'AI 차례…' : '잇기'}</button>
        </form>
        <p class="feedback ${fb ? 'is-visible' : ''}" id="chain-feedback" role="status" aria-live="polite" data-tone="${fb ? fb.tone : ''}">${esc(fb ? fb.text : '')}</p>
        ${hintsHTML()}
        <div class="game-options">
          <label class="switch">
            <input type="checkbox" id="chain-dueum" ${app.dueum ? 'checked' : ''} />
            <span class="switch__track" aria-hidden="true"></span>
            <span class="switch__label">두음법칙 <em>리→이 · 로→노</em></span>
          </label>
          <button type="button" class="text-btn" data-action="restart">새 게임</button>
        </div>
      </div>`;
  }

  function summaryHTML() {
    const win = state.result === 'win';
    const last = currentBrand();
    const lastSyl = last.name[last.name.length - 1];
    const badge = win ? '승리' : state.result === 'timeout' ? '시간 초과' : '막힘';
    const title = win ? 'AI를 이겼어요!' : state.result === 'timeout' ? '시간 초과!' : '이을 브랜드가 없어요';
    const desc = win
      ? `‘${esc(last.name)}’ 뒤로 AI가 이을 브랜드를 찾지 못했어요.`
      : state.result === 'timeout'
        ? '30초 안에 이을 브랜드를 찾지 못했어요.'
        : `‘${esc(last.name)}’의 끝 글자 ‘${esc(lastSyl)}’${roParticle(lastSyl)} 시작하는 브랜드가 이번 주 데이터에 없어요.`;
    const shareText = engine.shareChainText({
      result: win ? 'win' : 'lose',
      streak: state.moves,
      score: state.score,
      chainLength: state.moves,
    });
    return `
      <div class="summary ${win ? 'summary--win' : 'summary--miss'}">
        <div class="summary__top">
          <span class="result-badge ${win ? 'result-badge--win' : 'result-badge--miss'}">${badge}</span>
          ${state.isRecord ? '<span class="record-badge">새 최고 기록</span>' : ''}
        </div>
        <h2 class="summary__title">${title}</h2>
        <p class="summary__desc">${desc}</p>
        <div class="summary-stats">
          <div><span>점수</span><strong>${formatNumber(state.score)}</strong></div>
          <div><span>이은 브랜드</span><strong>${state.moves}<small>개</small></strong></div>
          <div><span>최고 콤보</span><strong>${state.maxCombo}<small>×</small></strong></div>
        </div>
        <div class="share-box">
          <code class="share-box__text" id="chain-share-text">${esc(shareText)}</code>
          <button type="button" class="primary-btn" data-action="copy-share">공유 문구 복사</button>
        </div>
        <div class="summary-actions">
          <button type="button" class="secondary-btn" data-action="restart">다시 도전</button>
        </div>
      </div>`;
  }

  function render({ focus = false, shake = false } = {}) {
    if (!state) return;
    const playing = state.status === 'playing';
    const target = targetSyllable();
    const html = `
      <div class="game-card chain-card ${shake ? 'is-shaking' : ''}">
        <div class="hud">
          <div class="stat"><span class="stat__label">점수</span><strong class="stat__value" id="chain-score">${formatNumber(state.score)}</strong></div>
          <div class="stat"><span class="stat__label">콤보</span><strong class="stat__value ${state.combo >= 2 ? 'is-hot' : ''}" id="chain-combo">${state.combo}<small>×</small></strong></div>
          <div class="stat"><span class="stat__label">이은 브랜드</span><strong class="stat__value" id="chain-moves">${state.moves}</strong></div>
          <div class="stat stat--timer"><span class="stat__label">남은 시간</span><strong class="stat__value" id="chain-time">${Math.max(0, Math.ceil(state.remaining))}<small>초</small></strong></div>
        </div>
        <div class="timer-bar" aria-hidden="true"><span class="timer-bar__fill" id="chain-timer-fill"></span></div>
        <ol class="chain-strip" id="chain-strip" aria-label="이어 온 브랜드">${chainStripHTML()}</ol>
        ${playing ? playAreaHTML() : summaryHTML()}
      </div>`;
    root.innerHTML = html;
    syncTimerView();
    const strip = root.querySelector('#chain-strip');
    if (strip) {
      strip.scrollTop = strip.scrollHeight;
      strip.classList.toggle('is-scrolled', strip.scrollTop > 4);
    }
    if (focus && playing) {
      const input = root.querySelector('#chain-input');
      if (input && !input.disabled) {
        input.focus({ preventScroll: true });
        const len = input.value.length;
        try { input.setSelectionRange(len, len); } catch { /* noop */ }
      }
    }
    if (shake) {
      const card = root.querySelector('.chain-card');
      if (card) {
        window.setTimeout(() => card.classList.remove('is-shaking'), 400);
      }
    }
    renderSuggestions();
    void target;
  }

  function renderSuggestions() {
    const ul = root.querySelector('#chain-suggest');
    if (!ul || !state || state.status !== 'playing' || state.aiThinking) return;
    const q = engine.normalize(state.inputValue);
    if (!q) {
      ul.hidden = true;
      ul.innerHTML = '';
      return;
    }
    const target = targetSyllable();
    const cands = engine.candidatesFor(target, { used: state.used, dueum: app.dueum });
    const matches = cands.filter((b) => b.name.startsWith(q) && b.name !== q).slice(0, 5);
    if (matches.length === 0) {
      ul.hidden = true;
      ul.innerHTML = '';
      return;
    }
    ul.innerHTML = matches.map((b) => `
      <li><button type="button" class="suggest-item" data-suggest="${esc(b.name)}">
        <strong>${esc(b.name)}</strong>
        <span>${esc(b.catName)} · #${b.rank}</span>
      </button></li>`).join('');
    ul.hidden = false;
  }

  // ---- events ------------------------------------------------------------

  function onClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl && root.contains(actionEl)) {
      const action = actionEl.getAttribute('data-action');
      if (action === 'hint') {
        if (!state || state.status !== 'playing' || state.aiThinking) return;
        if (state.hints.length === 0) {
          const target = targetSyllable();
          const hints = engine.hintsFor(target, { used: state.used, dueum: app.dueum, count: MAX_HINTS });
          if (hints.length === 0) {
            state.feedback = { tone: 'error', text: '지금은 이 글자로 이을 수 있는 브랜드가 없어요.' };
            render();
            return;
          }
          state.hints = hints;
          state.hintsVisible = true;
          state.revealedHints = new Set();
        } else {
          state.hintsVisible = !state.hintsVisible;
        }
        render({ focus: true });
        return;
      }
      if (action === 'hint-chip') {
        const idx = Number(actionEl.getAttribute('data-index'));
        if (!state || !state.hints[idx]) return;
        state.revealedHints.add(idx);
        state.inputValue = state.hints[idx].name;
        state.feedback = null;
        render({ focus: true });
        return;
      }
      if (action === 'restart') {
        newGame();
        return;
      }
      if (action === 'copy-share') {
        const text = root.querySelector('#chain-share-text')?.textContent || '';
        copyToClipboard(text).then((ok) => {
          toast(ok ? '공유 문구를 복사했어요.' : '복사하지 못했어요. 문구를 길게 눌러 복사해 주세요.');
        });
        return;
      }
    }
    const suggestEl = event.target.closest('[data-suggest]');
    if (suggestEl && root.contains(suggestEl)) {
      state.inputValue = suggestEl.getAttribute('data-suggest');
      submitCurrent();
    }
  }

  function onInput(event) {
    if (event.target && event.target.id === 'chain-input') {
      state.inputValue = event.target.value;
      const fb = root.querySelector('#chain-feedback');
      if (fb) {
        fb.textContent = '';
        fb.classList.remove('is-visible');
        fb.setAttribute('data-tone', '');
      }
      renderSuggestions();
    }
  }

  function onSubmit(event) {
    if (event.target && event.target.id === 'chain-form') {
      event.preventDefault();
      submitCurrent();
    }
  }

  function onChange(event) {
    if (event.target && event.target.id === 'chain-dueum' && state) {
      const checked = event.target.checked;
      if (!checked && state.status === 'playing') {
        const target = targetSyllable();
        const strictOptions = engine.candidatesFor(target, { used: state.used, dueum: false });
        if (strictOptions.length === 0) {
          app.setDueum(true);
          state.feedback = {
            tone: 'error',
            text: `‘${target}’에서는 두음법칙을 끄면 이을 브랜드가 없어요.`,
          };
          render();
          return;
        }
      }
      app.setDueum(checked);
      if (state.status === 'playing') {
        state.hints = [];
        state.hintsVisible = false;
        state.revealedHints = new Set();
        state.feedback = null;
      }
      render({ focus: state.status === 'playing' });
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') {
      const ul = root.querySelector('#chain-suggest');
      if (ul && !ul.hidden) {
        ul.hidden = true;
        event.stopPropagation();
      }
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('submit', onSubmit);
  root.addEventListener('change', onChange);
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('scroll', (event) => {
    const el = event.target;
    if (el && el.id === 'chain-strip') {
      el.classList.toggle('is-scrolled', el.scrollTop > 4);
    }
  }, true);

  // ---- external control --------------------------------------------------

  function setActive(next) {
    active = next;
    if (!state) return;
    if (active) {
      render();
      if (state.status === 'playing' && !state.aiThinking) startTimer();
    } else {
      pauseTimer();
    }
  }

  newGame();

  return { setActive, newGame, getState: () => state };
}
