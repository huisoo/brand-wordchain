// 내 브랜드 도감 — collection panel (localStorage-backed seen / mastered / fooled / 한방 brands).

import { formatNumber, rankDelta } from '../engine.js';
import {
  COLLECTION_FILTERS,
  collectionCategories,
  collectionSummary,
  filterCollection,
  popularBrands,
} from '../collection.js';
import { esc, linkAttrs } from './dom.js';
import { emptyStateHTML } from './empty.js';

const PAGE_SIZE = 40;

export function brandHref(slug) {
  return `/b/${encodeURIComponent(slug)}`;
}

function deltaBadge(brand) {
  const d = rankDelta(brand);
  if (!d.text) return '';
  return `<span class="delta delta--${d.dir}">${esc(d.text)}</span>`;
}

export function createCollectionView(root, engine, app) {
  const state = { query: '', filter: 'all', limit: PAGE_SIZE };

  function renderList() {
    const wrap = root.querySelector('#collection-list-wrap');
    if (!wrap) return;
    const col = app.getCollection();
    const rows = filterCollection(col, engine.brands, { query: state.query, filter: state.filter });
    const summary = collectionSummary(col, engine.count);

    if (summary.seen === 0) {
      wrap.innerHTML = '';
      return;
    }

    if (rows.length === 0) {
      const q = state.query.trim();
      wrap.innerHTML = emptyStateHTML({
        icon: '🔍',
        title: '조건에 맞는 브랜드가 없어요',
        desc: `${q ? `‘${esc(q)}’ 검색 결과가 없어요. ` : ''}아직 만나지 않은 브랜드이거나 선택한 필터에 해당하지 않아요. 도감에는 플레이하며 만난 진짜 브랜드만 쌓여요.`, 
        popular: popularBrands(engine.brands, 4),
        popularHref: true,
        clearLabel: '검색·필터 지우기',
        clearAttrs: 'data-collect-clear',
        className: 'empty-state--filter',
      });
      return;
    }

    const visible = rows.slice(0, state.limit).map(({ brand, entry }) => {
      const href = brandHref(brand.slug);
      const badges = [
        entry.correct > 0 ? '<span class="tag tag--mastered">마스터 ✓</span>' : '',
        entry.wrong > 0 ? '<span class="tag tag--fooled">속음</span>' : '',
        entry.killer ? '<span class="oneshot-badge">한방</span>' : '',
      ].filter(Boolean).join('');
      return `
        <li class="collect-item">
          <div class="collect-main">
            <div class="collect-name-row">
              <a class="collect-name" href="${href}">${esc(brand.name)}<span class="collect-name__go" aria-hidden="true">›</span></a>
              <span class="collect-badges">${badges}</span>
            </div>
            <span class="collect-meta">
              <span class="cat-badge">${esc(brand.catName)}</span>
              <span class="rank-badge">GenRank #${esc(brand.rank)}</span>
              ${deltaBadge(brand)}
              <span class="collect-seen">만남 ${entry.seen}회 · 정답 ${entry.correct} · 속음 ${entry.wrong}</span>
            </span>
          </div>
          <div class="collect-links">
            <a class="collect-card-link" href="${href}">도감 카드</a>
            <a class="collect-ext" ${linkAttrs(brand.url)} title="GenRank.com에서 보기">GenRank ↗</a>
          </div>
        </li>`;
    }).join('');

    const more = rows.length > state.limit
      ? `<button type="button" class="secondary-btn more-btn" data-collect-more>${formatNumber(rows.length - state.limit)}개 더 보기</button>`
      : '';

    wrap.innerHTML = `
      <p class="collect-count" role="status">${formatNumber(rows.length)}개 브랜드${state.filter !== 'all' || state.query.trim() ? ' (필터 적용)' : ''}</p>
      <ul class="collect-list">${visible}</ul>
      ${more}`;
  }

  function render() {
    const col = app.getCollection();
    const summary = collectionSummary(col, engine.count);

    if (summary.seen === 0) {
      root.innerHTML = `
        <section class="panel-card collection-panel" aria-labelledby="collection-title">
          <div class="panel-head">
            <div>
              <p class="eyebrow">내 브랜드 도감 · 이 기기에 저장</p>
              <h2 id="collection-title">내 브랜드 도감</h2>
            </div>
            <span class="panel-count">0 / ${formatNumber(engine.count)}</span>
          </div>
          <div class="empty-state" role="status">
            <span class="empty-state__icon" aria-hidden="true">📖</span>
            <strong class="empty-state__title">아직 모은 브랜드가 없어요</strong>
            <p class="empty-state__desc">한 판만 플레이하면 만난 진짜 브랜드가 도감에 차곡차곡 쌓여요.<br />맞힌 브랜드는 <b>마스터</b>, 속은 브랜드는 <b>속음</b>, 뒤가 막힌 브랜드는 <b>한방</b>으로 기록돼요.</p>
            <button type="button" class="primary-btn" data-collect-play>첫 판 시작하기 <span aria-hidden="true">→</span></button>
          </div>
          <p class="panel-note">도감은 브라우저 localStorage에만 저장되며 서버로 전송하지 않아요.</p>
        </section>`;
      return;
    }

    const cats = collectionCategories(col, engine.brands);
    const shown = cats.slice(0, 8);
    const rest = cats.slice(8);
    const catItem = (c) => `
      <li class="cat-progress-item">
        <div class="cat-progress-top">
          <span class="cat-progress-name">${esc(c.catName)}</span>
          <b>${c.seen}/${c.total} 만남 · ${c.mastered} 마스터</b>
        </div>
        <div class="cat-progress-bar" aria-hidden="true"><span style="width:${Math.min(100, c.seenPct)}%"></span><i style="width:${Math.min(100, c.masteredPct)}%"></i></div>
      </li>`;

    root.innerHTML = `
      <section class="panel-card collection-panel" aria-labelledby="collection-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">내 브랜드 도감 · 이 기기에 저장</p>
            <h2 id="collection-title">내 브랜드 도감</h2>
          </div>
          <span class="panel-count">${formatNumber(summary.seen)} / ${formatNumber(summary.total)}</span>
        </div>
        <p class="panel-lead">플레이하며 만난 진짜 GenRank 브랜드를 모아 보세요. 맞히면 마스터, 틀리면 속음, 뒤가 막힌 브랜드는 한방으로 남아요.</p>
        <div class="collection-progress" aria-hidden="true"><span style="width:${Math.min(100, summary.pct)}%"></span></div>
        <div class="collection-stats">
          <div><span>마스터</span><strong>${formatNumber(summary.mastered)}</strong></div>
          <div><span>속은 브랜드</span><strong>${formatNumber(summary.fooled)}</strong></div>
          <div><span>한방 발견</span><strong>${formatNumber(summary.killer)}</strong></div>
          <div><span>도감 완성도</span><strong>${summary.pct}%</strong></div>
        </div>

        <div class="collect-toolbar">
          <label class="search-field">
            <span class="sr-only">도감 검색</span>
            <input type="search" id="collection-search" class="search-input" placeholder="브랜드·카테고리 검색 (예: 다이소)" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search" />
          </label>
          <div class="filter-chips" role="group" aria-label="도감 필터">
            ${COLLECTION_FILTERS.map((f) => `<button type="button" class="chip ${state.filter === f.id ? 'is-active' : ''}" data-collect-filter="${f.id}" aria-pressed="${state.filter === f.id ? 'true' : 'false'}">${f.label}</button>`).join('')}
          </div>
        </div>

        <section class="insight-section collection-cats" aria-label="카테고리별 도감">
          <h3>카테고리별 도감</h3>
          <ul class="cat-progress-list">${shown.map(catItem).join('')}</ul>
          ${rest.length ? `<details class="directory-all"><summary>카테고리 ${rest.length}개 더 보기</summary><ul class="cat-progress-list">${rest.map(catItem).join('')}</ul></details>` : ''}
        </section>

        <div id="collection-list-wrap"></div>
        <p class="panel-note">도감은 브라우저 localStorage에만 저장되며 서버로 전송하지 않아요 · 카드를 누르면 <b>/b/브랜드</b> 도감 페이지와 GenRank.com으로 이어져요.</p>
      </section>`;

    renderList();
  }

  root.addEventListener('input', (event) => {
    if (event.target && event.target.id === 'collection-search') {
      state.query = event.target.value;
      state.limit = PAGE_SIZE;
      renderList();
    }
  });

  root.addEventListener('click', (event) => {
    const filterBtn = event.target.closest('[data-collect-filter]');
    if (filterBtn) {
      state.filter = filterBtn.getAttribute('data-collect-filter') || 'all';
      state.limit = PAGE_SIZE;
      root.querySelectorAll('[data-collect-filter]').forEach((btn) => {
        const on = btn === filterBtn;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      renderList();
      return;
    }
    if (event.target.closest('[data-collect-clear]')) {
      state.query = '';
      state.filter = 'all';
      state.limit = PAGE_SIZE;
      render();
      return;
    }
    if (event.target.closest('[data-collect-more]')) {
      state.limit += PAGE_SIZE;
      renderList();
      return;
    }
    if (event.target.closest('[data-collect-play]')) {
      app.switchTab('play');
    }
  });

  return {
    render,
    getState: () => ({ ...state }),
  };
}
