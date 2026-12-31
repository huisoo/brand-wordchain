# 브랜드 말잇기 — 다이소? 다잇소? 다없소?

> **출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기**
> **출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제 (v4)**
> **아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결 · 내 브랜드 최장 체인 계산기**
> GenRank.com 주간 한국어 브랜드 랭킹 스냅샷(1,320개)으로 노는 **삼지선다 끝말잇기**입니다.
> 앞 브랜드의 끝 글자로 시작하는 **진짜 GenRank 브랜드 1개**와 그럴듯한 **짝퉁 오타 2개**가 나오면, **15초** 안에 진짜를 탭하는 게임입니다.

**라이브:** <https://brand-wordchain.vercel.app> · **저장소:** <https://github.com/huisoo/brand-wordchain>

| | |
| --- | --- |
| **데이터 출처** | [GenRank.com](https://www.genrank.com/ko-kr) (한국어 인덱스 · **2026-12-27 / 2026-53주** · `language=ko` · methodology v7.3) |
| **브랜드별 도감 페이지** | `/b/{slug}` 정적 페이지 **1,320개** — 예: [`/b/다이소`](https://brand-wordchain.vercel.app/b/다이소) |
| **자동 갱신** | GitHub Actions `.github/workflows/update-snapshot.yml` — 매주 월요일 09:00 KST (`cron: '0 0 * * 1'`) |
| **모든 브랜드 링크** | 각 브랜드의 실제 GenRank 페이지(`https://www.genrank.com/ko-kr/e/{slug}`)로 연결 |

| v4 홈 390px (첫 화면 — 타깃 한 줄 · 리텐션 카드 · 미니 카드) | v4 내 브랜드 최장 체인 계산기 |
| --- | --- |
| ![v4 홈](verification/v4-mobile-home.png) | ![v4 체인 계산기](verification/v4-mobile-chain.png) |

| v4 결과 퍼널 (오늘의 5문제 완료) | v4 Empty State (계산기 검색 0건) |
| --- | --- |
| ![v4 결과](verification/v4-mobile-result.png) | ![v4 빈 상태](verification/v4-mobile-empty.png) |

| v3 홈 390px (첫 화면) | v3 이번 주 발견 리포트 |
| --- | --- |
| ![v3 홈](verification/v3-mobile-home.png) | ![v3 발견 리포트](verification/v3-mobile-report.png) |

| v3 친구 도전장 (`?challenge=20261230&target=118&name=휘수`) | v3 도전 결과 — 승리 · 공유 링크 |
| --- | --- |
| ![v3 친구 도전장](verification/v3-mobile-challenge.png) | ![v3 도전 결과](verification/v3-mobile-summary.png) |

| 오늘의 5문제 결과 | 내 브랜드 도감 |
| --- | --- |
| ![오늘의 5문제](verification/v2-mobile-daily.png) | ![내 브랜드 도감](verification/v2-mobile-collection.png) |

| 이번 주 데이터 (인사이트) | 브랜드 도감 페이지 `/b/다이소` |
| --- | --- |
| ![이번 주 데이터](verification/v2-mobile-insights.png) | ![브랜드 페이지](verification/v2-brand-page.png) |

![OG 이미지 1200x630](public/og-image.png)

---

## v4 업그레이드 — 사용자와 문제 · 독창성 · 핵심 기능 · 안정성 (60점 돌파)

v3 심사(54.7/80)에서 가장 많이 감점된 5개 조건을 코드·UI·문서·배포까지 반영했습니다. 디자인은 기존 **토스 스타일 라이트 클린**(연회색 `#F2F4F6` 캔버스 · 흰 카드 · `#3182F6` 블루 1색 · Pretendard · 390px 우선)을 그대로 유지합니다.

### 1) 사용자와 문제 — 출근길 3분, 직장인·취준생

- **타깃 한 줄**: 홈 첫 화면(라이브 셸 + 정적 프리렌더 홈)에 `출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제`를 `.hero-target`으로 명시했습니다. index.html 메타·JSON-LD·FAQ·README까지 같은 페르소나를 씁니다.
- **첫 화면 리텐션 카드** (`src/ui/retention.js` — 홈 첫 화면, 게임 카드보다 위):
  - **연속 도전일(streak)** — `bw:daily` localStorage, 오늘/어제 완료만 살아 있는 `effectiveStreak()`
  - **도감 수집률** — `N / 1,320` + `%` (`bw:collection`)
  - **다음 문제까지 남은 시간** — KST 자정까지 `HH:MM:SS`, 1초마다 갱신 (`msUntilNextKstMidnight` + `formatCountdown`)
  - **오늘의 날짜·테마** — `pickDailyTheme(engine, KST 날짜)`가 `theme:YYYY-MM-DD` 시드로 매일 바뀌는 추천 카테고리 + 브랜드를 결정(예: `12월 31일 목요일 · 오늘의 테마 자동차 서비스 · 추천 브랜드 타이어프로`) — 브랜드는 `/b/{slug}` 링크
- 390×844에서 게임 카드·선택지 3개·두음법칙 스위치가 모두 첫 화면 안에 남도록 리텐션 카드(3칸 통계 + 테마 1줄)와 미니 카드를 압축 배치했습니다.

### 2) 독창성 & 데이터의 새 쓰임 — 내 브랜드 최장 체인 계산기

`src/chain-calc.js`(순수 ES 모듈) + `src/ui/chain-calc.js`(계산기 패널). 게임과 같은 ‘끝 글자 → 첫 글자’ 방향 그래프(두음법칙 ON · 자기 자신 제외, `buildBrandGraph`)를 그대로 써서 브랜드 1개를 고르면 즉시 계산합니다:

- **최장 체인 경로** — 그 브랜드에서 출발하는 가장 긴 단순 경로를 결정적 상한 DFS(`branch 8 · maxDepth 150 · budget 80,000`)로 탐색. 브랜드 카드 8개 + `… 외 N개` + **전체 길이**(`전체 N개 브랜드 체인 펼치기`), 모든 인접 연결이 두음법칙을 만족하는지 테스트·E2E로 검증
- **끝나는 블랙홀 글자** — 체인 마지막 브랜드의 끝 글자와 그 뒤에 이어 줄 브랜드 수(0개면 ‘한방 확정’)
- **도달 가능한 브랜드 수** — 출발 브랜드에서 BFS로 닿는 브랜드 수와 전체 비율
- **상위 N%** — 전체 1,320개 브랜드를 같은 탐욕 체인 길이(`greedyChainIds`)로 줄 세워 `rank / 1,320`, `상위 N%` 배지를 계산(그래프 객체별 캐시)
- **공유** — Primary `이 체인 공유하기`가 `브랜드 말잇기 최장 체인 — ‘다이소’에서 128개 브랜드 · 블랙홀 글자 ‘리’ · 도달 가능한 브랜드 887개 · 상위 36% · https://brand-wordchain.vercel.app/?chain=다이소`를 클립보드에 복사. `/?chain=브랜드` 딥링크로 같은 계산을 바로 열 수 있고, 모르는 브랜드면 전용 Empty State가 나옵니다.
- **홈 미니 카드 2개**: `최장 체인 계산기`(→ 계산기 탭, 다이소 프리필) · `이번 주 발견 리포트`(→ 데이터 탭의 그래프 발견 리포트 5종).

### 3) 핵심 기능 — 결과 화면 퍼널

결과 화면(`오늘의 5문제 완료` · `연습(집중 도전) 완료` · `무한 도전` · `오늘 완료` · `체인 결과`)의 다음 행동을 3단 퍼널(`.funnel`)로 정리했습니다:

1. **Primary CTA** — **친구 도전장 보내기 (내 점수)**: 오늘의 5문제는 `친구에게 같은 문제 보내기 (N점)` / 연습(집중 도전)·무한 도전은 `친구에게 5문제 도전장 보내기 (N점)` / 체인은 `이 체인 공유하기` (도전장은 `?challenge=시드&target=내 점수` 클립보드, 계산기는 `?chain=브랜드`)
2. **Secondary CTA** — 오답이 있으면 `틀린 문제 다시 풀기 (N)`(그 브랜드만 드릴), 오답이 없으면 `방금 본 브랜드로 체인 계산`(마지막으로 본 브랜드로 계산기 열기). 오늘 완료 상태는 `오늘의 테마 브랜드로 체인 계산`
3. **Link CTA** — `오늘 발견한 브랜드 ‘{브랜드}’ GenRank에서 보기 ↗` + `발견 리포트 전체 보기 →`
4. 그 아래 `더 해보기`: 약한 카테고리 집중 도전 · 오늘의 5문제/무한 도전 · 다시 도전

### 4) 검색 노출 · README

- **`npm run verify:seo`** (`scripts/verify_seo.mjs`) — `dist/b/{slug}/index.html` **전 1,320개 + 홈**을 전수 검사: `<title>`, `<meta name="description">`, `og:title`, `og:description`, `og:url`, `<link rel="canonical">`가 모두 존재하고, 브랜드명을 담고, `og:title`=`title` · `og:description`=`description`, `og:url`/`canonical`이 `https://brand-wordchain.vercel.app/b/{slug}`와 일치하며, title·description·canonical·og:url이 브랜드마다 **고유**한지 확인합니다. 결과: **1,320/1,320 + 홈 PASS**.
- 이 README에 로컬 실행(`npm install` · `npm run dev` · `npm test` · `npm run build`), GenRank API v2 경로, 주간 자동 갱신 워크플로(`.github/workflows/update-snapshot.yml`, `cron: '0 0 * * 1'` = 09:00 KST), 타깃 사용자(직장인·취준생), 최장 체인 계산기를 정리했습니다.

### 5) 안정성 — Empty State 3곳

공용 `src/ui/empty.js`(`emptyStateHTML` + `popularButtonsHTML`, `popularBrands()`는 스냅샷의 유명 브랜드 우선 + 점수순 폴백)로 결과 0건일 때 **이유 안내 + 추천 인기 브랜드 버튼 + 초기화 버튼**을 제공합니다:

| 위치 | 이유 문구 | 인기 브랜드 버튼 | 초기화 |
| --- | --- | --- | --- |
| 계산기 검색 (`#calc-search`) | `‘{검색어}’와 일치하는 브랜드가 없어요` / 모르는 `?chain=`은 `‘{브랜드}’ 브랜드를 찾을 수 없어요` | 다이소·토스·스타벅스·무신사·이케아 → 누르면 바로 계산 | `검색어 지우기` |
| 데이터 탭 브랜드 검색 (`#data-search`) | `‘{검색어}’와 일치하는 브랜드가 없어요` | 5개 → 누르면 그 브랜드로 검색 실행 | `검색어 지우기` |
| 도감 검색·필터 (`#collection-search` / 칩) | `조건에 맞는 브랜드가 없어요` | 4개 → `/b/{slug}` 도감 카드 링크 | `검색·필터 지우기` |

- 도감 미수집(0개) 상태·빈 데이터셋·모르는 `?chain=`·잘못된 `?challenge=`도 각각 안전한 빈 상태/폴백으로 떨어집니다.

---

## 게임 모드 (첫 화면 상단 탭)

| 모드 | 설명 |
| --- | --- |
| **무한 도전** | 삼지선다 끝말잇기. 하트 3개·15초, 한방 보너스 +100점. 결과 화면에서 `친구에게 5문제 도전장 보내기`로 오늘의 5문제 대결 링크를 복사할 수 있어요. |
| **오늘의 5문제** | KST 날짜로 정해지는 데일리 5문제 스프린트. **연속 도전 일수(streak)**, 다음 문제까지 **HH:MM:SS 카운트다운**, **🟩🟥 이모지 그리드** 공유. 결과 화면의 `친구에게 같은 문제 보내기`는 **오늘과 똑같은 5문제** 도전장 링크를 복사합니다. |
| **친구 도전장** (`?challenge=…`) | 링크를 열면 바로 **도전장 배너**(`도전장 · 목표 118점 — 같은 5문제로 승부!`)와 함께 같은 시드의 5문제를 풉니다. 완료 시 **승리 / 무승부 / 재도전** 비교와 **내 점수로 다시 도전장 보내기** 링크가 나와요. 서버·로그인 없이 URL만으로 동작합니다. |
| **내 도감** | 플레이하며 만난 진짜 브랜드를 이 기기(localStorage)에 **마스터 / 속음 / 한방**으로 기록. `N / 1,320` 진행률·카테고리별 진행 바·검색·필터. 카드 → `/b/{slug}` 도감 페이지 + GenRank.com. |
| **이번 주 데이터** | 맨 위 **「이번 주 발견 리포트」**(그래프 발견 5가지) → 순위 상승 TOP 5, 허브 글자 TOP 5, 카테고리 분포 TOP 8, 1,320개 브랜드 검색. 모든 항목에 GenRank.com 링크와 측정 주간 표기. |
| **최장 체인 계산기** (홈 미니 카드 / `/?chain=브랜드` / `#chain`) | 브랜드 1개를 검색·선택하면 최장 체인 경로(카드 8개 + 전체 길이), 끝나는 블랙홀 글자, 도달 가능한 브랜드 수, 상위 N%를 즉시 계산·공유. 네 번째 mode pill이 아니라 홈 미니 카드·딥링크로 여는 별도 패널(`#panel-chain`)이라 기존 4개 탭은 그대로입니다. |

### 친구 도전장 — 같은 시드, 같은 5문제 대결 (v3)

```
https://brand-wordchain.vercel.app/?challenge=20261230&target=118&name=휘수
                                  └ 시드          └ 이겨야 할 점수  └ 선택 닉네임
```

- **시드**: `[A-Za-z0-9_-]{1,24}`. 날짜 시드 `YYYYMMDD`(예: `20261230`)는 **그날의 오늘의 5문제와 완전히 같은 5문제·같은 A/B/C 선택지 순서**를 재생합니다(`daily:2026-12-30` 시드 공유). 다른 시드는 `challenge:<seed>` 시드로 결정적 5문제를 만듭니다.
- **URL만으로 동작**: 로그인·서버·DB 없음. 점수 비교는 모두 클라이언트에서 계산합니다.
- **도전장 배너**: `?challenge=…`로 열면 첫 화면에 `[친구 도전] 휘수의 도전장 · 목표 118점 — 같은 5문제로 승부!` 배너가 바로 보이고, 탭 라벨이 `친구 도전`으로 바뀝니다. 배너의 `무한 도전` 버튼으로 언제든 일반 게임으로 나올 수 있어요.
- **결과 비교**: 5문제를 모두 푼 뒤 점수와 목표를 비교해
  - 점수 > 목표 → **승리** (`승리! 목표 118점 돌파 · 156점`)
  - 점수 = 목표 → **무승부** (`무승부 · 목표와 똑같은 118점`)
  - 점수 < 목표 → **재도전** (`재도전 — 목표 118점까지 N점 남았어요`) + `같은 문제로 다시 도전`
  - 목표 없음 → **도전 완료**
- **복수전 / 다시 보내기**: 결과 화면의 링크(`?challenge=<같은 시드>&target=<내 점수>&name=<닉네임>`)가 내 점수를 새 목표로 담아 돌아가고, `친구에게 내 점수로 도전장 보내기` 버튼이 클립보드에 복사합니다.
- **하트·streak 무간섭**: 도전장은 5문항을 모두 풀고(하트 소모 없음), 오늘의 5문제 streak 기록(`bw:daily`)을 건드리지 않습니다.
- 잘못된 시드(공백·한글 등)는 무시하고 일반 무한 도전으로 폴백합니다. 구현: `src/challenge.js`.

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
- **유명 브랜드 우선**: 진짜 브랜드는 GenRank 주간 점수가 높고 이름이 짧은(2~5음절) 유명 브랜드가 먼저 나오도록 가중치를 둡니다. 1,320개 전체 데이터는 연결성과 한방 판정, 발견 리포트에 그대로 씁니다.

### 결과 화면 — 이어 할 행동 장치 (v4 퍼널)

한 판이 끝나면(`하트 소진`, `오늘의 5문제 완료`, `친구 도전 완료`, `집중 도전 완료`, 체인 계산 결과) **3단 퍼널**(`.funnel`)이 먼저 나옵니다:

1. **Primary** — `친구에게 같은 문제 보내기 (N점)` / `친구에게 5문제 도전장 보내기 (N점)` / `이 체인 공유하기` → `?challenge=<시드>&target=<점수>` 또는 `?chain=<브랜드>` 링크·문구 복사.
2. **Secondary** — 오답이 있으면 `틀린 문제 다시 풀기 (N)` (방금 틀린 브랜드만 드릴), 오답이 없으면 `방금 본 브랜드로 체인 계산` (마지막으로 본 브랜드로 `#panel-chain` 열기). 오늘 완료 상태는 `오늘의 테마 브랜드로 체인 계산`.
3. **Link** — `오늘 발견한 브랜드 ‘{브랜드}’ GenRank에서 보기 ↗` + `발견 리포트 전체 보기 →`.
4. **더 해보기** — 약한 카테고리 집중 도전, 오늘의 5문제 도전/다시 풀기, 다시 도전, 무한 도전.
5. **이번 판에서 발견한 GenRank 데이터** 카드 — 이번 판에 실제로 나온 브랜드로 계산한 사실 5가지(최고 상승, 한방 브랜드, 최다 카테고리, 이어 치기 후보, 평균 주간 점수). 모두 `/b/{slug}` 내부 링크 + GenRank.com 링크 + 측정 주간 표기.
6. **공유 문구 복사** — 예: `브랜드 말잇기 12연속! · 480점 · 다잇소에 속았어요 · 출처: GenRank.com`, 데일리는 `🟩🟥🟩🟩🟥 3/5 · 420점 · 연속 3일`.
- 옛 v3 문구(`친구에게 같은 문제 보내기`, `친구에게 5문제 도전장 보내기`)를 그대로 포함해 v3 E2E·스크린샷 호환이 유지됩니다.

### 짝퉁 오타는 어떻게 만드나 (`src/fakes.js`)

1. **수제 짝퉁 사전 133개** — 유명 브랜드에 어감 살아 있는 짝퉁 2개씩:
   - `다이소 → 다잇소, 다없소` · `무신사 → 무씬사, 무신싸` · `쿠팡 → 쿠펑, 구팡` · `올리브영 → 올리부영, 올리브양`
   - `배달의민족 → 배달의민중, 배달의신족` · `스타벅스 → 스타벅쓰, 스다벅스` · `카카오뱅크 → 카카오뱅그, 카가오뱅크` · `당근 → 당큰, 땅근`
   - `이케아 → 이캐아, 이케야` · `유니클로 → 유니클러, 윤니클로` · `네이버 → 네이바, 내이버` · `토스 → 토쓰, 도스` …
2. **한글 자모 변형기** — 나머지 브랜드는 결정적(시드 = 브랜드 이름) 한글 변형 규칙으로 짝퉁을 만듭니다(초성 된소리·거센소리, 중성 모음, 종성 받침, 첫 음절은 유지).
   - 항상 순수 한글 2~8음절, 실제 브랜드와 다름, 짝퉁끼리 중복 없음, **데이터에 있는 실제 GenRank 브랜드와 겹치지 않음**을 전 1,320개 브랜드 대상 테스트로 보장합니다.
   - 짝퉁 오타가 실제 브랜드를 이길 수 없도록, 선택지 구성은 "진짜 1 + 짝퉁 2"를 테스트로 고정합니다(예: 제일기획처럼 짝퉁 변형이 실제 브랜드 다른 이름과 겹치지 않게 생성).

---

## 이번 주 발견 리포트 — 그래프에서 캐낸 데이터 발견 (v3)

**1,320개 브랜드를 ‘끝 글자 → 첫 글자’ 방향 그래프로 놓으면** (노드 = 브랜드, `A → B` iff 두음법칙 기준 `B의 첫 글자 == A의 끝 글자`, 자기 자신 제외) 끝말잇기 게임만으로는 보이지 않던 사실이 드러납니다. 모든 숫자는 `src/graph-report.js`가 `public/data/brands.json`에서 **하드코딩 없이 결정적으로** 계산하며(브라우저 `이번 주 데이터` 탭 · 정적 프리렌더 홈 · 이 README 모두 같은 계산 결과), 스냅샷이 갱신되면 자동으로 다시 계산됩니다.

> **그래프 요약 (2026-12-27 / 2026-53주)**: 노드 **1,320** · 방향 엣지 **11,756** · 평균 다음 후보 **8.91개** · 최대 다음 후보 41개(이케아·잡코리아·지오지아 등 20개) · 한방 브랜드 **292개(22.1%)** · 서로 오갈 수 있는 최대 순환 컴포넌트(SCC) **675개(51.1%)** · 2-사이클 **58쌍**(예: 노스페이스 ↔ 스시로, 스포애니 ↔ 이투스) · 전체 SCC 645개.

### 발견 1 — ‘이케아’에서 ‘아파트멘터리’까지, **124개 브랜드를 연달아 이을 수 있다**

- `이케아 → 아누아 → 아사히슈퍼드라이 → 이니스프리 → 이브자리 → 리케이 → 리바이스 → 스파코리아 → 아이헤이트먼데이 → 이투스 → 스포애니 → 리본필라테스 → 스팀보이 → 이셀러스 → 스파크플러스 → 스타벅스 → 스마트해법 → 법무법인신세계로 → 로디아 → 아트아뜰리에 → 에펨코리아 → 아디다스 → 스시로 → 노스페이스 → … → 다이소 → 소림마라 → 나무경영아카데미 → … → 피그마 → 마이클 → 클립스튜디오 → 오뚜기 → 기아모닝 → … → 소화가잘되는우유 → 유모바일 → 일월 → 월드크리닝 → 링크드인 → 인터파크 → 크몽 → 몽몽이엠파크 → 크린토피아 → 아파트멘터리` — **124개**
- 인접한 두 브랜드는 **모두 실제 이어 치기 규칙(두음법칙 포함)을 만족**하며, 같은 브랜드가 두 번 나오지 않는 단순 경로입니다(단위 테스트 · Playwright가 전 연결을 하나씩 검증).
- 계산 방식: 다음 후보 수가 많은 허브 상위 12개에서 출발하는 **결정적 상한 DFS**(분기 8 · 깊이 150 · 1,000,000스텝, 시간이 아닌 스텝 예산) — 상한 탐색에서 찾은 최장 단순 경로이며 전역 최댓값의 증명은 아닙니다. `graph.longestChain.steps = 1,000,000`, 전 연결 검증 통과.

<details>
<summary>전체 124개 브랜드 체인 펼치기</summary>

이케아 → 아누아 → 아사히슈퍼드라이 → 이니스프리 → 이브자리 → 리케이 → 리바이스 → 스파코리아 → 아이헤이트먼데이 → 이투스 → 스포애니 → 리본필라테스 → 스팀보이 → 이셀러스 → 스파크플러스 → 스타벅스 → 스마트해법 → 법무법인신세계로 → 로디아 → 아트아뜰리에 → 에펨코리아 → 아디다스 → 스시로 → 노스페이스 → 스카이피플 → 플로우 → 우노 → 로얄캐닌 → 인비절라인 → 인천국제공항공사 → 사람인 → 인천엠파크 → 크레시 → 시마노 → 노비타 → 타다 → 다이렉트결혼준비 → 비플레인 → 린트 → 트렌비 → 비비고 → 고위드 → 드롱기데디카 → 카스프레시 → 시프티 → 티오더 → 더마비 → 비앤빛안과의원 → 원진성형외과 → 과외바다 → 다이소 → 소림마라 → 나무경영아카데미 → 미술로생각하기 → 기아쏘렌토 → 토앤토 → 토리헤어 → 어카운트인포 → 포토이즘스튜디오 → 오덴세 → 세스코 → 코카콜라 → 라인 → 인사돌 → 돌아우터웨어 → 어린음악대 → 대성에너지 → 지붕명가 → 가디나 → 라코스테 → 테라로사 → 사우디아항공 → 공단기 → 기아카니발 → 발뮤다 → 다이와 → 와코루 → 루미큐브 → 브루 → 루솔 → 솔리티 → 티쏘 → 쏘카 → 카즈미 → 미플 → 플롯 → 롯데리조트속초 → 초정탄산수 → 수향미 → 미프 → 프렌즈아카데미 → 미래탐구 → 구글지도 → 도그아모르 → 르하임스터디카페 → 페넬로페 → 페라가모 → 모모스커피 → 피그마 → 마이클 → 클립스튜디오 → 오뚜기 → 기아모닝 → 링글 → 글램팜 → 팜투어 → 어센틱바버샵 → 샵링커 → 커피한잔 → 잔디 → 디시인사이드 → 드네일 → 일본항공 → 공간제작소 → 소화가잘되는우유 → 유모바일 → 일월 → 월드크리닝 → 링크드인 → 인터파크 → 크몽 → 몽몽이엠파크 → 크린토피아 → 아파트멘터리

</details>

### 발견 2 — ‘스’로 끝나는 브랜드는 122개, 이어 줄 브랜드는 25개 — 최대 **블랙홀 글자**

| 끝 글자 | 끝나는 브랜드 | 이어 줄 수 있는 브랜드(두음법칙 포함) | 차이 | 배율 |
| --- | ---: | ---: | ---: | ---: |
| **스** | 122 | 25 | +97 | **4.9배** |
| **원** | 45 | 1 (원진성형외과) | +44 | 45.0배 |
| **트** | 44 | 3 (트위터·트렌비·트래블월렛) | +41 | 14.7배 |
| 크 | 28 | 6 | +22 | 4.7배 |
| 어 | 26 | 4 | +22 | 6.5배 |

- **100% 한방이 되는 끝 글자**가 **152개** 있고, 그런 글자로 끝나는 브랜드가 **291개(22.0%)**입니다. 상위 4개: `즈` 16개 · `츠` 12개 · `터` 12개 · `권` 9개 — **‘즈·츠·터·권’으로 끝나는 49개 브랜드는 이어 줄 브랜드가 아예 없어 고르면 무조건 한방(+100점)**입니다.
- 예: ‘스’로 끝나는 대표 브랜드 노스페이스·닥스·플렉스·파크플러스·토스, ‘원’으로 끝나는 서울아산병원·서울대학교병원·삼성서울병원 같은 병원 이름들.

### 발견 3 — 브랜드 **327개(24.8%)**는 다른 브랜드 뒤에 이을 수 없다 — GenRank 1위 ‘숨고’ 포함

- 다른 어떤 브랜드의 끝 글자로도 시작할 수 없는(그래프 in-degree 0) 브랜드가 **327개(24.8%)**. 시작 글자 342개 중 **143개**는 어떤 브랜드의 끝 글자와도 겹치지 않습니다.
- 대표: **숨고**(GenRank 종합 #1 · 주간 점수 2676.41 · 시작 글자 ‘숨’으로 끝나는 브랜드 0개), 서울아산병원, 서울대학교병원. 이 브랜드들은 시작 브랜드·오늘의 5문제·친구 도전에서만 만날 수 있습니다.
- 참고: 한방(끝 글자로 시작하는 다른 브랜드가 없는) 브랜드는 **292개(22.1%)** — 도달 불가 327개와는 다른 집합입니다.

### 발견 4 — 한방 비율 1위 ‘건강 및 웰빙 제품’ 42.5% vs 0% ‘생산성 및 비즈니스’

브랜드가 **10개 이상**인 24개 카테고리(전체 244개 중) 비교:

| 카테고리 | 한방 비율 | 브랜드 수 |
| --- | ---: | ---: |
| **건강 및 웰빙 제품** | **42.5%** | 17 / 40 |
| 반려동물 서비스 | 37.9% | 11 / 29 |
| 금융 서비스 | 35.8% | 19 / 53 |
| 소셜 및 커뮤니케이션 | 33.3% | 12 / 36 |
| 교육 및 학습 앱 | 31.6% | 6 / 19 |
| … | | |
| **생산성 및 비즈니스** | **0%** | 0 / 23 (평균 다음 후보 14.3개) |

- ‘건강 및 웰빙 제품’의 대표 한방: 상쾌환, 정관장, 고려은단. ‘금융 서비스’는 53개 중 19개가 한방으로 베이비 및 키즈(19/61)·패션 및 의류(19/67)와 함께 한방 개수 공동 1위입니다 — ‘권’으로 끝나는 9개 중 7개가 미래에셋증권·삼성증권·토스증권 같은 증권사(‘권’은 100% 한방 글자).

### 발견 5 — 유명 브랜드도 이어 치기 쉬운 건 아니다: **상위 10% 평균 다음 후보 9.33개 vs 나머지 8.86개**

| 구분 | 브랜드 수 | 평균 다음 후보 | 한방 비율 | 도달 불가 비율 | 평균 in-degree |
| --- | ---: | ---: | ---: | ---: | ---: |
| 주간 점수 상위 10% (237.24점 이상) | 132 | **9.33개** | **20.5%** | **30.3%** | 8.97 |
| 나머지 90% | 1,188 | 8.86개 | 22.3% | 24.2% | 8.90 |

- “유명한 브랜드일수록 끝말잇기가 잘 이어진다”는 직관과 달리, 다음 후보 수와 한방 비율 차이는 작고 **도달 불가 비율은 오히려 상위 10%가 더 높습니다**(30.3% vs 24.2% — 숨고, 서울아산병원, 서울대학교병원 등).

### 발견 리포트를 어디서 보나

- **앱**: `이번 주 데이터` 탭 **맨 위** 「이번 주 발견 리포트」 카드 5장 — 각 발견마다 근거 수치 4개 + `/b/{브랜드}` 링크 + GenRank.com 링크, 최장 체인은 전체 124개 펼치기 지원.
- **정적 홈** (`dist/index.html` 원문): `#discovery-report` 섹션에 같은 발견 5가지를 서버 응답 HTML로 삽입(JS 없이도 보임, FAQ에도 친구 도전장·발견 리포트 설명 추가).
- **브랜드 페이지** (`/b/{slug}`): `짝퉁…` 퀴즈·이어지는 다음 브랜드와 함께 발견 리포트의 브랜드 링크가 같은 `/b/` 페이지로 이어집니다.

---

## 검색 노출 · SSG 구조

빌드는 `vite build && node scripts/prerender.mjs` 두 단계입니다. `scripts/prerender.mjs`가 빌드 산출물을 읽어 **정적 HTML**을 생성합니다.

1. **`dist/index.html` (홈, 서버 응답 원문에 콘텐츠 포함)**
   - 실제 `<h1>브랜드 말잇기</h1>`, 첫 화면 한 줄 소개(`출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기`) + **타깃 한 줄**(`출근길 3분, 직장인·취준생이 브랜드 감각을 깨우는 오늘의 5문제`) + 서브 카피, **첫 화면 리텐션 카드**(연속 도전 · 도감 수집률 0/1,320 · 다음 문제 카운트다운 · 오늘의 테마), **홈 미니 카드 2개**(`/#chain` 계산기 · `/#data` 발견 리포트), 삼지선다 예시 턴 + 친구 도전장 링크, **대표 체인**(실제 이어지는 브랜드 5개), **최장 체인 계산기 안내 + `/?chain=` 링크**, **「이번 주 발견 리포트」 5가지 발견**, **브랜드 도감 디렉터리(전체 1,320개 `<a href="/b/{slug}">`)**, 카테고리 링크, 이번 주 데이터 인사이트, **FAQ**(게임 규칙·친구 도전장·발견 리포트·최장 체인 계산기·타깃 사용자·갱신 주기 등 10문항), 출처·측정 주간 푸터(`데이터 출처: GenRank.com (한국어 인덱스 · 2026-12-27 / 2026-53주)`).
   - JSON-LD `WebSite` + `FAQPage`. JS가 부팅하면 같은 `#app`에 게임 UI를 렌더링합니다(JS 없이도 콘텐츠가 보이는 no-JS 검증 포함).
2. **브랜드별 정적 SEO 페이지 `dist/b/{slug}/index.html` — 전 1,320개**
   - 브랜드명(`<h1>`), 카테고리, GenRank 순위, 지난주 대비 변동(`▲`/`▼`/`NEW`), 주간 점수, **한방(막힘) 여부**, 이어지는 다음 진짜 브랜드(내부 `/b/{slug}` 링크 + GenRank 링크), **짝퉁 오타 퀴즈 미리보기**(실제 짝퉁 2개), 같은 카테고리 브랜드, 직접 링크 `GenRank.com에서 ‘{브랜드}’ 실제 순위 보기`.
   - **메타/OG 마무리(v3·v4)**: 브랜드마다 다른 `title`(`{브랜드} — {카테고리} GenRank #{순위} · {한방 브랜드 | 이어지는 브랜드 N개} · 브랜드 말잇기`), 카테고리·순위·주간 점수·측정 주간·지난주 대비 이동·연결 수·짝퉁 오타를 담은 `description`, `og:title`·`og:description`·`og:url`·`og:image`(1200×630) + **`og:image:alt`·`twitter:image:alt`**(브랜드별 맞춤), `canonical`, JSON-LD `WebPage` + `BreadcrumbList`, 측정 주간 표기. **`npm run verify:seo`**가 전 1,320개 + 홈을 전수 검사합니다(전부 PASS).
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
| 한방(막힘) 브랜드 | 292 (22.1%) |
| 방향 엣지 / 평균 다음 후보 | 11,756 / 8.91개 |
| 수제 짝퉁 사전 브랜드 | 133 |
| 평균 주간 점수 | 127.6 |
| 카테고리 수 | 244 |
| `public/data/brands.json` 크기 | 434 KB (gzip 98 KB) |

### 데이터 인사이트 계산 방식 (`src/insights.js` + `src/graph-report.js` — 전부 스냅샷에서 실시간 계산, 하드코딩 수치 없음)

- **그래프 발견 5가지**(`src/graph-report.js`): 위 「이번 주 발견 리포트」 — 최장 단순 체인(상한 DFS), 블랙홀 끝 글자·한방 확정 글자, 도달 불가 브랜드, 카테고리별 한방 비율(n≥10), 점수 상위 10% 비교. 그래프 규칙은 게임 기본값과 동일(두음법칙 ON · 자기 자신 제외).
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

## 디자인 시스템 — Toss-style Light Clean (v3)

**“게임에 집중이 안 되는 장식은 뺀다”** — 쿨그레이 캔버스에 흰 카드, 블루 1색만 액센트로 쓰는 라이트 클린 UI. 모든 토큰은 `src/styles.css` 상단 `:root`에 변수로 선언되어 있고, 이 문서의 값은 코드와 동일합니다.

### 색 토큰

| 용도 | 변수 | 값 |
| --- | --- | --- |
| 캔버스(배경) | `--canvas` | `#F2F4F6` |
| 카드 | `--card` | `#FFFFFF` |
| 입력·중첩 채움 | `--fill` | `#F9FAFB` |
| 헤어라인 / 강한 선 | `--line` / `--line-strong` | `#E5E8EB` / `#D1D6DB` |
| 본문 잉크 / 보조 / 3차 | `--ink` / `--ink-2` / `--ink-3` | `#191F28` / `#4E5968` / `#8B95A1` |
| **단일 액센트 블루** / 워시 / 딥 | `--blue` / `--blue-wash` / `--blue-deep` | **`#3182F6`** / `#E8F3FF` / `#2B73E0` |
| 정답·한방(에메랄드) / 워시 | `--green` / `--green-fill` | `#059669` / `#E7F8F1` |
| 오답·하트(레드) / 워시 | `--red` / `--red-fill` | `#F04452` / `#FFEBEE` |

- 상태 색(에메랄드·레드)은 **정답 공개·오답 공개·하트**에만 씁니다. 나머지는 블루 1색 + 중성 회색.
- 도전장 배너·발견 리포트 배지는 블루 워시(`#E8F3FF`), `재도전` 아웃컴 배지만 레드 워시를 씁니다.

### 타이포그래피

- 폰트: **Pretendard Variable** (오픈소스 CDN, `pretendardvariable-dynamic-subset.min.css`) → 시스템 한글 폰트 폴백. `letter-spacing: -0.01em`, `word-break: keep-all`.
- 스케일: 로고 타이틀 `17~18px/800` · 문제 헤드라인 `17px/800` · 선택지 브랜드명 `18px/800` · 요약 타이틀 `22px/800` · 본문 `15px/500` · 설명 `12~13px` · 메타/칩 `10.5~12px/600~800` · HUD 숫자 `21px/800` (`font-variant-numeric: tabular-nums`).
- 굵기는 800(제목·강조) / 700(버튼·라벨) / 600(메타) / 500(본문) 4단계만 사용.

### 간격 · 모양

- **4px 스케일**: `4 · 8 · 10 · 12 · 16 · 20 · 24px` (마이크로 4~8, 카드 내부 12~16, 섹션 16~20, 페이지 여백 모바일 16 / 데스크톱 24).
- 라운드 토큰: `--radius-xl: 24px`(게임·패널 카드) · `--radius-lg: 20px` · `--radius-md: 16px`(선택지·말풍선) · `--radius-sm: 12px`(탭·칩) · 알약 `999px`(탭·배지).
- 그림자: `--shadow-card: 0 2px 12px rgba(25,31,40,.04)` / `--shadow-float: 0 6px 20px rgba(25,31,40,.12)` — 그림자는 카드에만 은은하게, 게임 조작 요소는 테두리(`1px solid #E5E8EB`)로 구분.

### 단일 화면 예산 — 390×844 (모바일)

Playwright가 실제 픽셀로 검증하는 첫 화면 예산입니다(`scripts/verify_v2.py` · `scripts/verify_ui.py` · `scripts/verify_v3.py`):

| 구간 | 내용 | 높이 예산 |
| --- | --- | --- |
| 헤더 | 로고 + 제목/주간 라벨 + 규칙 버튼 | ~58px |
| 한 줄 소개 | `출근길 30초 · 진짜 브랜드 1개 vs 짝퉁 2개 끝말잇기` (한 줄 고정, `nowrap`) | ~20px |
| 서브 카피 | `아는 줄 알았던 브랜드의 진짜 이름 찾기 · 친구와 같은 5문제 대결` | ~18px |
| 모드 탭 4개 | 무한 도전 / 오늘의 5문제 / 내 도감 / 이번 주 데이터 (높이 34px) | ~46px |
| 게임 카드 | HUD(하트·점수·콤보·15초) → 타이머 바 → 이전 브랜드 → 문제 → **선택지 3개** → 두음법칙 스위치 | 카드 하단까지 **< 844px** |

- 검증 결과: 390×844에서 **선택지 3개와 두음법칙 스위치까지 스크롤 없이** 들어오며(가로 넘침 0), 1280×800 데스크톱에서는 중앙 게임 카드(최대 520px) + 오른쪽 스냅샷·순위 카드 2단 레이아웃.
- 도전장 배너는 게임 카드 맨 위 한 줄(높이 ~44px)로 압축해 5문제 진행 중에도 선택지 3개가 첫 화면 안에 남습니다.

### 빈 상태 · 오류 상태

- `brands.json` 로드 실패 → `데이터를 불러오지 못했어요` + **다시 시도** 버튼(재요청 성공 확인 테스트 포함).
- 도감·데이터 검색 결과 0건 → 전용 빈 상태 카드 + `검색·필터 지우기` / `검색어 지우기` 버튼.
- 도감에 기록 0건 → `아직 모은 브랜드가 없어요` + `첫 판 시작하기`.
- 발견 리포트 데이터가 비어 있으면 → `이번 주 발견 리포트를 준비하고 있어요` 안내 카드(빈 스냅샷에서도 NaN/undefined 없음 — 단위 테스트).
- 잘못된 도전장 링크(`?challenge=` 시드가 비었거나 허용 문자 밖) → 배너 없이 일반 무한 도전으로 폴백.
- `localStorage` 값이 깨졌거나 없을 때 → 모든 파서(`parseCollection`, `parseDailyRecord`, `parseBest`)가 기본값으로 폴백하고 게임은 정상 동작.
- 탭 전환 시 비활성 컨트롤러의 타이머·카운트다운·자동 진행을 모두 중지하고, 같은 `id`가 패널 간에 겹치지 않도록 데일리 패널은 `daily-` 접두사를 사용합니다.

---

## 아키텍처

```
             [GenRank API v2]  (https://www.genrank.com/api/v2, Authorization: Bearer ***)
                    │
                    │ scripts/fetch_snapshot.py   ← GENRANK_API_KEY 는 env/Secret 에서만 읽음
                    │   GET /categories?language=ko&limit=1000
                    │   GET /categories/{key}/rankings?language=ko&limit=100   (28개 카테고리)
                    ▼
        data/brands-snapshot.json  (1,737개, 커밋됨)
                    │
                    │ scripts/build_game_data.py   (카테고리·이름·점수 필터 + 연결성 통계)
                    ▼
        public/data/brands.json  (1,320개, 434 KB / gzip 98 KB, 커밋됨)
                    │
                    ├─ vite build ───────────────────────────────────────────────┐
                    │   dist/assets/index-*.js  (vanilla ES modules, no framework)│
                    │   dist/data/brands.json                                     │
                    │                                                             │
                    └─ node scripts/prerender.mjs ───────────────────────────────┤
                        dist/index.html  (정적 홈: 히어로·발견 리포트·대표 체인·도감 디렉터리·FAQ·JSON-LD)
                        dist/b/{slug}/index.html × 1,320
                        dist/sitemap.xml · dist/robots.txt
                                                                                ▼
 ┌──────────────────────────── 브라우저 (Vite + vanilla ES modules, no framework) ────────────────────────────┐
 │  src/hangul.js        음절 분해 · 두음법칙 · 초성                                                          │
 │  src/fakes.js         수제 짝퉁 사전 133개 + 결정적 한글 자모 변형기                                        │
 │  src/engine.js        후보 탐색 · 유명도 가중치 · 3지선다 턴 · 채점 · 세션(infinite / daily / drill / challenge) │
 │  src/daily.js         KST 날짜 키 · 시드 결정적 5문제 선택 · streak · 카운트다운 · 이모지 그리드             │
 │  src/challenge.js     친구 도전장 URL 파싱/생성 · 날짜 시드=데일리 · 승리/무승부/재도전 판정                 │
 │  src/graph-report.js  발견 리포트 엔진: 방향 그래프 · 상한 DFS 최장 체인 · 블랙홀 글자 · SCC · 카테고리 비교 │
 │  src/insights.js      주간 인사이트 · 이번 판 인사이트 · 카테고리 드릴 선택                                 │
 │  src/collection.js    내 브랜드 도감 모델(localStorage 파싱/기록/검색)                                       │
 │  src/ui/discovery.js  「이번 주 발견 리포트」 HTML 빌더(데이터 탭 + 프리렌더 공용)                           │
 │  src/ui/chain.js      게임 화면 · 타이머 · 공개 · 요약(인사이트 카드 + 친구 도전장 + 후속 CTA)               │
 │  src/ui/collection.js · src/ui/insights.js · src/ui/dom.js                                                   │
 │  src/main.js          셸 · 탭(무한/데일리/도감/데이터) · ?challenge= 부팅 · 해시 라우팅 · 모달 · 오류/빈 상태 │
 │  src/styles.css       디자인 토큰 · 모바일 우선 레이아웃 (Toss-style Light Clean)                            │
 └────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## GenRank API v2 — 실제로 호출하는 엔드포인트 (키 없음)

`scripts/fetch_snapshot.py`가 주간 스냅샷을 받을 때 호출하는 경로는 정확히 두 가지입니다. **API 키는 코드·저장소·브라우저 번들·git 이력 어디에도 없습니다** — 실행 시 환경변수 `GENRANK_API_KEY`(로컬) 또는 GitHub Secrets `GENRANK_API_KEY`(주간 Actions)로만 주입하고, 요청 헤더 `Authorization: Bearer <GENRANK_API_KEY>`에만 씁니다.

| 메서드 · 경로 | 쿼리 | 용도 |
| --- | --- | --- |
| `GET https://www.genrank.com/api/v2/categories` | `language=ko&limit=1000` | 카테고리 목록 + 각 카테고리 리더(리더 브랜드는 추가 호출 없이 수확) |
| `GET https://www.genrank.com/api/v2/categories/{key}/rankings` | `language=ko&limit=100` | 대상 28개 카테고리의 주간 상위 100위(순위·이전 순위·점수·`week_start`·`methodology_version`) |

- `{key}` 예: `services-financial`, `products-fashion`, `software-ecommerce` … — `TARGET_LEVEL2` 28개(+ `level=2`, 브랜드 150개 이상 소비자 카테고리 자동 보강).
- `/api/v2/runs`는 호출하지 않습니다(주간 기준 `weekStart`·`methodologyVersion`은 `rankings` 응답의 `meta`에서 읽음). 호출 간격 2.2초(30 req/min 제한 대응), 429 시 10초 대기 후 계속.
- 브라우저는 GenRank API를 직접 호출하지 않습니다(CORS 없음) — 매주 받아 둔 공개 스냅샷 `public/data/brands.json`만 서빙합니다.
- API 문서: <https://www.genrank.com/data/api> · API 키 발급: <https://www.genrank.com/api-key> · 데이터 출처 표기: <https://www.genrank.com/ko-kr>

### 주간 스냅샷 자동화

- `.github/workflows/update-snapshot.yml`
  - `schedule: cron: '0 0 * * 1'` (**매주 월요일 09:00 KST (UTC 00:00)** — GenRank의 일요일 주간 측정이 끝난 뒤) + 수동 `workflow_dispatch`
  - `python scripts/fetch_snapshot.py` → `python scripts/build_game_data.py` → `node --test tests/engine.test.mjs` → 변경 시 `public/data/brands.json`·`data/brands-snapshot.json` 커밋/푸시 → Vercel 자동 재배포(빌드 때 `prerender.mjs`가 홈·발견 리포트·1,320개 브랜드 페이지·사이트맵을 새 스냅샷으로 재생성).
  - API 키는 GitHub 저장소 **Secrets `GENRANK_API_KEY`** 에만 저장됩니다.
- **키 비노출 검증**: 번들·HTML·git 이력에 키 패턴 0건(문서·UI의 `GENRANK` 문자열은 출처 표기와 환경변수 이름뿐).

---

## 로컬 실행

요구 사항: **Node 20+** (테스트는 Node 24.11.1에서 검증), Python 3.12 (데이터 빌드·UI 검증용, Playwright는 선택).

```bash
# 저장소 루트에서
npm install

npm run dev            # Vite 개발 서버 (http://localhost:5173)
npm test               # 단위 테스트 69개 (tests/engine.test.mjs + tests/v2.test.mjs + tests/v3.test.mjs + tests/v4.test.mjs)
npm run build          # vite build && node scripts/prerender.mjs → dist/ (홈 + /b 1,320 + sitemap + robots)
npm run preview        # dist/ 미리보기 (http://localhost:4173)
npm run verify:seo     # dist/ SEO 전수 검사 — 전 1,320개 /b/ 페이지 + 홈의 title·description·og:*·canonical

npm run verify         # (선택) Playwright E2E — 무한 도전 390×844 / 1280×800
npm run verify:v2      # (선택) Playwright E2E — SSG·데일리·드릴·도감·데이터·브랜드 페이지·빈 상태
npm run verify:v3      # (선택) Playwright E2E — 발견 리포트·친구 도전장·공유 링크·clipboard·스크린샷
npm run verify:v4      # (선택) Playwright E2E — · 타깃 한 줄·리텐션 카드 · 최장 체인 계산기 · 결과 퍼널 · Empty State 3곳 · 스크린샷
# (verify:* 는 먼저 npm run build 로 dist/ 를 만든 상태에서 실행)

npm run data           # public/data/brands.json 재생성 (data/brands-snapshot.json → 정제 + 통계)
npm run og             # (선택) OG 이미지 재생성 (한글 폰트 필요)

# 주간 스냅샷을 직접 갱신할 때 (키는 환경변수로만 — 채팅·코드·파일에 남기지 않기)
GENRANK_API_KEY=*** python3 scripts/fetch_snapshot.py
python3 scripts/build_game_data.py
```

### 테스트 · 검증 결과

- **`npm test`: 69/69 pass** (`tests/engine.test.mjs` 25 + `tests/v2.test.mjs` 15 + `tests/v3.test.mjs` 16 + `tests/v4.test.mjs` 13)
  - 기존: 데이터 무결성(1,320개·한글 2~8자·GenRank URL·한방 292개·슬러그 안전/고유), 두음법칙, 유명도 가중치, 짝퉁 사전 133개·전 1,320개 변형기, 3지선다 턴 결정성, 채점·세션, 데일리(KST 경계·streak·이모지·폴백), 인사이트, 도감, queue 세션, 프리렌더 산출물.
  - **v3 그래프 발견(`tests/v3.test.mjs`)**: 노드·엣지·한방 수가 `engine.candidatesFor` 직접 계산과 일치(1,320 · 11,756 · 292), 백분율·평균 일관성, 결정성(같은 입력 → 같은 리포트), **최장 체인의 모든 인접 연결을 엔진 후보 탐색 + 두음법칙으로 하나씩 검증**(중복 없음·존재 브랜드·길이 ≥15), `verifyChainEdges`가 깨진 연결·중복·미존재 브랜드를 거부, 블랙홀 글자(끝 수·시작 수·차이·배율·최대 deficit)와 100% 한방 글자(모든 해당 브랜드가 `engine.isDeadEnd`) 수학적 대조, 도달 불가 327개·격리 시작 글자 143개·SCC·2-사이클 상호성, 카테고리 한방 비율(n≥10) 최댓값/최솟값·상위 10% 경계 점수(237.24)·평균 다음 후보·한방/도달 불가 비율 독립 재계산 대조, 발견 5개 필드 완결성, NaN/undefined 전수 스캔 0, 빈 데이터셋 안전 0값.
  - **v3 친구 도전장**: URL 생성/파싱 왕복(`?challenge=20261230&target=118&name=휘수`), 시드·이름·목표 새니타이즈와 잘못된 입력 → null, **날짜 시드가 그날 오늘의 5문제와 5개 브랜드·A/B/C 선택지 순서·점수까지 완전히 동일**(두 세션 나란히 재생), 비날짜 시드 결정성·중복 없음, 승리/무승부/재도전/도전 완료 판정, 배너 문구(`도전장 · 목표 118점 — 같은 5문제로 승부!`), 복수전 링크, 같은 답 → 같은 점수 재현.
  - **v3 프리렌더·메타**: 정적 홈에 새 한 줄 소개·서브 카피·발견 리포트 5장·실제 수치 헤드라인(124개 체인·스 122/25·도달 불가 327개·상위 10% 9.33 vs 8.86)·도전장 링크·FAQ 신규 항목, 브랜드 페이지의 브랜드별 title(연결 수)·description(카테고리·순위·점수·이동·연결)·`og:image:alt`·`twitter:image:alt`·canonical, 한방 브랜드 페이지 문구.
  - **v3 문서**: README가 발견 수치·디자인 토큰·API 경로·cron·스크린샷 링크를 담고 있는지 가드.
  - **v4 최장 체인 계산기(`tests/v4.test.mjs`)**: 선택한 브랜드에서 시작하는 최장 체인의 모든 인접 연결을 두음법칙·중복 없음·존재 브랜드로 검증하고 greedy 기준보다 짧지 않음 확인, 도달 가능 브랜드 수 독립 BFS 대조, 블랙홀 글자·이어 줄 브랜드 수를 `engine.candidatesFor`와 대조(한방 브랜드는 길이 1·outCount 0), 상위 N%가 전체 1,320개 greedy 길이 표와 rank/백분위 정의에 일치하고 결정적(최장 브랜드 rank 1·상위 1%), 모르는 브랜드 null·빈 그래프 안전, `/?chain=` URL·공유 문구 왕복.
  - **v4 리텐션·Empty State·프리렌더·SEO**: `effectiveStreak`(오늘/어제/2일 전/빈 기록), `kstDateLabel` 요일, `pickDailyTheme` 결정성·유효성·14일 테마 회전(≥5종), `popularBrands` 결정성·추천 버튼·초기화 버튼 마크업, 리텐션 카드(연속·도감 N/1,320·카운트다운·오늘의 테마) 마크업, 정적 홈의 타깃 한 줄·리텐션 카드·미니 카드·계산기 안내·FAQ, **전 1,320개 `/b/` 페이지 + 홈 SEO 전수 감사(`auditSeo`) 0실패**, 결과 퍼널 마크업 가드, README 문서 가드.
- **`npm run build`**: 성공 — `vite build` 약 4초 + `prerender` 약 0.3초. 홈 `dist/index.html` **196.1 kB**, 브랜드 페이지 1,320개, sitemap 1,321 URL.
- **`npm run verify:seo`: PASS** — 전 1,320개 `/b/{slug}/index.html` + 홈에서 `<title>`·`description`·`og:title`·`og:description`·`og:url`·`canonical` 전부 존재, 브랜드명 포함, `og:title`=`title`, `og:description`=`description`, URL 일치, 전부 고유.
- **`python3 scripts/verify_v4.py`: 81/81 pass** — 정적 v4 산출물, 390×844 첫 화면(타깃 한 줄·리텐션 카드·카운트다운 틱·테마·미니 카드·선택지 3개·두음법칙 스위치가 844px 위), 계산기(다이소 128개 체인, 상위 36%, 도달 887개, 블랙홀 ‘리’ 39개, 체인 카드 8개 + 전체 128개 펼치기 두음법칙 전 연결 검증, 공유 clipboard, `/?chain=토스`, 모르는 브랜드 Empty State), Empty State 3곳(계산기·데이터 검색·도감 필터), 결과 퍼널(오늘의 5문제 오답 → Primary 도전장 clipboard · Secondary 틀린 문제 다시 풀기 · Link CTA → 드릴 정답 → Secondary 방금 본 브랜드로 체인 계산 → 계산기 → 첫 화면 streak 1일·도감 수집률 갱신), 데스크톱 1280×800, 에러 0.
- **`python3 scripts/verify_ui.py`: 103/103 pass** — 기존 삼지선다 무한 도전 E2E, 콘솔/페이지/네트워크 에러 0.
- **`python3 scripts/verify_v2.py`: 161/161 pass** — 정적 산출물·no-JS 홈·500→재시도·모바일 390×844 전체 앱 흐름(무한→요약→드릴→데이터→도감→데일리→딥링크)·깨진 localStorage·브랜드 페이지·데스크톱 1280×800, 에러 0·가로 넘침 0.
- **`python3 scripts/verify_v3.py`: 88/88 pass** — 정적 v3 산출물, 첫 화면(한 줄 소개·서브 카피·선택지 3개·두음법칙 스위치가 844px 위), 데이터 탭 **맨 위** 발견 리포트(5장·실제 수치·체인 펼치기 전 연결 두음법칙 검증·`/b/` 15+·GenRank 15+ 링크), 친구 도전장(배너·탭 라벨 `친구 도전`·1/5·하트 없음·5문제 결정적 재생·승리 아웃컴·공유 링크 DOM·**클립보드 읽기 대조**·복수전 링크·무한 도전 복귀 시 쿼리 제거·목표 9999 → 재도전 + `같은 문제로 다시 도전`·같은 첫 문제), 목표 없는 도전장, 잘못된 시드 폴백, **데일리 공유 링크가 오늘의 5문제와 완전히 같은 5문제·선택지 순서로 재생되어 무승부 판정**, 무한 도전 요약의 5문제 도전장 버튼, 데스크톱 발견 리포트, 에러 0·가로 넘침 0.
- **스크린샷(v4)**: `verification/v4-mobile-home.png`, `v4-mobile-chain.png`, `v4-mobile-result.png`, `v4-mobile-empty.png`.
- **스크린샷(v3)**: `verification/v3-mobile-home.png`, `v3-mobile-report.png`, `v3-mobile-challenge.png`, `v3-mobile-summary.png` (+ `v3-desktop-report.png`), `verification/v2-mobile-daily.png`, `v2-mobile-collection.png`, `v2-mobile-insights.png`, `v2-brand-page.png`.

### AI 도구 사용 범위

- **코드**: AI 코딩 어시스턴트의 도움으로 코드 작성·리팩터링·테스트 초안·문서 정리를 진행했습니다.
- **사람이 직접 한 것**: 게임 규칙·점수 체계·UX/디자인 방향, 짝퉁 사전 133개 큐레이션, 데이터 정제 기준, 최종 검수·배포.
- **AI TTS**: 데모 영상의 음성 내레이션은 AI TTS로 합성했습니다.
- **남의 자료**: 데이터는 GenRank.com 공개 API v2(한국어 인덱스 · `weekStart=2026-12-27` · methodology v7.3)만 사용했습니다. Pretendard 한글 폰트(오픈소스, CDN) 외의 외부 이미지·텍스트·코드는 사용하지 않았습니다.

---

## 프로젝트 구조

```
brand-wordchain/
├── index.html                    # SEO·OG 메타, Pretendard CDN, #app (prerender가 정적 콘텐츠 주입)
├── vite.config.js                # base './', outDir dist
├── vercel.json                   # cleanUrls, trailingSlash false, brands.json 캐시 헤더
├── package.json                  # build = vite build && node scripts/prerender.mjs, test = engine+v2+v3+v4, verify:seo / verify:v4
├── data/
│   ├── brands-snapshot.json      # 주간 스냅샷 원본 (커밋)
│   └── raw_categories.json       # 카테고리 메타 (gitignore, 없으면 fetch 시 재요청)
├── scripts/
│   ├── fetch_snapshot.py         # GenRank API v2 → brands-snapshot.json (키는 env만)
│   ├── build_game_data.py        # 정제 + 연결성 통계 → public/data/brands.json
│   ├── prerender.mjs             # SSG: 홈(발견 리포트 포함) + /b/{slug} 1,320 + sitemap + robots
│   ├── make_og_image.py          # public/og-image.png (Pillow)
│   ├── verify_ui.py              # Playwright E2E (무한 도전)
│   ├── verify_v2.py              # Playwright E2E (SSG·데일리·드릴·도감·데이터·브랜드 페이지)
│   ├── verify_v3.py              # Playwright E2E (발견 리포트·친구 도전장·공유·스크린샷)
│   ├── verify_seo.mjs            # /b/{slug} 1,320개 + 홈 title/description/og:*/canonical 전수 감사
│   └── verify_v4.py              # Playwright E2E (리텐션 카드·최장 체인 계산기·퍼널·Empty State·v4 스크린샷)
├── public/
│   ├── data/brands.json          # 게임 데이터 (1,320개, 커밋)
│   ├── brand-page.css            # /b/{slug} 정적 페이지 전용 스타일
│   ├── og-image.png              # 1200×630
│   └── favicon.svg
├── src/
│   ├── main.js · styles.css
│   ├── hangul.js · fakes.js · engine.js
│   ├── daily.js · challenge.js · graph-report.js · insights.js · collection.js
│   ├── chain-calc.js             # 내 브랜드 최장 체인 계산기 (최장 경로 DFS·도달 BFS·상위 N%·공유)
│   └── ui/dom.js · ui/chain.js · ui/collection.js · ui/insights.js · ui/discovery.js · ui/retention.js · ui/empty.js · ui/chain-calc.js
├── tests/
│   ├── engine.test.mjs           # 25 tests
│   ├── v2.test.mjs               # 15 tests (daily·insights·collection·queue·prerender)
│   ├── v3.test.mjs               # 16 tests (graph-report·challenge·prerender v3·docs)
│   └── v4.test.mjs               # 13 tests (chain-calc·effectiveStreak/theme·empty state·SEO audit·funnel·docs)
├── verification/*.png            # UI 검증 스크린샷 (v3-*.png = README 대표 이미지)
└── .github/workflows/update-snapshot.yml
```

---

## 배포 · 대회 정보

- **Vercel**: Framework Vite · Build `npm run build` · Output `dist` · GitHub `main` 푸시 시 자동 배포.
- **GitHub Secrets**: `GENRANK_API_KEY` (주간 자동 갱신 전용).
- **도메인**이 `brand-wordchain.vercel.app`이 아니게 되면 `scripts/prerender.mjs`의 `SITE_URL`, `src/challenge.js`의 `CHALLENGE_SITE`, `index.html`의 `canonical`/`og:url`/`og:image`를 함께 수정합니다.
- **GenRank.com Dev Contest 2027** (development track · 온라인 해커톤)
  - 제출 마감: **2027-01-11 23:59 KST** · 결과 발표: **2027-01-19**
  - 출품작 이름: **브랜드 말잇기 — 다이소? 다잇소? 다없소?** (`brand-wordchain`)
