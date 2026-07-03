// 핵심 로직 검증 — 키 없이 더미 데이터로 정규화+신뢰스코어 테스트
import { normalizeName, makeRestaurantKey, classifyPurpose } from '../src/normalize.js';
import { computeTrust, toGrade } from '../src/trustScore.js';
import type { Restaurant } from '../src/types.js';

console.log('=== 1. 상호명 정규화 테스트 ===');
const nameVariants = [
  '곤트란쉐리에',
  '곤트란쉐리에(중구)',
  '곤트란쉐리에 서울시청점',
  '(주)곤트란쉐리에',
];
const keys = nameVariants.map((n) => normalizeName(n));
console.log('원본 →', nameVariants);
console.log('정규화 →', keys);
console.log('모두 같은 집으로 합쳐지나?', new Set(keys).size === 1 ? '✅ YES' : '❌ NO (' + new Set(keys).size + '개로 쪼개짐)');

console.log('\n=== 2. 집행목적 분류 테스트 ===');
['부서 간담회 오찬', '거래처 접대 만찬', '직원 회의', '기관장 초청 격려'].forEach((p) => {
  console.log(`  "${p}" → ${classifyPurpose(p)}`);
});

console.log('\n=== 3. 신뢰스코어 테스트 (세 케이스) ===');
const today = '2026-07-03';

const cases: Restaurant[] = [
  {
    id: 'r1', name: '한정식대가', rawNames: ['한정식대가'],
    visitCount: 12, departments: ['서초구청', '강남구청', '서울시청', '교육청'],
    totalAmount: 3800000, lastVisit: '2026-05-10',
    purposes: ['접대', '오찬'], totalHeadcount: 48, purposeCounts: {'접대': 8, '오찬': 4}, hygieneStatus: 'clean', hasHygieneViolation: false,
    isModelRestaurant: true, isCenturyStore: false,
    trustScore: 0, trustGrade: 'C',
  },
  {
    id: 'r2', name: '동네국밥', rawNames: ['동네국밥'],
    visitCount: 3, departments: ['중구청'],
    totalAmount: 210000, lastVisit: '2024-03-01',
    purposes: ['회의'], totalHeadcount: 12, purposeCounts: {'회의': 3}, hygieneStatus: 'clean', hasHygieneViolation: false,
    trustScore: 0, trustGrade: 'C',
  },
  {
    id: 'r3', name: '문제식당', rawNames: ['문제식당'],
    visitCount: 8, departments: ['A구청', 'B구청'],
    totalAmount: 1500000, lastVisit: '2026-01-15',
    purposes: ['접대'], totalHeadcount: 30, purposeCounts: {'접대': 8}, hygieneStatus: 'violation', hasHygieneViolation: true,  // 위생처분 있음
    trustScore: 0, trustGrade: 'C',
  },
];

for (const r of cases) {
  const t = computeTrust(r, today);
  const grade = toGrade(t.total);
  console.log(`\n[${r.name}]`);
  console.log(`  세부: 재방문${t.visitScore} + 다양성${t.diversityScore} + 위생${t.hygieneScore} + 인증${t.certScore} + 최근성${t.recencyScore}`);
  console.log(`  총점 ${t.total}점 → ${grade}등급`);
  console.log(`  설명: ${t.explanation}`);
}

console.log('\n✅ 로직 검증 완료 — 위생처분 있는 문제식당이 위생점수 0으로 등급 하락하는지 확인');
