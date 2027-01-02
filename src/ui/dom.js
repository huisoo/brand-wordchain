// Small DOM helpers and shared HTML fragments.

import { decompose } from '../hangul.js';
import { formatNumber, rankDelta } from '../engine.js';

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function safeGenrankUrl(url) {
  if (typeof url === 'string' && /^https:\/\/www\.genrank\.com\/ko-kr\/[ec]\//.test(url)) {
    return url;
  }
  return 'https://www.genrank.com/ko-kr';
}

/** Korean particle 로/으로 chosen by the syllable's final consonant. */
export function roParticle(syllable) {
  const d = decompose(syllable);
  return d && d.jong ? '으로' : '로';
}

/** 은/는 after the last syllable of a word. */
export function eunNeun(word) {
  const d = decompose(String(word || '').slice(-1));
  return d && d.jong ? '은' : '는';
}

/** 을/를 after the last syllable of a word. */
export function eulReul(word) {
  const d = decompose(String(word || '').slice(-1));
  return d && d.jong ? '을' : '를';
}

export function linkAttrs(url) {
  return `href="${esc(safeGenrankUrl(url))}" target="_blank" rel="noopener noreferrer"`;
}

export function deltaHTML(brand) {
  const d = rankDelta(brand);
  if (!d.text) return '';
  return `<span class="delta delta--${d.dir}">${esc(d.text)}</span>`;
}

export function metaHTML(brand, { deadEnd = false } = {}) {
  return [
    `<span class="cat-badge">${esc(brand.catName)}</span>`,
    `<span class="rank-badge">GenRank #${esc(brand.rank)}</span>`,
    deltaHTML(brand),
    deadEnd
      ? '<span class="oneshot-badge" title="이 글자로 시작하는 다른 브랜드가 없어요">한방</span>'
      : '',
  ].filter(Boolean).join('');
}

/**
 * 「어떤 브랜드?」 lookup strip — only uses real snapshot fields (catName / rank / score / url)
 * and the prerendered /b/{slug} brand page, so it adds zero outside information.
 * Rendered as inline <span>s so it can sit inside review rows as well as reveal panels.
 */
export function brandLookupHTML(brand, { tone = 'miss', compact = false } = {}) {
  if (!brand || !brand.name) return '';
  const slug = brand.slug || brand.name;
  const cat = brand.catName ? esc(brand.catName) : '';
  const rank = brand.rank != null && brand.rank !== '' ? `#${esc(String(brand.rank))}` : '';
  const meta = [cat, rank].filter(Boolean).join(' ');
  const score = Number.isFinite(Number(brand.score)) ? `<span class="brand-lookup__score">주간 ${formatNumber(brand.score)}점</span>` : '';
  return `<span class="brand-lookup brand-lookup--${esc(tone)}${compact ? ' brand-lookup--compact' : ''}" data-brand-lookup data-brand="${esc(brand.name)}">
        <span class="brand-lookup__line">
          <span class="brand-lookup__q">어떤 브랜드? · ${meta}</span>${score}
        </span>
        <span class="brand-lookup__actions">
          <a class="brand-lookup__cta" href="/b/${encodeURIComponent(slug)}" aria-label="‘${esc(brand.name)}’ 도감 보기">도감 보기 →</a>
          <a class="brand-lookup__ext" ${linkAttrs(brand.url)}>GenRank.com 상세 ↗</a>
        </span>
      </span>`;
}

export function brandCardHTML(brand, engine, { label = '브랜드', tone = 'plain' } = {}) {
  const dead = engine.isDeadEnd(brand.name);
  return `
    <a class="brand-card brand-card--${tone}" ${linkAttrs(brand.url)}>
      <span class="brand-card__head">
        <span class="brand-card__label">${esc(label)}</span>
        <span class="brand-card__go" aria-hidden="true">↗</span>
      </span>
      <strong class="brand-card__name">${esc(brand.name)}</strong>
      <span class="brand-card__meta">${metaHTML(brand, { deadEnd: dead })}</span>
      <span class="brand-card__foot">
        <span>주간 점수 <b>${formatNumber(brand.score)}</b></span>
        <span class="brand-card__cta">GenRank.com에서 보기</span>
      </span>
    </a>`;
}

export function toast(message, duration = 2200) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const node = document.createElement('div');
  node.className = 'toast';
  node.setAttribute('role', 'status');
  node.textContent = message;
  root.appendChild(node);
  requestAnimationFrame(() => node.classList.add('is-visible'));
  window.setTimeout(() => {
    node.classList.remove('is-visible');
    window.setTimeout(() => node.remove(), 220);
  }, duration);
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to legacy path
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * Share via the OS share sheet (navigator.share) when the browser supports it,
 * and fall back to the existing clipboard copy otherwise.
 * Empty/absent title·text·url fields are left out of the share payload.
 * Resolves to 'shared' | 'cancelled' | 'copied' | 'failed'.
 *   - user dismissed the sheet (AbortError) -> 'cancelled' (no toast, no copy)
 *   - unsupported / other share error -> copyToClipboard(copyText ?? text ?? url ?? title)
 */
export async function shareOrCopy({ title, text, url, copyText } = {}) {
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  if (nav && typeof nav.share === 'function') {
    const payload = {};
    if (title) payload.title = title;
    if (text) payload.text = text;
    if (url) payload.url = url;
    if (Object.keys(payload).length > 0) {
      try {
        await nav.share(payload);
        return 'shared';
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
        // Any other failure (NotAllowedError, TypeError, …) falls through to copy.
      }
    }
  }
  const fallback = copyText != null ? copyText : (text || url || title || '');
  if (!fallback) return 'failed';
  const ok = await copyToClipboard(fallback);
  return ok ? 'copied' : 'failed';
}

export function icon(name, size = 16) {
  const common = `width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
  switch (name) {
    case 'external':
      return `<svg ${common}><path d="M7 17 17 7"/><path d="M8 7h9v9"/></svg>`;
    case 'arrow-right':
      return `<svg ${common}><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>`;
    case 'check':
      return `<svg ${common}><path d="m5 12 4 4 10-10"/></svg>`;
    case 'close':
      return `<svg ${common}><path d="M6 6l12 12"/><path d="M18 6 6 18"/></svg>`;
    case 'lock':
      return `<svg ${common}><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;
    case 'copy':
      return `<svg ${common}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>`;
    case 'bolt':
      return `<svg ${common}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>`;
    case 'refresh':
      return `<svg ${common}><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/></svg>`;
    default:
      return '';
  }
}
