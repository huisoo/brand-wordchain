import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createEngine, createSession } from '../src/engine.js';
import { dueumSyllable } from '../src/hangul.js';
import { dailySeed, kstDateKey, pickDailyBrands } from '../src/daily.js';
import {
  CHALLENGE_COUNT,
  buildChallengeUrl,
  challengeBannerText,
  challengeBrandNames,
  challengeOutcome,
  challengeSessionSeed,
  dateKeyFromSeed,
  defaultChallengeSeed,
  outcomeLabel,
  parseChallengeQuery,
  sanitizeName,
  sanitizeSeed,
} from '../src/challenge.js';
import {
  CHAIN_SEARCH,
  buildBrandGraph,
  computeGraphReport,
  verifyChainEdges,
} from '../src/graph-report.js';
import { SITE_URL, generateSite, renderBrandPage } from '../scripts/prerender.mjs';
import { computeWeeklyInsights } from '../src/insights.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const engine = createEngine(dataset.brands);
const byName = new Map(dataset.brands.map((b) => [b.name, b]));
const allNames = new Set(dataset.brands.map((b) => b.name));

const report = computeGraphReport(dataset, { engine });
const graph = buildBrandGraph(engine);
const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;

function findBadValues(value, path = 'root', out = []) {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) out.push(path);
  else if (typeof value === 'string' && /NaN|undefined/.test(value)) out.push(`${path}:${value}`);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findBadValues(v, `${path}.${k}`, out);
  }
  return out;
}

// ===================== graph-report =========================================

test('v3 graph: node/edge/dead-end counts match the engine candidates and percentages are consistent', () => {
  const n = dataset.brands.length;
  assert.equal(report.nodes, n);
  assert.equal(graph.out.length, n);

  let edges = 0;
  let dead = 0;
  for (let i = 0; i < n; i += 1) {
    const b = dataset.brands[i];
    const cands = engine.candidatesFor(b.name[b.name.length - 1], { used: new Set([b.name]), dueum: true });
    edges += cands.length;
    assert.equal(graph.outDeg[i], cands.length, `out-degree mismatch for ${b.name}`);
    if (cands.length === 0) dead += 1;
    if (engine.isDeadEnd(b.name)) assert.equal(graph.outDeg[i], 0);
  }
  assert.equal(report.edges, edges);
  assert.equal(report.deadEnds.count, dead);
  assert.equal(report.deadEnds.count, dataset.stats.deadEnds);
  assert.equal(report.deadEnds.pct, round1((dead / n) * 100));
  assert.equal(report.avgOutDegree, round2(edges / n));
  assert.equal(report.maxOutDegree, Math.max(...graph.outDeg));
  assert.ok(report.maxOutBrands.length >= 1 && report.maxOutBrands.length <= 3);
  assert.deepEqual(findBadValues(report), []);
});

test('v3 graph: report is deterministic across repeated runs', () => {
  const again = computeGraphReport(dataset, { engine });
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(report)));
});

test('v3 graph: every edge of the reported longest chain is valid and unique (edge-by-edge)', () => {
  const chain = report.longestChain;
  assert.ok(chain.length >= 15, `chain too short: ${chain.length}`);
  assert.equal(chain.length, chain.names.length);
  assert.equal(chain.brandRefs.length, chain.names.length);
  assert.equal(chain.start, chain.names[0]);
  assert.equal(chain.end, chain.names[chain.names.length - 1]);
  assert.equal(new Set(chain.names).size, chain.names.length, 'chain repeats a brand');

  for (let i = 0; i < chain.names.length; i += 1) {
    const name = chain.names[i];
    assert.ok(allNames.has(name), `unknown brand in chain: ${name}`);
    assert.equal(chain.brandRefs[i].name, name);
    if (i > 0) {
      const prev = chain.names[i - 1];
      assert.notEqual(prev, name);
      // The actual game rule: dueumSyllable(next[0]) === dueumSyllable(prev.at(-1)).
      assert.equal(
        dueumSyllable(name[0]),
        dueumSyllable(prev[prev.length - 1]),
        `invalid link ${prev} → ${name}`,
      );
      // And the engine itself must list `name` as a candidate after `prev`.
      const cands = engine.candidatesFor(prev[prev.length - 1], { used: new Set([prev]), dueum: true }).map((b) => b.name);
      assert.ok(cands.includes(name), `${prev} → ${name} not in engine candidates`);
    }
  }
  assert.equal(verifyChainEdges(chain.names, dataset.brands).ok, true);
  assert.equal(chain.valid, true);
  assert.equal(report.discoveries[0].id, 'longest-chain');
  assert.ok(report.discoveries[0].headline.includes(`${chain.length}개 브랜드를`));
  assert.ok(report.discoveries[0].headline.includes(chain.start));
  assert.ok(report.discoveries[0].headline.includes(chain.end));
  assert.ok(chain.steps <= CHAIN_SEARCH.budget);
});

test('v3 graph: verifyChainEdges rejects broken links, duplicates and unknown brands', () => {
  const good = report.longestChain.names.slice(0, 4);
  assert.equal(verifyChainEdges(good, dataset.brands).ok, true);
  assert.equal(verifyChainEdges([good[0], good[0]], dataset.brands).ok, false);
  assert.equal(verifyChainEdges([good[0], '없는브랜드'], dataset.brands).ok, false);
  assert.equal(verifyChainEdges(['다이소', '아무거나'], dataset.brands).ok, false);
});

test('v3 graph: black-hole syllables and 100%-dead-end syllables are mathematically consistent', () => {
  const n = dataset.brands.length;
  const endCount = new Map();
  const startDueum = new Map();
  for (const b of dataset.brands) {
    const last = b.name[b.name.length - 1];
    endCount.set(last, (endCount.get(last) || 0) + 1);
    const k = dueumSyllable(b.name[0]);
    startDueum.set(k, (startDueum.get(k) || 0) + 1);
  }
  assert.ok(report.blackholes.length >= 3);
  for (const h of report.blackholes) {
    assert.equal(h.endCount, endCount.get(h.syllable));
    assert.equal(h.startCount, startDueum.get(dueumSyllable(h.syllable)) || 0);
    assert.equal(h.deficit, h.endCount - h.startCount);
    assert.equal(h.ratio, round1(h.endCount / h.startCount));
    assert.ok(h.startCount > 0);
    assert.ok(h.samples.length >= 1);
    for (const s of h.samples) assert.equal(s.name[s.name.length - 1], h.syllable);
  }
  // Highest deficit overall (among syllables that still have outgoing options).
  let maxDeficit = 0;
  for (const [syl, cnt] of endCount) {
    const out = startDueum.get(dueumSyllable(syl)) || 0;
    if (out > 0) maxDeficit = Math.max(maxDeficit, cnt - out);
  }
  assert.equal(report.blackholes[0].deficit, maxDeficit);
  assert.equal(report.blackholes[0].syllable, '스');

  // Dead-end-only ending syllables: zero outgoing options → every brand ending in one is 한방.
  assert.ok(report.deadEndSyllables.top.length >= 1);
  for (const row of report.deadEndSyllables.top) {
    assert.equal(startDueum.get(dueumSyllable(row.syllable)) || 0, 0);
    assert.equal(row.count, endCount.get(row.syllable));
    const brandsEnding = dataset.brands.filter((b) => b.name[b.name.length - 1] === row.syllable);
    assert.equal(brandsEnding.length, row.count);
    for (const b of brandsEnding) assert.equal(engine.isDeadEnd(b.name), true, `${b.name} should be 한방`);
  }
  const zeroOutBrands = [...endCount.entries()]
    .filter(([syl]) => (startDueum.get(dueumSyllable(syl)) || 0) === 0)
    .reduce((s, [, c]) => s + c, 0);
  assert.equal(report.deadEndSyllables.brandCount, zeroOutBrands);
  assert.equal(report.deadEndSyllables.pct, round1((zeroOutBrands / n) * 100));
  const d = report.discoveries.find((x) => x.id === 'syllable-blackhole');
  assert.ok(d);
  assert.ok(d.headline.includes(`‘${report.blackholes[0].syllable}’로 끝나는 브랜드는 ${report.blackholes[0].endCount}개`));
  assert.deepEqual(findBadValues(d), []);
});

test('v3 graph: unreachable brands, SCC partition and 2-cycles are consistent', () => {
  const n = dataset.brands.length;
  const inDeg = new Array(n).fill(0);
  for (let i = 0; i < n; i += 1) for (const j of graph.out[i]) inDeg[j] += 1;
  const unreachable = inDeg.filter((d) => d === 0).length;
  assert.equal(report.unreachable.count, unreachable);
  assert.equal(report.unreachable.pct, round1((unreachable / n) * 100));

  const firstSyl = new Set(dataset.brands.map((b) => b.name[0]));
  const lastSyl = new Set(dataset.brands.map((b) => b.name[b.name.length - 1]));
  const isolated = [...firstSyl].filter((s) => !lastSyl.has(s));
  assert.equal(report.unreachable.firstSyllableCount, firstSyl.size);
  assert.equal(report.unreachable.syllableCount, isolated.length);
  assert.equal(report.unreachable.syllables.length, isolated.length);
  // Unreachable headline mentions an actual in-degree-0 brand.
  const topUnreachable = report.discoveries.find((x) => x.id === 'unreachable');
  assert.ok(topUnreachable && topUnreachable.headline.includes('숨고'));
  for (const b of topUnreachable.brands) {
    const idx = graph.index.get(b.name);
    assert.equal(graph.inDeg[idx], 0, `${b.name} must have in-degree 0`);
  }

  // SCC sizes must add up to all nodes; largest component bounded; 2-cycles reciprocal.
  assert.ok(report.scc.count >= 1);
  assert.ok(report.scc.largestSize >= report.scc.largestPct && report.scc.largestSize <= n);
  assert.equal(report.scc.largestPct, round1((report.scc.largestSize / n) * 100));
  for (const [a, b] of report.scc.twoCyclePairs) {
    const ia = graph.index.get(a.name);
    const ib = graph.index.get(b.name);
    assert.ok(graph.out[ia].includes(ib) && graph.out[ib].includes(ia), `not a 2-cycle: ${a.name}↔${b.name}`);
  }
  assert.ok(report.scc.twoCycles >= report.scc.twoCyclePairs.length);
  assert.ok(report.summaryLine.includes(`노드 ${n.toLocaleString('ko-KR')}개`));
});

test('v3 graph: category dead-end ranking (n≥10) and top-10% score tier are internally consistent', () => {
  const eligible = new Set();
  const catStat = new Map();
  for (let i = 0; i < graph.out.length; i += 1) {
    const b = dataset.brands[i];
    const c = catStat.get(b.catName) || { n: 0, dead: 0 };
    c.n += 1;
    if (graph.outDeg[i] === 0) c.dead += 1;
    catStat.set(b.catName, c);
  }
  for (const [name, c] of catStat) if (c.n >= 10) eligible.add(name);

  const { deadliest, safest, eligible: eligibleCount, rows } = report.categories;
  assert.equal(eligibleCount, eligible.size);
  assert.ok(eligibleCount >= 10);
  for (const r of rows) {
    assert.ok(eligible.has(r.catName));
    const c = catStat.get(r.catName);
    assert.equal(r.count, c.n);
    assert.equal(r.dead, c.dead);
    assert.equal(r.deadPct, round1((c.dead / c.n) * 100));
  }
  assert.ok(deadliest && safest);
  assert.ok(deadliest.count >= 10 && safest.count >= 10);
  for (const name of eligible) {
    const c = catStat.get(name);
    const pct = round1((c.dead / c.n) * 100);
    assert.ok(deadliest.deadPct >= pct, `deadliest ${deadliest.catName} not >= ${name}`);
    assert.ok(safest.deadPct <= pct, `safest ${safest.catName} not <= ${name}`);
  }
  assert.equal(deadliest.catName, '건강 및 웰빙 제품');
  assert.equal(safest.catName, '생산성 및 비즈니스');

  const tiers = report.scoreTiers;
  const n = dataset.brands.length;
  assert.equal(tiers.topN, Math.round(n * 0.1));
  assert.equal(tiers.top.n + tiers.rest.n, n);
  const sorted = [...dataset.brands].sort((a, b) => (b.score || 0) - (a.score || 0) || (a.name < b.name ? -1 : 1));
  assert.equal(tiers.cutoffScore, sorted[tiers.topN - 1].score);
  const topSet = new Set(sorted.slice(0, tiers.topN).map((b) => b.name));
  const avgOut = (list) => round2(list.reduce((s, b) => s + graph.outDeg[graph.index.get(b.name)], 0) / list.length);
  assert.equal(tiers.top.avgOut, avgOut(sorted.slice(0, tiers.topN)));
  assert.equal(tiers.rest.avgOut, avgOut(sorted.slice(tiers.topN)));
  const deadPct = (list) => round1((list.filter((b) => graph.outDeg[graph.index.get(b.name)] === 0).length / list.length) * 100);
  assert.equal(tiers.top.deadPct, deadPct(sorted.slice(0, tiers.topN)));
  assert.equal(tiers.rest.deadPct, deadPct(sorted.slice(tiers.topN)));
  const unPct = (list) => round1((list.filter((b) => graph.inDeg[graph.index.get(b.name)] === 0).length / list.length) * 100);
  assert.equal(tiers.top.unreachablePct, unPct(sorted.slice(0, tiers.topN)));
  assert.equal(tiers.rest.unreachablePct, unPct(sorted.slice(tiers.topN)));
  assert.ok(topSet.size === tiers.topN);
  const tierDiscovery = report.discoveries.find((x) => x.id === 'score-tier');
  assert.ok(tierDiscovery && tierDiscovery.headline.includes(`${tiers.top.avgOut}개`) && tierDiscovery.headline.includes(`${tiers.rest.avgOut}개`));
});

test('v3 graph: every discovery is populated and the empty dataset degrades to safe zeros', () => {
  assert.equal(report.discoveries.length, 5);
  for (const d of report.discoveries) {
    assert.ok(d.id && d.kicker && d.headline && d.detail);
    assert.ok(Array.isArray(d.evidence) && d.evidence.length >= 3);
    for (const e of d.evidence) assert.ok(e.label && e.value);
    assert.ok(Array.isArray(d.brands) && d.brands.length >= 1);
    for (const b of d.brands) {
      assert.ok(allNames.has(b.name));
      assert.ok(b.url.startsWith('https://www.genrank.com/ko-kr/'));
      assert.ok(b.slug);
    }
  }
  assert.deepEqual(findBadValues(report.discoveries), []);

  const empty = computeGraphReport({ brands: [], weekStart: '2027-01-03', weekLabel: '2027-01주' });
  assert.equal(empty.nodes, 0);
  assert.equal(empty.edges, 0);
  assert.equal(empty.discoveries.length, 0);
  assert.equal(empty.longestChain.length, 0);
  assert.equal(empty.scoreTiers, null);
  assert.equal(empty.unreachable.pct, 0);
  assert.deepEqual(findBadValues(empty), []);
});

// ===================== friend challenge =====================================

test('v3 challenge: URL build/parse roundtrip, sanitizing and invalid inputs', () => {
  const url = buildChallengeUrl({ seed: '20261230', target: 118, name: '휘수' });
  assert.equal(
    url,
    `${SITE_URL}/?challenge=20261230&target=118&name=${encodeURIComponent('휘수')}`,
  );
  const parsed = parseChallengeQuery(new URL(url).search);
  assert.deepEqual(parsed, { seed: '20261230', target: 118, name: '휘수' });

  assert.equal(parseChallengeQuery(''), null);
  assert.equal(parseChallengeQuery('?target=118'), null);
  assert.equal(parseChallengeQuery('?challenge=bad%20seed'), null);
  assert.equal(parseChallengeQuery(`?challenge=${'a'.repeat(25)}`), null);
  assert.equal(sanitizeSeed('a_b-9'), 'a_b-9');
  assert.equal(sanitizeSeed('한글'), null);

  // target outside range → ignored, name truncated to 12 code points, no target allowed.
  assert.deepEqual(parseChallengeQuery('?challenge=abc&target=99999&name=abcdefghijklmnop'), {
    seed: 'abc',
    target: null,
    name: 'abcdefghijkl',
  });
  assert.equal(sanitizeName('  \n '), null);
  assert.equal(buildChallengeUrl({ seed: 'abc' }), `${SITE_URL}/?challenge=abc`);
  assert.throws(() => buildChallengeUrl({ seed: '!!' }));
  assert.equal(defaultChallengeSeed('2026-12-30'), '20261230');
  assert.equal(dateKeyFromSeed('20261230'), '2026-12-30');
  assert.equal(dateKeyFromSeed('20260230'), null);
  assert.equal(dateKeyFromSeed('abc'), null);
});

test('v3 challenge: a date seed replays the exact same 5 questions and choice order as that daily', () => {
  const dateKey = '2026-12-30';
  const seed = defaultChallengeSeed(dateKey);
  assert.equal(seed, '20261230');
  assert.equal(challengeSessionSeed(seed), dailySeed(dateKey));
  assert.deepEqual(
    challengeBrandNames(engine, seed, CHALLENGE_COUNT),
    pickDailyBrands(engine, dateKey, CHALLENGE_COUNT).map((b) => b.name),
  );

  // Replay both sessions side by side: identical choices in identical order for all 5 turns.
  const daily = createSession(engine, { seed: dailySeed(dateKey), mode: 'daily', queue: challengeBrandNames(engine, seed) });
  const challenge = createSession(engine, { seed: challengeSessionSeed(seed), mode: 'challenge', queue: challengeBrandNames(engine, seed) });
  for (let q = 0; q < CHALLENGE_COUNT; q += 1) {
    assert.deepEqual(
      challenge.state.turn.choices.map((c) => `${c.id}:${c.name}`),
      daily.state.turn.choices.map((c) => `${c.id}:${c.name}`),
      `turn ${q + 1} differs`,
    );
    const idx = challenge.state.turn.choices.findIndex((c) => c.isReal);
    const r1 = challenge.pick(idx, { remainingSec: 10 });
    const r2 = daily.pick(idx, { remainingSec: 10 });
    assert.equal(r1.points, r2.points);
    challenge.advance();
    daily.advance();
  }
  assert.equal(challenge.state.status, 'over');
  assert.equal(challenge.state.turns, 5);
  assert.equal(challenge.state.correct, 5);
  assert.equal(challenge.state.hearts, 3, 'challenge must not consume hearts');
  assert.equal(daily.state.score, challenge.state.score);
});

test('v3 challenge: non-date seeds are deterministic, unique and repeatable', () => {
  const namesA = challengeBrandNames(engine, 'friend42');
  const namesB = challengeBrandNames(engine, 'friend42');
  assert.deepEqual(namesA, namesB);
  assert.equal(namesA.length, 5);
  assert.equal(new Set(namesA).size, 5);
  for (const n of namesA) assert.ok(allNames.has(n));
  assert.equal(challengeSessionSeed('friend42'), 'challenge:friend42');
  assert.deepEqual(challengeBrandNames(engine, 'bad seed!'), []);
});

test('v3 challenge: win/draw/lose outcome, banner copy and share-back URL', () => {
  assert.equal(challengeOutcome(156, 118), 'win');
  assert.equal(challengeOutcome(118, 118), 'draw');
  assert.equal(challengeOutcome(100, 118), 'lose');
  assert.equal(challengeOutcome(100, null), 'done');
  assert.equal(outcomeLabel('win'), '승리');
  assert.equal(outcomeLabel('draw'), '무승부');
  assert.equal(outcomeLabel('lose'), '재도전');

  assert.equal(challengeBannerText({ seed: '20261230', target: 118, name: null }), '도전장 · 목표 118점 — 같은 5문제로 승부!');
  assert.equal(challengeBannerText({ seed: '20261230', target: 118, name: '휘수' }), '휘수의 도전장 · 목표 118점 — 같은 5문제로 승부!');
  assert.equal(challengeBannerText({ seed: 'abc', target: null, name: null }), '도전장 · 같은 5문제로 승부!');

  // Revenge / share-back link carries the finisher's own score as the new target.
  const back = buildChallengeUrl({ seed: '20261230', target: 156, name: '휘수' });
  const parsedBack = parseChallengeQuery(new URL(back).search);
  assert.deepEqual(parsedBack, { seed: '20261230', target: 156, name: '휘수' });
});

test('v3 challenge: a deterministic replay always yields the same score for the same answers', () => {
  const seed = '20261230';
  const play = (answerPlan) => {
    const session = createSession(engine, {
      seed: challengeSessionSeed(seed),
      mode: 'challenge',
      queue: challengeBrandNames(engine, seed),
    });
    let i = 0;
    while (session.state.status === 'playing') {
      const choices = session.state.turn.choices;
      const realIdx = choices.findIndex((c) => c.isReal);
      const fakeIdx = choices.findIndex((c) => !c.isReal);
      session.pick(answerPlan(i) ? realIdx : fakeIdx, { remainingSec: 8 });
      if (session.state.status === 'playing') session.advance();
      i += 1;
    }
    return { score: session.state.score, correct: session.state.correct, turns: session.state.turns };
  };
  const a = play(() => true);
  const b = play(() => true);
  assert.deepEqual(a, b);
  assert.equal(a.turns, 5);
  assert.equal(a.correct, 5);
  assert.ok(a.score > 0);
  const mixed = play((i) => i % 2 === 0);
  assert.equal(mixed.correct, 3);
  assert.ok(mixed.score < a.score);
});

// ===================== prerender v3 =========================================

test('v3 prerender: static home embeds the discovery report, challenge entry and new first-screen copy', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'bw-v3-'));
  try {
    mkdirSync(join(tmp, 'data'), { recursive: true });
    writeFileSync(
      join(tmp, 'index.html'),
      '<!doctype html><html lang="ko"><head><title>브랜드 말잇기</title></head><body><div id="app"></div><script type="module" src="./assets/index.js"></script></body></html>',
    );
    const result = generateSite({ dataset, distDir: tmp });
    assert.equal(result.brandPages, dataset.brands.length);
    assert.ok(result.graphReport && result.graphReport.nodes === dataset.brands.length);

    const home = readFileSync(join(tmp, 'index.html'), 'utf-8');
    assert.ok(home.includes('출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기'));
    assert.ok(home.includes('아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결'));
    assert.ok(home.includes('이번 주 발견 리포트'));
    assert.equal((home.match(/data-discovery="/g) || []).length, 5);
    // key 3 discoveries with real computed numbers
    assert.ok(home.includes(`‘${report.longestChain.start}’에서 ‘${report.longestChain.end}’까지 — ${report.longestChain.length}개 브랜드를 연달아 이을 수 있어요`));
    assert.ok(home.includes(`‘${report.blackholes[0].syllable}’로 끝나는 브랜드는 ${report.blackholes[0].endCount}개`));
    assert.ok(home.includes(`브랜드 ${report.unreachable.count}개(${report.unreachable.pct}%)는 다른 브랜드 뒤에 이을 수 없어요`));
    assert.ok(home.includes(`상위 10% 평균 다음 후보 ${report.scoreTiers.top.avgOut}개 vs 나머지 ${report.scoreTiers.rest.avgOut}개`));
    assert.ok(home.includes('/?challenge='));
    assert.ok(home.includes('친구 도전장은 어떻게 보내나요?'));
    assert.ok(home.includes('이번 주 발견 리포트는 무엇인가요?'));
    // chain links to /b/ pages for the chain brands
    for (const b of [report.longestChain.brandRefs[0], report.longestChain.brandRefs[1]]) {
      assert.ok(home.includes(`href="/b/${encodeURIComponent(b.slug)}"`));
    }
    assert.equal(home.includes('NaN'), false);
    assert.equal(home.includes('undefined'), false);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('v3 prerender: brand pages carry unique tailored title, description, OG image alt and canonical', () => {
  const ins = computeWeeklyInsights(dataset);
  const ctx = { dataset, engine, insights: ins, allNames, siteUrl: SITE_URL };
  const daiso = byName.get('다이소');
  const page = renderBrandPage(daiso, ctx);
  const titleMatch = page.match(/<title>([^<]+)<\/title>/);
  assert.ok(titleMatch);
  const title = titleMatch[1];
  assert.ok(title.includes('다이소'));
  assert.ok(title.includes('GenRank #3'));
  assert.ok(title.includes('제품'));
  // connection info in the title (not dead-end)
  assert.ok(/이어지는 브랜드 \d+개/.test(title));
  assert.ok(page.includes(`rel="canonical" href="${SITE_URL}/b/${encodeURIComponent(daiso.slug)}"`));
  assert.ok(page.includes('property="og:title" content="'));
  assert.ok(page.includes('property="og:description" content="'));
  assert.ok(page.includes(`property="og:image" content="${SITE_URL}/og-image.png"`));
  assert.ok(page.includes('property="og:image:alt" content="'));
  assert.ok(page.includes('name="twitter:image:alt" content="'));
  const desc = page.match(/<meta name="description" content="([^"]+)"/)[1];
  assert.ok(desc.includes('다이소'));
  assert.ok(desc.includes('GenRank #3위'));
  assert.ok(desc.includes('주간 점수'));
  assert.ok(desc.includes('제품'));
  assert.ok(/이어지는 진짜 브랜드 \d+개/.test(desc));
  assert.ok(desc.includes('2026-12-27 / 2026-53주'));

  // Dead-end brand page: title/description say 한방, and titles are unique per brand.
  const killer = dataset.brands.find((b) => engine.isDeadEnd(b.name));
  const killerPage = renderBrandPage(killer, ctx);
  const killerTitle = killerPage.match(/<title>([^<]+)<\/title>/)[1];
  assert.ok(killerTitle.includes('한방 브랜드'));
  assert.ok(killerPage.includes('한방 보너스 +100점'));
  assert.notEqual(killerTitle, title);
  assert.ok(killerPage.includes('property="og:image:alt" content="'));
  assert.equal(killerPage.includes('NaN'), false);
  assert.equal(killerPage.includes('undefined'), false);
  assert.equal(page.includes('NaN'), false);
  assert.equal(page.includes('undefined'), false);
});

test('v3 docs: README documents v3 findings, design system, GenRank endpoints, local run and weekly cron', () => {
  const readme = readFileSync(join(ROOT, 'README.md'), 'utf-8');
  for (const needle of [
    '이번 주 발견 리포트',
    '친구 도전장',
    'verification/v3-mobile-home.png',
    'verification/v3-mobile-report.png',
    'verification/v3-mobile-challenge.png',
    'verification/v3-mobile-summary.png',
    '0 0 * * 1',
    '09:00 KST',
    '/api/v2/categories',
    '/api/v2/categories/{key}/rankings',
    '#F2F4F6',
    '#3182F6',
    'Pretendard',
    '390×844',
    'npm test',
    'npm run build',
    'AI 도구',
    String(report.longestChain.length),
    String(report.blackholes[0].endCount),
    String(report.unreachable.count),
  ]) {
    assert.ok(readme.includes(needle), `README missing: ${needle}`);
  }
  assert.ok(kstDateKey().length === 10);
});
