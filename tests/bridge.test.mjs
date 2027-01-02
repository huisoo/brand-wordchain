// v7 브랜드 다리 잇기 (중간말잇기 1칸 브리지) — unit tests.
// Run: node --test tests/bridge.test.mjs  (or `npm test`)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { createEngine, createSession } from '../src/engine.js';
import { syllablesMatch } from '../src/hangul.js';
import {
  DAILY_COUNT,
  applyDailyResult,
  createEmptyDailyRecord,
  dailyQuizQueue,
  dailySeed,
  dailyShareText,
  parseDailyRecord,
  pickDailyBrands,
} from '../src/daily.js';
import {
  CHALLENGE_COUNT,
  challengeBrandNames,
  challengeQuizQueue,
  challengeSessionSeed,
} from '../src/challenge.js';
import {
  BRIDGE_BONUS_MULTIPLIER,
  BRIDGE_EVERY,
  BRIDGE_PRACTICE_BADGE,
  BRIDGE_PRACTICE_SKIP_LABEL,
  BRIDGE_PRACTICE_START_LABEL,
  BRIDGE_STEP_BADGE,
  DAILY_BRIDGE_COUNT,
  DAILY_WORD_COUNT,
  PRACTICE_BRIDGE,
  bridgeEvidence,
  bridgeIndex,
  bridgeResultLine,
  bridgeScoreFrom,
  bridgeTally,
  buildBridgePuzzle,
  createPracticeState,
  finishPractice,
  isBridgeable,
  pickBridgePuzzle,
  pickSeededBridgePuzzles,
  practiceBridgePuzzle,
  practicePick,
  practiceResult,
  shouldShowPractice,
} from '../src/bridge.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const dataset = JSON.parse(readFileSync(join(ROOT, 'public', 'data', 'brands.json'), 'utf-8'));
const engine = createEngine(dataset.brands);
const allNames = new Set(dataset.brands.map((b) => b.name));
const PURE_HANGUL = /^[가-힣]{2,}$/;
const DATASET_AVG_SCORE = dataset.brands.reduce((sum, b) => sum + b.score, 0) / dataset.brands.length;

function assertBridgeLinks(puzzle, { dueum = true, label = '' } = {}) {
  const { left, real, right } = puzzle;
  assert.ok(left && real && right, `${label} missing side brands`);
  for (const b of [left, real, right]) {
    assert.ok(allNames.has(b.name), `${label} ${b.name} must be a real dataset brand`);
  }
  assert.equal(new Set([left.name, real.name, right.name]).size, 3, `${label} A·M·B must be distinct`);
  assert.ok(
    syllablesMatch(left.name.at(-1), real.name[0], dueum),
    `${label} 앞 끝글자 ${left.name.at(-1)} → 중간 첫글자 ${real.name[0]} 불일치 (${left.name} → ${real.name})`,
  );
  assert.ok(
    syllablesMatch(real.name.at(-1), right.name[0], dueum),
    `${label} 중간 끝글자 ${real.name.at(-1)} → 뒤 첫글자 ${right.name[0]} 불일치 (${real.name} → ${right.name})`,
  );
}

function assertBridgeChoices(puzzle, { label = '' } = {}) {
  assert.equal(puzzle.choices.length, 3, `${label} choices must be 3`);
  assert.equal(puzzle.choices.filter((c) => c.isReal).length, 1, `${label} exactly 1 real`);
  assert.equal(new Set(puzzle.choices.map((c) => c.name)).size, 3, `${label} choices must be unique`);
  assert.deepEqual(puzzle.choices.map((c) => c.id), ['A', 'B', 'C']);
  const real = puzzle.choices.find((c) => c.isReal);
  assert.equal(real.name, puzzle.real.name);
  assert.equal(real.brand.name, puzzle.real.name);
  const fakes = puzzle.choices.filter((c) => !c.isReal);
  assert.equal(fakes.length, 2);
  for (const f of fakes) {
    assert.match(f.name, PURE_HANGUL, `${label} fake ${f.name} must be pure Hangul`);
    assert.equal(allNames.has(f.name), false, `${label} fake ${f.name} collides with a real brand`);
    assert.notEqual(f.name, puzzle.real.name);
    assert.notEqual(f.name, puzzle.left.name);
    assert.notEqual(f.name, puzzle.right.name);
  }
}

// ===================== bridge data · practice · generation =================

test('v7 bridge: practice puzzle is the fixed iconic [이케아] → [아디다스] → [스포애니] with clean fakes', () => {
  assert.deepEqual(PRACTICE_BRIDGE, ['이케아', '아디다스', '스포애니']);
  const p = practiceBridgePuzzle(engine);
  assert.ok(p);
  assert.equal(p.isBridge, true);
  assert.equal(p.practice, true);
  assert.equal(p.left.name, '이케아');
  assert.equal(p.real.name, '아디다스');
  assert.equal(p.right.name, '스포애니');
  assertBridgeLinks(p, { label: 'practice' });
  assertBridgeChoices(p, { label: 'practice' });
  // Curated 짝퉁 for 아디다스
  assert.deepEqual([...p.fakes].sort(), ['아디다쓰', '아디닥스'].sort());
  // evidence carries real ranks and GenRank links
  assert.equal(p.bridge.evidence.steps.length, 3);
  for (const step of p.bridge.evidence.steps) {
    assert.ok(Number.isFinite(step.rank) && step.rank >= 1);
    assert.match(step.url, /^https:\/\/www\.genrank\.com\/ko-kr\//);
  }
  assert.equal(p.bridge.label, '이케아 → 아디다스 → 스포애니');
  // deterministic
  const again = practiceBridgePuzzle(engine);
  assert.deepEqual(again.choices.map((c) => `${c.id}:${c.name}`), p.choices.map((c) => `${c.id}:${c.name}`));
});

test('v7 bridge: 150 seeded puzzles all link A→M→B, use real distinct brands and collision-free choices', () => {
  const middles = new Set();
  for (let i = 0; i < 150; i += 1) {
    const p = pickBridgePuzzle(engine, { seed: `v7-bridge-test:${i}` });
    assert.ok(p, `seed ${i} returned null`);
    assertBridgeLinks(p, { label: `seed ${i}` });
    assertBridgeChoices(p, { label: `seed ${i}` });
    assert.equal(p.isBridge, true);
    assert.equal(p.kind, 'bridge');
    assert.equal(p.syllable, p.real.name[0]);
    assert.equal(p.bridge.multiplier, BRIDGE_BONUS_MULTIPLIER);
    assert.equal(p.bridge.evidence.label, `${p.left.name} → ${p.real.name} → ${p.right.name}`);
    middles.add(p.real.name);
    // deterministic for the same seed
    if (i < 10) {
      const replay = pickBridgePuzzle(engine, { seed: `v7-bridge-test:${i}` });
      assert.deepEqual(replay.choices.map((c) => c.name), p.choices.map((c) => c.name));
      assert.equal(replay.left.name, p.left.name);
      assert.equal(replay.right.name, p.right.name);
    }
  }
  assert.ok(middles.size >= 40, `expected varied middle answers, got ${middles.size}`);
});

test('v7 bridge: popularity weights keep answers and partners on recognizable GenRank brands', () => {
  let middleSum = 0;
  let sideSum = 0;
  let n = 0;
  for (let i = 0; i < 120; i += 1) {
    const p = pickBridgePuzzle(engine, { seed: `v7-pop:${i}` });
    middleSum += p.real.score;
    sideSum += p.left.score + p.right.score;
    n += 1;
  }
  const avgMiddle = middleSum / n;
  const avgSide = sideSum / (n * 2);
  assert.ok(avgMiddle > DATASET_AVG_SCORE * 1.6, `avg middle score ${avgMiddle.toFixed(1)} vs dataset ${DATASET_AVG_SCORE.toFixed(1)}`);
  assert.ok(avgSide > DATASET_AVG_SCORE * 1.4, `avg side score ${avgSide.toFixed(1)} vs dataset ${DATASET_AVG_SCORE.toFixed(1)}`);
  // famous brands show up as answers
  const famous = new Set(dataset.brands.slice(0, 40).map((b) => b.name));
  let famousHits = 0;
  for (let i = 0; i < 60; i += 1) {
    const p = pickBridgePuzzle(engine, { seed: `v7-famous:${i}` });
    if (famous.has(p.real.name)) famousHits += 1;
  }
  assert.ok(famousHits >= 20, `famous middle answers ${famousHits}/60 too low`);
});

test('v7 bridge: 두음법칙 off (strict) still produces valid bridges with strict syllable links', () => {
  for (let i = 0; i < 30; i += 1) {
    const p = pickBridgePuzzle(engine, { seed: `v7-strict:${i}`, dueum: false });
    assert.ok(p);
    assertBridgeLinks(p, { dueum: false, label: `strict ${i}` });
    // strict mode must not rely on a 두음 change
    const idx = bridgeIndex(engine, { dueum: false });
    assert.equal(idx.norm(p.left.name.at(-1)), idx.norm(p.real.name[0]));
  }
});

test('v7 bridge: buildBridgePuzzle around a fixed middle + bridgeable checks', () => {
  // 이케아 has many lefts/rights; 아가방 has no right brands (not bridgeable)
  const ikea = engine.getBrand('이케아');
  const agabang = engine.getBrand('아가방');
  assert.equal(isBridgeable(engine, ikea), true);
  const p = buildBridgePuzzle(engine, ikea, { rng: () => 0.42 });
  assert.ok(p);
  assert.equal(p.real.name, '이케아');
  assertBridgeLinks(p, { label: 'fixed-middle' });
  assert.equal(buildBridgePuzzle(engine, agabang, { rng: () => 0.42 }), null);
  // evidence helper
  const ev = bridgeEvidence(p.left, p.real, p.right);
  assert.deepEqual(ev.steps.map((s) => s.role), ['left', 'middle', 'right']);
  assert.match(ev.answerUrl, /^https:\/\/www\.genrank\.com\/ko-kr\//);
});

test('v7 bridge score: ×1.5 bonus rounds to the nearest point', () => {
  assert.equal(BRIDGE_BONUS_MULTIPLIER, 1.5);
  assert.equal(bridgeScoreFrom(40), 60);
  assert.equal(bridgeScoreFrom(41), 62); // 61.5 → 62
  assert.equal(bridgeScoreFrom(0), 0);
  assert.equal(bridgeScoreFrom('30'), 45);
});

test('v7 bridge flow helpers: practice state never touches hearts or score; shouldShowPractice gates 3→4', () => {
  assert.equal(BRIDGE_PRACTICE_BADGE, '연습 · 하트 보호');
  assert.equal(BRIDGE_PRACTICE_SKIP_LABEL, '이 연습 건너뛰기');
  assert.equal(BRIDGE_PRACTICE_START_LABEL, '4번 실전 시작');
  assert.equal(BRIDGE_STEP_BADGE, 'STEP 2 · 다리 잇기 (보너스 ×1.5)');
  assert.equal(DAILY_WORD_COUNT, 3);
  assert.equal(DAILY_BRIDGE_COUNT, 2);
  assert.equal(BRIDGE_EVERY, 5);

  // 3번 직후 (queuePos 3) → 4번 실전 직전: 한 번만
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: 3, practiceDone: false, turn: { isBridge: true } }), true);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: 3, practiceDone: true, turn: { isBridge: true } }), false);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: 2, practiceDone: false, turn: { isBridge: false } }), false);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: 4, practiceDone: false, turn: { isBridge: true } }), false);
  assert.equal(shouldShowPractice({ mode: 'infinite', queuePos: 3, practiceDone: false, turn: { isBridge: true } }), false);
  assert.equal(shouldShowPractice({ mode: 'challenge', queuePos: 3, practiceDone: false, turn: { isBridge: true } }), true);

  const puzzle = practiceBridgePuzzle(engine);
  let state = createPracticeState(puzzle);
  assert.equal(state.active, true);
  assert.equal(state.revealed, false);
  const wrongIdx = puzzle.choices.findIndex((c) => !c.isReal);
  state = practicePick(state, wrongIdx);
  assert.equal(state.revealed, true);
  assert.equal(state.correct, false);
  assert.equal(state.pickedName, puzzle.choices[wrongIdx].name);
  const result = practiceResult(state);
  assert.deepEqual(result, { correct: false, answered: true, skipped: false, heartLost: 0, points: 0, heartProtected: true });
  // a second tap cannot change the reveal
  const realIdx = puzzle.choices.findIndex((c) => c.isReal);
  assert.deepEqual(practicePick(state, realIdx), state);
  // finish → straight into 4번 실전
  const done = finishPractice(state);
  assert.equal(done.active, false);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: 3, practiceDone: true, turn: { isBridge: true } }), false);

  // correct tap on a fresh state
  const right = practicePick(createPracticeState(puzzle), realIdx);
  assert.equal(right.correct, true);
  assert.equal(right.points, 0);
  assert.equal(right.heartLost, 0);

  // skip without answering
  const skipped = practiceResult(createPracticeState(puzzle));
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.answered, false);
  assert.equal(skipped.heartLost, 0);
});

// ===================== 오늘의 5문제 한 흐름 =================================

test('v7 daily queue: 1~3번 끝말잇기 + 4~5번 다리 잇기, deterministic per KST date', () => {
  const a = dailyQuizQueue(engine, '2027-01-02');
  const b = dailyQuizQueue(engine, '2027-01-02');
  assert.equal(a.length, DAILY_COUNT);
  assert.deepEqual(
    a.map((x) => (x.type === 'bridge' ? `bridge:${x.puzzle.bridge.label}:${x.puzzle.choices.map((c) => c.name).join('|')}` : `word:${x.name}`)),
    b.map((x) => (x.type === 'bridge' ? `bridge:${x.puzzle.bridge.label}:${x.puzzle.choices.map((c) => c.name).join('|')}` : `word:${x.name}`)),
  );
  const words = a.slice(0, DAILY_WORD_COUNT);
  const bridges = a.slice(DAILY_WORD_COUNT);
  assert.equal(words.length, 3);
  assert.equal(bridges.length, 2);
  const dailyNames = pickDailyBrands(engine, '2027-01-02', DAILY_COUNT).map((x) => x.name);
  assert.deepEqual(words.map((w) => w.name), dailyNames.slice(0, 3));
  for (const w of words) assert.equal(w.type, 'word');

  const usedNames = new Set();
  for (const item of bridges) {
    assert.equal(item.type, 'bridge');
    const p = item.puzzle;
    assert.ok(p);
    assert.equal(item.middle, p.real.name);
    assertBridgeLinks(p, { label: `daily 2027-01-02 ${p.real.name}` });
    assertBridgeChoices(p, { label: `daily 2027-01-02 ${p.real.name}` });
    for (const n of [p.left.name, p.real.name, p.right.name]) {
      assert.equal(usedNames.has(n), false, `brand repeated across bridge puzzles: ${n}`);
      usedNames.add(n);
    }
  }
  for (const w of words) {
    assert.equal(usedNames.has(w.name), false, `bridge reuses a warm-up brand: ${w.name}`);
  }
  // the two daily bridges are real bridge puzzles, deterministic per date
  assert.equal(pickSeededBridgePuzzles(engine, 'bridge:daily:2027-01-02', 2).map((p) => p.real.name).join(','), bridges.map((x) => x.puzzle.real.name).join(','));

  // different dates → different bridge puzzles (not a single fixed puzzle)
  const other = dailyQuizQueue(engine, '2027-01-03').slice(DAILY_WORD_COUNT);
  assert.notDeepEqual(other.map((x) => x.puzzle.bridge.label), bridges.map((x) => x.puzzle.bridge.label));
  // a stretch of dates all produce valid bridges
  for (const dateKey of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06']) {
    const q = dailyQuizQueue(engine, dateKey);
    assert.equal(q.length, 5, `${dateKey} queue length`);
    for (const item of q.slice(3)) {
      assertBridgeLinks(item.puzzle, { label: `${dateKey} ${item.middle}` });
      assertBridgeChoices(item.puzzle, { label: `${dateKey} ${item.middle}` });
    }
  }
});

test('v7 challenge queue: a date seed replays the exact daily queue; non-date seeds are deterministic', () => {
  const dateKey = '2027-01-02';
  const seed = '20270102';
  const daily = dailyQuizQueue(engine, dateKey);
  const challenge = challengeQuizQueue(engine, seed);
  assert.deepEqual(challenge, daily);
  assert.equal(challengeSessionSeed(seed), dailySeed(dateKey));
  // date-seed challenge still lists the same legacy 5 brands
  assert.deepEqual(challengeBrandNames(engine, seed, CHALLENGE_COUNT), pickDailyBrands(engine, dateKey, CHALLENGE_COUNT).map((b) => b.name));

  const c1 = challengeQuizQueue(engine, 'friend42');
  const c2 = challengeQuizQueue(engine, 'friend42');
  assert.equal(c1.length, 5);
  assert.deepEqual(c1, c2);
  assert.equal(c1.slice(0, 3).map((x) => x.name).join(','), challengeBrandNames(engine, 'friend42', CHALLENGE_COUNT).slice(0, 3).join(','));
  for (const item of c1.slice(3)) {
    assert.equal(item.type, 'bridge');
    assertBridgeLinks(item.puzzle, { label: 'challenge friend42' });
    assertBridgeChoices(item.puzzle, { label: 'challenge friend42' });
  }
  assert.deepEqual(challengeQuizQueue(engine, 'bad seed!'), []);

  // Daily vs date-seed challenge session: identical questions, choice order, points for all 5 turns
  const dailySession = createSession(engine, { seed: dailySeed(dateKey), mode: 'daily', queue: daily });
  const challengeSession = createSession(engine, { seed: challengeSessionSeed(seed), mode: 'challenge', queue: challenge });
  for (let q = 0; q < CHALLENGE_COUNT; q += 1) {
    const dt = dailySession.state.turn;
    const ct = challengeSession.state.turn;
    assert.equal(Boolean(dt.isBridge), Boolean(ct.isBridge));
    assert.equal(Boolean(dt.isBridge), q >= DAILY_WORD_COUNT, `turn ${q + 1} bridge placement`);
    assert.deepEqual(ct.choices.map((c) => `${c.id}:${c.name}`), dt.choices.map((c) => `${c.id}:${c.name}`), `turn ${q + 1} choices differ`);
    const idx = ct.choices.findIndex((c) => c.isReal);
    const r1 = challengeSession.pick(idx, { remainingSec: 10 });
    const r2 = dailySession.pick(idx, { remainingSec: 10 });
    assert.equal(r1.points, r2.points);
    assert.equal(r1.multiplier, r2.multiplier);
    challengeSession.advance();
    dailySession.advance();
  }
  assert.equal(challengeSession.state.status, 'over');
  assert.equal(challengeSession.state.score, dailySession.state.score);
  assert.equal(challengeSession.state.bridgeCorrect, 2);
  assert.equal(challengeSession.state.bridgeTotal, 2);
  assert.equal(challengeSession.state.hearts, 3, 'all-correct challenge keeps hearts');
});

test('v7 daily session: practice → 실전 state transition, ×1.5 score, hearts only on 실전', () => {
  const dateKey = '2027-01-02';
  const queue = dailyQuizQueue(engine, dateKey);
  const session = createSession(engine, { seed: dailySeed(dateKey), mode: 'daily', queue });
  const st = session.state;
  assert.equal(st.queueTotal, 5);
  assert.equal(st.bridgeTotal, 0);

  // Q1~3: word chain warm-up — no hearts lost, base scoring only
  for (let i = 0; i < 3; i += 1) {
    assert.equal(Boolean(st.turn.isBridge), false, `Q${i + 1} should be a word-chain turn`);
    assert.equal(st.turn.real.name, queue[i].name);
    const realIdx = st.turn.choices.findIndex((c) => c.isReal);
    const reveal = session.pick(realIdx, { remainingSec: 12 });
    assert.equal(reveal.correct, true);
    assert.equal(reveal.multiplier, 1);
    assert.equal(reveal.points, reveal.scoreBase);
    assert.equal(st.hearts, 3);
    session.advance();
  }

  // After Q3: next turn is Q4 다리 잇기, and the practice card is due exactly here
  assert.equal(st.queuePos, 3);
  assert.equal(st.turn.isBridge, true);
  assert.ok(st.turn.left && st.turn.right && st.turn.bridge);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: st.queuePos, practiceDone: false, turn: st.turn }), true);
  assert.equal(shouldShowPractice({ mode: 'daily', queuePos: st.queuePos, practiceDone: true, turn: st.turn }), false);

  // Practice card: tap a fake → reveal, but score/hearts/turns do not move
  const scoreBefore = st.score;
  const turnsBefore = st.turns;
  let p = createPracticeState(practiceBridgePuzzle(engine));
  p = practicePick(p, p.puzzle.choices.findIndex((c) => !c.isReal));
  assert.equal(p.revealed, true);
  assert.equal(p.correct, false);
  assert.equal(practiceResult(p).heartLost, 0);
  assert.equal(practiceResult(p).points, 0);
  assert.equal(st.score, scoreBefore);
  assert.equal(st.hearts, 3);
  assert.equal(st.turns, turnsBefore);
  assert.equal(finishPractice(p).active, false);

  // Q4 실전: correct → ×1.5 bonus score, heart untouched, bridge counts 1/1
  assert.equal(st.turn.isBridge, true);
  const q4Real = st.turn.real;
  const q4RealIdx = st.turn.choices.findIndex((c) => c.isReal);
  const r4 = session.pick(q4RealIdx, { remainingSec: 10 });
  assert.equal(r4.correct, true);
  assert.equal(r4.isBridge, true);
  assert.equal(r4.multiplier, 1.5);
  assert.equal(r4.points, Math.round(r4.scoreBase * 1.5));
  assert.equal(r4.points, bridgeScoreFrom(r4.scoreBase));
  assert.equal(r4.heartsLeft, 3);
  assert.equal(r4.bridge.middle.name, q4Real.name);
  assert.equal(r4.bridge.evidence.steps.length, 3);
  assert.equal(st.bridgeCorrect, 1);
  assert.equal(st.bridgeTotal, 1);
  const h4 = st.history[st.history.length - 1];
  assert.equal(h4.isBridge, true);
  assert.equal(h4.multiplier, 1.5);
  assert.equal(h4.bridge.label, `${r4.bridge.left.name} → ${q4Real.name} → ${r4.bridge.right.name}`);

  session.advance();
  assert.equal(st.queuePos, 4);
  assert.equal(st.turn.isBridge, true);

  // Q5 실전: timeout → heart -1, still counted in the 2 bridge questions, run still ends after Q5
  const r5 = session.timeout();
  assert.equal(r5.correct, false);
  assert.equal(r5.timedOut, true);
  assert.equal(r5.isBridge, true);
  assert.equal(r5.heartsLeft, 2);
  assert.equal(r5.gameOver, true);
  assert.equal(st.bridgeCorrect, 1);
  assert.equal(st.bridgeTotal, 2);
  assert.equal(st.hearts, 2);

  session.advance();
  assert.equal(st.status, 'over');
  assert.equal(st.turns, 5);
  const tally = bridgeTally(st.history);
  assert.deepEqual({ correct: tally.correct, total: tally.total, line: tally.line }, { correct: 1, total: 2, line: '다리 잇기 성공 1/2' });
  assert.equal(st.history.length, 5, 'practice is not part of the 5-question history');
  assert.equal(st.history.filter((row) => row.isBridge).length, 2);
});

test('v7 result & share: 다리 잇기 성공 N/2 line in daily share text, record and legacy callers safe', () => {
  assert.equal(bridgeResultLine(2, 2), '다리 잇기 성공 2/2');
  assert.equal(bridgeResultLine(1, 2), '다리 잇기 성공 1/2');
  assert.equal(bridgeResultLine(0, 0), '');
  assert.equal(bridgeResultLine(9, 2), '다리 잇기 성공 2/2');

  const share = dailyShareText(
    '2027-01-02',
    { pattern: '🟩🟥🟩🟩🟥', correct: 3, total: 5, score: 420, bridgeCorrect: 1, bridgeTotal: 2 },
    3,
  );
  const lines = share.split('\n');
  assert.equal(lines[0], '브랜드 말잇기 오늘의 5문제 · 2027-01-02');
  assert.equal(lines[1], '🟩🟥🟩🟩🟥 3/5 · 420점');
  assert.equal(lines[2], '다리 잇기 성공 1/2');
  assert.equal(lines[3], '연속 3일');
  assert.ok(share.includes('https://brand-wordchain.vercel.app'));

  // legacy callers without bridge fields keep the old 4-line text
  const legacy = dailyShareText('2026-12-30', { pattern: '🟩🟥🟩🟩🟥', correct: 3, total: 5, score: 420 }, 3);
  assert.equal(legacy.includes('다리 잇기'), false);
  assert.ok(legacy.includes('🟩🟥🟩🟩🟥 3/5 · 420점'));

  // record round-trip keeps the bridge line for the "already done" card
  let rec = createEmptyDailyRecord();
  rec = applyDailyResult(rec, '2027-01-02', { correct: 4, total: 5, score: 223, pattern: '🟩🟩🟩🟩🟥', bridgeCorrect: 2, bridgeTotal: 2 });
  assert.equal(rec.lastResult.bridgeCorrect, 2);
  assert.equal(rec.lastResult.bridgeTotal, 2);
  const parsed = parseDailyRecord(JSON.stringify(rec));
  assert.equal(parsed.lastResult.bridgeCorrect, 2);
  assert.equal(parsed.lastResult.bridgeTotal, 2);
  assert.ok(dailyShareText('2027-01-02', parsed.lastResult, parsed.streak).includes('다리 잇기 성공 2/2'));
  // legacy stored record without bridge fields falls back to 0/0 and omits the line
  const old = parseDailyRecord('{"lastDate":"2026-12-29","streak":1,"best":100,"lastResult":{"date":"2026-12-29","correct":5,"total":5,"score":100,"pattern":"🟩🟩🟩🟩🟩"}}');
  assert.equal(old.lastResult.bridgeCorrect, 0);
  assert.equal(old.lastResult.bridgeTotal, 0);
  assert.equal(dailyShareText('2026-12-29', old.lastResult, 1).includes('다리 잇기'), false);
});

// ===================== 무한 도전 5연속 보너스 ==============================

test('v7 infinite: every 5-combo streak brings one bridge bonus (×1.5) and the chain continues from its answer', () => {
  // default infinite session has no bridge turns
  const plain = createSession(engine, { seed: 'v7-plain' });
  for (let i = 0; i < 8 && plain.state.status === 'playing'; i += 1) {
    assert.equal(Boolean(plain.state.turn.isBridge), false);
    const idx = plain.state.turn.choices.findIndex((c) => c.isReal);
    plain.pick(idx, { remainingSec: 12 });
    if (plain.state.status === 'playing') plain.advance();
  }

  const session = createSession(engine, { seed: 'v7-infinite', bridgeEvery: BRIDGE_EVERY });
  const st = session.state;
  for (let i = 0; i < 5; i += 1) {
    assert.equal(Boolean(st.turn.isBridge), false, `turn ${i + 1} should be a normal word turn`);
    const idx = st.turn.choices.findIndex((c) => c.isReal);
    const r = session.pick(idx, { remainingSec: 12 });
    assert.equal(r.correct, true);
    assert.equal(r.multiplier, 1);
    session.advance();
  }
  // 5연속 → 깜짝 다리 잇기 보너스
  assert.equal(st.combo, 5);
  assert.equal(st.turn.isBridge, true);
  assert.equal(st.turn.bonusBridge, true);
  assertBridgeLinks(st.turn, { label: 'infinite bonus' });
  assertBridgeChoices(st.turn, { label: 'infinite bonus' });

  const middle = st.turn.real;
  const r6 = session.pick(st.turn.choices.findIndex((c) => c.isReal), { remainingSec: 10 });
  assert.equal(r6.correct, true);
  assert.equal(r6.isBridge, true);
  assert.equal(r6.multiplier, 1.5);
  assert.equal(r6.points, bridgeScoreFrom(r6.scoreBase));
  assert.equal(r6.bonus, 0, 'bridge bonus is ×1.5, not 한방 +100');
  assert.equal(st.bridgeCorrect, 1);
  assert.equal(st.bridgeTotal, 1);
  assert.equal(st.chain[st.chain.length - 1].role, 'bridge');
  assert.equal(st.chain[st.chain.length - 1].brand.name, middle.name);
  assert.ok(session.shareText().includes('다리 잇기 성공 1/1'));

  session.advance();
  // the chain continues from the bridge answer's last syllable
  assert.equal(Boolean(st.turn.isBridge), false);
  assert.equal(st.turn.syllable, middle.name.at(-1));
  assert.ok(syllablesMatch(middle.name.at(-1), st.turn.choices.find((c) => c.isReal).name[0], true));

  // a wrong bridge answer costs a heart and resets the combo (still counts in bridge 1/2)
  // (drive combo back to 10 to confirm the second bonus appears)
  let guard = 0;
  while (st.combo < 10 && st.status === 'playing' && guard < 40) {
    guard += 1;
    if (st.phase !== 'choosing') break;
    const idx = st.turn.choices.findIndex((c) => c.isReal);
    session.pick(idx, { remainingSec: 12 });
    session.advance();
  }
  assert.equal(st.turn.isBridge, true, 'second bridge bonus at 10 combo');
  assert.equal(st.bridgeTotal, 1);
  const rw = session.pick(st.turn.choices.findIndex((c) => !c.isReal), { remainingSec: 5 });
  assert.equal(rw.correct, false);
  assert.equal(rw.heartsLeft, 2);
  assert.equal(st.bridgeTotal, 2);
  assert.equal(st.bridgeCorrect, 1);
  assert.equal(st.combo, 0);
});

// ===================== UI · CSS wiring (no extra tab) =======================

test('v7 UI wiring: chain.js renders practice card, bridge card, evidence, result line and keeps the 4 tabs', () => {
  const chainSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain.js'), 'utf-8');
  for (const needle of [
    'data-bridge-practice',
    'data-bridge-card',
    'data-bridge-slots',
    'data-bridge-evidence',
    'data-bridge-result',
    "action === 'practice-choose'",
    "action === 'practice-skip' || action === 'practice-start'",
    'bridgePlayAreaHTML',
    'practiceAreaHTML',
    'bridgeReviewRowHTML',
    'challengeQuizQueue',
    'dailyQuizQueue',
    'shouldShowPractice',
    'bridgeEvery: BRIDGE_EVERY',
    'STEP 1 끝말잇기',
  ]) {
    assert.ok(chainSrc.includes(needle), `chain.js missing ${needle}`);
  }
  const bridgeSrc = readFileSync(join(ROOT, 'src', 'bridge.js'), 'utf-8');
  for (const needle of [
    '연습 · 하트 보호',
    'STEP 2 · 다리 잇기 (보너스 ×1.5)',
    '이 연습 건너뛰기',
    '4번 실전 시작',
    '다리 잇기 성공',
  ]) {
    assert.ok(bridgeSrc.includes(needle), `bridge.js missing ${needle}`);
  }
  const css = readFileSync(join(ROOT, 'src', 'styles.css'), 'utf-8');
  for (const needle of ['.bridge-slots', '.bridge-slot--blank', '.bridge-evidence', '.bridge-badge--practice', '.bridge-result-line', '.hud--practice']) {
    assert.ok(css.includes(needle), `styles.css missing ${needle}`);
  }
  // 별도 탭/메뉴 금지: the 4 mode tabs stay exactly as they were
  const mainSrc = readFileSync(join(ROOT, 'src', 'main.js'), 'utf-8');
  assert.equal((mainSrc.match(/data-tab="\$\{t\.id\}"/g) || []).length, 1);
  for (const id of ['play', 'daily', 'collection', 'data']) {
    assert.ok(mainSrc.includes(`{ id: '${id}', label:`), `main tab ${id} missing`);
  }
  assert.equal((mainSrc.match(/\{ id: '/g) || []).length, 4, 'exactly 4 mode tabs (no separate bridge tab)');
  assert.equal(mainSrc.includes("id: 'bridge'"), false, 'no new tab/menu for bridge in main.js');
  // v7: the daily record keeps the bridge tally for the already-done card and share text
  for (const needle of ['bridgeCorrect = 0', 'bridgeTotal = 0', 'bridgeCorrect, bridgeTotal']) {
    assert.ok(mainSrc.includes(needle), `main.js missing ${needle}`);
  }
});

test('v7 package: tests/bridge.test.mjs is wired into npm test', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8'));
  assert.ok(pkg.scripts.test.includes('tests/bridge.test.mjs'));
  assert.ok(pkg.scripts.test.includes('tests/v5.test.mjs'));
});
