// 카카오맵 연동 — 지오코딩(장소→좌표) + 카테고리.
// KAKAO_REST_API_KEY 없으면 null 반환 (키 없이도 파이프라인 동작).

const KEY = process.env.KAKAO_REST_API_KEY;

export interface GeoResult {
  address: string;
  lat: number;
  lng: number;
  category?: string;
}

/** 장소명(식당 상호) → 좌표·주소·카테고리. 카카오 로컬 키워드 검색 API.
 *  areaHint(업추비 주소)를 함께 검색해 정확한 지점 매칭 (동명 식당 구분). */
export async function geocode(placeName: string, areaHint?: string): Promise<GeoResult | null> {
  if (!KEY) return null;
  // 지역 힌트에서 "구" 단위 추출 (예: "서울 중구 다동길 16" → "중구")
  const gu = areaHint?.match(/([가-힣]+구|[가-힣]+시)/)?.[1] ?? '';
  const query = gu ? `${placeName} ${gu}` : placeName;
  try {
    const url = `https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(query)}&size=1`;
    const res = await fetch(url, { headers: { Authorization: `KakaoAK ${KEY}` } });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    let doc = data.documents?.[0];
    // 지역 포함 검색 실패 시 상호만으로 재시도
    if (!doc && gu) {
      const res2 = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?query=${encodeURIComponent(placeName)}&size=1`, { headers: { Authorization: `KakaoAK ${KEY}` } });
      doc = (await res2.json())?.documents?.[0];
    }
    if (!doc) return null;
    return {
      address: doc.road_address_name || doc.address_name || '',
      lat: parseFloat(doc.y),
      lng: parseFloat(doc.x),
      category: extractCategory(doc.category_name),
    };
  } catch {
    return null;
  }
}

/** 카카오 카테고리("음식점 > 한식 > 육류,고기") → "한식" */
function extractCategory(catName?: string): string | undefined {
  if (!catName) return undefined;
  const parts = catName.split('>').map((s) => s.trim());
  // "음식점 > 한식 > ..." 에서 2번째가 대분류
  const map: Record<string, string> = {
    한식: '한식', 중식: '중식', 일식: '일식', 양식: '양식',
    분식: '분식', 카페: '카페', 술집: '주점', 아시아음식: '아시아',
  };
  for (const p of parts) {
    for (const k of Object.keys(map)) {
      if (p.includes(k)) return map[k];
    }
  }
  return parts[1] ?? undefined;
}
