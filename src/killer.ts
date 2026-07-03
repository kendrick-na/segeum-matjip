// 킬러 기능 로직 — 경쟁사가 데이터를 가지고도 안 한 것들.
// ① 1인당 실결제액(추정) ② 숨은맛집 갭스코어 ③ 목적별 검증

import type { Restaurant } from './types.js';

/** ① 실결제액 추정 — 인원 있으면 1인당, 없으면 건당 평균으로 폴백.
 *  ⚠️ 서울 업추비에 인원 필드가 없을 수 있어 폴백 필수 (킬러가 죽지 않게).
 *  네이버는 메뉴 정가만, 우리는 공무원이 실제 긁은 결제액 기반. */
export interface AmountEstimate {
  mode: 'per_person' | 'per_visit'; // 1인당 or 건당
  amount: number;                   // 천원 단위
}

export function estimateAmount(r: Restaurant): AmountEstimate | null {
  if (r.totalHeadcount && r.totalHeadcount > 0) {
    return { mode: 'per_person', amount: Math.round(r.totalAmount / r.totalHeadcount / 1000) * 1000 };
  }
  // 폴백: 인원 데이터 없으면 방문 1회당 평균 결제액
  if (r.visitCount > 0) {
    return { mode: 'per_visit', amount: Math.round(r.totalAmount / r.visitCount / 1000) * 1000 };
  }
  return null;
}

/** (하위호환) 1인당 금액 — 인원 있을 때만 */
export function perPersonAmount(r: Restaurant): number | null {
  const e = estimateAmount(r);
  return e?.mode === 'per_person' ? e.amount : null;
}

/** 금액을 정직하게 표기 (모드별) */
export function perPersonLabel(r: Restaurant): string {
  const e = estimateAmount(r);
  if (!e) return '결제액 정보 없음';
  const man = (e.amount / 10000).toFixed(1);
  return e.mode === 'per_person'
    ? `1인 약 ${man}만원대 (공무원 실결제 추정)`
    : `1회 평균 약 ${man}만원 결제 (인원 미공개 → 건당 기준)`;
}

/** ② 숨은맛집 갭스코어 — 공무원 재방문 高 × 대중 인지도 低.
 *  "마케팅 안 하는데 공무원은 계속 가는 집" = 리뷰불신 시대 역발상 발굴. */
export function hiddenGemScore(r: Restaurant): number {
  // 공무원 재방문 점수 (많을수록 高)
  const officialScore = Math.min(1, Math.log(r.visitCount + 1) / Math.log(15));
  // 대중 인지도 (리뷰 많을수록 高) — 없으면 인지도 낮다고 간주
  const reviews = r.publicReviewCount ?? 0;
  const publicScore = Math.min(1, Math.log(reviews + 1) / Math.log(500));
  // 갭 = 공무원은 높은데 대중은 낮은 정도
  const gap = officialScore - publicScore;
  return Math.round(Math.max(0, gap) * 100);
}

/** 숨은맛집인가? (공무원 검증 강 + 대중 인지도 낮음)
 *  ⚠️ 대중 리뷰수 데이터가 있어야 판정 (없으면 갭 계산 불가 → 숨은맛집 남발 방지).
 *  기준: 공무원 5회+ 방문 & 대중 리뷰수 확보 & 갭스코어 30+ */
export function isHiddenGem(r: Restaurant): boolean {
  if (r.publicReviewCount === undefined) return false; // 리뷰수 없으면 판정 안 함
  return r.visitCount >= 5 && hiddenGemScore(r) >= 30;
}

/** ③ 목적별 검증 요약 — "접대 27건, 회식 15건" */
export function purposeSummary(r: Restaurant): string {
  const entries = Object.entries(r.purposeCounts ?? {})
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  if (entries.length === 0) return '';
  return entries.map(([p, c]) => `${p} ${c}건`).join(', ');
}

/** 특정 목적(접대/회식)으로 검증된 집인지 */
export function verifiedFor(r: Restaurant, purpose: string): number {
  const counts = r.purposeCounts ?? {};
  let sum = 0;
  for (const [k, v] of Object.entries(counts)) {
    if (k.includes(purpose)) sum += v;
  }
  return sum;
}
