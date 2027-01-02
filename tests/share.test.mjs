// v7 navigator.share 모바일 공유 시트 + 클립보드 폴백 — unit tests.
// Run: node --test tests/share.test.mjs  (or `npm test`)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { shareOrCopy } from '../src/ui/dom.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

const GLOBAL_KEYS = ['navigator', 'window', 'document'];

function snapshotGlobals() {
  return Object.fromEntries(GLOBAL_KEYS.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
}

function restoreGlobals(snap) {
  for (const key of GLOBAL_KEYS) {
    if (snap[key]) Object.defineProperty(globalThis, key, snap[key]);
    else delete globalThis[key];
  }
}

function setGlobal(key, value) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}

async function withEnv(env, fn) {
  const snap = snapshotGlobals();
  try {
    for (const key of GLOBAL_KEYS) {
      if (key in env) setGlobal(key, env[key]);
    }
    return await fn();
  } finally {
    restoreGlobals(snap);
  }
}

function clipboardMock() {
  const calls = [];
  return {
    calls,
    navigator: {
      clipboard: {
        writeText: async (text) => {
          calls.push(text);
        },
      },
    },
  };
}

function abortError() {
  const err = new Error('Share canceled');
  err.name = 'AbortError';
  return err;
}

// ===================== helper: shareOrCopy ==================================

test('v7 share: navigator.share 가 지원되면 OS 공유 시트를 호출하고 shared 를 돌려준다', async () => {
  const shareCalls = [];
  const clipboard = clipboardMock();
  const payload = {
    title: '브랜드 말잇기 도전장',
    text: '같은 5문제로 승부! 목표 120점',
    url: 'https://brand-wordchain.vercel.app/?challenge=20270102&target=120',
  };
  const result = await withEnv(
    {
      navigator: { ...clipboard.navigator, share: async (data) => { shareCalls.push(data); } },
      window: { isSecureContext: true },
    },
    () => shareOrCopy(payload),
  );
  assert.equal(result, 'shared');
  assert.deepEqual(shareCalls, [payload]);
  assert.equal(clipboard.calls.length, 0, 'shared path must not copy to clipboard');
});

test('v7 share: 값이 없는 필드는 share payload 에서 제외한다', async () => {
  const shareCalls = [];
  const result = await withEnv(
    {
      navigator: { share: async (data) => { shareCalls.push(data); } },
      window: { isSecureContext: true },
    },
    () => shareOrCopy({ title: '', text: '공유 문구만', url: undefined }),
  );
  assert.equal(result, 'shared');
  assert.deepEqual(shareCalls, [{ text: '공유 문구만' }]);
  assert.equal(Object.prototype.hasOwnProperty.call(shareCalls[0], 'title'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(shareCalls[0], 'url'), false);
});

test('v7 share: 사용자가 공유 시트를 닫으면(AbortError) 조용히 cancelled — 토스트·복사 폴백 없음', async () => {
  const clipboard = clipboardMock();
  let shareCount = 0;
  const result = await withEnv(
    {
      navigator: {
        ...clipboard.navigator,
        share: async () => {
          shareCount += 1;
          throw abortError();
        },
      },
      window: { isSecureContext: true },
    },
    () => shareOrCopy({ text: '공유 문구' }),
  );
  assert.equal(result, 'cancelled');
  assert.equal(shareCount, 1);
  assert.equal(clipboard.calls.length, 0, 'AbortError must not fall back to clipboard');
});

test('v7 share: AbortError 외 share 에러는 클립보드 복사로 폴백한다 (text → copied)', async () => {
  const clipboard = clipboardMock();
  const notAllowed = new Error('Not allowed');
  notAllowed.name = 'NotAllowedError';
  const result = await withEnv(
    {
      navigator: {
        ...clipboard.navigator,
        share: async () => {
          throw notAllowed;
        },
      },
      window: { isSecureContext: true },
    },
    () => shareOrCopy({ text: '브랜드 말잇기 3/5 · 120점' }),
  );
  assert.equal(result, 'copied');
  assert.deepEqual(clipboard.calls, ['브랜드 말잇기 3/5 · 120점']);
});

test('v7 share: share-challenge 용 copyText 를 주면 폴백 복사는 text 대신 copyText(URL)를 복사한다', async () => {
  const clipboard = clipboardMock();
  const url = 'https://brand-wordchain.vercel.app/?challenge=seeds&target=120';
  const result = await withEnv(
    {
      navigator: {
        ...clipboard.navigator,
        share: () => {
          throw new TypeError('share data unsupported');
        },
      },
      window: { isSecureContext: true },
    },
    () => shareOrCopy({ title: '브랜드 말잇기 도전장', text: '같은 5문제로 승부! 목표 120점', url, copyText: url }),
  );
  assert.equal(result, 'copied');
  assert.deepEqual(clipboard.calls, [url]);
});

test('v7 share: navigator.share 미지원이면 기존 클립보드 복사로 폴백한다 (copied)', async () => {
  const clipboard = clipboardMock();
  const result = await withEnv(
    {
      navigator: { clipboard: clipboard.navigator.clipboard },
      window: { isSecureContext: true },
    },
    () => shareOrCopy({ text: '복사 폴백 문구' }),
  );
  assert.equal(result, 'copied');
  assert.deepEqual(clipboard.calls, ['복사 폴백 문구']);
});

test('v7 share: 클립보드 복사까지 실패하면 failed 를 돌려준다', async () => {
  const result = await withEnv(
    {
      navigator: {
        clipboard: {
          writeText: async () => {
            throw new Error('clipboard denied');
          },
        },
      },
      window: { isSecureContext: true },
      document: undefined,
    },
    () => shareOrCopy({ text: '복사 실패 문구' }),
  );
  assert.equal(result, 'failed');
});

test('v7 share: shareOrCopy 인자가 비어 있으면 failed (빈 문자열 복사 시도 없음)', async () => {
  const clipboard = clipboardMock();
  const result = await withEnv(
    {
      navigator: clipboard.navigator,
      window: { isSecureContext: true },
    },
    () => shareOrCopy({}),
  );
  assert.equal(result, 'failed');
  assert.equal(clipboard.calls.length, 0);
});

// ===================== UI wiring ============================================

test('v7 share wiring: dom.js exports shareOrCopy and handlers use it with existing toast tone', () => {
  const domSrc = readFileSync(join(ROOT, 'src', 'ui', 'dom.js'), 'utf-8');
  for (const needle of [
    'export async function shareOrCopy',
    "err.name === 'AbortError'",
    "return 'cancelled'",
    "return 'shared'",
    "return ok ? 'copied' : 'failed'",
    'copyText != null',
  ]) {
    assert.ok(domSrc.includes(needle), `dom.js missing ${needle}`);
  }

  const chainSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain.js'), 'utf-8');
  for (const needle of [
    'shareOrCopy({ text })',
    "title: '브랜드 말잇기 도전장'",
    'copyText: url',
    "if (result === 'shared') toast('공유했어요.');",
    "else if (result === 'copied') toast('공유 문구를 복사했어요.');",
    "else if (result === 'failed') toast('복사하지 못했어요. 문구를 길게 눌러 복사해 주세요.');",
    'else if (result === \'copied\') toast(`도전장 링크를 복사했어요 — ',
    'else if (result === \'failed\') toast(`링크를 복사하지 못했어요: ${url}`, 5000);',
  ]) {
    assert.ok(chainSrc.includes(needle), `chain.js missing ${needle}`);
  }
  assert.equal(chainSrc.includes('copyToClipboard'), false, 'chain.js should route sharing through shareOrCopy');

  const calcSrc = readFileSync(join(ROOT, 'src', 'ui', 'chain-calc.js'), 'utf-8');
  for (const needle of [
    'shareOrCopy({ text })',
    "if (result === 'shared')",
    "else if (result === 'copied')",
    "else if (result === 'failed')",
  ]) {
    assert.ok(calcSrc.includes(needle), `chain-calc.js missing ${needle}`);
  }
  assert.equal(calcSrc.includes('copyToClipboard'), false, 'chain-calc.js should route sharing through shareOrCopy');
});
