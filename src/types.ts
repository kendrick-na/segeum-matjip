// 세금맛집 — 핵심 데이터 모델
// 경쟁 서비스(DishyCovery) Store/Visit/Keyword 구조를 참고하되,
// 위생처분 교차 + 신뢰스코어를 추가한 것이 차별점.

/** 서울 업무추진비 원본 1건 (OA-22156 raw row) */
export interface ExpenseRecord {
  department: string;   // 부서명
  usedAt: string;       // 사용일시 (YYYY-MM-DD)
  place: string;        // 사용장소 (상호명 원본 — 표기 불일치 있음)
  areaHint?: string;    // EXEC_LOC 괄호 안 주소 (지오코딩·정규화 힌트)
  amount: number;       // 집행금액 (원)
  purpose: string;      // 집행목적 (회의/접대/간담회 등)
  target?: string;      // 집행대상
  headcount?: number;   // 집행인원 (대상인원) — 1인당 계산용
}

/** 정규화된 식당 (여러 ExpenseRecord가 하나로 합쳐진 실체) */
export interface Restaurant {
  id: string;                 // 정규화 키 (상호명+동 기반 해시)
  name: string;               // 대표 상호명 (정규화 후)
  rawNames: string[];         // 합쳐진 원본 표기들 (곤트란쉐리에 / 곤트란쉐리에(중구) ...)
  address?: string;           // 주소 (카카오맵 지오코딩)
  lat?: number;
  lng?: number;
  category?: string;          // 음식 카테고리 (한식/중식/일식/양식 등)
  visitCount: number;         // 총 재방문(집행) 횟수
  departments: string[];      // 방문한 기관/부서 (다양성 지표)
  totalAmount: number;        // 누적 집행금액
  lastVisit: string;          // 최근 방문일
  purposes: string[];         // 집행목적들 (접대/회식 비중 판단용)
  // 킬러 기능용 필드
  totalHeadcount: number;     // 누적 집행인원 (1인당 계산용)
  purposeCounts: Record<string, number>; // 목적별 방문 횟수 (접대 27 / 회식 15)
  publicReviewCount?: number; // 대중 리뷰수 (카카오맵) — 숨은맛집 갭 계산용
  publicRating?: number;      // 대중 평점 (카카오맵)
  // 위생·인증 교차 (식약처/공공데이터)
  // ⚠️ 3진: 'clean'(무처분 확인) / 'violation'(처분 이력) / 'unknown'(데이터 미확인)
  //   미확인을 '무죄'로 처리하면 안 됨 — 신뢰 서비스의 정직성 원칙.
  hygieneStatus: 'clean' | 'violation' | 'unknown';
  hasHygieneViolation: boolean;   // (하위호환) violation 여부
  isModelRestaurant?: boolean;    // 모범음식점?
  isCenturyStore?: boolean;       // 백년가게?
  // 산출된 신뢰 등급
  trustScore: number;         // 0~100
  trustGrade: 'S' | 'A' | 'B' | 'C';
}

/** 신뢰 스코어 산출 근거 (설명가능한 신뢰 — why_trusted용) */
export interface TrustBreakdown {
  visitScore: number;        // 재방문 (40%)
  diversityScore: number;    // 기관 다양성 (25%)
  hygieneScore: number;      // 위생 무처분 (20%)
  certScore: number;         // 백년가게·모범음식점 (10%)
  recencyScore: number;      // 최근성 (5%)
  total: number;
  explanation: string;       // "서초구청 등 4개 기관이 3년간 9번 재방문 + 위생처분 0건 → A등급"
}
