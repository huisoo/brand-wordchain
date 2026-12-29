# 브랜드 말잇기 — 다이소? 다잇소? 다없소?

GenRank.com 주간 한국어 브랜드 랭킹 **1,320개**로 노는 **삼지선다 끝말잇기**입니다.
앞 브랜드의 끝 글자로 시작하는 **진짜 GenRank 브랜드 1개**와 그럴듯한 **짝퉁 오타 2개**가 나오면,
**15초** 안에 진짜를 탭하는 게임입니다. 매주 월요일 09:00 KST에 GenRank API v2 스냅샷으로 데이터가 자동 갱신됩니다.

> **데이터 출처: [GenRank.com](https://www.genrank.com/ko-kr) (한국어 인덱스 · 2026-12-27 주간 · 2026-53주)**
> 모든 브랜드 카드는 GenRank.com의 실제 브랜드 페이지(`https://www.genrank.com/ko-kr/e/{slug}`)로 연결됩니다.

| 홈 (390px) | 짝퉁에 속았을 때 (390px) |
| --- | --- |
| ![홈 화면 모바일](verification/mobile-home.png) | ![오답 공개 모바일](verification/mobile-wrong.png) |

| 게임 종료 요약 (390px) | 데스크톱 홈 |
| --- | --- |
| ![요약 화면 모바일](verification/mobile-summary.png) | ![데스크톱 홈](verification/desktop-home.png) |

![OG 이미지 1200x630](public/og-image.png)

---

## 게임 규칙 — 삼지선다 끝말잇기

```
[시작 브랜드 "이케아"] → '아'로 시작 →  A 아고따   B 아고다(진짜!)   C 아꼬다  →  '다'로 시작 → ...
```

- **매 턴 3지선다**: 앞 브랜드의 마지막 글자로 시작하는 진짜 GenRank 브랜드 **1개** + 짝퉁 오타 **2개**. 15초 안에 진짜를 탭하면 이어집니다.
- **하트 3개 · 15초**: 짝퉁을 고르거나 시간이 지나면 **하트 -1 · 콤보 초기화**. 하트 3개가 모두 닳으면 게임 종료. (이동할 때마다 15초가 다시 채워집니다.)
- **점수**: `기본 10 + 카테고리 순위 보너스(1~3위 20 · 4~10위 12 · 11~30위 6 · 그 외 3) + 콤보×5(최대 50) + 시간 보너스(남은 10초 이상 10 · 5초 이상 5)`.
- **한방 보너스 +100**: 고른 진짜 브랜드의 끝 글자로 이을 브랜드가 이번 주 데이터에 없으면 **+100점**을 더하고, 새 인기 브랜드로 자동 점프해 런을 이어 갑니다.
- **정답 처리**: 진짜를 탭하면 **에메랄드**로 빛나고 점수·콤보가 오른 뒤 약 0.9초 뒤 다음 글자로 넘어갑니다. 체인 히스토리에는 카테고리·GenRank 순위·순위 변동·GenRank 링크가 붙습니다.
- **오답·시간 초과**: 고른 짝퉁은 **레드 워시**(`#FFEBEE`)로 강조되고 나머지 짝퉁은 흐려지며, 진짜 선택지(**그린 워시** `#E7F8F1`)와 `진짜는 ‘다이소’!` 카드(카테고리·순위·GenRank 링크)가 공개됩니다. `계속하기`를 누르면 진짜 브랜드의 끝 글자로 이어서 계속합니다.
- **두음법칙 토글**(기본 켜짐): `리→이 · 로→노 · 녀→여 · 랴→야` 처럼 바꿔 이어도 인정합니다. 끄면 다음 글자부터 엄격 매칭을 적용합니다.
- **유명 브랜드 우선**: 진짜 브랜드는 GenRank 주간 점수가 높고 이름이 짧은(2~5음절) 유명 브랜드가 먼저 나오도록 가중치를 둡니다(`카카오뱅크`, `이케아`, `다이소`, `올리브영`, `쿠팡`, `유니클로` …). 1,320개 전체 데이터는 연결성과 한방 판정에 그대로 씁니다.
- **게임 종료 요약**: 이은 브랜드 수, 최고 콤보, 정답률, 점수, 최고 기록(`localStorage`), 이어 온 진짜 브랜드 전체 목록(GenRank 링크 · 속은 짝퉁 표시), 그리고 공유 문구 복사.
- **공유 문구 예**: `브랜드 말잇기 12연속! · 480점 · 다잇소에 속았어요 · 출처: GenRank.com`

### 짝퉁 오타는 어떻게 만드나 (`src/fakes.js`)

1. **수제 짝퉁 사전 133개** — `public/data/brands.json`에 실제로 있는 유명 브랜드에 어감이 살아 있는 짝퉁 2개씩:
   - `다이소 → 다잇소, 다없소` · `무신사 → 무씬사, 무신싸` · `쿠팡 → 쿠펑, 구팡` · `올리브영 → 올리부영, 올리브양`
   - `배달의민족 → 배달의민중, 배달의신족` · `스타벅스 → 스타벅쓰, 스다벅스` · `카카오뱅크 → 카카오뱅그, 카가오뱅크` · `당근 → 당큰, 땅근`
   - `이케아 → 이캐아, 이케야` · `유니클로 → 유니클러, 윤니클로` · `네이버 → 네이바, 내이버` · `토스 → 토쓰, 도스` …
2. **한글 자모 변형기** — 사전에 없는 나머지 브랜드는 결정적(시드 = 브랜드 이름) 한글 변형 규칙으로 짝퉁을 만듭니다.
   - 초성 된소리·거센소리: `ㄱ↔ㄲ/ㅋ`, `ㄷ↔ㄸ/ㅌ`, `ㅂ↔ㅃ/ㅍ`, `ㅅ↔ㅆ`, `ㅈ↔ㅉ/ㅊ`
   - 중성 모음: `ㅏ↔ㅓ/ㅗ`, `ㅓ↔ㅏ/ㅗ`, `ㅗ↔ㅜ/ㅓ`, `ㅜ↔ㅗ/ㅡ`, `ㅡ↔ㅓ`, `ㅐ↔ㅔ`, `ㅕ↔ㅑ`, `ㅚ↔ㅟ/ㅙ` …
   - 종성 받침: `ㅅ↔ㄷ`, `ㄴ↔ㅁ`, `ㅇ↔ㅁ`, `ㄱ↔ㄲ`, 받침 없음↔`ㅅ/ㄴ/ㅇ` …
   - **첫 음절은 그대로 두고** 끝 음절 → 가운데 음절 순으로 바꿔 자연스럽게 읽히게 합니다.
   - 항상 순수 한글 2~8음절, 실제 브랜드와 다름, 짝퉁끼리 중복 없음, **데이터에 있는 실제 GenRank 브랜드와 겹치지 않음**을 보장합니다(전 1,320개 브랜드 대상 테스트).

### 화면 구성

- 모바일 우선(390px) **Toss-style Light Clean** UI — 쿨 그레이 캔버스(`#F2F4F6`), 화이트 소프트 라운드 카드(`#FFFFFF` · 20~24px · 1px `#E5E8EB` 헤어라인 · 미세한 그림자), 단일 블루 액센트(`#3182F6`), 텍스트 계층 `#191F28 / #4E5968 / #8B95A1`. 한국어 웹폰트 Pretendard(CDN) + 시스템 폴백, Black Han Sans·기울어진 스티커·두꺼운 검정 테두리 없음.
- 상태 색은 정답 공개·하트에만 사용: 진짜/정답 에메랄드(`#059669` · `#E7F8F1`), 오답·하트·5초 미만 타이머 레드(`#F04452` · `#FFEBEE`).
- 단일 모드: 탭 전환 없이 첫 화면에서 바로 3지선다 게임이 시작됩니다. 모바일 390×844에서 상태 바·이전 브랜드·문제·선택지 3개·두음법칙 토글이 스크롤 없이 한 화면에 들어옵니다.
- 헤더: 블루 `말` 로고 + `브랜드 말잇기` + 작은 회색 `2026-53주 · GenRank.com` 링크 + `규칙` 고스트 버튼. 하단에 `데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 주간)` 상시 노출.
- **규칙** 모달: 삼지선다 규칙·점수·하트·한방 보너스, 짝퉁 사전 133개 + 한글 변형기 설명, 이번 주 스냅샷, [GenRank API v2 문서](https://www.genrank.com/data/api) 링크.
- 데스크톱(≥980px)에서는 중앙 게임 카드(최대 520px) + 차분한 화이트 스냅샷 카드(1,320 브랜드 / 77.9% / 292 한방 / 133 사전)의 2단 레이아웃.
- SEO·OG 메타: `title`은 `브랜드 말잇기 — 다이소? 다잇소? 다없소?`, `description`, `og:title/description/image`, `twitter:card`, `canonical`, `theme-color`(`#F2F4F6`) → `index.html`. `favicon.svg`는 `#3182F6` 라운드 사각형 + 흰 `말`.

---

## 이번 주 데이터 (2026-12-27 · 2026-53주)

| 항목 | 값 |
| --- | ---: |
| 게임 브랜드 수 | **1,320** |
| 스냅샷 원본 수 (28개 카테고리 상위 100 + 리더) | 1,737 |
| 이어지는 브랜드 비율 (두음법칙 포함 / 엄격) | 77.9% / 76.4% |
| 고유 `(첫 글자, 끝 글자)` 조합 | 1,226 |
| 한방(막힘) 브랜드 | 292 |
| 수제 짝퉁 사전 브랜드 | 133 |
| `public/data/brands.json` 크기 | 434 KB (gzip 98 KB) |

### 정제 규칙 (`scripts/build_game_data.py`)

1. **카테고리**: `services-*`, `software-*`, `products-*`, `orgs-*`, `places-dining*`, `places-cafes/workspaces/entertainment/study-cafes/accommodations`, 레벨1 `services/products/software/organizations` 만 유지 → `content-*`, `events-*`, `concepts-*`, `animals-*`, `activities-*`, `digital-assets`, `digital-identities`, `places-cities/countries/travel-*` 등 제외.
2. **이름**: 순수 한글 2~8자, 중복 제거, 일반 개념(법무법인·방탈출·노래방·푸들 등)과 `…앱`·`…브랜드` 형태 제외.
3. **인지도**: GenRank 주간 점수 **30 이상**만 유지(페라가모·언더아머·젠틀몬스터·코카콜라 같은 유명 브랜드는 남고, 점수 낮은 개인 클리닉·소규모 식당은 탈락).
4. **정렬**: 주간 점수 내림차순 → 카테고리 순위 → 이름. 오프닝·진짜 브랜드 선택 가중치(`familiarityWeight`)가 이 점수와 이름 길이를 활용합니다.

> `weekLabel`은 GenRank의 주간 시작일(일요일, `weekStart`) 다음 날(월요일)의 ISO 주차로 계산합니다 (`2026-12-27` → 월요일 `2026-12-28` → `2026-53주`).

---

## 아키텍처

```
             [GenRank API v2]  (https://www.genrank.com/api/v2, Authorization: Bearer ***)
                    │
                    │ scripts/fetch_snapshot.py   ← GENRANK_API_KEY 는 env/Secret 에서만 읽음
                    │ /categories (리더 0콜) + 28개 카테고리 /rankings?language=ko&limit=100
                    │ 요청 간 2.2초 간격
                    ▼
        data/brands-snapshot.json  (1,737개, 커밋됨)
                    │
                    │ scripts/build_game_data.py   (카테고리·이름·점수 필터 + 연결성 통계)
                    ▼
        public/data/brands.json  (1,320개, 434 KB / gzip 98 KB, 커밋됨)
                    │
                    │ Vite 빌드가 dist/data/brands.json 으로 복사 (브라우저는 정적 JSON 만 fetch)
                    ▼
 ┌──────────────────────────── 브라우저 (Vite + vanilla ES modules) ────────────────────────────┐
 │  src/hangul.js   음절 분해 · 두음법칙 · 초성                                                   │
 │  src/fakes.js    수제 짝퉁 사전 133개 + 결정적 한글 자모 변형기                                  │
 │  src/engine.js   후보 탐색 · 유명도 가중치 · 3지선다 턴 생성 · 채점 · 세션(하트/한방/요약)        │
 │  src/ui/chain.js 삼지선다 게임 화면 · 15초 타이머 · 선택/공개 · 체인 스트립 · 요약                 │
 │  src/ui/dom.js   공통 HTML 조각 · 토스트 · 클립보드                                             │
 │  src/main.js     셸 · 데이터 로드 · 사이드 통계 · 규칙 모달                                       │
 │  src/styles.css  디자인 토큰 · 모바일 우선 레이아웃                                                │
 └──────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 주간 스냅샷 자동화

- `.github/workflows/update-snapshot.yml`
  - `schedule: 0 0 * * 1` (월요일 09:00 KST — GenRank의 일요일 주간 측정이 끝난 뒤) + 수동 `workflow_dispatch`
  - `scripts/fetch_snapshot.py` → `scripts/build_game_data.py` → `node --test tests/engine.test.mjs` → 변경 시 `public/data/brands.json`·`data/brands-snapshot.json` 커밋/푸시
  - API 키는 GitHub 저장소 **Secrets `GENRANK_API_KEY`** 에만 저장됩니다.

### 보안·출처 원칙

- `GENRANK_API_KEY`는 **코드·데이터·로그·git 이력 어디에도 기록하지 않습니다.** `fetch_snapshot.py`는 환경변수에서만 읽고 출력하지 않습니다.
- 브라우저는 GenRank API를 직접 호출하지 않습니다(CORS 없음). 매주 받아 둔 공개 스냅샷 `public/data/brands.json`만 서빙합니다.
- GenRank.com을 데이터 출처로 표기하고, 모든 브랜드 카드는 실제 GenRank 페이지로 연결합니다.
- API 문서: <https://www.genrank.com/data/api> · API 키 발급: <https://www.genrank.com/api-key>

---

## 로컬 실행

요구 사항: Node 20+ (테스트는 Node 24에서 검증), Python 3.12 (데이터 빌드·OG 이미지·UI 검증용, Pillow/Playwright는 선택).

```bash
cd work/brand-wordchain
npm install

npm run data       # public/data/brands.json 재생성 (data/brands-snapshot.json → 정제 + 통계 출력)
npm test           # node --test tests/engine.test.mjs  (25 tests)
npm run dev        # Vite 개발 서버
npm run build      # dist/ 정적 빌드
npm run preview    # dist/ 미리보기

# 선택: OG 이미지 재생성 (한글 폰트 필요 — --font-dir 또는 OG_FONT_DIR)
python3 scripts/make_og_image.py

# 선택: 빌드 결과 E2E 검증 (390x844 / 1280x800 Chromium, 스크린샷 → verification/)
python3 scripts/verify_ui.py

# 주간 스냅샷을 직접 갱신할 때 (키는 환경변수로만)
GENRANK_API_KEY=*** python3 scripts/fetch_snapshot.py
python3 scripts/build_game_data.py
```

### 테스트·검증 결과

- `node --test tests/engine.test.mjs`: **25/25 pass** — 데이터 무결성(1,320개, 한글 2~8자, 중복 없음, GenRank URL, 한방 292개), 두음법칙, 유명도 가중치, 수제 짝퉁 사전(133개 키 실재·짝퉁 2개·순수 한글·실제 브랜드 미충돌), 전 1,320개 브랜드 변형기(2개·중복 없음·첫 음절 유지·결정적), 3지선다 턴 빌더(진짜 1개+짝퉁 2개·시드 결정성·유명도 편향·두음법칙 옵션), 채점(기본·순위·콤보·시간 상한), 세션(시작·정답·짝퉁 오답·하트 0 종료·15초 타임아웃·한방 +100 점프·엄격 두음 체인·공유 문구).
- `npm run build`: 성공 — `dist/index.html` 2.77 kB, CSS 23.9 kB (gzip 5.0 kB), JS 42.1 kB (gzip 16.0 kB), `dist/data/brands.json` 434 KB, `dist/og-image.png` 1200×630.
- `python3 scripts/verify_ui.py`: **103/103 checks pass**, 콘솔 에러·페이지 에러·실패 요청·4xx/5xx **0건**.
  - 모바일 390×844: 탭 입력 없이 3지선다만으로 3턴 정답 탭(체인·콤보·점수·GenRank 링크·한방 배지 확인), 규칙 모달, 두음법칙 토글, 짝퉁 탭 1회(하트 -1·레드 워시·진짜 그린 워시 공개·`진짜는` 카드·GenRank 링크·콤보 초기화), 15초 타임아웃 1회(하트 -1), 짝퉁으로 하트 0 → 요약(이은 브랜드·최고 콤보·정답률·점수·최고 기록·6줄 되돌아보기·속은 짝퉁·공유 문구·복사 토스트·다시 도전), 가로 넘침 없음.
  - 데스크톱 1280×800: 2단 레이아웃, 사이드 통계(1,320 · 짝퉁 사전 133), 3지선다 카드 3개, 가로 넘침 없음.
  - `dist/og-image.png` 존재 및 1200×630 확인.
- 스크린샷: `verification/mobile-home.png`, `verification/mobile-wrong.png`, `verification/mobile-summary.png`, `verification/desktop-home.png`, `public/og-image.png`(1200×630).

---

## 프로젝트 구조

```
brand-wordchain/
├── index.html                    # SEO·OG 메타, Pretendard CDN, #app
├── vite.config.js                # base './', outDir dist
├── package.json
├── data/
│   ├── brands-snapshot.json      # 주간 스냅샷 원본 (커밋)
│   └── raw_categories.json       # 카테고리 메타 (gitignore, 없으면 fetch 시 재요청)
├── scripts/
│   ├── fetch_snapshot.py         # GenRank API v2 → brands-snapshot.json
│   ├── build_game_data.py        # 정제 + 연결성 통계 → public/data/brands.json
│   ├── make_og_image.py          # public/og-image.png (Pillow) — 삼지선다 배너
│   └── verify_ui.py              # Playwright E2E + 스크린샷
├── public/
│   ├── data/brands.json          # 게임 데이터 (1,320개, 커밋)
│   ├── og-image.png              # 1200×630
│   └── favicon.svg
├── src/
│   ├── main.js · styles.css
│   ├── hangul.js · fakes.js · engine.js
│   └── ui/dom.js · ui/chain.js
├── tests/engine.test.mjs         # node --test
├── verification/*.png            # UI 검증 스크린샷
└── .github/workflows/update-snapshot.yml
```

---

## 다음 단계 (배포 체크리스트)

이 저장소는 아직 로컬 Git 커밋 상태입니다. 공개 게시 전에 메인 에이전트가 사용자 확인을 받습니다.

1. GitHub 공개 저장소 생성 후 push (`brand-wordchain`).
2. Vercel 프로젝트 연결 — Framework: Vite, Build: `npm run build`, Output: `dist`.
3. GitHub 저장소 Secrets에 `GENRANK_API_KEY` 등록(주간 자동 갱신용).
4. 실제 배포 도메인이 `brand-wordchain.vercel.app`이 아니면 `index.html`의 `canonical`, `og:url`, `og:image`, `twitter:image` URL을 수정.
5. 선택: `workflow_dispatch`로 스냅샷 갱신 1회 수동 실행 확인.
6. 제출용 데모 영상: `다이소 / 다잇소 / 다없소` 같은 삼지선다 턴 정답 탭 → 짝퉁 탭 공개 → 한방 보너스 → 요약·공유.

### 대회 정보

- **GenRank.com Dev Contest 2027** (development track · 온라인 해커톤)
- 제출 마감: **2027-01-11 23:59 KST** · 결과 발표: **2027-01-19**
- 출품작 이름: **브랜드 말잇기 — 다이소? 다잇소? 다없소?** (`brand-wordchain`)
