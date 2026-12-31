// 내 브랜드 최장 체인 계산기 — pure ES module (runs in Node tests and the browser).
//
// Given one GenRank brand, compute on the same ‘끝 글자 → 첫 글자’ directed graph the game uses
// (두음법칙 ON, self-links excluded, see src/graph-report.js):
//   • the longest simple chain that STARTS from that brand (bounded deterministic DFS)
//   • the syllable the chain ends on + how many brands can follow it (블랙홀 글자 / 한방 확정)
//   • how many brands are reachable from that start (BFS)
//   • rarity — "상위 N%" among all 1,320 brands ranked by the same greedy chain-length baseline.
//
// Zero hardcoded numbers: swap in next week's snapshot and every value recomputes.

import { buildBrandGraph } from './graph-report.js';
import { dueumSyllable } from './hangul.js';

export const CHAIN_CALC_SITE = 'https://brand-wordchain.vercel.app';
export const PREVIEW_LIMIT = 8;

export const CALC_CONFIG = Object.freeze({
  branch: 8, // at most 8 next-brand edges explored per node (same as graph-report)
  maxDepth: 150, // simple-path depth cap
  budget: 80000, // deterministic DFS expansion budget
});

const GREEDY_MAX_STEPS = 200;
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;

/** Adjacency sorted so high-fanout continuations are explored first (deterministic). */
function sortedAdj(graph) {
  const { out, outDeg, brands, names } = graph;
  const score = (i) => brands[i].score || 0;
  return out.map((list) =>
    list
      .slice()
      .sort((a, b) => outDeg[b] - outDeg[a] || score(b) - score(a) || cmpStr(names[a], names[b])),
  );
}

/**
 * Deterministic greedy chain length from one start: at each step take the unvisited
 * neighbour with the largest out-degree (ties: weekly score, then name).
 * Used as the cheap, uniform baseline to rank every brand for the "상위 N%" rarity score.
 */
export function greedyChainIds(graph, startIdx, { branch = CALC_CONFIG.branch } = {}) {
  const adj = sortedAdj(graph);
  const visited = new Set([startIdx]);
  const ids = [startIdx];
  let cur = startIdx;
  let guard = 0;
  while (guard < GREEDY_MAX_STEPS) {
    guard += 1;
    const nbrs = adj[cur] || [];
    let next = -1;
    for (let k = 0; k < Math.min(nbrs.length, branch); k += 1) {
      const v = nbrs[k];
      if (!visited.has(v)) {
        next = v;
        break;
      }
    }
    if (next === -1) break;
    visited.add(next);
    ids.push(next);
    cur = next;
  }
  return ids;
}

/** Bounded deterministic DFS for a long simple chain that must start at `startIdx`. */
export function longestChainFrom(graph, startIdx, options = {}) {
  const cfg = { ...CALC_CONFIG, ...options };
  const { names } = graph;
  const n = names.length;
  if (startIdx == null || startIdx < 0 || startIdx >= n) {
    return { ids: [], length: 0, steps: 0, exhausted: true, config: cfg };
  }
  const adj = sortedAdj(graph);
  const visited = new Uint8Array(n);
  const path = [];
  let best = [];
  let steps = 0;
  let exhausted = true;

  const dfs = (u, depth) => {
    steps += 1;
    if (steps > cfg.budget) {
      exhausted = false;
      return;
    }
    path.push(u);
    if (path.length > best.length) best = path.slice();
    if (depth >= cfg.maxDepth) {
      path.pop();
      return;
    }
    const nbrs = adj[u];
    const lim = Math.min(nbrs.length, cfg.branch);
    for (let k = 0; k < lim; k += 1) {
      const v = nbrs[k];
      if (visited[v]) continue;
      visited[v] = 1;
      dfs(v, depth + 1);
      visited[v] = 0;
      if (steps > cfg.budget) break;
    }
    path.pop();
  };

  visited[startIdx] = 1;
  dfs(startIdx, 0);
  return {
    ids: best,
    length: best.length,
    steps: Math.min(steps, cfg.budget),
    exhausted,
    config: cfg,
  };
}

/** Number of brands reachable from `startIdx` (BFS, includes the start itself). */
export function reachableCount(graph, startIdx) {
  if (startIdx == null || startIdx < 0 || startIdx >= graph.out.length) return 0;
  const seen = new Uint8Array(graph.out.length);
  const queue = [startIdx];
  seen[startIdx] = 1;
  let head = 0;
  let count = 0;
  while (head < queue.length) {
    const u = queue[head];
    head += 1;
    count += 1;
    for (const v of graph.out[u]) {
      if (!seen[v]) {
        seen[v] = 1;
        queue.push(v);
      }
    }
  }
  return count;
}

const rarityCache = new WeakMap();

/**
 * Greedy chain length for every brand in the graph → rarity baseline.
 * Cached per graph object (the graph is rebuilt only when the snapshot changes).
 */
export function chainRarityTable(graph) {
  const cached = rarityCache.get(graph);
  if (cached) return cached;
  const n = graph.names.length;
  const lengths = new Int32Array(n);
  for (let i = 0; i < n; i += 1) lengths[i] = greedyChainIds(graph, i).length;
  let sum = 0;
  let max = 0;
  for (let i = 0; i < n; i += 1) {
    sum += lengths[i];
    if (lengths[i] > max) max = lengths[i];
  }
  const table = { lengths, total: n, avg: n ? round1(sum / n) : 0, max };
  rarityCache.set(graph, table);
  return table;
}

/** "상위 N%" — rank 1 = longest baseline chain; ties share the best rank. */
export function rarityFor(graph, startIdx) {
  const table = chainRarityTable(graph);
  const mine = table.lengths[startIdx] || 0;
  let better = 0;
  for (let i = 0; i < table.total; i += 1) {
    if (table.lengths[i] > mine) better += 1;
  }
  const rank = better + 1;
  const topPct = Math.max(1, Math.ceil((rank / Math.max(1, table.total)) * 100));
  return {
    rank,
    total: table.total,
    topPct,
    greedyLength: mine,
    avgGreedy: table.avg,
    maxGreedy: table.max,
  };
}

function graphFor(engine, graph) {
  return graph || buildBrandGraph(engine);
}

/**
 * Full "내 브랜드 최장 체인" result for one brand name.
 * Returns null when the brand is not part of this week's snapshot.
 */
export function computeChainCalc(engine, startName, { graph = null, config = null } = {}) {
  const brand = engine.getBrand(startName);
  if (!brand) return null;
  const g = graphFor(engine, graph);
  const startIdx = g.index.get(brand.name);
  if (startIdx == null) return null;

  const search = longestChainFrom(g, startIdx, config || {});
  const chain = search.ids.map((i) => g.brands[i]);
  const last = chain[chain.length - 1] || brand;
  const lastSyllable = last.name[last.name.length - 1];
  const outCandidates = engine.candidatesFor(lastSyllable, { used: new Set([last.name]), dueum: true });
  const outCount = outCandidates.length;
  const blackhole = {
    syllable: lastSyllable,
    dueumSyllable: dueumSyllable(lastSyllable),
    outCount,
    deadEnd: outCount === 0,
    sampleNext: outCandidates.slice(0, 3),
  };
  const reach = reachableCount(g, startIdx);
  const rarity = rarityFor(g, startIdx);

  return {
    start: brand,
    length: chain.length,
    chain,
    preview: chain.slice(0, PREVIEW_LIMIT),
    previewLimit: PREVIEW_LIMIT,
    steps: search.steps,
    exhausted: search.exhausted,
    last,
    blackhole,
    reachable: { count: reach, pct: round1((reach / Math.max(1, g.names.length)) * 100) },
    rarity,
    rules: { dueum: true, selfLinks: false },
  };
}

/** Text share payload for the calculator result (URL opens the same calculation). */
export function buildChainShareUrl(startName) {
  return `${CHAIN_CALC_SITE}/?chain=${encodeURIComponent(startName)}`;
}

export function chainShareText(calc) {
  if (!calc) return '';
  const hole = calc.blackhole.deadEnd
    ? `끝 글자 ‘${calc.blackhole.syllable}’ 한방 확정`
    : `블랙홀 글자 ‘${calc.blackhole.syllable}’`;
  const lines = [
    `브랜드 말잇기 최장 체인 — ‘${calc.start.name}’에서 ${calc.length}개 브랜드`,
    `${hole} · 도달 가능한 브랜드 ${calc.reachable.count}개 · 상위 ${calc.rarity.topPct}%`,
    buildChainShareUrl(calc.start.name),
  ];
  return lines.join('\n');
}

/** Read `?chain=브랜드` from a query string; tolerant of malformed input. */
export function parseChainQuery(search) {
  try {
    const raw = new URLSearchParams(search || '').get('chain');
    if (!raw) return null;
    const name = String(raw).trim().slice(0, 24);
    return name || null;
  } catch {
    return null;
  }
}
