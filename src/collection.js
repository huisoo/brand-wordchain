// 내 브랜드 도감 — localStorage collection model (pure ES module).
// Tracks seen / mastered (answered right) / fooled (answered wrong) / killer(한방) brands.

export const COLLECTION_KEY = 'bw:collection';

const toCount = (v) => {
  const n = Math.floor(Number(v) || 0);
  return n > 0 ? n : 0;
};

export function createEmptyCollection() {
  return { version: 1, brands: {} };
}

/** Tolerant parser: corrupt / unexpected localStorage data → empty collection. */
export function parseCollection(raw) {
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return createEmptyCollection();
    const src = obj.brands && typeof obj.brands === 'object' && !Array.isArray(obj.brands) ? obj.brands : null;
    if (!src) return createEmptyCollection();
    const brands = {};
    for (const [name, v] of Object.entries(src)) {
      if (typeof name !== 'string' || !name) continue;
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const seen = toCount(v.seen);
      const correct = toCount(v.correct);
      const wrong = toCount(v.wrong);
      brands[name] = {
        seen: seen || correct + wrong || 1,
        correct,
        wrong,
        killer: Boolean(v.killer),
        last: typeof v.last === 'string' ? v.last : null,
      };
    }
    return { version: 1, brands };
  } catch {
    return createEmptyCollection();
  }
}

function cloneCollection(col) {
  const out = { version: 1, brands: { ...col.brands } };
  return out;
}

function entryOf(col, name) {
  return col.brands[name] || { seen: 0, correct: 0, wrong: 0, killer: false, last: null };
}

/** Record that a brand appeared on the board (e.g. opening brand). */
export function recordSeen(col, brand, at = null) {
  const name = typeof brand === 'string' ? brand : brand?.name;
  if (!name) return col;
  const next = cloneCollection(col);
  const prev = entryOf(col, name);
  next.brands[name] = { ...prev, seen: prev.seen + 1, last: at || prev.last };
  return next;
}

/** Record a resolved turn for the real brand (correct → mastered, wrong/timeout → fooled). */
export function recordResult(col, brand, { correct = false, timedOut = false, deadEnd = false, at = null } = {}) {
  const name = typeof brand === 'string' ? brand : brand?.name;
  if (!name) return col;
  const next = cloneCollection(col);
  const prev = entryOf(col, name);
  next.brands[name] = {
    ...prev,
    seen: prev.seen + 1,
    correct: prev.correct + (correct ? 1 : 0),
    wrong: prev.wrong + (correct ? 0 : 1),
    killer: prev.killer || Boolean(deadEnd),
    last: at || prev.last,
  };
  return next;
}

export function collectionSummary(col, totalBrands) {
  const entries = Object.values(col.brands);
  const seen = entries.filter((e) => e.seen > 0).length;
  const mastered = entries.filter((e) => e.correct > 0).length;
  const fooled = entries.filter((e) => e.wrong > 0).length;
  const killer = entries.filter((e) => e.killer).length;
  const total = Math.max(0, totalBrands || 0);
  return {
    seen,
    mastered,
    fooled,
    killer,
    total,
    pct: total ? round1((seen / total) * 100) : 0,
  };
}

const round1 = (n) => Math.round(n * 10) / 10;

/** Category progress for categories where the player has seen at least one brand. */
export function collectionCategories(col, brands) {
  const totalByCat = new Map();
  for (const b of brands) {
    const key = b.catName || '기타';
    totalByCat.set(key, (totalByCat.get(key) || 0) + 1);
  }
  const catMap = new Map();
  for (const [name, entry] of Object.entries(col.brands)) {
    if (!entry || entry.seen <= 0) continue;
    const b = brands.find((x) => x.name === name);
    if (!b) continue;
    const key = b.catName || '기타';
    const item = catMap.get(key) || { catName: key, seen: 0, mastered: 0, total: totalByCat.get(key) || 0 };
    item.seen += 1;
    if (entry.correct > 0) item.mastered += 1;
    catMap.set(key, item);
  }
  return [...catMap.values()]
    .map((c) => ({ ...c, seenPct: c.total ? round1((c.seen / c.total) * 100) : 0, masteredPct: c.total ? round1((c.mastered / c.total) * 100) : 0 }))
    .sort((a, b) => b.seen - a.seen || b.total - a.total || a.catName.localeCompare(b.catName));
}

export const COLLECTION_FILTERS = [
  { id: 'all', label: '전체' },
  { id: 'mastered', label: '마스터' },
  { id: 'fooled', label: '속음' },
  { id: 'killer', label: '한방' },
];

/**
 * Filter the collection by search query (brand name or category) and status chip.
 * Returns [{ brand, entry }] ordered by most recently seen, then weekly score.
 */
export function filterCollection(col, brands, { query = '', filter = 'all' } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const rows = [];
  for (const b of brands) {
    const entry = col.brands[b.name];
    if (!entry || entry.seen <= 0) continue;
    if (filter === 'mastered' && !(entry.correct > 0)) continue;
    if (filter === 'fooled' && !(entry.wrong > 0)) continue;
    if (filter === 'killer' && !entry.killer) continue;
    if (q) {
      const hay = `${b.name} ${b.catName}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }
    rows.push({ brand: b, entry });
  }
  rows.sort((a, b) => {
    const ta = a.entry.last || '';
    const tb = b.entry.last || '';
    if (ta !== tb) return ta < tb ? 1 : -1;
    return (b.brand.score || 0) - (a.brand.score || 0) || a.brand.name.localeCompare(b.brand.name);
  });
  return rows;
}

/** Search the whole snapshot (데이터 tab brand finder). */
export function searchBrands(brands, query = '', limit = 20) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return { rows: [], total: 0 };
  const matches = brands.filter((b) => `${b.name} ${b.catName}`.toLowerCase().includes(q));
  matches.sort((a, b) => (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name));
  return { rows: matches.slice(0, limit), total: matches.length };
}

/** Well-known short brands offered as one-tap suggestions in empty states. */
export const POPULAR_PICK_NAMES = ['다이소', '토스', '스타벅스', '무신사', '이케아', '올리브영', '쿠팡', '나이키'];

/**
 * Popular brands for empty-state suggestion buttons: a curated famous list first
 * (only brands present in this week's snapshot), then the highest weekly-score short names.
 * Deterministic for a given dataset.
 */
export function popularBrands(brands, limit = 5) {
  const byName = new Map((brands || []).map((b) => [b.name, b]));
  const picked = [];
  const used = new Set();
  for (const name of POPULAR_PICK_NAMES) {
    const b = byName.get(name);
    if (!b || used.has(name)) continue;
    used.add(name);
    picked.push(b);
    if (picked.length >= limit) break;
  }
  if (picked.length < limit) {
    const rest = (brands || [])
      .filter((b) => !used.has(b.name) && b.name.length >= 2 && b.name.length <= 4)
      .sort((a, b) => (b.score || 0) - (a.score || 0) || a.name.localeCompare(b.name));
    for (const b of rest) {
      if (picked.length >= limit) break;
      used.add(b.name);
      picked.push(b);
    }
  }
  return picked;
}
