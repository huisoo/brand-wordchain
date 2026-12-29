# 브랜드 말잇기 — 다이소? 다잇소? 다없소?

> **진짜 브랜드 1개 vs 짝퉁 2개 — GenRank 1,320개 브랜드 끝말잇기**
> GenRank.com 주간 한국어 브랜드 랭킹 스냅샷으로 노는 **삼지선다 끝말잇기**입니다.
> 앞 브랜드의 끝 글자로 시작하는 **진짜 GenRank 브랜드 1개**와 그럴듯한 **짝퉁 오타 2개**가 나오면, **15초** 안에 진짜를 탭하는 게임입니다.

**라이브:** <https://brand-wordchain.vercel.app> · **저장소:** <https://github.com/huisoo/brand-wordchain>

| | |
| --- | --- |
| **데이터 출처** | [GenRank.com](https://www.genrank.com/ko-kr) (한국어 인덱스 · **2026-12-27 / 2026-53주** · `language=ko` · methodology v7.3) |
| **브랜드별 도감 페이지** | `/b/{slug}` 정적 페이지 **1,320개** — 예: [`/b/다이소`](https://brand-wordchain.vercel.app/b/다이소) |
| **자동 갱신** | GitHub Actions `.github/workflows/update-snapshot.yml` — 매주 월요일 09:00 KST (`cron: '0 0 * * 1'`) |
| **모든 브랜드 링크** | 각 브랜드의 실제 GenRank 페이지(`https://www.genrank.com/ko-kr/e/{slug}`)로 연결 |

| 홈 390px (v2) | 게임 종료 요약 — 이번 판 데이터 + 다음 행동 |
| --- | --- |
| ![홈 화면 모바일](verification/v2-mobile-home.png) | ![요약 화면 모바일](verification/v2-mobile-summary.png) |

| 오늘의 5문제 결과 | 내 브랜드 도감 |
| --- | --- |
| ![오늘의 5문제](verification/v2-mobile-daily.png) | ![내 브랜드 도감](verification/v2-mobile-collection.png) |

| 이번 주 데이터 인사이트 | 브랜드 도감 페이지 `/b/다이소` |
| --- | --- |
| ![이번 주 데이터](verification/v2-mobile-insights.png) | ![브랜드 페이지](verification/v2-brand-page.png) |

![OG 이미지 1200x630](public/og-image.png)

---

## 게임 모드 (첫 화면 상단 탭)

| 모드 | 설명 |
| --- | --- |
| **무한 도전** | 삼지선다 끝말잇기. 하트 3개·15초, 한방 보너스 +100점. |
| **오늘의 5문제** | KST 날짜로 정해지는 데일리 5문제 스프린트. **연속 도전 일수(streak)**, 다음 문제까지 **HH:MM:SS 카운트다운**, **🟩🟥 이모지 그리드** 공유. 같은 날짜에는 누구나 같은 문제를 풉니다. |
| **내 도감** | 플레이하며 만난 진짜 브랜드를 이 기기(localStorage)에 **마스터 / 속음 / 한방**으로 기록. `N / 1,320` 진행률·카테고리별 진행 바·검색·필터. 카드 → `/b/{slug}` 도감 페이지 + GenRank.com. |
| **이번 주 데이터** | 스냅샷에서 직접 계산한 **순위 상승 TOP 5**, **허브 글자 TOP 5**(가장 많이 끝나는/시작하는 글자), **카테고리 분포 TOP 8**, **1,320개 브랜드 검색**. 모든 항목에 GenRank.com 링크와 측정 주간 표기. |

### 무한 도전 규칙 — 삼지선다 끝말잇기

```
[시작 브랜드 "이케아"] → '아'로 시작 →  A 아고따   B 아고다(진짜!)   C 아꼬다  →  '다'로 시작 → ...
```

- **매 턴 3지선다**: 앞 브랜드의 마지막 글자로 시작하는 진짜 GenRank 브랜드 **1개** + 짝퉁 오타 **2개**. 15초 안에 진짜를 탭하면 이어집니다.
- **하트 3개 · 15초**: 짝퉁을 고르거나 시간이 지나면 **하트 -1 · 콤보 초기화**. 하트 3개가 모두 닳으면 게임 종료.
- **점수**: `기본 10 + 카테고리 순위 보너스(1~3위 20 · 4~10위 12 · 11~30위 6 · 그 외 3) + 콤보×5(최대 50) + 시간 보너스(남은 10초 이상 10 · 5초 이상 5)`.
- **한방 보너스 +100**: 고른 진짜 브랜드의 끝 글자로 이을 브랜드가 이번 주 데이터에 없으면 **+100점**을 더하고 새 인기 브랜드로 자동 점프해 런을 이어 갑니다.
- **정답 처리**: 진짜를 탭하면 **에메랄드**로 빛나고 점수·콤보가 오른 뒤 약 0.9초 뒤 다음 글자로 넘어갑니다.
- **오답·시간 초과**: 고른 짝퉁은 **레드 워시**(`#FFEBEE`), 진짜 선택지(**그린 워시** `#E7F8F1`)와 `진짜는 ‘다이소’!` 카드(카테고리·순위·GenRank 링크)가 공개됩니다. `계속하기`를 누르면 진짜 브랜드의 끝 글자로 이어서 계속합니다.
- **두음법칙 토글**(기본 켜짐): `리→이 · 로→노 · 녀→여 · 랴→야` 처럼 바꿔 이어도 인정합니다.
- **유명 브랜드 우선**: 진짜 브랜드는 GenRank 주간 점수가 높고 이름이 짧은(2~5음절) 유명 브랜드가 먼저 나오도록 가중치를 둡니다. 1,320개 전체 데이터는 연결성과 한방 판정에 그대로 씁니다.

### 결과 화면 — 이어 할 행동 장치 (v2)

한 판이 끝나면(`하트 소진`, `오늘의 5문제 완료`, `집중 도전 완료`):

1. **이번 판에서 발견한 GenRank 데이터** 카드 — 이번 판에 실제로 나온 브랜드로 계산한 사실 5가지. 모두 `/b/{slug}` 내부 링크 + GenRank.com 링크 + 측정 주간 표기.
   - **이번 판 최고 상승**: 만난 브랜드 중 지난주 대비 카테고리 순위가 가장 많이 오른 곳 (`지난주 25위 → 이번 주 19위 ▲6`). 상승이 없으면 하락/변동으로 대체.
   - **한방 브랜드**: 이번 판에서 만난 한방 브랜드 개수와 이름.
   - **최다 카테고리**: 이번 판에서 가장 많이 나온 카테고리와 비율.
   - **이어 치기 후보**: 이번 판 브랜드 뒤 평균 다음 후보 수 + 가장 좁은 연결.
   - **평균 주간 점수**: 이번 판에서 만난 진짜 브랜드의 평균 점수.
2. **틀린 브랜드 다시 도전** — 방금 틀린 브랜드만 모아 바로 재도전 (드릴 세션).
3. **약한 카테고리 집중 도전** — 이번 판에서 가장 많이 틀린 카테고리(없으면 최다 카테고리)의 브랜드로 5문제 드릴.
4. **오늘의 5문제 도전 / 다시 도전** — 데일리·새 판으로 바로 이어 가기.
5. **공유 문구 복사** — 예: `브랜드 말잇기 12연속! · 480점 · 다잇소에 속았어요 · 출처: GenRank.com`, 데일리는 `🟩🟥🟩🟩🟥 3/5 · 420점 · 연속 3일`.

### 짝퉁 오타는 어떻게 만드나 (`src/fakes.js`)

1. **수제 짝퉁 사전 133개** — 유명 브랜드에 어감 살아 있는 짝퉁 2개씩:
   - `다이소 → 다잇소, 다없소` · `무신사 → 무씬사, 무신싸` · `쿠팡 → 쿠펑, 구팡` · `올리브영 → 올리부영, 올리브양`
   - `배달의민족 → 배달의민중, 배달의신족` · `스타벅스 → 스타벅쓰, 스다벅스` · `카카오뱅크 → 카카오뱅그, 카가오뱅크` · `당근 → 당큰, 땅근`
   - `이케아 → 이캐아, 이케야` · `유니클로 → 유니클러, 윤니클로` · `네이버 → 네이바, 내이버` · `토스 → 토쓰, 도스` …
2. **한글 자모 변형기** — 나머지 브랜드는 결정적(시드 = 브랜드 이름) 한글 변형 규칙으로 짝퉁을 만듭니다(초성 된소리·거센소리, 중성 모음, 종성 받침, 첫 음절은 유지).
   - 항상 순수 한글 2~8음절, 실제 브랜드와 다름, 짝퉁끼리 중복 없음, **데이터에 있는 실제 GenRank 브랜드와 겹치지 않음**을 전 1,320개 브랜드 대상 테스트로 보장합니다.

---

## 검색 노출 · SSG 구조 (v2)

빌드는 `vite build && node scripts/prerender.mjs` 두 단계입니다. `scripts/prerender.mjs`가 빌드 산출물을 읽어 **정적 HTML**을 생성합니다.

1. **`dist/index.html` (홈, 서버 응답 원문에 콘텐츠 포함)**
   - 실제 `<h1>브랜드 말잇기</h1>`, 첫 화면 한 줄 소개(`진짜 브랜드 1개 vs 짝퉁 2개 — GenRank 1,320개 브랜드 끝말잇기`), 삼지선다 예시 턴, **이번 주 대표 체인**(실제 이어지는 브랜드 5개: 유니클로 → 노스페이스 → 스포애니 → 이케아 → 아임웹, 각 `/b/{slug}` + GenRank.com 링크), 스냅샷 통계, 순위 상승 TOP 5, 허브 글자, **브랜드 도감 디렉터리(전체 1,320개 `<a href="/b/{slug}">`)**, 카테고리 링크, 이번 주 데이터 인사이트, **FAQ**, 출처·측정 주간 푸터(`데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 / 2026-53주)`).
   - JSON-LD `WebSite` + `FAQPage`. JS가 부팅하면 같은 `#app`에 게임 UI를 렌더링합니다(JS 없이도 콘텐츠가 보이는 no-JS 검증 포함).
2. **브랜드별 정적 SEO 페이지 `dist/b/{slug}/index.html` — 전 1,320개**
   - 브랜드명(`<h1>`), 카테고리, GenRank 순위, 지난주 대비 변동(`▲`/`▼`/`NEW`), 주간 점수, **한방(막힘) 여부**, 이어지는 다음 진짜 브랜드(내부 `/b/{slug}` 링크 + GenRank 링크), **짝퉁 오타 퀴즈 미리보기**(실제 짝퉁 2개), 같은 카테고리 브랜드, 직접 링크 `GenRank.com에서 ‘{브랜드}’ 실제 순위 보기`.
   - 페이지별 `title`/`description`/OG/Twitter, `canonical`, JSON-LD `WebPage` + `BreadcrumbList`, 측정 주간 표기.
3. **`dist/sitemap.xml`** (1,321 URL = 홈 + 브랜드 1,320) · **`dist/robots.txt`** (`Sitemap: …/sitemap.xml`)
4. **`vercel.json`** — `cleanUrls: true`, `trailingSlash: false` → `/b/{slug}`가 리다이렉트 없이 HTTP 200으로 정적 페이지를 서빙합니다. `/b/{slug}` 페이지는 `public/brand-page.css`만 사용하는 자체 완결 HTML입니다.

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
| 평균 주간 점수 | 127.6 |
| 카테고리 수 | 244 |
| `public/data/brands.json` 크기 | 434 KB (gzip 98 KB) |

### 데이터 인사이트 계산 방식 (`src/insights.js`, 전부 스냅샷에서 실시간 계산 — 하드코딩 수치 없음)

- **순위 상승 TOP 5**: `prev != null && prev <= 300 && prev - rank > 0`을 `prev - rank` 내림차순으로 5개. (지난주 300위 이내로 제한해 4,930위→94위 같은 이상치를 제외합니다. UI에 기준 표기.)
- **시작/끝 글자 허브 TOP 5**: `brands.json`의 이름 첫 글자/끝 글자 빈도 상위 5개와 대표 브랜드(그 글자에 해당하는 최고 점수 브랜드).
- **카테고리 분포 TOP 8**: `catName`별 브랜드 수·비율·평균 점수·1위 브랜드·GenRank 카테고리 링크.
- **이번 판 인사이트**(게임 종료 시): 그 판에 등장한 실제 브랜드·히스토리에서만 계산 — 최고 상승, 한방 브랜드, 최다 카테고리, 이어 치기 후보 수(엔진의 `candidatesFor`로 계산), 평균 주간 점수.

### 정제 규칙 (`scripts/build_game_data.py`)

1. **카테고리**: `services-*`, `software-*`, `products-*`, `orgs-*`, `places-dining*`, `places-cafes/workspaces/entertainment/study-cafes/accommodations`, 레벨1 `services/products/software/organizations` 만 유지.
2. **이름**: 순수 한글 2~8자, 중복 제거, 일반 개념과 `…앱`·`…브랜드` 형태 제외.
3. **인지도**: GenRank 주간 점수 **30 이상**만 유지.
4. **정렬**: 주간 점수 내림차순 → 카테고리 순위 → 이름. 오프닝·진짜 브랜드 선택 가중치(`familiarityWeight`)가 점수와 이름 길이를 활용합니다.

> `weekLabel`은 GenRank의 주간 시작일(일요일, `weekStart`) 다음 날(월요일)의 ISO 주차 (`2026-12-27` → `2026-53주`).

---

## 아키텍처

```
             [GenRank API v2]  (https://www.genrank.com/api/v2, Authorization: Bearer ***)
                    │
                    │ scripts/fetch_snapshot.py   ← GENRANK_API_KEY 는 env/Secret 에서만 읽음
                    │ /categories + 28개 카테고리 /rankings?language=ko&limit=100
                    ▼
        data/brands-snapshot.json  (1,737개, 커밋됨)
                    │
                    │ scripts/build_game_data.py   (카테고리·이름·점수 필터 + 연결성 통계)
                    ▼
        public/data/brands.json  (1,320개, 434 KB / gzip 98 KB, 커밋됨)
                    │
                    ├─ vite build ───────────────────────────────────────────────┐
                    │   dist/assets/index-*.js  (vanilla ES modules)             │
                    │   dist/data/brands.json                                     │
                    │                                                             │
                    └─ node scripts/prerender.mjs ───────────────────────────────┤
                        dist/index.html  (정적 홈: 히어로·대표 체인·도감 디렉터리·FAQ·JSON-LD)
                        dist/b/{slug}/index.html × 1,320
                        dist/sitemap.xml · dist/robots.txt
                                                                                ▼
 ┌──────────────────────────── 브라우저 (Vite + vanilla ES modules, no framework) ────────────────────────────┐
 │  src/hangul.js    음절 분해 · 두음법칙 · 초성                                                              │
 │  src/fakes.js     수제 짝퉁 사전 133개 + 결정적 한글 자모 변형기                                            │
 │  src/engine.js    후보 탐색 · 유명도 가중치 · 3지선다 턴 · 채점 · 세션(infinite / daily / drill)            │
 │  src/daily.js     KST 날짜 키 · 결정적 5문제 선택 · streak · 카운트다운 · 이모지 그리드                     │
 │  src/insights.js  주간 인사이트 · 이번 판 인사이트 · 카테고리 드릴 선택                                     │
 │  src/collection.js 내 브랜드 도감 모델(localStorage 파싱/기록/검색)                                         │
 │  src/ui/chain.js  게임 화면 · 타이머 · 공개 · 요약(인사이트 카드 + 후속 CTA)                                │
 │  src/ui/collection.js · src/ui/insights.js · src/ui/dom.js                                                   │
 │  src/main.js      셸 · 탭(무한/데일리/도감/데이터) · 해시 라우팅 · 모달 · 오류/빈 상태                        │
 │  src/styles.css   디자인 토큰 · 모바일 우선 레이아웃 (Toss-style Light Clean)                               │
 └────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 디자인 — Toss-style Light Clean

- 쿨 그레이 캔버스(`#F2F4F6`), 화이트 카드(`#FFFFFF`, 20~24px 라운드, `#E5E8EB` 헤어라인), 단일 블루 액센트(`#3182F6`), 텍스트 `#191F28 / #4E5968 / #8B95A1`, Pretendard.
- 상태 색은 정답 공개·하트에만: 에메랄드(`#059669` · `#E7F8F1`), 레드(`#F04452` · `#FFEBEE`).
- 모바일 390×844 첫 화면: 헤더 → 한 줄 소개 → 4개 모드 탭 → 상태 바·이전 브랜드·문제·선택지 3개·두음법칙 토글까지 **스크롤 없이** 들어옵니다.
- 데스크톱(≥980px): 중앙 게임 카드(최대 520px) + 오른쪽 스냅샷·내 기록·순위 상승 TOP 3 카드.

### 안정성 · 빈 상태 처리

- `brands.json` 로드 실패 → `데이터를 불러오지 못했어요` + **다시 시도** 버튼 (재요청 성공 확인 테스트 포함).
- 도감·데이터 검색 결과 0건 → 전용 빈 상태 카드 + `검색·필터 지우기` / `검색어 지우기`.
- 도감에 기록 0건 → `아직 모은 브랜드가 없어요` + `첫 판 시작하기`.
- `localStorage` 값이 깨졌거나 없을 때 → 모든 파서(`parseCollection`, `parseDailyRecord`, `parseBest`)가 기본값으로 폴백하고 게임은 정상 동작.
- 탭 전환 시 비활성 컨트롤러의 타이머·카운트다운·자동 진행을 모두 중지하고, 같은 `id`가 패널 간에 겹치지 않도록 데일리 패널은 `daily-` 접두사를 사용합니다.

### 주간 스냅샷 자동화

- `.github/workflows/update-snapshot.yml`
  - `schedule: 0 0 * * 1` (**매주 월요일 09:00 KST** — GenRank의 일요일 주간 측정이 끝난 뒤) + 수동 `workflow_dispatch`
  - `scripts/fetch_snapshot.py` → `scripts/build_game_data.py` → `node --test tests/engine.test.mjs` → 변경 시 `public/data/brands.json`·`data/brands-snapshot.json` 커밋/푸시 → Vercel 자동 재배포(빌드 때 `prerender.mjs`가 홈·1,320개 브랜드 페이지·사이트맵을 새 스냅샷으로 재생성).
  - API 키는 GitHub 저장소 **Secrets `GENRANK_API_KEY`** 에만 저장됩니다.
- **API 키는 Vercel 빌드·브라우저 번들·코드·HTML·git 이력 어디에도 들어가지 않습니다.** (번들에 `GENRANK` 문자열은 출처 표기뿐이며, API 키 접두사 패턴 검사 0건.)

### 보안·출처 원칙

- `GENRANK_API_KEY`는 `fetch_snapshot.py`가 환경변수에서만 읽고 출력하지 않습니다.
- 브라우저는 GenRank API를 직접 호출하지 않습니다(CORS 없음). 매주 받아 둔 공개 스냅샷만 서빙합니다.
- GenRank.com을 데이터 출처로 표기하고, 모든 브랜드 카드·인사이트 행·도감 항목·브랜드 페이지가 실제 GenRank 페이지로 연결됩니다.
- API 문서: <https://www.genrank.com/data/api> · API 키 발급: <https://www.genrank.com/api-key>

### AI 도구 사용 범위

- **코드**: AI 코딩 어시스턴트의 도움으로 코드 작성·리팩터링·테스트 초안·문서 정리를 진행했습니다.
- **사람이 직접 한 것**: 게임 규칙·점수 체계·UX/디자인 방향, 짝퉁 사전 133개 큐레이션, 데이터 정제 기준, 최종 검수·배포.
- **AI TTS**: 데모 영상의 음성 내레이션은 AI TTS로 합성했습니다.
- **남의 자료**: 데이터는 GenRank.com 공개 API v2(한국어 인덱스 · `weekStart=2026-12-27` · methodology v7.3)만 사용했습니다. Pretendard 한글 폰트(오픈소스, CDN) 외의 외부 이미지·텍스트·코드는 사용하지 않았습니다.

---

## 로컬 실행

요구 사항: **Node 20+** (테스트는 Node 24에서 검증), Python 3.12 (데이터 빌드·UI 검증용, Playwright는 선택).

```bash
cd work/brand-wordchain
npm install

npm run dev            # Vite 개발 서버
npm test               # 단위 테스트 40개 (tests/engine.test.mjs + tests/v2.test.mjs)
npm run build          # vite build && node scripts/prerender.mjs  → dist/ (홈 + /b 1,320 + sitemap + robots)
npm run preview        # dist/ 미리보기

npm run verify         # (선택) 기존 Playwright E2E — 390×844 / 1280×800
npm run verify:v2      # (선택) v2 Playwright E2E — SSG·데일리·드릴·도감·데이터·브랜드 페이지·빈 상태

npm run data           # public/data/brands.json 재생성 (data/brands-snapshot.json → 정제 + 통계)
npm run og             # (선택) OG 이미지 재생성 (한글 폰트 필요)

# 주간 스냅샷을 직접 갱신할 때 (키는 환경변수로만 — 채팅·코드·파일에 남기지 않기)
GENRANK_API_KEY=*** python3 scripts/fetch_snapshot.py
python3 scripts/build_game_data.py
```

### 테스트·검증 결과

- **`npm test`: 40/40 pass** (`tests/engine.test.mjs` 25개 + `tests/v2.test.mjs` 15개)
  - 데이터 무결성(1,320개·한글 2~8자·GenRank URL·한방 292개·슬러그 안전/고유), 두음법칙, 유명도 가중치, 짝퉁 사전 133개(실제 브랜드 미충돌)·전 1,320개 변형기, 3지선다 턴 결정성, 채점·세션(하트/한방/타임아웃/두음법칙/공유).
  - **오늘의 5문제**: KST 날짜 경계(15:00 UTC), 카운트다운·HH:MM:SS, 날짜별 결정적 5문제, streak 연속/끊김/같은 날 재도전 멱등성, 이모지 그리드·공유 문구, 깨진 localStorage 폴백.
  - **인사이트**: 주간 순위 상승·허브 글자·카테고리 분포가 실제 스냅샷과 일치(수동 재계산 대조), 이번 판 인사이트(최고 상승·한방·최다 카테고리·이어 치기 후보 평균 수동 대조), 약한 카테고리 드릴 결정성.
  - **도감**: seen/mastered/fooled/killer 기록, 파서 폴백, 검색·필터·빈 결과, 카테고리 진행, 전체 스냅샷 검색.
  - **큐 모드 세션**: `buildTurnForBrand`(1진짜+2짝퉁·결정성), daily 5문제 진행/하트 미감소/종료, drill 재도전(하트 무시·중복 제거·빈 큐).
  - **프리렌더 산출물**: 홈 정적 HTML(시맨틱·GenRank 링크·`/b/` 디렉터리·FAQ·푸터·JSON-LD), 전 1,320개 브랜드 페이지 생성, 한방 브랜드 페이지, 브랜드 페이지 필수 요소(순위·변동·다음 브랜드·퀴즈·JSON-LD·canonical), sitemap(1,321)·robots.
- **`npm run build`**: 성공 — `vite build` 약 0.25초 + `prerender` 약 0.25초. 홈 `dist/index.html` 160.2 kB, 브랜드 페이지 1,320개(평균 약 5.5 kB), sitemap 1,321 URL.
- **`python3 scripts/verify_ui.py`: 103/103 pass** — 기존 삼지선다 무한 도전 E2E(정답 3턴·오답 공개·15초 타임아웃·하트 소진·요약·공유·재시작·데스크톱), 콘솔/페이지/네트워크 에러 0.
- **`python3 scripts/verify_v2.py`: 158~161/161 pass** (플레이 중 만난 브랜드에 따라 집중 도전 문항 수가 달라 검사 수가 조금 변동) — 아래 항목 + 콘솔·페이지 에러 0, 실패 요청 0, 예상 밖 4xx/5xx 0.
  - **정적 산출물**: `dist/b` 1,320개, sitemap 1,321, robots, 브랜드 페이지 필수 요소.
  - **no-JS 390×844**: 홈에 소개·대표 체인·도감 디렉터리·FAQ·출처 푸터, GenRank 링크 30+, `/b/` 링크 100+, 한방 브랜드 페이지.
  - **에러/재시도**: `brands.json` 500 → 오류 UI + `다시 시도`로 복구.
  - **모바일 390×844 앱**: 첫 화면 한 줄 소개(한 줄에 맞음)·탭 4개·선택지 3개·두음법칙 스위치가 스크롤 없이 보임 → 무한 도전 요약의 이번 판 인사이트 5행·링크·후속 CTA → 틀린 브랜드 다시 도전(순서·개수 일치) → 약한 카테고리 집중 도전(한 카테고리만) → 무한 도전 복귀 → 이번 주 데이터(수치·TOP 5·허브 10·카테고리 8·검색·빈 상태) → 내 도감(기록·링크·카테고리 진행·검색·필터·빈 상태·localStorage) → 탭 왕복 세션 유지 → 오늘의 5문제(결정적 5문제·이모지 그리드·streak 1일·초 단위 카운트다운·공유·저장) → 새로고침 후 완료 카드·같은 첫 문제·streak 유지 → `#data`/`#collection` 해시 딥링크.
  - **깨진 localStorage**: 컬렉션·데일리·두음법칙·최고기록 모두 폴백, 도감 빈 상태·첫 판 CTA·데일리 새로 시작.
  - **브랜드 페이지 `/b/다이소` (모바일+데스크톱)**: 클린 URL 200, 제목·h1·순위·점수·변동·한방 여부·다음 브랜드 내부 링크·GenRank 링크·짝퉁 퀴즈(다이소/다잇소/다없소)·JSON-LD 파싱·canonical·푸터, 한방 브랜드 페이지·`/b/숨고` 200, 가로 넘침 없음.
  - **데스크톱 1280×800**: 2단 레이아웃·탭·사이드 순위 상승·데이터/도감/브랜드 페이지 가로 넘침 없음.
- **스크린샷**: `verification/v2-mobile-home.png`, `v2-mobile-summary.png`, `v2-mobile-daily.png`, `v2-mobile-insights.png`, `v2-brand-page.png` (+ `v2-mobile-collection.png`, `v2-desktop-home.png`, 기존 `mobile-home.png` 등).

---

## 프로젝트 구조

```
brand-wordchain/
├── index.html                    # SEO·OG 메타, Pretendard CDN, #app (prerender가 정적 콘텐츠 주입)
├── vite.config.js                # base './', outDir dist
├── vercel.json                   # cleanUrls, trailingSlash false, brands.json 캐시 헤더
├── package.json                  # build = vite build && node scripts/prerender.mjs
├── data/
│   ├── brands-snapshot.json      # 주간 스냅샷 원본 (커밋)
│   └── raw_categories.json       # 카테고리 메타 (gitignore, 없으면 fetch 시 재요청)
├── scripts/
│   ├── fetch_snapshot.py         # GenRank API v2 → brands-snapshot.json (키는 env만)
│   ├── build_game_data.py        # 정제 + 연결성 통계 → public/data/brands.json
│   ├── prerender.mjs             # SSG: 홈 정적 HTML 주입 + /b/{slug} 1,320 + sitemap + robots
│   ├── make_og_image.py          # public/og-image.png (Pillow)
│   ├── verify_ui.py              # Playwright E2E (기존 무한 도전)
│   └── verify_v2.py              # Playwright E2E (v2: SSG·데일리·드릴·도감·데이터·브랜드 페이지)
├── public/
│   ├── data/brands.json          # 게임 데이터 (1,320개, 커밋)
│   ├── brand-page.css            # /b/{slug} 정적 페이지 전용 스타일
│   ├── og-image.png              # 1200×630
│   └── favicon.svg
├── src/
│   ├── main.js · styles.css
│   ├── hangul.js · fakes.js · engine.js
│   ├── daily.js · insights.js · collection.js
│   └── ui/dom.js · ui/chain.js · ui/collection.js · ui/insights.js
├── tests/
│   ├── engine.test.mjs           # 25 tests
│   └── v2.test.mjs               # 15 tests (daily·insights·collection·queue·prerender)
├── verification/*.png            # UI 검증 스크린샷
└── .github/workflows/update-snapshot.yml
```

---

## 배포 · 대회 정보

- **Vercel**: Framework Vite · Build `npm run build` · Output `dist` · GitHub `main` 푸시 시 자동 배포.
- **GitHub Secrets**: `GENRANK_API_KEY` (주간 자동 갱신 전용).
- **도메인**이 `brand-wordchain.vercel.app`이 아니게 되면 `scripts/prerender.mjs`의 `SITE_URL`, `index.html`의 `canonical`/`og:url`/`og:image`를 함께 수정합니다.
- **GenRank.com Dev Contest 2027** (development track · 온라인 해커톤)
  - 제출 마감: **2027-01-11 23:59 KST** · 결과 발표: **2027-01-19**
  - 출품작 이름: **브랜드 말잇기 — 다이소? 다잇소? 다없소?** (`brand-wordchain`)
