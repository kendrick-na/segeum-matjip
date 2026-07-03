// 식당 데이터 스토어 — 빌드된 restaurants.json 을 로드.
// 실데이터가 없으면 더미 데이터로 폴백 (키 없이도 MCP 서버 시연 가능).

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { computeTrust, toGrade } from './trustScore.js';
import { displayName, isNonFood } from './normalize.js';
import type { Restaurant } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
// tsx(src/)든 빌드(dist/src/)든 프로젝트 루트의 data/를 찾도록 후보 경로 탐색.
const DB_PATH = resolveDataPath('restaurants.json');

/** src/ 실행과 dist/src/ 실행 양쪽에서 data 파일을 찾는다 (경로 어긋남 방지) */
function resolveDataPath(file: string): string {
  const candidates = [
    join(__dirname, '..', 'data', file),        // tsx: src/ → 루트
    join(__dirname, '..', '..', 'data', file),  // 빌드: dist/src/ → 루트
  ];
  return candidates.find((p) => existsSync(p)) ?? candidates[0];
}

let cache: Restaurant[] | null = null;

/** 더미 데이터 — 실데이터 빌드 전에도 서버가 동작하도록 */
const DUMMY: Restaurant[] = [
  {
    id: 'd1', name: '무교동북어국집', rawNames: ['무교동북어국집'],
    address: '서울 중구 을지로1가', lat: 37.566, lng: 126.978, category: '한식',
    visitCount: 14, departments: ['서울시청', '중구청', '교육청', '소방재난본부'],
    totalAmount: 2100000, lastVisit: '2026-05-20',
    purposes: ['오찬', '간담회'], hygieneStatus: 'clean', hasHygieneViolation: false,
    isModelRestaurant: true, isCenturyStore: false,
    totalHeadcount: 56, purposeCounts: { '간담회': 8, '오찬': 6 },
    publicReviewCount: 1200, publicRating: 4.3,
    trustScore: 0, trustGrade: 'C',
  },
  {
    id: 'd2', name: '한일관', rawNames: ['한일관', '한일관(강남)'],
    address: '서울 강남구 압구정로', lat: 37.527, lng: 127.028, category: '한식',
    visitCount: 9, departments: ['강남구청', '서울시청', '관광재단'],
    totalAmount: 3400000, lastVisit: '2026-06-01',
    purposes: ['접대', '만찬'], hygieneStatus: 'clean', hasHygieneViolation: false,
    isModelRestaurant: false, isCenturyStore: true,
    totalHeadcount: 38, purposeCounts: { '접대': 6, '만찬': 3 },
    publicReviewCount: 45, publicRating: 4.6,  // 공무원 자주 가는데 리뷰 적음 = 숨은맛집
    trustScore: 0, trustGrade: 'C',
  },
  {
    id: 'd3', name: '유림면', rawNames: ['유림면'],
    address: '서울 종로구 삼봉로', lat: 37.573, lng: 126.982, category: '한식',
    visitCount: 6, departments: ['종로구청'],
    totalAmount: 780000, lastVisit: '2025-11-10',
    purposes: ['회의'], hygieneStatus: 'clean', hasHygieneViolation: false,
    totalHeadcount: 24, purposeCounts: { '회의': 6 },
    publicReviewCount: 8, publicRating: 4.4,  // 대중 인지도 매우 낮음 = 강한 숨은맛집
    trustScore: 0, trustGrade: 'C',
  },
];

/** 식당 데이터 로드 (신뢰스코어 계산 포함) */
export function loadRestaurants(today: string): Restaurant[] {
  if (cache) return cache;

  let raw: Restaurant[];
  if (existsSync(DB_PATH)) {
    raw = JSON.parse(readFileSync(DB_PATH, 'utf-8'));
  } else {
    console.error('[세금맛집] 실데이터 없음 → 더미 데이터로 실행 (키 발급 후 npm run build-db)');
    raw = DUMMY;
  }

  // 정제: 비식당(기업·병원 등) 제외 + 표시명 정리 + 신뢰스코어
  cache = raw
    .filter((r) => !isNonFood(r.category))          // 음식점만
    .map((r) => {
      const t = computeTrust(r, today);
      return { ...r, name: displayName(r.name), trustScore: t.total, trustGrade: toGrade(t.total) };
    });
  return cache;
}
