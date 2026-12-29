// 브랜드 말잇기 — 삼지선다 끝말잇기 view controller (the one and only mode).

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
  copyToClipboard,
  toast,
  roParticle,
  linkAttrs,
} from './dom.js';

const BEST_KEY = 'bw:chainBest';
const ADVANCE_CORRECT_MS = 900;
const ADVANCE_DEADEND_MS = 1500;

export function mountGame(root, engine, app) {
  let session = null;
  let timerHandle = null;
  let pendingAdvance = null;
  let active = true;
  let remaining = TURN_SECONDS;
  let deadline = 0;
  let best = null;
  let isRecord = false;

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
    const seed = `${Date.now()}-${Math.random()}`;
    session = createSession(engine, {
      seed,
      dueum: app.dueum,
      maxHearts: MAX_HEARTS,
      turnSeconds: TURN_SECONDS,
    });
    remaining = TURN_SECONDS;
    best = readBest();
    isRecord = false;
    render();
    if (active) startTimer();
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
    const st = session.state;
    if (st.status !== 'playing' || st.phase !== 'choosing') return;
    remaining = Math.max(0, (deadline - Date.now()) / 1000);
    syncTimerView();
    if (remaining <= 0) handleTimeout();
  }

  function syncTimerView() {
    if (!session) return;
    const secs = Math.max(0, Math.ceil(remaining));
    const timeEl = root.querySelector('#game-time');
    if (timeEl) timeEl.innerHTML = `${secs}<small>초</small>`;
    const fill = root.querySelector('#game-timer-fill');
    if (fill) fill.style.width = `${Math.max(0, Math.min(100, (remaining / TURN_SECONDS) * 100))}%`;
    const hud = root.querySelector('.hud');
    if (hud) hud.classList.toggle('is-urgent', session.state.phase === 'choosing' && remaining <= 5);
  }

  // ---- game flow ---------------------------------------------------------

  function choose(index) {
    if (!session) return;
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
    render({ focus: !reveal.correct });
    if (reveal.correct) {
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
    remaining = TURN_SECONDS;
    render();
    if (active) startTimer();
  }

  function finishGame() {
    stopTimer();
    clearPendingAdvance();
    const st = session.state;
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
    render();
    const panel = root.querySelector('.summary');
    if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function toggleDueum(checked) {
    app.setDueum(checked);
    if (session) session.setDueum(checked);
    toast(checked ? '두음법칙 켜짐 · 다음 글자부터 적용돼요.' : '두음법칙 꺼짐 · 다음 글자부터 적용돼요.');
    render();
  }

  // ---- rendering ---------------------------------------------------------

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
          : item.role === 'bonus' ? '한방' : '정답';
      const dead = engine.isDeadEnd(b.name);
      const points = item.role === 'player' && item.points
        ? `<span class="chain-points">+${item.points}</span>`
        : '';
      const bonus = item.bonus
        ? `<span class="oneshot-badge">한방 +${item.bonus}</span>`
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
              <span class="chain-badges">${missed}${bonus}${points}</span>
            </div>
            <div class="chain-card__meta">${metaHTML(b, { deadEnd: dead })}</div>
          </div>
        </li>`;
    }).join('');
  }

  function promptHTML(turn) {
    const target = turn.syllable;
    return `
      <div class="chain-prompt">
        <div class="syllable-tile" aria-hidden="true">${esc(target)}</div>
        <div class="prompt-copy">
          <p class="eyebrow">삼지선다 · 진짜는 1개</p>
          <p class="prompt-q"><strong>‘${esc(target)}’</strong>${roParticle(target)} 시작하는 진짜 브랜드는?</p>
        </div>
      </div>`;
  }

  function choicesHTML(turn, reveal) {
    const revealed = Boolean(reveal);
    return `<div class="choice-list ${revealed ? 'is-revealed' : ''}" role="group" aria-label="진짜 브랜드 고르기">${
      turn.choices.map((choice, i) => {
        const letter = choice.id;
        if (!revealed) {
          return `
            <button type="button" class="choice-card" data-action="choose" data-index="${i}">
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
      ? `15초 안에 고르지 못했어요. 진짜 ‘${esc(reveal.real.name)}’의 끝 글자로 이어서 계속해요.`
      : `‘${esc(reveal.pickedName)}’은(는) 짝퉁이었어요. 진짜 ‘${esc(reveal.real.name)}’의 끝 글자로 이어서 계속해요.`;
    const next = reveal.gameOver ? '결과 보기' : '계속하기';
    return `
      <div class="reveal-panel is-miss">
        <div class="reveal-head">
          <span class="result-badge result-badge--miss">${badge}</span>
          <h3 class="reveal-title">${title}</h3>
          <p class="reveal-desc">${desc}</p>
        </div>
        ${brandCardHTML(reveal.real, engine, { label: '진짜 브랜드', tone: 'miss' })}
        <div class="round-points is-zero">
          <strong>하트 ${reveal.heartsLeft}/${session.state.maxHearts}</strong>
          <span>${reveal.gameOver ? '하트를 모두 잃었어요. 결과를 확인해 보세요.' : '다음 문제에서 콤보를 다시 쌓아 보세요.'}</span>
        </div>
        <button type="button" class="primary-btn primary-btn--wide" data-action="advance">${next} <span aria-hidden="true">→</span></button>
      </div>`;
  }

  function playAreaHTML() {
    const st = session.state;
    const turn = st.turn;
    const reveal = st.phase === 'revealed' ? st.reveal : null;
    return `
      <div class="play-area">
        ${promptHTML(turn)}
        ${choicesHTML(turn, reveal)}
        ${beatHTML(reveal)}
        ${revealPanelHTML(reveal)}
        <div class="game-options">
          <label class="switch">
            <input type="checkbox" id="game-dueum" ${app.dueum ? 'checked' : ''} />
            <span class="switch__track" aria-hidden="true"></span>
            <span class="switch__label">두음법칙 <em>리→이 · 로→노</em></span>
          </label>
          <button type="button" class="text-btn" data-action="restart">새 게임</button>
        </div>
      </div>`;
  }

  function summaryHTML() {
    const st = session.state;
    const acc = session.accuracy();
    const fooled = session.fooledFake();
    const shareText = session.shareText();
    const title = `${st.correct}개 이은 기록 · ${formatNumber(st.score)}점`;
    const desc = fooled
      ? `짝퉁 ‘${esc(fooled)}’에 속았어요. 다음엔 진짜를 골라 보세요!`
      : '짝퉁에 한 번도 안 속았어요. 완벽한 눈썰미!';
    const bestScore = best && best.score ? best.score : 0;
    const rows = st.history.map((row) => {
      const iconMark = row.correct ? '✓' : row.timedOut ? '⏱' : '✕';
      const tag = row.correct
        ? (row.deadEnd ? '<span class="oneshot-badge">한방 +100</span>' : '')
        : row.timedOut
          ? '<span class="fooled-tag">시간 초과</span>'
          : `<span class="fooled-tag">‘${esc(row.pickedName)}’에 속음</span>`;
      const fakes = row.correct ? '' : `<small class="review-fakes">짝퉁: ${esc(row.fakeNames.join(' · '))}</small>`;
      return `
        <li class="review-item ${row.correct ? 'is-correct' : 'is-miss'}">
          <span class="review-mark" aria-hidden="true">${iconMark}</span>
          <span class="review-flow">
            <a class="review-answer" ${linkAttrs(row.real.url)} title="GenRank.com에서 보기">${esc(row.real.name)} ↗</a>
            <span class="review-meta">${esc(row.real.catName)} · #${esc(row.real.rank)}</span>
            ${tag}${fakes}
          </span>
          <span class="review-pts">${row.points + row.bonus > 0 ? `+${row.points + row.bonus}` : '0'}</span>
        </li>`;
    }).join('');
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
        <p class="summary__best">최고 기록 <b>${formatNumber(bestScore)}점</b></p>
        <div class="review">
          <p class="eyebrow">이어 온 브랜드 · 속은 짝퉁</p>
          <ol class="review-list">${rows}</ol>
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

  function render({ focus = false } = {}) {
    if (!session) return;
    const st = session.state;
    const over = st.status === 'over';
    const html = `
      <div class="game-card chain-card">
        <div class="hud">
          <div class="stat">
            <span class="stat__label">하트</span>
            <strong class="stat__value stat__value--hearts" id="game-hearts" aria-label="하트 ${st.hearts}/${st.maxHearts} 남음">${heartsHTML(st.hearts, st.maxHearts)}</strong>
          </div>
          <div class="stat"><span class="stat__label">점수</span><strong class="stat__value" id="game-score">${formatNumber(st.score)}</strong></div>
          <div class="stat"><span class="stat__label">콤보</span><strong class="stat__value ${st.combo >= 2 ? 'is-hot' : ''}" id="game-combo">${st.combo}<small>×</small></strong></div>
          <div class="stat stat--timer"><span class="stat__label">남은 시간</span><strong class="stat__value" id="game-time">${Math.max(0, Math.ceil(remaining))}<small>초</small></strong></div>
        </div>
        <div class="timer-bar" aria-hidden="true"><span class="timer-bar__fill" id="game-timer-fill"></span></div>
        <ol class="chain-strip" id="chain-strip" aria-label="이어 온 브랜드">${chainStripHTML()}</ol>
        ${over ? summaryHTML() : playAreaHTML()}
      </div>`;
    root.innerHTML = html;
    syncTimerView();
    const strip = root.querySelector('#chain-strip');
    if (strip) {
      strip.scrollLeft = strip.scrollWidth;
      strip.classList.toggle('is-scrolled', strip.scrollLeft > 4);
    }
    if (focus) {
      const btn = root.querySelector('.reveal-panel [data-action="advance"]');
      if (btn) btn.focus({ preventScroll: true });
    }
  }

  // ---- events ------------------------------------------------------------

  function onClick(event) {
    const actionEl = event.target.closest('[data-action]');
    if (actionEl && root.contains(actionEl)) {
      const action = actionEl.getAttribute('data-action');
      if (action === 'choose') {
        choose(Number(actionEl.getAttribute('data-index')));
        return;
      }
      if (action === 'advance') {
        clearPendingAdvance();
        doAdvance();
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
      }
    }
  }

  function onChange(event) {
    if (event.target && event.target.id === 'game-dueum') {
      toggleDueum(event.target.checked);
    }
  }

  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);

  // ---- external control --------------------------------------------------

  function setActive(next) {
    active = next;
    if (!session) return;
    if (active) {
      render();
      const st = session.state;
      if (st.status === 'playing' && st.phase === 'choosing') startTimer();
      else if (st.status === 'playing' && st.phase === 'revealed' && st.reveal && st.reveal.correct) {
        scheduleAdvance(st.reveal.deadEnd ? ADVANCE_DEADEND_MS : ADVANCE_CORRECT_MS);
      }
    } else {
      pauseTimer();
      clearPendingAdvance();
    }
  }

  newGame();

  return { setActive, newGame, getState: () => session?.state || null };
}
