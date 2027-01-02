// 「이번 주, 숫자보다 먼저 볼 것」 — headline finding cards for the top of the data
// tab and the static home. Pure string templates over report.highlights, which
// src/graph-report.js computes from the current snapshot (no hardcoded numbers).

import { formatNumber } from '../engine.js';
import { esc, linkAttrs } from './dom.js';
import { brandHref } from './collection.js';

function barsHTML(bars) {
  if (!Array.isArray(bars) || bars.length === 0) return '';
  return `<div class="hl-bars">${bars
    .map((b, i) => {
      const max = Math.max(1, Number(b.max) || 1);
      const pct = Math.max(3, Math.min(100, (Number(b.value) || 0) / max * 100));
      return `
          <div class="hl-bar-row">
            <div class="hl-bar-top">
              <span class="hl-bar-label">${esc(b.label)}</span>
              <span class="hl-bar-value">${esc(b.display ?? formatNumber(b.value))}</span>
            </div>
            <div class="hl-bar" aria-hidden="true"><span class="hl-bar-fill hl-bar-fill--${i === 0 ? 'a' : 'b'}" style="width:${Math.round(pct * 10) / 10}%"></span></div>
          </div>`;
    })
    .join('')}
        </div>`;
}

function chainHTML(chain) {
  if (!Array.isArray(chain) || chain.length === 0) return '';
  const parts = chain.map((item) => {
    if (!item) return '<span class="hl-chain__gap" aria-hidden="true">…</span>';
    return `<a class="hl-chain__chip" href="${brandHref(item.slug)}">${esc(item.name)}</a>`;
  });
  return `<div class="hl-chain" aria-label="최장 체인 미리보기">${parts.join('<span class="hl-chain__arrow" aria-hidden="true">→</span>')}</div>`;
}

function brandsHTML(brands) {
  if (!Array.isArray(brands) || brands.length === 0) return '';
  return `<div class="hl-brands">${brands
    .filter(Boolean)
    .map((b) => `<span class="hl-brand"><a class="hl-brand__name" href="${brandHref(b.slug)}">${esc(b.name)}</a><a class="hl-brand__ext" ${linkAttrs(b.url)} aria-label="${esc(b.name)} GenRank 페이지">GenRank ↗</a></span>`)
    .join('')}</div>`;
}

export function highlightCardHTML(h, index = 0) {
  if (!h) return '';
  const big = h.big
    ? `<p class="hl-big"><strong>${esc(h.big)}</strong><span>${esc(h.bigUnit || '')}</span></p>`
    : '';
  return `
      <li class="hl-card" data-highlight="${esc(h.id)}" data-hl-index="${index}">
        <p class="hl-kicker"><span class="hl-num" aria-hidden="true">${index + 1}</span>${esc(h.kicker)}</p>
        <h3 class="hl-title">${esc(h.title)}</h3>
        ${big}${barsHTML(h.bars)}${chainHTML(h.chain)}
        <p class="hl-sub">${esc(h.sub)}</p>
        ${h.note ? `<p class="hl-note">${esc(h.note)}</p>` : ''}
        ${brandsHTML(h.brands)}
      </li>`;
}

export function highlightsBoardHTML(report, { id = 'hl-title' } = {}) {
  const list = Array.isArray(report?.highlights) ? report.highlights.filter(Boolean) : [];
  if (list.length === 0) return '';
  const snap = report.snapshot || {};
  return `
      <section class="panel-card hl-board" aria-labelledby="${esc(id)}" data-highlights-board>
        <div class="panel-head">
          <div>
            <p class="eyebrow">이번 주, 숫자보다 먼저 볼 것</p>
            <h2 id="${esc(id)}">사람이 바로 읽는 발견 ${list.length}가지</h2>
          </div>
          <span class="panel-count">TOP ${list.length}</span>
        </div>
        <p class="panel-lead">GenRank 주간 스냅샷(${esc(snap.weekStart || '')} / ${esc(snap.weekLabel || '')})의 브랜드 이름만으로 ‘끝 글자 → 첫 글자’ 그래프(${formatNumber(report.nodes)}개 노드 · ${formatNumber(report.edges)}개 엣지)를 만들어 찾은 이번 주 발견이에요. 모든 숫자는 스냅샷에서 실시간으로 계산합니다.</p>
        <ol class="hl-list">${list.map((h, i) => highlightCardHTML(h, i)).join('')}
        </ol>
        <p class="hl-guide-line"><a class="inline-link" href="/guide">플레이 방법·점수 공식 보기 →</a></p>
      </section>`;
}
