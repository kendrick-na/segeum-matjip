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

/** 숨은맛집인가?
 *  대중 리뷰수 데이터가 있으면 → 원래 정의(공무원 高 × 대중 인지도 低)로 갭 판정.
 *  리뷰수가 없으면 → 대체 정의: "소수 기관이 조용히 반복 방문하는 진짜 단골집".
 *    유명해서 여러 기관이 몰리는 집(대중적)이 아니라, 적은 기관(1~4곳)이 여러 번(6회+)
 *    찾는 집 = 마케팅 안 해도 아는 사람은 계속 가는 숨은 실력파. 백년가게·모범음식점
 *    인증도 없으면(공식 홍보 X) 더 확실한 "숨은" 집. */
export function isHiddenGem(r: Restaurant): boolean {
  if (r.publicReviewCount !== undefined) {
    // 리뷰수 있음 → 원래 갭스코어 판정
    return r.visitCount >= 5 && hiddenGemScore(r) >= 30;
  }
  // 리뷰수 없음 → 반복 단골도 + 소수 기관 + 미인증 기준
  const deptCount = new Set(r.departments).size;
  const repeatPerDept = deptCount > 0 ? r.visitCount / deptCount : 0;
  const notFamous = deptCount <= 6;                 // 여러 기관이 몰린 유명집 아님
  const loyal = r.visitCount >= 6 && repeatPerDept >= 2; // 반복 방문(단골)
  const noBadge = !r.isCenturyStore && !r.isModelRestaurant; // 공식 인증(홍보) 없음
  return notFamous && loyal && noBadge;
}

/** 숨은맛집 근거 한 줄 (왜 숨은맛집인지) */
export function hiddenGemReason(r: Restaurant): string {
  if (r.publicReviewCount !== undefined) {
    return `공무원 ${r.visitCount}회 방문 vs 대중 리뷰 ${r.publicReviewCount}개 — 아는 사람만 아는 집`;
  }
  const deptCount = new Set(r.departments).size;
  return `${deptCount}개 기관이 조용히 ${r.visitCount}회 반복 방문 · 홍보 없이 검증된 단골집`;
}

/** 긴 집행목적 원문에서 짧은 유형 키워드만 추출 ("...관련간담회비용" → "간담회") */
function purposeType(raw: string): string {
  const p = raw || '';
  if (/오찬|만찬|조찬/.test(p)) return '오찬·만찬';
  if (/간담/.test(p)) return '간담회';
  if (/회의|자문|협의|워크숍|워크샵/.test(p)) return '회의·자문';
  if (/접대|의전|초청|격려|위문/.test(p)) return '접대·의전';
  if (/회식|직원|부서/.test(p)) return '회식';
  if (/행사|기념|축하/.test(p)) return '행사';
  return '업무추진';
}

/** ③ 목적별 검증 요약 — 긴 원문을 유형으로 묶어 "간담회 27건, 회의·자문 15건" */
export function purposeSummary(r: Restaurant): string {
  const typed: Record<string, number> = {};
  for (const [p, c] of Object.entries(r.purposeCounts ?? {})) {
    const t = purposeType(p);
    typed[t] = (typed[t] ?? 0) + c;
  }
  const entries = Object.entries(typed).sort((a, b) => b[1] - a[1]).slice(0, 3);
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
