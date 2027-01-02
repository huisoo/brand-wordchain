// Seeded RNG + familiarity weighting shared by the game engine and the v7 bridge module.
// Pure ES module (runs in Node tests and the browser). engine.js re-exports the public
// helpers so existing imports keep working unchanged.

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

export function weightedPick(items, weightFn, rng) {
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

export function shuffle(array, rng) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Familiarity weight — how likely a player recognizes this brand at a glance.
 * GenRank weekly score is the broadest cross-category popularity signal;
 * long compound names (7~8 syllables) are much harder to read in a tap quiz.
 * Used to bias openings, turn answers and score rank bonuses toward
 * recognizable brands without dropping the long tail from the dataset.
 */
export function familiarityWeight(brand) {
  const score = brand.score || 0;
  const len = brand.name.length;
  let scoreWeight;
  if (score >= 400) scoreWeight = 24;
  else if (score >= 250) scoreWeight = 12;
  else if (score >= 150) scoreWeight = 6;
  else if (score >= 100) scoreWeight = 3;
  else if (score >= 60) scoreWeight = 1;
  else scoreWeight = 0.2;
  const lengthFactor = len <= 5 ? 1 : len === 6 ? 0.5 : len === 7 ? 0.25 : 0.1;
  return Math.max(0.02, scoreWeight * lengthFactor);
}
