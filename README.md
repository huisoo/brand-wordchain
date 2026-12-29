# 브랜드 말잇기 — GenRank 챌린지

GenRank.com 주간 한국어 브랜드 랭킹 **1,320개**로 노는 두 가지 게임입니다.
**끝말잇기(vs AI)** 와 **두 칸 중간말잇기(5라운드)** 를 한 페이지에서 플레이할 수 있고,
매주 월요일 09:00 KST에 GenRank API v2 스냅샷으로 데이터가 자동 갱신됩니다.

> **데이터 출처: [GenRank.com](https://www.genrank.com/ko-kr) (한국어 인덱스 · 2026-12-27 주간 · 2026-53주)**
> 모든 브랜드 카드는 GenRank.com의 실제 브랜드 페이지(`https://www.genrank.com/ko-kr/e/{slug}`)로 연결됩니다.

| 끝말잇기 (390px) | 중간말잇기 (390px) |
| --- | --- |
| ![끝말잇기 모바일](verification/mobile-endchain.png) | ![중간말잇기 모바일](verification/mobile-bridge.png) |

![데스크톱 홈](verification/desktop-home.png)

![OG 이미지 1200x630](public/og-image.png)

---

## 게임 모드

### 1. 브랜드 끝말잇기 (vs AI)

- 앞 브랜드의 **마지막 글자**로 시작하는 GenRank 등록 브랜드를 **30초** 안에 입력하면 이어집니다. 시간은 이동할 때마다 30초로 다시 채워집니다.
- **두음법칙** 옵션(기본 켜짐): `리→이 · 로→노 · 녀→여 · 랴→야` 처럼 바꿔 이어도 인정합니다. 설정에서 끌 수 있습니다.
- **점수**: `기본 10 + 글자수 보너스(최대 30) + 인지도 보너스(5·12·20) + 콤보 보너스(콤보×5) + 시간 보너스(10·5)`
- **AI**: GenRank 주간 점수가 높은 브랜드를 우선 고르고, 플레이어가 바로 막히지 않는 수를 먼저 찾습니다. 그래도 이을 브랜드가 없으면 **플레이어 승리**!
- **한방 배지**: 이번 주 데이터에 그 끝 글자로 시작하는 다른 브랜드가 없는 브랜드(292개)에 붙습니다. AI의 다음 수를 막는 결정타로 쓸 수 있습니다.
- 진행 중 힌트 칩(최대 3개, `로○○○ · 4글자` 마스킹 → 탭하면 입력), 자동완성 제안, 이어 온 브랜드 히스토리(카테고리·순위·순위 변동·GenRank 링크), 30초 타임아웃/승리 요약, **공유 문구 복사**를 제공합니다.
- 공유 문구 예: `브랜드 말잇기 7연승! · 320점 · 출처: GenRank.com`

### 2. 두 칸 중간말잇기 (브리지 퀴즈)

```
[왼쪽 브랜드 A] → ‘A의 끝 글자’로 시작 → [ 가운데 정답 ? ] → ‘B의 첫 글자’로 끝 → [오른쪽 브랜드 B]
```

- `X[0]`이 왼쪽 브랜드의 끝 글자와, `X[-1]`이 오른쪽 브랜드의 첫 글자와 맞으면 정답입니다(두음법칙 허용). **조건만 맞으면 데이터에 있는 어떤 브랜드든 정답**으로 인정합니다.
- 매일 5문제(시드 = 날짜), 라운드마다 **30초**. 정답 브랜드는 항상 두음법칙 없이도 엄격하게 브리지되도록 생성해 옵션과 무관하게 풀립니다.
- **힌트 3단계**: ① 카테고리 · GenRank 순위 → ② 초성 · 글자수 → ③ 정답 공개(이번 라운드 0점).
- **점수**: `기본 100 + 남은 시간×2(최대 60) + 힌트 미사용 30(1개 사용 15) + 연속 정답 보너스(개당 20, 최대 60)`
- 라운드가 끝나면 정답 브랜드 카드(GenRank 순위·점수·링크), 다른 정답 후보, 점수 내역을 보여주고, 마지막 라운드 뒤에는 라운드별 되돌아보기와 **공유 문구 복사**가 있는 요약을 보여줍니다.
- 공유 문구 예: `중간말잇기 5문제 중 4개 정답! · 640점 · 출처: GenRank.com`

### 화면 구성

- 모바일 우선(390px) 에디토리얼 퀴즈 UI — 따뜻한 오프화이트(`#FAF8F4`), 잉크(`#18181B`), 1px 보더 카드(`#E5E1D8`), 코랄(`#E84C3D`)·에메랄드(`#12805C`) 포인트. 한국어 웹폰트 Pretendard(CDN) + 시스템 폴백.
- 헤더에 `2026-53주 · GenRank.com` 배지(GenRank.com 링크), 하단에 `데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 주간)` 상시 노출.
- **데이터 & 규칙** 모달: 스냅샷 생성 방식, 두 게임의 규칙·점수, 한방 브랜드, 두음법칙, [GenRank API v2 문서](https://www.genrank.com/data/api) 링크.
- 데스크톱(≥980px)에서는 게임 카드 + 이번 주 스냅샷 통계/내 최고 기록 사이드 레일의 2단 레이아웃.
- SEO 메타: `title`, `description`, `og:title/description/type/image`, `twitter:card`(summary_large_image), `canonical`, `theme-color` → `index.html`.

---

## 이번 주 데이터 (2026-12-27 · 2026-53주)

| 항목 | 값 |
| --- | ---: |
| 게임 브랜드 수 | **1,320** |
| 스냅샷 원본 수 (28개 카테고리 상위 100 + 리더) | 1,737 |
| 이어지는 브랜드 비율 (두음법칙 포함 / 엄격) | 77.9% / 76.4% |
| 고유 `(첫 글자, 끝 글자)` 조합 | 1,226 |
| 한방(막힘) 브랜드 | 292 |
| 중간말잇기 퍼즐 `(왼쪽, 정답, 오른쪽)` — 두음 포함 / 엄격 정답 | 120,470 / 78,374 |
| 정답으로 쓸 수 있는 브랜드 | 767 |
| `public/data/brands.json` 크기 | 434 KB (gzip 98 KB) |

### 정제 규칙 (`scripts/build_game_data.py`)

1. **카테고리**: `services-*`, `software-*`, `products-*`, `orgs-*`, `places-dining*`, `places-cafes/workspaces/entertainment/study-cafes/accommodations`, 레벨1 `services/products/software/organizations` 만 유지 → `content-*`, `events-*`, `concepts-*`, `animals-*`, `activities-*`, `digital-assets`, `digital-identities`, `places-cities/countries/travel-*` 등 제외.
2. **이름**: 순수 한글 2~8자, 중복 제거, 일반 개념(법무법인·방탈출·노래방·푸들 등)과 `…앱`·`…브랜드` 형태 제외.
3. **인지도**: GenRank 주간 점수 **30 이상**만 유지(페라가모·언더아머·젠틀몬스터·코카콜라 같은 유명 브랜드는 남고, 점수 낮은 개인 클리닉·소규모 식당은 탈락).
4. **정렬**: 주간 점수 내림차순 → 카테고리 순위 → 이름. AI·힌트·퍼즐 생성 가중치가 이 순서를 활용합니다.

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
 │  src/engine.js   후보 탐색 · 수 검증 · 힌트 · AI 선택 · 한방 판정 · 중간말잇기 퍼즐/채점 · 공유 문구 │
 │  src/ui/chain.js 끝말잇기 화면/타이머/자동완성/힌트 칩/요약                                      │
 │  src/ui/bridge.js 중간말잇기 화면/타이머/힌트 3단계/정답 공개/요약                                 │
 │  src/ui/dom.js   공통 HTML 조각 · 토스트 · 클립보드                                              │
 │  src/main.js     셸 · 탭 전환 · 데이터 로드 · 사이드 통계 · 규칙 모달                               │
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
npm test           # node --test tests/engine.test.mjs  (17 tests)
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

- `node --test tests/engine.test.mjs`: **17/17 pass** — 데이터 무결성(1,320개, 한글 2~8자, 중복 없음, GenRank URL), 두음법칙, 수 검증, 힌트, 한방 판정, AI 선택(유효·미사용·가능하면 막힘 회피), 시작 브랜드, 채점, 중간말잇기 퍼즐 생성(시드 결정성·엄격 브리지·중복 없음), 정답 판정(정답/대체 정답/오답/끝점/미등록), 3단계 힌트, 라운드 채점, 공유 문구.
- `npm run build`: 성공 — `dist/index.html` 2.67 kB, CSS 30.3 kB (gzip 6.4 kB), JS 53.2 kB (gzip 16.7 kB), `dist/data/brands.json` 434 KB.
- `python3 scripts/verify_ui.py`: **72/72 checks pass**, 콘솔 에러·페이지 에러·실패 요청·4xx/5xx **0건**.
  - 모바일 390×844: 규칙 모달 열기/ESC 닫기, 잘못된 입력 피드백, 마스킹 힌트 칩 → 실제 유효 수 3회 제출(AI 응답 포함), 점수·콤보·GenRank 링크 확인, 두음법칙 토글, 30초 타임아웃 요약·공유 문구·복사 토스트·다시 도전, 중간말잇기 5라운드(정답 1·오답 1·힌트 공개 1·정답 2 → 3/5 요약·되돌아보기·공유 문구).
  - 데스크톱 1280×800: 2단 레이아웃, 사이드 통계, 가로 넘침 없음.
- 스크린샷: `verification/mobile-endchain.png`, `verification/mobile-bridge.png`, `verification/mobile-bridge-summary.png`, `verification/desktop-home.png`, `public/og-image.png`(1200×630).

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
│   ├── make_og_image.py          # public/og-image.png (Pillow)
│   └── verify_ui.py              # Playwright E2E + 스크린샷
├── public/
│   ├── data/brands.json          # 게임 데이터 (1,320개, 커밋)
│   ├── og-image.png              # 1200×630
│   └── favicon.svg
├── src/
│   ├── main.js · styles.css
│   ├── hangul.js · engine.js
│   └── ui/dom.js · ui/chain.js · ui/bridge.js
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
6. 제출용 데모 영상: 끝말잇기 3~4턴(한방 승리 장면), 중간말잇기 1라운드(힌트 → 정답 공개), 규칙 모달.

### 대회 정보

- **GenRank.com Dev Contest 2027** (development track · 온라인 해커톤)
- 제출 마감: **2027-01-11 23:59 KST** · 결과 발표: **2027-01-19**
- 출품작 이름: **브랜드 말잇기 — GenRank 챌린지** (`brand-wordchain`)
