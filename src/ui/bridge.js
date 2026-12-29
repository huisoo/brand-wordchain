// 중간말잇기 (5-round bridge quiz) view controller.

import {
  BRIDGE_SECONDS,
  BRIDGE_ROUNDS,
  dailySeed,
  formatNumber,
} from '../engine.js';
import {
  esc,
  icon,
  deltaHTML,
  linkAttrs,
  brandCardHTML,
  roParticle,
  copyToClipboard,
  toast,
} from './dom.js';

const BEST_KEY = 'bw:bridgeBest';

export function mountBridge(root, engine, app) {
  let state = null;
  let timerHandle = null;
  let active = true;
  let attempt = 0;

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
      // ignore storage errors (private mode)
    }
  }

  function currentPuzzle() {
    return state.puzzles[state.index];
  }

  // ---- lifecycle ---------------------------------------------------------

  function startSession({ nextAttempt = false } = {}) {
    stopTimer();
    if (nextAttempt) attempt += 1;
    const baseSeed = dailySeed(new Date());
    const seed = attempt === 0 ? baseSeed : `${baseSeed}-r${attempt}`;
    let puzzles = engine.generateBridgeSession(seed, { count: BRIDGE_ROUNDS });
    if (!puzzles.length) puzzles = engine.generateBridgeSession(`${seed}-fallback`, { count: BRIDGE_ROUNDS });
    state = {
      phase: 'playing',
      seed,
      attempt,
      puzzles,
      index: 0,
      score: 0,
      correctCount: 0,
      streak: 0,
      maxStreak: 0,
      hintsShown: 0,
      remaining: BRIDGE_SECONDS,
      deadline: 0,
      inputValue: '',
      feedback: null,
      roundResult: null,
      history: [],
      isRecord: false,
      best: readBest(),
    };
    render();
    if (active) startTimer();
  }

  // ---- timer -------------------------------------------------------------

  function startTimer() {
    stopTimer();
    if (!state || state.phase !== 'playing') return;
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
    if (!state || state.phase !== 'playing') {
      stopTimer();
      return;
    }
    if (timerHandle) {
      state.remaining = Math.max(0, (state.deadline - Date.now()) / 1000);
      stopTimer();
    }
  }

  function tick() {
    if (!state || state.phase !== 'playing') return;
    state.remaining = Math.max(0, (state.deadline - Date.now()) / 1000);
    syncTimerView();
    if (state.remaining <= 0) endRound({ correct: false, timedOut: true });
  }

  function syncTimerView() {
    if (!state) return;
    const secs = Math.max(0, Math.ceil(state.remaining));
    const timeEl = root.querySelector('#bridge-time');
    if (timeEl) timeEl.innerHTML = `${secs}<small>초</small>`;
    const fill = root.querySelector('#bridge-timer-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (state.remaining / BRIDGE_SECONDS) * 100))}%`;
    const hud = root.querySelector('.hud');
    if (hud) hud.classList.toggle('is-urgent', state.phase === 'playing' && state.remaining <= 10);
  }

  // ---- flow --------------------------------------------------------------

  function submitCurrent() {
    if (!state || state.phase !== 'playing') return;
    const puzzle = currentPuzzle();
    const res = engine.checkBridgeAnswer(puzzle, state.inputValue, { dueum: true });
    if (res.ok) {
      endRound({ correct: true, brand: res.brand });
      return;
    }
    if (res.reason === 'wrong-start' || res.reason === 'wrong-end') {
      endRound({ correct: false, missMessage: res.message });
      return;
    }
    state.feedback = { tone: 'error', text: res.message };
    render({ focus: true, shake: true });
  }

  function endRound({ correct = false, brand = null, timedOut = false, skipped = false, missMessage = '' }) {
    if (!state || state.phase !== 'playing') return;
    stopTimer();
    const puzzle = currentPuzzle();
    const remainingSec = Math.max(0, state.remaining);
    const hintsUsed = state.hintsShown;
    let points;
    if (correct) {
      state.streak += 1;
      state.maxStreak = Math.max(state.maxStreak, state.streak);
      state.correctCount += 1;
      points = engine.scoreBridgeRound({ correct: true, remainingSec, hintsUsed, streak: state.streak });
      state.score += points.total;
    } else {
      state.streak = 0;
      points = engine.scoreBridgeRound({ correct: false });
    }
    const accepted = brand || puzzle.answer;
    const allAnswers = engine.bridgeCandidates(puzzle.left, puzzle.right, { dueum: true });
    const alternatives = allAnswers.filter((a) => a.name !== accepted.name).slice(0, 4);
    state.roundResult = {
      puzzle,
      correct,
      accepted,
      alternatives,
      points,
      remainingSec,
      hintsUsed,
      timedOut,
      skipped,
      missMessage,
    };
    state.history.push({
      puzzle,
      correct,
      accepted,
      timedOut,
      skipped,
      points: points.total,
    });
    state.phase = 'revealed';
    state.feedback = null;
    render();
    const panel = root.querySelector('.reveal-panel');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function nextRound() {
    if (!state) return;
    if (state.index + 1 >= state.puzzles.length) {
      finishSession();
      return;
    }
    state.index += 1;
    state.phase = 'playing';
    state.inputValue = '';
    state.feedback = null;
    state.roundResult = null;
    state.hintsShown = 0;
    state.remaining = BRIDGE_SECONDS;
    render({ focus: active });
    if (active) startTimer();
  }

  function finishSession() {
    stopTimer();
    state.phase = 'over';
    state.remaining = 0;
    const best = readBest();
    const isRecord = state.score > 0 && (!best || state.score > (best.score || 0));
    if (isRecord) {
      writeBest({
        score: state.score,
        correct: state.correctCount,
        at: new Date().toISOString(),
      });
      state.best = readBest();
      if (typeof app.onRecord === 'function') app.onRecord();
    }
    state.isRecord = isRecord;
    render();
    const panel = root.querySelector('.summary');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function useHint() {
    if (!state || state.phase !== 'playing') return;
    if (state.hintsShown >= 3) return;
    const next = state.hintsShown + 1;
    if (next === 3) {
      state.hintsShown = 3;
      endRound({ correct: false, skipped: true });
      return;
    }
    state.hintsShown = next;
    state.feedback = null;
    render({ focus: true });
  }

  // ---- rendering ---------------------------------------------------------

  function highlightSyllables(name, part) {
    const chars = [...name];
    return chars.map((ch, i) => {
      const isFirst = i === 0;
      const isLast = i === chars.length - 1;
      const mark = (part === 'first' && isFirst)
        || (part === 'last' && isLast)
        || (part === 'both' && (isFirst || isLast));
      return mark ? `<mark class="syl">${esc(ch)}</mark>` : esc(ch);
    }).join('');
  }

  function centerTileHTML(puzzle, revealed, roundResult) {
    if (!revealed) {
      return `
        <div class="bridge-tile bridge-tile--blank">
          <span class="bridge-tile__role">가운데 정답</span>
          <strong class="bridge-tile__name bridge-tile__name--blank">?</strong>
          <span class="bridge-tile__meta">왼쪽 끝 글자로 시작 → 오른쪽 첫 글자로 끝</span>
        </div>`;
    }
    const ans = roundResult ? roundResult.accepted : puzzle.answer;
    const cls = roundResult && roundResult.correct ? 'is-correct' : 'is-miss';
    return `
      <a class="bridge-tile bridge-tile--answer ${cls}" ${linkAttrs(ans.url)}>
        <span class="bridge-tile__role">정답 · ${esc(ans.catName)}</span>
        <strong class="bridge-tile__name">${highlightSyllables(ans.name, 'both')}</strong>
        <span class="bridge-tile__meta">GenRank #${esc(ans.rank)} ${deltaHTML(ans)} · 주간 점수 ${formatNumber(ans.score)}</span>
        <span class="bridge-tile__go" aria-hidden="true">${icon('external', 14)}</span>
      </a>`;
  }

  function boardHTML(puzzle) {
    const revealed = state.phase !== 'playing';
    const leftLast = puzzle.left.name[puzzle.left.name.length - 1];
    const rightFirst = puzzle.right.name[0];
    return `
      <div class="bridge-board" aria-label="중간말잇기 문제">
        <a class="bridge-tile bridge-tile--edge" ${linkAttrs(puzzle.left.url)}>
          <span class="bridge-tile__role">왼쪽 브랜드</span>
          <strong class="bridge-tile__name">${highlightSyllables(puzzle.left.name, 'last')}</strong>
          <span class="bridge-tile__meta">${esc(puzzle.left.catName)} · GenRank #${esc(puzzle.left.rank)} ${deltaHTML(puzzle.left)}</span>
          <span class="bridge-tile__go" aria-hidden="true">${icon('external', 14)}</span>
        </a>
        <div class="bridge-connector" aria-hidden="true">
          <span class="bridge-connector__line"></span>
          <span class="bridge-connector__label">‘${esc(leftLast)}’${roParticle(leftLast)} 시작</span>
          <span class="bridge-connector__line"></span>
        </div>
        ${centerTileHTML(puzzle, revealed, state.roundResult)}
        <div class="bridge-connector" aria-hidden="true">
          <span class="bridge-connector__line"></span>
          <span class="bridge-connector__label">‘${esc(rightFirst)}’${roParticle(rightFirst)} 끝</span>
          <span class="bridge-connector__line"></span>
        </div>
        <a class="bridge-tile bridge-tile--edge" ${linkAttrs(puzzle.right.url)}>
          <span class="bridge-tile__role">오른쪽 브랜드</span>
          <strong class="bridge-tile__name">${highlightSyllables(puzzle.right.name, 'first')}</strong>
          <span class="bridge-tile__meta">${esc(puzzle.right.catName)} · GenRank #${esc(puzzle.right.rank)} ${deltaHTML(puzzle.right)}</span>
          <span class="bridge-tile__go" aria-hidden="true">${icon('external', 14)}</span>
        </a>
      </div>`;
  }

  function playHTML(puzzle) {
    const hints = engine.bridgeHints(puzzle);
    const fb = state.feedback;
    const hintLabel = state.hintsShown === 0 ? '힌트 보기' : state.hintsShown === 1 ? '두 번째 힌트' : '정답 공개';
    const hintSteps = hints.map((h, i) => `
      <li class="hint-step ${i < state.hintsShown ? 'is-open' : ''} ${i === 2 ? 'hint-step--final' : ''}">
        <span class="hint-step__num">${i + 1}</span>
        <span class="hint-step__body">
          <span class="hint-step__label">${esc(h.label)}</span>
          <span class="hint-step__value">${i < state.hintsShown ? esc(h.value) : '잠김'}</span>
        </span>
      </li>`).join('');
    return `
      <form class="answer-form" id="bridge-form" autocomplete="off" novalidate>
        <div class="answer-field">
          <input id="bridge-input" class="answer-input" type="text" inputmode="text" enterkeyhint="done"
            placeholder="가운데 들어갈 브랜드" maxlength="12" aria-label="가운데 브랜드"
            autocomplete="off" autocapitalize="off" spellcheck="false"
            value="${esc(state.inputValue)}" />
        </div>
        <button class="primary-btn" type="submit">확인</button>
      </form>
      <p class="feedback ${fb ? 'is-visible' : ''}" id="bridge-feedback" role="status" aria-live="polite" data-tone="${fb ? fb.tone : ''}">${esc(fb ? fb.text : '')}</p>
      <div class="hint-panel">
        <div class="hint-panel__head">
          <p class="eyebrow">힌트 <span>${state.hintsShown}/3</span></p>
          <button type="button" class="ghost-chip" data-action="hint" ${state.hintsShown >= 3 ? 'disabled' : ''}>${hintLabel}</button>
        </div>
        <ol class="hint-steps">${hintSteps}</ol>
      </div>`;
  }

  function revealHTML() {
    const r = state.roundResult;
    if (!r) return '';
    const p = r.puzzle;
    const isLast = state.index + 1 >= state.puzzles.length;
    const badge = r.correct ? '정답' : r.timedOut ? '시간 초과' : r.skipped ? '정답 공개' : '아쉬워요';
    const title = r.correct ? `‘${esc(r.accepted.name)}’ 정답!` : `정답은 ‘${esc(p.answer.name)}’`;
    let desc;
    if (r.correct) {
      desc = r.hintsUsed === 0
        ? '힌트 없이 정확히 찾았어요.'
        : r.hintsUsed === 1
          ? '힌트 하나로 정답을 찾았어요.'
          : '두 번째 힌트까지 쓰고 정답을 찾았어요.';
    } else if (r.timedOut) {
      desc = '30초 안에 가운데 브랜드를 찾지 못했어요.';
    } else if (r.skipped) {
      desc = '세 번째 힌트로 정답을 공개했어요.';
    } else {
      desc = r.missMessage || '가운데에 들어갈 브랜드가 아니었어요.';
    }
    const alternatives = r.alternatives.length
      ? `<div class="alternatives">
          <p class="eyebrow">다른 정답도 있어요</p>
          <div class="alt-chips">
            ${r.alternatives.map((a) => `<a class="alt-chip" ${linkAttrs(a.url)}>${esc(a.name)} <span>#${esc(a.rank)}</span> <span aria-hidden="true">↗</span></a>`).join('')}
          </div>
        </div>`
      : '';
    const pointsNote = r.correct
      ? `기본 ${r.points.base} · 시간 ${r.points.timeBonus} · 힌트 ${r.points.hintBonus} · 연속 ${r.points.streakBonus}`
      : `${r.timedOut ? '시간 초과' : r.skipped ? '힌트 공개' : '오답'} · 다음 문제에서 만회해요`;
    return `
      <div class="reveal-panel ${r.correct ? 'is-correct' : 'is-miss'}">
        <div class="reveal-head">
          <span class="result-badge ${r.correct ? 'result-badge--win' : 'result-badge--miss'}">${badge}</span>
          <h3 class="reveal-title">${title}</h3>
          <p class="reveal-desc">${esc(desc)}</p>
        </div>
        ${brandCardHTML(r.accepted, engine, { label: r.correct ? '정답 브랜드' : '정답 브랜드', tone: r.correct ? 'win' : 'miss' })}
        ${alternatives}
        <div class="round-points ${r.correct ? '' : 'is-zero'}">
          <strong>${r.points.total > 0 ? `+${r.points.total}점` : '0점'}</strong>
          <span>${pointsNote}</span>
        </div>
        <button type="button" class="primary-btn primary-btn--wide" data-action="next-round">${isLast ? '결과 보기' : '다음 문제'} <span aria-hidden="true">→</span></button>
      </div>`;
  }

  function summaryHTML() {
    const total = state.puzzles.length;
    const shareText = engine.shareBridgeText({
      correctCount: state.correctCount,
      total,
      score: state.score,
    });
    const comment = state.correctCount === total
      ? '완벽해요! 이번 주 GenRank 브랜드를 모두 꿰고 있네요.'
      : state.correctCount >= total - 1
        ? '거의 다 맞혔어요. 한 문제만 더 잡으면 만점이에요.'
        : state.correctCount >= 2
          ? '좋아요. 힌트를 적절히 섞으면 점수가 더 올라가요.'
          : '힌트를 활용해 한 번 더 도전해 보세요.';
    const review = state.history.map((h) => `
      <li class="review-item ${h.correct ? 'is-correct' : 'is-miss'}">
        <span class="review-mark" aria-hidden="true">${h.correct ? icon('check', 13) : '✕'}</span>
        <span class="review-flow">
          <a ${linkAttrs(h.puzzle.left.url)}>${esc(h.puzzle.left.name)}</a>
          <span class="review-arrow" aria-hidden="true">→</span>
          <a class="review-answer" ${linkAttrs(h.accepted.url)}>${esc(h.accepted.name)}</a>
          <span class="review-arrow" aria-hidden="true">→</span>
          <a ${linkAttrs(h.puzzle.right.url)}>${esc(h.puzzle.right.name)}</a>
        </span>
        <span class="review-pts">${h.points > 0 ? `+${h.points}` : '0'}</span>
      </li>`).join('');
    return `
      <div class="summary summary--done">
        <div class="summary__top">
          <span class="result-badge result-badge--win">${total}라운드 완료</span>
          ${state.isRecord ? '<span class="record-badge">새 최고 기록</span>' : ''}
        </div>
        <h2 class="summary__title">${state.correctCount}/${total} 정답 · ${formatNumber(state.score)}점</h2>
        <p class="summary__desc">${esc(comment)}</p>
        <div class="summary-stats">
          <div><span>정답</span><strong>${state.correctCount}<small>/${total}</small></strong></div>
          <div><span>총점</span><strong>${formatNumber(state.score)}</strong></div>
          <div><span>최고 연속</span><strong>${state.maxStreak}<small>연속</small></strong></div>
        </div>
        <div class="review">
          <p class="eyebrow">라운드 되돌아보기</p>
          <ol class="review-list">${review}</ol>
        </div>
        <div class="share-box">
          <code class="share-box__text" id="bridge-share-text">${esc(shareText)}</code>
          <button type="button" class="primary-btn" data-action="copy-share">공유 문구 복사</button>
        </div>
        <div class="summary-actions">
          <button type="button" class="secondary-btn" data-action="restart">다시 도전</button>
        </div>
      </div>`;
  }

  function render({ focus = false, shake = false } = {}) {
    if (!state) return;
    const puzzle = currentPuzzle();
    const over = state.phase === 'over';
    const html = `
      <div class="game-card bridge-card ${shake ? 'is-shaking' : ''}">
        <div class="hud">
          <div class="stat"><span class="stat__label">라운드</span><strong class="stat__value" id="bridge-round">${state.index + 1}<small>/${state.puzzles.length}</small></strong></div>
          <div class="stat"><span class="stat__label">정답</span><strong class="stat__value" id="bridge-correct">${state.correctCount}</strong></div>
          <div class="stat"><span class="stat__label">연속</span><strong class="stat__value ${state.streak >= 2 ? 'is-hot' : ''}" id="bridge-streak">${state.streak}<small>×</small></strong></div>
          <div class="stat"><span class="stat__label">점수</span><strong class="stat__value" id="bridge-score">${formatNumber(state.score)}</strong></div>
          <div class="stat stat--timer"><span class="stat__label">남은 시간</span><strong class="stat__value" id="bridge-time">${Math.max(0, Math.ceil(state.remaining))}<small>초</small></strong></div>
        </div>
        <div class="timer-bar" aria-hidden="true"><span class="timer-bar__fill" id="bridge-timer-fill"></span></div>
        ${over ? summaryHTML() : `
          ${boardHTML(puzzle)}
          ${state.phase === 'playing' ? playHTML(puzzle) : revealHTML()}
        `}
      </div>`;
    root.innerHTML = html;
    syncTimerView();
    if (focus) {
      const input = root.querySelector('#bridge-input');
      if (input) input.focus({ preventScroll: true });
    }
    if (shake) {
      const card = root.querySelector('.bridge-card');
      if (card) window.setTimeout(() => card.classList.remove('is-shaking'), 400);
    }
  }

  // ---- events ------------------------------------------------------------

  function onClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl || !root.contains(actionEl)) return;
    const action = actionEl.getAttribute('data-action');
    if (action === 'hint') {
      useHint();
    } else if (action === 'next-round') {
      nextRound();
    } else if (action === 'restart') {
      startSession({ nextAttempt: true });
    } else if (action === 'copy-share') {
      const text = root.querySelector('#bridge-share-text')?.textContent || '';
      copyToClipboard(text).then((ok) => {
        toast(ok ? '공유 문구를 복사했어요.' : '복사하지 못했어요. 문구를 길게 눌러 복사해 주세요.');
      });
    }
  }

  function onInput(event) {
    if (event.target && event.target.id === 'bridge-input') {
      state.inputValue = event.target.value;
      const fb = root.querySelector('#bridge-feedback');
      if (fb) {
        fb.textContent = '';
        fb.classList.remove('is-visible');
        fb.setAttribute('data-tone', '');
      }
    }
  }

  function onSubmit(event) {
    if (event.target && event.target.id === 'bridge-form') {
      event.preventDefault();
      submitCurrent();
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('submit', onSubmit);

  // ---- external control --------------------------------------------------

  function setActive(next) {
    active = next;
    if (!state) return;
    if (active) {
      render();
      if (state.phase === 'playing') startTimer();
    } else {
      pauseTimer();
    }
  }

  startSession();

  return { setActive, restart: () => startSession({ nextAttempt: true }), getState: () => state };
}
