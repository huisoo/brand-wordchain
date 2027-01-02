// 「주차별 변화 추적」 — weekly snapshot comparison card for the 데이터 tab.
// Reads public/data/weekly-diff.json (built by scripts/diff_snapshots.py).
// Pure string templates: no fetch here, so a missing/failed file just hides the card.
//
//   hasComparison: false → honest first-week state (tracking started, next Monday 09:00 KST)
//   hasComparison: true  → 지난주 → 이번 주: 신규 진입 브랜드 · 새로 생긴 다리 · 순위 급상승 · 빠진 브랜드

import { formatNumber } from '../engine.js';
import { esc, linkAttrs } from './dom.js';
import { brandHref } from './collection.js';

function deltaBadge(delta) {
  const n = Number(delta) || 0;
  if (n > 0) return `<span class="delta delta--up">▲${formatNumber(n)}</span>`;
  if (n < 0) return `<span class="delta delta--down">▼${formatNumber(Math.abs(n))}</span>`;
  return '<span class="delta delta--same">–</span>';
}

function statDelta(delta) {
  const n = Number(delta) || 0;
  if (n > 0) return `<span class="wd-delta wd-delta--up">+${formatNumber(n)}</span>`;
  if (n < 0) return `<span class="wd-delta wd-delta--down">−${formatNumber(Math.abs(n))}</span>`;
  return '<span class="wd-delta wd-delta--same">변화 없음</span>';
}

function brandLink(b, { badge = '' } = {}) {
  if (!b || !b.name) return '';
  const slug = b.slug || b.name;
  const cat = b.category ? `<span class="wd-brand__cat">${esc(b.category)}</span>` : '';
  return `<span class="wd-brand">${badge}<a class="wd-brand__name" href="${brandHref(slug)}">${esc(b.name)}</a>${cat}<a class="wd-brand__ext" ${linkAttrs(b.url)} aria-label="${esc(b.name)} GenRank 페이지">GenRank ↗</a></span>`;
}

function startHTML(diff) {
  const week = String(diff.currentWeek || '');
  const count = Number(diff.brandCount) || 0;
  const saved = Array.isArray(diff.savedWeeks) ? diff.savedWeeks.length : 1;
  const note = diff.nextUpdateNote || '다음 월요일(09:00 KST) 수집부터 새로 생긴 다리·신규 진입 브랜드가 자동으로 비교돼요.';
  return `
      <section class="panel-card weekly-diff" id="weekly-diff" data-weekly-diff="start" aria-labelledby="weekly-diff-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">주차별 변화 추적</p>
            <h2 id="weekly-diff-title">주차별 변화 추적 시작됨</h2>
          </div>
          <span class="panel-count">${esc(week)}</span>
        </div>
        <p class="panel-lead wd-lead">${esc(week)} 기준 스냅샷 저장 완료. ${esc(note)}</p>
        <div class="wd-stats wd-stats--3">
          <div><span>저장된 주차</span><strong>${formatNumber(saved)}주</strong></div>
          <div><span>이번 주 브랜드</span><strong>${formatNumber(count)}개</strong></div>
          <div><span>첫 비교 예정</span><strong>다음 월요일 09:00 KST</strong></div>
        </div>
      </section>`;
}

function addedHTML(diff) {
  const total = Number(diff.addedBrandCount) || 0;
  const list = Array.isArray(diff.addedBrands) ? diff.addedBrands.filter((b) => b && b.name) : [];
  if (total === 0 && list.length === 0) {
    return `<div class="wd-block" data-wd="added"><h3>신규 진입 브랜드</h3><p class="wd-empty">이번 주에 새로 진입한 브랜드가 없어요.</p></div>`;
  }
  const more = total > list.length ? `<p class="wd-more">외 ${formatNumber(total - list.length)}개 더</p>` : '';
  return `
        <div class="wd-block" data-wd="added">
          <h3>신규 진입 브랜드 <span class="wd-count">${formatNumber(total)}개</span></h3>
          <div class="wd-brands">${list
            .map((b) => brandLink(b, { badge: b.rank != null ? `<span class="wd-rank">#${esc(String(b.rank))}</span>` : '' }))
            .join('')}</div>${more}
        </div>`;
}

function bridgesHTML(diff) {
  const list = Array.isArray(diff.newBridges) ? diff.newBridges.filter((x) => x && x.left && x.middle && x.right) : [];
  if (list.length === 0) {
    return `<div class="wd-block" data-wd="bridges"><h3>새로 생긴 다리(Bridge)</h3><p class="wd-empty">이번 주에는 새로 생긴 1칸 다리가 없어요.</p></div>`;
  }
  const roleLabel = { middle: '새 가운데 브랜드', left: '새 시작 브랜드', right: '새 끝 브랜드' };
  return `
        <div class="wd-block" data-wd="bridges">
          <h3>새로 생긴 다리(Bridge) <span class="wd-count">${formatNumber(list.length)}개 예시</span></h3>
          <ul class="wd-bridges">
            ${list
              .map((br) => {
                const chip = (b, role) => {
                  const isNew = br.addedRole === role || b.added === true;
                  const tag = isNew ? `<span class="wd-new-tag">${esc(roleLabel[br.addedRole] || '신규')}</span>` : '';
                  return `<span class="wd-bridge__node${isNew ? ' wd-bridge__node--new' : ''}">${tag}<a href="${brandHref(b.slug || b.name)}">${esc(b.name)}</a></span>`;
                };
                return `<li class="wd-bridge">${chip(br.left, 'left')}<span class="wd-bridge__arrow" aria-hidden="true">→</span>${chip(br.middle, 'middle')}<span class="wd-bridge__arrow" aria-hidden="true">→</span>${chip(br.right, 'right')}</li>`;
              })
              .join('')}
          </ul>
        </div>`;
}

function risersHTML(diff) {
  const list = Array.isArray(diff.risers) ? diff.risers.filter((r) => r && r.name) : [];
  if (list.length === 0) {
    return `<div class="wd-block" data-wd="risers"><h3>순위 급상승</h3><p class="wd-empty">지난주보다 순위가 오른 브랜드가 없어요.</p></div>`;
  }
  return `
        <div class="wd-block" data-wd="risers">
          <h3>순위 급상승 TOP ${list.length}</h3>
          <ol class="wd-risers">
            ${list
              .map((r, i) => `
              <li class="wd-riser">
                <span class="wd-riser__no">${i + 1}</span>
                <a class="wd-riser__name" href="${brandHref(r.slug || r.name)}">${esc(r.name)}</a>
                ${deltaBadge(r.delta)}
                <span class="wd-riser__meta">지난주 ${formatNumber(r.previousRank)}위 → 이번 주 ${formatNumber(r.rank)}위</span>
                <a class="wd-riser__ext" ${linkAttrs(r.url)}>GenRank ↗</a>
              </li>`)
              .join('')}
          </ol>
        </div>`;
}

function removedHTML(diff) {
  const total = Number(diff.removedBrandCount) || 0;
  const list = Array.isArray(diff.removedBrands) ? diff.removedBrands.filter((b) => b && b.name) : [];
  if (total === 0 && list.length === 0) return '';
  return `
        <div class="wd-block wd-block--removed" data-wd="removed">
          <h3>빠진 브랜드 <span class="wd-count">${formatNumber(total)}개</span></h3>
          <p class="wd-removed-line">${list
            .map((b) => `<span class="wd-removed">${esc(b.name)}${b.previousRank != null ? ` <small>지난주 #${esc(String(b.previousRank))}</small>` : ''}</span>`)
            .join('')}${total > list.length ? `<span class="wd-more">외 ${formatNumber(total - list.length)}개</span>` : ''}</p>
        </div>`;
}

function comparisonHTML(diff) {
  const prev = String(diff.previousWeek || '');
  const cur = String(diff.currentWeek || '');
  return `
      <section class="panel-card weekly-diff" id="weekly-diff" data-weekly-diff="comparison" aria-labelledby="weekly-diff-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">주차별 변화 추적 · 지난주 → 이번 주</p>
            <h2 id="weekly-diff-title">지난주(${esc(prev)}) → 이번 주(${esc(cur)}) 변화</h2>
          </div>
          <span class="panel-count">${esc(cur)}</span>
        </div>
        <p class="panel-lead wd-lead">같은 방식으로 저장한 두 주 스냅샷을 비교했어요. 신규 진입·빠진 브랜드, 순위 변화, 새로 생긴 1칸 다리(Bridge)는 모두 실제 브랜드 이름에서 계산합니다.</p>
        <div class="wd-stats wd-stats--4">
          <div><span>브랜드 수</span><strong>${formatNumber(diff.brandCount)}개</strong>${statDelta(diff.brandCountDelta)}</div>
          <div><span>새로 생긴 다리</span><strong>${formatNumber(Array.isArray(diff.newBridges) ? diff.newBridges.length : 0)}개</strong><span class="wd-stat-sub">예시 기준</span></div>
          <div><span>최장 체인</span><strong>${formatNumber(diff.longestChain)}개</strong>${statDelta(diff.longestChainDelta)}</div>
          <div><span>도달 불가 브랜드</span><strong>${formatNumber(diff.unreachable)}개</strong>${statDelta(diff.unreachableDelta)}</div>
        </div>
        ${addedHTML(diff)}
        ${bridgesHTML(diff)}
        ${risersHTML(diff)}
        ${removedHTML(diff)}
      </section>`;
}

/** Returns the full weekly change card HTML, or '' when there is nothing to show. */
export function weeklyDiffCardHTML(diff) {
  if (!diff || typeof diff !== 'object') return '';
  if (diff.hasComparison === true) return comparisonHTML(diff);
  if (!diff.currentWeek && !diff.brandCount) return '';
  return startHTML(diff);
}
