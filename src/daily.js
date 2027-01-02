// 오늘의 5문제 — KST date-seeded daily sprint, streak & countdown helpers (pure ES module).
// Runs in Node tests and the browser. All dates are computed from the KST (UTC+9) calendar.

import { createRng } from './engine.js';
import {
  DAILY_BRIDGE_COUNT,
  DAILY_WORD_COUNT,
  bridgeResultLine,
  pickSeededBridgePuzzles,
} from './bridge.js';

export const DAILY_COUNT = 5;
export const DAILY_STORAGE_KEY = 'bw:daily';
export const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** KST calendar date key, e.g. '2026-12-30'. */
export function kstDateKey(now = Date.now()) {
  return new Date(Number(now) + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Previous calendar day for a YYYY-MM-DD key (streak continuation check). */
export function previousDateKey(dateKey) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  if (!y || !m || !d) return null;
  const t = Date.UTC(y, m - 1, d) - 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Milliseconds until the next KST midnight (when the next 5 questions unlock). */
export function msUntilNextKstMidnight(now = Date.now()) {
  const shifted = Number(now) + KST_OFFSET_MS;
  const day = Math.floor(shifted / 86400000);
  return Math.max(0, (day + 1) * 86400000 - shifted);
}

/** HH:MM:SS countdown text. */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.floor(Number(ms || 0) / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

/** Deterministic seed for the daily challenge of a KST date. */
export function dailySeed(dateKey) {
  return `daily:${dateKey}`;
}

/**
 * Deterministic familiarity-weighted sample of `count` brands from a seed string.
 * Same seed + same dataset → always the same brands in the same order.
 * Shared by 오늘의 5문제 (daily:YYYY-MM-DD) and 친구 도전장 (challenge:<seed>).
 */
export function pickBrandsBySeed(engine, seed, count = DAILY_COUNT) {
  const rng = createRng(seed);
  const brands = engine.brands;
  const shortPool = brands.filter((b) => b.name.length <= 5 && (b.score || 0) >= 80);
  const midPool = brands.filter((b) => b.name.length <= 6 && (b.score || 0) >= 40);
  const source = shortPool.length >= count ? shortPool : midPool.length >= count ? midPool : brands;

  const picked = [];
  const used = new Set();
  while (picked.length < count && picked.length < source.length) {
    const weights = [];
    let total = 0;
    for (const b of source) {
      if (used.has(b.name)) {
        weights.push(0);
        continue;
      }
      const w = Math.max(0.01, engine.familiarityWeight(b));
      weights.push(w);
      total += w;
    }
    let r = rng() * total;
    let chosen = null;
    for (let i = 0; i < source.length; i += 1) {
      if (weights[i] <= 0) continue;
      r -= weights[i];
      if (r <= 0) {
        chosen = source[i];
        break;
      }
    }
    if (!chosen) chosen = source.find((b) => !used.has(b.name));
    if (!chosen) break;
    used.add(chosen.name);
    picked.push(chosen);
  }
  return picked;
}

/**
 * Deterministic 5 brands for a KST date: familiarity-weighted sample without
 * replacement from recognizable short brands. Same dateKey + same dataset →
 * always the same 5 brands in the same order.
 */
export function pickDailyBrands(engine, dateKey, count = DAILY_COUNT) {
  return pickBrandsBySeed(engine, dailySeed(dateKey), count);
}

export function createEmptyDailyRecord() {
  return { lastDate: null, streak: 0, best: 0, lastResult: null };
}

/** Tolerant parser: corrupt or missing localStorage data falls back to an empty record. */
export function parseDailyRecord(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return createEmptyDailyRecord();
    const lastDate = typeof obj.lastDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.lastDate) ? obj.lastDate : null;
    const streak = Number.isFinite(Number(obj.streak)) && Number(obj.streak) > 0 ? Math.floor(Number(obj.streak)) : 0;
    const best = Number.isFinite(Number(obj.best)) && Number(obj.best) > 0 ? Math.floor(Number(obj.best)) : 0;
    let lastResult = null;
    const lr = obj.lastResult;
    if (lr && typeof lr === 'object' && typeof lr.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(lr.date)) {
      lastResult = {
        date: lr.date,
        correct: Math.max(0, Math.floor(Number(lr.correct) || 0)),
        total: Math.max(1, Math.floor(Number(lr.total) || DAILY_COUNT)),
        score: Math.max(0, Math.floor(Number(lr.score) || 0)),
        pattern: typeof lr.pattern === 'string' ? [...lr.pattern].slice(0, 12).join('') : '',
        bridgeCorrect: Math.max(0, Math.floor(Number(lr.bridgeCorrect) || 0)),
        bridgeTotal: Math.max(0, Math.floor(Number(lr.bridgeTotal) || 0)),
      };
    }
    return { lastDate, streak, best, lastResult };
  } catch {
    return createEmptyDailyRecord();
  }
}

/** 🟩 for a correct answer, 🟥 for a wrong answer or timeout. */
export function dailyEmojiPattern(history) {
  return (Array.isArray(history) ? history : []).map((row) => (row && row.correct ? '🟩' : '🟥')).join('');
}

export function isDailyDone(record, dateKey) {
  return Boolean(record && record.lastDate === dateKey && record.lastResult && record.lastResult.date === dateKey);
}

/**
 * Apply a completed daily run to the stored record.
 * - First completion today: streak +1 if yesterday was completed, else resets to 1.
 * - Replaying today: keeps the first result & streak, only raises `best` if needed.
 */
export function applyDailyResult(record, dateKey, result) {
  const base = parseDailyRecord(record);
  const score = Math.max(0, Math.floor(Number(result?.score) || 0));
  if (base.lastDate === dateKey) {
    return { ...base, best: Math.max(base.best, score) };
  }
  const correct = Math.max(0, Math.floor(Number(result?.correct) || 0));
  const total = Math.max(1, Math.floor(Number(result?.total) || DAILY_COUNT));
  const streak = base.lastDate && base.lastDate === previousDateKey(dateKey) ? base.streak + 1 : 1;
  return {
    lastDate: dateKey,
    streak,
    best: Math.max(base.best, score),
    lastResult: {
      date: dateKey,
      correct,
      total,
      score,
      pattern: typeof result?.pattern === 'string' ? result.pattern : '',
      bridgeCorrect: Math.max(0, Math.floor(Number(result?.bridgeCorrect) || 0)),
      bridgeTotal: Math.max(0, Math.floor(Number(result?.bridgeTotal) || 0)),
    },
  };
}

/**
 * Streak that is still alive on `dateKey`: the stored streak counts only when the last
 * completion was today or yesterday (KST). A gap of 2+ days resets the visible streak to 0.
 */
export function effectiveStreak(record, dateKey = kstDateKey()) {
  if (!record || !record.lastDate || !(record.streak > 0)) return 0;
  if (record.lastDate === dateKey) return record.streak;
  if (record.lastDate === previousDateKey(dateKey)) return record.streak;
  return 0;
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];

/** '2026-12-31' → { month: 12, day: 31, weekday: '목', label: '12월 31일 목요일' }. */
export function kstDateLabel(dateKey) {
  const [y, m, d] = String(dateKey || '').split('-').map(Number);
  if (!y || !m || !d) return { label: '', short: '' };
  const dt = new Date(Date.UTC(y, m - 1, d));
  const wd = WEEKDAYS_KO[dt.getUTCDay()] || '';
  return {
    year: y,
    month: m,
    day: d,
    weekday: wd,
    short: `${m}/${d}`,
    label: `${m}월 ${d}일 ${wd}요일`,
  };
}

/** Deterministic seed for the day's theme (category + recommended brand). */
export function dailyThemeSeed(dateKey) {
  return `theme:${dateKey}`;
}

/**
 * 오늘의 테마 — a deterministic daily category + one recognizable brand from it.
 * Same dateKey + same dataset → always the same theme; the next day picks a new one.
 * Enough categories exist that consecutive days almost always differ.
 */
export function pickDailyTheme(engine, dateKey = kstDateKey()) {
  const byCat = new Map();
  for (const b of engine.brands) {
    const key = b.catName || '기타';
    const arr = byCat.get(key);
    if (arr) arr.push(b);
    else byCat.set(key, [b]);
  }
  const pool = [...byCat.entries()]
    .filter(([, arr]) => arr.length >= 8)
    .sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])))
    .slice(0, 16);
  if (pool.length === 0) return null;
  const rng = createRng(dailyThemeSeed(dateKey));
  const [catName, catBrands] = pool[Math.floor(rng() * pool.length) % pool.length];
  const ranked = catBrands
    .slice()
    .sort((a, b) => (b.score || 0) - (a.score || 0) || (a.rank || 999) - (b.rank || 999) || a.name.localeCompare(b.name));
  const top = ranked.slice(0, Math.min(5, ranked.length));
  const brand = top[Math.floor(rng() * top.length) % top.length];
  const date = kstDateLabel(dateKey);
  return {
    dateKey,
    dateLabel: date.label,
    dateShort: date.short,
    category: catName,
    categoryCount: catBrands.length,
    brand,
    seed: dailyThemeSeed(dateKey),
  };
}

export function dailyShareText(dateKey, result, streak) {
  const bridgeTotal = Math.max(0, Math.floor(Number(result?.bridgeTotal) || 0));
  const bridgeLine = bridgeTotal > 0 ? bridgeResultLine(result?.bridgeCorrect, bridgeTotal) : '';
  const lines = [
    `브랜드 말잇기 오늘의 5문제 · ${dateKey}`,
    `${result.pattern} ${result.correct}/${result.total} · ${result.score}점`,
    bridgeLine,
    streak > 0 ? `연속 ${streak}일` : '',
    'https://brand-wordchain.vercel.app',
  ].filter(Boolean);
  return lines.join('\n');
}

// ---- v7 다리 잇기 (오늘의 5문제 4·5번) -----------------------------------

/**
 * 오늘의 5문제 v7 한 흐름 구성:
 *   1~3번  기존 끝말잇기 워밍업 (pickDailyBrands 상위 3개)
 *   4~5번  다리 잇기 실전 — daily seed 로 결정되는 1칸 브리지 2문제
 * Same dateKey + same dataset → always the same 5-item queue (친구 도전장 날짜 시드도 동일).
 */
export function dailyQuizQueue(engine, dateKey, { dueum = true } = {}) {
  const words = pickDailyBrands(engine, dateKey, DAILY_COUNT)
    .slice(0, DAILY_WORD_COUNT)
    .map((b) => b.name);
  const bridges = pickSeededBridgePuzzles(engine, `bridge:daily:${dateKey}`, DAILY_BRIDGE_COUNT, {
    dueum,
    exclude: new Set(words),
  });
  return queueFromParts(words, bridges);
}

/** Mix word-chain brand names (Q1~3) and pre-built bridge puzzles (Q4~5) into session queue items. */
export function queueFromParts(words = [], bridges = []) {
  return [
    ...words.map((name) => ({ type: 'word', name })),
    ...bridges.map((puzzle) => ({
      type: 'bridge',
      middle: puzzle.real.name,
      puzzle,
    })),
  ];
}
