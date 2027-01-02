// 내 브랜드 최장 체인 계산기 — panel view controller.
// Search one GenRank brand → longest chain from it, black-hole ending syllable,
// reachable brand count, "상위 N%" rarity; share link/text opens the same calculation.

import { formatNumber } from '../engine.js';
import { searchBrands, popularBrands } from '../collection.js';
import {
  buildChainShareUrl,
  chainShareText,
  computeChainCalc,
} from '../chain-calc.js';
import { esc, linkAttrs, shareOrCopy, toast } from './dom.js';
import { brandHref } from './collection.js';
import { emptyStateHTML } from './empty.js';

export function createChainCalcView(root, engine, app, getGraph = () => null) {
  const state = { query: '', brand: null, result: null, unknown: null, rendered: false };
  const popular = popularBrands(engine.brands, 5);

  function calcFor(name) {
    try {
      return computeChainCalc(engine, name, { graph: getGraph() });
    } catch {
      return null;
    }
  }

  function shellHTML() {
    return `
      <section class="panel-card calc-panel" aria-labelledby="calc-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">최장 체인 계산기 · ${formatNumber(engine.count)}개 브랜드 방향 그래프</p>
            <h2 id="calc-title">내 브랜드 최장 체인 계산기</h2>
          </div>
          <button type="button" class="text-btn calc-back" data-calc-back>← 게임으로</button>
        </div>
        <p class="panel-lead">브랜드 1개를 고르면 그 브랜드에서 출발하는 <b>가장 긴 끝말잇기 경로</b>, 끝나는 <b>블랙홀 글자</b>, <b>도달 가능한 브랜드 수</b>, 전체에서 <b>상위 N%</b>를 즉시 계산해요. 친구에게 링크로 공유할 수도 있어요.</p>
        <label class="search-field calc-search">
          <span class="sr-only">체인을 계산할 브랜드 검색</span>
          <input type="search" id="calc-search" class="search-input" placeholder="브랜드 검색 (예: 다이소, 토스, 스타벅스)" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search" />
        </label>
        <div class="calc-popular">
          <span class="calc-popular__label">인기 브랜드</span>
          <div class="calc-popular__chips">
            ${popular.map((b) => `<button type="button" class="chip chip--popular" data-calc-pick="${esc(b.name)}">${esc(b.name)}</button>`).join('')}
          </div>
        </div>
        <div id="calc-results" class="calc-results"></div>
        <p class="panel-note">계산 규칙은 게임과 같은 ‘끝 글자 → 첫 글자’ 그래프(두음법칙 ON · 자기 자신 제외)예요. 최장 체인은 결정적 상한 탐색(DFS)으로 찾고, 상위 N%는 전체 ${formatNumber(engine.count)}개 브랜드를 같은 방식으로 계산한 체인 길이 기준이에요. 데이터 출처: <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com</a>.</p>
      </section>`;
  }

  function resultHTML(calc) {
    const s = calc.start;
    const top = calc.rarity.topPct;
    const bh = calc.blackhole;
    const hidden = calc.length - calc.preview.length;
    const steps = calc.preview
      .map(
        (b, i) => `
          <li class="calc-step">
            <span class="calc-step__no" aria-hidden="true">${i + 1}</span>
            <div class="calc-step__main">
              <a class="calc-step__brand" href="${brandHref(b.slug)}">${esc(b.name)}</a>
              <span class="calc-step__meta">${esc(b.catName)} · GenRank #${esc(b.rank)}</span>
            </div>
            <a class="calc-step__ext" ${linkAttrs(b.url)} aria-label="${esc(b.name)} GenRank 페이지">↗</a>
          </li>`,
      )
      .join('');
    const full = calc.chain
      .map((b) => `<a href="${brandHref(b.slug)}">${esc(b.name)}</a>`)
      .join(' <span aria-hidden="true">→</span> ');
    const holeLine = bh.deadEnd
      ? `끝 글자 ‘${esc(bh.syllable)}’로 이어 줄 브랜드가 없어요 · 한방 확정`
      : `끝 글자 ‘${esc(bh.syllable)}’ 뒤에 이어 줄 브랜드가 ${formatNumber(bh.outCount)}개 있어요`;
    return `
      <div class="calc-result" data-calc-brand="${esc(s.name)}">
        <div class="calc-hero">
          <p class="eyebrow">‘${esc(s.name)}’에서 출발하는 최장 체인</p>
          <div class="calc-big">
            <strong data-calc-length>${formatNumber(calc.length)}</strong><span>개 브랜드</span>
            <em class="calc-rarity" data-calc-rarity>상위 ${top}%</em>
          </div>
          <p class="calc-sub">${formatNumber(calc.rarity.total)}개 브랜드 중 ${formatNumber(calc.rarity.rank)}위 · 전체 평균 체인 길이 ${calc.rarity.avgGreedy}개 기준 · 탐색 ${formatNumber(calc.steps)}스텝</p>
        </div>
        <div class="calc-stats">
          <div class="calc-stat">
            <span>도달 가능 브랜드</span>
            <strong data-calc-reachable>${formatNumber(calc.reachable.count)}<small>개</small></strong>
            <em>전체의 ${calc.reachable.pct}%</em>
          </div>
          <div class="calc-stat">
            <span>블랙홀 글자</span>
            <strong data-calc-blackhole>‘${esc(bh.syllable)}’</strong>
            <em>${bh.deadEnd ? '한방 확정 · 이어 줄 브랜드 0개' : `이어 줄 브랜드 ${formatNumber(bh.outCount)}개`}</em>
          </div>
          <div class="calc-stat">
            <span>마지막 브랜드</span>
            <strong><a class="calc-stat__link" href="${brandHref(calc.last.slug)}">${esc(calc.last.name)}</a></strong>
            <em>${esc(calc.last.catName)} · GenRank #${esc(calc.last.rank)}</em>
          </div>
        </div>
        <p class="calc-hole-line">${holeLine}</p>

        <section class="calc-chain-wrap" aria-label="최장 체인 경로">
          <h3 class="calc-chain-title">‘${esc(s.name)}’에서 시작하는 최장 체인 <span>${formatNumber(calc.length)}개</span></h3>
          <ol class="calc-chain">${steps}</ol>
          ${hidden > 0 ? `<p class="calc-more">… 외 <b>${formatNumber(hidden)}개</b> 브랜드 · 전체 ${formatNumber(calc.length)}개</p>` : ''}
          <details class="calc-chain-all">
            <summary>전체 ${formatNumber(calc.length)}개 브랜드 체인 펼치기</summary>
            <p class="calc-chain-full">${full}</p>
          </details>
        </section>

        <div class="funnel calc-funnel">
          <button type="button" class="primary-btn funnel__primary" data-action="calc-share">이 체인 공유하기</button>
          <button type="button" class="secondary-btn funnel__secondary" data-calc-again>다른 브랜드로 계산</button>
          <div class="funnel__links">
            <a class="funnel__link" ${linkAttrs(s.url)}>GenRank에서 ‘${esc(s.name)}’ 보기 ↗</a>
            <a class="funnel__link" href="${brandHref(s.slug)}">‘${esc(s.name)}’ 도감 카드 →</a>
            <button type="button" class="funnel__link" data-open-data>발견 리포트 전체 보기 →</button>
          </div>
        </div>
        <code class="share-box__text calc-share-url" id="calc-share-url">${esc(buildChainShareUrl(s.name))}</code>
        <span class="sr-only" id="calc-share-text">${esc(chainShareText(calc))}</span>
      </div>`;
  }

  function renderResults() {
    const wrap = root.querySelector('#calc-results');
    if (!wrap) return;
    const q = state.query.trim();

    if (q) {
      const { rows, total } = searchBrands(engine.brands, q, 8);
      if (rows.length === 0) {
        wrap.innerHTML = emptyStateHTML({
          icon: '🔍',
          title: `‘${q}’와 일치하는 브랜드가 없어요`,
          desc: `이번 주 스냅샷 ${formatNumber(engine.count)}개 브랜드에 없는 이름이에요. 검색어를 줄이거나 지우고, 아래 인기 브랜드로 바로 계산해 보세요.`,
          popular,
          popularAttr: 'data-calc-pick',
          clearLabel: '검색어 지우기',
          clearAttrs: 'data-calc-clear',
          className: 'empty-state--calc',
        });
        return;
      }
      wrap.innerHTML = `
        <p class="collect-count" role="status">‘${esc(q)}’ 검색 결과 ${formatNumber(total)}개${total > rows.length ? ` · 상위 ${rows.length}개` : ''} — 브랜드를 누르면 최장 체인을 계산해요</p>
        <ul class="calc-search-results">
          ${rows
            .map(
              (b) => `
            <li class="calc-search-item">
              <button type="button" class="calc-search-btn" data-calc-pick="${esc(b.name)}">
                <span class="calc-search-btn__name">${esc(b.name)}</span>
                <span class="calc-search-btn__meta">${esc(b.catName)} · GenRank #${esc(b.rank)} · 주간 점수 ${formatNumber(Math.round(b.score))}</span>
              </button>
              <a class="collect-ext" ${linkAttrs(b.url)}>GenRank ↗</a>
            </li>`,
            )
            .join('')}
        </ul>`;
      return;
    }

    if (state.unknown) {
      wrap.innerHTML = emptyStateHTML({
        icon: '🧭',
        title: `‘${state.unknown}’ 브랜드를 찾을 수 없어요`,
        desc: `이번 주 GenRank 스냅샷 ${formatNumber(engine.count)}개 브랜드에 없는 이름이에요. 브랜드 이름을 다시 확인하거나 아래 인기 브랜드로 계산해 보세요.`,
        popular,
        popularAttr: 'data-calc-pick',
        clearLabel: '인기 브랜드로 다시 시작',
        clearAttrs: 'data-calc-clear',
        className: 'empty-state--calc',
      });
      return;
    }

    if (state.result) {
      wrap.innerHTML = resultHTML(state.result);
      return;
    }

    wrap.innerHTML = emptyStateHTML({
      icon: '🧭',
      title: '브랜드 하나로 최장 체인을 계산해요',
      desc: '브랜드를 검색하거나 아래 인기 브랜드를 눌러 주세요. 그 브랜드에서 출발하는 최장 체인 경로와 끝나는 블랙홀 글자, 도달 가능한 브랜드 수, 상위 N%를 바로 보여 드려요.',
      popular,
      popularAttr: 'data-calc-pick',
      className: 'empty-state--intro',
      markEmpty: false,
    });
  }

  function render() {
    if (!state.rendered) {
      root.innerHTML = shellHTML();
      state.rendered = true;
    } else {
      const input = root.querySelector('#calc-search');
      if (input) input.value = state.query;
    }
    renderResults();
  }

  function calculate(name, { fromQuery = false } = {}) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    render();
    const res = calcFor(clean);
    state.query = '';
    if (fromQuery) {
      const input = root.querySelector('#calc-search');
      if (input) input.value = '';
    }
    if (res) {
      state.result = res;
      state.brand = res.start.name;
      state.unknown = null;
    } else {
      state.result = null;
      state.brand = null;
      state.unknown = clean;
    }
    renderResults();
    return res;
  }

  /** Open the calculator panel with a brand prefilled (or an example when name is null). */
  function open(name = null) {
    // Delegate to the app when the panel is not mounted yet — app.openChainCalc handles mounting.
    if (!root || !root.isConnected) return;
    render();
    const target = name || (engine.getBrand('다이소') ? '다이소' : popular[0]?.name || null);
    if (target) calculate(target);
    scrollToTop();
  }

  function scrollToTop() {
    try {
      const card = root.querySelector('.calc-panel');
      if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, 0);
    } catch {
      // ignore
    }
  }

  /** Called by app for /?chain=브랜드 — unknown names surface the dedicated empty state. */
  function openFromQuery(name) {
    render();
    if (!name) return;
    const res = calcFor(name);
    if (res) {
      state.result = res;
      state.brand = res.start.name;
      state.unknown = null;
    } else {
      state.result = null;
      state.brand = null;
      state.unknown = name;
    }
    renderResults();
  }

  root.addEventListener('input', (event) => {
    if (event.target && event.target.id === 'calc-search') {
      state.query = event.target.value;
      state.unknown = null;
      renderResults();
    }
  });

  root.addEventListener('keydown', (event) => {
    if (event.target && event.target.id === 'calc-search' && event.key === 'Enter') {
      event.preventDefault();
      const q = state.query.trim();
      if (!q) return;
      const { rows } = searchBrands(engine.brands, q, 1);
      if (rows.length) calculate(rows[0].name, { fromQuery: true });
    }
  });

  root.addEventListener('click', (event) => {
    const pick = event.target.closest('[data-calc-pick]');
    if (pick) {
      const isFromSearch = Boolean(pick.closest('.calc-search-results'));
      calculate(pick.getAttribute('data-calc-pick') || '', { fromQuery: isFromSearch });
      return;
    }
    if (event.target.closest('[data-calc-clear]')) {
      state.query = '';
      state.unknown = null;
      const input = root.querySelector('#calc-search');
      if (input) {
        input.value = '';
        input.focus();
      }
      renderResults();
      return;
    }
    if (event.target.closest('[data-calc-again]')) {
      state.query = '';
      state.result = null;
      state.brand = null;
      state.unknown = null;
      const input = root.querySelector('#calc-search');
      if (input) input.value = '';
      renderResults();
      if (input) {
        input.scrollIntoView({ block: 'center' });
        input.focus();
      }
      return;
    }
    if (event.target.closest('[data-action="calc-share"]')) {
      if (!state.result) return;
      const calc = state.result;
      const text = chainShareText(calc);
      shareOrCopy({ text }).then((result) => {
        if (result === 'shared') {
          toast('공유했어요.');
        } else if (result === 'copied') {
          toast(`체인 공유 문구를 복사했어요 — ‘${calc.start.name}’ ${formatNumber(calc.length)}개 · 상위 ${calc.rarity.topPct}%`, 2600);
        } else if (result === 'failed') {
          toast('복사하지 못했어요. 링크를 길게 눌러 복사해 주세요.', 3200);
        }
      });
      return;
    }
    if (event.target.closest('[data-calc-back]')) {
      if (typeof app.switchTab === 'function') app.switchTab('play');
    }
  });

  return {
    render,
    open,
    openFromQuery,
    calculate,
    getResult: () => state.result,
    getState: () => ({ ...state }),
  };
}
