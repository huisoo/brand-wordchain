// 브랜드 말잇기 — 삼지선다 끝말잇기 view controller.
// Modes: 무한 도전 (infinite) · 오늘의 5문제 (daily) · 집중 도전 (drill: 틀린 브랜드 / 약한 카테고리).

import {
  TURN_SECONDS,
  MAX_HEARTS,
  createSession,
  formatNumber,
} from '../engine.js';
import {
  esc,
  metaHTML,
  brandCardHTML,
  brandLookupHTML,
  shareOrCopy,
  toast,
  roParticle,
  eunNeun,
  eulReul,
  linkAttrs,
} from './dom.js';
import { deriveRunInsights, pickCategoryBrands } from '../insights.js';
import {
  DAILY_COUNT,
  createEmptyDailyRecord,
  dailyEmojiPattern,
  dailyQuizQueue,
  dailySeed,
  dailyShareText,
  formatCountdown,
  isDailyDone,
  kstDateKey,
  msUntilNextKstMidnight,
  pickDailyTheme,
} from '../daily.js';
import {
  BRIDGE_EVERY,
  BRIDGE_PRACTICE_BADGE,
  BRIDGE_PRACTICE_SKIP_LABEL,
  BRIDGE_PRACTICE_START_LABEL,
  BRIDGE_STEP_BADGE,
  bridgeResultLine,
  bridgeTally,
  createPracticeState,
  finishPractice,
  practiceBridgePuzzle,
  practicePick,
  shouldShowPractice,
} from '../bridge.js';
import { brandHref } from './collection.js';
import {
  CHALLENGE_COUNT,
  buildChallengeUrl,
  challengeBannerText,
  challengeOutcome,
  challengeQuizQueue,
  challengeSessionSeed,
  defaultChallengeSeed,
  outcomeLabel,
} from '../challenge.js';

const BEST_KEY = 'bw:chainBest';
const ADVANCE_CORRECT_MS = 900;
const ADVANCE_DEADEND_MS = 1500;

export function mountGame(root, engine, app, { autoStart = true, idPrefix = '' } = {}) {
  const pid = (name) => `${idPrefix}${name}`;
  let session = null;
  let currentMode = 'infinite'; // 'infinite' | 'daily' | 'drill' | 'challenge'
  let challengeMeta = null; // { seed, target, name } when currentMode === 'challenge'
  let drillMeta = null; // { kind, title, category, names }
  let dailyDate = null;
  let dailyDoneVisible = false;
  let dailyDoneRecord = null;
  let dailyRecordResult = null;
  let timerHandle = null;
  let countdownHandle = null;
  let pendingAdvance = null;
  let active = true;
  let remaining = TURN_SECONDS;
  let deadline = 0;
  let best = null;
  let isRecord = false;
  let practice = null; // v7 연습 카드 (연습 · 하트 보호 · 타이머 OFF)
  let practiceDone = false;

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

  // ---- lifecycle ---------------------------------------------------------

  function newGame() {
    clearPendingAdvance();
    stopTimer();
    stopCountdown();
    currentMode = 'infinite';
    challengeMeta = null;
    if (typeof app.onChallengeActive === 'function') app.onChallengeActive(false);
    drillMeta = null;
    dailyDate = null;
    dailyDoneVisible = false;
    dailyDoneRecord = null;
    practice = null;
    practiceDone = false;
    const seed = `${Date.now()}-${Math.random()}`;
    session = createSession(engine, {
      seed,
      dueum: app.dueum,
      maxHearts: MAX_HEARTS,
      turnSeconds: TURN_SECONDS,
      bridgeEvery: BRIDGE_EVERY, // v7: 5연속마다 다리 잇기 보너스
    });
    remaining = TURN_SECONDS;
    best = readBest();
    isRecord = false;
    render();
    if (active) startTimer();
  }

  function startDaily(dateKey = kstDateKey()) {
    clearPendingAdvance();
    stopTimer();
    stopCountdown();
    currentMode = 'daily';
    drillMeta = null;
    dailyDate = dateKey;
    dailyDoneVisible = false;
    dailyDoneRecord = null;
    dailyRecordResult = null;
    practice = null;
    practiceDone = false;
    // v7 한 흐름: 1~3번 끝말잇기 워밍업 + 4~5번 다리 잇기 실전 (연습 카드는 3번 직후 UI가 삽입)
    const queue = dailyQuizQueue(engine, dailyDate, { dueum: app.dueum });
    session = createSession(engine, {
      seed: dailySeed(dailyDate),
      dueum: app.dueum,
      maxHearts: MAX_HEARTS,
      turnSeconds: TURN_SECONDS,
      mode: 'daily',
      queue,
    });
    remaining = TURN_SECONDS;
    best = readBest();
    isRecord = false;
    render();
    if (active) startTimer();
  }

  function startDrill(names, meta = {}) {
    clearPendingAdvance();
    stopTimer();
    stopCountdown();
    const valid = (Array.isArray(names) ? names : [])
      .map((n) => (typeof n === 'string' ? n : n?.name))
      .filter((n) => n && engine.getBrand(n));
    if (valid.length === 0) {
      newGame();
      return;
    }
    const unique = [...new Set(valid)].slice(0, 8);
    currentMode = 'drill';
    drillMeta = { ...meta, names: unique };
    dailyDate = null;
    dailyDoneVisible = false;
    dailyDoneRecord = null;
    dailyRecordResult = null;
    practice = null;
    practiceDone = false;
    session = createSession(engine, {
      seed: `drill-${Date.now()}-${Math.random()}`,
      dueum: app.dueum,
      maxHearts: MAX_HEARTS,
      turnSeconds: TURN_SECONDS,
      mode: 'drill',
      queue: unique,
    });
    remaining = TURN_SECONDS;
    best = readBest();
    isRecord = false;
    render();
    if (active) startTimer();
  }

  function startChallenge(meta) {
    if (!meta || !meta.seed) return;
    // v7: 같은 시드 = 같은 5문제 (1~3번 끝말잇기 + 4~5번 다리 잇기)
    const queue = challengeQuizQueue(engine, meta.seed, { dueum: app.dueum });
    if (!queue.length) {
      newGame();
      return;
    }
    clearPendingAdvance();
    stopTimer();
    stopCountdown();
    currentMode = 'challenge';
    challengeMeta = {
      seed: meta.seed,
      target: meta.target != null && Number.isFinite(Number(meta.target)) ? Number(meta.target) : null,
      name: meta.name || null,
    };
    drillMeta = null;
    dailyDate = null;
    dailyDoneVisible = false;
    dailyDoneRecord = null;
    dailyRecordResult = null;
    practice = null;
    practiceDone = false;
    session = createSession(engine, {
      seed: challengeSessionSeed(challengeMeta.seed),
      dueum: app.dueum,
      maxHearts: MAX_HEARTS,
      turnSeconds: TURN_SECONDS,
      mode: 'challenge',
      queue,
    });
    remaining = TURN_SECONDS;
    best = readBest();
    isRecord = false;
    if (typeof app.onChallengeActive === 'function') app.onChallengeActive(true);
    render();
    if (active) startTimer();
  }

  function exitChallenge() {
    challengeMeta = null;
    if (typeof app.exitChallenge === 'function') app.exitChallenge();
    else newGame();
  }

  /** Called when the 오늘의 5문제 tab opens. Shows today's completed card if already done. */
  function openDaily(dateKey = kstDateKey()) {
    const record = typeof app.getDailyRecord === 'function' ? app.getDailyRecord() : createEmptyDailyRecord();
    if (isDailyDone(record, dateKey)) {
      clearPendingAdvance();
      stopTimer();
      stopCountdown();
      currentMode = 'daily';
      dailyDate = dateKey;
      session = null;
      practice = null;
      practiceDone = false;
      dailyDoneVisible = true;
      dailyDoneRecord = record;
      renderDailyDone(record);
      if (active) startCountdownTicker();
      return;
    }
    startDaily(dateKey);
  }

  function clearPendingAdvance() {
    if (pendingAdvance) {
      clearTimeout(pendingAdvance);
      pendingAdvance = null;
    }
  }

  // ---- timer -------------------------------------------------------------

  function startTimer() {
    stopTimer();
    if (!session) return;
    if (practice && practice.active) return; // v7: 연습 카드는 타이머 OFF
    const st = session.state;
    if (st.status !== 'playing' || st.phase !== 'choosing') return;
    deadline = Date.now() + remaining * 1000;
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
    if (!session) {
      stopTimer();
      return;
    }
    if (timerHandle) {
      remaining = Math.max(0, (deadline - Date.now()) / 1000);
      stopTimer();
    }
  }

  function tick() {
    if (!session) return;
    if (practice && practice.active) return;
    const st = session.state;
    if (st.status !== 'playing' || st.phase !== 'choosing') return;
    remaining = Math.max(0, (deadline - Date.now()) / 1000);
    syncTimerView();
    if (remaining <= 0) handleTimeout();
  }

  function syncTimerView() {
    if (!session) return;
    const timeEl = root.querySelector(`#${pid('game-time')}`);
    const fill = root.querySelector(`#${pid('game-timer-fill')}`);
    const hud = root.querySelector('.hud');
    if (practice && practice.active) {
      if (timeEl) timeEl.innerHTML = 'OFF';
      if (fill) fill.style.width = '0%';
      if (hud) hud.classList.remove('is-urgent');
      return;
    }
    const secs = Math.max(0, Math.ceil(remaining));
    if (timeEl) timeEl.innerHTML = `${secs}<small>초</small>`;
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (remaining / TURN_SECONDS) * 100))}%`;
    if (hud) hud.classList.toggle('is-urgent', session.state.phase === 'choosing' && remaining <= 5);
  }

  // ---- daily countdown ---------------------------------------------------

  function stopCountdown() {
    if (countdownHandle) {
      clearInterval(countdownHandle);
      countdownHandle = null;
    }
  }

  function syncCountdownView() {
    const els = root.querySelectorAll('[data-daily-countdown]');
    if (!els.length) return;
    const text = formatCountdown(msUntilNextKstMidnight());
    els.forEach((el) => {
      el.textContent = text;
    });
  }

  function startCountdownTicker() {
    stopCountdown();
    syncCountdownView();
    countdownHandle = window.setInterval(syncCountdownView, 1000);
  }

  // ---- v7 practice card (연습 1문제 · 타이머 OFF · 하트 보호) ------------

  function startPractice() {
    stopTimer();
    clearPendingAdvance();
    const puzzle = practiceBridgePuzzle(engine, { dueum: app.dueum });
    if (!puzzle) {
      practice = null;
      practiceDone = true;
      remaining = TURN_SECONDS;
      render();
      if (active) startTimer();
      return;
    }
    practice = createPracticeState(puzzle);
    remaining = TURN_SECONDS;
    render();
  }

  function practiceChoose(index) {
    if (!practice || !practice.active || practice.revealed) return;
    practice = practicePick(practice, index);
    render();
  }

  /** 이 연습 건너뛰기 / 4번 실전 시작 → 바로 4번 다리 잇기 실전 타이머 시작. */
  function practiceFinish() {
    if (!practice) return;
    practice = null;
    practiceDone = true;
    remaining = TURN_SECONDS;
    render();
    if (active) startTimer();
  }

  // ---- game flow ---------------------------------------------------------

  function choose(index) {
    if (!session) return;
    if (practice && practice.active) return;
    const st = session.state;
    if (st.status !== 'playing' || st.phase !== 'choosing') return;
    if (timerHandle) remaining = Math.max(0, (deadline - Date.now()) / 1000);
    stopTimer();
    const reveal = session.pick(index, { remainingSec: Math.max(0, remaining) });
    if (!reveal) return;
    afterReveal(reveal);
  }

  function handleTimeout() {
    if (!session) return;
    const st = session.state;
    if (st.status !== 'playing' || st.phase !== 'choosing') return;
    stopTimer();
    remaining = 0;
    const reveal = session.timeout();
    if (!reveal) return;
    afterReveal(reveal);
  }

  function afterReveal(reveal) {
    if (typeof app.onResolve === 'function') {
      app.onResolve({
        brand: reveal.real,
        correct: reveal.correct,
        timedOut: reveal.timedOut,
        deadEnd: reveal.deadEnd,
        mode: currentMode,
        dateKey: currentMode === 'daily' ? dailyDate : null,
      });
    }
    render({ focus: !reveal.correct });
    if (reveal.correct && !reveal.isBridge) {
      // v7: 다리 잇기(연습·실전) 피드백은 연결 근거를 읽을 수 있게 버튼으로 넘간다.
      if (active) scheduleAdvance(reveal.deadEnd ? ADVANCE_DEADEND_MS : ADVANCE_CORRECT_MS);
    }
  }

  function scheduleAdvance(ms) {
    clearPendingAdvance();
    pendingAdvance = window.setTimeout(() => {
      pendingAdvance = null;
      doAdvance();
    }, ms);
  }

  function doAdvance() {
    if (!session) return;
    const st = session.state;
    if (st.phase !== 'revealed') return;
    session.advance();
    if (session.state.status === 'over') {
      finishGame();
      return;
    }
    // v7: 3번 직후 → 4번 실전 직전에 연습 1문제를 한 번만 자동 삽입 (타이머 OFF · 하트 보호)
    if (shouldShowPractice({ mode: currentMode, queuePos: session.state.queuePos, practiceDone, turn: session.state.turn })) {
      startPractice();
      return;
    }
    remaining = TURN_SECONDS;
    render();
    if (active) startTimer();
  }

  function finishGame() {
    stopTimer();
    clearPendingAdvance();
    const st = session.state;
    if (currentMode === 'infinite') {
      const prevBest = readBest();
      isRecord = st.score > 0 && (!prevBest || st.score > (prevBest.score || 0));
      if (isRecord) {
        writeBest({
          score: st.score,
          chained: st.correct,
          maxCombo: st.maxCombo,
          accuracy: session.accuracy(),
          at: new Date().toISOString(),
        });
        if (typeof app.onRecord === 'function') app.onRecord();
      }
      best = readBest();
    } else if (currentMode === 'daily') {
      const pattern = dailyEmojiPattern(st.history);
      const bridge = bridgeTally(st.history);
      const result = {
        correct: st.correct,
        total: st.turns,
        score: st.score,
        pattern,
        bridgeCorrect: bridge.correct,
        bridgeTotal: bridge.total,
      };
      if (typeof app.onDailyComplete === 'function') {
        dailyRecordResult = app.onDailyComplete({ dateKey: dailyDate, ...result });
      }
      isRecord = false;
      best = readBest();
    } else {
      isRecord = false;
      best = readBest();
    }
    render();
    if (currentMode === 'daily') startCountdownTicker();
    const panel = root.querySelector('.summary');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function toggleDueum(checked) {
    app.setDueum(checked);
    if (session && session.state.status === 'playing') session.setDueum(checked);
    toast(checked ? '두음법칙 켜짐 · 다음 글자부터 적용돼요.' : '두음법칙 꺼짐 · 다음 글자부터 적용돼요.');
    render();
  }

  // ---- rendering: shared fragments ----------------------------------------

  function heartsHTML(hearts, maxHearts) {
    let out = '';
    for (let i = 0; i < maxHearts; i += 1) {
      out += `<span class="heart ${i < hearts ? '' : 'is-lost'}" aria-hidden="true">♥</span>`;
    }
    return out;
  }

  function chainStripHTML() {
    const st = session.state;
    return st.chain.map((item, i) => {
      const b = item.brand;
      const isLatest = i === st.chain.length - 1;
      const who = item.role === 'start' ? '시작'
        : item.role === 'player' ? '나'
          : item.role === 'bonus' ? '한방'
            : item.role === 'bridge' ? '다리' : '정답';
      const dead = engine.isDeadEnd(b.name);
      const points = (item.role === 'player' || item.role === 'bridge') && item.points
        ? `<span class="chain-points">+${item.points}</span>`
        : '';
      const bonus = item.bonus
        ? `<span class="oneshot-badge">한방 +${item.bonus}</span>`
        : '';
      const bridgeTag = item.isBridge
        ? '<span class="bridge-mini-tag">다리잇기</span>'
        : '';
      const missed = item.role === 'missed'
        ? '<span class="fooled-tag">놓침</span>'
        : '';
      return `
        <li class="chain-item chain-item--${item.role} ${isLatest ? 'is-latest' : ''}">
          <div class="chain-rail"><span class="chain-avatar">${who}</span></div>
          <div class="chain-card">
            <div class="chain-card__top">
              <a class="chain-name" ${linkAttrs(b.url)} title="GenRank.com에서 보기">${esc(b.name)}<span class="chain-name__go" aria-hidden="true">↗</span></a>
              <span class="chain-badges">${bridgeTag}${missed}${bonus}${points}</span>
            </div>
            <div class="chain-card__meta">${metaHTML(b, { deadEnd: dead })}</div>
          </div>
        </li>`;
    }).join('');
  }

  function promptHTML(turn) {
    const target = turn.syllable;
    const st = session.state;
    let eyebrow = '삼지선다 · 진짜는 1개';
    if (currentMode === 'daily') eyebrow = `오늘의 5문제 · STEP 1 끝말잇기 · ${Math.min(st.queueTotal, st.turns + 1)}/${st.queueTotal}`;
    else if (currentMode === 'challenge') eyebrow = `친구 도전 · STEP 1 끝말잇기 · ${Math.min(st.queueTotal, st.turns + 1)}/${st.queueTotal}`;
    else if (currentMode === 'drill') eyebrow = `집중 도전 · ${Math.min(st.queueTotal, st.turns + 1)}/${st.queueTotal}`;
    return `
      <div class="chain-prompt">
        <div class="syllable-tile" aria-hidden="true">${esc(target)}</div>
        <div class="prompt-copy">
          <p class="eyebrow">${esc(eyebrow)}</p>
          <p class="prompt-q"><strong>‘${esc(target)}’</strong>${roParticle(target)} 시작하는 진짜 브랜드는?</p>
        </div>
      </div>`;
  }

  function modeContextHTML() {
    const st = session.state;
    const qn = Math.min(st.queueTotal, st.turns + (st.phase === 'choosing' ? 1 : 0));
    if (currentMode === 'daily') {
      return `<div class="mode-context"><span class="mode-context__pill">오늘의 5문제</span><span class="mode-context__text">${esc(dailyDate)} KST · ${qn}/${st.queueTotal}번째</span></div>`;
    }
    if (currentMode === 'drill') {
      const label = drillMeta?.title || '집중 도전';
      const sub = drillMeta?.category
        ? `‘${esc(drillMeta.category)}’ 브랜드만`
        : drillMeta?.kind === 'missed' ? '방금 틀린 브랜드 다시 보기' : '';
      return `<div class="mode-context"><span class="mode-context__pill mode-context__pill--drill">${esc(label)}</span><span class="mode-context__text">${qn}/${st.queueTotal}${sub ? ` · ${sub}` : ''}</span></div>`;
    }
    return '';
  }

  function choicesHTML(turn, reveal, action = 'choose') {
    const revealed = Boolean(reveal);
    return `<div class="choice-list ${revealed ? 'is-revealed' : ''}" role="group" aria-label="진짜 브랜드 고르기">${
      turn.choices.map((choice, i) => {
        const letter = choice.id;
        if (!revealed) {
          return `
            <button type="button" class="choice-card" data-action="${esc(action)}" data-index="${i}">
              <span class="choice-letter" aria-hidden="true">${letter}</span>
              <span class="choice-name">${esc(choice.name)}</span>
              <span class="choice-go" aria-hidden="true">›</span>
            </button>`;
        }
        const picked = reveal.pickedIndex === i;
        const isReal = choice.isReal;
        const cls = [
          'choice-card',
          'choice-card--revealed',
          isReal ? 'is-real' : 'is-fake',
          picked && !isReal ? 'is-picked-wrong' : '',
          picked && isReal ? 'is-picked-right' : '',
        ].filter(Boolean).join(' ');
        const tag = isReal
          ? '<span class="choice-tag choice-tag--real">진짜 ✓</span>'
          : `<span class="choice-tag choice-tag--fake">짝퉁${picked ? ' · 내 선택' : ''}</span>`;
        const meta = isReal
          ? `<span class="choice-meta">${esc(choice.brand.catName)} · <span class="choice-rank">GenRank #${esc(choice.brand.rank)} <span aria-hidden="true">↗</span></span></span>`
          : '';
        if (isReal) {
          return `
            <a class="${cls}" ${linkAttrs(choice.brand.url)} title="GenRank.com에서 보기">
              <span class="choice-letter" aria-hidden="true">${letter}</span>
              <span class="choice-body">
                <span class="choice-name">${esc(choice.name)}</span>
                ${meta}
              </span>
              ${tag}
            </a>`;
        }
        return `
          <div class="${cls}">
            <span class="choice-letter" aria-hidden="true">${letter}</span>
            <span class="choice-body">
              <span class="choice-name">${esc(choice.name)}</span>
            </span>
            ${tag}
          </div>`;
      }).join('')
    }</div>`;
  }

  function beatHTML(reveal) {
    if (!reveal || !reveal.correct) return '';
    if (reveal.deadEnd) {
      return `
        <div class="beat-banner beat-banner--bonus" role="status" aria-live="polite">
          <strong>한방 보너스! +${reveal.bonus}</strong>
          <span>‘${esc(reveal.real.name)}’ 뒤로 이을 브랜드가 없어요. 새 브랜드로 이어 가요!</span>
        </div>`;
    }
    return `
      <div class="beat-banner beat-banner--ok" role="status" aria-live="polite">
        <strong>진짜! +${reveal.points}점</strong>
        <span>${esc(reveal.real.name)} · ${session.state.combo}콤보</span>
      </div>`;
  }

  function revealPanelHTML(reveal) {
    if (!reveal || reveal.correct) return '';
    const badge = reveal.timedOut ? '시간 초과 · 하트 -1' : '짝퉁에 속았어요 · 하트 -1';
    const title = `진짜는 ‘${esc(reveal.real.name)}’!`;
    const desc = reveal.timedOut
      ? `15초 안에 고르지 못했어요. 진짜 ‘${esc(reveal.real.name)}’${currentMode === 'infinite' ? '의 끝 글자로 이어서 계속해요' : `${eulReul(reveal.real.name)} 확인하고 다음 문제로 넘어가요`}.`
      : `‘${esc(reveal.pickedName)}’${eunNeun(reveal.pickedName)} 짝퉁이었어요. 진짜 ‘${esc(reveal.real.name)}’${currentMode === 'infinite' ? '의 끝 글자로 이어서 계속해요' : `${eulReul(reveal.real.name)} 확인하고 다음 문제로 넘어가요`}.`;
    const next = reveal.gameOver ? '결과 보기' : '계속하기';
    let roundLine;
    if (currentMode === 'infinite') {
      roundLine = `<strong>하트 ${reveal.heartsLeft}/${session.state.maxHearts}</strong><span>${reveal.gameOver ? '하트를 모두 잃었어요. 결과를 확인해 보세요.' : '다음 문제에서 콤보를 다시 쌓아 보세요.'}</span>`;
    } else {
      roundLine = `<strong>진행 ${reveal.progress.index}/${reveal.progress.total}</strong><span>${reveal.gameOver ? '마지막 문제였어요. 결과를 확인해 보세요.' : '다음 문제에서 콤보를 다시 쌓아 보세요.'}</span>`;
    }
    return `
      <div class="reveal-panel is-miss">
        <div class="reveal-head">
          <span class="result-badge result-badge--miss">${currentMode === 'infinite' ? badge : reveal.timedOut ? '시간 초과' : '짝퉁에 속았어요'}</span>
          <h3 class="reveal-title">${title}</h3>
          <p class="reveal-desc">${desc}</p>
        </div>
        ${brandCardHTML(reveal.real, engine, { label: '진짜 브랜드', tone: 'miss' })}
        ${brandLookupHTML(reveal.real, { tone: 'miss' })}
        <div class="round-points is-zero">
          ${roundLine}
        </div>
        <button type="button" class="primary-btn primary-btn--wide" data-action="advance">${next} <span aria-hidden="true">→</span></button>
      </div>`;
  }

  function challengeBannerHTML() {
    if (currentMode !== 'challenge' || !challengeMeta) return '';
    return `
      <div class="challenge-banner" role="status" data-challenge-banner>
        <span class="challenge-banner__badge">친구 도전</span>
        <span class="challenge-banner__text">${esc(challengeBannerText(challengeMeta))}</span>
        <button type="button" class="challenge-banner__exit" data-action="exit-challenge" aria-label="친구 도전을 끝내고 무한 도전으로 돌아가기">무한 도전</button>
      </div>`;
  }

  // ---- v7 다리 잇기 (브리지 카드 · 선택지 · 연결 근거 피드백) -----------------

  function bridgeLastChar(name) {
    const chars = [...String(name || '')];
    return chars.length ? chars[chars.length - 1] : '';
  }

  function bridgeSlotHTML(brand, role) {
    const label = role === 'left' ? '앞 브랜드' : '뒤 브랜드';
    return `<a class="bridge-slot bridge-slot--${role}" ${linkAttrs(brand.url)} title="GenRank.com에서 보기">
        <span class="bridge-slot__role">${label}</span>
        <strong class="bridge-slot__name">${esc(brand.name)}</strong>
        <span class="bridge-slot__meta">${esc(brand.catName)} · #${esc(brand.rank)} <span aria-hidden="true">↗</span></span>
      </a>`;
  }

  function bridgeBlankHTML(reveal) {
    if (reveal && reveal.real) {
      const tone = reveal.correct ? 'is-correct' : 'is-miss';
      return `<div class="bridge-slot bridge-slot--blank is-filled ${tone}">
          <span class="bridge-slot__role">가운데</span>
          <strong class="bridge-slot__name">${esc(reveal.real.name)}</strong>
          <span class="bridge-slot__meta">${esc(reveal.real.catName)} · #${esc(reveal.real.rank)}</span>
        </div>`;
    }
    return `<div class="bridge-slot bridge-slot--blank" aria-label="가운데 빈칸">
        <span class="bridge-slot__role">가운데</span>
        <strong class="bridge-slot__name">?</strong>
      </div>`;
  }

  /** 3칸 브리지 카드: [앞 브랜드] → [ ? ] → [뒤 브랜드] */
  function bridgeSlotsHTML(turn, reveal) {
    return `
      <div class="bridge-slots" role="group" aria-label="${esc(turn.left.name)}에서 ${esc(turn.right.name)}로 이어지는 가운데 브랜드 찾기" data-bridge-slots>
        ${bridgeSlotHTML(turn.left, 'left')}
        <span class="bridge-arrow" aria-hidden="true">→</span>
        ${bridgeBlankHTML(reveal)}
        <span class="bridge-arrow" aria-hidden="true">→</span>
        ${bridgeSlotHTML(turn.right, 'right')}
      </div>`;
  }

  /** 실제 GenRank 연결 근거: A(순위) → M(순위) → B(순위) + 링크 */
  function bridgeEvidenceHTML(turn) {
    const ev = turn.bridge && turn.bridge.evidence;
    const steps = ev && Array.isArray(ev.steps)
      ? ev.steps
      : [
          { role: 'left', ...turn.left },
          { role: 'middle', ...turn.real },
          { role: 'right', ...turn.right },
        ];
    const roleLabel = { left: '앞', middle: '정답', right: '뒤' };
    return `
      <div class="bridge-evidence" data-bridge-evidence>
        <p class="bridge-evidence__title">실제 GenRank 연결 근거</p>
        <ol class="bridge-evidence__chain">
          ${steps.map((s, i) => `${i ? '<li class="bridge-evidence__arrow" aria-hidden="true">→</li>' : ''}<li class="bridge-evidence__step bridge-evidence__step--${esc(s.role)}">
            <span class="bridge-evidence__role">${roleLabel[s.role] || ''}</span>
            <a class="bridge-evidence__name" ${linkAttrs(s.url)}>${esc(s.name)} <span aria-hidden="true">↗</span></a>
            <span class="bridge-evidence__meta">${esc(s.catName)} #${esc(s.rank)}</span>
          </li>`).join('')}
        </ol>
        <p class="bridge-evidence__note">‘${esc(turn.left.name)}’ 끝 글자 <b>${esc(bridgeLastChar(turn.left.name))}</b> → ‘${esc(turn.real.name)}’ 시작 <b>${esc(turn.real.name[0])}</b> · ‘${esc(turn.real.name)}’ 끝 <b>${esc(bridgeLastChar(turn.real.name))}</b> → ‘${esc(turn.right.name)}’ 시작 <b>${esc(turn.right.name[0])}</b></p>
        <a class="bridge-evidence__link" ${linkAttrs(turn.real.url)}>GenRank.com에서 ‘${esc(turn.real.name)}’ 순위 보기 <span aria-hidden="true">↗</span></a>
      </div>`;
  }

  function bridgeNextLabel(reveal) {
    if (reveal && reveal.gameOver) return '결과 보기';
    if (currentMode === 'daily' || currentMode === 'challenge') {
      const next = (reveal?.progress?.index || 0) + 1;
      return `${next}번 문제로`;
    }
    return '계속하기';
  }

  function bridgeFeedbackHTML(turn, reveal) {
    if (!reveal) return '';
    if (reveal.correct) {
      return `
        <div class="beat-banner beat-banner--bridge" role="status" aria-live="polite">
          <strong>다리 완성! +${formatNumber(reveal.points)}점 <em class="bridge-mult">×1.5</em></strong>
          <span>기본 ${formatNumber(reveal.scoreBase)}점 × 1.5 보너스 · ${esc(turn.bridge ? turn.bridge.label : '')}</span>
        </div>
        ${bridgeEvidenceHTML(turn)}
        <button type="button" class="primary-btn primary-btn--wide bridge-next-btn" data-action="advance">${esc(bridgeNextLabel(reveal))} <span aria-hidden="true">→</span></button>`;
    }
    const badge = reveal.timedOut ? '시간 초과 · 하트 -1' : '짝퉁에 속았어요 · 하트 -1';
    const pickedLine = reveal.pickedName
      ? `‘${esc(reveal.pickedName)}’${eunNeun(reveal.pickedName)} 짝퉁이었어요. `
      : '15초 안에 고르지 못했어요. ';
    return `
      <div class="reveal-panel is-miss reveal-panel--bridge">
        <div class="reveal-head">
          <span class="result-badge result-badge--miss">${badge}</span>
          <h3 class="reveal-title">가운데 진짜는 ‘${esc(reveal.real.name)}’!</h3>
          <p class="reveal-desc">${pickedLine}‘${esc(reveal.real.name)}’${eunNeun(reveal.real.name)} ‘${esc(turn.left.name)}’의 끝 글자와 ‘${esc(turn.right.name)}’의 첫 글자를 이어 줘요.</p>
        </div>
        ${bridgeEvidenceHTML(turn)}
        ${brandLookupHTML(reveal.real, { tone: 'miss' })}
        <button type="button" class="primary-btn primary-btn--wide" data-action="advance">${esc(bridgeNextLabel(reveal))} <span aria-hidden="true">→</span></button>
      </div>`;
  }

  function gameOptionsHTML() {
    const restartLabel = currentMode === 'infinite' ? '새 게임' : currentMode === 'daily' ? '처음부터' : '새로 풀기';
    return `
      <div class="game-options">
        <label class="switch">
          <input type="checkbox" id="${pid('game-dueum')}" ${app.dueum ? 'checked' : ''} />
          <span class="switch__track" aria-hidden="true"></span>
          <span class="switch__label">두음법칙 <em>리→이 · 로→노</em></span>
        </label>
        <button type="button" class="text-btn" data-action="restart">${restartLabel}</button>
      </div>`;
  }

  /** 4~5번 다리 잇기 실전 (일일/친구 도전) · 5연속마다 깜짝 보너스 (무한 도전) */
  function bridgePlayAreaHTML(turn, reveal) {
    const st = session.state;
    const isDailyLike = currentMode === 'daily' || currentMode === 'challenge';
    const badge = turn.bonusBridge
      ? `다리 잇기 보너스 · ${BRIDGE_EVERY}연속 달성 (×1.5)`
      : BRIDGE_STEP_BADGE;
    const heartsStat = isDailyLike
      ? `<span class="bridge-hearts" aria-label="하트 ${st.hearts}/${st.maxHearts} 남음">${heartsHTML(st.hearts, st.maxHearts)}</span>`
      : '';
    return `
      <div class="play-area play-area--bridge">
        ${modeContextHTML()}
        <div class="bridge-card" data-bridge-card>
          <div class="bridge-head">
            <span class="bridge-badge">${esc(badge)}</span>
            ${heartsStat}
          </div>
          <p class="bridge-q">가운데 <strong>?</strong>에 들어갈 진짜 브랜드는?</p>
          ${bridgeSlotsHTML(turn, reveal)}
          ${choicesHTML(turn, reveal)}
          ${bridgeFeedbackHTML(turn, reveal)}
          ${gameOptionsHTML()}
        </div>
      </div>`;
  }

  /** 3번 직후 한 번만 나오는 연습 카드 — 타이머 OFF · 하트 보호 · 점수 미반영 */
  function practiceAreaHTML() {
    const p = practice;
    const turn = p.puzzle;
    const reveal = p.revealed
      ? {
          correct: p.correct,
          timedOut: false,
          real: turn.real,
          pickedName: p.pickedName,
          pickedIndex: p.pickedIndex,
          fakes: turn.fakes,
          choices: turn.choices,
          isBridge: true,
          practice: true,
          points: 0,
        }
      : null;
    const feedback = reveal
      ? `${p.correct ? `
        <div class="beat-banner beat-banner--bridge" role="status" aria-live="polite">
          <strong>정답! 이렇게 이어요</strong>
          <span>연습이라 점수·하트는 그대로예요 · ${esc(turn.bridge.label)}</span>
        </div>` : `
        <div class="beat-banner beat-banner--practice-miss" role="status" aria-live="polite">
          <strong>진짜는 ‘${esc(turn.real.name)}’</strong>
          <span>연습이에요 · 하트는 그대로, 점수도 그대로예요</span>
        </div>`}
        ${bridgeEvidenceHTML(turn)}
        ${!p.correct ? brandLookupHTML(turn.real, { tone: 'miss' }) : ''}
        <button type="button" class="primary-btn primary-btn--wide bridge-next-btn" data-action="practice-start">${esc(BRIDGE_PRACTICE_START_LABEL)} <span aria-hidden="true">→</span></button>`
      : `<button type="button" class="text-btn practice-skip" data-action="practice-skip">${esc(BRIDGE_PRACTICE_SKIP_LABEL)}</button>`;
    return `
      <div class="play-area play-area--practice" data-bridge-practice>
        <div class="bridge-card bridge-card--practice">
          <div class="bridge-head">
            <span class="bridge-badge bridge-badge--practice">${esc(BRIDGE_PRACTICE_BADGE)}</span>
            <span class="bridge-badge bridge-badge--off">타이머 OFF</span>
          </div>
          <p class="bridge-q"><strong>다리 잇기</strong>는 가운데 브랜드 하나로 양쪽을 이어요. 한 번만 연습해요.</p>
          ${bridgeSlotsHTML(turn, reveal)}
          ${choicesHTML(turn, reveal, 'practice-choose')}
          ${feedback}
        </div>
      </div>`;
  }

  function playAreaHTML() {
    const st = session.state;
    const turn = st.turn;
    const reveal = st.phase === 'revealed' ? st.reveal : null;
    if (turn && turn.isBridge) return bridgePlayAreaHTML(turn, reveal);
    return `
      <div class="play-area">
        ${modeContextHTML()}
        ${promptHTML(turn)}
        ${choicesHTML(turn, reveal)}
        ${beatHTML(reveal)}
        ${revealPanelHTML(reveal)}
        ${gameOptionsHTML()}
      </div>`;
  }

  // ---- rendering: summaries ------------------------------------------------

  /** v7 다리 잇기 되돌아보기 row: A(순위) → M(순위) → B(순위) 실제 GenRank 연결 근거 */
  function bridgeReviewRowHTML(row) {
    const iconMark = row.correct ? '✓' : row.timedOut ? '⏱' : '✕';
    const tag = row.correct
      ? '<span class="bridge-mini-tag">다리 성공 · ×1.5</span>'
      : row.timedOut
        ? '<span class="fooled-tag">시간 초과</span>'
        : `<span class="fooled-tag">‘${esc(row.pickedName)}’에 속음</span>`;
    const b = row.bridge;
    const flow = b
      ? `<span class="review-bridge-flow">
            <a class="review-answer" ${linkAttrs(b.left.url)} title="GenRank.com에서 보기">${esc(b.left.name)} ↗</a>
            <span class="bridge-arrow" aria-hidden="true">→</span>
            <a class="review-answer" ${linkAttrs(b.middle.url)} title="GenRank.com에서 보기">${esc(b.middle.name)} ↗</a>
            <span class="bridge-arrow" aria-hidden="true">→</span>
            <a class="review-answer" ${linkAttrs(b.right.url)} title="GenRank.com에서 보기">${esc(b.right.name)} ↗</a>
          </span>`
      : `<a class="review-answer" ${linkAttrs(row.real.url)} title="GenRank.com에서 보기">${esc(row.real.name)} ↗</a>`;
    const metaLine = b
      ? `다리 잇기 · ${esc(b.left.catName)} #${esc(b.left.rank)} → ${esc(b.middle.catName)} #${esc(b.middle.rank)} → ${esc(b.right.catName)} #${esc(b.right.rank)}`
      : `${esc(row.real.catName)} · #${esc(row.real.rank)}`;
    const fakes = row.correct ? '' : `<small class="review-fakes">짝퉁: ${esc(row.fakeNames.join(' · '))}</small>`;
    const lookup = row.correct ? '' : brandLookupHTML(b?.middle || row.real, { tone: 'miss', compact: true });
    return `
      <li class="review-item review-item--bridge ${row.correct ? 'is-correct' : 'is-miss'}">
        <span class="review-mark" aria-hidden="true">${iconMark}</span>
        <span class="review-flow">
          ${flow}
          <span class="review-meta">${metaLine}</span>
          ${tag}${fakes}${lookup}
        </span>
        <span class="review-pts">${row.points > 0 ? `+${row.points}` : '0'}</span>
      </li>`;
  }

  function reviewRowsHTML(history) {
    return history.map((row) => {
      if (row.isBridge) return bridgeReviewRowHTML(row);
      const iconMark = row.correct ? '✓' : row.timedOut ? '⏱' : '✕';
      const tag = row.correct
        ? (row.deadEnd ? '<span class="oneshot-badge">한방 +100</span>' : '')
        : row.timedOut
          ? '<span class="fooled-tag">시간 초과</span>'
          : `<span class="fooled-tag">‘${esc(row.pickedName)}’에 속음</span>`;
      const fakes = row.correct ? '' : `<small class="review-fakes">짝퉁: ${esc(row.fakeNames.join(' · '))}</small>`;
      const lookup = row.correct ? '' : brandLookupHTML(row.real, { tone: 'miss', compact: true });
      return `
        <li class="review-item ${row.correct ? 'is-correct' : 'is-miss'}">
          <span class="review-mark" aria-hidden="true">${iconMark}</span>
          <span class="review-flow">
            <a class="review-answer" ${linkAttrs(row.real.url)} title="GenRank.com에서 보기">${esc(row.real.name)} ↗</a>
            <span class="review-meta">${esc(row.real.catName)} · #${esc(row.real.rank)}</span>
            ${tag}${fakes}${lookup}
          </span>
          <span class="review-pts">${row.points + row.bonus > 0 ? `+${row.points + row.bonus}` : '0'}</span>
        </li>`;
    }).join('');
  }

  function runInsightsHTML(run) {
    if (!run || !run.turns) return '';
    const snap = app.snapshot || {};
    const rows = [];

    if (run.biggestRiser) {
      const r = run.biggestRiser;
      rows.push(`
        <li class="insight-row">
          <span class="insight-label">이번 판 최고 상승</span>
          <div class="insight-main">
            <a class="insight-brand" href="${brandHref(r.slug)}">${esc(r.name)}</a>
            <span class="delta delta--up">▲${formatNumber(r.delta)}</span>
            <span class="insight-meta">지난주 ${formatNumber(r.prev)}위 → 이번 주 ${formatNumber(r.rank)}위 · ${esc(r.catName)}</span>
          </div>
          <a class="insight-ext" ${linkAttrs(r.url)}>GenRank ↗</a>
        </li>`);
    } else if (run.biggestFaller) {
      const f = run.biggestFaller;
      rows.push(`
        <li class="insight-row">
          <span class="insight-label">이번 판 순위 변동</span>
          <div class="insight-main">
            <a class="insight-brand" href="${brandHref(f.slug)}">${esc(f.name)}</a>
            <span class="delta delta--down">▼${formatNumber(Math.abs(f.delta))}</span>
            <span class="insight-meta">지난주 ${formatNumber(f.prev)}위 → 이번 주 ${formatNumber(f.rank)}위 · ${esc(f.catName)}</span>
          </div>
          <a class="insight-ext" ${linkAttrs(f.url)}>GenRank ↗</a>
        </li>`);
    } else {
      rows.push(`<li class="insight-row"><span class="insight-label">이번 판 순위 변동</span><div class="insight-main"><span class="insight-meta">이번 판에서 만난 브랜드 중 순위가 바뀐 브랜드는 없었어요.</span></div></li>`);
    }

    if (run.killerBrands.length) {
      const names = run.killerBrands.slice(0, 3).map((b) => `<a class="insight-brand" href="${brandHref(b.slug)}">${esc(b.name)}</a>`).join(', ');
      rows.push(`
        <li class="insight-row">
          <span class="insight-label">한방 브랜드</span>
          <div class="insight-main">
            <b>${run.killerBrands.length}개 발견</b>
            <span class="insight-meta">${names}${run.killerBrands.length > 3 ? ` 외 ${run.killerBrands.length - 3}개` : ''} · 뒤로 이을 브랜드가 없어 +100점</span>
          </div>
          <a class="insight-ext" ${linkAttrs(run.killerBrands[0].url)}>GenRank ↗</a>
        </li>`);
    } else {
      rows.push(`<li class="insight-row"><span class="insight-label">한방 브랜드</span><div class="insight-main"><span class="insight-meta">아직 못 만났어요 · 끝 글자로 이을 브랜드가 없는 브랜드가 한방이에요.</span></div></li>`);
    }

    if (run.topCategory) {
      rows.push(`
        <li class="insight-row">
          <span class="insight-label">최다 카테고리</span>
          <div class="insight-main">
            <b>${esc(run.topCategory.catName)}</b>
            <span class="insight-meta">${run.topCategory.count}개 · 이번 판의 ${run.topCategory.sharePct}%</span>
          </div>
          <a class="insight-ext" ${linkAttrs(run.topCategory.catUrl)}>GenRank ↗</a>
        </li>`);
    }

    if (run.avgNextCount != null) {
      const hard = run.hardestLink;
      rows.push(`
        <li class="insight-row">
          <span class="insight-label">이어 치기 후보</span>
          <div class="insight-main">
            <b>평균 ${run.avgNextCount}개</b>
            <span class="insight-meta">${hard ? `가장 좁은 연결: <a class="insight-brand" href="${brandHref(hard.slug)}">${esc(hard.name)}</a> 뒤 ${hard.nextCount}개` : ''}</span>
          </div>
          ${hard ? `<a class="insight-ext" ${linkAttrs(hard.url)}>GenRank ↗</a>` : ''}
        </li>`);
    }

    rows.push(`
      <li class="insight-row">
        <span class="insight-label">평균 주간 점수</span>
        <div class="insight-main">
          <b>${formatNumber(run.avgScore)}점</b>
          <span class="insight-meta">이번 판에서 만난 진짜 브랜드 ${run.metCount}개 기준</span>
        </div>
      </li>`);

    return `
      <section class="run-insights" aria-labelledby="${pid('run-insights-title')}">
        <div class="run-insights__head">
          <p class="eyebrow">이번 판에서 발견한 GenRank 데이터</p>
          <h3 id="${pid('run-insights-title')}">이번 판, 숫자로 보기</h3>
        </div>
        <ul class="insight-list">${rows.join('')}</ul>
        <p class="run-insights__source">모든 수치는 이번 판에 나온 실제 스냅샷에서 계산 · 데이터 출처: <a href="${esc(snap.sourceUrl || 'https://www.genrank.com/ko-kr')}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${esc(snap.weekStart || '')} / ${esc(snap.weekLabel || '')})</p>
      </section>`;
  }

  function summaryActionsHTML(missedCount, { daily = false, drill = false, dailyKey = null, score = 0 } = {}) {
    const st = session.state;
    const run = deriveRunInsights(st.history, engine);
    const weakCat = run.weakCategory?.catName || '';
    const lastReal = [...st.history].reverse().map((r) => r.real).find(Boolean) || null;
    const safeScore = Math.max(0, Math.floor(Number(score) || 0));
    const shareSeed = daily ? defaultChallengeSeed(dailyKey || dailyDate || kstDateKey()) : defaultChallengeSeed(kstDateKey());
    const primaryLabel = daily
      ? `친구에게 같은 문제 보내기 (${formatNumber(safeScore)}점)`
      : `친구에게 5문제 도전장 보내기 (${formatNumber(safeScore)}점)`;
    const primary = `<button type="button" class="primary-btn funnel__primary" data-action="share-challenge" data-seed="${esc(shareSeed)}" data-target="${esc(safeScore)}"><span class="step-num" aria-hidden="true">1</span>${primaryLabel}</button>`;

    let secondary = '';
    if (missedCount > 0) {
      secondary = `<button type="button" class="secondary-btn funnel__secondary" data-action="retry-missed"><span class="step-num step-num--soft" aria-hidden="true">2</span>틀린 문제 다시 풀기 <span class="btn-count">${missedCount}</span></button>`;
    } else if (lastReal) {
      secondary = `<button type="button" class="secondary-btn funnel__secondary" data-action="chain-calc" data-brand="${esc(lastReal.name)}"><span class="step-num step-num--soft" aria-hidden="true">2</span>방금 본 브랜드로 체인 계산</button>`;
    }

    const linkBrand = lastReal;
    const links = `<div class="funnel__links">
      ${linkBrand ? `<a class="funnel__link" ${linkAttrs(linkBrand.url)}>오늘 발견한 브랜드 ‘${esc(linkBrand.name)}’ GenRank에서 보기 ↗</a>` : ''}
      <button type="button" class="funnel__link" data-open-data>발견 리포트 전체 보기 →</button>
      <a class="funnel__link funnel__link--guide" href="/guide">플레이 방법·점수 공식 보기 →</a>
    </div>`;

    const nextStepLead = missedCount > 0
      ? `1번을 누르면 ${daily ? '오늘과 같은 5문제' : '같은 5문제'} 링크가 복사돼요. 친구가 열면 내 점수 ${formatNumber(safeScore)}점과 겨뤄요. 2번은 틀린 브랜드만 모아 다시 푸는 연습이에요.`
      : `1번을 누르면 ${daily ? '오늘과 같은 5문제' : '같은 5문제'} 링크가 복사돼요. 친구가 열면 내 점수 ${formatNumber(safeScore)}점과 겨뤄요. 2번은 방금 본 브랜드로 최장 체인을 계산해 봐요.`;

    const more = [];
    more.push(`<button type="button" class="secondary-btn" data-action="weak-category" data-category="${esc(weakCat)}" aria-label="약한 카테고리 집중 도전${weakCat ? `: ${esc(weakCat)}` : ''}">약한 카테고리 집중 도전</button>`);
    if (daily) {
      more.push('<button type="button" class="secondary-btn" data-action="restart-daily">오늘의 5문제 다시 풀기</button>');
      more.push('<button type="button" class="secondary-btn" data-action="request-infinite">무한 도전</button>');
    } else if (drill) {
      more.push('<button type="button" class="secondary-btn" data-action="request-infinite">무한 도전</button>');
    } else {
      more.push('<button type="button" class="secondary-btn" data-action="go-daily">오늘의 5문제 도전</button>');
      more.push('<button type="button" class="secondary-btn" data-action="restart">다시 도전</button>');
    }

    return `
      <div class="next-step" data-next-step>
        <div class="next-step__head">
          <p class="next-step__title">다음에 뭘 할까요?</p>
          <p class="next-step__lead">${esc(nextStepLead)}</p>
        </div>
        <div class="funnel" data-funnel>
          ${primary}
          ${secondary}
          ${links}
        </div>
      </div>
      <div class="summary-more">
        <p class="summary-more__label">더 해보기</p>
        <div class="summary-actions summary-actions--grid">${more.join('')}</div>
      </div>`;
  }

  function summaryHTML() {
    if (currentMode === 'daily') return dailySummaryHTML();
    if (currentMode === 'drill') return drillSummaryHTML();
    if (currentMode === 'challenge') return challengeSummaryHTML();

    const st = session.state;
    const acc = session.accuracy();
    const fooled = session.fooledFake();
    const shareText = session.shareText();
    const title = `${st.correct}개 이은 기록 · ${formatNumber(st.score)}점`;
    const desc = fooled
      ? `짝퉁 ‘${esc(fooled)}’에 속았어요. 다음엔 진짜를 골라 보세요!`
      : '짝퉁에 한 번도 안 속았어요. 완벽한 눈썰미!';
    const bestScore = best && best.score ? best.score : 0;
    const missedNames = [...new Set(st.history.filter((r) => !r.correct).map((r) => r.real.name))];
    const run = deriveRunInsights(st.history, engine);

    return `
      <div class="summary summary--done">
        <div class="summary__top">
          <span class="result-badge result-badge--miss">하트 소진</span>
          ${isRecord ? '<span class="record-badge">새 최고 기록</span>' : ''}
        </div>
        <h2 class="summary__title">${title}</h2>
        <p class="summary__desc">${desc}</p>
        <div class="summary-stats summary-stats--4">
          <div><span>이은 브랜드</span><strong>${st.correct}<small>개</small></strong></div>
          <div><span>최고 콤보</span><strong>${st.maxCombo}<small>×</small></strong></div>
          <div><span>정답률</span><strong>${acc}<small>%</small></strong></div>
          <div><span>점수</span><strong>${formatNumber(st.score)}</strong></div>
        </div>
        <p class="summary__best">최고 기록 <b>${formatNumber(bestScore)}점</b> · 오늘의 도감 <b>${formatNumber(run.metCount)}개</b> 브랜드 기록</p>
        ${st.bridgeTotal > 0 ? `<p class="bridge-result-line" data-bridge-result>${esc(bridgeResultLine(st.bridgeCorrect, st.bridgeTotal))}</p>` : ''}
        <div class="review">
          <p class="eyebrow">이어 온 브랜드 · 속은 짝퉁</p>
          <ol class="review-list">${reviewRowsHTML(st.history)}</ol>
        </div>
        ${runInsightsHTML(run)}
        <div class="share-box">
          <code class="share-box__text" id="chain-share-text">${esc(shareText)}</code>
          <button type="button" class="primary-btn" data-action="copy-share">공유 문구 복사</button>
        </div>
        ${summaryActionsHTML(missedNames.length, { score: st.score })}
      </div>`;
  }

  function dailyPatternHTML(pattern) {
    const cells = [...pattern].map((ch) => `<span class="pattern-cell" aria-hidden="true">${ch}</span>`).join('');
    return `<div class="daily-pattern" role="img" aria-label="오늘의 결과 ${esc(pattern)}">${cells}</div>`;
  }

  function dailySummaryHTML() {
    const st = session.state;
    const pattern = dailyEmojiPattern(st.history);
    const bridge = bridgeTally(st.history);
    const result = {
      correct: st.correct,
      total: st.turns,
      score: st.score,
      pattern,
      bridgeCorrect: bridge.correct,
      bridgeTotal: bridge.total,
    };
    const record = dailyRecordResult || (typeof app.getDailyRecord === 'function' ? app.getDailyRecord() : null) || createEmptyDailyRecord();
    const streak = record.streak || 0;
    const shareText = dailyShareText(dailyDate, result, streak);
    const missedNames = [...new Set(st.history.filter((r) => !r.correct).map((r) => r.real.name))];
    const run = deriveRunInsights(st.history, engine);

    return `
      <div class="summary summary--done summary--daily">
        <div class="summary__top">
          <span class="result-badge result-badge--ok">오늘의 5문제 완료</span>
          <span class="record-badge">${esc(dailyDate)} KST</span>
        </div>
        <h2 class="summary__title">${st.correct}/${st.turns} 정답 · ${formatNumber(st.score)}점</h2>
        <p class="summary__desc">매일 자정(KST)에 새 5문제가 열려요. 같은 날짜에는 누구나 같은 문제를 풀어요.</p>
        ${dailyPatternHTML(pattern)}
        ${bridge.line ? `<p class="bridge-result-line" data-bridge-result><span class="bridge-mini-tag">STEP 2</span>${esc(bridge.line)}</p>` : ''}
        <div class="daily-streak-row">
          <div><span>연속 도전</span><strong>${streak}일</strong></div>
          <div><span>다음 문제까지</span><strong data-daily-countdown>${formatCountdown(msUntilNextKstMidnight())}</strong></div>
        </div>
        <p class="summary__best">최고 기록 <b>${formatNumber(Math.max(record.best || 0, 0))}점</b> · 연속 기록은 이 기기에 저장돼요</p>
        <div class="review">
          <p class="eyebrow">오늘의 5문제 되돌아보기</p>
          <ol class="review-list">${reviewRowsHTML(st.history)}</ol>
        </div>
        ${runInsightsHTML(run)}
        <div class="share-box">
          <code class="share-box__text" id="daily-share-text">${esc(shareText)}</code>
          <button type="button" class="primary-btn" data-action="copy-share">결과 공유 문구 복사</button>
        </div>
        ${summaryActionsHTML(missedNames.length, { daily: true, dailyKey: dailyDate, score: st.score })}
      </div>`;
  }

  function challengeSummaryHTML() {
    const st = session.state;
    const meta = challengeMeta || { seed: '', target: null, name: null };
    const outcome = challengeOutcome(st.score, meta.target);
    const label = outcomeLabel(outcome);
    const pattern = dailyEmojiPattern(st.history);
    const bridge = bridgeTally(st.history);
    const run = deriveRunInsights(st.history, engine);
    const shareUrl = buildChallengeUrl({ seed: meta.seed, target: st.score, name: meta.name || null });
    const diff = meta.target != null ? st.score - meta.target : null;
    let title;
    let desc;
    if (outcome === 'win') {
      title = `승리! 목표 ${formatNumber(meta.target)}점 돌파 · ${formatNumber(st.score)}점`;
      desc = `같은 ${st.turns || CHALLENGE_COUNT}문제에서 목표 ${formatNumber(meta.target)}점을 ${formatNumber(diff)}점 앞섰어요. 친구에게 내 점수로 도전장을 보내 보세요.`;
    } else if (outcome === 'draw') {
      title = `무승부 · 목표와 똑같은 ${formatNumber(meta.target)}점`;
      desc = `같은 문제에서 정확히 ${formatNumber(meta.target)}점을 냈어요. 친구에게 내 점수로 도전장을 보내 보세요.`;
    } else if (outcome === 'lose') {
      title = `재도전 — 목표 ${formatNumber(meta.target)}점까지 ${formatNumber(Math.abs(diff))}점 남았어요`;
      desc = `${formatNumber(st.score)}점을 기록했어요. 같은 문제로 다시 도전하거나 친구에게 내 점수로 도전장을 보내 보세요.`;
    } else {
      title = `친구 도전 완료 · ${st.correct}/${st.turns} 정답 · ${formatNumber(st.score)}점`;
      desc = `같은 ${st.turns}문제를 모두 풀었어요. 친구에게 내 점수로 도전장을 보내 보세요.`;
    }
    const diffLabel = diff == null ? '정답률' : diff >= 0 ? '앞선 점수' : '부족한 점수';
    const diffValue = diff == null ? `${session.accuracy()}%` : `${diff >= 0 ? '+' : '−'}${formatNumber(Math.abs(diff))}`;
    return `
      <div class="summary summary--done summary--challenge" data-challenge-outcome="${esc(outcome)}">
        <div class="summary__top">
          <span class="result-badge result-badge--ok">친구 도전 완료</span>
          <span class="record-badge">도전장 ${esc(meta.seed)}</span>
        </div>
        <span class="challenge-outcome challenge-outcome--${esc(outcome)}">${esc(label)}</span>
        <h2 class="summary__title">${esc(title)}</h2>
        <p class="summary__desc">${esc(desc)}</p>
        ${dailyPatternHTML(pattern)}
        ${bridge.line ? `<p class="bridge-result-line" data-bridge-result><span class="bridge-mini-tag">STEP 2</span>${esc(bridge.line)}</p>` : ''}
        <div class="summary-stats summary-stats--4">
          <div><span>내 점수</span><strong>${formatNumber(st.score)}</strong></div>
          <div><span>목표</span><strong>${meta.target != null ? formatNumber(meta.target) : '–'}</strong></div>
          <div><span>정답</span><strong>${st.correct}<small>/${st.turns}</small></strong></div>
          <div><span>${esc(diffLabel)}</span><strong>${esc(diffValue)}</strong></div>
        </div>
        <div class="share-box">
          <code class="share-box__text" id="challenge-share-url">${esc(shareUrl)}</code>
          <button type="button" class="primary-btn" data-action="share-challenge" data-seed="${esc(meta.seed)}" data-target="${esc(st.score)}" data-name="${esc(meta.name || '')}">친구에게 내 점수로 도전장 보내기</button>
        </div>
        <div class="review">
          <p class="eyebrow">친구 도전 되돌아보기</p>
          <ol class="review-list">${reviewRowsHTML(st.history)}</ol>
        </div>
        ${runInsightsHTML(run)}
        <div class="summary-actions summary-actions--grid">
          <button type="button" class="secondary-btn secondary-btn--wide" data-action="restart-challenge">같은 문제로 다시 도전</button>
          <button type="button" class="secondary-btn secondary-btn--wide" data-action="exit-challenge">무한 도전으로 돌아가기</button>
        </div>
      </div>`;
  }

  function drillSummaryHTML() {
    const st = session.state;
    const missedNames = [...new Set(st.history.filter((r) => !r.correct).map((r) => r.real.name))];
    const run = deriveRunInsights(st.history, engine);
    const label = drillMeta?.title || '집중 도전';
    const sub = drillMeta?.category ? `‘${esc(drillMeta.category)}’ 카테고리 브랜드만 모아 풀었어요.` : '방금 틀린 브랜드만 다시 풀었어요.';

    return `
      <div class="summary summary--done summary--drill">
        <div class="summary__top">
          <span class="result-badge result-badge--ok">집중 도전 완료</span>
          <span class="record-badge">${esc(label)}</span>
        </div>
        <h2 class="summary__title">${st.correct}/${st.turns} 정답 · ${formatNumber(st.score)}점</h2>
        <p class="summary__desc">${sub}</p>
        <div class="summary-stats summary-stats--4">
          <div><span>정답</span><strong>${st.correct}<small>/${st.turns}</small></strong></div>
          <div><span>정답률</span><strong>${session.accuracy()}<small>%</small></strong></div>
          <div><span>최고 콤보</span><strong>${st.maxCombo}<small>×</small></strong></div>
          <div><span>점수</span><strong>${formatNumber(st.score)}</strong></div>
        </div>
        <div class="review">
          <p class="eyebrow">집중 도전 되돌아보기</p>
          <ol class="review-list">${reviewRowsHTML(st.history)}</ol>
        </div>
        ${runInsightsHTML(run)}
        <div class="share-box">
          <code class="share-box__text" id="drill-share-text">${esc(`브랜드 말잇기 ${label} ${st.correct}/${st.turns} · ${st.score}점 · 출처: GenRank.com`)}</code>
          <button type="button" class="primary-btn" data-action="copy-share">공유 문구 복사</button>
        </div>
        ${summaryActionsHTML(missedNames.length, { drill: true, score: st.score })}
      </div>`;
  }

  function renderDailyDone(record) {
    const lr = record.lastResult || { correct: 0, total: DAILY_COUNT, score: 0, pattern: '' };
    const shareText = dailyShareText(dailyDate, lr, record.streak || 0);
    const theme = pickDailyTheme(engine, dailyDate || kstDateKey());
    const doneScore = Math.max(0, Math.floor(Number(lr.score) || 0));
    const themeBrand = theme?.brand || null;
    const doneBridgeTotal = Math.max(0, Math.floor(Number(lr.bridgeTotal) || 0));
    const doneBridgeLine = doneBridgeTotal > 0 ? bridgeResultLine(lr.bridgeCorrect, doneBridgeTotal) : '';
    root.innerHTML = `
      <div class="game-card chain-card">
        <div class="summary summary--done summary--daily-done">
          <div class="summary__top">
            <span class="result-badge result-badge--ok">오늘 완료</span>
            <span class="record-badge">${esc(lr.date || dailyDate)} KST</span>
          </div>
          <h2 class="summary__title">오늘의 5문제를 이미 풀었어요</h2>
          <p class="summary__desc">${lr.correct}/${lr.total} 정답 · ${formatNumber(lr.score)}점 · 매일 자정(KST)에 새 문제가 열려요.</p>
          ${dailyPatternHTML(lr.pattern || '')}
          ${doneBridgeLine ? `<p class="bridge-result-line" data-bridge-result><span class="bridge-mini-tag">STEP 2</span>${esc(doneBridgeLine)}</p>` : ''}
          <div class="daily-streak-row">
            <div><span>연속 도전</span><strong>${record.streak || 0}일</strong></div>
            <div><span>다음 문제까지</span><strong data-daily-countdown>${formatCountdown(msUntilNextKstMidnight())}</strong></div>
          </div>
          <div class="share-box">
            <code class="share-box__text" id="daily-share-text">${esc(shareText)}</code>
            <button type="button" class="primary-btn" data-action="copy-share">결과 공유 문구 복사</button>
          </div>
          <div class="next-step" data-next-step>
            <div class="next-step__head">
              <p class="next-step__title">다음에 뭘 할까요?</p>
              <p class="next-step__lead">1번을 누르면 오늘과 같은 5문제 링크가 복사돼요. 친구가 열면 내 점수 ${formatNumber(doneScore)}점과 겨뤄요.</p>
            </div>
            <div class="funnel" data-funnel>
              <button type="button" class="primary-btn funnel__primary" data-action="share-challenge" data-seed="${esc(defaultChallengeSeed(dailyDate || kstDateKey()))}" data-target="${esc(doneScore)}"><span class="step-num" aria-hidden="true">1</span>친구에게 같은 문제 보내기 (${formatNumber(doneScore)}점)</button>
              ${themeBrand ? `<button type="button" class="secondary-btn funnel__secondary" data-action="chain-calc" data-brand="${esc(themeBrand.name)}"><span class="step-num step-num--soft" aria-hidden="true">2</span>오늘의 테마 브랜드로 체인 계산</button>` : ''}
              <div class="funnel__links">
                ${themeBrand ? `<a class="funnel__link" ${linkAttrs(themeBrand.url)}>오늘의 테마 브랜드 ‘${esc(themeBrand.name)}’ GenRank에서 보기 ↗</a>` : ''}
                <button type="button" class="funnel__link" data-open-data>발견 리포트 전체 보기 →</button>
                <a class="funnel__link funnel__link--guide" href="/guide">플레이 방법·점수 공식 보기 →</a>
              </div>
            </div>
          </div>
          <div class="summary-more">
            <p class="summary-more__label">더 해보기</p>
            <div class="summary-actions summary-actions--grid">
              <button type="button" class="secondary-btn" data-action="restart-daily">한 번 더 풀기</button>
              <button type="button" class="secondary-btn" data-action="request-infinite">무한 도전</button>
            </div>
          </div>
        </div>
      </div>`;
  }

  function hudHTML(st) {
    const practicing = Boolean(practice && practice.active);
    let first;
    if (practicing) {
      first = `<div class="stat">
            <span class="stat__label">문항</span>
            <strong class="stat__value" id="${pid('game-progress')}">연습</strong>
          </div>`;
    } else if (currentMode === 'infinite') {
      first = `<div class="stat">
            <span class="stat__label">하트</span>
            <strong class="stat__value stat__value--hearts" id="${pid('game-hearts')}" aria-label="하트 ${st.hearts}/${st.maxHearts} 남음">${heartsHTML(st.hearts, st.maxHearts)}</strong>
          </div>`;
    } else {
      const qn = Math.min(st.queueTotal, st.turns + (st.phase === 'choosing' ? 1 : 0));
      first = `<div class="stat">
            <span class="stat__label">${currentMode === 'drill' ? '진행' : '문항'}</span>
            <strong class="stat__value" id="${pid('game-progress')}">${qn}<small>/${st.queueTotal}</small></strong>
          </div>`;
    }
    return `
        <div class="hud ${practicing ? 'hud--practice' : ''}"${practicing ? ' data-practice-hud' : ''}>
          ${first}
          <div class="stat"><span class="stat__label">점수</span><strong class="stat__value" id="${pid('game-score')}">${formatNumber(st.score)}</strong></div>
          <div class="stat"><span class="stat__label">콤보</span><strong class="stat__value ${st.combo >= 2 ? 'is-hot' : ''}" id="${pid('game-combo')}">${st.combo}<small>×</small></strong></div>
          <div class="stat stat--timer"><span class="stat__label">남은 시간</span><strong class="stat__value ${practicing ? 'stat__value--off' : ''}" id="${pid('game-time')}">${practicing ? 'OFF' : `${Math.max(0, Math.ceil(remaining))}<small>초</small>`}</strong></div>
        </div>
        <div class="timer-bar ${practicing ? 'timer-bar--off' : ''}" aria-hidden="true"><span class="timer-bar__fill" id="${pid('game-timer-fill')}"></span></div>`;
  }

  function render({ focus = false } = {}) {
    if (!session) return;
    const st = session.state;
    const over = st.status === 'over';
    const practicing = Boolean(practice && practice.active);
    const strip = st.chain.length
      ? `<ol class="chain-strip" id="${pid('chain-strip')}" aria-label="이어 온 브랜드">${chainStripHTML()}</ol>`
      : '';
    const body = over ? summaryHTML() : practicing ? practiceAreaHTML() : playAreaHTML();
    const html = `
      <div class="game-card chain-card">
        ${challengeBannerHTML()}
        ${hudHTML(st)}
        ${strip}
        ${body}
      </div>`;
    root.innerHTML = html;
    syncTimerView();
    const stripEl = root.querySelector(`#${pid('chain-strip')}`);
    if (stripEl) {
      stripEl.scrollLeft = stripEl.scrollWidth;
      stripEl.classList.toggle('is-scrolled', stripEl.scrollLeft > 4);
    }
    if (focus) {
      const btn = root.querySelector('.reveal-panel [data-action="advance"]');
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  // ---- events ------------------------------------------------------------

  function restartCurrent() {
    if (currentMode === 'daily') startDaily(dailyDate || kstDateKey());
    else if (currentMode === 'drill') startDrill(drillMeta?.names || [], drillMeta || {});
    else if (currentMode === 'challenge') startChallenge(challengeMeta || {});
    else newGame();
  }

  function onClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl && root.contains(actionEl)) {
      const action = actionEl.getAttribute('data-action');
      if (action === 'choose') {
        choose(Number(actionEl.getAttribute('data-index')));
        return;
      }
      if (action === 'practice-choose') {
        practiceChoose(Number(actionEl.getAttribute('data-index')));
        return;
      }
      if (action === 'practice-skip' || action === 'practice-start') {
        practiceFinish();
        return;
      }
      if (action === 'advance') {
        clearPendingAdvance();
        doAdvance();
        return;
      }
      if (action === 'restart') {
        restartCurrent();
        return;
      }
      if (action === 'chain-calc') {
        const brand = actionEl.getAttribute('data-brand') || '';
        if (typeof app.openChainCalc === 'function') app.openChainCalc(brand || null);
        return;
      }
      if (action === 'restart-daily') {
        startDaily(dailyDate || kstDateKey());
        return;
      }
      if (action === 'retry-missed') {
        if (!session) return;
        const missed = [...new Set(session.state.history.filter((r) => !r.correct).map((r) => r.real.name))];
        startDrill(missed, { kind: 'missed', title: '틀린 브랜드 다시 도전' });
        return;
      }
      if (action === 'weak-category') {
        const cat = actionEl.getAttribute('data-category') || '기타';
        const names = pickCategoryBrands(engine, cat, 5, `cat-${Date.now()}-${Math.random()}`).map((b) => b.name);
        startDrill(names.length ? names : engine.brands.slice(0, 5).map((b) => b.name), {
          kind: 'category',
          title: '약한 카테고리 집중 도전',
          category: cat,
        });
        return;
      }
      if (action === 'go-daily') {
        if (typeof app.switchTab === 'function') app.switchTab('daily');
        return;
      }
      if (action === 'request-infinite') {
        if (typeof app.requestInfinite === 'function') app.requestInfinite();
        return;
      }
      if (action === 'copy-share') {
        const text = root.querySelector('.share-box__text')?.textContent || '';
        shareOrCopy({ text }).then((result) => {
          if (result === 'shared') toast('공유했어요.');
          else if (result === 'copied') toast('공유 문구를 복사했어요.');
          else if (result === 'failed') toast('복사하지 못했어요. 문구를 길게 눌러 복사해 주세요.');
        });
        return;
      }
      if (action === 'share-challenge') {
        const seed = actionEl.getAttribute('data-seed') || defaultChallengeSeed(kstDateKey());
        const tRaw = actionEl.getAttribute('data-target');
        const target = tRaw != null && tRaw !== '' && Number.isFinite(Number(tRaw)) ? Number(tRaw) : null;
        const name = actionEl.getAttribute('data-name') || null;
        let url = null;
        try {
          url = buildChallengeUrl({ seed, target, name });
        } catch {
          url = null;
        }
        if (!url) {
          toast('도전장 링크를 만들지 못했어요.');
          return;
        }
        shareOrCopy({
          title: '브랜드 말잇기 도전장',
          text: target != null ? `같은 5문제로 승부! 목표 ${formatNumber(target)}점` : '같은 5문제로 승부!',
          url,
          copyText: url,
        }).then((result) => {
          if (result === 'shared') toast('공유했어요.', 2400);
          else if (result === 'copied') toast(`도전장 링크를 복사했어요 — ${target != null ? `목표 ${formatNumber(target)}점, ` : ''}같은 5문제로 친구와 승부!`, 2600);
          else if (result === 'failed') toast(`링크를 복사하지 못했어요: ${url}`, 5000);
        });
        return;
      }
      if (action === 'restart-challenge') {
        if (challengeMeta) startChallenge(challengeMeta);
        return;
      }
      if (action === 'exit-challenge') {
        exitChallenge();
        return;
      }
    }
  }

  function onChange(event) {
    if (event.target && event.target.id === pid('game-dueum')) {
      toggleDueum(event.target.checked);
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);

  // ---- external control --------------------------------------------------

  function setActive(next) {
    active = next;
    if (active) {
      if (dailyDoneVisible) {
        startCountdownTicker();
        return;
      }
      if (!session) return;
      render();
      const st = session.state;
      if (st.status === 'playing' && st.phase === 'choosing') startTimer();
      else if (st.status === 'playing' && st.phase === 'revealed' && st.reveal && st.reveal.correct && !st.reveal.isBridge) {
        scheduleAdvance(st.reveal.deadEnd ? ADVANCE_DEADEND_MS : ADVANCE_CORRECT_MS);
      } else if (st.status === 'over' && currentMode === 'daily') {
        startCountdownTicker();
      }
    } else {
      pauseTimer();
      clearPendingAdvance();
      stopCountdown();
    }
  }

  if (autoStart) newGame();

  return {
    setActive,
    newGame,
    startDaily,
    startChallenge,
    exitChallenge,
    startDrill,
    openDaily,
    restartCurrent,
    getState: () => session?.state || null,
    getMode: () => currentMode,
    getChallenge: () => challengeMeta,
  };
}
