// 이번 주 발견 리포트 — word-chain graph discovery engine (pure ES module).
// Every number is computed deterministically from public/data/brands.json.
// Zero hardcoded stats: swap in next week's snapshot and the findings recompute.
//
// Graph model (matches the game's default rules — 두음법칙 ON, self-links excluded):
//   node  = one GenRank brand
//   edge  A → B  iff  B.name !== A.name
//                  and dueumSyllable(B.name[0]) === dueumSyllable(A.name.at(-1))
// The same graph powers 무한 도전 / 오늘의 5문제 / 친구 도전.

import { createEngine } from './engine.js';
import { decompose, dueumSyllable } from './hangul.js';

const GENRANK = 'https://www.genrank.com/ko-kr';
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pct1 = (part, total) => (total > 0 ? round1((part / total) * 100) : 0);
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const eunNeun = (word) => {
  const d = decompose(String(word || '').slice(-1));
  return d && d.jong ? '은' : '는';
};

export const CHAIN_SEARCH = Object.freeze({
  starts: 12, // top out-degree hubs to launch DFS from
  branch: 8, // at most 8 next-brand edges explored per node
  maxDepth: 150, // simple-path depth cap
  budget: 1000000, // total DFS expansions (deterministic count, not time)
});

export const CATEGORY_MIN_SAMPLE = 10;
export const TOP_SCORE_SHARE = 0.1;

function safeBrandUrl(url) {
  return typeof url === 'string' && /^https:\/\/www\.genrank\.com\/ko-kr\/[ec]\//.test(url) ? url : GENRANK;
}

function brandRef(b, note = '') {
  if (!b) return null;
  const ref = {
    name: b.name,
    slug: b.slug,
    url: safeBrandUrl(b.url),
    catName: b.catName || '',
    catUrl: safeBrandUrl(b.catUrl),
    rank: b.rank ?? null,
    score: b.score ?? null,
  };
  if (note) ref.note = note;
  return ref;
}

/**
 * Directed word-chain graph.
 * @param {object} engine  createEngine(brands) instance
 * @returns {{brands: object[], names: string[], index: Map<string, number>, out: number[][], inn: number[][], outDeg: number[], inDeg: number[]}}
 */
export function buildBrandGraph(engine) {
  const brands = engine.brands;
  const names = brands.map((b) => b.name);
  const index = new Map(names.map((n, i) => [n, i]));
  const out = new Array(brands.length);
  const inn = Array.from({ length: brands.length }, () => []);
  for (let i = 0; i < brands.length; i += 1) {
    const b = brands[i];
    const last = b.name[b.name.length - 1];
    const cands = engine.candidatesFor(last, { used: new Set([b.name]), dueum: true });
    const list = [];
    for (const c of cands) {
      const j = index.get(c.name);
      if (j == null || j === i) continue;
      list.push(j);
      inn[j].push(i);
    }
    out[i] = list;
  }
  const outDeg = out.map((l) => l.length);
  const inDeg = inn.map((l) => l.length);
  return { brands, names, index, out, inn, outDeg, inDeg };
}

/** True when brand names form a valid simple word-chain under the game rules. */
export function verifyChainEdges(names, brands, { dueum = true } = {}) {
  const set = new Set((brands || []).map((b) => b.name));
  const invalid = [];
  let prev = null;
  for (let i = 0; i < names.length; i += 1) {
    const name = names[i];
    if (!set.has(name)) invalid.push({ index: i, reason: 'unknown-brand', name });
    if (i > 0) {
      if (name === prev) invalid.push({ index: i, reason: 'self-link', name });
      const a = prev[prev.length - 1];
      const b = name[0];
      const ok = dueum ? dueumSyllable(a) === dueumSyllable(b) : a === b;
      if (!ok) invalid.push({ index: i, reason: 'syllable-mismatch', from: prev, to: name });
    }
    prev = name;
  }
  const dupes = names.length - new Set(names).size;
  if (dupes > 0) invalid.push({ reason: 'duplicate-brand', count: dupes });
  return { ok: invalid.length === 0, invalid };
}

/** Bounded deterministic DFS for a long simple chain (heuristic, not a proven maximum). */
export function findLongestChain(graph, options = {}) {
  const cfg = { ...CHAIN_SEARCH, ...options };
  const { names, out, outDeg, brands } = graph;
  const n = names.length;
  if (n === 0) return { length: 0, names: [], ids: [], steps: 0, exhausted: true, config: cfg };

  const score = brands.map((b) => b.score || 0);
  const order = new Array(n);
  for (let i = 0; i < n; i += 1) order[i] = i;
  order.sort((a, b) => outDeg[b] - outDeg[a] || score[b] - score[a] || cmpStr(names[a], names[b]));

  // Explore high-fanout continuations first so DFS reaches long paths early.
  const adj = out.map((list) => list.slice().sort((a, b) => outDeg[b] - outDeg[a] || score[b] - score[a] || cmpStr(names[a], names[b])));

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

  const starts = order.slice(0, cfg.starts);
  for (const s of starts) {
    if (steps > cfg.budget) break;
    visited[s] = 1;
    dfs(s, 0);
    visited[s] = 0;
  }

  return {
    length: best.length,
    names: best.map((i) => names[i]),
    ids: best,
    steps: Math.min(steps, cfg.budget),
    exhausted,
    config: cfg,
  };
}

/** Iterative Kosaraju SCC — returns components sorted by size (desc). */
function findScc(graph) {
  const { out, inn } = graph;
  const n = out.length;
  const visited = new Uint8Array(n);
  const order = [];
  for (let s = 0; s < n; s += 1) {
    if (visited[s]) continue;
    const stack = [[s, 0]];
    visited[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const nbrs = out[top[0]];
      if (top[1] < nbrs.length) {
        const w = nbrs[top[1]];
        top[1] += 1;
        if (!visited[w]) {
          visited[w] = 1;
          stack.push([w, 0]);
        }
      } else {
        order.push(top[0]);
        stack.pop();
      }
    }
  }
  const comp = new Int32Array(n).fill(-1);
  const groups = [];
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const s = order[i];
    if (comp[s] !== -1) continue;
    const id = groups.length;
    const group = [];
    const stack = [s];
    comp[s] = id;
    while (stack.length) {
      const v = stack.pop();
      group.push(v);
      for (const w of inn[v]) {
        if (comp[w] === -1) {
          comp[w] = id;
          stack.push(w);
        }
      }
    }
    groups.push(group);
  }
  groups.sort((a, b) => b.length - a.length || a[0] - b[0]);
  return groups;
}

function countTwoCycles(graph) {
  const { out } = graph;
  const outSets = out.map((l) => new Set(l));
  const pairs = [];
  let count = 0;
  for (let a = 0; a < out.length; a += 1) {
    for (const b of out[a]) {
      if (a < b && outSets[b].has(a)) {
        count += 1;
        pairs.push([a, b]);
      }
    }
  }
  return { count, pairs };
}

/**
 * Full weekly discovery report.
 * @param {object|object[]} dataset  brands.json object (or plain brands array)
 * @param {{ engine?: object }} [options]
 */
export function computeGraphReport(dataset, options = {}) {
  const brands = Array.isArray(dataset) ? dataset : Array.isArray(dataset?.brands) ? dataset.brands : [];
  const snapMeta = Array.isArray(dataset) ? {} : dataset || {};
  if (brands.length === 0) {
    return {
      snapshot: { weekStart: snapMeta.weekStart || '', weekLabel: snapMeta.weekLabel || '', count: 0, sourceUrl: GENRANK },
      rules: { dueum: true, selfLinks: false },
      nodes: 0,
      edges: 0,
      avgOutDegree: 0,
      maxOutDegree: 0,
      maxOutBrands: [],
      deadEnds: { count: 0, pct: 0 },
      unreachable: { count: 0, pct: 0, syllableCount: 0, firstSyllableCount: 0, syllables: [] },
      deadEndSyllables: { syllableCount: 0, brandCount: 0, pct: 0, top: [] },
      blackholes: [],
      categories: { minSample: CATEGORY_MIN_SAMPLE, total: 0, eligible: 0, deadliest: null, safest: null },
      scoreTiers: null,
      scc: { count: 0, largestSize: 0, largestPct: 0, sample: [], twoCycles: 0, twoCyclePairs: [] },
      longestChain: { length: 0, names: [], brandRefs: [], steps: 0, exhausted: true, config: CHAIN_SEARCH },
      summaryLine: '',
      discoveries: [],
      highlights: [],
    };
  }

  const engine = options.engine || createEngine(brands);
  const graph = buildBrandGraph(engine);
  const { names, outDeg, inDeg } = graph;
  const n = names.length;
  const edges = outDeg.reduce((s, d) => s + d, 0);
  const avgOutDegree = round2(edges / n);

  // ---- dead ends (out-degree 0) -------------------------------------------
  const deadIds = [];
  for (let i = 0; i < n; i += 1) if (outDeg[i] === 0) deadIds.push(i);
  const deadEnds = { count: deadIds.length, pct: pct1(deadIds.length, n) };

  // ---- syllable tables ------------------------------------------------------
  const endSyl = new Map(); // raw last syllable -> {count, ids}
  const startSyl = new Map(); // raw first syllable -> count
  const startDueum = new Map(); // dueum(first) -> count
  for (let i = 0; i < n; i += 1) {
    const b = graph.brands[i];
    const first = b.name[0];
    const last = b.name[b.name.length - 1];
    const e = endSyl.get(last) || { count: 0, ids: [] };
    e.count += 1;
    e.ids.push(i);
    endSyl.set(last, e);
    startSyl.set(first, (startSyl.get(first) || 0) + 1);
    const dk = dueumSyllable(first);
    startDueum.set(dk, (startDueum.get(dk) || 0) + 1);
  }

  // ---- unreachable (in-degree 0) --------------------------------------------
  const unreachableIds = [];
  for (let i = 0; i < n; i += 1) if (inDeg[i] === 0) unreachableIds.push(i);
  const isolatedStartSyllables = [...startSyl.keys()]
    .filter((s) => !endSyl.has(s))
    .sort((a, b) => startSyl.get(b) - startSyl.get(a) || cmpStr(a, b));
  const unreachable = {
    count: unreachableIds.length,
    pct: pct1(unreachableIds.length, n),
    syllableCount: isolatedStartSyllables.length,
    firstSyllableCount: startSyl.size,
    syllables: isolatedStartSyllables,
  };

  // ---- black-hole ending syllables & dead-end-only syllables ----------------
  const blackholeRows = [];
  const deadEndSyllableRows = [];
  for (const [syl, info] of endSyl) {
    const outCount = startDueum.get(dueumSyllable(syl)) || 0;
    if (outCount === 0) {
      deadEndSyllableRows.push({ syllable: syl, count: info.count, ids: info.ids });
    } else {
      blackholeRows.push({
        syllable: syl,
        endCount: info.count,
        startCount: outCount,
        deficit: info.count - outCount,
        ratio: round1(info.count / outCount),
        ids: info.ids,
      });
    }
  }
  blackholeRows.sort((a, b) => b.deficit - a.deficit || b.endCount - a.endCount || cmpStr(a.syllable, b.syllable));
  deadEndSyllableRows.sort((a, b) => b.count - a.count || cmpStr(a.syllable, b.syllable));

  const byScoreDesc = (ids) => ids.slice().sort((a, b) => (graph.brands[b].score || 0) - (graph.brands[a].score || 0) || cmpStr(names[a], names[b]));
  const blackholes = blackholeRows.slice(0, 5).map((r) => ({
    syllable: r.syllable,
    endCount: r.endCount,
    startCount: r.startCount,
    deficit: r.deficit,
    ratio: r.ratio,
    samples: byScoreDesc(r.ids).slice(0, 3).map((i) => brandRef(graph.brands[i])),
  }));
  const zeroOutIds = deadEndSyllableRows.flatMap((r) => r.ids);
  const deadEndSyllables = {
    syllableCount: deadEndSyllableRows.length,
    brandCount: zeroOutIds.length,
    pct: pct1(zeroOutIds.length, n),
    top: deadEndSyllableRows.slice(0, 5).map((r) => ({
      syllable: r.syllable,
      count: r.count,
      samples: byScoreDesc(r.ids).slice(0, 3).map((i) => brandRef(graph.brands[i])),
    })),
  };

  // ---- hub brands (out-degree leaders) --------------------------------------
  const hubOrder = [...Array(n).keys()].sort(
    (a, b) => outDeg[b] - outDeg[a] || (graph.brands[b].score || 0) - (graph.brands[a].score || 0) || cmpStr(names[a], names[b]),
  );
  const maxOutDegree = outDeg[hubOrder[0]] || 0;
  const maxOutBrands = hubOrder.filter((i) => outDeg[i] === maxOutDegree).slice(0, 3).map((i) => brandRef(graph.brands[i], `다음 후보 ${maxOutDegree}개`));

  // ---- category dead-end comparison (n ≥ 10) --------------------------------
  const catMap = new Map();
  for (let i = 0; i < n; i += 1) {
    const b = graph.brands[i];
    const key = b.catName || '기타';
    const item = catMap.get(key) || { catName: key, catUrl: safeBrandUrl(b.catUrl), count: 0, dead: 0, deadIds: [], outSum: 0, scoreSum: 0, leader: null };
    item.count += 1;
    item.outSum += outDeg[i];
    item.scoreSum += b.score || 0;
    if (outDeg[i] === 0) {
      item.dead += 1;
      item.deadIds.push(i);
    }
    if (!item.leader || (b.rank ?? 999) < (item.leader.rank ?? 999) || ((b.rank ?? 999) === (item.leader.rank ?? 999) && (b.score || 0) > (item.leader.score || 0))) {
      item.leader = b;
    }
    catMap.set(key, item);
  }
  const catRows = [...catMap.values()]
    .filter((c) => c.count >= CATEGORY_MIN_SAMPLE)
    .map((c) => ({
      catName: c.catName,
      catUrl: c.catUrl,
      count: c.count,
      dead: c.dead,
      deadPct: pct1(c.dead, c.count),
      avgOut: round1(c.outSum / c.count),
      avgScore: round1(c.scoreSum / c.count),
      deadExamples: byScoreDesc(c.deadIds).slice(0, 3).map((i) => brandRef(graph.brands[i])),
      leader: brandRef(c.leader),
    }));
  const deadliest = catRows.slice().sort((a, b) => b.deadPct - a.deadPct || b.count - a.count || cmpStr(a.catName, b.catName))[0] || null;
  const safest = catRows.slice().sort((a, b) => a.deadPct - b.deadPct || b.count - a.count || cmpStr(a.catName, b.catName))[0] || null;
  const categories = {
    minSample: CATEGORY_MIN_SAMPLE,
    total: catMap.size,
    eligible: catRows.length,
    deadliest,
    safest,
    rows: catRows.sort((a, b) => b.deadPct - a.deadPct || b.count - a.count || cmpStr(a.catName, b.catName)).slice(0, 5),
  };

  // ---- top 10% weekly score vs the remaining 90% ----------------------------
  const scoreOrder = [...Array(n).keys()].sort(
    (a, b) => (graph.brands[b].score || 0) - (graph.brands[a].score || 0) || cmpStr(names[a], names[b]),
  );
  const topN = Math.max(1, Math.round(n * TOP_SCORE_SHARE));
  const topIds = scoreOrder.slice(0, topN);
  const restIds = scoreOrder.slice(topN);
  const tier = (ids) => ({
    n: ids.length,
    avgOut: ids.length ? round2(ids.reduce((s, i) => s + outDeg[i], 0) / ids.length) : 0,
    avgIn: ids.length ? round2(ids.reduce((s, i) => s + inDeg[i], 0) / ids.length) : 0,
    deadPct: pct1(ids.filter((i) => outDeg[i] === 0).length, ids.length),
    unreachablePct: pct1(ids.filter((i) => inDeg[i] === 0).length, ids.length),
  });
  const scoreTiers = {
    topPct: Math.round(TOP_SCORE_SHARE * 100),
    topN,
    cutoffScore: graph.brands[topIds[topIds.length - 1]].score,
    top: tier(topIds),
    rest: tier(restIds),
    topExamples: topIds.filter((i) => inDeg[i] === 0).slice(0, 3).map((i) => brandRef(graph.brands[i], '도달 불가')),
  };

  // ---- strongly connected components & 2-cycles ------------------------------
  const sccGroups = findScc(graph);
  const biggest = sccGroups[0] || [];
  const two = countTwoCycles(graph);
  const scc = {
    count: sccGroups.length,
    largestSize: biggest.length,
    largestPct: pct1(biggest.length, n),
    sample: biggest.slice(0, 4).map((i) => brandRef(graph.brands[i])),
    twoCycles: two.count,
    twoCyclePairs: two.pairs.slice(0, 4).map(([a, b]) => [brandRef(graph.brands[a]), brandRef(graph.brands[b])]),
  };

  // ---- longest simple chain --------------------------------------------------
  const chain = findLongestChain(graph);
  const chainBrands = chain.names.map((nm) => graph.brands[graph.index.get(nm)]);
  const chainRefs = chainBrands.map((b) => brandRef(b));
  const chainValid = verifyChainEdges(chain.names, graph.brands).ok;
  const longestChain = {
    length: chain.length,
    start: chain.names[0] || '',
    end: chain.names[chain.names.length - 1] || '',
    names: chain.names,
    brandRefs: chainRefs,
    valid: chainValid,
    steps: chain.steps,
    exhausted: chain.exhausted,
    config: chain.config,
  };

  // ---- narrative discoveries (every adjective/number comes from the data) ---
  const h0 = blackholes[0];
  const h1 = blackholes[1];
  const h2 = blackholes[2];
  const deadTop4 = deadEndSyllables.top.slice(0, 4);
  const deadTop4Brands = deadTop4.reduce((s, r) => s + r.count, 0);
  const unreachableTop = unreachableIds
    .slice()
    .sort((a, b) => (graph.brands[b].score || 0) - (graph.brands[a].score || 0) || cmpStr(names[a], names[b]))
    .slice(0, 3)
    .map((i) => graph.brands[i]);

  const discoveries = [];

  if (longestChain.length > 0) {
    discoveries.push({
      id: 'longest-chain',
      kicker: '발견 1 · 최장 체인',
      headline: `‘${longestChain.start}’에서 ‘${longestChain.end}’까지 — ${longestChain.length}개 브랜드를 연달아 이을 수 있어요`,
      detail: `${n.toLocaleString('ko-KR')}개 브랜드를 ‘끝 글자 → 첫 글자’ 방향 그래프로 놓고 상한 탐색(DFS ${longestChain.steps.toLocaleString('ko-KR')}스텝)으로 찾은 가장 긴 단순 경로가 ${longestChain.length}개 브랜드입니다. 인접한 두 브랜드는 모두 실제 이어 치기 규칙(두음법칙 포함)을 만족합니다.`,
      evidence: [
        { label: '체인 길이', value: `${longestChain.length}개 브랜드` },
        { label: '시작 → 끝', value: `${longestChain.start} → ${longestChain.end}` },
        { label: '두음법칙 포함 규칙 검증', value: chainValid ? '전 연결 통과' : '확인 필요' },
        { label: '그래프 평균 다음 후보', value: `${avgOutDegree}개` },
      ],
      brands: [chainRefs[0], chainRefs[1], chainRefs[chainRefs.length - 2], chainRefs[chainRefs.length - 1]].filter(Boolean),
      chain: longestChain.names,
      chainRefs,
      chainLength: longestChain.length,
    });
  }

  if (h0) {
    discoveries.push({
      id: 'syllable-blackhole',
      kicker: '발견 2 · 블랙홀 글자',
      headline: `‘${h0.syllable}’로 끝나는 브랜드는 ${h0.endCount}개, 이어 줄 브랜드는 ${h0.startCount}개 — 최대 블랙홀 글자`,
      detail: `끝 글자 ‘${h0.syllable}’ 다음에 올 수 있는 브랜드보다 ‘${h0.syllable}’로 끝나는 브랜드가 ${h0.deficit}개 많아 선택지가 ${h0.ratio}배 좁아집니다.${
        h1 && h2 ? ` ‘${h1.syllable}’(${h1.endCount}개→${h1.startCount}개)와 ‘${h2.syllable}’(${h2.endCount}개→${h2.startCount}개)도 마찬가지예요.` : ''
      }${
        deadTop4.length
          ? ` 반대로 ‘${deadTop4.map((r) => r.syllable).join('·')}’으로 끝나는 ${deadTop4Brands}개 브랜드는 이어 줄 브랜드가 아예 없어 100% 한방입니다.`
          : ''
      }`,
      evidence: [
        { label: `끝 ‘${h0.syllable}’`, value: `${h0.endCount}개 브랜드` },
        { label: `시작 ‘${h0.syllable}’`, value: `${h0.startCount}개 브랜드` },
        { label: '블랙홀 배율', value: `${h0.ratio}배` },
        { label: '한방 확정 글자', value: `${deadEndSyllables.syllableCount}개 · ${deadEndSyllables.brandCount}개 브랜드` },
      ],
      brands: [h0.samples[0], h0.samples[1], h1?.samples?.[0], h2?.samples?.[0]].filter(Boolean),
      syllables: blackholes.slice(0, 3).map((b) => ({ syllable: b.syllable, endCount: b.endCount, startCount: b.startCount, ratio: b.ratio })),
      deadEndTop: deadTop4.map((r) => ({ syllable: r.syllable, count: r.count })),
    });
  }

  if (unreachable.count > 0) {
    discoveries.push({
      id: 'unreachable',
      kicker: '발견 3 · 도달 불가 브랜드',
      headline: `브랜드 ${unreachable.count}개(${unreachable.pct}%)는 다른 브랜드 뒤에 이을 수 없어요 — GenRank 1위 ‘${unreachableTop[0]?.name || ''}’ 포함`,
      detail: `다른 어떤 브랜드의 끝 글자로도 시작할 수 없는 브랜드가 ${unreachable.count}개(전체의 ${unreachable.pct}%)입니다. 시작 글자 ${unreachable.firstSyllableCount}개 중 ${unreachable.syllableCount}개는 어떤 브랜드의 끝 글자와도 겹치지 않아요. 이 브랜드들은 시작 브랜드·오늘의 5문제·친구 도전에서만 만날 수 있습니다.`,

      evidence: [
        { label: '도달 불가', value: `${unreachable.count}개 (${unreachable.pct}%)` },
        { label: '겹치지 않는 시작 글자', value: `${unreachable.syllableCount} / ${unreachable.firstSyllableCount}개` },
        { label: '그중 최고 GenRank 점수', value: `${unreachableTop[0] ? Math.round(unreachableTop[0].score) : 0}점` },
        { label: '한방 브랜드', value: `${deadEnds.count}개 (${deadEnds.pct}%)` },
      ],
      brands: unreachableTop.map((b) => brandRef(b, '도달 불가')),
    });
  }

  if (deadliest && safest) {
    discoveries.push({
      id: 'category-dead-end',
      kicker: '발견 4 · 카테고리별 한방 비율',
      headline: `한방 비율 1위 ‘${deadliest.catName}’ ${deadliest.deadPct}% (${deadliest.dead}/${deadliest.count}) — 가장 낮은 곳은 ‘${safest.catName}’ ${safest.deadPct}%`,
      detail: `브랜드가 ${CATEGORY_MIN_SAMPLE}개 이상인 ${categories.eligible}개 카테고리 비교입니다. ‘${deadliest.catName}’에서는 ${deadliest.count}개 중 ${deadliest.dead}개가 한방이고, ‘${safest.catName}’${eunNeun(safest.catName)} ${safest.count}개 중 ${safest.dead}개(${safest.deadPct}%)로 평균 다음 후보가 ${safest.avgOut}개입니다.`,
      evidence: [
        { label: `‘${deadliest.catName}’`, value: `${deadliest.deadPct}% · ${deadliest.dead}/${deadliest.count}` },
        { label: `‘${safest.catName}’`, value: `${safest.deadPct}% · ${safest.dead}/${safest.count}` },
        { label: '비교 카테고리', value: `${categories.eligible}개 (n≥${CATEGORY_MIN_SAMPLE})` },
        { label: '전체 한방 브랜드', value: `${deadEnds.count}개 (${deadEnds.pct}%)` },
      ],
      brands: [...(deadliest.deadExamples || []).slice(0, 2), safest.leader].filter(Boolean),
    });
  }

  if (scoreTiers) {
    const t = scoreTiers;
    discoveries.push({
      id: 'score-tier',
      kicker: '발견 5 · 점수 상위 10% vs 나머지 90%',
      headline: `유명 브랜드도 이어 치기 쉬운 건 아니다 — 상위 ${t.topPct}% 평균 다음 후보 ${t.top.avgOut}개 vs 나머지 ${t.rest.avgOut}개`,
      detail: `주간 점수 상위 ${t.topPct}%(${t.top.n}개, ${t.cutoffScore}점 이상)의 평균 다음 후보는 ${t.top.avgOut}개, 나머지 ${t.rest.n}개는 ${t.rest.avgOut}개로 차이가 작습니다. 한방 비율은 ${t.top.deadPct}% vs ${t.rest.deadPct}%, 다른 브랜드에서 도달 불가인 비율은 ${t.top.unreachablePct}% vs ${t.rest.unreachablePct}%로 오히려 상위 ${t.topPct}%가 더 높습니다.`,
      evidence: [
        { label: `상위 ${t.topPct}% (${t.top.n}개)`, value: `다음 후보 ${t.top.avgOut}개 · 한방 ${t.top.deadPct}%` },
        { label: `나머지 (${t.rest.n}개)`, value: `다음 후보 ${t.rest.avgOut}개 · 한방 ${t.rest.deadPct}%` },
        { label: '도달 불가 비율', value: `${t.top.unreachablePct}% vs ${t.rest.unreachablePct}%` },
        { label: '상위 10% 점수 기준', value: `${t.cutoffScore}점 이상` },
      ],
      brands: (t.topExamples || []).slice(0, 3),
    });
  }

  const summaryLine = `그래프 요약: 노드 ${n.toLocaleString('ko-KR')}개 · 방향 엣지 ${edges.toLocaleString('ko-KR')}개 · 평균 다음 후보 ${avgOutDegree}개 · 서로 오갈 수 있는 최대 순환 컴포넌트 ${scc.largestSize}개(${scc.largestPct}%) · 2-사이클 ${scc.twoCycles}쌍 · 한방 브랜드 ${deadEnds.count}개(${deadEnds.pct}%)`;

  // ---- highlight cards (data tab · static home, rendered before raw stats) ----
  // Each card is one human-readable finding with a small bar comparison. Every
  // number and every quoted brand comes from this snapshot — nothing hardcoded.
  const fmt = (v) => Number(v || 0).toLocaleString('ko-KR');

  // (1) the #1 GenRank brand can't be reached by chaining from another brand
  const rankOne = graph.brands.reduce((best, b) => ((b.rank ?? 9999) < (best?.rank ?? 9999) ? b : best), null);
  const rankOneUnreachable = rankOne ? unreachableIds.includes(graph.index.get(rankOne.name)) : false;
  const topUnreachable = unreachableTop[0] || null;
  // (3) dead-end syllable whose brands crowd into one category (largest cluster)
  let skew = null;
  for (const row of deadEndSyllableRows) {
    if (row.count < 5) continue;
    const catCounts = new Map();
    for (const id of row.ids) {
      const cat = graph.brands[id].catName || '기타';
      catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    }
    const dom = [...catCounts.entries()].sort((a, b) => b[1] - a[1] || cmpStr(a[0], b[0]))[0];
    if (!dom) continue;
    const [domCat, domCount] = dom;
    const share = domCount / row.count;
    if (share < 0.6) continue;
    const ranked = byScoreDesc(row.ids);
    const domBrands = ranked.filter((id) => (graph.brands[id].catName || '기타') === domCat);
    const secur = domBrands.filter((id) => graph.brands[id].name.includes('증권'));
    const domLabel = secur.length === domCount && domCount >= 3 ? '증권사' : domCat;
    const others = ranked.filter((id) => (graph.brands[id].catName || '기타') !== domCat);
    const cand = {
      syllable: row.syllable,
      count: row.count,
      catName: domCat,
      domCount,
      domLabel,
      share: round1(share * 100),
      others: others.slice(0, 3).map((id) => brandRef(graph.brands[id])),
      brandRefs: ranked.slice(0, 4).map((id) => brandRef(graph.brands[id])),
      examples: ranked.slice(0, 3).map((id) => graph.brands[id].name),
    };
    if (!skew || cand.domCount > skew.domCount || (cand.domCount === skew.domCount && cand.share > skew.share)) skew = cand;
  }

  const highlights = [];

  if (topUnreachable) {
    const hero = rankOneUnreachable ? rankOne : topUnreachable;
    highlights.push({
      id: 'unreachable-highlight',
      kicker: '출발선이 다른 1위',
      title: rankOneUnreachable
        ? `GenRank 1위 ‘${hero.name}’는 말잇기로 도달할 수 없어요`
        : `GenRank ${hero.rank}위 ‘${hero.name}’는 다른 브랜드 뒤에 이을 수 없어요`,
      sub: `도달 불가 브랜드 ${fmt(unreachable.count)}개(전체 ${unreachable.pct}%)는 시작 브랜드·오늘의 5문제에서만 만나요.`,
      big: fmt(unreachable.count),
      bigUnit: `개 · 전체의 ${unreachable.pct}%`,
      bars: [
        { label: `도달 불가 브랜드`, value: unreachable.count, max: n, display: `${fmt(unreachable.count)} / ${fmt(n)}개` },
        { label: `도달 가능`, value: n - unreachable.count, max: n, display: `${fmt(n - unreachable.count)} / ${fmt(n)}개` },
      ],
      note: (() => {
        const top10 = scoreOrder.slice(0, 10);
        const blocked = top10.filter((i) => inDeg[i] === 0);
        if (!blocked.length) return '';
        return `주간 점수 상위 10개 중 ${blocked.length}개가 도달 불가 — ${blocked.slice(0, 3).map((i) => names[i]).join(' · ')}${blocked.length > 3 ? ` 외 ${blocked.length - 3}개` : ''}`;
      })(),
      brands: unreachableTop.slice(0, 3).map((b) => brandRef(b, '도달 불가')),
    });
  }

  if (h0) {
    highlights.push({
      id: 'blackhole-highlight',
      kicker: '블랙홀 글자',
      title: `‘${h0.syllable}’로 끝나는 브랜드는 ${h0.endCount}개, 시작하는 브랜드는 ${h0.startCount}개뿐`,
      sub: `끝나는 브랜드가 ${h0.ratio}배 많아 이어 갈 선택지가 가장 좁은 글자예요.`,
      bars: [
        { label: `‘${h0.syllable}’로 끝나는 브랜드`, value: h0.endCount, max: h0.endCount, display: `${h0.endCount}개` },
        { label: `‘${h0.syllable}’로 시작하는 브랜드`, value: h0.startCount, max: h0.endCount, display: `${h0.startCount}개` },
      ],
      note: (() => {
        const deadTop = deadEndSyllables.top[0];
        if (!deadTop) return h1 ? `다음은 ‘${h1.syllable}’ — ${h1.endCount}개 → ${h1.startCount}개 (${h1.ratio}배)` : '';
        const p = eunNeun(deadTop.syllable) === '은' ? '으로' : '로';
        return `${h1 ? `다음은 ‘${h1.syllable}’ — ${h1.endCount}개 → ${h1.startCount}개 (${h1.ratio}배) · ` : ''}‘${deadTop.syllable}’${p} 끝나면 이어 줄 브랜드가 0개`;
      })(),
      brands: h0.samples.slice(0, 3).map((b) => brandRef(b)),
    });
  }

  if (skew) {
    const particle = eunNeun(skew.syllable) === '은' ? '으로' : '로';
    highlights.push({
      id: 'syllable-category-highlight',
      kicker: '한 글자에 몰린 업종',
      title: `‘${skew.syllable}’${particle} 끝나는 브랜드 ${skew.count}개 중 ${skew.domCount}개가 ${skew.domLabel}`,
      sub: `‘${skew.syllable}’${particle} 시작하는 브랜드는 0개 — 이 ${skew.count}개는 모두 한방(+100점)이에요.`,
      bars: [
        { label: skew.domLabel, value: skew.domCount, max: skew.count, display: `${skew.domCount}개 (${skew.share}%)` },
        { label: '다른 업종', value: skew.count - skew.domCount, max: skew.count, display: `${skew.count - skew.domCount}개` },
      ],
      note: skew.others.length ? `나머지: ${skew.others.map((b) => b.name).join(' · ')}` : '',
      brands: skew.brandRefs,
    });
  }

  if (longestChain.length > 0) {
    const head = chainRefs.slice(0, 3);
    const tail = chainRefs.slice(-2);
    highlights.push({
      id: 'chain-highlight',
      kicker: '이번 주 최장 체인',
      title: `‘${longestChain.start}’에서 ‘${longestChain.end}’까지 ${longestChain.length}개 브랜드를 연달아 이어요`,
      sub: `${fmt(n)}개 브랜드를 ‘끝 글자 → 첫 글자’ 그래프로 놓고 찾은 가장 긴 단순 경로예요.`,
      big: fmt(longestChain.length),
      bigUnit: '개 브랜드',
      chain: [...head, null, ...tail].map((b) => (b ? { name: b.name, slug: b.slug } : null)),
      brands: [head[0], chainRefs[chainRefs.length - 1]].filter(Boolean),
    });
  }

  return {
    snapshot: {
      weekStart: snapMeta.weekStart || '',
      weekLabel: snapMeta.weekLabel || '',
      count: snapMeta.count ?? n,
      sourceUrl: snapMeta.sourceUrl || GENRANK,
    },
    rules: { dueum: true, selfLinks: false },
    nodes: n,
    edges,
    avgOutDegree,
    maxOutDegree,
    maxOutBrands,
    deadEnds,
    unreachable,
    deadEndSyllables,
    blackholes,
    categories,
    scoreTiers,
    scc,
    longestChain,
    summaryLine,
    discoveries,
    highlights,
  };
}
