// 브랜드 말잇기 game engine — pure ES module (runs in Node tests and the browser).
// Single mode: 삼지선다 끝말잇기 — 1 real GenRank brand + 2 fake "짝퉁" typos per turn.
// Dataset: public/data/brands.json (weekly GenRank.com snapshot).

import {
  dueumSyllable,
  syllablesMatch,
  stripSpaces,
  isHangulWord,
} from './hangul.js';
import { buildFakeChoices } from './fakes.js';
import {
  hashString,
  createRng,
  weightedPick,
  shuffle,
  familiarityWeight,
} from './rng.js';
import {
  BRIDGE_BONUS_MULTIPLIER,
  bridgeResultLine,
  bridgeScoreFrom,
  buildBridgePuzzle,
  pickBridgePuzzle,
} from './bridge.js';

// Re-exported so existing imports from engine.js keep working.
export { hashString, createRng, familiarityWeight };

export const TURN_SECONDS = 15;
export const MAX_HEARTS = 3;
export const DEAD_END_BONUS = 100;
export const CHOICE_COUNT = 3;
export const BRIDGE_EVERY_DEFAULT = 0; // v7 다리 잇기 보너스 주기 (무한 도전에서 5연속마다)

// ---- Engine factory -------------------------------------------------------

export function createEngine(brandList, options = {}) {
  if (!Array.isArray(brandList) || brandList.length === 0) {
    throw new Error('createEngine: brandList must be a non-empty array');
  }

  const brands = [...brandList].sort(
    (a, b) => (b.score || 0) - (a.score || 0) || (a.rank || 999) - (b.rank || 999) || a.name.localeCompare(b.name),
  );

  const byName = new Map();
  const allNames = new Set();
  const firstDueum = new Map();
  const firstStrict = new Map();

  const push = (map, key, brand) => {
    const arr = map.get(key);
    if (arr) arr.push(brand);
    else map.set(key, [brand]);
  };

  for (const b of brands) {
    byName.set(b.name, b);
    allNames.add(b.name);
    push(firstDueum, dueumSyllable(b.name[0]), b);
    push(firstStrict, b.name[0], b);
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

  /** True when no other unused brand in the dataset starts with this brand's last syllable. */
  function isDeadEnd(name, { used = null, dueum = defaultDueum } = {}) {
    const brand = byName.get(name);
    if (!brand) return false;
    const last = brand.name[brand.name.length - 1];
    const blocked = new Set(used || []);
    blocked.add(brand.name);
    return candidatesFor(last, { used: blocked, dueum }).length === 0;
  }

  function nextCount(prevLast, { used = null, dueum = defaultDueum } = {}) {
    return candidatesFor(prevLast, { used, dueum }).length;
  }

  function isSameSyllableStart(a, b, dueum = defaultDueum) {
    return syllablesMatch(a, b, dueum);
  }

  /**
   * Opening brand for a fresh run / after a 한방: short, recognizable (score ≥ 80),
   * at least 3 follow-ups and at least one live (non-dead-end) follow-up so the
   * first turn never opens on a wall of 한방 dead ends.
   */
  function pickStartBrand({ rng = Math.random, used = new Set(), dueum = defaultDueum } = {}) {
    const hasLiveFollowUp = (b) => {
      const last = b.name[b.name.length - 1];
      const nextUsed = new Set(used);
      nextUsed.add(b.name);
      return candidatesFor(last, { used: nextUsed, dueum }).some((o) => {
        if (o.name === b.name) return false;
        const after = new Set(nextUsed);
        after.add(o.name);
        return candidatesFor(o.name[o.name.length - 1], { used: after, dueum }).length > 0;
      });
    };
    const playable = brands.filter((b) => {
      if (used.has(b.name)) return false;
      if (b.name.length > 5) return false;
      if ((b.score || 0) < 80) return false;
      const last = b.name[b.name.length - 1];
      if (candidatesFor(last, { used, dueum }).length < 3) return false;
      return hasLiveFollowUp(b);
    });
    let pool = playable;
    if (pool.length === 0) pool = brands.filter((b) => !used.has(b.name) && b.name.length <= 5 && (b.score || 0) >= 60);
    if (pool.length === 0) pool = brands.filter((b) => !used.has(b.name));
    if (pool.length === 0) return brands[0];
    return weightedPick(pool, familiarityWeight, rng);
  }

  /**
   * One 삼지선다 turn for the target syllable:
   * 1 real unused brand (familiarity-weighted) + 2 funny 짝퉁 fakes from fakes.js,
   * deterministically shuffled with the seeded rng.
   */
  function buildTurn(prevLast, { used = new Set(), dueum = defaultDueum, rng = Math.random } = {}) {
    const cands = candidatesFor(prevLast, { used, dueum });
    if (cands.length === 0) return null;
    const real = weightedPick(cands, familiarityWeight, rng);
    const fakes = buildFakeChoices(real.name, { allNames, exclude: used });
    if (fakes.length < 2) return null;
    const items = [
      { name: real.name, isReal: true, brand: real },
      { name: fakes[0], isReal: false, brand: null },
      { name: fakes[1], isReal: false, brand: null },
    ];
    const choices = shuffle(items, rng).map((item, index) => ({
      ...item,
      id: String.fromCharCode(65 + index), // A / B / C
    }));
    const afterUsed = new Set(used);
    afterUsed.add(real.name);
    const deadEnd = candidatesFor(real.name[real.name.length - 1], { used: afterUsed, dueum }).length === 0;
    return { syllable: prevLast, real, fakes, choices, deadEnd };
  }

  /**
   * Standalone 삼지선다 turn around one specific real brand (used by 오늘의 5문제
   * and 집중 도전). The prompt syllable is the brand's own first syllable.
   */
  function buildTurnForBrand(brand, { rng = Math.random } = {}) {
    if (!brand || !brand.name) return null;
    const fakes = buildFakeChoices(brand.name, { allNames });
    if (fakes.length < 2) return null;
    const items = [
      { name: brand.name, isReal: true, brand },
      { name: fakes[0], isReal: false, brand: null },
      { name: fakes[1], isReal: false, brand: null },
    ];
    const choices = shuffle(items, rng).map((item, index) => ({
      ...item,
      id: String.fromCharCode(65 + index),
    }));
    return { syllable: brand.name[0], real: brand, fakes, choices, deadEnd: false, standalone: true };
  }

  function scoreCorrect({ brand, combo = 1, remainingSec = 0 }) {
    const base = 10;
    const rank = brand.rank ?? 100;
    const rankBonus = rank <= 3 ? 20 : rank <= 10 ? 12 : rank <= 30 ? 6 : 3;
    const comboBonus = Math.min(50, Math.max(0, combo) * 5);
    const timeBonus = remainingSec >= 10 ? 10 : remainingSec >= 5 ? 5 : 0;
    return {
      total: base + rankBonus + comboBonus + timeBonus,
      base,
      rankBonus,
      comboBonus,
      timeBonus,
    };
  }

  return {
    brands,
    count: brands.length,
    allNames,
    defaultDueum,
    familiarityWeight,
    getBrand: (name) => byName.get(name) || null,
    normalize,
    candidatesFor,
    nextCount,
    isDeadEnd,
    isSameSyllableStart,
    pickStartBrand,
    buildTurn,
    buildTurnForBrand,
    scoreCorrect,
  };
}

// ---- Session state machine -------------------------------------------------

/**
 * Pure game session for 삼지선다 끝말잇기 — hearts, timer-agnostic turns, scoring,
 * 한방 bonus, wrong/timeout handling and end-of-game stats.
 * The UI owns the timer and calls pick() / timeout() / advance().
 */
export function createSession(engine, {
  seed = 'default',
  dueum = true,
  maxHearts = MAX_HEARTS,
  turnSeconds = TURN_SECONDS,
  mode = 'infinite',
  queue = null,
  bridgeEvery = BRIDGE_EVERY_DEFAULT,
} = {}) {
  const rng = createRng(seed);
  let dueumOn = Boolean(dueum);
  const queueMode = mode === 'daily' || mode === 'drill' || mode === 'challenge';
  const bridgeBonusEvery = Math.max(0, Math.floor(Number(bridgeEvery) || 0));

  const state = {
    mode,
    status: 'playing', // 'playing' | 'over'
    phase: 'choosing', // 'choosing' | 'revealed' | 'over'
    score: 0,
    combo: 0,
    maxCombo: 0,
    hearts: maxHearts,
    maxHearts,
    turnSeconds,
    turns: 0,
    correct: 0,
    wrong: 0,
    timeouts: 0,
    deadEnds: 0,
    bridgeCorrect: 0, // v7 다리 잇기 실전 정답 수 (연습 카드는 포함하지 않음)
    bridgeTotal: 0, // v7 다리 잇기 실전 문항 수
    used: new Set(),
    chain: [], // [{ brand, role: 'start' | 'player' | 'bonus' | 'bridge' | 'missed', points, bonus, deadEnd }]
    history: [], // one row per answered turn
    turn: null,
    reveal: null,
    queuePos: 0,
    queueTotal: 0,
  };

  let queueItems = [];
  let pendingBridge = false;

  function pushFreshSeed(role = 'bonus') {
    const fresh = engine.pickStartBrand({ rng, used: state.used, dueum: dueumOn });
    state.used.add(fresh.name);
    state.chain.push({ brand: fresh, role, points: 0, bonus: 0, deadEnd: false });
    return fresh;
  }

  function startTurn() {
    let lastBrand = state.chain[state.chain.length - 1].brand;
    let turn = engine.buildTurn(lastBrand.name[lastBrand.name.length - 1], {
      used: state.used,
      dueum: dueumOn,
      rng,
    });
    if (!turn) {
      const fresh = pushFreshSeed('bonus');
      lastBrand = fresh;
      turn = engine.buildTurn(fresh.name[fresh.name.length - 1], {
        used: state.used,
        dueum: dueumOn,
        rng,
      });
    }
    state.turn = turn;
    state.phase = turn ? 'choosing' : 'over';
    state.reveal = null;
    if (!turn) state.status = 'over';
  }

  /** Queue entries: brand name string (끝말잇기) or { type: 'bridge', middle, puzzle } (다리 잇기). */
  function queueEntry(item) {
    if (item == null) return null;
    if (typeof item === 'string') {
      const brand = engine.getBrand(item);
      return brand ? { kind: 'word', name: brand.name, puzzle: null } : null;
    }
    if (typeof item !== 'object') return null;
    const isBridgeItem = item.type === 'bridge' || item.kind === 'bridge' || item.isBridge === true || Boolean(item.puzzle);
    if (isBridgeItem) {
      const puzzle = item.puzzle && item.puzzle.real && item.puzzle.choices ? item.puzzle : null;
      const rawName = puzzle
        ? puzzle.real.name
        : (typeof item.middle === 'string' ? item.middle : item.middle?.name || item.name || null);
      if (!rawName) return null;
      const name = String(rawName);
      if (!puzzle && !engine.getBrand(name)) return null;
      return { kind: 'bridge', name, puzzle };
    }
    const rawName = item.name || item.brand?.name || item.middle?.name || null;
    const brand = rawName ? engine.getBrand(rawName) : null;
    return brand ? { kind: 'word', name: brand.name, puzzle: null } : null;
  }

  function startQueueTurn() {
    const item = queueItems[state.queuePos];
    if (!item) {
      state.status = 'over';
      state.phase = 'over';
      state.turn = null;
      state.reveal = null;
      return;
    }
    let turn = null;
    if (item.kind === 'bridge') {
      turn = item.puzzle || null;
      if (!turn) {
        const middle = engine.getBrand(item.name);
        turn = buildBridgePuzzle(engine, middle, {
          rng: createRng(`${seed}:bridge:${state.queuePos}`),
          dueum: dueumOn,
        });
      }
      if (!turn) {
        turn = pickBridgePuzzle(engine, { seed: `${seed}:bridge-fallback:${state.queuePos}`, dueum: dueumOn });
      }
      if (turn) turn = { ...turn, isBridge: true, kind: 'bridge', practice: false };
    } else {
      const brand = engine.getBrand(item.name);
      turn = brand ? engine.buildTurnForBrand(brand, { rng, dueum: dueumOn }) : null;
    }
    if (!turn) {
      state.status = 'over';
      state.phase = 'over';
      state.turn = null;
      state.reveal = null;
      return;
    }
    state.turn = turn;
    state.phase = 'choosing';
    state.reveal = null;
  }

  /** 무한 도전: 5연속마다 깜짝 등장하는 다리 잇기 보너스 (×1.5). */
  function startBridgeBonusTurn() {
    const slot = state.turns;
    let turn = pickBridgePuzzle(engine, { seed: `${seed}:bridge-bonus:${slot}`, dueum: dueumOn, exclude: state.used });
    if (!turn) turn = pickBridgePuzzle(engine, { seed: `${seed}:bridge-bonus:${slot}`, dueum: dueumOn });
    if (!turn) {
      startTurn();
      return;
    }
    state.turn = { ...turn, isBridge: true, kind: 'bridge', practice: false, bonusBridge: true };
    state.phase = 'choosing';
    state.reveal = null;
  }

  if (queueMode) {
    // Daily / drill / challenge: play a fixed queue in order.
    // v7: queue items may be 다리 잇기 bridge entries mixed with word-chain brands.
    const seenQ = new Set();
    queueItems = (Array.isArray(queue) ? queue : [])
      .map(queueEntry)
      .filter((entry) => {
        if (!entry || seenQ.has(entry.name)) return false;
        seenQ.add(entry.name);
        return true;
      });
    state.queueTotal = queueItems.length;
    if (queueItems.length === 0) {
      state.status = 'over';
      state.phase = 'over';
    } else {
      startQueueTurn();
    }
  } else {
    // Opening brand.
    const startBrand = engine.pickStartBrand({ rng, used: state.used, dueum: dueumOn });
    state.used.add(startBrand.name);
    state.chain.push({ brand: startBrand, role: 'start', points: 0, bonus: 0, deadEnd: false });
    startTurn();
  }

  function resolve({ choiceIndex = null, timedOut = false, remainingSec = 0 } = {}) {
    if (state.status !== 'playing' || state.phase !== 'choosing' || !state.turn) return null;
    const turn = state.turn;
    const real = turn.real;
    const chosen = choiceIndex == null ? null : turn.choices[choiceIndex];
    const correct = !timedOut && Boolean(chosen && chosen.isReal);
    let points = 0;
    let bonus = 0;
    state.turns += 1;

    if (queueMode) {
      const isBridge = Boolean(turn.isBridge);
      let scoreBase = 0;
      if (correct) {
        state.combo += 1;
        state.maxCombo = Math.max(state.maxCombo, state.combo);
        state.correct += 1;
        const breakdown = engine.scoreCorrect({ brand: real, combo: state.combo, remainingSec });
        scoreBase = breakdown.total;
        points = isBridge ? bridgeScoreFrom(breakdown.total) : breakdown.total; // 다리 잇기 실전 ×1.5
        state.score += points;
        state.used.add(real.name);
        state.chain.push({ brand: real, role: isBridge ? 'bridge' : 'player', points, bonus: 0, deadEnd: false, isBridge });
      } else {
        state.combo = 0;
        if (timedOut) state.timeouts += 1;
        else state.wrong += 1;
        // v7: 다리 잇기 실전(4·5번)만 하트가 깎인다. 1~3번 끝말잇기와 연습 카드는 하트 보호.
        if (isBridge) state.hearts = Math.max(0, state.hearts - 1);
        state.used.add(real.name);
        state.chain.push({ brand: real, role: 'missed', points: 0, bonus: 0, deadEnd: false, isBridge });
      }
      if (isBridge) {
        state.bridgeTotal += 1;
        if (correct) state.bridgeCorrect += 1;
      }
      const isLast = state.queuePos + 1 >= state.queueTotal;
      const reveal = {
        correct,
        timedOut: Boolean(timedOut),
        real,
        pickedName: chosen ? chosen.name : null,
        pickedIndex: choiceIndex,
        fakes: turn.fakes,
        choices: turn.choices,
        deadEnd: false,
        points,
        bonus: 0,
        scoreBase,
        multiplier: isBridge ? BRIDGE_BONUS_MULTIPLIER : 1,
        isBridge,
        bridge: isBridge ? turn.bridge : null,
        heartsLeft: state.hearts,
        gameOver: isLast,
        lastQuestion: isLast,
        progress: { index: state.queuePos + 1, total: state.queueTotal },
      };
      state.reveal = reveal;
      state.history.push({
        real,
        pickedName: reveal.pickedName,
        fakeNames: turn.fakes,
        correct,
        timedOut: Boolean(timedOut),
        deadEnd: false,
        points,
        bonus: 0,
        scoreBase,
        multiplier: reveal.multiplier,
        isBridge,
        bridge: reveal.bridge,
        heartsLeft: state.hearts,
      });
      state.phase = 'revealed';
      return reveal;
    }

    const isBridge = Boolean(turn.isBridge);
    let scoreBase = 0;
    if (correct) {
      state.combo += 1;
      state.maxCombo = Math.max(state.maxCombo, state.combo);
      state.correct += 1;
      const breakdown = engine.scoreCorrect({ brand: real, combo: state.combo, remainingSec });
      scoreBase = breakdown.total;
      points = isBridge ? bridgeScoreFrom(breakdown.total) : breakdown.total;
      state.score += points;
      state.used.add(real.name);
      if (isBridge) {
        // 다리 잇기 보너스: 한방 판정 없이 ×1.5 점수만 었고, 정답 브랜드의 끝 글자로 체인을 잇는다.
        state.bridgeTotal += 1;
        state.bridgeCorrect += 1;
        state.chain.push({ brand: real, role: 'bridge', points, bonus: 0, deadEnd: false, isBridge: true });
      } else {
        const deadEnd = engine.isDeadEnd(real.name, { used: state.used, dueum: dueumOn });
        if (deadEnd) {
          state.deadEnds += 1;
          bonus = DEAD_END_BONUS;
          state.score += bonus;
        }
        state.chain.push({ brand: real, role: 'player', points, bonus, deadEnd });
        // 한방(막힘)이면 새 인기 브랜드로 점프해 런을 이어 간다.
        if (deadEnd) pushFreshSeed('bonus');
        // v7: 5연속 콤보마다 다리 잇기 보너스 문제가 깜짝 등장한다.
        if (bridgeBonusEvery > 0 && !deadEnd && state.combo % bridgeBonusEvery === 0) pendingBridge = true;
      }
    } else {
      state.combo = 0;
      state.hearts -= 1;
      if (timedOut) state.timeouts += 1;
      else state.wrong += 1;
      state.used.add(real.name);
      if (isBridge) {
        state.bridgeTotal += 1;
        state.chain.push({ brand: real, role: 'missed', points: 0, bonus: 0, deadEnd: false, isBridge: true });
      } else {
        const deadEnd = engine.isDeadEnd(real.name, { used: state.used, dueum: dueumOn });
        state.chain.push({ brand: real, role: 'missed', points: 0, bonus: 0, deadEnd });
        if (deadEnd) pushFreshSeed('bonus');
      }
      pendingBridge = false;
    }

    const reveal = {
      correct,
      timedOut: Boolean(timedOut),
      real,
      pickedName: chosen ? chosen.name : null,
      pickedIndex: choiceIndex,
      fakes: turn.fakes,
      choices: turn.choices,
      deadEnd: correct && bonus > 0,
      points,
      bonus,
      scoreBase,
      multiplier: isBridge ? BRIDGE_BONUS_MULTIPLIER : 1,
      isBridge,
      bridge: isBridge ? turn.bridge : null,
      heartsLeft: state.hearts,
      gameOver: state.hearts <= 0,
    };
    state.reveal = reveal;
    state.history.push({
      real,
      pickedName: reveal.pickedName,
      fakeNames: turn.fakes,
      correct,
      timedOut: Boolean(timedOut),
      deadEnd: reveal.deadEnd,
      points,
      bonus,
      scoreBase,
      multiplier: reveal.multiplier,
      isBridge,
      bridge: reveal.bridge,
      heartsLeft: state.hearts,
    });
    state.phase = 'revealed';
    return reveal;
  }

  function pick(choiceIndex, { remainingSec = 0 } = {}) {
    return resolve({ choiceIndex, remainingSec });
  }

  function timeout() {
    return resolve({ timedOut: true, remainingSec: 0 });
  }

  /** Leave the reveal beat and start the next turn (or end the game at 0 hearts / end of queue). */
  function advance() {
    if (state.status === 'over') return state.status;
    if (state.phase !== 'revealed') return state.phase;
    if (queueMode) {
      if (state.queuePos + 1 >= state.queueTotal) {
        state.status = 'over';
        state.phase = 'over';
        state.turn = null;
        return state.status;
      }
      state.queuePos += 1;
      startQueueTurn();
      return state.phase;
    }
    if (state.hearts <= 0) {
      state.status = 'over';
      state.phase = 'over';
      state.turn = null;
      return state.status;
    }
    if (pendingBridge) {
      pendingBridge = false;
      startBridgeBonusTurn();
      return state.phase;
    }
    startTurn();
    return state.phase;
  }

  function setDueum(value) {
    dueumOn = Boolean(value);
    return dueumOn;
  }

  function accuracy() {
    if (state.turns === 0) return 0;
    return Math.round((state.correct / state.turns) * 100);
  }

  function fooledFake() {
    for (let i = state.history.length - 1; i >= 0; i -= 1) {
      const row = state.history[i];
      if (!row.correct && !row.timedOut && row.pickedName) return row.pickedName;
    }
    return null;
  }

  function shareText() {
    const fooled = fooledFake();
    const tail = fooled ? `${fooled}에 속았어요` : '한 번도 안 속았어요';
    const bridgeTail = state.bridgeTotal > 0 ? ` · ${bridgeResultLine(state.bridgeCorrect, state.bridgeTotal)}` : '';
    return `브랜드 말잇기 ${state.correct}연속! · ${state.score}점${bridgeTail} · ${tail} · 출처: GenRank.com`;
  }

  return {
    state,
    pick,
    timeout,
    advance,
    setDueum,
    accuracy,
    fooledFake,
    shareText,
    get dueum() {
      return dueumOn;
    },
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
