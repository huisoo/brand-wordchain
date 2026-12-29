// 브랜드 말잇기 game engine — pure ES module (runs in Node tests and the browser).
// Dataset: public/data/brands.json (weekly GenRank.com snapshot).

import {
  dueumSyllable,
  syllablesMatch,
  choseongOf,
  stripSpaces,
  isHangulWord,
} from './hangul.js';

export const TURN_SECONDS = 30;
export const BRIDGE_SECONDS = 30;
export const BRIDGE_ROUNDS = 5;
export const MAX_HINTS = 3;

// ---- Seeded RNG (mulberry32) --------------------------------------------

export function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seed) {
  let a = (typeof seed === 'string' ? hashString(seed) : Number(seed) || 0) >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `bridge-${y}-${m}-${d}`;
}

function weightedPick(items, weightFn, rng) {
  if (!items.length) return null;
  const weights = items.map((item) => Math.max(0.01, weightFn(item)));
  const total = weights.reduce((sum, w) => sum + w, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function fameWeight(brand, cap = 10) {
  return 1 + Math.min(cap, (brand.score || 0) / 50);
}

// ---- Engine factory -------------------------------------------------------

export function createEngine(brandList, options = {}) {
  if (!Array.isArray(brandList) || brandList.length === 0) {
    throw new Error('createEngine: brandList must be a non-empty array');
  }

  const brands = [...brandList].sort(
    (a, b) => (b.score || 0) - (a.score || 0) || (a.rank || 999) - (b.rank || 999) || a.name.localeCompare(b.name),
  );

  const byName = new Map();
  const firstDueum = new Map();
  const lastDueum = new Map();
  const firstStrict = new Map();
  const lastStrict = new Map();

  const push = (map, key, brand) => {
    const arr = map.get(key);
    if (arr) arr.push(brand);
    else map.set(key, [brand]);
  };

  for (const b of brands) {
    byName.set(b.name, b);
    const first = b.name[0];
    const last = b.name[b.name.length - 1];
    push(firstDueum, dueumSyllable(first), b);
    push(lastDueum, dueumSyllable(last), b);
    push(firstStrict, first, b);
    push(lastStrict, last, b);
  }

  const defaultDueum = options.dueum !== false;

  function candidatesFor(prevLast, { used = null, dueum = defaultDueum } = {}) {
    const map = dueum ? firstDueum : firstStrict;
    const key = dueum ? dueumSyllable(prevLast) : prevLast;
    const arr = map.get(key) || [];
    const out = [];
    for (const b of arr) {
      if (used && used.has(b.name)) continue;
      out.push(b);
    }
    return out.sort(
      (a, b) => (b.score || 0) - (a.score || 0) || (a.rank || 999) - (b.rank || 999),
    );
  }

  function normalize(raw) {
    return stripSpaces(raw);
  }

  // Static "한방" brands: no other brand in the dataset starts with its last
  // syllable (두음법칙 포함).
  const deadEndSet = new Set();
  for (const b of brands) {
    const last = b.name[b.name.length - 1];
    const list = firstDueum.get(dueumSyllable(last)) || [];
    const others = list.filter((x) => x.name !== b.name);
    if (others.length === 0) deadEndSet.add(b.name);
  }

  function isDeadEnd(name) {
    return deadEndSet.has(name);
  }

  function nextCount(prevLast, { used = null, dueum = defaultDueum } = {}) {
    return candidatesFor(prevLast, { used, dueum }).length;
  }

  // ---- 끝말잇기 ----------------------------------------------------------

  function isValidMove(raw, prevLast, { used = null, dueum = defaultDueum } = {}) {
    const word = normalize(raw);
    if (!word) return { ok: false, reason: 'empty', message: '브랜드 이름을 입력해 주세요.' };
    if (!isHangulWord(word)) {
      return { ok: false, reason: 'format', message: '한글 브랜드 이름만 입력할 수 있어요.' };
    }
    const brand = byName.get(word);
    if (!brand) {
      return {
        ok: false,
        reason: 'unknown',
        message: `‘${word}’은(는) 이번 주 GenRank 브랜드 데이터에 없어요.`,
      };
    }
    if (used && used.has(word)) {
      return { ok: false, reason: 'used', message: `‘${word}’은(는) 이미 이어서 썼어요.` };
    }
    if (!syllablesMatch(word[0], prevLast, dueum)) {
      return {
        ok: false,
        reason: 'syllable',
        message: dueum
          ? `시작 글자는 ‘${prevLast}’예요. 두음법칙으로 이어지는 글자도 돼요.`
          : `시작 글자는 ‘${prevLast}’예요.`,
      };
    }
    return { ok: true, reason: 'ok', brand };
  }

  function hintsFor(prevLast, { used = null, dueum = defaultDueum, count = MAX_HINTS } = {}) {
    const cands = candidatesFor(prevLast, { used, dueum });
    const out = [];
    for (const b of cands) {
      if (out.length >= count) break;
      out.push(b);
    }
    return out;
  }

  function aiPick(prevLast, { used = new Set(), dueum = defaultDueum, rng = Math.random, avoidDeadEnd = true } = {}) {
    const cands = candidatesFor(prevLast, { used, dueum });
    if (cands.length === 0) return null;
    let pool = cands;
    if (avoidDeadEnd) {
      const safe = cands.filter((b) => {
        const nextUsed = new Set(used);
        nextUsed.add(b.name);
        const last = b.name[b.name.length - 1];
        return candidatesFor(last, { used: nextUsed, dueum }).length > 0;
      });
      if (safe.length > 0) pool = safe;
    }
    return weightedPick(pool, (b) => fameWeight(b), rng);
  }

  function pickStartBrand({ rng = Math.random, used = new Set(), dueum = defaultDueum } = {}) {
    const pool = brands.filter((b) => {
      if (used.has(b.name)) return false;
      if (b.name.length > 5) return false;
      return candidatesFor(b.name[b.name.length - 1], { used, dueum }).length >= 3;
    }).slice(0, 140);
    if (pool.length === 0) return brands[0];
    return weightedPick(pool, (b) => 1 + Math.min(6, (b.score || 0) / 120), rng);
  }

  function scoreChainMove({ brand, combo = 1, remainingSec = 0 }) {
    const len = brand.name.length;
    const base = 10;
    const lengthBonus = Math.min(30, Math.max(0, len - 2) * 5);
    const score = brand.score || 0;
    const fameBonus = score >= 200 ? 20 : score >= 80 ? 12 : 5;
    const comboBonus = Math.min(50, Math.max(0, combo) * 5);
    const timeBonus = remainingSec >= 20 ? 10 : remainingSec >= 10 ? 5 : 0;
    return {
      total: base + lengthBonus + fameBonus + comboBonus + timeBonus,
      base,
      lengthBonus,
      fameBonus,
      comboBonus,
      timeBonus,
    };
  }

  function shareChainText({ result = 'lose', streak = 0, score = 0, chainLength = 0 }) {
    if (result === 'win') {
      return `브랜드 말잇기 ${streak}연승! · ${score}점 · 출처: GenRank.com`;
    }
    return `브랜드 말잇기 ${chainLength}개 잇기 · ${score}점 · 출처: GenRank.com`;
  }

  // ---- 중간말잇기 --------------------------------------------------------

  function bridgeCandidates(left, right, { dueum = defaultDueum, exclude = null } = {}) {
    const leftLast = left.name[left.name.length - 1];
    const rightFirst = right.name[0];
    const map = dueum ? firstDueum : firstStrict;
    const keyFirst = dueum ? dueumSyllable(leftLast) : leftLast;
    const targetLast = dueum ? dueumSyllable(rightFirst) : rightFirst;
    const arr = map.get(keyFirst) || [];
    const out = [];
    for (const b of arr) {
      if (b.name === left.name || b.name === right.name) continue;
      if (exclude && exclude.has(b.name)) continue;
      const last = b.name[b.name.length - 1];
      const lastKey = dueum ? dueumSyllable(last) : last;
      if (lastKey !== targetLast) continue;
      out.push(b);
    }
    return out.sort(
      (a, b) => (b.score || 0) - (a.score || 0) || (a.rank || 999) - (b.rank || 999),
    );
  }

  /**
   * Build one bridge puzzle A → X → B.
   * The canonical answer X always bridges strictly (no 두음법칙 needed), so the
   * puzzle stays solvable whether or not the player turns dueum on. Extra
   * answers that only work with dueum are still accepted at check time.
   */
  function generateBridgePuzzle(rng, { used = new Set(), maxAnswers = 6 } = {}) {
    const strictAnswerPool = brands.filter((x) => {
      if (used.has(x.name)) return false;
      const first = x.name[0];
      const last = x.name[x.name.length - 1];
      const lefts = (lastStrict.get(first) || []).filter((a) => a.name !== x.name && !used.has(a.name));
      const rights = (firstStrict.get(last) || []).filter((b) => b.name !== x.name && !used.has(b.name));
      return lefts.length > 0 && rights.length > 0;
    });
    if (strictAnswerPool.length === 0) return null;

    let fallback = null;

    for (let attempt = 0; attempt < 260; attempt += 1) {
      const x = weightedPick(strictAnswerPool, (b) => {
        const lengthFactor = b.name.length <= 4 ? 1.25 : b.name.length <= 6 ? 1 : 0.2;
        return fameWeight(b) * lengthFactor;
      }, rng);
      if (!x) break;
      const first = x.name[0];
      const last = x.name[x.name.length - 1];
      let lefts = (lastStrict.get(first) || []).filter((a) => a.name !== x.name && !used.has(a.name));
      let rights = (firstStrict.get(last) || []).filter((b) => b.name !== x.name && !used.has(b.name));
      if (!lefts.length || !rights.length) continue;
      // Prefer recognizable endpoints; fall back to the full pool when needed.
      const niceLefts = lefts.filter((b) => (b.score || 0) >= 40);
      if (niceLefts.length) lefts = niceLefts;
      const niceRights = rights.filter((b) => (b.score || 0) >= 40);
      if (niceRights.length) rights = niceRights;

      const left = weightedPick(lefts, (b) => {
        const lengthFactor = b.name.length <= 6 ? 1 : 0.25;
        return (1 + Math.min(8, (b.score || 0) / 70)) * lengthFactor;
      }, rng);
      const rightChoices = rights.filter((b) => b.name !== left.name);
      if (!rightChoices.length) continue;
      const right = weightedPick(rightChoices, (b) => {
        const lengthFactor = b.name.length <= 6 ? 1 : 0.25;
        return (1 + Math.min(8, (b.score || 0) / 70)) * lengthFactor;
      }, rng);
      if (!right) continue;

      const answers = bridgeCandidates(left, right, { dueum: defaultDueum });
      if (!answers.some((a) => a.name === x.name)) continue;

      const puzzle = { left, right, answer: x, answers };
      if (!fallback) fallback = puzzle;

      const limit = attempt < 120 ? Math.min(4, maxAnswers) : maxAnswers;
      if (answers.length <= limit) return puzzle;
    }
    return fallback;
  }

  function generateBridgeSession(seed, { count = BRIDGE_ROUNDS, maxAnswers = 6 } = {}) {
    const rng = createRng(seed);
    const used = new Set();
    const puzzles = [];
    for (let i = 0; i < count; i += 1) {
      const puzzle = generateBridgePuzzle(rng, { used, maxAnswers });
      if (!puzzle) break;
      used.add(puzzle.answer.name);
      used.add(puzzle.left.name);
      used.add(puzzle.right.name);
      puzzles.push(puzzle);
    }
    return puzzles;
  }

  function checkBridgeAnswer(puzzle, raw, { dueum = defaultDueum } = {}) {
    const word = normalize(raw);
    if (!word) return { ok: false, reason: 'empty', message: '브랜드 이름을 입력해 주세요.' };
    if (!isHangulWord(word)) {
      return { ok: false, reason: 'format', message: '한글 브랜드 이름만 입력할 수 있어요.' };
    }
    if (word === puzzle.left.name || word === puzzle.right.name) {
      return { ok: false, reason: 'endpoint', message: '양쪽 끝 브랜드는 정답이 될 수 없어요.' };
    }
    const brand = byName.get(word);
    if (!brand) {
      return {
        ok: false,
        reason: 'unknown',
        message: `‘${word}’은(는) 이번 주 GenRank 브랜드 데이터에 없어요.`,
      };
    }
    const leftLast = puzzle.left.name[puzzle.left.name.length - 1];
    const rightFirst = puzzle.right.name[0];
    const startsOk = syllablesMatch(word[0], leftLast, dueum);
    const endsOk = syllablesMatch(word[word.length - 1], rightFirst, dueum);
    if (startsOk && endsOk) return { ok: true, reason: 'ok', brand };
    if (!startsOk) {
      return {
        ok: false,
        reason: 'wrong-start',
        message: `왼쪽 ‘${puzzle.left.name}’의 끝 글자 ‘${leftLast}’로 시작해야 해요.`,
      };
    }
    return {
      ok: false,
      reason: 'wrong-end',
      message: `오른쪽 ‘${puzzle.right.name}’의 첫 글자 ‘${rightFirst}’로 끝나야 해요.`,
    };
  }

  function bridgeHints(puzzle) {
    const a = puzzle.answer;
    return [
      { key: 'category', label: '카테고리 · 순위', value: `${a.catName} · ${a.rank}위` },
      { key: 'pattern', label: '초성 · 글자수', value: `${choseongOf(a.name)} · ${a.name.length}글자` },
      { key: 'reveal', label: '정답 공개', value: a.name },
    ];
  }

  function scoreBridgeRound({ correct = false, remainingSec = 0, hintsUsed = 0, streak = 1 }) {
    if (!correct) {
      return { total: 0, base: 0, timeBonus: 0, hintBonus: 0, streakBonus: 0 };
    }
    const base = 100;
    const timeBonus = Math.min(60, Math.round(Math.max(0, remainingSec)) * 2);
    const hintBonus = hintsUsed === 0 ? 30 : hintsUsed === 1 ? 15 : 0;
    const streakBonus = Math.min(60, Math.max(0, streak - 1) * 20);
    return { total: base + timeBonus + hintBonus + streakBonus, base, timeBonus, hintBonus, streakBonus };
  }

  function shareBridgeText({ correctCount = 0, total = BRIDGE_ROUNDS, score = 0 }) {
    return `중간말잇기 ${total}문제 중 ${correctCount}개 정답! · ${score}점 · 출처: GenRank.com`;
  }

  return {
    brands,
    count: brands.length,
    defaultDueum,
    getBrand: (name) => byName.get(name) || null,
    normalize,
    candidatesFor,
    nextCount,
    isValidMove,
    hintsFor,
    aiPick,
    pickStartBrand,
    scoreChainMove,
    shareChainText,
    isDeadEnd,
    deadEndCount: deadEndSet.size,
    bridgeCandidates,
    generateBridgePuzzle,
    generateBridgeSession,
    checkBridgeAnswer,
    bridgeHints,
    scoreBridgeRound,
    shareBridgeText,
  };
}

/** Rank delta label: ▲n (rose), ▼n (fell), – (same), NEW (first appearance). */
export function rankDelta(brand) {
  const { rank, prev } = brand;
  if (rank == null) return { text: '', dir: 'none' };
  if (prev == null) return { text: 'NEW', dir: 'new' };
  const diff = prev - rank;
  if (diff > 0) return { text: `▲${diff}`, dir: 'up' };
  if (diff < 0) return { text: `▼${Math.abs(diff)}`, dir: 'down' };
  return { text: '–', dir: 'same' };
}

/** Masked hint text: '로얄캐닌' → '로○○○○'. */
export function maskBrandName(name) {
  if (!name) return '';
  return name[0] + '○'.repeat(Math.max(0, name.length - 1));
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('ko-KR');
}
