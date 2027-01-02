import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { brandLookupHTML } from '../src/ui/dom.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const chainSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain.js'), 'utf-8');

// ===================== 「어떤 브랜드?」 lookup strip ==========================

test('brandLookupHTML: uses only real snapshot fields and links to /b/{slug} + GenRank', () => {
  const brand = dataset.brands.find((b) => b.name === '다이소') || dataset.brands[0];
  const html = brandLookupHTML(brand, { tone: 'miss' });
  assert.ok(html.includes('data-brand-lookup'));
  assert.ok(html.includes(`어떤 브랜드? · ${brand.catName} #${brand.rank}`));
  assert.ok(html.includes('주간 '));
  assert.ok(html.includes(`href="/b/${encodeURIComponent(brand.slug)}"`));
  assert.ok(html.includes('도감 보기'));
  assert.ok(html.includes('GenRank.com 상세'));
  assert.ok(html.includes(`href="${brand.url}"`));
  assert.ok(html.includes('target="_blank"'));
  // the lookup repeats no invented description text — just the real snapshot meta
  assert.equal(html.includes('undefined'), false);
  assert.equal(html.includes('NaN'), false);
  assert.ok(html.includes('brand-lookup--miss'));
  assert.equal(html.includes('brand-lookup--compact'), false);

  const compact = brandLookupHTML(brand, { tone: 'miss', compact: true });
  assert.ok(compact.includes('brand-lookup--compact'));
  // root element must stay inline (<span>) so it is valid inside review rows
  assert.ok(html.trim().startsWith('<span class="brand-lookup'));
  assert.ok(html.trim().endsWith('</span>'));
});

test('brandLookupHTML: gracefully handles missing fields and escapes hostile text', () => {
  assert.equal(brandLookupHTML(null), '');
  assert.equal(brandLookupHTML({}), '');
  const evil = brandLookupHTML({
    name: '<img src=x onerror=alert(1)>',
    slug: 'x"><script>alert(1)</script>',
    catName: '<b>카테고리</b>',
    rank: '<i>1</i>',
    score: 0,
    url: 'javascript:alert(1)',
  });
  assert.equal(evil.includes('<script>'), false);
  assert.equal(evil.includes('<img'), false);
  assert.equal(evil.includes('javascript:'), false);
  assert.ok(evil.includes('&lt;b&gt;카테고리&lt;/b&gt;'));
  assert.ok(evil.includes('https://www.genrank.com/ko-kr'));
  // missing rank/score degrade cleanly
  const partial = brandLookupHTML({ name: '테스트', slug: '테스트', catName: '서비스', url: 'https://www.genrank.com/ko-kr/e/x' });
  assert.ok(partial.includes('어떤 브랜드? · 서비스'));
  assert.equal(partial.includes('#'), false);
  assert.equal(partial.includes('주간'), false);
  assert.equal(partial.includes('undefined') || partial.includes('NaN'), false);
});

test('chain.js wires 「어떤 브랜드?」 into wrong feedback (syllable + bridge + practice) and miss review rows', () => {
  assert.ok(chainSrc.includes("import {\n  esc,\n  metaHTML,\n  brandCardHTML,\n  brandLookupHTML,"));
  // syllable wrong reveal keeps the brand card and adds the lookup strip
  assert.ok(/\$\{brandCardHTML\(reveal\.real, engine, \{ label: '진짜 브랜드', tone: 'miss' \}\)\}\s*\n\s*\$\{brandLookupHTML\(reveal\.real, \{ tone: 'miss' \}\)\}/.test(chainSrc));
  // bridge wrong feedback uses the middle (answer) brand M
  const bridgeMiss = chainSrc.slice(chainSrc.indexOf('function bridgeFeedbackHTML'));
  assert.ok(bridgeMiss.includes("brandLookupHTML(reveal.real, { tone: 'miss' })"));
  // bridge practice miss also links the middle brand
  assert.ok(chainSrc.includes("!p.correct ? brandLookupHTML(turn.real, { tone: 'miss' }) : ''"));
  // review rows: only misses get the compact lookup (bridge rows use the middle brand M)
  assert.ok(chainSrc.includes("const lookup = row.correct ? '' : brandLookupHTML(b?.middle || row.real, { tone: 'miss', compact: true });"));
  assert.ok(chainSrc.includes("const lookup = row.correct ? '' : brandLookupHTML(row.real, { tone: 'miss', compact: true });"));
  assert.ok(chainSrc.includes('${tag}${fakes}${lookup}'));
  // only the two miss lookup lines exist (no lookup on correct answers)
  assert.equal((chainSrc.match(/brandLookupHTML\(/g) || []).length, 5);
});

test('brand lookup CSS: Toss light clean tokens + 390px column layout', () => {
  const css = readFileSync(join(ROOT, 'src', 'styles.css'), 'utf-8');
  for (const needle of ['.brand-lookup {', '.brand-lookup--miss', '.brand-lookup__cta', '.brand-lookup--compact', 'background: var(--blue);', 'background: var(--red-fill);']) {
    assert.ok(css.includes(needle), `missing CSS: ${needle}`);
  }
});
