// 「이번 주 발견 리포트」 HTML builders — pure string templates shared by the
// browser data tab (src/ui/insights.js) and the static home (scripts/prerender.mjs).

import { formatNumber } from '../engine.js';
import { esc, linkAttrs } from './dom.js';
import { brandHref } from './collection.js';

function chainChip(b) {
  return `<a class="chain-chip" href="${brandHref(b.slug)}">${esc(b.name)}</a>`;
}

function chainPreviewHTML(refs, length) {
  if (!Array.isArray(refs) || refs.length === 0) return '';
  const head = refs.slice(0, 5);
  const tail = refs.slice(-3);
  const mid = refs.length - head.length - tail.length;
  const parts = head.map(chainChip);
  if (mid > 0) parts.push(`<span class="chain-gap">… ${formatNumber(mid)}개 …</span>`);
  parts.push(...tail.map(chainChip));
  const full = refs
    .map((b) => `<a href="${brandHref(b.slug)}">${esc(b.name)}</a>`)
    .join(' <span aria-hidden="true">→</span> ');
  return `
        <div class="discovery-chain" aria-label="최장 체인 ${formatNumber(length)}개 브랜드">${parts.join('<span class="chain-arrow" aria-hidden="true">→</span>')}</div>
        <details class="discovery-chain-all">
          <summary>전체 ${formatNumber(length)}개 브랜드 체인 펼치기</summary>
          <p class="discovery-chain-full">${full}</p>
        </details>`;
}

function syllableLineHTML(d) {
  if (!Array.isArray(d.syllables) || d.syllables.length === 0) return '';
  const items = d.syllables.map(
    (s) =>
      `<span class="syl-chip"><b>${esc(s.syllable)}</b> <span>끝 ${formatNumber(s.endCount)} → 시작 ${formatNumber(s.startCount)} (${esc(s.ratio)}배)</span></span>`,
  );
  if (Array.isArray(d.deadEndTop) && d.deadEndTop.length) {
    items.push(
      `<span class="syl-chip syl-chip--dead"><b>한방 확정</b> <span>${d.deadEndTop
        .map((x) => `‘${esc(x.syllable)}’ ${formatNumber(x.count)}개`)
        .join(' · ')}</span></span>`,
    );
  }
  return `
        <div class="discovery-syllables">${items.join('')}</div>`;
}

export function discoveryCardsHTML(report) {
  if (!report || !Array.isArray(report.discoveries) || report.discoveries.length === 0) return '';
  return `<ol class="discovery-list">${report.discoveries
    .map((d) => {
      const brands = Array.isArray(d.brands) ? d.brands.filter(Boolean) : [];
      const evidence = Array.isArray(d.evidence) ? d.evidence : [];
      const chain = d.id === 'longest-chain' && Array.isArray(d.chainRefs) ? chainPreviewHTML(d.chainRefs, d.chainLength || d.chainRefs.length) : '';
      return `
      <li class="discovery-card" data-discovery="${esc(d.id)}">
        <p class="discovery-kicker">${esc(d.kicker)}</p>
        <h3 class="discovery-headline">${esc(d.headline)}</h3>
        <p class="discovery-detail">${esc(d.detail)}</p>${chain}${syllableLineHTML(d)}
        <div class="discovery-evidence">
          ${evidence.map((e) => `<div class="discovery-stat"><span>${esc(e.label)}</span><strong>${esc(e.value)}</strong></div>`).join('')}
        </div>
        ${brands.length ? `<div class="discovery-links">
          ${brands
            .map(
              (b) =>
                `<span class="discovery-brand-link"><a class="discovery-brand" href="${brandHref(b.slug)}">${esc(b.name)}</a><a class="discovery-ext" ${linkAttrs(b.url)} aria-label="${esc(b.name)} GenRank 페이지">GenRank ↗</a></span>`,
            )
            .join('')}
        </div>` : ''}
      </li>`;
    })
    .join('')}
    </ol>`;
}

export function discoverySummaryHTML(report) {
  if (!report || !report.summaryLine) return '';
  return `<p class="discovery-summary">${esc(report.summaryLine)}</p>`;
}

export function discoveryReportHTML(report) {
  if (!report || !Array.isArray(report.discoveries) || report.discoveries.length === 0) {
    return `
      <section class="panel-card discovery-report" id="discovery-report" aria-labelledby="discovery-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">이번 주 발견 리포트</p>
            <h2 id="discovery-title">이번 주 발견 리포트를 준비하고 있어요</h2>
          </div>
        </div>
        <p class="panel-lead">스냅샷 데이터가 비어 있어 발견을 계산할 수 없어요. 다음 주 스냅샷이 갱신되면 다시 계산됩니다.</p>
      </section>`;
  }
  const snap = report.snapshot || {};
  return `
      <section class="panel-card discovery-report" id="discovery-report" aria-labelledby="discovery-title">
        <div class="panel-head">
          <div>
            <p class="eyebrow">이번 주 발견 리포트 · ${esc(snap.weekStart || '')} / ${esc(snap.weekLabel || '')}</p>
            <h2 id="discovery-title">그래프로 보면 이번 주 이런 발견이 있어요</h2>
          </div>
          <span class="panel-count">${formatNumber(report.nodes)}</span>
        </div>
        <p class="panel-lead">GenRank 주간 스냅샷의 브랜드 이름만으로 ‘끝 글자 → 첫 글자’ 방향 그래프(${formatNumber(report.nodes)}개 노드 · ${formatNumber(
          report.edges,
        )}개 엣지)를 만들어 계산한 실제 데이터 발견 ${report.discoveries.length}가지입니다. 모든 숫자는 스냅샷이 바뀌면 다시 계산됩니다.</p>
        ${discoveryCardsHTML(report)}
        ${discoverySummaryHTML(report)}
      </section>`;
}
