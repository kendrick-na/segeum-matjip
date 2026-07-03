# 세금맛집 (Tax Restaurant) MCP

> 공직자 법인카드가 검증한, 리뷰 없는 진짜 맛집.
> 카카오 AGENTIC PLAYER 10 MCP 공모전 출품작.

리뷰는 건당 500원에 조작되지만, 공직자가 업무추진비로 반복해서 간 식당은 조작할 수 없습니다.
서울시 업무추진비 공공데이터 + 식약처 위생점검을 교차한 **복합 신뢰 스코어**로,
카카오톡에서 대화로 검증된 맛집을 찾아줍니다.

## 구조
```
src/
  types.ts        데이터 모델 (Restaurant / TrustBreakdown)
  normalize.ts    상호명 정규화 엔진 ★해자 (곤트란쉐리에 4표기 → 1로)
  trustScore.ts   복합 신뢰스코어 (재방문40+다양성25+위생20+인증10+최근5)
  kakao.ts        카카오맵 지오코딩
  foodsafety.ts   식약처 위생처분 교차
  shareCard.ts    지역 TOP 공유카드 (정적 SVG)
  store.ts        데이터 스토어 (실데이터 없으면 더미 폴백)
  tools.ts        MCP tool 4종 정의
  server.ts       서버 진입점 (stdio / http 듀얼모드)
scripts/
  fetch_expense.ts       서울 업추비 수집
  build_restaurant_db.ts 정규화+지오코딩+위생교차 → restaurants.json
  test_logic.ts          핵심 로직 검증
```

## MCP Tool 10종 (신뢰 4 + 재미 4 + 국회의원 특별관 2)
**🏛️ 신뢰 축**
| tool | 설명 |
|---|---|
| `find_tax_restaurant` | 지역·음식·상황(접대/회식/일반) 필터 → 신뢰등급 순 추천 |
| `why_trusted` | "왜 이 집이 믿을 만한가" 근거 설명 (설명가능한 신뢰) |
| `estimate_budget` ⭐킬러 | "이 집 N명이면 1인 실결제 얼마" (인원 없으면 건당 평균 폴백) |
| `find_hidden_gems` ⭐킬러 | 공무원 재방문↑ × 대중 리뷰↓ = 숨은 실력파 발굴 |
> `find_tax_restaurant`가 지역(내 주변 동네) 검색까지 흡수 (PlayMCP 권장 10개 준수)

**🎉 재미 축 (본선 투표)**
| tool | 설명 |
|---|---|
| `department_favorites` | "OO기관은 어디서 먹나" 부처별 최애 맛집 |
| `lunch_roulette` | 검증된 후보만 돌리는 점심 룰렛 (mood 필터) |
| `guess_quiz` | "몇 번 갔게?" 퀴즈 (문제→reveal 정답분리, 단서 제공) |
| `region_top_card` | 지역 TOP5 공유카드 (투표 CTA 포함, 정적 이미지) |

**🗳️ 국회의원 특별관 (전국 바이럴)**
| tool | 설명 |
|---|---|
| `assembly_restaurants` | "우리 지역 국회의원 맛집" 전국 지역구별 (정치자금 식대 검증) |
| `bipartisan_favorites` | "여야 공통 맛집" 여당·야당 의원이 모두 간 집 = 정치성향 무관 검증 |

> 위생 판정은 **3진**(무처분 확인/처분 이력/미확인) — "미확인=무죄" 처리 안 함(정직성).
> 데이터: 서울 공무원 14,200곳(2026 실시간) + 전국 국회의원 3,295곳(2024).

---

## 🚀 실행 순서 (나현덕님)

### 0. 설치
```bash
npm install
```

### 1. 키 3개 발급 → .env 작성
```bash
cp .env.example .env
```
- **SEOUL_API_KEY**: https://data.seoul.go.kr 로그인 → 인증키 신청 (OA-22156 데이터셋)
  - ⚠️ 발급 시 데이터셋 "Open API" 탭에서 **정확한 서비스명** 확인 → `.env`에 `SEOUL_SERVICE_NAME=...` 추가
- **KAKAO_REST_API_KEY**: https://developers.kakao.com → 앱 생성 → REST API 키
- **FOODSAFETY_API_KEY**: https://www.foodsafetykorea.go.kr → Open API 신청

### 2. 데이터 빌드
```bash
npm run fetch-data       # 서울 업추비 수집 → data/expenses.json
npm run build-db         # 정규화+지오코딩+위생교차 → data/restaurants.json
npm run prerender-cards  # 지역별 공유카드 정적 생성 → data/cards/ (선택)
```
> 키 없이도 테스트 가능: 데이터 없으면 서버가 더미로 실행됨.
> ⚠️ 빌드 후 콘솔의 "raw N건 → 식당 M곳" 통계를 기획서 실측 근거로 사용.

### 3. 로컬 테스트
```bash
npm run dev           # stdio 모드 (Claude Desktop 등에서 테스트)
npx tsx scripts/test_logic.ts   # 핵심 로직 검증
```

### 4. PlayMCP 배포 (공모전 제출)
```bash
npm run build
MODE=http PORT=3000 npm start   # HTTP 모드 → 카카오 클라우드에 배포
```
- 카카오 클라우드에 배포 (공모전 예선 참가자 무료 제공)
- 배포된 Endpoint(`https://.../mcp`)를 **PlayMCP 개발자 콘솔**에 "새 MCP 서버 등록"
- 심사 요청 → 통과 후 **"전체 공개"로 전환** (필수!)
- [Player 예선 참여] 버튼으로 제출

### ⏰ 마감
- **심사 요청: 7/7까지** (7/10 완료) — 접수 7/14보다 앞당김. 이거 놓치면 끝.
- 시상식: 10/23

---

## 차별화 (경쟁 대비)
| | coroke.net / 공무원맛집 | 세금맛집 |
|---|---|---|
| 데이터 | 국회의원(정치편중) | 서울 지자체(생활밀착) |
| 검증 | 단순 방문 집계 | **위생 교차 복합 신뢰스코어** |
| 채널 | 웹/앱 | **카톡 MCP 대화형** (아무도 MCP로 안 함) |
| 정규화 | 미공개 | **상호명 정규화 엔진** |
| 톤 | 감시 | 신뢰 맛집 발견 |
