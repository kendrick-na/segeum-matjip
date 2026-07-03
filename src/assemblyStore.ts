// 국회의원 특별관 스토어 — "우리 지역 국회의원 맛집" 바이럴 킬러.
// 서울 공무원(store.ts)과 별도 레이어. 2024년 기준(정직 표기).

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { displayName, isNonFood } from './normalize.js';
import type { AssemblyRestaurant } from '../scripts/build_assembly_db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// tsx(src/)든 빌드(dist/src/)든 프로젝트 루트의 data/를 찾도록 후보 경로 탐색.
const DB_PATH = [
  join(__dirname, '..', 'data', 'assembly_restaurants.json'),       // tsx
  join(__dirname, '..', '..', 'data', 'assembly_restaurants.json'), // 빌드(dist/src/)
].find((p) => existsSync(p)) ?? join(__dirname, '..', 'data', 'assembly_restaurants.json');

let cache: AssemblyRestaurant[] | null = null;

const DUMMY: AssemblyRestaurant[] = [
  {
    id: 'a1', name: '남도마루', address: '서울 영등포구 은행로 3', lat: 37.53, lng: 126.91,
    category: '한식', visitCount: 192, memberCount: 71,
    members: ['강대식', '김영진', '이수진'], regions: ['경남 창원시성산구', '경북 경주시'],
    parties: ['국민의힘', '더불어민주당'], totalAmount: 25000000, lastVisit: '2024-11-20',
  },
];

export function loadAssembly(): AssemblyRestaurant[] {
  if (cache) return cache;
  const raw: AssemblyRestaurant[] = existsSync(DB_PATH) ? JSON.parse(readFileSync(DB_PATH, 'utf-8')) : DUMMY;
  // 정제: 비식당(국회후생복지위 등) 제외 + 표시명 정리
  cache = raw
    .filter((r) => !isNonFood(r.category))
    .map((r) => ({ ...r, name: displayName(r.name) }));
  return cache;
}

/** 국회의원 맛집 신뢰 근거 (여야 공통·다수 의원 = 검증) */
export function assemblyTrust(r: AssemblyRestaurant): string {
  const bipartisan = r.parties.length >= 2 ? '여야 공통 검증' : '';
  return `${r.memberCount}명 의원이 ${r.visitCount}회 방문${bipartisan ? ' · ' + bipartisan : ''}`;
}
