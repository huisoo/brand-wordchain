// 친구 도전장 (same-seed friend challenge) — pure ES module.
//
// URL: /?challenge=<seed>&target=<score>&name=<optional nickname>
//   • <seed> is 1–24 chars of [A-Za-z0-9_-]. A date seed YYYYMMDD (e.g. 20261230)
//     replays the exact same 5 questions as 오늘의 5문제 for that KST date, so a
//     daily result can be sent to a friend as a fair head-to-head.
//   • <target> is the score to beat (optional). No server, no login.
//   • <name> is an optional nickname shown on the challenge banner.

import { pickBrandsBySeed, pickDailyBrands, dailySeed, kstDateKey, dailyQuizQueue, queueFromParts } from './daily.js';
import { DAILY_BRIDGE_COUNT, DAILY_WORD_COUNT, pickSeededBridgePuzzles } from './bridge.js';

export const CHALLENGE_COUNT = 5;
export const CHALLENGE_NAME_MAX = 12;
export const CHALLENGE_SITE = 'https://brand-wordchain.vercel.app';
export const MAX_TARGET_SCORE = 9999;

const SEED_RE = /^[A-Za-z0-9_-]{1,24}$/;

/** Safe challenge seed (letters/digits/-/_ up to 24 chars) or null. */
export function sanitizeSeed(raw) {
  const s = String(raw ?? '').trim();
  return SEED_RE.test(s) ? s : null;
}

/** '20261230' → '2026-12-30' when it is a real calendar date; otherwise null. */
export function dateKeyFromSeed(seed) {
  const s = String(seed ?? '');
  if (!/^\d{8}$/.test(s)) return null;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6));
  const d = Number(s.slice(6, 8));
  if (y < 2020 || y > 2099) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

/** Today's KST date as a challenge seed, e.g. '20261230'. */
export function defaultChallengeSeed(dateKey = kstDateKey()) {
  return String(dateKey).replace(/-/g, '');
}

/** Deterministic session seed — date seeds share the exact daily sequence. */
export function challengeSessionSeed(seed) {
  const safe = sanitizeSeed(seed);
  if (!safe) return null;
  const dateKey = dateKeyFromSeed(safe);
  return dateKey ? dailySeed(dateKey) : `challenge:${safe}`;
}

/** The exact deterministic 5 brands for a challenge seed. */
export function challengeBrandNames(engine, seed, count = CHALLENGE_COUNT) {
  const safe = sanitizeSeed(seed);
  if (!safe) return [];
  const dateKey = dateKeyFromSeed(safe);
  if (dateKey) return pickDailyBrands(engine, dateKey, count).map((b) => b.name);
  return pickBrandsBySeed(engine, `challenge:${safe}`, count).map((b) => b.name);
}

/**
 * v7 친구 도전장 queue — same 5-question flow as 오늘의 5문제:
 *   날짜 시드(YYYYMMDD) → 오늘의 5문제와 완전히 같은 queue (1~3번 끝말잇기 + 4~5번 다리 잇기)
 *   임의 시드           → 그 시드의 1~3번 끝말잇기 + 시드로 고정된 다리 잇기 2문제
 * Same seed → identical questions, choices and order for both players.
 */
export function challengeQuizQueue(engine, seed, { dueum = true } = {}) {
  const safe = sanitizeSeed(seed);
  if (!safe) return [];
  const dateKey = dateKeyFromSeed(safe);
  if (dateKey) return dailyQuizQueue(engine, dateKey, { dueum });
  const words = challengeBrandNames(engine, safe, CHALLENGE_COUNT).slice(0, DAILY_WORD_COUNT);
  const bridges = pickSeededBridgePuzzles(engine, `bridge:challenge:${safe}`, DAILY_BRIDGE_COUNT, {
    dueum,
    exclude: new Set(words),
  });
  return queueFromParts(words, bridges);
}

/** Nickname: trimmed, control chars removed, max 12 code points, or null. */
export function sanitizeName(raw) {
  if (raw == null) return null;
  const cleaned = String(raw)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  if (!cleaned) return null;
  const cps = [...cleaned].slice(0, CHALLENGE_NAME_MAX).join('');
  return cps || null;
}

/** Parse `?challenge=...&target=...&name=...` from a query string. Null when absent/invalid. */
export function parseChallengeQuery(search) {
  let params;
  try {
    params = new URLSearchParams(String(search || ''));
  } catch {
    return null;
  }
  if (!params.has('challenge')) return null;
  const seed = sanitizeSeed(params.get('challenge'));
  if (!seed) return null;
  let target = null;
  const rawTarget = params.get('target');
  if (rawTarget != null && /^\d{1,4}$/.test(rawTarget.trim())) {
    const t = Number(rawTarget.trim());
    if (t >= 0 && t <= MAX_TARGET_SCORE) target = t;
  }
  const name = sanitizeName(params.get('name'));
  return { seed, target, name };
}

/** Build a challenge URL: `${origin}/?challenge=<seed>&target=<score>&name=<name>`. */
export function buildChallengeUrl({ seed, target = null, name = null, origin = CHALLENGE_SITE }) {
  const safe = sanitizeSeed(seed);
  if (!safe) throw new Error('buildChallengeUrl: invalid seed');
  const params = new URLSearchParams();
  params.set('challenge', safe);
  if (target != null && target !== '' && Number.isFinite(Number(target))) {
    const t = Math.max(0, Math.min(MAX_TARGET_SCORE, Math.floor(Number(target))));
    params.set('target', String(t));
  }
  const safeName = sanitizeName(name);
  if (safeName) params.set('name', safeName);
  const base = String(origin || CHALLENGE_SITE).replace(/\/+$/, '');
  return `${base}/?${params.toString()}`;
}

/** 'win' | 'draw' | 'lose' vs target; 'done' when there is no target to beat. */
export function challengeOutcome(score, target) {
  if (target == null || !Number.isFinite(Number(target))) return 'done';
  const s = Number(score) || 0;
  const t = Number(target);
  if (s > t) return 'win';
  if (s < t) return 'lose';
  return 'draw';
}

/** Compact banner copy: '도전장 · 목표 118점 — 같은 5문제로 승부!' */
export function challengeBannerText(meta) {
  if (!meta) return '';
  const who = meta.name ? `${meta.name}의 ` : '';
  const target = meta.target != null ? `목표 ${Number(meta.target).toLocaleString('ko-KR')}점 — ` : '';
  return `${who}도전장 · ${target}같은 ${CHALLENGE_COUNT}문제로 승부!`;
}

/** Plain-text label for the outcome badge. */
export function outcomeLabel(outcome) {
  switch (outcome) {
    case 'win':
      return '승리';
    case 'draw':
      return '무승부';
    case 'lose':
      return '재도전';
    default:
      return '도전 완료';
  }
}
