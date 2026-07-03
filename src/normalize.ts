// 상호명 정규화 엔진 — 세금맛집의 핵심 해자.
// 업무추진비 데이터는 같은 식당이 여러 표기로 쪼개진다:
//   "곤트란쉐리에" / "곤트란쉐리에(중구)" / "곤트란쉐리에 서울시청점" / "(주)곤트란쉐리에"
// 이걸 하나로 합쳐야 "재방문 9번"이 정확히 집계된다.
// 경쟁 서비스(DishyCovery)가 미공개한 로직 = 우리 차별점.

/** 상호명에서 노이즈 제거 → 정규화 키 생성 */
export function normalizeName(raw: string): string {
  let s = raw.trim();

  // 1) 괄호 안 부가정보 제거: (중구), (서울시청점), (본점) 등
  s = s.replace(/[（(].*?[)）]/g, '');

  // 2) 법인 표기 제거 (순서 중요: 긴 것 먼저 — "주식회사"를 "주"보다 먼저 지워야
  //    "주식회사 김삼보"가 "식회사김삼보"로 잘못 남지 않음)
  s = s.replace(/주식회사|유한회사|㈜/g, '');
  s = s.replace(/\(주\)|\(유\)/g, '');

  // 3) 지점 표기 제거: OO점, OO지점, 본점, 분점
  s = s.replace(/\s*[가-힣A-Za-z0-9]*(점|지점)\s*$/g, '');

  // 4) 공백·특수문자 정리
  s = s.replace(/[\s·.,\-_'"]/g, '');

  return s.toLowerCase();
}

/** 표시용 상호명 정리 — 키 정규화와 달리 사람이 읽기 좋게.
 *  "주식회사 가배도" → "가배도", "(주)본짚" → "본짚" */
export function displayName(raw: string): string {
  let s = raw.trim();
  // 법인 표기 제거 (순서 중요: 긴 것 먼저 — "주식회사"를 "주"보다 먼저)
  s = s.replace(/주식회사|유한회사|㈜|㈜/g, '');
  s = s.replace(/^\(주\)|\(주\)$|^\(유\)|\(유\)$/g, '');
  s = s.replace(/\s*[（(][^)）]*[)）]\s*$/g, ''); // 끝의 (주소) 제거
  return s.trim() || raw;
}

/** 음식점 카테고리 화이트리스트 — 맛집 서비스에 포함할 것만 */
const FOOD_CATEGORIES = /한식|중식|일식|양식|분식|카페|주점|아시아|음식점|고기|회|횟집|국밥|치킨|피자|햄버거|디저트|베이커리|제과|퓨전|뷔페|술집|맥주|와인|칵테일|포차|이자카야|국수|찌개|탕|전문점|식당|족발|보쌈|곱창|삼겹|해물|해산물|초밥|스시|파스타|커피|브런치|샤브|덮밥|쌀국수|분식|떡볶이|만두|칼국수|냉면|막국수|장어|오리|닭|보리밥|한정식|고깃집|곰탕|설렁탕/;

/** 명백한 비음식 카테고리 블랙리스트 — 화이트리스트에 우연히 걸려도 무조건 제외.
 *  (예: "관광지부속시설"이 화이트리스트엔 없지만, 숙박·병원·마트는 확실히 제외) */
const NON_FOOD_CATEGORIES = /숙박|호텔|모텔|병원|의원|약국|한약|마트|편의점|시장$|관광,명소|명소|관광지|숙박시설|주유소|공공기관|은행|서점|문구|단체,협회|목욕탕|사우나|식품$|도매|판매/;

/** 음식점이 아니면 true (맛집에서 제외).
 *  ① 블랙리스트(숙박·병원·마트 등)면 무조건 제외
 *  ② 카테고리 있는데 음식 화이트리스트 미매칭이면 제외 (야쿠르트·기업 등)
 *  ③ 카테고리 없으면(지오코딩 실패) 일단 포함 — 데이터 손실 방지. */
export function isNonFood(category?: string): boolean {
  if (!category) return false;                  // 카테고리 없으면 유지
  if (NON_FOOD_CATEGORIES.test(category)) return true;  // 명백한 비음식
  return !FOOD_CATEGORIES.test(category);
}

/** 상호명이 식당으로 유효한가 — 빈값·기호·숫자만·너무짧음 배제.
 *  ⚠️ 이게 없으면 "" "-" "." 같은 place가 전부 같은 키(0)로 병합돼
 *     수백 개 식당이 이름 없는 하나로 뭉치는 괴물 레코드가 생긴다. */
export function isValidPlaceName(raw?: string): boolean {
  if (!raw) return false;
  const n = normalizeName(raw);
  if (n.length < 2) return false;              // 정규화 후 2글자 미만 = 무의미
  if (/^[0-9]+$/.test(n)) return false;        // 숫자만
  return true;
}

/**
 * 정규화 키 생성 — 상호명 + 지역(동/구) 결합.
 * 같은 이름 다른 지역(예: 스타벅스 강남 vs 종로)은 다른 집으로 취급.
 * 지역 정보가 없으면 상호명만으로.
 */
export function makeRestaurantKey(rawName: string, areaHint?: string): string {
  const name = normalizeName(rawName);
  const area = areaHint ? normalizeName(areaHint) : '';
  const combined = area ? `${name}@${area}` : name;
  return hashString(combined);
}

/** 간단한 결정적 해시 (Math.random 미사용 — 재현성 보장) */
function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const chr = str.charCodeAt(i);
    hash = (hash << 5) - hash + chr;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

/** 두 상호명이 같은 식당일 가능성 (정규화 후 일치 여부) */
export function isSameRestaurant(a: string, b: string): boolean {
  return normalizeName(a) === normalizeName(b);
}

/**
 * 집행목적으로 "접대/회식성" 여부 판단 (카테고리 필터용).
 * 넓은 DB는 유지하되, 접대·회식 상황을 태깅해 리텐션 코어로.
 */
export function classifyPurpose(purpose: string): 'entertain' | 'meeting' | 'general' {
  const p = purpose || '';
  if (/접대|의전|간담|오찬|만찬|초청|격려/.test(p)) return 'entertain';
  if (/회의|워크숍|간담회|협의/.test(p)) return 'meeting';
  return 'general';
}
