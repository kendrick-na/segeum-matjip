// 식당 DB 빌드 — expenses.json → 정규화 → 지오코딩 → 위생교차 → restaurants.json
// 실행: npm run build-db (fetch-data 이후)

import '../src/env.js'; // ⚠️ 최상단 필수 — geocode가 KAKAO 키 읽기 전에 .env 로드
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeRestaurantKey, displayName, isValidPlaceName } from '../src/normalize.js';
import { geocode } from '../src/kakao.js';
import { checkHygiene } from '../src/foodsafety.js';
import type { ExpenseRecord, Restaurant } from '../src/types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');

async function main() {
  const expPath = join(dataDir, 'expenses.json');
  if (!existsSync(expPath)) {
    console.error('❌ data/expenses.json 없음. 먼저 npm run fetch-data 실행.');
    process.exit(1);
  }
  const expenses: ExpenseRecord[] = JSON.parse(readFileSync(expPath, 'utf-8'));
  console.log(`[build] 업추비 ${expenses.length}건 → 정규화 시작`);

  // 1) 상호명 정규화로 식당 단위 그룹핑
  //    ⚠️ 빈값·기호("" "-" ".")는 제외 — 안 그러면 전부 키 0으로 뭉쳐 괴물 레코드 생성
  const groups = new Map<string, ExpenseRecord[]>();
  let skipped = 0;
  for (const e of expenses) {
    if (!isValidPlaceName(e.place)) { skipped++; continue; }
    const key = makeRestaurantKey(e.place);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  console.log(`  → ${groups.size}개 식당으로 정규화 (${expenses.length}건 통합, 무효상호 ${skipped}건 제외)`);

  // 2) 식당별 집계 + 지오코딩 + 위생교차
  const restaurants: Restaurant[] = [];
  let idx = 0;
  for (const [key, recs] of groups) {
    idx++;
    // 대표 상호명 = 가장 빈번한 원본 표기
    const nameFreq = new Map<string, number>();
    for (const r of recs) nameFreq.set(r.place, (nameFreq.get(r.place) ?? 0) + 1);
    const rawName = [...nameFreq.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const name = displayName(rawName); // "주식회사 가배도" → "가배도"

    const departments = recs.map((r) => r.department);
    const purposes = [...new Set(recs.map((r) => r.purpose).filter(Boolean))];
    const dates = recs.map((r) => r.usedAt).filter(Boolean).sort();
    // 킬러: 목적별 카운트 + 인원 합계
    const purposeCounts: Record<string, number> = {};
    for (const rec of recs) {
      const p = (rec.purpose || '기타').replace(/\s/g, '');
      purposeCounts[p] = (purposeCounts[p] ?? 0) + 1;
    }
    const totalHeadcount = recs.reduce((s, r) => s + (r.headcount ?? 0), 0);
    const areaHint = recs.find((r) => r.areaHint)?.areaHint;

    // 지오코딩 최적화: 재방문 2회+ 식당만 (1회성은 맛집 의미 약함 + 카카오 한도 절약)
    const geo = recs.length >= 2 ? await geocode(name, areaHint) : null;
    // 위생 교차 (식약처)
    const hygiene = await checkHygiene(name);

    restaurants.push({
      id: key,
      name,
      rawNames: [...new Set(recs.map((r) => r.place))],
      address: geo?.address,
      lat: geo?.lat,
      lng: geo?.lng,
      category: geo?.category,
      visitCount: recs.length,
      departments,
      totalAmount: recs.reduce((s, r) => s + r.amount, 0),
      lastVisit: dates[dates.length - 1] ?? '',
      purposes,
      totalHeadcount,
      purposeCounts,
      hygieneStatus: hygiene.status,
      hasHygieneViolation: hygiene.status === 'violation',
      isModelRestaurant: hygiene.isModel,
      trustScore: 0,   // store.ts 로드 시 계산
      trustGrade: 'C',
    });

    if (idx % 50 === 0) console.log(`  ...${idx}/${groups.size} 처리`);
  }

  const out = join(dataDir, 'restaurants.json');
  writeFileSync(out, JSON.stringify(restaurants, null, 2), 'utf-8');
  console.log(`✅ ${restaurants.length}개 식당 → data/restaurants.json`);
  console.log('   서버 시작: npm run dev (또는 build & start)');
}

main().catch((e) => {
  console.error('빌드 실패:', e.message);
  process.exit(1);
});
