// 국회의원 특별관 DB 빌드 — assembly_expenses.json → 식당 단위 정규화 → 지오코딩.
// "우리 지역 국회의원 맛집" 바이럴 킬러용. 서울 공무원과 별도 레이어.
// 실행: npm run build-assembly (fetch-assembly 이후)

import '../src/env.js'; // ⚠️ 최상단 필수 — geocode가 KAKAO 키 읽기 전에 .env 로드
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeRestaurantKey, displayName, isValidPlaceName } from '../src/normalize.js';
import { geocode } from '../src/kakao.js';
import type { AssemblyExpense } from './fetch_assembly.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');

/** 국회의원 특별관 식당 */
export interface AssemblyRestaurant {
  id: string;
  name: string;
  address?: string;
  lat?: number;
  lng?: number;
  category?: string;
  visitCount: number;          // 총 방문(식대) 횟수
  memberCount: number;         // 방문한 고유 의원 수 (다양성 = 신뢰)
  members: string[];           // 방문 의원 (상위 몇 명)
  regions: string[];           // 관련 지역구 (바이럴: "우리 지역 의원")
  parties: string[];           // 정당 (여야 공통이면 신뢰↑)
  totalAmount: number;
  lastVisit: string;
}

async function main() {
  const src = join(dataDir, 'assembly_expenses.json');
  if (!existsSync(src)) { console.error('❌ assembly_expenses.json 없음. npm run fetch-assembly 먼저.'); process.exit(1); }
  const expenses: AssemblyExpense[] = JSON.parse(readFileSync(src, 'utf-8'));
  console.log(`[국회] ${expenses.length}건 → 식당 정규화`);

  // 식당 단위 그룹핑 (빈값·기호 상호 제외 — 괴물 레코드 방지)
  const groups = new Map<string, AssemblyExpense[]>();
  let skipped = 0;
  for (const e of expenses) {
    if (!isValidPlaceName(e.place)) { skipped++; continue; }
    const key = makeRestaurantKey(e.place);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  console.log(`  → ${groups.size}개 식당 (무효상호 ${skipped}건 제외)`);

  const restaurants: AssemblyRestaurant[] = [];
  let idx = 0;
  for (const [key, recs] of groups) {
    idx++;
    const nameFreq = new Map<string, number>();
    for (const r of recs) nameFreq.set(r.place, (nameFreq.get(r.place) ?? 0) + 1);
    const rawName = [...nameFreq.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const name = displayName(rawName); // 지오코딩 전에 법인표기 제거 (검색 정확도↑)
    const members = [...new Set(recs.map((r) => r.member))];
    const regions = [...new Set(recs.map((r) => r.region).filter((r) => r && r !== '비례대표' && r !== '비례'))];
    const parties = [...new Set(recs.map((r) => r.party))];
    const dates = recs.map((r) => r.date).filter(Boolean).sort();

    // 지오코딩: 재방문 3회+ 식당만 (바이럴 대상 + 카카오 한도 절약)
    const geo = recs.length >= 3 ? await geocode(name, regions[0]) : null;

    restaurants.push({
      id: key,
      name,
      address: geo?.address,
      lat: geo?.lat,
      lng: geo?.lng,
      category: geo?.category,
      visitCount: recs.length,
      memberCount: members.length,
      members: members.slice(0, 5),
      regions: regions.slice(0, 5),
      parties,
      totalAmount: recs.reduce((s, r) => s + r.amount, 0),
      lastVisit: dates[dates.length - 1] ?? '',
    });
    if (idx % 200 === 0) console.log(`  ...${idx}/${groups.size}`);
  }

  writeFileSync(join(dataDir, 'assembly_restaurants.json'), JSON.stringify(restaurants, null, 2), 'utf-8');
  console.log(`✅ ${restaurants.length}개 국회의원 맛집 → data/assembly_restaurants.json`);
}

main().catch((e) => { console.error('빌드 실패:', e.message); process.exit(1); });
