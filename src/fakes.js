// 짝퉁 오타 브랜드 — handcrafted funny fakes for famous brands + a deterministic
// Hangul mutator for every other brand. Fakes must always be pure Hangul,
// differ from the real brand, never collide with each other, and never be an
// actual GenRank brand in the dataset.

import { CHO, JUNG, JONG, decompose, compose, isHangulWord } from './hangul.js';

// Curated fakes (keys must match public/data/brands.json exactly).
// Every entry is validated by tests: 2 unique pure-Hangul fakes, neither is a real brand.
export const CURATED_FAKES = {
  다이소: ['다잇소', '다없소'],
  무신사: ['무씬사', '무신싸'],
  쿠팡: ['쿠펑', '구팡'],
  올리브영: ['올리부영', '올리브양'],
  배달의민족: ['배달의민중', '배달의신족'],
  스타벅스: ['스타벅쓰', '스다벅스'],
  카카오뱅크: ['카카오뱅그', '카가오뱅크'],
  당근: ['당큰', '땅근'],
  이케아: ['이캐아', '이케야'],
  유니클로: ['유니클러', '윤니클로'],
  네이버: ['네이바', '내이버'],
  토스: ['토쓰', '도스'],
  나이키: ['나이끼', '나이기'],
  아디다스: ['아디다쓰', '아디닥스'],
  프라다: ['프래다', '프라따'],
  루이비통: ['루이비똥', '루이피통'],
  자라: ['짜라', '자나'],
  신한은행: ['신한은갱', '신핸은행'],
  우리은행: ['우리은갱', '우림은행'],
  하나은행: ['하나은갱', '한아은행'],
  토스뱅크: ['토스뱅그', '도스뱅크'],
  케이뱅크: ['케이뱅그', '게이뱅크'],
  카카오톡: ['카카오독', '카가오톡'],
  카카오페이: ['카카오폐이', '카가오페이'],
  카카오맵: ['카카오맺', '카가오맵'],
  쿠팡플레이: ['쿠팡플래이', '구팡플레이'],
  숨고: ['숨꼬', '숩고'],
  미소: ['미쏘', '미초'],
  캔바: ['캔빠', '갠바'],
  피그마: ['피그먀', '피크마'],
  노스페이스: ['노스페이쓰', '노스페에스'],
  닥스: ['닥쓰', '딱스'],
  캡컷: ['캡캇', '갭컷'],
  사람인: ['사람잉', '사랑인'],
  크몽: ['크목', '크봉'],
  위워크: ['위워그', '워위크'],
  티맵: ['티멥', '디맵'],
  삼다수: ['삼다쑤', '삼다주'],
  아마존: ['아마좐', '아마돈'],
  리디: ['리띠', '리찌'],
  파파고: ['파파꼬', '파파구'],
  업비트: ['업비뜨', '업피트'],
  하나투어: ['하나투워', '한아투어'],
  잡코리아: ['잡꼬리아', '잡코레아'],
  세븐일레븐: ['세븐일래븐', '세븐일레분'],
  하기스: ['하기쓰', '하기즈'],
  에듀윌: ['에듀월', '에주윌'],
  오늘의집: ['오늘에집', '오늘의짚'],
  직방: ['직빵', '징방'],
  뉴에라: ['뉴애라', '듀에라'],
  빗썸: ['빗섬', '빛썸'],
  아고다: ['아고따', '아꼬다'],
  템퍼: ['템뻐', '틈퍼'],
  룰루레몬: ['룰루래몬', '눌루레몬'],
  라코스테: ['라꼬스테', '라코스떼'],
  컴포즈커피: ['컴포즈커비', '컴포스커피'],
  메가커피: ['메가커비', '메카커피'],
  이마트: ['이마뜨', '이마츠'],
  설화수: ['설화쑤', '설화주'],
  클리오: ['끌리오', '크리오'],
  달바: ['달빠', '닫바'],
  토리든: ['토리뜬', '도리든'],
  커버낫: ['커버낮', '커보낫'],
  마뗑킴: ['마땡킴', '마뗑킵'],
  야놀자: ['야놀짜', '양놀자'],
  부킹닷컴: ['부낑닷컴', '부킹닷콤'],
  제주항공: ['제주항꽁', '제즈항공'],
  진에어: ['진에아', '진애어'],
  쏘카: ['쏘까', '소카'],
  일룸: ['일룹', '이룸'],
  리바트: ['리바뜨', '리바츠'],
  시몬스: ['시몬쓰', '시몬즈'],
  집닥: ['집딱', '짚닥'],
  위시켓: ['위시캣', '위시겟'],
  김과외: ['김과웨', '김꽈외'],
  콴다: ['콴따', '꽌다'],
  해커스: ['해커쓰', '해꺼스'],
  공단기: ['공딴기', '공단끼'],
  듀오링고: ['듀오링꼬', '듀오린고'],
  인프런: ['인쁘런', '인퍼런'],
  컬리: ['칼리', '커리'],
  테무: ['데무', '테모'],
  쉬인: ['쉬잉', '쉬안'],
  치지직: ['치지찍', '찌지직'],
  성심당: ['썽심당', '성심땅'],
  맘스터치: ['맘쓰터치', '맘스터지'],
  비비고: ['비비꼬', '비비구'],
  오뚜기: ['오뚜끼', '오뚜게'],
  풀무원: ['뿔무원', '풀모원'],
  청정원: ['정정원', '청정완'],
  테라: ['데라', '테래'],
  카스: ['까스', '카쓰'],
  코카콜라: ['코카꼴라', '코가콜라'],
  박카스: ['박카쓰', '박까스'],
  삼성: ['삼썽', '삼정'],
  기아: ['기야', '기어'],
  라인: ['라잉', '나인'],
  캐스퍼: ['캐스뻐', '캐스파'],
  제네시스: ['제네시쓰', '제네시즈'],
  벤츠: ['벤쓰', '벤즈'],
  레고: ['레꼬', '레구'],
  포켓몬: ['포케몬', '포겟몬'],
  에버랜드: ['에버랜두', '에벼랜드'],
  똑닥: ['똑탁', '독닥'],
  로얄캐닌: ['로얄캐닝', '로얄개닌'],
  토스증권: ['토스증궈', '도스증권'],
  삼성화재: ['삼성화째', '삼썽화재'],
  현대해상: ['현대해쌍', '현대헤상'],
  삼성생명: ['삼성생멍', '삼썽생명'],
  코웨이: ['꼬웨이', '코웨의'],
  한샘: ['한쌤', '한셈'],
  홈플러스: ['홈플러쓰', '홈쁠러스'],
  롯데마트: ['롯데마뜨', '로데마트'],
  빕스: ['빕쓰', '핍스'],
  버거킹: ['버거낑', '버꺼킹'],
  중고나라: ['중고나리', '쭝고나라'],
  옥션: ['옥숀', '옥썬'],
  에이블리: ['에이뿔리', '에이블니'],
  지그재그: ['지그째그', '찌그재그'],
  탑텐: ['탑뗀', '타텐'],
  언더아머: ['언더아마', '언더어머'],
  헤지스: ['헤지쓰', '해지스'],
  이니스프리: ['이니쓰프리', '이니스쁘리'],
  헤라: ['해라', '헤리'],
  라운드랩: ['라운드렙', '라운드랍'],
  에어비앤비: ['에어비엔비', '에어삐앤비'],
  모두투어: ['모두투워', '모두뚜어'],
  아시아나항공: ['아시아나항꽁', '아시어나항공'],
  롯데렌터카: ['롯데랜터카', '롯데렌터까'],
  삼성증권: ['삼성증꿘', '삼썽증권'],
  미래에셋증권: ['미래에셋증꿘', '미래에쌧증권'],
  키움증권: ['키움증꿘', '기움증권'],
  한국투자증권: ['한국투자증꿘', '한꾹투자증권'],
};

// ---- Syllable mutation tables ------------------------------------------------

// 초성 (initial) tense / aspirated swaps.
const CHO_SWAPS = {
  ㄱ: ['ㄲ', 'ㅋ'],
  ㄲ: ['ㄱ', 'ㅋ'],
  ㅋ: ['ㄱ', 'ㄲ'],
  ㄷ: ['ㄸ', 'ㅌ'],
  ㄸ: ['ㄷ', 'ㅌ'],
  ㅌ: ['ㄷ', 'ㄸ'],
  ㅂ: ['ㅃ', 'ㅍ'],
  ㅃ: ['ㅂ', 'ㅍ'],
  ㅍ: ['ㅂ', 'ㅃ'],
  ㅅ: ['ㅆ'],
  ㅆ: ['ㅅ'],
  ㅈ: ['ㅉ', 'ㅊ'],
  ㅉ: ['ㅈ', 'ㅊ'],
  ㅊ: ['ㅈ', 'ㅉ'],
};

// 중성 (vowel) swaps — natural Korean vowel confusions.
const JUNG_SWAPS = {
  ㅏ: ['ㅓ', 'ㅗ'],
  ㅓ: ['ㅏ', 'ㅗ'],
  ㅗ: ['ㅜ', 'ㅓ'],
  ㅜ: ['ㅗ', 'ㅡ'],
  ㅡ: ['ㅓ'],
  ㅐ: ['ㅔ'],
  ㅔ: ['ㅐ'],
  ㅕ: ['ㅑ'],
  ㅑ: ['ㅕ'],
  ㅚ: ['ㅟ', 'ㅙ'],
  ㅟ: ['ㅚ', 'ㅜ'],
  ㅘ: ['ㅙ', 'ㅝ'],
  ㅝ: ['ㅘ', 'ㅗ'],
  ㅢ: ['ㅣ'],
  ㅣ: ['ㅔ'],
};

// 종성 (final consonant) plausible swaps — `''` means no 받침.
const JONG_SWAPS = {
  '': ['ㅅ', 'ㄴ', 'ㅇ'],
  ㅅ: ['ㄷ', ''],
  ㄷ: ['ㅅ', ''],
  ㄴ: ['ㅁ', 'ㅇ'],
  ㅁ: ['ㄴ', 'ㅇ'],
  ㅇ: ['ㅁ', 'ㄴ'],
  ㄱ: ['ㄲ', ''],
  ㄲ: ['ㄱ'],
  ㅂ: ['ㅍ', ''],
  ㅍ: ['ㅂ'],
  ㄹ: ['ㄴ'],
  ㅈ: ['ㅊ'],
  ㅊ: ['ㅈ'],
};

const CHO_INDEX = new Map(CHO.map((s, i) => [s, i]));
const JUNG_INDEX = new Map(JUNG.map((s, i) => [s, i]));

function hash(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRng(seed) {
  let a = (typeof seed === 'string' ? hash(seed) : Number(seed) || 0) >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(array, rng) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** All plausible single-syllable mutations of one Hangul syllable. */
export function syllableVariants(ch) {
  const d = decompose(ch);
  if (!d) return [];
  const out = [];
  const seen = new Set([ch]);
  const add = (choIdx, jungIdx, jongIdx) => {
    const next = compose(choIdx, jungIdx, jongIdx);
    if (next !== ch && !seen.has(next)) {
      seen.add(next);
      out.push(next);
    }
  };
  for (const c of CHO_SWAPS[d.cho] || []) add(CHO_INDEX.get(c), d.jungIdx, d.jongIdx);
  for (const v of JUNG_SWAPS[d.jung] || []) add(d.choIdx, JUNG_INDEX.get(v), d.jongIdx);
  for (const t of JONG_SWAPS[d.jong] || []) add(d.choIdx, d.jungIdx, t === '' ? 0 : JONG.indexOf(t));
  return out;
}

/**
 * Deterministic mutate-candidates for a brand: mutates the last syllable first,
 * then middle syllables, keeping the first syllable identical whenever possible.
 * Excludes the real name and any real dataset brand.
 */
export function mutateFakeCandidates(name, allNames = new Set()) {
  const chars = [...name];
  const n = chars.length;
  if (n < 2) return [];
  const variantsByPos = chars.map((ch) => syllableVariants(ch));

  // Prefer the last syllable, then middle syllables; touch the first syllable last.
  const order = [];
  for (let i = n - 1; i >= 1; i -= 1) order.push(i);
  order.push(0);

  const out = [];
  const seen = new Set([name]);
  const tryPush = (candidate) => {
    if (seen.has(candidate)) return;
    if (!isHangulWord(candidate)) return;
    if (allNames.has(candidate)) return;
    seen.add(candidate);
    out.push(candidate);
  };

  // Single-syllable mutations (first syllable stays intact for multi-syllable names).
  for (const i of order) {
    for (const v of variantsByPos[i]) {
      const arr = chars.slice();
      arr[i] = v;
      tryPush(arr.join(''));
    }
  }

  // If one mutation is not enough, combine mutations on two syllables.
  if (out.length < 4) {
    for (let a = 0; a < order.length; a += 1) {
      for (let b = a + 1; b < order.length; b += 1) {
        const i = order[a];
        const j = order[b];
        for (const vi of variantsByPos[i]) {
          for (const vj of variantsByPos[j]) {
            const arr = chars.slice();
            arr[i] = vi;
            arr[j] = vj;
            tryPush(arr.join(''));
          }
        }
      }
    }
  }
  return out;
}

function isPureHangulWord(word) {
  return isHangulWord(word) && /^[가-힣]+$/.test(word);
}

/**
 * Two funny fake names for a real brand.
 * Curated dictionary first, deterministic Hangul mutator otherwise.
 * Guarantees 2 unique pure-Hangul fakes that are not the real brand, not any
 * real dataset brand, and not in `exclude`.
 */
export function buildFakeChoices(brandName, { allNames = new Set(), exclude = new Set() } = {}) {
  const name = typeof brandName === 'string' ? brandName : brandName?.name;
  if (!name) return [];
  const banned = new Set([name, ...allNames, ...exclude]);
  const ok = (candidate) => isPureHangulWord(candidate) && !banned.has(candidate);

  const picked = [];
  const curated = CURATED_FAKES[name];
  if (Array.isArray(curated)) {
    for (const fake of curated) {
      if (picked.length >= 2) break;
      if (picked.includes(fake)) continue;
      if (!ok(fake)) continue;
      picked.push(fake);
    }
  }
  if (picked.length >= 2) return picked;

  const random = seededRng(`fake:${name}`);
  const pool = mutateFakeCandidates(name, allNames).filter((f) => !picked.includes(f) && ok(f));
  // Prefer fakes that keep the first syllable intact so they read naturally.
  const keepFirst = pool.filter((f) => f[0] === name[0]);
  const preferred = keepFirst.length >= (2 - picked.length) ? keepFirst : pool;
  const shuffled = shuffle(preferred, random);
  for (const fake of shuffled) {
    if (picked.length >= 2) break;
    picked.push(fake);
  }
  if (picked.length < 2) {
    for (const fake of shuffle(pool, random)) {
      if (picked.length >= 2) break;
      if (!picked.includes(fake)) picked.push(fake);
    }
  }
  return picked.slice(0, 2);
}

export function hasCuratedFakes(name) {
  return Array.isArray(CURATED_FAKES[name]);
}

export const CURATED_COUNT = Object.keys(CURATED_FAKES).length;
