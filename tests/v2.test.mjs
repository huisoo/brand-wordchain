import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, existsSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createEngine, createSession, createRng, familiarityWeight } from '../src/engine.js';
import { buildFakeChoices, CURATED_COUNT } from '../src/fakes.js';
import { dueumSyllable } from '../src/hangul.js';
import {
  DAILY_COUNT,
  applyDailyResult,
  createEmptyDailyRecord,
  dailyEmojiPattern,
  dailyShareText,
  dailySeed,
  formatCountdown,
  isDailyDone,
  kstDateKey,
  msUntilNextKstMidnight,
  parseDailyRecord,
  pickDailyBrands,
  previousDateKey,
} from '../src/daily.js';
import {
  computeWeeklyInsights,
  deriveRunInsights,
  pickCategoryBrands,
} from '../src/insights.js';
import {
  COLLECTION_KEY,
  collectionCategories,
  collectionSummary,
  createEmptyCollection,
  filterCollection,
  parseCollection,
  recordResult,
  recordSeen,
  searchBrands,
} from '../src/collection.js';
import {
  SITE_URL,
  buildFeaturedChain,
  buildRobots,
  buildSitemap,
  generateSite,
  renderBrandPage,
} from '../scripts/prerender.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(
  readFileSync(join(__dirname, '..', 'public', 'data', 'brands.json'), 'utf-8'),
);
const engine = createEngine(dataset.brands);
const byName = new Map(dataset.brands.map((b) => [b.name, b]));
const allNames = new Set(dataset.brands.map((b) => b.name));
const PURE_HANGUL = /^[가-힣]{2,8}$/;

// ===================== 오늘의 5문제 ==========================================

test('daily: KST date key flips at 15:00 UTC (midnight KST)', () => {
  assert.equal(kstDateKey(Date.UTC(2026, 11, 29, 14, 59, 59)), '2026-12-29');
  assert.equal(kstDateKey(Date.UTC(2026, 11, 29, 15, 0, 0)), '2026-12-30');
  assert.equal(kstDateKey(Date.UTC(2026, 11, 30, 5, 0, 0)), '2026-12-30');
  assert.equal(previousDateKey('2027-01-01'), '2026-12-31');
  assert.equal(previousDateKey('2026-03-01'), '2026-02-28');
});

test('daily: countdown reaches the next KST midnight and formats HH:MM:SS', () => {
  const justBefore = Date.UTC(2026, 11, 29, 14, 59, 30); // 23:59:30 KST
  assert.equal(msUntilNextKstMidnight(justBefore), 30000);
  assert.equal(msUntilNextKstMidnight(Date.UTC(2026, 11, 29, 15, 0, 0)), 86400000);
  assert.equal(formatCountdown(30000), '00:00:30');
  assert.equal(formatCountdown(3661000), '01:01:01');
  assert.equal(formatCountdown(-5), '00:00:00');
  assert.equal(formatCountdown(msUntilNextKstMidnight(Date.UTC(2026, 11, 29, 0, 0, 0))), '15:00:00');
});

test('daily: 5 brands are deterministic per KST date, distinct and recognizable', () => {
  const a = pickDailyBrands(engine, '2026-12-30', DAILY_COUNT);
  const b = pickDailyBrands(engine, '2026-12-30', DAILY_COUNT);
  assert.equal(a.length, DAILY_COUNT);
  assert.deepEqual(a.map((x) => x.name), b.map((x) => x.name));
  assert.equal(new Set(a.map((x) => x.name)).size, DAILY_COUNT);
  for (const brand of a) {
    assert.ok(brand.score >= 40, `${brand.name} score ${brand.score}`);
    assert.ok(brand.name.length <= 6);
    // fakes exist for each daily answer
    const fakes = buildFakeChoices(brand.name, { allNames });
    assert.equal(fakes.length, 2);
  }
  const other = pickDailyBrands(engine, '2026-12-31', DAILY_COUNT);
  assert.notDeepEqual(a.map((x) => x.name), other.map((x) => x.name));
  assert.equal(dailySeed('2026-12-30'), 'daily:2026-12-30');
});

test('daily: streak continues on consecutive KST days, resets after a gap, same-day replay is idempotent', () => {
  let rec = createEmptyDailyRecord();
  rec = applyDailyResult(rec, '2026-12-28', { correct: 3, total: 5, score: 400, pattern: '🟩🟩🟩🟥🟥' });
  assert.equal(rec.streak, 1);
  assert.equal(rec.lastDate, '2026-12-28');
  assert.equal(rec.best, 400);
  assert.equal(isDailyDone(rec, '2026-12-28'), true);
  assert.equal(isDailyDone(rec, '2026-12-29'), false);

  rec = applyDailyResult(rec, '2026-12-29', { correct: 5, total: 5, score: 900, pattern: '🟩🟩🟩🟩🟩' });
  assert.equal(rec.streak, 2);
  assert.equal(rec.best, 900);

  // Replay same day: keeps first result & streak, only raises best.
  const replay = applyDailyResult(rec, '2026-12-29', { correct: 1, total: 5, score: 1200, pattern: '🟩🟥🟥🟥🟥' });
  assert.equal(replay.streak, 2);
  assert.equal(replay.lastResult.pattern, '🟩🟩🟩🟩🟩');
  assert.equal(replay.lastResult.correct, 5);
  assert.equal(replay.best, 1200);
  const worseReplay = applyDailyResult(rec, '2026-12-29', { correct: 1, total: 5, score: 100, pattern: '🟥🟥🟥🟥🟥' });
  assert.equal(worseReplay.best, 900);
  assert.equal(worseReplay.streak, 2);

  // Skipping a day resets the streak to 1.
  const afterGap = applyDailyResult(rec, '2026-12-31', { correct: 4, total: 5, score: 500, pattern: '🟩🟩🟩🟩🟥' });
  assert.equal(afterGap.streak, 1);
  assert.equal(afterGap.best, 900);
});

test('daily: emoji pattern, share text and corrupt localStorage fallback', () => {
  const pattern = dailyEmojiPattern([{ correct: true }, { correct: false }, { correct: true }, { correct: true }, { correct: false }]);
  assert.equal(pattern, '🟩🟥🟩🟩🟥');
  const share = dailyShareText('2026-12-30', { pattern, correct: 3, total: 5, score: 420 }, 3);
  assert.ok(share.includes('오늘의 5문제 · 2026-12-30'));
  assert.ok(share.includes(`🟩🟥🟩🟩🟥 3/5 · 420점`));
  assert.ok(share.includes('연속 3일'));
  assert.ok(share.includes('https://brand-wordchain.vercel.app'));

  // corrupt / hostile records fall back gracefully
  for (const bad of ['{broken', '"str"', '[]', 'null', '{"streak":"abc","lastDate":123,"lastResult":[]}', undefined]) {
    const rec = parseDailyRecord(bad);
    assert.equal(rec.streak, 0);
    assert.equal(rec.lastDate, null);
    assert.equal(rec.lastResult, null);
    assert.equal(isDailyDone(rec, '2026-12-30'), false);
  }
  const partial = parseDailyRecord('{"lastDate":"2026-12-29","streak":4,"best":700,"lastResult":{"date":"2026-12-29","correct":5,"total":5,"score":700,"pattern":"🟩🟩🟩🟩🟩"}}');
  assert.equal(partial.streak, 4);
  assert.equal(partial.lastResult.correct, 5);
});

// ===================== 데이터 인사이트 =======================================

test('insights: weekly facts are derived from the real snapshot with real GenRank links', () => {
  const ins = computeWeeklyInsights(dataset);
  assert.equal(ins.total, dataset.count);
  assert.equal(ins.total, dataset.brands.length);
  assert.equal(ins.chainablePct, dataset.stats.chainablePct);
  assert.equal(ins.deadEnds, dataset.stats.deadEnds);
  assert.equal(ins.curatedCount, CURATED_COUNT);
  assert.ok(ins.avgScore > 0 && ins.avgScore < 300);
  assert.equal(ins.categoryCount, new Set(dataset.brands.map((b) => b.catName)).size);
  assert.equal(ins.rankOneCount, dataset.brands.filter((b) => b.rank === 1).length);

  // Risers: 5 items, sorted desc, all prev <= 300, real brand, real genrank.com link.
  assert.equal(ins.risers.length, 5);
  for (let i = 0; i < ins.risers.length; i += 1) {
    const r = ins.risers[i];
    const real = byName.get(r.name);
    assert.ok(real, `riser not in dataset: ${r.name}`);
    assert.equal(r.prev, real.prev);
    assert.equal(r.rank, real.rank);
    assert.equal(r.delta, real.prev - real.rank);
    assert.ok(r.prev <= 300 && r.delta > 0);
    assert.ok(r.url.startsWith('https://www.genrank.com/ko-kr/e/'));
    if (i > 0) assert.ok(ins.risers[i - 1].delta >= r.delta);
  }
  assert.ok(ins.fallers.length >= 1 && ins.fallers.every((f) => f.delta < 0));

  // Syllable hubs: counts match manual counts, sample really starts/ends with the syllable.
  for (const hub of ins.lastSyllables) {
    const manual = dataset.brands.filter((b) => b.name[b.name.length - 1] === hub.syllable).length;
    assert.equal(hub.count, manual, `last syllable ${hub.syllable}`);
    assert.equal(hub.sample.name[hub.sample.name.length - 1], hub.syllable);
    assert.ok(hub.sample.url.startsWith('https://www.genrank.com/ko-kr/e/'));
  }
  for (const hub of ins.firstSyllables) {
    const manual = dataset.brands.filter((b) => b.name[0] === hub.syllable).length;
    assert.equal(hub.count, manual, `first syllable ${hub.syllable}`);
    assert.equal(hub.sample.name[0], hub.syllable);
  }
  assert.equal(ins.lastSyllables[0].syllable, '스');

  // Categories: top 8 sorted desc, counts sum to <= total, share adds up.
  assert.equal(ins.topCategories.length, 8);
  for (let i = 0; i < ins.topCategories.length; i += 1) {
    const c = ins.topCategories[i];
    const manual = dataset.brands.filter((b) => b.catName === c.catName).length;
    assert.equal(c.count, manual);
    assert.ok(c.catUrl.startsWith('https://www.genrank.com/ko-kr/c/'));
    assert.ok(c.leader && c.leader.name);
    if (i > 0) assert.ok(ins.topCategories[i - 1].count >= c.count);
  }
  assert.equal(ins.snapshot.weekStart, '2026-12-27');
  assert.equal(ins.snapshot.weekLabel, '2026-53주');
});

test('insights: run summary facts come from the brands actually met in that run', () => {
  const riser = dataset.brands.find((b) => b.name === '신지모루'); // prev 264 → rank 23
  const killer = dataset.brands.find((b) => engine.isDeadEnd(b.name));
  const other = dataset.brands.find((b) => !engine.isDeadEnd(b.name) && b.name !== riser.name && b.catName === riser.catName) || dataset.brands[1];
  const history = [
    { real: riser, correct: true, deadEnd: false },
    { real: killer, correct: true, deadEnd: true },
    { real: other, correct: false, deadEnd: false, pickedName: '아무개' },
  ];
  const run = deriveRunInsights(history, engine);
  assert.equal(run.turns, 3);
  assert.equal(run.correct, 2);
  assert.equal(run.biggestRiser.name, '신지모루');
  assert.equal(run.biggestRiser.delta, riser.prev - riser.rank);
  assert.ok(run.killerBrands.some((b) => b.name === killer.name));
  assert.equal(run.topCategory.catName, riser.catName);
  assert.equal(run.topCategory.count, 2);
  assert.ok(run.weakCategory);
  assert.equal(run.weakCategory.catName, other.catName);
  assert.ok(run.avgNextCount != null);
  assert.ok(run.avgNextCount >= 0);
  // Manual cross-check of avg next count.
  const manualCounts = [riser, killer, other].map((b) => {
    const last = b.name[b.name.length - 1];
    return engine.candidatesFor(last, { dueum: true }).filter((x) => x.name !== b.name).length;
  });
  const expectedAvg = Math.round((manualCounts.reduce((a, c) => a + c, 0) / 3) * 10) / 10;
  assert.equal(run.avgNextCount, expectedAvg);
  assert.ok(run.metCount >= 2);

  // Empty history is safe.
  const empty = deriveRunInsights([], engine);
  assert.equal(empty.turns, 0);
  assert.equal(empty.biggestRiser, null);
  assert.equal(empty.killerBrands.length, 0);
});

test('insights: weak-category drill picks are deterministic and inside the category', () => {
  const cat = '패션 및 의류';
  const a = pickCategoryBrands(engine, cat, 5, 'seed-1');
  const b = pickCategoryBrands(engine, cat, 5, 'seed-1');
  assert.equal(a.length, 5);
  assert.deepEqual(a.map((x) => x.name), b.map((x) => x.name));
  assert.equal(new Set(a.map((x) => x.name)).size, 5);
  assert.ok(a.every((x) => x.catName === cat));
  assert.deepEqual(pickCategoryBrands(engine, '없는 카테고리', 5, 'x'), []);
});

// ===================== 내 브랜드 도감 ========================================

test('collection: seen / mastered / fooled / killer tracking and corrupt-data fallback', () => {
  let col = createEmptyCollection();
  assert.equal(collectionSummary(col, engine.count).seen, 0);
  for (const bad of ['{broken', '[]', 'null', '"x"', '{"brands":[]}', '{"brands":{"다이소":"bad","숨고":123}}']) {
    const parsed = parseCollection(bad);
    assert.ok(parsed && typeof parsed.brands === 'object');
    assert.equal(Object.keys(parsed.brands).length, 0);
  }
  assert.equal(COLLECTION_KEY, 'bw:collection');

  const daiso = byName.get('다이소');
  const seumgo = byName.get('숨고');
  const killer = dataset.brands.find((b) => engine.isDeadEnd(b.name));
  col = recordSeen(col, daiso, '2026-12-30T01:00:00.000Z');
  assert.equal(collectionSummary(col, engine.count).seen, 1);
  assert.equal(collectionSummary(col, engine.count).mastered, 0);

  col = recordResult(col, daiso, { correct: true, at: '2026-12-30T01:01:00.000Z' });
  assert.equal(col.brands['다이소'].seen, 2);
  assert.equal(col.brands['다이소'].correct, 1);
  assert.equal(col.brands['다이소'].wrong, 0);
  assert.equal(collectionSummary(col, engine.count).mastered, 1);

  col = recordResult(col, seumgo, { correct: false, timedOut: false, at: '2026-12-30T01:02:00.000Z' });
  assert.equal(col.brands['숨고'].wrong, 1);
  col = recordResult(col, killer, { correct: false, deadEnd: true, at: '2026-12-30T01:03:00.000Z' });
  assert.equal(col.brands[killer.name].killer, true);

  const summary = collectionSummary(col, engine.count);
  assert.equal(summary.seen, 3);
  assert.equal(summary.mastered, 1);
  assert.equal(summary.fooled, 2);
  assert.equal(summary.killer, 1);
  assert.ok(summary.pct > 0 && summary.pct < 1);

  // parse valid round-trip
  const roundTrip = parseCollection(JSON.stringify(col));
  assert.equal(collectionSummary(roundTrip, engine.count).seen, 3);
  assert.equal(roundTrip.brands['다이소'].correct, 1);

  // filters + search + clean empty results
  assert.equal(filterCollection(col, dataset.brands, { filter: 'all' }).length, 3);
  assert.equal(filterCollection(col, dataset.brands, { filter: 'mastered' }).length, 1);
  assert.equal(filterCollection(col, dataset.brands, { filter: 'fooled' }).length, 2);
  assert.equal(filterCollection(col, dataset.brands, { filter: 'killer' }).length, 1);
  assert.equal(filterCollection(col, dataset.brands, { query: '다이소' }).length, 1);
  assert.equal(filterCollection(col, dataset.brands, { query: '다이소', filter: 'fooled' }).length, 0);
  assert.equal(filterCollection(col, dataset.brands, { query: '없는브랜드xyz' }).length, 0);
  assert.equal(filterCollection(createEmptyCollection(), dataset.brands, {}).length, 0);

  // category progress
  const cats = collectionCategories(col, dataset.brands);
  assert.ok(cats.length >= 1);
  assert.ok(cats.every((c) => c.seen > 0 && c.total >= c.seen && c.mastered <= c.seen));

  // whole-snapshot search
  assert.equal(searchBrands(dataset.brands, '').total, 0);
  assert.ok(searchBrands(dataset.brands, '다이소').total >= 1);
  assert.equal(searchBrands(dataset.brands, 'zzzz없는것').total, 0);
});

// ===================== queue modes (오늘의 5문제 · 집중 도전) =================

test('engine: buildTurnForBrand makes a standalone 3-choice turn around one real brand', () => {
  for (const name of ['다이소', '무신사', '올리브영', '아벤느오떼르말']) {
    const brand = byName.get(name);
    const turn = engine.buildTurnForBrand(brand, { rng: createRng(`standalone-${name}`) });
    assert.equal(turn.syllable, brand.name[0]);
    assert.equal(turn.real.name, name);
    assert.equal(turn.choices.length, 3);
    assert.equal(turn.choices.filter((c) => c.isReal).length, 1);
    assert.equal(new Set(turn.choices.map((c) => c.name)).size, 3);
    const fakes = turn.choices.filter((c) => !c.isReal);
    assert.equal(fakes.length, 2);
    for (const f of fakes) {
      assert.match(f.name, PURE_HANGUL);
      assert.ok(!allNames.has(f.name), `fake collides: ${f.name}`);
      assert.notEqual(f.name, name);
    }
    // deterministic for the same seed
    const replay = engine.buildTurnForBrand(brand, { rng: createRng(`standalone-${name}`) });
    assert.deepEqual(replay.choices.map((c) => c.name), turn.choices.map((c) => c.name));
  }
});

test('session: daily mode plays the deterministic queue of 5 and ends on the last question', () => {
  const names = pickDailyBrands(engine, '2026-12-30', DAILY_COUNT).map((b) => b.name);
  const s1 = createSession(engine, { seed: dailySeed('2026-12-30'), mode: 'daily', queue: names });
  const s2 = createSession(engine, { seed: dailySeed('2026-12-30'), mode: 'daily', queue: names });
  const st = s1.state;
  assert.equal(st.mode, 'daily');
  assert.equal(st.queueTotal, 5);
  assert.equal(st.queuePos, 0);
  assert.equal(st.turn.real.name, names[0]);
  assert.deepEqual(s1.state.turn.choices.map((c) => c.name), s2.state.turn.choices.map((c) => c.name));

  // Answer: correct, wrong, correct, timeout, correct.
  for (let i = 0; i < 5; i += 1) {
    assert.equal(st.phase, 'choosing');
    assert.equal(st.turn.real.name, names[i]);
    const realIdx = st.turn.choices.findIndex((c) => c.isReal);
    const fakeIdx = st.turn.choices.findIndex((c) => !c.isReal);
    let reveal;
    if (i === 0 || i === 2 || i === 4) reveal = s1.pick(realIdx, { remainingSec: 12 });
    else if (i === 1) reveal = s1.pick(fakeIdx, { remainingSec: 9 });
    else reveal = s1.timeout();
    assert.equal(reveal.correct, i === 0 || i === 2 || i === 4);
    assert.equal(reveal.gameOver, i === 4);
    assert.equal(reveal.progress.index, i + 1);
    assert.equal(reveal.progress.total, 5);
    s1.advance();
    if (i < 4) assert.equal(st.phase, 'choosing');
  }
  assert.equal(st.status, 'over');
  assert.equal(st.turns, 5);
  assert.equal(st.correct, 3);
  assert.equal(st.wrong, 1);
  assert.equal(st.timeouts, 1);
  assert.equal(st.hearts, 3, 'daily mode never loses hearts');
  assert.equal(dailyEmojiPattern(st.history), '🟩🟥🟩🟥🟩');
  assert.ok(st.score > 0);
  assert.equal(s1.advance(), 'over');
});

test('session: drill mode replays only the missed brands and ignores hearts', () => {
  const missed = ['다이소', '무신사'];
  const s = createSession(engine, { seed: 'drill-test', mode: 'drill', queue: missed });
  const st = s.state;
  assert.equal(st.queueTotal, 2);
  assert.equal(st.turn.real.name, '다이소');
  assert.equal(st.turn.syllable, '다');
  // wrong answer on the first, still continues (no heart loss)
  const fakeIdx = st.turn.choices.findIndex((c) => !c.isReal);
  const r1 = s.pick(fakeIdx, { remainingSec: 5 });
  assert.equal(r1.correct, false);
  assert.equal(st.hearts, 3);
  assert.equal(r1.gameOver, false);
  s.advance();
  assert.equal(st.turn.real.name, '무신사');
  const realIdx = st.turn.choices.findIndex((c) => c.isReal);
  const r2 = s.pick(realIdx, { remainingSec: 12 });
  assert.equal(r2.correct, true);
  assert.equal(r2.gameOver, true);
  s.advance();
  assert.equal(st.status, 'over');
  assert.equal(st.turns, 2);
  assert.equal(st.correct, 1);
  assert.equal(st.wrong, 1);

  // Duplicate names are de-duplicated; empty queue ends immediately.
  const dedup = createSession(engine, { seed: 'x', mode: 'drill', queue: ['다이소', '다이소', '없는브랜드'] });
  assert.equal(dedup.state.queueTotal, 1);
  const empty = createSession(engine, { seed: 'x', mode: 'drill', queue: [] });
  assert.equal(empty.state.status, 'over');
});

// ===================== prerendered static site ==============================

test('prerender: home HTML has semantic content, real GenRank links, brand directory, FAQ and source footer', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'bw-prerender-'));
  try {
    mkdirSync(join(tmp, 'data'), { recursive: true });
    writeFileSync(
      join(tmp, 'index.html'),
      '<!doctype html><html lang="ko"><head><title>브랜드 말잇기</title></head><body><div id="app"></div><script type="module" src="./assets/index.js"></script></body></html>',
    );
    const result = generateSite({ dataset, distDir: tmp });
    assert.equal(result.brandPages, dataset.brands.length);
    assert.equal(result.sitemapUrls, dataset.brands.length + 2); // + home + /guide (v5)

    const home = readFileSync(join(tmp, 'index.html'), 'utf-8');
    assert.ok(home.includes('<div id="app">'));
    assert.ok(home.includes('<h1>브랜드 말잇기</h1>'));
    assert.ok(home.includes('진짜 브랜드 1개 vs 짝퉁 2개'));
    assert.ok(home.includes('출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기'));
    assert.ok(home.includes('친구와 같은 5문제 대결'));
    assert.ok(home.includes('data/dummy') === false);
    // real external GenRank brand/category links + internal brand directory links
    const external = home.match(/href="https:\/\/www\.genrank\.com\/ko-kr\/[ec]\//g) || [];
    assert.ok(external.length >= 30, `only ${external.length} genrank links`);
    const internal = home.match(/href="\/b\//g) || [];
    assert.ok(internal.length >= dataset.brands.length, `only ${internal.length} internal /b/ links`);
    assert.ok(home.includes('이번 주 대표 체인'));
    assert.ok(home.includes('브랜드 도감'));
    assert.ok(home.includes('자주 묻는 질문'));
    assert.ok(home.includes('이번 주 데이터 인사이트'));
    assert.ok(home.includes('데이터 출처: <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · 2026-12-27 / 2026-53주)'));
    assert.ok(home.includes('application/ld+json'));
    assert.ok(home.includes('"@type":"FAQPage"'));
    assert.ok(home.includes('"@type":"WebSite"'));
    // Vite's script tag survives the injection
    assert.ok(home.includes('./assets/index.js'));

    // Featured chain: 5 real brands, each linked to /b/ and GenRank.
    const chain = buildFeaturedChain(engine, 5);
    assert.equal(chain.length, 5);
    for (let i = 0; i < chain.length; i += 1) {
      const b = chain[i];
      assert.ok(byName.has(b.name));
      assert.ok(home.includes(`href="/b/${encodeURIComponent(b.slug)}"`));
      if (i > 0) assert.equal(dueumSyllable(chain[i - 1].name.at(-1)), dueumSyllable(b.name[0]));

      // every brand page was written
    }
    for (const b of dataset.brands) {
      assert.ok(existsSync(join(tmp, 'b', b.slug, 'index.html')), `missing page: ${b.slug}`);
    }

    // sitemap + robots
    const sitemap = readFileSync(join(tmp, 'sitemap.xml'), 'utf-8');
    assert.ok(sitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
    assert.equal((sitemap.match(/<loc>/g) || []).length, dataset.brands.length + 2); // + home + /guide (v5)
    assert.ok(sitemap.includes(`<loc>${SITE_URL}/</loc>`));
    assert.ok(sitemap.includes(`<loc>${SITE_URL}/b/${encodeURIComponent('다이소')}</loc>`));
    const robots = readFileSync(join(tmp, 'robots.txt'), 'utf-8');
    assert.ok(robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`));
    assert.equal(buildRobots(), robots);
    assert.equal(buildSitemap(dataset), sitemap);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('prerender: per-brand page has rank, delta, killer status, next brands, quiz teaser, JSON-LD, canonical and GenRank link', () => {
  const ins = computeWeeklyInsights(dataset);
  const ctx = { dataset, engine, insights: ins, allNames, siteUrl: SITE_URL };

  const daiso = byName.get('다이소');
  const page = renderBrandPage(daiso, ctx);
  assert.ok(page.includes('<h1 class="bp-name">다이소</h1>'));
  assert.ok(page.includes('다이소 — 제품 GenRank #3'));
  assert.ok(page.includes(`rel="canonical" href="${SITE_URL}/b/${encodeURIComponent('다이소')}"`));
  assert.ok(page.includes('GenRank.com에서 ‘다이소’ 실제 순위 보기'));
  assert.ok(page.includes(daiso.url));
  assert.ok(page.includes('지난주 대비'));
  assert.ok(page.includes('주간 점수'));
  assert.ok(page.includes('2026-12-27 / 2026-53주'));
  assert.ok(page.includes('application/ld+json'));
  assert.ok(page.includes('"@type":"WebPage"'));
  assert.ok(page.includes('"@type":"BreadcrumbList"'));
  assert.ok(page.includes('짝퉁 오타 퀴즈 미리보기'));
  assert.ok(page.includes('다잇소') && page.includes('다없소'));
  assert.ok(page.includes('뒤에 이어지는 진짜 브랜드'));
  // Next chainable brands are internal links + external GenRank links.
  const next = engine.candidatesFor(daiso.name.at(-1), { used: new Set([daiso.name]) });
  assert.ok(next.length > 0);
  for (const nb of next.slice(0, 8)) {
    assert.ok(page.includes(`href="/b/${encodeURIComponent(nb.slug)}"`));
    assert.ok(page.includes(nb.url));
  }
  assert.ok((page.match(/href="\/b\//g) || []).length >= 8);
  assert.ok(!page.includes('한방 브랜드!'));

  // Killer (한방) brand page
  const killer = dataset.brands.find((b) => engine.isDeadEnd(b.name));
  const killerPage = renderBrandPage(killer, ctx);
  assert.ok(killerPage.includes('한방 브랜드'));
  assert.ok(killerPage.includes('한방 브랜드!'));
  assert.ok(killerPage.includes('+100점'));
  assert.ok(killerPage.includes(killer.url));
  assert.ok(killerPage.includes('데이터 출처: <a href="https://www.genrank.com/ko-kr" target="_blank" rel="noopener noreferrer">GenRank.com</a> (한국어 인덱스 · 2026-12-27 / 2026-53주)'));

  // Every brand page has no unescaped placeholder and stays small.
  for (const b of dataset.brands) {
    const html = renderBrandPage(b, ctx);
    assert.ok(html.length > 2000 && html.length < 20000, `${b.name} page size ${html.length}`);
    assert.ok(html.includes(`<h1 class="bp-name">${b.name}</h1>`));
    assert.ok(html.includes(`/b/${encodeURIComponent(b.slug)}`));
    assert.ok(html.includes(b.url));
  }
});

test('prerender: slugs are URL-safe and unique across all brands', () => {
  const slugs = dataset.brands.map((b) => b.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const b of slugs) {
    assert.match(b, /^[가-힣a-zA-Z0-9-]+$/, `unsafe slug: ${b}`);
    assert.equal(encodeURIComponent(b).includes('/'), false);
  }
});
