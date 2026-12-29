import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  dueumSyllable,
  syllablesMatch,
  choseongOf,
  decompose,
  isHangulWord,
} from '../src/hangul.js';
import {
  createEngine,
  createRng,
  dailySeed,
  rankDelta,
  maskBrandName,
  TURN_SECONDS,
  BRIDGE_ROUNDS,
  BRIDGE_SECONDS,
} from '../src/engine.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(
  readFileSync(join(__dirname, '..', 'public', 'data', 'brands.json'), 'utf-8'),
);
const engine = createEngine(dataset.brands);
const byName = new Map(dataset.brands.map((b) => [b.name, b]));

test('dataset: metadata, size and integrity', () => {
  assert.equal(dataset.source, 'GenRank.com');
  assert.equal(dataset.sourceUrl, 'https://www.genrank.com/ko-kr');
  assert.equal(dataset.language, 'ko');
  assert.equal(dataset.weekStart, '2026-12-27');
  assert.equal(dataset.weekLabel, '2026-53주');
  assert.ok(dataset.methodologyVersion);
  assert.ok(dataset.generatedAt);
  assert.equal(dataset.count, dataset.brands.length);
  assert.ok(dataset.count >= 900 && dataset.count <= 1400, `count ${dataset.count} out of range`);

  const names = new Set();
  for (const b of dataset.brands) {
    assert.match(b.name, /^[가-힣]{2,8}$/, `bad name: ${b.name}`);
    assert.ok(!names.has(b.name), `duplicate name: ${b.name}`);
    names.add(b.name);
    assert.ok(b.url.startsWith('https://www.genrank.com/ko-kr/e/'), `bad url: ${b.name}`);
    assert.ok(b.catUrl.startsWith('https://www.genrank.com/ko-kr/c/'), `bad catUrl: ${b.name}`);
    assert.equal(typeof b.rank, 'number');
    assert.equal(typeof b.score, 'number');
    assert.equal(typeof b.catName, 'string');
    assert.ok(b.catName.length > 0);
  }

  // Non-brand entities must not be present.
  for (const bad of ['푸들', '말티즈', '일본어', '영어', '방탄소년단', '임영웅', '서울', '부산', '법무법인']) {
    assert.ok(!names.has(bad), `non-brand leaked: ${bad}`);
  }
});

test('dataset: stats match the engine', () => {
  const s = dataset.stats;
  assert.equal(s.deadEnds, engine.deadEndCount);
  assert.ok(s.chainablePct >= 65 && s.chainablePct <= 95);
  assert.ok(s.bridgePuzzles > 10000);
  assert.ok(s.bridgePuzzlesStrict > 10000);
  assert.ok(s.bridgeAnswerBrands > 300);
  assert.ok(s.slots > 500);
});

test('hangul: dueum rules', () => {
  assert.equal(dueumSyllable('리'), '이');
  assert.equal(dueumSyllable('로'), '노');
  assert.equal(dueumSyllable('력'), '역');
  assert.equal(dueumSyllable('녀'), '여');
  assert.equal(dueumSyllable('뉴'), '유');
  assert.equal(dueumSyllable('라'), '나');
  assert.equal(dueumSyllable('량'), '양');
  assert.equal(dueumSyllable('쿠'), '쿠');
  assert.equal(dueumSyllable('팡'), '팡');
  assert.equal(dueumSyllable('A'), 'A');

  assert.equal(syllablesMatch('로', '노', true), true);
  assert.equal(syllablesMatch('노', '로', true), true);
  assert.equal(syllablesMatch('려', '여', true), true);
  assert.equal(syllablesMatch('리', '이', true), true);
  assert.equal(syllablesMatch('로', '노', false), false);
  assert.equal(syllablesMatch('로', '로', false), true);
  assert.equal(syllablesMatch('로', '리', true), false);
  assert.equal(syllablesMatch('', '로', true), false);
});

test('hangul: decomposition, choseong, word validation', () => {
  assert.deepEqual(
    { cho: decompose('팡').cho, jung: decompose('팡').jung, jong: decompose('팡').jong },
    { cho: 'ㅍ', jung: 'ㅏ', jong: 'ㅇ' },
  );
  assert.equal(decompose('A'), null);
  assert.equal(choseongOf('브랜드'), 'ㅂㄹㄷ');
  assert.equal(choseongOf('쿠팡'), 'ㅋㅍ');
  assert.equal(isHangulWord('쿠팡'), true);
  assert.equal(isHangulWord('쿠팡1'), false);
  assert.equal(isHangulWord('쿠'), false);
});

test('chain: accepts a real valid move and rejects bad ones', () => {
  // Find a starting brand with at least two available follow-ups.
  let start = null;
  let next = null;
  for (const b of dataset.brands) {
    const last = b.name[b.name.length - 1];
    const cands = engine.candidatesFor(last, { used: new Set([b.name]) });
    if (cands.length >= 2 && cands[0].name !== b.name) {
      start = b;
      next = cands[0];
      break;
    }
  }
  assert.ok(start && next);
  const last = start.name[start.name.length - 1];

  const ok = engine.isValidMove(next.name, last, { used: new Set([start.name]) });
  assert.equal(ok.ok, true);
  assert.equal(ok.brand.name, next.name);

  // whitespace is tolerated
  const spaced = `${next.name.slice(0, 1)} ${next.name.slice(1)}`;
  assert.equal(engine.isValidMove(spaced, last, { used: new Set([start.name]) }).ok, true);

  // used brand
  assert.equal(engine.isValidMove(next.name, last, { used: new Set([next.name]) }).reason, 'used');
  // empty / format / unknown
  assert.equal(engine.isValidMove('   ', last).reason, 'empty');
  assert.equal(engine.isValidMove('abc', last).reason, 'format');
  assert.equal(engine.isValidMove('가나다라마바사아자차', last).reason, 'unknown');
  // wrong starting syllable
  const wrong = dataset.brands.find((b) => b.name[0] !== last && !syllablesMatch(b.name[0], last, true));
  assert.ok(wrong);
  const res = engine.isValidMove(wrong.name, last, { used: new Set() });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'syllable');
  assert.match(res.message, /시작 글자/);
});

test('chain: dueum toggle changes which moves are accepted', () => {
  // Find a brand whose last syllable has a dueum variant follow-up but no strict one.
  let found = null;
  for (const b of dataset.brands) {
    const last = b.name[b.name.length - 1];
    if (dueumSyllable(last) === last) continue;
    const strict = engine.candidatesFor(last, { used: new Set([b.name]), dueum: false });
    const loose = engine.candidatesFor(last, { used: new Set([b.name]), dueum: true });
    if (strict.length === 0 && loose.length > 0) {
      found = { b, last, cand: loose[0] };
      break;
    }
  }
  assert.ok(found, 'expected at least one dueum-only bridge in the dataset');
  assert.equal(engine.isValidMove(found.cand.name, found.last, { used: new Set(), dueum: true }).ok, true);
  const off = engine.isValidMove(found.cand.name, found.last, { used: new Set(), dueum: false });
  assert.equal(off.ok, false);
  assert.equal(off.reason, 'syllable');
});

test('chain: hints are valid, unused, at most 3', () => {
  const start = dataset.brands[0];
  const last = start.name[start.name.length - 1];
  const used = new Set([start.name]);
  const hints = engine.hintsFor(last, { used });
  assert.ok(hints.length <= 3);
  assert.ok(hints.length > 0);
  for (const h of hints) {
    assert.equal(used.has(h.name), false);
    assert.equal(engine.isValidMove(h.name, last, { used }).ok, true);
  }
  // with a used set containing every candidate, no hints remain
  const all = engine.candidatesFor(last, { used });
  const blocked = new Set([start.name, ...all.map((b) => b.name)]);
  assert.equal(engine.hintsFor(last, { used: blocked }).length, 0);
});

test('chain: 한방 (dead-end) detection', () => {
  const deadNames = dataset.brands.filter((b) => engine.isDeadEnd(b.name)).map((b) => b.name);
  assert.equal(deadNames.length, dataset.stats.deadEnds);
  assert.ok(deadNames.length > 50);
  for (const name of deadNames.slice(0, 25)) {
    const last = name[name.length - 1];
    const others = engine.candidatesFor(last, { used: new Set() }).filter((b) => b.name !== name);
    assert.equal(others.length, 0, `${name} should be a dead end`);
  }
  // non-dead-end example
  const alive = dataset.brands.find((b) => !engine.isDeadEnd(b.name));
  assert.ok(alive);
});

test('chain: AI always picks a valid unused brand and never dead-ends when it can avoid it', () => {
  const rng = createRng('ai-test-seed');
  for (const start of dataset.brands.slice(0, 40)) {
    const last = start.name[start.name.length - 1];
    const used = new Set([start.name]);
    const cands = engine.candidatesFor(last, { used });
    const pick = engine.aiPick(last, { used, rng });
    if (cands.length === 0) {
      assert.equal(pick, null);
      continue;
    }
    assert.ok(pick);
    assert.equal(used.has(pick.name), false);
    assert.equal(engine.isValidMove(pick.name, last, { used }).ok, true);

    const safeExists = cands.some((c) => {
      const u = new Set(used);
      u.add(c.name);
      return engine.candidatesFor(c.name[c.name.length - 1], { used: u }).length > 0;
    });
    if (safeExists) {
      const u = new Set(used);
      u.add(pick.name);
      assert.ok(
        engine.candidatesFor(pick.name[pick.name.length - 1], { used: u }).length > 0,
        `AI dead-ended on ${start.name} → ${pick.name}`,
      );
    }
  }
});

test('chain: AI returns null when every follow-up is used (player wins)', () => {
  const start = dataset.brands.find((b) => {
    const cands = engine.candidatesFor(b.name[b.name.length - 1], { used: new Set() });
    return cands.length > 0;
  });
  const last = start.name[start.name.length - 1];
  const all = engine.candidatesFor(last, { used: new Set() });
  const used = new Set(all.map((b) => b.name));
  assert.equal(engine.aiPick(last, { used }), null);
});

test('chain: start brand picker returns a playable brand', () => {
  const rng = createRng('start-seed');
  for (let i = 0; i < 20; i += 1) {
    const s = engine.pickStartBrand({ rng });
    assert.ok(s);
    const cands = engine.candidatesFor(s.name[s.name.length - 1], { used: new Set([s.name]) });
    assert.ok(cands.length >= 3, `${s.name} has only ${cands.length} options`);
  }
});

test('chain: scoring breakdown and share text', () => {
  const brand = { name: '스타벅스', score: 92 }; // 4 chars, score>=80
  const b = engine.scoreChainMove({ brand, combo: 3, remainingSec: 25 });
  assert.deepEqual(b, {
    base: 10,
    lengthBonus: 10,
    fameBonus: 12,
    comboBonus: 15,
    timeBonus: 10,
    total: 57,
  });
  const low = engine.scoreChainMove({ brand: { name: '가나', score: 10 }, combo: 1, remainingSec: 5 });
  assert.equal(low.total, 10 + 0 + 5 + 5 + 0);

  assert.match(engine.shareChainText({ result: 'win', streak: 7, score: 320 }), /^브랜드 말잇기 7연승! · 320점 · 출처: GenRank\.com$/);
  assert.match(engine.shareChainText({ result: 'lose', chainLength: 4, score: 120 }), /^브랜드 말잇기 4개 잇기 · 120점 · 출처: GenRank\.com$/);
});

test('bridge: 5-round session is deterministic, valid and distinct', () => {
  const sessionA = engine.generateBridgeSession('seed-test-1');
  const sessionB = engine.generateBridgeSession('seed-test-1');
  assert.equal(sessionA.length, BRIDGE_ROUNDS);
  assert.deepEqual(
    sessionA.map((p) => [p.left.name, p.answer.name, p.right.name]),
    sessionB.map((p) => [p.left.name, p.answer.name, p.right.name]),
  );

  const usedNames = new Set();
  for (const p of sessionA) {
    assert.ok(byName.has(p.left.name));
    assert.ok(byName.has(p.right.name));
    assert.ok(byName.has(p.answer.name));
    assert.equal(new Set([p.left.name, p.answer.name, p.right.name]).size, 3);

    // canonical answer bridges strictly (valid with dueum on or off)
    assert.equal(p.answer.name[0], p.left.name[p.left.name.length - 1]);
    assert.equal(p.answer.name[p.answer.name.length - 1], p.right.name[0]);
    assert.ok(p.answers.some((a) => a.name === p.answer.name));
    assert.ok(p.answers.length >= 1 && p.answers.length <= 6);

    // every listed answer really bridges (dueum rule on)
    for (const a of p.answers) {
      assert.equal(syllablesMatch(a.name[0], p.left.name[p.left.name.length - 1], true), true);
      assert.equal(syllablesMatch(a.name[a.name.length - 1], p.right.name[0], true), true);
      assert.notEqual(a.name, p.left.name);
      assert.notEqual(a.name, p.right.name);
    }

    for (const n of [p.left.name, p.answer.name, p.right.name]) {
      assert.equal(usedNames.has(n), false, `brand reused in session: ${n}`);
      usedNames.add(n);
    }
  }

  const other = engine.generateBridgeSession('seed-test-2');
  assert.notDeepEqual(
    sessionA.map((p) => p.answer.name),
    other.map((p) => p.answer.name),
  );
});

test('bridge: answer checking accepts the canonical answer and alternatives, rejects others', () => {
  const [puzzle] = engine.generateBridgeSession('check-seed');
  const ok = engine.checkBridgeAnswer(puzzle, puzzle.answer.name);
  assert.equal(ok.ok, true);
  assert.equal(ok.brand.name, puzzle.answer.name);

  for (const alt of puzzle.answers) {
    assert.equal(engine.checkBridgeAnswer(puzzle, alt.name).ok, true);
  }

  assert.equal(engine.checkBridgeAnswer(puzzle, '').reason, 'empty');
  assert.equal(engine.checkBridgeAnswer(puzzle, 'abc').reason, 'format');
  assert.equal(engine.checkBridgeAnswer(puzzle, puzzle.left.name).reason, 'endpoint');
  assert.equal(engine.checkBridgeAnswer(puzzle, puzzle.right.name).reason, 'endpoint');
  assert.equal(engine.checkBridgeAnswer(puzzle, '가나다라마바사아자차').reason, 'unknown');

  // A real brand that does not bridge either side
  const bad = dataset.brands.find((b) => {
    if ([puzzle.left.name, puzzle.right.name, puzzle.answer.name].includes(b.name)) return false;
    const r = engine.checkBridgeAnswer(puzzle, b.name);
    return r.ok === false && ['wrong-start', 'wrong-end'].includes(r.reason);
  });
  assert.ok(bad);

  // With dueum off, the canonical answer must still be accepted.
  assert.equal(engine.checkBridgeAnswer(puzzle, puzzle.answer.name, { dueum: false }).ok, true);
});

test('bridge: progressive hints (category+rank, choseong+length, reveal)', () => {
  const [puzzle] = engine.generateBridgeSession('hint-seed');
  const hints = engine.bridgeHints(puzzle);
  assert.equal(hints.length, 3);
  assert.match(hints[0].value, new RegExp(`${puzzle.answer.rank}위`));
  assert.ok(hints[0].value.includes(puzzle.answer.catName));
  assert.equal(hints[1].value, `${choseongOf(puzzle.answer.name)} · ${puzzle.answer.name.length}글자`);
  assert.equal(hints[2].value, puzzle.answer.name);
});

test('bridge: per-round scoring', () => {
  assert.deepEqual(engine.scoreBridgeRound({ correct: true, remainingSec: 30, hintsUsed: 0, streak: 1 }), {
    total: 190, base: 100, timeBonus: 60, hintBonus: 30, streakBonus: 0,
  });
  assert.equal(engine.scoreBridgeRound({ correct: true, remainingSec: 10, hintsUsed: 1, streak: 2 }).total, 100 + 20 + 15 + 20);
  assert.equal(engine.scoreBridgeRound({ correct: true, remainingSec: 1, hintsUsed: 2, streak: 3 }).total, 100 + 2 + 0 + 40);
  assert.equal(engine.scoreBridgeRound({ correct: false, remainingSec: 20, hintsUsed: 0, streak: 4 }).total, 0);
  assert.match(engine.shareBridgeText({ correctCount: 4, total: 5, score: 640 }), /^중간말잇기 5문제 중 4개 정답! · 640점 · 출처: GenRank\.com$/);
});

test('helpers: rng, daily seed, rank delta, masked name, constants', () => {
  const r1 = createRng('same');
  const r2 = createRng('same');
  for (let i = 0; i < 10; i += 1) {
    const v = r1();
    assert.equal(v, r2());
    assert.ok(v >= 0 && v < 1);
  }
  assert.notEqual(createRng('a')(), createRng('b')());

  assert.equal(dailySeed(new Date(2026, 11, 29)), 'bridge-2026-12-29');
  assert.deepEqual(rankDelta({ rank: 2, prev: 5 }), { text: '▲3', dir: 'up' });
  assert.deepEqual(rankDelta({ rank: 5, prev: 2 }), { text: '▼3', dir: 'down' });
  assert.deepEqual(rankDelta({ rank: 2, prev: 2 }), { text: '–', dir: 'same' });
  assert.deepEqual(rankDelta({ rank: 2, prev: null }), { text: 'NEW', dir: 'new' });
  assert.equal(maskBrandName('로얄캐닌'), '로○○○');
  assert.equal(TURN_SECONDS, 30);
  assert.equal(BRIDGE_SECONDS, 30);
});
