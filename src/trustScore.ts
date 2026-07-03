// 복합 신뢰 스코어 엔진 — 세금맛집의 심장.
// 단일 지표(방문 횟수)가 아니라 여러 공공데이터를 교차하는 것이 차별점.
// 기획서 가중치: 재방문40 + 기관다양성25 + 위생무처분20 + 인증10 + 최근성5

import type { Restaurant, TrustBreakdown } from './types.js';

/** 로그 스케일 정규화 (방문 횟수는 편차가 커서 로그로 완만하게) */
function logScale(value: number, max: number): number {
  if (value <= 0) return 0;
  return Math.min(1, Math.log(value + 1) / Math.log(max + 1));
}

/** 최근성 점수 — 최근 방문일 기준. 오늘 날짜는 인자로 주입(재현성). */
function recencyScore(lastVisit: string, today: string): number {
  const last = new Date(lastVisit).getTime();
  const now = new Date(today).getTime();
  if (isNaN(last) || isNaN(now)) return 0.5;
  const days = (now - last) / (1000 * 60 * 60 * 24);
  if (days <= 180) return 1;      // 6개월 내
  if (days <= 365) return 0.7;    // 1년 내
  if (days <= 730) return 0.4;    // 2년 내
  return 0.2;
}

/**
 * 신뢰 스코어 산출 + 설명 생성.
 * @param r 정규화된 식당
 * @param today 오늘 날짜 (YYYY-MM-DD) — 재현성 위해 주입
 */
export function computeTrust(r: Restaurant, today: string): TrustBreakdown {
  // ① 재방문 (40%) — 로그 스케일, 20회를 상한으로
  const visitScore = logScale(r.visitCount, 20) * 40;

  // ② 기관 다양성 (25%) — 여러 부서가 갈수록 신뢰↑. 5개 기관을 상한
  const uniqueDepts = new Set(r.departments).size;
  const diversityScore = logScale(uniqueDepts, 5) * 25;

  // ③ 위생 (20%) — 3진: 무처분 확인=20 / 처분 이력=0 / 미확인=10(중립, 만점 금지)
  const hygieneScore = r.hygieneStatus === 'clean' ? 20
    : r.hygieneStatus === 'violation' ? 0
    : 10; // unknown


  // ④ 인증 (10%) — 백년가게/모범음식점
  let certScore = 0;
  if (r.isCenturyStore) certScore += 6;
  if (r.isModelRestaurant) certScore += 4;
  certScore = Math.min(10, certScore);

  // ⑤ 최근성 (5%)
  const recScore = recencyScore(r.lastVisit, today) * 5;

  const total = Math.round(visitScore + diversityScore + hygieneScore + certScore + recScore);

  return {
    visitScore: Math.round(visitScore),
    diversityScore: Math.round(diversityScore),
    hygieneScore,
    certScore,
    recencyScore: Math.round(recScore),
    total,
    explanation: buildExplanation(r, total),
  };
}

/** 총점 → 등급 */
export function toGrade(total: number): Restaurant['trustGrade'] {
  if (total >= 80) return 'S';
  if (total >= 65) return 'A';
  if (total >= 45) return 'B';
  return 'C';
}

/** 설명가능한 신뢰 — "왜 이 집이 믿을 만한지" 자연어 근거 */
function buildExplanation(r: Restaurant, total: number): string {
  const parts: string[] = [];
  const deptCount = new Set(r.departments).size;

  parts.push(`${deptCount}개 기관이 총 ${r.visitCount}번 재방문`);
  if (r.hygieneStatus === 'clean') parts.push('위생처분 0건');
  else if (r.hygieneStatus === 'violation') parts.push('⚠️ 위생 행정처분 이력 있음');
  else parts.push('위생 미확인');
  if (r.isModelRestaurant) parts.push('모범음식점');
  if (r.isCenturyStore) parts.push('백년가게');

  const grade = toGrade(total);
  return `${parts.join(' + ')} → 세금맛집 신뢰등급 ${grade} (${total}점)`;
}
