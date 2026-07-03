// 식약처 위생 교차 — 행정처분 이력 + 모범음식점.
// ★3진 원칙: 위생 인덱스가 실제로 로드된 경우에만 무처분/처분 판정.
//   키가 없어 인덱스를 못 받았으면 'unknown'(미확인) — "미확인=무죄" 금지.
//
// 성능: 식당마다 개별 조회 대신 위생처분·모범음식점 전체 목록을 미리 받아
//   정규화 상호명으로 메모리 매칭.

import { normalizeName } from './normalize.js';

const KEY = process.env.FOODSAFETY_API_KEY;

export interface HygieneResult {
  status: 'clean' | 'violation' | 'unknown';
  isModel: boolean;
}

// 위생처분/모범음식점 정규화 상호명 인덱스
let violationSet: Set<string> | null = null;
let modelSet: Set<string> | null = null;
let indexLoaded = false; // 인덱스를 실제로 로드했는가 (판정 신뢰성 근거)

/** 행정처분(I2630) + 모범음식점 전체 목록을 정규화 상호명 Set으로 로드 */
async function loadIndex(): Promise<void> {
  if (indexLoaded) return;
  violationSet = new Set();
  modelSet = new Set();
  if (!KEY) {
    indexLoaded = false; // 키 없음 → 인덱스 미로드 → 전부 unknown
    return;
  }

  try {
    // 식약처 식품안전나라 API: 행정처분(I2630). 한 번에 1000건 → 페이징으로 전체 수집.
    const PAGE = 1000;
    for (let start = 1; start <= 20000; start += PAGE) {
      const end = start + PAGE - 1;
      const vurl = `https://openapi.foodsafetykorea.go.kr/api/${KEY}/I2630/json/${start}/${end}`;
      const vres = await fetch(vurl);
      const vdata = (await vres.json()) as any;
      const vrows = vdata?.I2630?.row ?? [];
      if (vrows.length === 0) break; // 더 없으면 종료
      for (const r of vrows) {
        // I2630 실제 업소명 필드 = PRCSCITYPOINT_BSSHNM ("민속집" 등). BSSHNM은 폴백.
        const nm = r['PRCSCITYPOINT_BSSHNM'] ?? r['BSSHNM'] ?? r['업소명'] ?? '';
        if (nm) violationSet.add(normalizeName(nm));
      }
      if (vrows.length < PAGE) break; // 마지막 페이지
    }
    // 모범음식점: 행안부 표준데이터(data.go.kr 15155052) — 별도 키 체계라
    //   FOODSAFETY_API_KEY로는 못 받음. 연동 시 여기에 추가.
    //   현재는 modelSet 비어있음 → isModel 항상 false (기획서에 정직 표기).
    indexLoaded = violationSet.size > 0; // 처분 데이터를 실제로 받았을 때만 신뢰
  } catch {
    indexLoaded = false;
  }
}

/** 특정 식당의 위생 상태 (3진 판정) */
export async function checkHygiene(name: string): Promise<HygieneResult> {
  await loadIndex();
  const norm = normalizeName(name);
  if (!indexLoaded) {
    return { status: 'unknown', isModel: false }; // 인덱스 미로드 = 미확인 (무죄 아님)
  }
  return {
    status: violationSet!.has(norm) ? 'violation' : 'clean',
    isModel: modelSet!.has(norm),
  };
}
