import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createEngine, formatNumber } from '../src/engine.js';
import { dueumSyllable } from '../src/hangul.js';
import {
  effectiveStreak,
  formatCountdown,
  kstDateKey,
  kstDateLabel,
  msUntilNextKstMidnight,
  pickDailyTheme,
} from '../src/daily.js';
import { popularBrands, POPULAR_PICK_NAMES } from '../src/collection.js';
import {
  CALC_CONFIG,
  buildChainShareUrl,
  chainRarityTable,
  chainShareText,
  computeChainCalc,
  greedyChainIds,
  longestChainFrom,
  parseChainQuery,
  rarityFor,
  reachableCount,
} from '../src/chain-calc.js';
import { buildBrandGraph, verifyChainEdges } from '../src/graph-report.js';
import { emptyStateHTML, popularButtonsHTML } from '../src/ui/empty.js';
import { retentionCardHTML, quickCardsHTML } from '../src/ui/retention.js';
import { SITE_URL, generateSite } from '../scripts/prerender.mjs';
import { auditSeo } from '../scripts/verify_seo.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const engine = createEngine(dataset.brands);
const graph = buildBrandGraph(engine);
const byName = new Map(dataset.brands.map((b) => [b.name, b]));
const START = '다이소';
const calc = computeChainCalc(engine, START, { graph });

// ===================== chain calculator (v4) =================================

test('v4 chain-calc: longest chain from a brand starts at that brand, every edge is a valid dueum link, no repeats', () => {
  assert.ok(calc);
  assert.equal(calc.start.name, START);
  assert.equal(calc.chain[0].name, START);
  assert.ok(calc.length >= 15, `length ${calc.length}`);
  assert.equal(calc.length, calc.chain.length);
  const names = calc.chain.map((b) => b.name);
  assert.equal(new Set(names).size, names.length, 'no repeated brand');
  assert.ok(verifyChainEdges(names, dataset.brands).ok, 'edges must satisfy dueum word-chain rule');
  for (let i = 1; i < names.length; i += 1) {
    assert.equal(dueumSyllable(names[i - 1].at(-1)), dueumSyllable(names[i][0]));
  }
  // preview = first PREVIEW_LIMIT brands of the full chain
  assert.equal(calc.preview.length, Math.min(calc.previewLimit, calc.length));
  assert.deepEqual(calc.preview.map((b) => b.name), names.slice(0, calc.preview.length));
  // DFS result can never be shorter than the greedy baseline from the same start
  const startIdx = graph.index.get(START);
  const greedy = greedyChainIds(graph, startIdx);
  assert.ok(calc.length >= greedy.length, `${calc.length} < greedy ${greedy.length}`);
  assert.ok(calc.steps <= CALC_CONFIG.budget);
});

test('v4 chain-calc: reachable count, black-hole ending syllable and dead-end brand are consistent with the engine', () => {
  assert.equal(calc.reachable.count, reachableCount(graph, graph.index.get(START)));
  // independent BFS
  const seen = new Set([START]);
  const queue = [graph.index.get(START)];
  while (queue.length) {
    const u = queue.shift();
    for (const v of graph.out[u]) {
      const nm = graph.names[v];
      if (!seen.has(nm)) {
        seen.add(nm);
        queue.push(v);
      }
    }
  }
  assert.equal(calc.reachable.count, seen.size);
  assert.ok(calc.reachable.pct > 0 && calc.reachable.pct <= 100);
  assert.equal(calc.length, calc.chain.length);
  const last = calc.chain.at(-1);
  assert.equal(calc.last.name, last.name);
  const lastSyllable = last.name.at(-1);
  assert.equal(calc.blackhole.syllable, lastSyllable);
  const expectedOut = engine.candidatesFor(lastSyllable, { used: new Set([last.name]), dueum: true }).length;
  assert.equal(calc.blackhole.outCount, expectedOut);
  assert.equal(calc.blackhole.deadEnd, expectedOut === 0);

  // a dead-end brand: chain length 1, blackhole is its own last syllable, 0 follow-ups
  const deadBrand = dataset.brands.find((b) => engine.isDeadEnd(b.name));
  const deadCalc = computeChainCalc(engine, deadBrand.name, { graph });
  assert.equal(deadCalc.length, 1);
  assert.equal(deadCalc.blackhole.deadEnd, true);
  assert.equal(deadCalc.blackhole.outCount, 0);
  assert.equal(deadCalc.blackhole.syllable, deadBrand.name.at(-1));
  assert.equal(deadCalc.reachable.count, 1);
});

test('v4 chain-calc: rarity "상위 N%" is deterministic, bounded and based on the all-brand greedy baseline', () => {
  const table = chainRarityTable(graph);
  assert.equal(table.total, dataset.brands.length);
  assert.equal(table.lengths.length, dataset.brands.length);
  assert.ok(table.avg > 0 && table.max >= table.avg);
  const a = rarityFor(graph, graph.index.get(START));
  const b = rarityFor(graph, graph.index.get(START));
  assert.deepEqual(a, b);
  assert.ok(a.topPct >= 1 && a.topPct <= 100);
  assert.equal(a.total, dataset.brands.length);
  assert.equal(a.greedyLength, table.lengths[graph.index.get(START)]);
  // rank = 1 + number of brands with a strictly longer baseline chain
  let better = 0;
  for (let i = 0; i < table.total; i += 1) if (table.lengths[i] > a.greedyLength) better += 1;
  assert.equal(a.rank, better + 1);
  assert.equal(a.topPct, Math.max(1, Math.ceil((a.rank / table.total) * 100)));
  // the strongest baseline brand is rank 1 (top 1%)
  const bestIdx = [...table.lengths].indexOf(table.max);
  assert.equal(rarityFor(graph, bestIdx).rank, 1);
  assert.equal(rarityFor(graph, bestIdx).topPct, 1);
  // another brand produces its own result
  const tos = computeChainCalc(engine, '토스', { graph });
  assert.ok(tos && tos.rarity.topPct >= 1 && tos.rarity.topPct <= 100);
  assert.notEqual(tos.start.name, calc.start.name);
});

test('v4 chain-calc: empty/unknown brands return null; share URL and text round-trip through ?chain=', () => {
  assert.equal(computeChainCalc(engine, '존재하지않는브랜드', { graph }), null);
  assert.equal(computeChainCalc(engine, '', { graph }), null);
  const emptyGraph = { brands: [], names: [], index: new Map(), out: [], inn: [], outDeg: [], inDeg: [] };
  assert.equal(longestChainFrom(emptyGraph, 0).length, 0);
  assert.equal(reachableCount(emptyGraph, 0), 0);

  const url = buildChainShareUrl(START);
  assert.equal(url, `${SITE_URL}/?chain=${encodeURIComponent(START)}`);
  assert.equal(parseChainQuery(`?chain=${encodeURIComponent(START)}`), START);
  assert.equal(parseChainQuery('?chain=%20%20'), null);
  assert.equal(parseChainQuery('?foo=bar'), null);
  assert.equal(parseChainQuery(''), null);

  const text = chainShareText(calc);
  assert.ok(text.includes('브랜드 말잇기 최장 체인'));
  assert.ok(text.includes(`‘${START}’에서 ${calc.length}개 브랜드`));
  assert.ok(text.includes(`상위 ${calc.rarity.topPct}%`));
  assert.ok(text.includes(`도달 가능한 브랜드 ${calc.reachable.count}개`));
  assert.ok(text.includes(calc.blackhole.syllable));
  assert.ok(text.includes(url));
  assert.equal(chainShareText(null), '');
});

// ===================== daily retention helpers (v4) ==========================

test('v4 daily: effectiveStreak keeps the streak only when the last completion is today or yesterday', () => {
  const today = '2026-12-31';
  assert.equal(effectiveStreak({ lastDate: today, streak: 3 }, today), 3);
  assert.equal(effectiveStreak({ lastDate: '2026-12-30', streak: 3 }, today), 3);
  assert.equal(effectiveStreak({ lastDate: '2026-12-29', streak: 3 }, today), 0);
  assert.equal(effectiveStreak({ lastDate: null, streak: 0 }, today), 0);
  assert.equal(effectiveStreak(null, today), 0);
});

test('v4 daily: kstDateLabel weekday + pickDailyTheme is deterministic, valid and changes day to day', () => {
  assert.equal(kstDateLabel('2026-12-31').label, '12월 31일 목요일');
  assert.equal(kstDateLabel('2027-01-01').label, '1월 1일 금요일');
  const themeA = pickDailyTheme(engine, '2026-12-31');
  const themeB = pickDailyTheme(engine, '2026-12-31');
  assert.ok(themeA);
  assert.deepEqual(
    { category: themeA.category, brand: themeA.brand.name, label: themeA.dateLabel },
    { category: themeB.category, brand: themeB.brand.name, label: themeB.dateLabel },
  );
  assert.ok(themeA.brand.catName === themeA.category);
  assert.ok(byName.has(themeA.brand.name));
  assert.equal(themeA.dateLabel, '12월 31일 목요일');
  const inCat = dataset.brands.filter((b) => b.catName === themeA.category).length;
  assert.ok(inCat >= 8);
  assert.equal(themeA.categoryCount, inCat);
  // over two weeks the deterministic daily themes should rotate
  const cats = new Set();
  for (let d = 1; d <= 14; d += 1) {
    const key = `2027-01-${String(d).padStart(2, '0')}`;
    cats.add(pickDailyTheme(engine, key).category);
  }
  assert.ok(cats.size >= 5, `only ${cats.size} distinct themes in 14 days`);
  // countdown helpers still produce a valid HH:MM:SS
  const ms = msUntilNextKstMidnight(Date.UTC(2026, 11, 31, 0, 0, 0));
  assert.match(formatCountdown(ms), /^\d{2}:\d{2}:\d{2}$/);
});

// ===================== empty state + popular brands (v4) ====================

test('v4 empty-state: popularBrands is deterministic, snapshot-backed and offers recognizable names', () => {
  const picks = popularBrands(dataset.brands, 5);
  assert.equal(picks.length, 5);
  for (const b of picks) assert.ok(byName.has(b.name));
  assert.ok(picks.some((b) => b.name === '다이소'));
  assert.equal(new Set(picks.map((b) => b.name)).size, 5);
  assert.deepEqual(
    popularBrands(dataset.brands, 5).map((b) => b.name),
    picks.map((b) => b.name),
  );
  assert.equal(popularBrands(dataset.brands, 3).length, 3);
  // every curated suggestion that exists in the snapshot is offered before fallback picks
  const top8 = popularBrands(dataset.brands, POPULAR_PICK_NAMES.length);
  assert.ok(top8.length <= POPULAR_PICK_NAMES.length);
  for (const b of top8) assert.ok(byName.has(b.name));
});

test('v4 empty-state: shared UI renders the reason, popular-brand buttons and the reset action', () => {
  const brands = popularBrands(dataset.brands, 3);
  const html = emptyStateHTML({
    title: '‘zzz’와 일치하는 브랜드가 없어요',
    desc: '검색어를 줄이거나 지워 보세요.',
    popular: brands,
    popularAttr: 'data-calc-pick',
    clearLabel: '검색어 지우기',
    clearAttrs: 'data-calc-clear',
  });
  assert.ok(html.includes('data-empty-state'));
  assert.ok(html.includes('‘zzz’와 일치하는 브랜드가 없어요'));
  assert.ok(html.includes('추천 인기 브랜드'));
  assert.equal((html.match(/data-calc-pick="/g) || []).length, 3);
  assert.ok(html.includes('data-calc-clear'));
  assert.ok(html.includes('검색어 지우기'));
  for (const b of brands) assert.ok(html.includes(`data-calc-pick="${b.name}"`));
  // link mode (collection empty state) links popular picks to /b/ pages
  const links = popularButtonsHTML(brands, { href: true });
  for (const b of brands) assert.ok(links.includes(`href="/b/${encodeURIComponent(b.slug)}"`));
});

test('v4 retention card markup: streak, collection N/1,320, countdown and daily theme are all present', () => {
  const theme = pickDailyTheme(engine, '2026-12-31');
  const html = retentionCardHTML({
    theme,
    streak: 4,
    collection: { seen: 42, total: engine.count, pct: 3.2 },
    countdown: '12:34:56',
  });
  assert.ok(html.includes('data-retention-card'));
  assert.ok(html.includes('연속 도전'));
  assert.ok(html.includes('4일'));
  assert.ok(html.includes('도감 수집률 3.2%'));
  assert.ok(html.includes(`42<small>/${formatNumber(engine.count)}</small>`));
  assert.ok(html.includes('다음 문제까지'));
  assert.ok(html.includes('12:34:56'));
  assert.ok(html.includes(theme.dateLabel));
  assert.ok(html.includes(theme.category));
  assert.ok(html.includes(theme.brand.name));
  assert.ok(html.includes(`href="/b/${encodeURIComponent(theme.brand.slug)}"`));
  // quick cards point at the calculator and the 5-finding report
  const quick = quickCardsHTML();
  assert.ok(quick.includes('data-open-chain') && quick.includes('최장 체인 계산기'));
  assert.ok(quick.includes('data-open-data') && quick.includes('발견 리포트'));
  const quickLinks = quickCardsHTML({ linkMode: true });
  assert.ok(quickLinks.includes('href="/#chain"') && quickLinks.includes('href="/#data"'));
});

// ===================== prerender + SEO (v4) =================================

function buildToTmp(prefix) {
  const tmp = mkdtempSync(join(tmpdir(), prefix));
  mkdirSync(join(tmp, 'data'), { recursive: true });
  writeFileSync(
    join(tmp, 'index.html'),
    '<!doctype html><html lang="ko"><head><title>브랜드 말잇기</title><meta name="description" content="x"><meta property="og:title" content="x"><meta property="og:description" content="x"><meta property="og:url" content="https://brand-wordchain.vercel.app/"><link rel="canonical" href="https://brand-wordchain.vercel.app/" /></head><body><div id="app"></div><script type="module" src="./assets/index.js"></script></body></html>',
  );
  generateSite({ dataset, distDir: tmp });
  return tmp;
}

test('v4 prerender: static home carries the target persona line, retention card, quick cards and chain-calculator entry', () => {
  const tmp = buildToTmp('bw-v4-');
  try {
    const home = readFileSync(join(tmp, 'index.html'), 'utf-8');
    assert.ok(home.includes('출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제'));
    assert.ok(home.includes('class="hero-target"'));
    // retention card
    assert.ok(home.includes('data-retention-card'));
    assert.ok(home.includes('data-retention-streak'));
    assert.ok(home.includes('data-retention-collection'));
    assert.ok(home.includes(`0<small>/${formatNumber(dataset.count)}</small>`));
    assert.ok(home.includes('data-retention-countdown'));
    assert.match(home, /data-retention-countdown>\d{2}:\d{2}:\d{2}</);
    assert.ok(home.includes('data-retention-theme'));
    assert.ok(home.includes('도감 수집률'));
    const theme = pickDailyTheme(engine, kstDateKey());
    assert.ok(home.includes(theme.category));
    assert.ok(home.includes(theme.brand.name));
    // quick cards → calculator + discovery report
    assert.ok(home.includes('href="/#chain"') && home.includes('href="/#data"'));
    assert.ok(home.includes('최장 체인 계산기'));
    assert.ok(home.includes('발견 리포트'));
    // calculator teaser + prefilled ?chain= link
    assert.ok(home.includes('id="chain-calculator"'));
    assert.ok(home.includes('/?chain='));
    assert.ok(home.includes('내 브랜드 최장 체인 계산기'));
    assert.ok(home.includes('내 브랜드 최장 체인 계산기는 무엇인가요?'));
    assert.ok(home.includes('누구를 위한 게임인가요?'));
    // no template leaks
    assert.equal(home.includes('NaN'), false);
    assert.equal(home.includes('undefined'), false);
    assert.equal(home.includes('${'), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('v4 seo: every /b/{slug} page passes the full audit (unique title/description/og/canonical) and home meta is complete', () => {
  const tmp = buildToTmp('bw-v4-seo-');
  try {
    const result = auditSeo(tmp, { dataset });
    assert.equal(result.total, dataset.brands.length);
    assert.equal(result.checked, dataset.brands.length);
    assert.deepEqual(result.failures.slice(0, 5), []);
    assert.equal(result.failures.length, 0);
    assert.ok(result.home);
    for (const key of ['title', 'description', 'ogTitle', 'ogDescription', 'ogUrl', 'canonical']) {
      assert.ok(result.home[key], `home missing ${key}`);
    }
    assert.equal(result.home.canonical, `${SITE_URL}/`);
    assert.equal(result.samples.length, 5);
    for (const s of result.samples) {
      assert.ok(s.title && s.title.includes(s.name));
      assert.ok(s.description && s.description.includes(s.name));
      assert.equal(s.ogTitle, s.title);
      assert.equal(s.ogDescription, s.description);
      assert.equal(s.ogUrl, s.url);
      assert.equal(s.canonical, s.url);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

// ===================== funnel markup guards + docs (v4) =====================

test('v4 funnel: result screens expose the primary/secondary/link CTA funnel', () => {
  const chainSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain.js'), 'utf-8');
  // primary share CTA with my score
  assert.ok(chainSrc.includes('친구에게 같은 문제 보내기 (${formatNumber(safeScore)}점)'));
  assert.ok(chainSrc.includes('친구에게 5문제 도전장 보내기 (${formatNumber(safeScore)}점)'));
  // secondary: retry wrong answers, or chain-calc with the brand just seen
  assert.ok(chainSrc.includes('틀린 문제 다시 풀기'));
  assert.ok(chainSrc.includes('방금 본 브랜드로 체인 계산'));
  assert.ok(chainSrc.includes("action === 'chain-calc'"));
  // link CTA: GenRank page of today's brand + full discovery report
  assert.ok(chainSrc.includes('오늘 발견한 브랜드 ‘${esc(linkBrand.name)}’ GenRank에서 보기'));
  assert.ok(chainSrc.includes('발견 리포트 전체 보기'));
  // daily-already-done screen also funnels to the theme brand's chain
  assert.ok(chainSrc.includes('오늘의 테마 브랜드로 체인 계산'));
  // calculator has its own "이 체인 공유하기" primary + link CTAs
  const calcSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain-calc.js'), 'utf-8');
  assert.ok(calcSrc.includes('이 체인 공유하기'));
  assert.ok(calcSrc.includes('GenRank에서 ‘${esc(s.name)}’ 보기'));
  assert.ok(calcSrc.includes('발견 리포트 전체 보기'));
  assert.ok(calcSrc.includes('data-empty-state') === false); // empty state comes from the shared helper
});

test('v4 docs: README documents target persona, retention, chain calculator, funnel, empty state, local run, API v2, cron and screenshots', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf-8');
  for (const needle of [
    '직장인·취준생',
    '출근길 3분',
    '최장 체인 계산기',
    '상위 N%',
    '블랙홀 글자',
    '도달 가능한 브랜드',
    '연속 도전',
    '도감 수집률',
    '다음 문제까지',
    '오늘의 테마',
    '친구 도전장 보내기',
    '틀린 문제 다시 풀기',
    '방금 본 브랜드로 체인 계산',
    'Empty State',
    '추천 인기 브랜드',
    '검색어 지우기',
    'npm install',
    'npm run dev',
    'npm test',
    'npm run build',
    'npm run verify:seo',
    '/api/v2/categories',
    '/api/v2/categories/{key}/rankings',
    "cron: '0 0 * * 1'",
    '09:00 KST',
    'verification/v4-mobile-home.png',
    'verification/v4-mobile-chain.png',
    'verification/v4-mobile-result.png',
    'verification/v4-mobile-empty.png',
    'src/chain-calc.js',
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }
});
