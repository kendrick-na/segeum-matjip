// 서울 업무추진비 수집 — 서울 열린데이터광장 OpenAPI (OA-22156)
// 키 발급 후: .env 의 SEOUL_API_KEY 채우고 → npm run fetch-data
//
// 서울 열린데이터광장 API 형식:
//   http://openapi.seoul.go.kr:8088/{KEY}/json/{SERVICE}/{START}/{END}/
// ⚠️ SERVICE(영문 서비스명)는 데이터셋 페이지 "Open API" 탭에서 확인 후 아래 SERVICE_NAME에 입력.
//   (인증키 신청 시 데이터셋별 샘플 URL이 함께 안내됨)

import '../src/env.js'; // ⚠️ 최상단 필수 — SEOUL_API_KEY 읽기 전에 .env 로드
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { ExpenseRecord } from '../src/types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const KEY = process.env.SEOUL_API_KEY;
// 실제 확인된 서비스명 (OA-22156 = odExpense)
const SERVICE_NAME = process.env.SEOUL_SERVICE_NAME ?? 'odExpense';
const PAGE_SIZE = 1000; // 서울 API 최대 1000건/요청

/** EXEC_LOC "이화수육개장(서울 중구 다동길 16)" → 상호명 + 지역 힌트 분리 */
function parsePlace(execLoc: string): { name: string; areaHint: string } {
  const m = execLoc.match(/^(.*?)[（(](.*?)[)）]\s*$/);
  if (m) return { name: m[1].trim(), areaHint: m[2].trim() };
  return { name: execLoc.trim(), areaHint: '' };
}

/** TARGET_NM "정보시스템과장 외 6명" → 인원 7명 (외 N명 = N+1) */
function parseHeadcount(targetNm: string): number | undefined {
  if (!targetNm) return undefined;
  const m = targetNm.match(/외\s*(\d+)\s*명/);
  if (m) return parseInt(m[1], 10) + 1; // "외 6명" = 대표 1 + 6 = 7명
  const only = targetNm.match(/(\d+)\s*명/); // "3명" 형태
  if (only) return parseInt(only[1], 10);
  if (/일동|전원/.test(targetNm)) return undefined; // "과 일동" = 인원 불명
  return undefined;
}

/** 서울 API(odExpense) 응답 → 표준 ExpenseRecord 매핑 */
function mapRow(row: Record<string, string>): ExpenseRecord | null {
  const execLoc = row['EXEC_LOC'] ?? '';
  if (!execLoc) return null;
  const { name, areaHint } = parsePlace(execLoc);
  const amount = parseInt(String(row['EXEC_AMOUNT'] ?? '0').replace(/[^0-9]/g, ''), 10) || 0;
  return {
    department: row['DEPT_NM_FULL'] ?? row['DEPT_NM'] ?? '미상',
    usedAt: (row['EXEC_DT'] ?? '').slice(0, 10),
    place: name,
    areaHint,
    amount,
    purpose: row['EXEC_PURPOSE'] ?? '',
    target: row['TARGET_NM'] ?? undefined,
    headcount: parseHeadcount(row['TARGET_NM'] ?? ''),
  };
}

async function fetchPage(start: number, end: number): Promise<Record<string, string>[]> {
  const url = `http://openapi.seoul.go.kr:8088/${KEY}/json/${SERVICE_NAME}/${start}/${end}/`;
  const res = await fetch(url);
  const data = (await res.json()) as any;
  // 서울 API는 {서비스명:{row:[...], list_total_count:N}} 구조
  const svc = data[SERVICE_NAME];
  if (!svc) {
    const errMsg = data?.RESULT?.MESSAGE ?? JSON.stringify(data).slice(0, 200);
    throw new Error(`API 응답 오류: ${errMsg}`);
  }
  return svc.row ?? [];
}

async function main() {
  if (!KEY) {
    console.error('❌ SEOUL_API_KEY 없음. .env 에 키를 넣으세요. (.env.example 참고)');
    console.error('   키 발급: https://data.seoul.go.kr → 로그인 → 인증키 신청');
    process.exit(1);
  }

  console.log('[fetch] 서울 업무추진비 수집 시작...');
  const all: ExpenseRecord[] = [];
  let start = 1;
  while (true) {
    const end = start + PAGE_SIZE - 1;
    const rows = await fetchPage(start, end);
    if (rows.length === 0) break;
    for (const row of rows) {
      const rec = mapRow(row);
      if (rec) all.push(rec);
    }
    console.log(`  ${start}~${end}: ${rows.length}건 (누적 ${all.length})`);
    if (rows.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  const out = join(__dirname, '..', 'data', 'expenses.json');
  writeFileSync(out, JSON.stringify(all, null, 2), 'utf-8');
  console.log(`✅ ${all.length}건 저장 → data/expenses.json`);
  console.log('   다음: npm run build-db (정규화+위생교차+신뢰스코어)');
}

main().catch((e) => {
  console.error('수집 실패:', e.message);
  process.exit(1);
});
