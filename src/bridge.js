// v7 브랜드 다리 잇기 (중간말잇기 1칸 브리지) — pure ES module.
//
// A bridge puzzle is [A] → [ ? ] → [B] where the single real middle brand M links both sides:
//   A 의 끝 글자 → M 의 첫 글자, M 의 끝 글자 → B 의 첫 글자  (두음법칙 포함, src/hangul.js 규칙 그대로)
// The answer is M, shown as a 3-choice 삼지선다 turn (진짜 M 1개 + 짝퉁 오타 2개, 충돌 0 보장).
// Every puzzle carries its real GenRank evidence (A · M · B 의 카테고리 순위와 링크).
//
// Seeds:
//   오늘의 5문제  4·5번 : pickSeededBridgePuzzles(engine, `bridge:daily:${dateKey}`, 2)
//   친구 도전장        : `bridge:daily:${dateKey}` (날짜 시드) 또는 `bridge:challenge:${seed}`
//   연습 1문제         : practiceBridgePuzzle(engine) — 고정 대표 예시 (이케아 → 아디다스 → 스포애니)
//   무한 도전 보너스   : pickBridgePuzzle(engine, { seed: `${sessionSeed}:bridge-bonus:${turn}` })

import { dueumSyllable, syllablesMatch } from './hangul.js';
import { buildFakeChoices } from './fakes.js';
import { createRng, familiarityWeight, weightedPick, shuffle } from './rng.js';

export const BRIDGE_BONUS_MULTIPLIER = 1.5;
export const DAILY_WORD_COUNT = 3; // 1~3번: 기존 끝말잇기 워밍업
export const DAILY_BRIDGE_COUNT = 2; // 4~5번: 다리 잇기 실전
export const BRIDGE_EVERY = 5; // 무한 도전: 5연속마다 다리 잇기 보너스 1문제

export const BRIDGE_PRACTICE_BADGE = '연습 · 하트 보호';
export const BRIDGE_STEP_BADGE = 'STEP 2 · 다리 잇기 (보너스 ×1.5)';
export const BRIDGE_PRACTICE_SKIP_LABEL = '이 연습 건너뛰기';
export const BRIDGE_PRACTICE_START_LABEL = '4번 실전 시작';

// 고정 대표 연습 예시 — 가장 유명한 브랜드로 1초 만에 규칙이 보이게.
export const PRACTICE_BRIDGE = ['이케아', '아디다스', '스포애니'];

// ---- Index ----------------------------------------------------------------

const indexCache = new WeakMap();

function push(map, key, brand) {
  const arr = map.get(key);
  if (arr) arr.push(brand);
  else map.set(key, [brand]);
}

/**
 * First/last syllable index for bridge lookups. Mirror of engine.candidatesFor:
 * link(A.last → B.first) holds when norm(A.last) === norm(B.first), where norm is
 * dueumSyllable (두음법칙 on) or the raw syllable (off).
 */
export function bridgeIndex(engine, { dueum = true } = {}) {
  const key = dueum ? 'dueum' : 'strict';
  let perEngine = indexCache.get(engine);
  if (!perEngine) {
    perEngine = {};
    indexCache.set(engine, perEngine);
  }
  if (perEngine[key]) return perEngine[key];

  const norm = dueum ? dueumSyllable : (ch) => ch;
  const byFirst = new Map();
  const byLast = new Map();
  for (const brand of engine.brands) {
    push(byFirst, norm(brand.name[0]), brand);
    push(byLast, norm(brand.name[brand.name.length - 1]), brand);
  }
  const idx = { dueum, norm, byFirst, byLast, bridgeable: null };
  perEngine[key] = idx;
  return idx;
}

/** Brands that can sit left of `middle` (their last syllable links to middle's first) and right of it. */
export function bridgeEnds(engine, middle, { dueum = true } = {}) {
  if (!middle || !middle.name) return { lefts: [], rights: [] };
  const idx = bridgeIndex(engine, { dueum });
  const name = middle.name;
  const lefts = (idx.byLast.get(idx.norm(name[0])) || []).filter((b) => b.name !== name);
  const rights = (idx.byFirst.get(idx.norm(name[name.length - 1])) || []).filter((b) => b.name !== name);
  return { lefts, rights };
}

/** True when at least one valid A ≠ B exists around `middle`. */
export function isBridgeable(engine, middle, { dueum = true } = {}) {
  const { lefts, rights } = bridgeEnds(engine, middle, { dueum });
  if (!lefts.length || !rights.length) return false;
  return lefts.some((a) => rights.some((b) => b.name !== a.name));
}

/** Cached list of middle brands that have at least one left and one right partner. */
export function bridgeableBrands(engine, { dueum = true } = {}) {
  const idx = bridgeIndex(engine, { dueum });
  if (idx.bridgeable) return idx.bridgeable;
  idx.bridgeable = engine.brands.filter((brand) => isBridgeable(engine, brand, { dueum }));
  return idx.bridgeable;
}

// ---- Weights --------------------------------------------------------------

function middleWeight(brand) {
  const len = brand.name.length;
  const lenFactor = len <= 5 ? 1 : len === 6 ? 0.45 : 0.15;
  return Math.max(0.02, familiarityWeight(brand) * lenFactor);
}

/**
 * Middle-answer weight: a recognizable answer is good, and a recognizable left/right
 * partner on both sides is better — so the puzzle stays on famous brands end to end.
 */
function middleWeightWithSides(engine, brand, dueum) {
  const base = middleWeight(brand);
  const { lefts, rights } = bridgeEnds(engine, brand, { dueum });
  if (!lefts.length || !rights.length) return 0;
  const best = (pool) => {
    let m = 0;
    for (const b of pool) m = Math.max(m, familiarityWeight(b));
    return Math.min(24, m);
  };
  const potential = Math.sqrt(best(lefts) * best(rights)) / 24; // 0..1
  return base * (0.2 + 0.8 * potential);
}

/**
 * Left/right partner weight: famous short brands first, and a small bonus when the
 * touching syllable matches exactly (이케아 → 아디다스) so the link reads at a glance
 * instead of relying on a 두음 change.
 */
function sideWeight(brand, counterSyllable, isLeft) {
  const len = brand.name.length;
  const lenFactor = len <= 4 ? 1.25 : len === 5 ? 1 : len === 6 ? 0.6 : 0.25;
  const edge = isLeft ? brand.name[len - 1] : brand.name[0];
  const exact = edge === counterSyllable ? 1.6 : 1;
  return Math.max(0.02, familiarityWeight(brand) * lenFactor * exact);
}

// ---- Evidence -------------------------------------------------------------

export function bridgeStep(brand, role) {
  return {
    role,
    name: brand.name,
    rank: brand.rank ?? null,
    score: brand.score ?? 0,
    catName: brand.catName || '',
    url: brand.url || `https://www.genrank.com/ko-kr/e/${encodeURIComponent(brand.name)}`,
    genrankUrl: 'https://www.genrank.com/ko-kr',
  };
}

/** Real GenRank evidence for a bridge: A(순위) → M(순위) → B(순위) + links. */
export function bridgeEvidence(left, middle, right) {
  return {
    steps: [bridgeStep(left, 'left'), bridgeStep(middle, 'middle'), bridgeStep(right, 'right')],
    label: `${left.name} → ${middle.name} → ${right.name}`,
    sourceUrl: 'https://www.genrank.com/ko-kr',
    answerUrl: middle.url || 'https://www.genrank.com/ko-kr',
  };
}

// ---- Puzzle / turn builders ----------------------------------------------

/**
 * Compose a bridge turn around a fixed [left, middle, right] triple:
 * 3 choices = real middle + 2 짝퉁 typos (curated/mutated via fakes.js, collision-free).
 */
export function composeBridgeTurn(engine, { left, middle, right, rng = Math.random, practice = false } = {}) {
  if (!left || !middle || !right) return null;
  const names = new Set([left.name, middle.name, right.name]);
  if (names.size !== 3) return null;
  const fakes = buildFakeChoices(middle.name, { allNames: engine.allNames, exclude: new Set([left.name, right.name]) });
  if (!Array.isArray(fakes) || fakes.length < 2) return null;
  const items = [
    { name: middle.name, isReal: true, brand: middle },
    { name: fakes[0], isReal: false, brand: null },
    { name: fakes[1], isReal: false, brand: null },
  ];
  const choices = shuffle(items, rng).map((item, index) => ({ ...item, id: String.fromCharCode(65 + index) }));
  return {
    kind: 'bridge',
    isBridge: true,
    standalone: true,
    practice: Boolean(practice),
    syllable: middle.name[0],
    real: middle,
    fakes,
    choices,
    deadEnd: false,
    left,
    right,
    bridge: {
      left,
      middle,
      right,
      multiplier: BRIDGE_BONUS_MULTIPLIER,
      evidence: bridgeEvidence(left, middle, right),
      label: `${left.name} → ${middle.name} → ${right.name}`,
    },
  };
}

/**
 * Build a deterministic bridge puzzle whose answer is the given middle brand.
 * Picks A (left) and B (right) by familiarity weight, A ≠ B, avoiding `exclude` when possible.
 */
export function buildBridgePuzzle(engine, middle, { rng = Math.random, dueum = true, exclude = new Set(), practice = false } = {}) {
  if (!middle || !middle.name) return null;
  const brand = typeof engine.getBrand === 'function' ? engine.getBrand(middle.name) || middle : middle;
  const { lefts, rights } = bridgeEnds(engine, brand, { dueum });
  if (!lefts.length || !rights.length) return null;

  const prefer = (pool) => {
    const filtered = pool.filter((b) => !exclude.has(b.name));
    return filtered.length ? filtered : pool;
  };
  let leftPool = prefer(lefts);
  let rightPool = prefer(rights);
  const hasPair = (lp, rp) => lp.some((a) => rp.some((b) => b.name !== a.name));
  if (!hasPair(leftPool, rightPool)) {
    if (hasPair(lefts, rightPool)) leftPool = lefts;
    else if (hasPair(leftPool, rights)) rightPool = rights;
    else if (hasPair(lefts, rights)) {
      leftPool = lefts;
      rightPool = rights;
    } else return null;
  }

  const left = weightedPick(leftPool, (b) => sideWeight(b, brand.name[0], true), rng);
  const rightChoices = rightPool.filter((b) => b.name !== left.name);
  if (!rightChoices.length) return null;
  const right = weightedPick(rightChoices, (b) => sideWeight(b, brand.name[brand.name.length - 1], false), rng);
  return composeBridgeTurn(engine, { left, middle: brand, right, rng, practice });
}

/**
 * Deterministic popularity-weighted bridge puzzle for a seed string.
 * The middle answer, left and right are all drawn with familiarity weights, so the
 * result stays in "출근길 3분" territory (famous brands) while varying seed to seed.
 */
export function pickBridgePuzzle(engine, { seed = 'bridge', dueum = true, exclude = new Set(), minScore = 0, practice = false } = {}) {
  const rng = createRng(String(seed));
  const pool = bridgeableBrands(engine, { dueum }).filter((b) => !exclude.has(b.name) && (b.score || 0) >= minScore);
  const fallbackPool = pool.length ? pool : bridgeableBrands(engine, { dueum });
  if (!fallbackPool.length) return null;

  const tried = new Set();
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidates = attempt === 0 ? fallbackPool : fallbackPool.filter((b) => !tried.has(b.name));
    if (!candidates.length) break;
    const middle = weightedPick(candidates, (b) => middleWeightWithSides(engine, b, dueum), rng);
    if (!middle) break;
    tried.add(middle.name);
    const puzzle = buildBridgePuzzle(engine, middle, { rng, dueum, exclude, practice });
    if (puzzle) return puzzle;
  }
  return null;
}

/** Count `count` deterministic bridge puzzles from a seed base (daily / challenge queue). */
export function pickSeededBridgePuzzles(engine, seedBase, count = DAILY_BRIDGE_COUNT, { dueum = true, exclude = new Set() } = {}) {
  const puzzles = [];
  const taken = new Set(exclude);
  for (let slot = 0; slot < count; slot += 1) {
    let puzzle = null;
    for (let attempt = 0; attempt < 8 && !puzzle; attempt += 1) {
      const candidate = pickBridgePuzzle(engine, { seed: `${seedBase}:${slot}:${attempt}`, dueum, exclude: taken });
      if (!candidate) continue;
      const names = [candidate.left.name, candidate.real.name, candidate.right.name];
      if (names.some((n) => taken.has(n))) continue;
      puzzle = candidate;
    }
    if (!puzzle) break;
    taken.add(puzzle.left.name);
    taken.add(puzzle.real.name);
    taken.add(puzzle.right.name);
    puzzles.push(puzzle);
  }
  return puzzles;
}

/** The one fixed practice puzzle: [이케아] → [ ? ] → [스포애니], answer 아디다스. */
export function practiceBridgePuzzle(engine, { dueum = true, rng = null } = {}) {
  const [leftName, middleName, rightName] = PRACTICE_BRIDGE;
  const left = engine.getBrand(leftName);
  const middle = engine.getBrand(middleName);
  const right = engine.getBrand(rightName);
  if (
    left && middle && right
    && syllablesMatch(left.name[left.name.length - 1], middle.name[0], dueum)
    && syllablesMatch(middle.name[middle.name.length - 1], right.name[0], dueum)
  ) {
    const puzzle = composeBridgeTurn(engine, { left, middle, right, rng: rng || createRng('bridge:practice'), practice: true });
    if (puzzle) return puzzle;
  }
  return pickBridgePuzzle(engine, { seed: 'bridge:practice', dueum, practice: true });
}

// ---- Scoring / flow helpers ----------------------------------------------

/** Bridge 실전 보너스: engine.scoreCorrect 의 합계 × 1.5 (반올림). */
export function bridgeScoreFrom(breakdownTotal) {
  const total = Math.max(0, Number(breakdownTotal) || 0);
  return Math.round(total * BRIDGE_BONUS_MULTIPLIER);
}

/** '다리 잇기 성공 N/2' — shared by 오늘의 5문제 결과, 공유 문구, 친구 도전장 요약. */
export function bridgeResultLine(correct, total) {
  const t = Math.max(0, Math.floor(Number(total) || 0));
  if (!t) return '';
  const c = Math.max(0, Math.min(t, Math.floor(Number(correct) || 0)));
  return `다리 잇기 성공 ${c}/${t}`;
}

/** Count bridge 실전 results from a session history (practice is never in history). */
export function bridgeTally(history) {
  let correct = 0;
  let total = 0;
  for (const row of Array.isArray(history) ? history : []) {
    if (!row || !row.isBridge) continue;
    total += 1;
    if (row.correct) correct += 1;
  }
  return { correct, total, line: bridgeResultLine(correct, total) };
}

/** Does the flow need the one practice card before the next question? (3번 직후 → 4번 실전 직전) */
export function shouldShowPractice({ mode, queuePos, practiceDone = false, turn = null } = {}) {
  if (mode !== 'daily' && mode !== 'challenge') return false;
  if (practiceDone) return false;
  if (queuePos !== DAILY_WORD_COUNT) return false;
  if (turn && !turn.isBridge) return false;
  return true;
}

/** Pure practice-card state: 타이머 OFF · 하트 보호 · 점수 미반영. */
export function createPracticeState(puzzle) {
  if (!puzzle) return null;
  return {
    active: true,
    puzzle,
    revealed: false,
    pickedIndex: null,
    pickedName: null,
    correct: false,
    timedOut: false,
    heartLost: 0,
    points: 0,
  };
}

/** Tap a practice choice — reveals the answer and evidence, never touches hearts or score. */
export function practicePick(state, choiceIndex) {
  if (!state || !state.active || state.revealed || !state.puzzle) return state;
  const index = Number.isInteger(choiceIndex) ? choiceIndex : -1;
  const choice = state.puzzle.choices[index] || null;
  if (!choice) return state;
  return {
    ...state,
    revealed: true,
    pickedIndex: index,
    pickedName: choice.name,
    correct: Boolean(choice.isReal),
    timedOut: false,
    heartLost: 0,
    points: 0,
  };
}

/** Skip or finish the practice card → straight into 4번 실전. */
export function finishPractice(state) {
  if (!state) return null;
  return { ...state, active: false };
}

/** What the practice card returns to the score/heart ledger: always nothing. */
export function practiceResult(state) {
  return {
    correct: Boolean(state && state.revealed && state.correct),
    answered: Boolean(state && state.revealed),
    skipped: Boolean(state && !state.revealed),
    heartLost: 0,
    points: 0,
    heartProtected: true,
  };
}
