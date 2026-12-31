// 첫 화면 리텐션 카드 — 연속 도전일 · 도감 수집률(N/1,320) · 다음 문제 카운트다운 · 오늘의 테마.
// Shared by the live shell (src/main.js) and the static prerendered home (scripts/prerender.mjs).

import { formatNumber } from '../engine.js';
import { esc } from './dom.js';
import { brandHref } from './collection.js';

function countdownText(countdown) {
  return countdown || '00:00:00';
}

/**
 * @param {object} d
 * @param {object|null} d.theme  pickDailyTheme() result { dateLabel, category, brand }
 * @param {number} d.streak      effective streak (days) on today's KST date
 * @param {{seen:number,total:number,pct:number}} d.collection
 * @param {string} d.countdown   HH:MM:SS until next KST midnight
 */
export function retentionCardHTML({ theme = null, streak = 0, collection = { seen: 0, total: 0, pct: 0 }, countdown = '00:00:00' } = {}) {
  const seen = Math.max(0, Number(collection.seen) || 0);
  const total = Math.max(0, Number(collection.total) || 0);
  const pct = Number(collection.pct) || 0;
  const streakLabel = `${Math.max(0, Number(streak) || 0)}일`;
  const themeHtml = theme
    ? `<p class="retention-theme" data-retention-theme>
        <span class="retention-theme__date">${esc(theme.dateLabel)}</span>
        <span class="retention-theme__body">오늘의 테마 <b>${esc(theme.category)}</b> · 추천 브랜드 <a class="retention-theme__brand" href="${brandHref(theme.brand.slug)}">${esc(theme.brand.name)}</a></span>
      </p>`
    : '';
  return `
    <section class="retention-card" aria-label="오늘의 현황과 다시 찾아올 이유" data-retention-card>
      <div class="retention-stats">
        <div class="retention-stat">
          <span class="retention-stat__label">연속 도전</span>
          <strong class="retention-stat__value" data-retention-streak>${esc(streakLabel)}</strong>
        </div>
        <div class="retention-stat">
          <span class="retention-stat__label">도감 수집률 ${pct}%</span>
          <strong class="retention-stat__value" data-retention-collection>${formatNumber(seen)}<small>/${formatNumber(total)}</small></strong>
        </div>
        <div class="retention-stat">
          <span class="retention-stat__label">다음 문제까지</span>
          <strong class="retention-stat__value retention-stat__value--time" data-retention-countdown>${esc(countdownText(countdown))}</strong>
        </div>
      </div>
      ${themeHtml}
    </section>`;
}

/** Two compact home shortcuts: chain calculator + graph discovery report (5 findings). */
export function quickCardsHTML({ linkMode = false } = {}) {
  const attrs = (attr) => (linkMode ? `href="${attr}"` : attr);
  return `
    <nav class="quick-cards" aria-label="바로 가기" data-quick-cards>
      <${linkMode ? 'a' : 'button type="button"'} class="quick-card" ${linkMode ? attrs('/#chain') : 'data-open-chain'}>
        <span class="quick-card__kicker">내 브랜드 최장 체인</span>
        <strong class="quick-card__title">최장 체인 계산기</strong>
        <span class="quick-card__sub">1개 브랜드 → 최장 경로·상위 %</span>
      </${linkMode ? 'a' : 'button'}>
      <${linkMode ? 'a' : 'button type="button"'} class="quick-card" ${linkMode ? attrs('/#data') : 'data-open-data'}>
        <span class="quick-card__kicker">그래프 발견 리포트 5종</span>
        <strong class="quick-card__title">이번 주 발견 리포트</strong>
        <span class="quick-card__sub">최장 체인·블랙홀·도달 불가</span>
      </${linkMode ? 'a' : 'button'}>
    </nav>`;
}
