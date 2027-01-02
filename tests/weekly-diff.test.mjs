import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

import { weeklyDiffCardHTML } from '../src/ui/weekly-diff.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const diffFile = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'weekly-diff.json'), 'utf-8'));
const hasPython = spawnSync('python3', ['--version']).status === 0;

function weekKeyFromLabel(label) {
  return String(label || '').replace('주', '').trim();
}

function historyArchives() {
  const dir = join(ROOT, 'data', 'history');
  return readdirSync(dir)
    .filter((f) => /^\d{4}-\d{2}\.json$/.test(f))
    .map((f) => ({ file: f, key: f.replace(/\.json$/, ''), data: JSON.parse(readFileSync(join(dir, f), 'utf-8')) }));
}

function findBadValues(value, path = 'root', out = []) {
  if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) out.push(path);
  else if (typeof value === 'string' && /NaN|undefined/.test(value)) out.push(`${path}:${value}`);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) findBadValues(v, `${path}.${k}`, out);
  }
  return out;
}

// ===================== archive & weekly-diff.json schema ====================

test('weekly archive: current week is saved as a lightweight data/history/{week}.json matching brands.json', () => {
  const archives = historyArchives();
  assert.ok(archives.length >= 1, 'data/history must contain at least the current week archive');
  const key = weekKeyFromLabel(dataset.weekLabel);
  const cur = archives.find((a) => a.key === key);
  assert.ok(cur, `data/history/${key}.json (current week ${dataset.weekLabel}) must exist`);
  assert.equal(cur.data.weekLabel, dataset.weekLabel);
  assert.equal(cur.data.weekStart, dataset.weekStart);
  assert.equal(cur.data.count, dataset.brands.length);
  assert.equal(cur.data.brands.length, dataset.brands.length);
  const names = new Set(dataset.brands.map((b) => b.name));
  assert.equal(new Set(cur.data.brands.map((b) => b.name)).size, names.size);
  // lightweight: only name/rank/score/category per brand — no URLs, no raw payloads
  const allowed = new Set(['name', 'rank', 'score', 'category']);
  for (const b of cur.data.brands.slice(0, 50)) {
    assert.ok(names.has(b.name));
    for (const k of Object.keys(b)) assert.ok(allowed.has(k), `unexpected archive key: ${k}`);
  }
  // rank/score must equal the live dataset for a sample
  const byName = new Map(dataset.brands.map((b) => [b.name, b]));
  for (const b of cur.data.brands.slice(0, 20)) {
    const live = byName.get(b.name);
    assert.equal(b.rank, live.rank);
    assert.equal(b.score, live.score);
    assert.equal(b.category, live.catName);
  }
});

test('weekly-diff.json: schema matches saved week count (single-week start state or multi-week comparison)', () => {
  const archives = historyArchives();
  const key = weekKeyFromLabel(dataset.weekLabel);
  const savedWeeks = new Set(archives.map((a) => a.data.weekLabel));
  assert.ok(diffFile.generatedAt && !Number.isNaN(Date.parse(diffFile.generatedAt)));
  assert.equal(diffFile.currentWeek, dataset.weekLabel);
  assert.ok(Array.isArray(diffFile.savedWeeks));
  assert.deepEqual(diffFile.savedWeeks, archives.map((a) => a.data.weekLabel).sort());
  assert.equal(diffFile.savedWeeks.length, archives.length);
  assert.ok(diffFile.savedWeeks.includes(diffFile.currentWeek));
  assert.ok(findBadValues(diffFile).length === 0, findBadValues(diffFile).join(', '));

  if (archives.length < 2) {
    assert.equal(diffFile.hasComparison, false);
    assert.equal(diffFile.currentWeek, dataset.weekLabel);
    assert.deepEqual(diffFile.savedWeeks, [dataset.weekLabel]);
    assert.equal(diffFile.brandCount, dataset.brands.length);
    assert.ok(String(diffFile.nextUpdateNote).includes('09:00 KST'));
    // no invented comparison numbers in the start state
    assert.equal(diffFile.addedBrands, undefined);
    assert.equal(diffFile.newBridges, undefined);
    assert.equal(diffFile.risers, undefined);
  } else {
    assert.equal(diffFile.hasComparison, true);
    assert.ok(savedWeeks.has(diffFile.previousWeek));
    assert.notEqual(diffFile.previousWeek, diffFile.currentWeek);
    assert.ok(Array.isArray(diffFile.addedBrands) && diffFile.addedBrands.length <= 10);
    assert.ok(Array.isArray(diffFile.removedBrands) && diffFile.removedBrands.length <= 10);
    assert.ok(Array.isArray(diffFile.risers) && diffFile.risers.length <= 5);
    assert.ok(Array.isArray(diffFile.newBridges) && diffFile.newBridges.length <= 5);
    for (const k of ['brandCountDelta', 'longestChainDelta', 'unreachableDelta', 'edgeDelta', 'deadEndsDelta']) {
      assert.equal(typeof diffFile[k], 'number', `${k} must be a number`);
    }
    assert.equal(diffFile.brandCountDelta, diffFile.brandCount - diffFile.previousBrandCount);
  }
  assert.ok(existsSync(join(ROOT, 'data', 'history', `${key}.json`)));
});

// ===================== weekly-diff card rendering ===========================

test('weekly diff card: hidden quietly when the diff file is missing or empty', () => {
  assert.equal(weeklyDiffCardHTML(null), '');
  assert.equal(weeklyDiffCardHTML(undefined), '');
  assert.equal(weeklyDiffCardHTML({}), '');
});

test('weekly diff card (single week): honest "tracking started" card with no fake numbers', () => {
  const html = weeklyDiffCardHTML({
    hasComparison: false,
    currentWeek: '2026-53주',
    currentWeekStart: '2026-12-27',
    savedWeeks: ['2026-53주'],
    brandCount: 1320,
    nextUpdateNote: '다음 월요일(09:00 KST) 수집부터 새로 생긴 다리·신규 진입 브랜드가 자동으로 비교돼요.',
  });
  assert.ok(html.includes('data-weekly-diff="start"'));
  assert.ok(html.includes('주차별 변화 추적 시작됨'));
  assert.ok(html.includes('2026-53주 기준 스냅샷 저장 완료.'));
  assert.ok(html.includes('다음 월요일(09:00 KST) 수집부터 새로 생긴 다리·신규 진입 브랜드가 자동으로 비교돼요.'));
  assert.ok(html.includes('1,320개'));
  assert.ok(!html.includes('지난주('));
  assert.ok(!html.includes('신규 진입 브랜드 <'));
  assert.equal(html.includes('NaN') || html.includes('undefined'), false);
  // escaping: hostile text must never become markup
  const evil = weeklyDiffCardHTML({ hasComparison: false, currentWeek: '<script>alert(1)</script>', brandCount: 1, nextUpdateNote: '<b>x</b>' });
  assert.equal(evil.includes('<script>'), false);
  assert.ok(evil.includes('&lt;script&gt;'));
});

test('weekly diff card (comparison): shows previous→current, added brands, new bridges, risers, removed', () => {
  const diff = {
    hasComparison: true,
    previousWeek: '2026-52주',
    currentWeek: '2026-53주',
    previousBrandCount: 1318,
    brandCount: 1320,
    brandCountDelta: 2,
    addedBrandCount: 12,
    addedBrands: [
      { name: '다이소', slug: '다이소', rank: 5, score: 500, category: '제품', url: 'https://www.genrank.com/ko-kr/e/다이소' },
      { name: '올리브영', slug: '올리브영', rank: 8, score: 400, category: '뷰티', url: 'https://www.genrank.com/ko-kr/e/올리브영' },
    ],
    removedBrandCount: 10,
    removedBrands: [{ name: '옛브랜드', previousRank: 900, score: 31, category: '서비스', url: 'https://www.genrank.com/ko-kr/e/옛브랜드' }],
    risers: [{ name: '유니클로', slug: '유니클로', previousRank: 30, rank: 1, delta: 29, score: 1880, url: 'https://www.genrank.com/ko-kr/e/유니클로' }],
    newBridges: [
      {
        left: { name: '타다', slug: '타다', rank: 100, url: 'https://www.genrank.com/ko-kr/e/타다' },
        middle: { name: '다이소', slug: '다이소', rank: 5, added: true, url: 'https://www.genrank.com/ko-kr/e/다이소' },
        right: { name: '소화가잘되는우유', slug: '소화가잘되는우유', rank: 300, url: 'https://www.genrank.com/ko-kr/e/소화가잘되는우유' },
        addedRole: 'middle',
      },
    ],
    longestChain: 125,
    previousLongestChain: 124,
    longestChainDelta: 1,
    unreachable: 320,
    previousUnreachable: 327,
    unreachableDelta: -7,
  };
  const html = weeklyDiffCardHTML(diff);
  assert.ok(html.includes('data-weekly-diff="comparison"'));
  assert.ok(html.includes('지난주(2026-52주) → 이번 주(2026-53주) 변화'));
  assert.ok(html.includes('신규 진입 브랜드'));
  assert.ok(html.includes('다이소'));
  assert.ok(html.includes('href="/b/%EB%8B%A4%EC%9D%B4%EC%86%8C"'));
  assert.ok(html.includes('외 10개 더'));
  assert.ok(html.includes('새로 생긴 다리(Bridge)'));
  assert.ok(html.includes('타다') && html.includes('소화가잘되는우유'));
  assert.ok(html.includes('새 가운데 브랜드'));
  assert.ok(html.includes('순위 급상승 TOP 1'));
  assert.ok(html.includes('지난주 30위 → 이번 주 1위'));
  assert.ok(html.includes('▲29'));
  assert.ok(html.includes('빠진 브랜드'));
  assert.ok(html.includes('옛브랜드'));
  assert.ok(html.includes('+2'));
  assert.ok(html.includes('−7'));
  assert.equal(html.includes('NaN') || html.includes('undefined'), false);

  // empty comparison arrays degrade gracefully
  const sparse = weeklyDiffCardHTML({
    hasComparison: true,
    previousWeek: '2026-52주',
    currentWeek: '2026-53주',
    brandCount: 100,
    brandCountDelta: 0,
    addedBrandCount: 0,
    addedBrands: [],
    removedBrandCount: 0,
    removedBrands: [],
    risers: [],
    newBridges: [],
    longestChain: 10,
    previousLongestChain: 10,
    longestChainDelta: 0,
    unreachable: 5,
    previousUnreachable: 5,
    unreachableDelta: 0,
  });
  assert.ok(sparse.includes('새로 진입한 브랜드가 없어요'));
  assert.ok(sparse.includes('새로 생긴 1칸 다리가 없어요'));
  assert.ok(sparse.includes('순위가 오른 브랜드가 없어요'));
  assert.equal(sparse.includes('NaN') || sparse.includes('undefined'), false);
});

// ===================== scripts/diff_snapshots.py fixtures ===================

function writeFixture(root, weekStart, weekLabel, brands) {
  mkdirSync(join(root, 'public', 'data'), { recursive: true });
  writeFileSync(
    join(root, 'public', 'data', 'brands.json'),
    JSON.stringify({
      weekStart,
      weekLabel,
      generatedAt: `${weekStart}T00:00:00Z`,
      brands: brands.map((b) => ({ name: b.name, slug: b.name, rank: b.rank, score: b.score, catName: b.cat })),
    }),
  );
}

function archiveFixture(root, weekStart, weekLabel, brands) {
  mkdirSync(join(root, 'data', 'history'), { recursive: true });
  const key = weekKeyFromLabel(weekLabel);
  writeFileSync(
    join(root, 'data', 'history', `${key}.json`),
    JSON.stringify({
      source: 'GenRank.com',
      weekStart,
      weekLabel,
      archivedAt: `${weekStart}T00:00:00Z`,
      count: brands.length,
      brands: brands.map((b) => ({ name: b.name, rank: b.rank, score: b.score, category: b.cat })),
    }),
  );
}

const runDiff = (root) =>
  execFileSync('python3', [join(ROOT, 'scripts', 'diff_snapshots.py'), '--root', root], { cwd: ROOT, encoding: 'utf-8' });

test('diff_snapshots.py (single week): writes archive + honest hasComparison:false diff', { skip: !hasPython }, () => {
  const root = mkdtempSync(join(tmpdir(), 'bw-diff-single-'));
  try {
    writeFixture(root, '2026-12-27', '2026-53주', [
      { name: '가나다', rank: 1, score: 100, cat: '테스트' },
      { name: '다라마', rank: 2, score: 90, cat: '테스트' },
    ]);
    runDiff(root);
    const archive = JSON.parse(readFileSync(join(root, 'data', 'history', '2026-53.json'), 'utf-8'));
    assert.equal(archive.weekLabel, '2026-53주');
    assert.equal(archive.count, 2);
    assert.deepEqual(Object.keys(archive.brands[0]).sort(), ['category', 'name', 'rank', 'score']);
    const diff = JSON.parse(readFileSync(join(root, 'public', 'data', 'weekly-diff.json'), 'utf-8'));
    assert.equal(diff.hasComparison, false);
    assert.equal(diff.currentWeek, '2026-53주');
    assert.deepEqual(diff.savedWeeks, ['2026-53주']);
    assert.equal(diff.brandCount, 2);
    assert.ok(diff.nextUpdateNote.includes('09:00 KST'));
    assert.equal(diff.addedBrands, undefined);
    assert.equal(diff.newBridges, undefined);
    assert.equal(findBadValues(diff).length, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('diff_snapshots.py (two weeks): computes real deltas, added/removed, risers, new bridges, chain/unreachable changes', { skip: !hasPython }, () => {
  const root = mkdtempSync(join(tmpdir(), 'bw-diff-two-'));
  try {
    // Previous week (2026-52): 가나다 → 다라마 → 마바사 is a 3-brand chain. 바다풍경 is unreachable.
    // 두부김치 is an isolated brand that disappears this week.
    archiveFixture(root, '2026-12-20', '2026-52주', [
      { name: '가나다', rank: 1, score: 100, cat: '테스트' },
      { name: '다라마', rank: 10, score: 90, cat: '테스트' },
      { name: '마바사', rank: 2, score: 80, cat: '테스트' },
      { name: '바다풍경', rank: 3, score: 70, cat: '테스트' },
      { name: '두부김치', rank: 50, score: 60, cat: '테스트' },
    ]);
    // Current week (2026-53): 사자바 is new and bridges 마바사 → 사자바 → 바다풍경.
    writeFixture(root, '2026-12-27', '2026-53주', [
      { name: '가나다', rank: 1, score: 100, cat: '테스트' },
      { name: '다라마', rank: 3, score: 90, cat: '테스트' },
      { name: '마바사', rank: 2, score: 80, cat: '테스트' },
      { name: '바다풍경', rank: 4, score: 70, cat: '테스트' },
      { name: '사자바', rank: 5, score: 65, cat: '테스트' },
    ]);
    runDiff(root);
    const diff = JSON.parse(readFileSync(join(root, 'public', 'data', 'weekly-diff.json'), 'utf-8'));
    assert.equal(diff.hasComparison, true);
    assert.equal(diff.previousWeek, '2026-52주');
    assert.equal(diff.currentWeek, '2026-53주');
    assert.deepEqual(diff.savedWeeks, ['2026-52주', '2026-53주']);
    assert.equal(diff.previousBrandCount, 5);
    assert.equal(diff.brandCount, 5);
    assert.equal(diff.brandCountDelta, 0);
    assert.equal(diff.addedBrandCount, 1);
    assert.deepEqual(diff.addedBrands.map((b) => b.name), ['사자바']);
    assert.equal(diff.addedBrands[0].added, true);
    assert.equal(diff.removedBrandCount, 1);
    assert.deepEqual(diff.removedBrands.map((b) => b.name), ['두부김치']);
    assert.deepEqual(diff.removedBrands.map((b) => b.previousRank), [50]);
    // risers: 다라마 10위 → 3위 (+7)
    assert.equal(diff.risers.length, 1);
    assert.equal(diff.risers[0].name, '다라마');
    assert.equal(diff.risers[0].previousRank, 10);
    assert.equal(diff.risers[0].rank, 3);
    assert.equal(diff.risers[0].delta, 7);
    // new bridge containing the added brand as the middle answer: 마바사 → 사자바 → 바다풍경
    assert.ok(diff.newBridges.length >= 1);
    const br = diff.newBridges[0];
    assert.equal(br.addedRole, 'middle');
    assert.equal(br.left.name, '마바사');
    assert.equal(br.middle.name, '사자바');
    assert.equal(br.right.name, '바다풍경');
    assert.equal(br.middle.added, true);
    // real graph metrics: prev chain 3 → cur chain 5; prev unreachable 3 → cur unreachable 1
    assert.equal(diff.previousLongestChain, 3);
    assert.equal(diff.longestChain, 5);
    assert.equal(diff.longestChainDelta, 2);
    assert.equal(diff.previousUnreachable, 3);
    assert.equal(diff.unreachable, 1);
    assert.equal(diff.unreachableDelta, -2);
    assert.equal(findBadValues(diff).length, 0);
    // and the UI card renders the produced diff cleanly
    const html = weeklyDiffCardHTML(diff);
    assert.ok(html.includes('지난주(2026-52주) → 이번 주(2026-53주) 변화'));
    assert.ok(html.includes('사자바'));
    assert.ok(html.includes('새 가운데 브랜드'));
    assert.ok(html.includes('▲7'));
    assert.equal(html.includes('NaN') || html.includes('undefined'), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('diff_snapshots.py (limits): caps added/removed at 10 and risers/new bridges at 5', { skip: !hasPython }, () => {
  const root = mkdtempSync(join(tmpdir(), 'bw-diff-limits-'));
  try {
    const korean = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차', '카', '타', '파', '하', '고', '노', '도', '로', '모', '보'];
    const prev = [];
    for (let i = 0; i < 20; i += 1) prev.push({ name: `가나${korean[i]}`, rank: 30 + i, score: 50 - i, cat: '테스트' });
    for (let i = 0; i < 12; i += 1) prev.push({ name: `옛날${korean[i]}`, rank: 200 + i, score: 40, cat: '테스트' });
    const cur = [];
    for (let i = 0; i < 20; i += 1) cur.push({ name: `가나${korean[i]}`, rank: i + 1, score: 50 - i, cat: '테스트' }); // 20 risers
    for (let i = 0; i < 14; i += 1) cur.push({ name: `새로${korean[i]}`, rank: 100 + i, score: 30, cat: '테스트' }); // 14 added
    archiveFixture(root, '2026-12-20', '2026-52주', prev);
    writeFixture(root, '2026-12-27', '2026-53주', cur);
    runDiff(root);
    const diff = JSON.parse(readFileSync(join(root, 'public', 'data', 'weekly-diff.json'), 'utf-8'));
    assert.equal(diff.addedBrandCount, 14);
    assert.equal(diff.addedBrands.length, 10);
    assert.equal(diff.removedBrandCount, 12);
    assert.equal(diff.removedBrands.length, 10);
    assert.equal(diff.risers.length, 5);
    assert.ok(diff.newBridges.length <= 5);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
