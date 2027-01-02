// 이번 주 데이터 — weekly GenRank snapshot insights tab (all numbers derived from brands.json).

import { formatNumber } from '../engine.js';
import { popularBrands, searchBrands } from '../collection.js';
import { brandHref } from './collection.js';
import { esc, linkAttrs } from './dom.js';
import { discoveryReportHTML } from './discovery.js';
import { highlightsBoardHTML } from './highlights.js';
import { weeklyDiffCardHTML } from './weekly-diff.js';
import { emptyStateHTML } from './empty.js';

function deltaBadge(delta) {
  if (delta > 0) return `<span class="delta delta--up">▲${formatNumber(delta)}</span>`;
  if (delta < 0) return `<span class="delta delta--down">▼${formatNumber(Math.abs(delta))}</span>`;
  return '<span class="delta delta--same">–</span>';
}

export function createInsightsView(root, dataset, insights, engine, app, getReport = null, getWeeklyDiff = null) {
  const state = { query: '' };
  const snap = insights.snapshot;

  function renderSearchResults() {
    const wrap = root.querySelector('#data-search-results');
    if (!wrap) return;
    const q = state.query.trim();
    if (!q) {
      wrap.innerHTML = `<p class="search-hint">브랜드 이름이나 카테고리(예: 다이소, 카페, 패션)를 입력하면 1,320개 스냅샷에서 바로 찾아요.</p>`;
      return;
    }
    const { rows, total } = searchBrands(engine.brands, q, 20);
    if (rows.length === 0) {
      wrap.innerHTML = emptyStateHTML({
        icon: '🔍',
        title: `‘${q}’와 일치하는 브랜드가 없어요`,
        desc: `이번 주 스냅샷 ${formatNumber(engine.count)}개 브랜드에 없는 이름이에요. 검색어를 줄이거나 지우고, 아래 인기 브랜드로 바로 찾아보세요.`,
        popular: popularBrands(engine.brands, 5),
        popularAttr: 'data-data-popular',
        clearLabel: '검색어 지우기',
        clearAttrs: 'data-data-clear',
        className: 'empty-state--filter',
      });
      return;
    }
    wrap.innerHTML = `
      <p class="collect-count" role="status">‘${esc(q)}’ 검색 결과 ${formatNumber(total)}개${total > rows.length ? ` · 상위 ${rows.length}개` : ''}</p>
      <ul class="search-results">
        ${rows.map((b) => `
          <li class="search-item">
            <div class="search-item__main">
              <a class="search-item__name" href="${brandHref(b.slug)}">${esc(b.name)}</a>
              <span class="search-item__meta">${esc(b.catName)} · GenRank #${esc(b.rank)} · 주간 점수 ${formatNumber(Math.round(b.score))}</span>
            </div>
            <a class="collect-ext" ${linkAttrs(b.url)}>GenRank ↗</a>
          </li>`).join('')}
      </ul>`;
  }

  function render() {
    const snapLabel = `${esc(snap.weekStart)} · ${esc(snap.weekLabel)}`;
    const report = typeof getReport === 'function' ? getReport() : null;
    const weeklyDiff = typeof getWeeklyDiff === 'function' ? getWeeklyDiff() : null;
    root.innerHTML = `
      <div class="insights-panel">
        ${highlightsBoardHTML(report, { id: 'data-highlights-title' })}
        ${discoveryReportHTML(report)}
        ${weeklyDiffCardHTML(weeklyDiff)}
        <section class="panel-card" aria-labelledby="data-title">
          <div class="panel-head">
            <div>
              <p class="eyebrow">이번 주 데이터 · ${snapLabel}</p>
              <h2 id="data-title">GenRank 한국어 인덱스에서 찾은 이번 주 사실</h2>
            </div>
            <span class="panel-count">${formatNumber(insights.total)}</span>
          </div>
          <p class="panel-lead">모든 숫자는 <a href="${esc(snap.sourceUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com</a> 주간 스냅샷(${snapLabel})에서 직접 계산했어요. 매주 월요일 09:00 KST 자동 갱신됩니다.</p>
          <div class="panel-stats panel-stats--6">
            <div><span>게임 브랜드</span><strong>${formatNumber(insights.total)}</strong></div>
            <div><span>이어지는 브랜드</span><strong>${insights.chainablePct != null ? `${insights.chainablePct}%` : '–'}</strong></div>
            <div><span>한방 브랜드</span><strong>${insights.deadEnds != null ? formatNumber(insights.deadEnds) : '–'}</strong></div>
            <div><span>고유 (첫·끝) 글자</span><strong>${insights.slots != null ? formatNumber(insights.slots) : '–'}</strong></div>
            <div><span>평균 주간 점수</span><strong>${formatNumber(insights.avgScore)}</strong></div>
            <div><span>카테고리</span><strong>${formatNumber(insights.categoryCount)}</strong></div>
          </div>
        </section>

        <section class="panel-card insight-section" aria-labelledby="risers-title">
          <div class="section-head">
            <h3 id="risers-title">이번 주 순위 상승 TOP 5</h3>
            <span class="section-tag">지난주 300위 이내 · 카테고리 순위</span>
          </div>
          ${insights.risers.length ? `<ol class="riser-list">
            ${insights.risers.map((r, i) => `
              <li class="riser-item">
                <span class="riser-rank">${i + 1}</span>
                <div class="riser-main">
                  <a class="insight-brand" href="${brandHref(r.slug)}">${esc(r.name)}</a>
                  ${deltaBadge(r.delta)}
                  <span class="insight-meta">지난주 ${formatNumber(r.prev)}위 → 이번 주 ${formatNumber(r.rank)}위 · ${esc(r.catName)}</span>
                </div>
                <a class="insight-ext" ${linkAttrs(r.url)}>GenRank ↗</a>
              </li>`).join('')}
          </ol>` : `<p class="empty-inline" role="status">이번 주 스냅샷에는 지난주 순위가 있는 상승 브랜드가 없어요. 다음 주 스냅샷이 갱신되면 다시 계산됩니다.</p>`}
          ${insights.fallers.length ? `
          <p class="insight-foot">하락 TOP 3: ${insights.fallers.map((f) => `<a href="${brandHref(f.slug)}">${esc(f.name)}</a> <span class="delta delta--down">▼${formatNumber(Math.abs(f.delta))}</span>`).join(' · ')}</p>` : ''}
        </section>

        <section class="panel-card insight-section" aria-labelledby="hubs-title">
          <div class="section-head">
            <h3 id="hubs-title">끝말잇기 허브 글자 TOP 5</h3>
            <span class="section-tag">가장 많은 브랜드가 끝나는 글자</span>
          </div>
          <ul class="hub-list">
            ${insights.lastSyllables.map((h) => `
              <li class="hub-item">
                <span class="hub-tile" aria-hidden="true">${esc(h.syllable)}</span>
                <div class="hub-main">
                  <strong>${formatNumber(h.count)}개 브랜드</strong>
                  <span class="insight-meta">끝 글자 ‘${esc(h.syllable)}’ · 대표 <a href="${brandHref(h.sample.slug)}">${esc(h.sample.name)}</a> · <a ${linkAttrs(h.sample.url)}>GenRank ↗</a></span>
                </div>
              </li>`).join('')}
          </ul>
          <div class="section-head section-head--sub">
            <h3>시작 글자 허브 TOP 5</h3>
            <span class="section-tag">‘이 글자로 시작하는 진짜 브랜드’가 많은 순</span>
          </div>
          <ul class="hub-list hub-list--compact">
            ${insights.firstSyllables.map((h) => `
              <li class="hub-item">
                <span class="hub-tile hub-tile--sm" aria-hidden="true">${esc(h.syllable)}</span>
                <div class="hub-main">
                  <strong>${formatNumber(h.count)}개</strong>
                  <span class="insight-meta">대표 <a href="${brandHref(h.sample.slug)}">${esc(h.sample.name)}</a> · <a ${linkAttrs(h.sample.url)}>GenRank ↗</a></span>
                </div>
              </li>`).join('')}
          </ul>
        </section>

        <section class="panel-card insight-section" aria-labelledby="cats-title">
          <div class="section-head">
            <h3 id="cats-title">카테고리 분포 TOP 8</h3>
            <span class="section-tag">전체 ${formatNumber(insights.categoryCount)}개 카테고리</span>
          </div>
          <ul class="cat-bars">
            ${insights.topCategories.map((c) => `
              <li class="cat-bar-row">
                <div class="cat-bar-top">
                  <a class="cat-bar-name" href="${brandHref(c.leader.slug)}">${esc(c.catName)}</a>
                  <span class="cat-bar-num">${formatNumber(c.count)}개 · ${c.sharePct}%</span>
                </div>
                <div class="cat-bar" aria-hidden="true"><span style="width:${Math.max(4, (c.count / insights.topCategories[0].count) * 100)}%"></span></div>
                <span class="cat-bar-sub">1위 <a href="${brandHref(c.leader.slug)}">${esc(c.leader.name)}</a> · 평균 점수 ${formatNumber(c.avgScore)} · <a ${linkAttrs(c.catUrl)}>GenRank 카테고리 ↗</a></span>
              </li>`).join('')}
          </ul>
        </section>

        <section class="panel-card insight-section" aria-labelledby="finder-title">
          <div class="section-head">
            <h3 id="finder-title">${formatNumber(engine.count)}개 브랜드 찾기</h3>
            <span class="section-tag">이번 주 스냅샷 전체 검색</span>
          </div>
          <label class="search-field">
            <span class="sr-only">브랜드 찾기</span>
            <input type="search" id="data-search" class="search-input" placeholder="브랜드·카테고리 검색 (예: 다이소, 카페)" value="${esc(state.query)}" autocomplete="off" enterkeyhint="search" />
          </label>
          <div id="data-search-results"></div>
        </section>

        <section class="panel-note panel-note--source">
          <p>데이터 출처: <a href="${esc(snap.sourceUrl)}" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · ${snapLabel}) · API v2 <code>language=ko</code> · methodology v${esc(snap.methodologyVersion)} · 스냅샷 ${esc((snap.generatedAt || '').slice(0, 10))}</p>
          <p>브랜드별 순위·점수·이어지는 브랜드는 <a href="${engine.brands[0] ? brandHref(engine.brands[0].slug) : '/guide'}">/b/브랜드</a> 도감 페이지에서, 실제 GenRank 순위는 각 링크에서 확인할 수 있어요.</p>
        </section>
      </div>`;

    renderSearchResults();
  }

  root.addEventListener('input', (event) => {
    if (event.target && event.target.id === 'data-search') {
      state.query = event.target.value;
      renderSearchResults();
    }
  });

  root.addEventListener('click', (event) => {
    const pop = event.target.closest('[data-data-popular]');
    if (pop) {
      state.query = pop.getAttribute('data-data-popular') || '';
      const input = root.querySelector('#data-search');
      if (input) input.value = state.query;
      renderSearchResults();
      return;
    }
    if (event.target.closest('[data-data-clear]')) {
      state.query = '';
      const input = root.querySelector('#data-search');
      if (input) {
        input.value = '';
        input.focus();
      }
      renderSearchResults();
    }
  });

  return { render };
}
