// Pure Hangul syllable helpers shared by the game engine and tests.

export const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
export const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
export const JONG = [
  '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ',
  'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ',
];

const CHO_INDEX = new Map(CHO.map((s, i) => [s, i]));
const JUNG_INDEX = new Map(JUNG.map((s, i) => [s, i]));

const L_TO_N = new Set([...'ㅏㅐㅗㅚㅜㅡ']);
const L_TO_ZERO = new Set([...'ㅑㅕㅖㅛㅠㅣ']);
const N_TO_ZERO = new Set([...'ㅑㅕㅖㅛㅠㅣ']);

export function isHangulSyllable(ch) {
  if (!ch) return false;
  const code = ch.codePointAt(0);
  return code >= 0xac00 && code <= 0xd7a3;
}

export function decompose(ch) {
  if (!isHangulSyllable(ch)) return null;
  const code = ch.codePointAt(0) - 0xac00;
  const choIdx = Math.floor(code / 588);
  const jungIdx = Math.floor((code % 588) / 28);
  const jongIdx = code % 28;
  return { choIdx, jungIdx, jongIdx, cho: CHO[choIdx], jung: JUNG[jungIdx], jong: JONG[jongIdx] };
}

export function compose(choIdx, jungIdx, jongIdx = 0) {
  return String.fromCodePoint(0xac00 + choIdx * 588 + jungIdx * 28 + jongIdx);
}

/**
 * 두음법칙 — the representative spelling a word-initial syllable may take:
 *   려→여, 리→이, 랴→야 ...  (ㄹ + ㅑ/ㅕ/ㅖ/ㅛ/ㅠ/ㅣ → ㅇ)
 *   로→노, 라→나, 루→누 ...  (ㄹ + ㅏ/ㅐ/ㅗ/ㅚ/ㅜ/ㅡ → ㄴ)
 *   녀→여, 뇨→요, 뉴→유, 니→이 ... (ㄴ + ㅑ/ㅕ/ㅖ/ㅛ/ㅠ/ㅣ → ㅇ)
 * Other syllables are returned unchanged.
 */
export function dueumSyllable(ch) {
  const d = decompose(ch);
  if (!d) return ch;
  let newCho = null;
  if (d.cho === 'ㄹ') {
    if (L_TO_ZERO.has(d.jung)) newCho = 'ㅇ';
    else if (L_TO_N.has(d.jung)) newCho = 'ㄴ';
  } else if (d.cho === 'ㄴ' && N_TO_ZERO.has(d.jung)) {
    newCho = 'ㅇ';
  }
  if (!newCho) return ch;
  return compose(CHO_INDEX.get(newCho), d.jungIdx, d.jongIdx);
}

/** True when two syllables can link in a word chain. */
export function syllablesMatch(a, b, dueum = true) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (!dueum) return false;
  return dueumSyllable(a) === dueumSyllable(b);
}

/** 초성 string: '브랜드' → 'ㅂㄹㄷ'. Non-Hangul characters are kept as-is. */
export function choseongOf(word) {
  let out = '';
  for (const ch of String(word || '')) {
    const d = decompose(ch);
    out += d ? d.cho : ch;
  }
  return out;
}

export function stripSpaces(value) {
  return String(value ?? '').replace(/\s+/g, '');
}

export function isHangulWord(word) {
  return /^[가-힣]{2,}$/.test(word);
}
