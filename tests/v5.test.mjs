import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createEngine, formatNumber } from '../src/engine.js';
import { dueumSyllable } from '../src/hangul.js';
import { buildBrandGraph, computeGraphReport } from '../src/graph-report.js';
import { buildGuideExamples, renderGuidePage } from '../src/ui/guide.js';
import { highlightCardHTML, highlightsBoardHTML } from '../src/ui/highlights.js';
import { SITE_URL, buildSitemap, generateSite } from '../scripts/prerender.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const engine = createEngine(dataset.brands);
const allNames = new Set(dataset.brands.map((b) => b.name));
const graph = buildBrandGraph(engine);
const report = computeGraphReport(dataset, { engine });
const ctx = { dataset, engine, allNames, graphReport: report, siteUrl: SITE_URL };
const examples = buildGuideExamples(ctx);
const guideHtml = renderGuidePage(ctx);

function buildToTmp(prefix = 'bw-v5-') {
  const tmp = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(tmp, 'data'), { recursive: true });
  writeFileSync(
    join(tmp, 'index.html'),
    '<!doctype html><html lang="ko"><head><title>브랜드 말잇기</title></head><body><div id="app"></div><script type="module" src="./assets/index.js"></script></body></html>',
  );
  const result = generateSite({ dataset, distDir: tmp });
  return { tmp, result };
}

function findBadValues(value, path = 'root', out = []) {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) out.push(path);
  else if (typeof value === 'string' && /NaN|undefined/.test(value)) out.push(`${path}:${value}`);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findBadValues(v, `${path}.${k}`, out);
  }
  return out;
}

// ===================== /guide examples are real snapshot data ================

test('v5 guide examples: STEP 1·2·한방·두음법칙·점수 예시 all come from the live snapshot', () => {
  // STEP 1 — 다이소 (+ two fakes that are NOT GenRank brands)
  assert.equal(examples.round1.real.name, '다이소');
  assert.equal(examples.round1.syllable, '다');
  assert.ok(byNameOk(examples.round1.real));
  assert.equal(examples.round1.fakes.length, 2);
  for (const f of examples.round1.fakes) {
    assert.equal(allNames.has(f), false, `fake ${f} must not be a real GenRank brand`);
    assert.notEqual(f, examples.round1.real.name);
  }

  // STEP 2 — real brand starts with the last syllable of STEP 1 (두음법칙 included)
  const last1 = examples.round1.real.name.at(-1);
  assert.equal(examples.round2.syllable, last1);
  assert.ok(byNameOk(examples.round2.real));
  assert.equal(dueumSyllable(examples.round2.real.name[0]), dueumSyllable(last1));
  assert.notEqual(examples.round2.real.name, examples.round1.real.name);
  assert.equal(examples.round2.fakes.length, 2);
  for (const f of examples.round2.fakes) assert.equal(allNames.has(f), false, `fake ${f} must not be real`);

  // STEP 3 — the chosen brand is a 한방(dead-end): 0 brands start with its last syllable
  const last2 = examples.round2.real.name.at(-1);
  assert.equal(examples.hanbang.syllable, last2);
  assert.equal(examples.round2.isDeadEnd, true);
  assert.equal(engine.isDeadEnd(examples.round2.real.name), true);
  assert.equal(examples.hanbang.nextCount, 0);
  assert.equal(engine.candidatesFor(last2, { used: new Set([examples.round2.real.name]), dueum: true }).length, 0);
  assert.ok(examples.hanbang.famous.length >= 1);
  for (const b of examples.hanbang.famous) {
    assert.equal(allNames.has(b.name), true);
    assert.equal(engine.isDeadEnd(b.name), true, `${b.name} must really be a dead end`);
  }

  // 두음법칙 — previous brand's last syllable changes under dueum and the next brand starts with the changed syllable
  assert.ok(examples.dueum, 'dueum example must exist in this snapshot');
  assert.equal(examples.dueum.from, examples.dueum.prev.name.at(-1));
  assert.equal(dueumSyllable(examples.dueum.from), examples.dueum.to);
  assert.notEqual(examples.dueum.from, examples.dueum.to);
  assert.equal(examples.dueum.next.name[0], examples.dueum.to);
  assert.ok(engine.candidatesFor(examples.dueum.from, { used: new Set([examples.dueum.prev.name]), dueum: true }).some((b) => b.name === examples.dueum.next.name));

  // 점수 예시 — identical to engine.scoreCorrect()
  const bd = engine.scoreCorrect({ brand: examples.score.brand, combo: examples.score.combo, remainingSec: examples.score.remainingSec });
  assert.equal(examples.score.total, bd.total);
  assert.equal(examples.score.base, bd.base);
  assert.equal(examples.score.rankBonus, bd.rankBonus);
  assert.equal(examples.score.comboBonus, bd.comboBonus);
  assert.equal(examples.score.timeBonus, bd.timeBonus);
  assert.equal(examples.score.total, bd.base + bd.rankBonus + bd.comboBonus + bd.timeBonus);
  assert.equal(examples.score.brand.name, '다이소');
  assert.equal(examples.score.total, 45);
});

function byNameOk(brand) {
  return Boolean(brand && allNames.has(brand.name) && brand.url);
}

// ===================== /guide static page ====================================

test('v5 guide page: prerendered HTML carries rules, real examples, score formula, data source, meta and JSON-LD', () => {
  const h = guideHtml;
  assert.ok(h.startsWith('<!doctype html>'));
  assert.ok(h.includes('<html lang="ko">'));
  assert.ok(h.includes('<title>플레이 방법') && h.includes('브랜드 말잇기'));
  assert.ok(h.includes('name="description" content="'));
  assert.ok(h.includes('name="robots" content="index,follow"'));
  assert.ok(h.includes(`<link rel="canonical" href="${SITE_URL}/guide"`));
  assert.ok(h.includes(`property="og:url" content="${SITE_URL}/guide"`));
  assert.ok(h.includes('property="og:title"'));
  assert.ok(h.includes('property="og:description"'));
  assert.ok(h.includes('property="og:image"'));
  assert.ok(h.includes('name="twitter:card" content="summary_large_image"'));
  assert.ok(h.includes('href="/brand-page.css"') && h.includes('href="/guide.css"'));
  assert.ok(h.includes('"@type":"HowTo"') && h.includes('"@type":"FAQPage"') && h.includes('"@type":"BreadcrumbList"'));

  // rules in plain words
  for (const phrase of ['끝 글자', '진짜 GenRank 브랜드 1개', '짝퉁 오타 2개', '15초', '하트 3개', '한방 보너스', '+100점', '두음법칙', '새 인기 브랜드로 자동 점프']) {
    assert.ok(h.includes(phrase), `guide missing rule phrase: ${phrase}`);
  }

  // real example cards: STEP 1 / STEP 2 / STEP 3
  assert.ok(h.includes('data-guide-step="1"'));
  assert.ok(h.includes('data-guide-step="2"'));
  assert.ok(h.includes('data-guide-step="3"'));
  assert.ok(h.includes(`‘${examples.round1.syllable}’로 시작하는 진짜 브랜드는?`));
  for (const n of [examples.round1.real.name, ...examples.round1.fakes]) assert.ok(h.includes(`>${n}<`), `guide missing step1 choice ${n}`);
  assert.ok(h.includes(`‘${examples.round2.syllable}’로 시작하는 진짜 브랜드는?`));
  for (const n of [examples.round2.real.name, ...examples.round2.fakes]) assert.ok(h.includes(`>${n}<`), `guide missing step2 choice ${n}`);
  assert.ok(h.includes(`‘${examples.hanbang.syllable}’으로 시작하는 GenRank 브랜드가 이번 주 데이터에 <b>0개</b>`));
  assert.ok(h.includes('한방 보너스 <strong>+100점</strong>'));
  assert.ok(h.includes(`data-dueum-example`) && h.includes(examples.dueum.prev.name) && h.includes(examples.dueum.next.name));
  assert.ok(h.includes(`${examples.dueum.from}’ → ‘${examples.dueum.to}`));

  // score formula — every tier and the worked example
  for (const s of ['기본', '+10', '1~3위', '+20', '4~10위', '+12', '11~30위', '+6', '그 외', '+3', '콤보 × 5', '최대 +50', '10초 이상 남으면', '5초 이상 남으면', '+100', `${examples.score.total}점`]) {
    assert.ok(h.includes(s), `guide missing score item: ${s}`);
  }
  assert.ok(h.includes(`기본 ${examples.score.base} + 카테고리 순위 ${examples.score.rankBonus} + 콤보 ${examples.score.comboBonus} + 시간 ${examples.score.timeBonus} = <strong>${examples.score.total}점</strong>`));

  // usage sections + data source / weekly refresh
  for (const s of ['오늘의 5문제', '친구 도전장', '내 브랜드 최장 체인 계산기', '내 브랜드 도감', 'GenRank.com', 'API v2', 'language=ko', dataset.weekStart, '매주 월요일 09:00 KST', "cron: '0 0 * * 1'", 'GENRANK_API_KEY', formatNumber(dataset.count)]) {
    assert.ok(h.includes(s), `guide missing: ${s}`);
  }
  assert.equal(h.includes('NaN'), false);
  assert.equal(h.includes('undefined'), false);
  assert.equal(h.includes('${'), false);
  // no secret-looking material
  assert.equal(/Bearer\s+[A-Za-z0-9._-]{10,}/.test(h), false);
});

// ===================== highlights (data tab top) =============================

test('v5 highlights: four data-backed findings with exact snapshot numbers', () => {
  const hl = report.highlights;
  assert.equal(hl.length, 4);
  assert.deepEqual(hl.map((h) => h.id), ['unreachable-highlight', 'blackhole-highlight', 'syllable-category-highlight', 'chain-highlight']);

  // 1) GenRank #1 (rank field === 1) is unreachable — its first syllable never appears as another brand's last syllable
  const rankOne = dataset.brands.slice().sort((a, b) => a.rank - b.rank)[0];
  const rankOneReachable = dataset.brands.some((b) => b.name !== rankOne.name && dueumSyllable(b.name.at(-1)) === dueumSyllable(rankOne.name[0]));
  assert.equal(rankOneReachable, false, 'snapshot assumption: #1 brand has in-degree 0');
  const h1 = hl[0];
  assert.ok(h1.title.includes('GenRank 1위') && h1.title.includes(rankOne.name) && h1.title.includes('도달할 수 없어요'));
  assert.equal(h1.big, formatNumber(report.unreachable.count));
  assert.equal(h1.bigUnit, `개 · 전체의 ${report.unreachable.pct}%`);
  assert.equal(h1.bars[0].value, report.unreachable.count);
  assert.equal(h1.bars[1].value + report.unreachable.count, report.nodes);
  assert.equal(h1.bars[0].max, report.nodes);

  // 2) black-hole syllable: count ends vs starts straight from the dataset
  const h2 = hl[1];
  const endS = dataset.brands.filter((b) => b.name.endsWith('스')).length;
  const startS = dataset.brands.filter((b) => dueumSyllable(b.name[0]) === '스').length;
  assert.equal(h2.bars[0].value, endS);
  assert.equal(h2.bars[1].value, startS);
  assert.equal(h2.bars[0].max, endS);
  assert.ok(h2.title.includes(`‘스’로 끝나는 브랜드는 ${endS}개`) && h2.title.includes(`${startS}개뿐`));
  assert.equal(report.blackholes[0].syllable, '스');
  assert.ok(h2.note.includes(`‘${report.blackholes[1].syllable}’`));

  // 3) one syllable → one industry: ‘권’ 9 brands, 7 of them 증권사, 0 brands start with ‘권’
  const h3 = hl[2];
  const kwon = dataset.brands.filter((b) => b.name.endsWith('권'));
  const kwonSecurities = kwon.filter((b) => b.name.includes('증권'));
  assert.equal(kwon.length, 9);
  assert.equal(kwonSecurities.length, 7);
  assert.equal(dataset.brands.filter((b) => dueumSyllable(b.name[0]) === '권').length, 0);
  assert.equal(h3.title, '‘권’으로 끝나는 브랜드 9개 중 7개가 증권사');
  assert.equal(h3.bars[0].value, 7);
  assert.equal(h3.bars[0].max, 9);
  assert.equal(h3.bars[1].value, 2);
  for (const b of h3.brands) assert.ok(kwon.some((k) => k.name === b.name), `${b.name} must end with 권`);
  assert.ok(h3.sub.includes('‘권’으로 시작하는 브랜드는 0개') && h3.sub.includes('모두 한방'));

  // 4) longest chain card matches the graph report
  const h4 = hl[3];
  assert.equal(h4.big, formatNumber(report.longestChain.length));
  assert.ok(h4.title.includes(`‘${report.longestChain.start}’`) && h4.title.includes(`‘${report.longestChain.end}’`));
  assert.ok(h4.title.includes(`${report.longestChain.length}개`));
  assert.ok(h4.chain.some((c) => c && c.name === report.longestChain.start));
  assert.ok(h4.chain.some((c) => c && c.name === report.longestChain.end));
  assert.ok(h4.chain.every((c, i) => (c === null ? i === 3 : allNames.has(c.name))));

  // no NaN/undefined anywhere in computed highlights
  assert.deepEqual(findBadValues(hl), []);
});

test('v5 highlights: board and cards render bars, chain, links and escape content safely', () => {
  const board = highlightsBoardHTML(report, { id: 'data-highlights-title' });
  assert.ok(board.includes('data-highlights-board'));
  assert.ok(board.includes('id="data-highlights-title"'));
  assert.equal((board.match(/data-highlight="/g) || []).length, 4);
  assert.ok(board.includes('사람이 바로 읽는 발견 4가지'));
  assert.ok(board.includes('TOP 4'));
  for (const h of report.highlights) {
    assert.ok(board.includes(`data-highlight="${h.id}"`));
    assert.ok(board.includes(h.title.replace(/'/g, '&#39;').replace(/&/g, '&amp;')) || board.includes(h.title), `board missing title ${h.id}`);
  }
  // bar widths: value / max, clamped 3..100
  const card = highlightCardHTML(report.highlights[1], 1);
  const widths = [...card.matchAll(/style="width:([\d.]+)%"/g)].map((m) => Number(m[1]));
  assert.equal(widths.length, 2);
  assert.equal(widths[0], 100);
  assert.equal(widths[1], Math.round((25 / 122) * 1000) / 10);
  assert.ok(card.includes('hl-chain') === false);
  const chainCard = highlightCardHTML(report.highlights[3], 3);
  assert.ok(chainCard.includes('hl-chain') && chainCard.includes('hl-chain__gap'));
  assert.ok(board.includes('href="/b/'));
  assert.ok(board.includes('https://www.genrank.com/ko-kr/'));
  // escaping: hostile content must not become markup
  const evil = highlightCardHTML({ id: 'x', kicker: '<b>k</b>', title: '<script>alert(1)</script>', sub: '"q"', bars: [{ label: '<i>', value: 1, max: 2, display: '<u>' }], brands: [] }, 0);
  assert.equal(evil.includes('<script>'), false);
  assert.ok(evil.includes('&lt;script&gt;'));
  assert.equal(highlightsBoardHTML(report).includes('NaN'), false);
  assert.equal(highlightsBoardHTML(null), '');
});

test('v5 data tab: highlights board is rendered first, before the full discovery report', () => {
  const src = readFileSync(join(ROOT, 'src', 'ui', 'insights.js'), 'utf-8');
  const hlIdx = src.indexOf('highlightsBoardHTML(report');
  const discIdx = src.indexOf('discoveryReportHTML(report)');
  assert.ok(hlIdx > 0, 'insights view must render highlightsBoardHTML');
  assert.ok(discIdx > hlIdx, 'highlights board must come before the discovery report');
  assert.ok(src.includes("import { highlightsBoardHTML } from './highlights.js';"));
});

// ===================== design refinement markers =============================

test('v5 play screen: stronger prompt/timer/choice hierarchy and answer micro-interactions are in CSS', () => {
  const css = readFileSync(join(ROOT, 'src', 'styles.css'), 'utf-8');
  for (const needle of [
    '.header-actions',
    '.info-btn--guide',
    '@keyframes timerPulse',
    '@keyframes choicePop',
    '@keyframes choiceShake',
    '.choice-card--revealed.is-picked-wrong',
    '.choice-card--revealed.is-picked-right',
    '.choice-card--revealed.is-real',
    '.next-step',
    '.step-num',
    '.hl-card',
    '.hl-bar-fill--a',
    'prefers-reduced-motion: reduce',
  ]) {
    assert.ok(css.includes(needle), `styles.css missing ${needle}`);
  }
  // play-screen focal point: solid blue syllable tile + thicker timer bar
  const tile = css.slice(css.lastIndexOf('.syllable-tile {'));
  assert.ok(/\.syllable-tile \{[^}]*background: var\(--blue\)/.test(tile.slice(0, 400)));
  assert.ok(/\.timer-bar \{\s*height: 7px/.test(css.slice(css.indexOf('v5 —'))));
  // choice cards get a press state and focus ring
  assert.ok(css.includes('button.choice-card:active'));
  assert.ok(css.includes('button.choice-card:focus-visible'));
});

test('v5 result screen: next-step card guides the 1→2→3 action while keeping the funnel order intact', () => {
  const src = readFileSync(join(ROOT, 'src', 'ui', 'chain.js'), 'utf-8');
  assert.ok(src.includes('data-next-step'));
  assert.ok(src.includes('다음에 뭘 할까요?'));
  assert.ok(src.includes('class="step-num" aria-hidden="true">1</span>'));
  assert.ok(src.includes('class="step-num step-num--soft" aria-hidden="true">2</span>'));
  assert.ok(src.includes('1번을 누르면'));
  // direct children of .funnel stay primary → secondary → links (v4 checks rely on this order)
  const funnel = src.slice(src.indexOf('<div class="funnel" data-funnel>'), src.indexOf('<div class="summary-more">'));
  assert.ok(funnel.includes('${primary}') && funnel.includes('${secondary}') && funnel.includes('${links}'));
  assert.ok(funnel.indexOf('${primary}') < funnel.indexOf('${secondary}') && funnel.indexOf('${secondary}') < funnel.indexOf('${links}'));
  // daily-done screen gets the same next-step wrapper
  const done = src.slice(src.indexOf('summary--daily-done'));
  assert.ok(done.includes('data-next-step'));
});

test('v5 header/footer: home links to /guide from header and footer without crowding the first screen', () => {
  const mainSrc = readFileSync(join(ROOT, 'src', 'main.js'), 'utf-8');
  assert.ok(mainSrc.includes('class="header-actions"'));
  assert.ok(mainSrc.includes('<a class="info-btn info-btn--guide" href="/guide">플레이 방법</a>'));
  assert.ok(mainSrc.includes('<a href="/guide">플레이 방법</a>'));
  assert.ok(mainSrc.includes('플레이 방법 페이지'));
  // no new tab pill — the 4 mode tabs stay untouched
  const prer = readFileSync(join(ROOT, 'scripts', 'prerender.mjs'), 'utf-8');
  assert.ok(prer.includes('<a class="info-btn info-btn--guide" href="/guide">플레이 방법</a>'));
});

// ===================== prerender + sitemap ===================================

test('v5 prerender: /guide page is written next to 1,320 /b/ pages, home embeds highlights + guide link, sitemap lists /guide', () => {
  const { tmp, result } = buildToTmp();
  try {
    assert.equal(result.brandPages, dataset.brands.length);
    assert.equal(result.sitemapUrls, dataset.brands.length + 2);
    assert.ok(result.guideBytes > 15000, `guideBytes ${result.guideBytes}`);
    const guidePath = join(tmp, 'guide', 'index.html');
    assert.ok(existsSync(guidePath), 'dist/guide/index.html must exist');
    assert.equal(readFileSync(guidePath, 'utf-8'), guideHtml);

    const home = readFileSync(join(tmp, 'index.html'), 'utf-8');
    assert.ok(home.includes('data-highlights-board'));
    assert.equal((home.match(/data-highlight="/g) || []).length, 4);
    assert.ok(home.includes('href="/guide"') && home.includes('플레이 방법'));
    assert.equal(home.includes('NaN'), false);
    assert.equal(home.includes('${'), false);

    const sitemap = readFileSync(join(tmp, 'sitemap.xml'), 'utf-8');
    assert.equal((sitemap.match(/<loc>/g) || []).length, dataset.brands.length + 2);
    assert.ok(sitemap.includes(`<loc>${SITE_URL}/guide</loc>`));
    assert.equal(buildSitemap(dataset), sitemap);
    // the guide URL sits right after home and before brand pages
    const idxHome = sitemap.indexOf(`<loc>${SITE_URL}/</loc>`);
    const idxGuide = sitemap.indexOf(`<loc>${SITE_URL}/guide</loc>`);
    const idxBrand = sitemap.indexOf(`<loc>${SITE_URL}/b/`);
    assert.ok(idxHome < idxGuide && idxGuide < idxBrand);

    const robots = readFileSync(join(tmp, 'robots.txt'), 'utf-8');
    assert.ok(robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('v5 brand pages keep their header logo and add no guide-specific breakage (spot check)', () => {
  const { tmp } = buildToTmp();
  try {
    for (const name of ['다이소', '토스']) {
      const b = dataset.brands.find((x) => x.name === name);
      const html = readFileSync(join(tmp, 'b', b.slug, 'index.html'), 'utf-8');
      assert.ok(html.includes('<span class="bp-logo" aria-hidden="true">말</span>'));
      assert.ok(html.includes('href="/"'));
      assert.ok(html.includes(`<loc>`) === false);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ===================== docs ==================================================

test('v5 docs: README documents the guide page, design upgrade, highlight findings, 390px screenshots, API v2 flow and cron', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf-8');
  for (const needle of [
    'v5',
    '/guide',
    '플레이 방법',
    '한방 보너스',
    '두음법칙',
    '한 글자에 몰린 업종',
    '출발선이 다른 1위',
    '블랙홀 글자',
    'docs/screenshots/v5-mobile-home.png',
    'docs/screenshots/v5-mobile-play.png',
    'docs/screenshots/v5-mobile-result.png',
    'docs/screenshots/v5-mobile-guide.png',
    'docs/screenshots/v5-mobile-data.png',
    'docs/screenshots/v5-mobile-guide-example.png',
    '/api/v2/categories',
    "/api/v2/categories/{key}/rankings",
    "cron: '0 0 * * 1'",
    '09:00 KST',
    'npm test',
    'npm run verify:v5',
    'src/ui/guide.js',
    'src/ui/highlights.js',
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }
  // no secrets in README
  assert.equal(/Bearer\s+[A-Za-z0-9._-]{10,}/.test(readme), false);
  assert.equal(/GENRANK_API_KEY\s*=\s*[A-Za-z0-9]/.test(readme), false);
});

test('v5 package: version bumped and the v5 test suite is wired into npm test', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
  assert.equal(pkg.version, '0.5.0');
  assert.ok(pkg.scripts.test.includes('tests/v5.test.mjs'));
  assert.ok(pkg.scripts['verify:v5'].includes('verify_v5.py'));
  assert.ok((pkg.description || '').length > 10);
});
