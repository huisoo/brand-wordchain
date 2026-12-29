import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  dueumSyllable,
  syllablesMatch,
  choseongOf,
  decompose,
  isHangulWord,
} from '../src/hangul.js';
import {
  createEngine,
  createSession,
  createRng,
  rankDelta,
  familiarityWeight,
  TURN_SECONDS,
  MAX_HEARTS,
  DEAD_END_BONUS,
  CHOICE_COUNT,
} from '../src/engine.js';
import {
  CURATED_FAKES,
  CURATED_COUNT,
  buildFakeChoices,
  mutateFakeCandidates,
  hasCuratedFakes,
  syllableVariants,
} from '../src/fakes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(
  readFileSync(join(__dirname, '..', 'public', 'data', 'brands.json'), 'utf-8'),
);
const engine = createEngine(dataset.brands);
const byName = new Map(dataset.brands.map((b) => [b.name, b]));
const allNames = new Set(dataset.brands.map((b) => b.name));
const PURE_HANGUL = /^[가-힣]{2,}$/;

test('dataset: metadata, size and integrity', () => {
  assert.equal(dataset.source, 'GenRank.com');
  assert.equal(dataset.sourceUrl, 'https://www.genrank.com/ko-kr');
  assert.equal(dataset.language, 'ko');
  assert.equal(dataset.weekStart, '2026-12-27');
  assert.equal(dataset.weekLabel, '2026-53주');
  assert.ok(dataset.methodologyVersion);
  assert.ok(dataset.generatedAt);
  assert.equal(dataset.count, dataset.brands.length);
  assert.ok(dataset.count >= 900 && dataset.count <= 1400, `count ${dataset.count} out of range`);

  const names = new Set();
  for (const b of dataset.brands) {
    assert.match(b.name, /^[가-힣]{2,8}$/, `bad name: ${b.name}`);
    assert.ok(!names.has(b.name), `duplicate name: ${b.name}`);
    names.add(b.name);
    assert.ok(b.url.startsWith('https://www.genrank.com/ko-kr/e/'), `bad url: ${b.name}`);
    assert.ok(b.catUrl.startsWith('https://www.genrank.com/ko-kr/c/'), `bad catUrl: ${b.name}`);
    assert.equal(typeof b.rank, 'number');
    assert.equal(typeof b.score, 'number');
    assert.equal(typeof b.catName, 'string');
    assert.ok(b.catName.length > 0);
  }

  // Non-brand entities must not be present.
  for (const bad of ['푸들', '말티즈', '일본어', '영어', '방탄소년단', '임영웅', '서울', '부산', '법무법인']) {
    assert.ok(!names.has(bad), `non-brand leaked: ${bad}`);
  }
});

test('dataset: stats match the engine', () => {
  const s = dataset.stats;
  const deadCount = dataset.brands.filter((b) => engine.isDeadEnd(b.name)).length;
  assert.equal(s.deadEnds, deadCount);
  assert.ok(s.chainablePct >= 65 && s.chainablePct <= 95);
  assert.ok(s.bridgePuzzles > 10000);
  assert.ok(s.slots > 500);
});

test('hangul: dueum rules', () => {
  assert.equal(dueumSyllable('리'), '이');
  assert.equal(dueumSyllable('로'), '노');
  assert.equal(dueumSyllable('력'), '역');
  assert.equal(dueumSyllable('녀'), '여');
  assert.equal(dueumSyllable('뉴'), '유');
  assert.equal(dueumSyllable('라'), '나');
  assert.equal(dueumSyllable('량'), '양');
  assert.equal(dueumSyllable('쿠'), '쿠');
  assert.equal(dueumSyllable('팡'), '팡');
  assert.equal(dueumSyllable('A'), 'A');

  assert.equal(syllablesMatch('로', '노', true), true);
  assert.equal(syllablesMatch('노', '로', true), true);
  assert.equal(syllablesMatch('려', '여', true), true);
  assert.equal(syllablesMatch('리', '이', true), true);
  assert.equal(syllablesMatch('로', '노', false), false);
  assert.equal(syllablesMatch('로', '로', false), true);
  assert.equal(syllablesMatch('로', '리', true), false);
  assert.equal(syllablesMatch('', '로', true), false);
});

test('hangul: decomposition, choseong, word validation', () => {
  assert.deepEqual(
    { cho: decompose('팡').cho, jung: decompose('팡').jung, jong: decompose('팡').jong },
    { cho: 'ㅍ', jung: 'ㅏ', jong: 'ㅇ' },
  );
  assert.equal(decompose('A'), null);
  assert.equal(choseongOf('브랜드'), 'ㅂㄹㄷ');
  assert.equal(choseongOf('쿠팡'), 'ㅋㅍ');
  assert.equal(isHangulWord('쿠팡'), true);
  assert.equal(isHangulWord('쿠팡1'), false);
  assert.equal(isHangulWord('쿠'), false);
});

test('familiarity: weights favor high-score short brand names', () => {
  const w = (name) => familiarityWeight(byName.get(name));
  assert.ok(w('카카오뱅크') >= 20 && w('다이소') >= 20, 'famous brands get the top tier');
  assert.ok(w('무신사') > w('아벤느오떼르말'), 'short mid-tier brand beats an obscure long name');
  assert.ok(w('카카오뱅크') > w('스타벅스'));
  assert.ok(w('오십케이') <= 0.25, 'obscure low-score brand stays tiny');
  // Name length penalizes long compound names at the same score.
  assert.ok(familiarityWeight({ name: '가나다라마바', score: 500 }) < familiarityWeight({ name: '가나다', score: 500 }));
});

test('chain: start brand picker favors recognizable brands and never opens on a dead end', () => {
  const rng = createRng('fam-test-seed');
  const opens = Array.from({ length: 200 }, () => engine.pickStartBrand({ rng }));
  for (const s of opens) {
    assert.ok(s.name.length <= 5, `${s.name} too long`);
    assert.ok((s.score || 0) >= 80, `${s.name} score ${s.score}`);
    const used = new Set([s.name]);
    const options = engine.candidatesFor(s.name[s.name.length - 1], { used });
    const live = options.filter((o) => o.name !== s.name
      && engine.candidatesFor(o.name[o.name.length - 1], { used: new Set([s.name, o.name]) }).length > 0);
    assert.ok(live.length >= 1, `${s.name} has no live follow-up`);
  }
  const familiar = opens.filter((b) => b.score >= 100).length;
  assert.ok(familiar / opens.length >= 0.85, `only ${familiar}/${opens.length} familiar openings`);
});

test('fakes: curated dictionary has 60+ famous brands with 2 clean funny fakes each', () => {
  assert.ok(CURATED_COUNT >= 60, `only ${CURATED_COUNT} curated brands`);
  for (const [real, fakes] of Object.entries(CURATED_FAKES)) {
    assert.ok(byName.has(real), `curated key not in dataset: ${real}`);
    assert.ok(Array.isArray(fakes) && fakes.length === 2, `${real} must have 2 fakes`);
    assert.equal(new Set(fakes).size, 2, `${real} has duplicate fakes: ${fakes}`);
    for (const fake of fakes) {
      assert.match(fake, PURE_HANGUL, `${real} → bad fake: ${fake}`);
      assert.notEqual(fake, real);
      assert.ok(!allNames.has(fake), `fake collides with a real brand: ${real} → ${fake}`);
    }
  }
  // The inspiration examples.
  assert.deepEqual(buildFakeChoices('다이소'), ['다잇소', '다없소']);
  assert.deepEqual(CURATED_FAKES['다이소'], ['다잇소', '다없소']);
  assert.equal(hasCuratedFakes('다이소'), true);
  assert.equal(hasCuratedFakes('아벤느오떼르말'), false);
  for (const [real, [a, b]] of Object.entries(CURATED_FAKES)) {
    assert.deepEqual(buildFakeChoices(real, { allNames }), [a, b], `${real} must return the curated fakes`);
  }
});

test('fakes: every dataset brand gets 2 unique, pure-Hangul, non-real fakes', () => {
  for (const b of dataset.brands) {
    const fakes = buildFakeChoices(b.name, { allNames });
    assert.equal(fakes.length, 2, `${b.name} fakes: ${JSON.stringify(fakes)}`);
    assert.equal(new Set(fakes).size, 2, `${b.name} duplicate fakes: ${JSON.stringify(fakes)}`);
    for (const fake of fakes) {
      assert.match(fake, PURE_HANGUL, `${b.name} → bad fake: ${fake}`);
      assert.notEqual(fake, b.name, `${b.name} equals its fake`);
      assert.ok(!allNames.has(fake), `${b.name} → fake collides with a real brand: ${fake}`);
    }
    // deterministic
    assert.deepEqual(buildFakeChoices(b.name, { allNames }), fakes);
  }
});

test('fakes: Hangul mutator keeps the first syllable when possible and never echoes the real brand', () => {
  let keepPossible = 0;
  for (const b of dataset.brands) {
    if (hasCuratedFakes(b.name)) continue;
    const pool = mutateFakeCandidates(b.name, allNames);
    assert.ok(pool.length >= 2, `${b.name} has only ${pool.length} mutate candidates`);
    assert.ok(pool.every((f) => PURE_HANGUL.test(f) && f !== b.name && !allNames.has(f)));
    const keepFirst = pool.filter((f) => f[0] === b.name[0]);
    if (keepFirst.length >= 2) {
      keepPossible += 1;
      const [a, c] = buildFakeChoices(b.name, { allNames });
      assert.equal(a[0], b.name[0], `${b.name} → ${a} changed the first syllable`);
      assert.equal(c[0], b.name[0], `${b.name} → ${c} changed the first syllable`);
    }
  }
  assert.ok(keepPossible > 0, 'expected mutator brands with first-syllable-preserving fakes');
});

test('fakes: mutator never produces a real dataset brand even when the natural variant is taken', () => {
  // '이케아' curated; pick a non-curated brand and exclude its default fakes.
  const brand = dataset.brands.find((b) => !hasCuratedFakes(b.name) && b.name.length >= 3);
  const [a, b] = buildFakeChoices(brand.name, { allNames });
  const next = buildFakeChoices(brand.name, { allNames, exclude: new Set([a]) });
  assert.equal(next.length, 2);
  assert.notEqual(next[0], a);
  assert.notEqual(next[1], a);
  assert.equal(new Set(next).size, 2);
  assert.ok(next.every((f) => !allNames.has(f) && f !== brand.name));
  assert.ok(b.length >= 2);
});

test('fakes: syllable variants come from natural Hangul swaps (no raw jamo)', () => {
  const variants = syllableVariants('소');
  assert.ok(variants.includes('쏘'));
  assert.ok(variants.includes('서'));
  assert.ok(variants.includes('솟'));
  assert.ok(variants.every((v) => /^[가-힣]$/.test(v)));
  assert.ok(!variants.includes('소'));
  assert.deepEqual(syllableVariants('A'), []);
});

test('turn: 3-choice builder returns 1 valid real brand + 2 unique fake typos', () => {
  const used = new Set();
  const syllables = ['다', '소', '스', '카', '토', '올', '이', '네', '무', '쿠', '당', '리'];
  for (let i = 0; i < 60; i += 1) {
    const syllable = syllables[i % syllables.length];
    const rng = createRng(`turn-seed-${i}`);
    const turn = engine.buildTurn(syllable, { used, rng });
    assert.ok(turn, `no turn for ${syllable}`);
    assert.equal(turn.choices.length, CHOICE_COUNT);
    assert.deepEqual(turn.choices.map((c) => c.id), ['A', 'B', 'C']);
    const names = turn.choices.map((c) => c.name);
    assert.equal(new Set(names).size, 3, `duplicate choice names: ${names}`);
    const reals = turn.choices.filter((c) => c.isReal);
    assert.equal(reals.length, 1, 'exactly one real brand');
    assert.equal(reals[0].brand.name, turn.real.name);
    assert.equal(syllablesMatch(turn.real.name[0], syllable, true), true, `${turn.real.name} must start with ${syllable}`);
    const fakes = turn.choices.filter((c) => !c.isReal);
    assert.equal(fakes.length, 2);
    for (const f of fakes) {
      assert.equal(f.brand, null);
      assert.match(f.name, PURE_HANGUL);
      assert.notEqual(f.name, turn.real.name);
      assert.ok(!allNames.has(f.name), `fake is a real brand: ${f.name}`);
    }
    assert.deepEqual([...turn.fakes].sort(), fakes.map((f) => f.name).sort());
    // deterministic for the same seed
    const replay = engine.buildTurn(syllable, { used, rng: createRng(`turn-seed-${i}`) });
    assert.deepEqual(replay.choices, turn.choices);
  }
});

test('turn: real brand pick is familiarity-weighted, not an obscure rank-30 brand', () => {
  const rng = createRng('turn-fam-seed');
  const picks = [];
  const poolWeights = [];
  for (let i = 0; i < 200; i += 1) {
    const syllable = dataset.brands[i % dataset.brands.length].name.slice(-1);
    const used = new Set();
    const cands = engine.candidatesFor(syllable, { used });
    if (!cands.length) continue;
    const turn = engine.buildTurn(syllable, { used, rng });
    picks.push(turn.real);
    poolWeights.push(...cands.map(familiarityWeight));
  }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  assert.ok(picks.length > 100);
  const familiar = picks.filter((b) => b.score >= 60).length / picks.length;
  assert.ok(familiar >= 0.75, `only ${(familiar * 100).toFixed(0)}% of real picks are familiar`);
  assert.ok(mean(picks.map(familiarityWeight)) > mean(poolWeights) * 1.5);
});

test('turn: respects used brands and returns null when no candidate remains', () => {
  const all = engine.candidatesFor('다', { used: new Set() });
  assert.ok(all.length > 0);
  const used = new Set(all.map((b) => b.name));
  assert.equal(engine.buildTurn('다', { used }), null);
});

test('turn: 두음법칙 toggle changes eligible real brands', () => {
  // Find a syllable that only links through 두음법칙 (no strict brand starts with it,
  // but a dueum variant does).
  let syllable = null;
  let strictOnly = null;
  for (const b of dataset.brands) {
    const last = b.name[b.name.length - 1];
    if (dueumSyllable(last) === last) continue;
    const strict = engine.candidatesFor(last, { used: new Set(), dueum: false });
    const loose = engine.candidatesFor(last, { used: new Set(), dueum: true });
    if (strict.length === 0 && loose.length > 0) {
      syllable = last;
      strictOnly = loose[0];
      break;
    }
  }
  assert.ok(syllable, 'expected a dueum-only syllable in the dataset');
  assert.ok(strictOnly);
  assert.equal(engine.buildTurn(syllable, { used: new Set(), dueum: false, rng: createRng('x') }), null);
  const turn = engine.buildTurn(syllable, { used: new Set(), dueum: true, rng: createRng('x') });
  assert.ok(turn);
  assert.equal(syllablesMatch(turn.real.name[0], syllable, true), true);
  assert.equal(syllablesMatch(turn.real.name[0], syllable, false), false);
});

test('scoring: base + rank + combo + time bonuses with caps', () => {
  assert.deepEqual(engine.scoreCorrect({ brand: { rank: 1 }, combo: 1, remainingSec: 12 }), {
    total: 45, base: 10, rankBonus: 20, comboBonus: 5, timeBonus: 10,
  });
  assert.equal(engine.scoreCorrect({ brand: { rank: 10 }, combo: 2, remainingSec: 8 }).total, 10 + 12 + 10 + 5);
  assert.equal(engine.scoreCorrect({ brand: { rank: 30 }, combo: 3, remainingSec: 5 }).total, 10 + 6 + 15 + 5);
  assert.equal(engine.scoreCorrect({ brand: { rank: 80 }, combo: 20, remainingSec: 1 }).total, 10 + 3 + 50 + 0);
  assert.equal(DEAD_END_BONUS, 100);
  assert.equal(TURN_SECONDS, 15);
  assert.equal(MAX_HEARTS, 3);
  assert.equal(CHOICE_COUNT, 3);
});

test('session: opens with a start brand, 3 hearts and a 3-choice turn', () => {
  const session = createSession(engine, { seed: 'session-open' });
  const { state } = session;
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'choosing');
  assert.equal(state.hearts, MAX_HEARTS);
  assert.equal(state.chain.length, 1);
  assert.equal(state.chain[0].role, 'start');
  assert.equal(state.turn.choices.length, 3);
  assert.equal(state.turn.syllable, state.chain[0].brand.name.slice(-1));
  assert.equal(state.score, 0);
  assert.equal(session.dueum, true);
});

test('session: picking the real brand scores, grows combo and chains from its last syllable', () => {
  // Pick a seed whose opening real brand still has follow-ups (not a 한방).
  let session = null;
  for (let i = 0; i < 200; i += 1) {
    const candidate = createSession(engine, { seed: `session-correct-${i}` });
    if (!candidate.state.turn.deadEnd) {
      session = candidate;
      break;
    }
  }
  assert.ok(session, 'expected a non-dead-end opening seed');
  const { state } = session;
  const turn = state.turn;
  const realIdx = turn.choices.findIndex((c) => c.isReal);
  const reveal = session.pick(realIdx, { remainingSec: 12 });
  assert.equal(reveal.correct, true);
  assert.equal(reveal.deadEnd, false);
  assert.equal(reveal.real.name, turn.real.name);
  assert.equal(state.hearts, MAX_HEARTS);
  assert.equal(state.combo, 1);
  assert.equal(state.correct, 1);
  assert.equal(state.turns, 1);
  assert.equal(state.phase, 'revealed');
  const chainLast = state.chain[state.chain.length - 1];
  assert.equal(chainLast.role, 'player');
  assert.equal(chainLast.brand.name, turn.real.name);
  assert.equal(state.score, reveal.points + reveal.bonus);
  assert.ok(reveal.points > 0);
  const scoreAfterFirst = state.score;

  // Picking again while revealed is ignored.
  assert.equal(session.pick(0, { remainingSec: 5 }), null);

  session.advance();
  assert.equal(state.status, 'playing');
  assert.equal(state.phase, 'choosing');
  assert.equal(state.turn.syllable, chainLast.brand.name.slice(-1));
  const nextRealIdx = state.turn.choices.findIndex((c) => c.isReal);
  session.pick(nextRealIdx, { remainingSec: 12 });
  assert.equal(state.combo, 2);
  assert.ok(state.score > scoreAfterFirst);
  assert.equal(state.maxCombo, 2);
});

test('session: wrong fake tap loses a heart, reveals the real brand and resets combo', () => {
  const session = createSession(engine, { seed: 'session-wrong' });
  const { state } = session;
  // First a correct pick to build a combo.
  session.pick(state.turn.choices.findIndex((c) => c.isReal), { remainingSec: 12 });
  session.advance();
  if (state.status !== 'playing') return;
  const before = state.score;
  const turn = state.turn;
  const fakeIdx = turn.choices.findIndex((c) => !c.isReal);
  const fakeName = turn.choices[fakeIdx].name;
  const reveal = session.pick(fakeIdx, { remainingSec: 8 });
  assert.equal(reveal.correct, false);
  assert.equal(reveal.timedOut, false);
  assert.equal(reveal.pickedName, fakeName);
  assert.equal(reveal.real.name, turn.real.name);
  assert.equal(state.hearts, MAX_HEARTS - 1);
  assert.equal(state.combo, 0);
  assert.equal(state.wrong, 1);
  assert.equal(state.score, before);
  assert.equal(state.phase, 'revealed');
  assert.equal(state.history.at(-1).pickedName, fakeName);
  assert.equal(state.history.at(-1).real.name, turn.real.name);
  const missed = state.chain.filter((c) => c.role === 'missed').at(-1);
  assert.ok(missed);
  assert.equal(missed.brand.name, turn.real.name);
  assert.equal(session.fooledFake(), fakeName);

  session.advance();
  if (state.status === 'playing') {
    assert.equal(state.phase, 'choosing');
    assert.equal(state.turn.syllable, state.chain.at(-1).brand.name.slice(-1));
  }
});

test('session: three wrong picks end the game with summary stats and a funny share text', () => {
  const session = createSession(engine, { seed: 'session-gameover' });
  const { state } = session;
  const fooled = [];
  for (let i = 0; i < 3; i += 1) {
    if (state.status === 'over') break;
    assert.equal(state.phase, 'choosing');
    const turn = state.turn;
    const fakeIdx = turn.choices.findIndex((c) => !c.isReal);
    fooled.push(turn.choices[fakeIdx].name);
    const reveal = session.pick(fakeIdx, { remainingSec: 4 });
    assert.equal(reveal.gameOver, i === 2);
    session.advance();
  }
  assert.equal(state.hearts, 0);
  assert.equal(state.status, 'over');
  assert.equal(state.phase, 'over');
  assert.equal(state.wrong, 3);
  assert.equal(state.history.length, 3);
  assert.equal(session.accuracy(), 0);
  assert.equal(session.fooledFake(), fooled[2]);
  const share = session.shareText();
  assert.match(share, /^브랜드 말잇기 0연속! · 0점 · .+에 속았어요 · 출처: GenRank\.com$/);
  assert.ok(share.includes(fooled[2]));
  // advance() after game over is a no-op
  assert.equal(session.advance(), 'over');
});

test('session: timeout costs a heart, reveals the real brand and ends after 3 timeouts', () => {
  const session = createSession(engine, { seed: 'session-timeout' });
  const { state } = session;
  for (let i = 0; i < 3; i += 1) {
    const turn = state.turn;
    const reveal = session.timeout();
    assert.equal(reveal.correct, false);
    assert.equal(reveal.timedOut, true);
    assert.equal(reveal.pickedName, null);
    assert.equal(reveal.real.name, turn.real.name);
    assert.equal(state.hearts, MAX_HEARTS - 1 - i);
    assert.equal(reveal.gameOver, i === 2);
    session.advance();
  }
  assert.equal(state.timeouts, 3);
  assert.equal(state.status, 'over');
  const share = session.shareText();
  assert.match(share, /한 번도 안 속았어요 · 출처: GenRank\.com$/);
});

test('session: 한방 (dead-end) bonus +100 and jump to a fresh popular seed brand', () => {
  // Find a seed whose opening turn has a dead-end real brand to pick.
  let session = null;
  let reveal = null;
  for (let i = 0; i < 400; i += 1) {
    const s = createSession(engine, { seed: `deadend-${i}` });
    const turn = s.state.turn;
    if (turn.deadEnd) {
      const before = s.state.score;
      reveal = s.pick(turn.choices.findIndex((c) => c.isReal), { remainingSec: 12 });
      if (reveal.correct && reveal.bonus === DEAD_END_BONUS) {
        session = s;
        break;
      }
    }
  }
  assert.ok(session, 'expected to find a dead-end opening turn');
  const { state } = session;
  assert.equal(reveal.deadEnd, true);
  assert.equal(reveal.bonus, 100);
  assert.equal(state.deadEnds, 1);
  assert.equal(state.score, reveal.points + 100);
  // Real brand followed by a fresh 'bonus' seed brand in the chain.
  const tail = state.chain.slice(-2);
  assert.equal(tail[0].role, 'player');
  assert.equal(tail[0].deadEnd, true);
  assert.equal(tail[0].bonus, 100);
  assert.equal(tail[1].role, 'bonus');
  assert.notEqual(tail[1].brand.name, tail[0].brand.name);
  assert.equal(state.hearts, MAX_HEARTS);

  session.advance();
  assert.equal(state.phase, 'choosing');
  assert.equal(state.turn.syllable, tail[1].brand.name.slice(-1));
});

test('session: 두음법칙 off keeps every chained move strictly matched', () => {
  const session = createSession(engine, { seed: 'strict-seed', dueum: false });
  const { state } = session;
  assert.equal(session.dueum, false);
  for (let i = 0; i < 8 && state.status === 'playing'; i += 1) {
    const turn = state.turn;
    assert.equal(syllablesMatch(turn.real.name[0], turn.syllable, false), true);
    session.pick(turn.choices.findIndex((c) => c.isReal), { remainingSec: 12 });
    session.advance();
  }
  const chain = state.chain;
  for (let i = 1; i < chain.length; i += 1) {
    if (chain[i].role !== 'player') continue;
    const prevName = chain[i - 1].brand.name;
    assert.equal(chain[i].brand.name[0], prevName[prevName.length - 1], `strict link broken: ${prevName} → ${chain[i].brand.name}`);
  }
  // Turning dueum on mid-session is reflected by the getter.
  session.setDueum(true);
  assert.equal(session.dueum, true);
});

test('session: share text describes streak, score, the fake that fooled the player and source', () => {
  const session = createSession(engine, { seed: 'share-seed' });
  const { state } = session;
  // One correct, then one wrong fake.
  const t1 = state.turn;
  session.pick(t1.choices.findIndex((c) => c.isReal), { remainingSec: 12 });
  session.advance();
  let fooled = null;
  if (state.status === 'playing') {
    const t2 = state.turn;
    const fakeIdx = t2.choices.findIndex((c) => !c.isReal);
    fooled = t2.choices[fakeIdx].name;
    session.pick(fakeIdx, { remainingSec: 6 });
  }
  assert.ok(fooled);
  const share = session.shareText();
  assert.ok(share.includes('브랜드 말잇기 1연속!'), share);
  assert.ok(share.includes(`${fooled}에 속았어요`), share);
  assert.ok(share.endsWith('출처: GenRank.com'), share);
  assert.ok(state.score > 0);
  assert.equal(session.accuracy(), Math.round((state.correct / state.turns) * 100));
});

test('helpers: rng determinism, rank delta, masked name', () => {
  const r1 = createRng('same');
  const r2 = createRng('same');
  for (let i = 0; i < 10; i += 1) {
    const v = r1();
    assert.equal(v, r2());
    assert.ok(v >= 0 && v < 1);
  }
  assert.notEqual(createRng('a')(), createRng('b')());

  assert.deepEqual(rankDelta({ rank: 2, prev: 5 }), { text: '▲3', dir: 'up' });
  assert.deepEqual(rankDelta({ rank: 5, prev: 2 }), { text: '▼3', dir: 'down' });
  assert.deepEqual(rankDelta({ rank: 2, prev: 2 }), { text: '–', dir: 'same' });
  assert.deepEqual(rankDelta({ rank: 2, prev: null }), { text: 'NEW', dir: 'new' });
});
