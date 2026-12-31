// Shared Empty State UI — reason + popular brand suggestion buttons + reset button.
// Used by every 0-result surface: 브랜드 검색(데이터) · 계산기 검색 · 도감 필터.

import { esc } from './dom.js';
import { popularBrands } from '../collection.js';
import { brandHref } from './collection.js';

/**
 * Popular brand suggestion chips.
 * @param {object[]} brands  popular brands (see popularBrands())
 * @param {{ href?: boolean, attr?: string }} [opts]  href=true → links to /b/{slug}; else buttons carrying `attr`
 */
export function popularButtonsHTML(brands, { href = false, attr = 'data-popular-brand', label = '추천 인기 브랜드' } = {}) {
  if (!Array.isArray(brands) || brands.length === 0) return '';
  const items = brands
    .map((b) =>
      href
        ? `<a class="chip chip--popular" href="${brandHref(b.slug)}" title="‘${esc(b.name)}’ 도감 카드 보기">${esc(b.name)}</a>`
        : `<button type="button" class="chip chip--popular" ${attr}="${esc(b.name)}">${esc(b.name)}</button>`,
    )
    .join('');
  return `<div class="empty-popular"><span class="empty-popular__label">${esc(label)}</span><div class="empty-popular__chips">${items}</div></div>`;
}

/**
 * Full empty-state block: icon, title (reason), description, popular suggestions, reset action.
 * `clearAttrs` is the raw attribute string of the reset button, e.g. 'data-collect-clear'.
 */
export function emptyStateHTML({
  icon = '🔍',
  title,
  desc = '',
  popular = [],
  popularHref = false,
  popularAttr = 'data-popular-brand',
  clearLabel = '필터 초기화',
  clearAttrs = '',
  extraHTML = '',
  className = '',
  markEmpty = true,
} = {}) {
  const popularHtml = popularButtonsHTML(popular, { href: popularHref, attr: popularAttr });
  const clearBtn = clearAttrs
    ? `<button type="button" class="secondary-btn" ${clearAttrs}>${esc(clearLabel)}</button>`
    : '';
  return `
    <div class="empty-state ${className}" role="status"${markEmpty ? ' data-empty-state' : ''}>
      <span class="empty-state__icon" aria-hidden="true">${icon}</span>
      <strong class="empty-state__title">${esc(title)}</strong>
      ${desc ? `<p class="empty-state__desc">${desc}</p>` : ''}
      ${extraHTML}
      ${popularHtml}
      ${clearBtn ? `<div class="empty-state__actions">${clearBtn}</div>` : ''}
    </div>`;
}

/** Convenience: popular list computed from the full dataset. */
export function popularFor(brands, limit = 5) {
  return popularBrands(brands, limit);
}
