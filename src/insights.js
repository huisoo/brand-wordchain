// GenRank 데이터 인사이트 — every number here is computed from the real weekly
// snapshot (public/data/brands.json). Zero hardcoded stats.

import { createRng } from './engine.js';
import { CURATED_COUNT } from './fakes.js';

const GENRANK = 'https://www.genrank.com/ko-kr';

const round1 = (n) => Math.round(n * 10) / 10;

export function safeBrandUrl(url) {
  return typeof url === 'string' && /^https:\/\/www\.genrank\.com\/ko-kr\/[ec]\//.test(url) ? url : GENRANK;
}

function pickBrand(b) {
  if (!b) return null;
  return {
    name: b.name,
    slug: b.slug,
    url: safeBrandUrl(b.url),
    catUrl: safeBrandUrl(b.catUrl),
    catKey: b.catKey || '',
    catName: b.catName || '',
    rank: b.rank,
    prev: b.prev ?? null,
    score: b.score,
  };
}

function syllableStats(brands, kind) {
  const map = new Map();
  for (const b of brands) {
    const ch = kind === 'first' ? b.name[0] : b.name[b.name.length - 1];
    const item = map.get(ch) || { syllable: ch, count: 0, sample: null };
    item.count += 1;
    if (!item.sample || (b.score || 0) > (item.sample.score || 0)) item.sample = b;
    map.set(ch, item);
  }
  return [...map.values()]
    .sort((a, b) => b.count - a.count || a.syllable.localeCompare(b.syllable))
    .map((item) => ({ syllable: item.syllable, count: item.count, sample: pickBrand(item.sample) }));
}

/**
 * Weekly snapshot facts used by the "이번 주 데이터" tab, the static home page
 * and per-brand pages.
 */
export function computeWeeklyInsights(dataset) {
  const brands = Array.isArray(dataset?.brands) ? dataset.brands : [];
  const stats = dataset?.stats || {};
  const total = brands.length;
  const avgScore = total ? round1(brands.reduce((s, b) => s + (b.score || 0), 0) / total) : 0;

  const risers = brands
    .filter((b) => b.prev != null && b.prev <= 300 && b.prev - b.rank > 0)
    .map((b) => ({ ...pickBrand(b), prev: b.prev, rank: b.rank, delta: b.prev - b.rank }))
    .sort((a, b) => b.delta - a.delta || a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, 5);

  const fallers = brands
    .filter((b) => b.prev != null && b.prev - b.rank < 0)
    .map((b) => ({ ...pickBrand(b), prev: b.prev, rank: b.rank, delta: b.prev - b.rank }))
    .sort((a, b) => a.delta - b.delta || a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, 3);

  const firstSyllables = syllableStats(brands, 'first').slice(0, 5);
  const lastSyllables = syllableStats(brands, 'last').slice(0, 5);

  const catMap = new Map();
  for (const b of brands) {
    const key = b.catName || '기타';
    const item = catMap.get(key) || {
      catName: key,
      catKey: b.catKey || '',
      catUrl: safeBrandUrl(b.catUrl),
      count: 0,
      scoreSum: 0,
      leader: null,
    };
    item.count += 1;
    item.scoreSum += b.score || 0;
    if (!item.leader || b.rank < item.leader.rank || (b.rank === item.leader.rank && (b.score || 0) > (item.leader.score || 0))) {
      item.leader = b;
    }
    catMap.set(key, item);
  }
  const allCategories = [...catMap.values()]
    .map((c) => ({
      catName: c.catName,
      catKey: c.catKey,
      catUrl: c.catUrl,
      count: c.count,
      sharePct: total ? round1((c.count / total) * 100) : 0,
      avgScore: round1(c.scoreSum / c.count),
      leader: pickBrand(c.leader),
    }))
    .sort((a, b) => b.count - a.count || a.catName.localeCompare(b.catName));

  return {
    total,
    avgScore,
    chainablePct: stats.chainablePct ?? null,
    chainablePctStrict: stats.chainablePctStrict ?? null,
    deadEnds: stats.deadEnds ?? null,
    slots: stats.slots ?? null,
    curatedCount: CURATED_COUNT,
    categoryCount: allCategories.length,
    rankOneCount: brands.filter((b) => b.rank === 1).length,
    topCategories: allCategories.slice(0, 8),
    allCategories,
    firstSyllables,
    lastSyllables,
    risers,
    fallers,
    snapshot: {
      source: dataset?.source || 'GenRank.com',
      sourceUrl: dataset?.sourceUrl || GENRANK,
      weekStart: dataset?.weekStart || '',
      weekLabel: dataset?.weekLabel || '',
      generatedAt: dataset?.generatedAt || '',
      methodologyVersion: dataset?.methodologyVersion || '',
      count: dataset?.count ?? total,
    },
  };
}

/**
 * Facts discovered during ONE run (game over summary card).
 * Takes the session history rows [{ real, correct, timedOut, deadEnd }] and
 * derives: biggest rank riser, killer(한방) brands met, dominant category,
 * chain difficulty (average number of valid next brands), average weekly score.
 */
export function deriveRunInsights(history, engine) {
  const rows = (Array.isArray(history) ? history : []).filter((r) => r && r.real && r.real.name);
  const metMap = new Map();
  for (const row of rows) if (!metMap.has(row.real.name)) metMap.set(row.real.name, row.real);
  const met = [...metMap.values()];
  const turns = rows.length;
  const avgScore = met.length ? round1(met.reduce((s, b) => s + (b.score || 0), 0) / met.length) : 0;

  let biggestRiser = null;
  let biggestFaller = null;
  for (const b of met) {
    if (b.prev == null) continue;
    const diff = b.prev - b.rank;
    if (diff > 0 && (!biggestRiser || diff > biggestRiser.delta)) {
      biggestRiser = { ...pickBrand(b), prev: b.prev, rank: b.rank, delta: diff };
    }
    if (diff < 0 && (!biggestFaller || diff < biggestFaller.delta)) {
      biggestFaller = { ...pickBrand(b), prev: b.prev, rank: b.rank, delta: diff };
    }
  }

  const killerBrands = [];
  const killerSeen = new Set();
  for (const row of rows) {
    const dead = Boolean(row.deadEnd) || (engine && typeof engine.isDeadEnd === 'function' && engine.isDeadEnd(row.real.name));
    if (!dead) continue;
    if (killerSeen.has(row.real.name)) continue;
    killerSeen.add(row.real.name);
    killerBrands.push(pickBrand(row.real));
  }

  const catMap = new Map();
  for (const b of met) {
    const key = b.catName || '기타';
    const item = catMap.get(key) || { catName: key, catUrl: safeBrandUrl(b.catUrl), count: 0 };
    item.count += 1;
    catMap.set(key, item);
  }
  const topCategory = [...catMap.values()].sort((a, b) => b.count - a.count || a.catName.localeCompare(b.catName))[0] || null;
  if (topCategory) topCategory.sharePct = met.length ? Math.round((topCategory.count / met.length) * 100) : 0;

  let sumNext = 0;
  let hardestLink = null;
  if (engine && typeof engine.candidatesFor === 'function') {
    for (const b of met) {
      const last = b.name[b.name.length - 1];
      const nextCount = engine.candidatesFor(last, { dueum: true }).filter((x) => x.name !== b.name).length;
      sumNext += nextCount;
      if (!hardestLink || nextCount < hardestLink.nextCount) {
        hardestLink = { ...pickBrand(b), nextCount };
      }
    }
  }
  const avgNextCount = met.length && engine ? round1(sumNext / met.length) : null;

  const missByCat = new Map();
  for (const row of rows) {
    if (row.correct) continue;
    const key = row.real.catName || '기타';
    const item = missByCat.get(key) || { catName: key, catUrl: safeBrandUrl(row.real.catUrl), misses: 0 };
    item.misses += 1;
    missByCat.set(key, item);
  }
  let weakCategory = [...missByCat.values()].sort((a, b) => b.misses - a.misses || a.catName.localeCompare(b.catName))[0] || null;
  if (!weakCategory && topCategory) weakCategory = { catName: topCategory.catName, catUrl: topCategory.catUrl, misses: 0 };

  return {
    turns,
    metCount: met.length,
    correct: rows.filter((r) => r.correct).length,
    avgScore,
    biggestRiser,
    biggestFaller,
    killerBrands,
    topCategory,
    weakCategory,
    avgNextCount,
    hardestLink,
  };
}

/** Deterministic familiarity-weighted sample of brands inside one category (for 집중 도전). */
export function pickCategoryBrands(engine, catName, count = 5, seed = 'category') {
  const rng = createRng(seed);
  const pool = engine.brands.filter((b) => b.catName === catName);
  if (!pool.length) return [];
  const picked = [];
  const used = new Set();
  while (picked.length < count && picked.length < pool.length) {
    let total = 0;
    const weights = pool.map((b) => {
      if (used.has(b.name)) return 0;
      const w = Math.max(0.01, engine.familiarityWeight(b));
      total += w;
      return w;
    });
    let r = rng() * total;
    let chosen = null;
    for (let i = 0; i < pool.length; i += 1) {
      if (weights[i] <= 0) continue;
      r -= weights[i];
      if (r <= 0) {
        chosen = pool[i];
        break;
      }
    }
    if (!chosen) chosen = pool.find((b) => !used.has(b.name));
    if (!chosen) break;
    used.add(chosen.name);
    picked.push(chosen);
  }
  return picked;
}
