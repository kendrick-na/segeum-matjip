// 국회의원 정치자금 식대 데이터 수집 — 오마이뉴스 KA-money (MIT 라이선스).
// "국회의원 특별관" 레이어. 바이럴 킬러("우리 지역 국회의원 맛집").
// ⚠️ 정치자금은 연1회 다음해 공개 → 2024가 최신 (제도적 한계, 정직 표기).
//
// 실행: npm run fetch-assembly (별도 키 불필요)
// xlsx 파싱: openpyxl(python) 사용 — Node xlsx 라이브러리 의존 회피.

import { writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, '..', 'data');

// KA-money 최신 2024 파일 (21대 하반기 + 22대)
const FILES = [
  'https://raw.githubusercontent.com/OhmyNews/KA-money/master/2024_KAPF-21.xlsx',
  'https://raw.githubusercontent.com/OhmyNews/KA-money/master/2024_KAPF-22.xlsx',
];

/** 국회의원 식대 1건 (정규화 전) */
export interface AssemblyExpense {
  member: string;     // 의원명
  party: string;      // 당
  region: string;     // 지역명 (바이럴: "우리 지역 의원")
  date: string;       // 연월일
  detail: string;     // 내역
  amount: number;     // 지출
  place: string;      // 성명(=식당명)
  category: string;   // 분류
}

async function main() {
  const tmpDir = '/tmp/kamoney';
  execSync(`mkdir -p ${tmpDir}`);
  const all: AssemblyExpense[] = [];

  for (const url of FILES) {
    const fname = url.split('/').pop()!;
    const local = `${tmpDir}/${fname}`;
    console.log(`[국회] 다운로드: ${fname}`);
    execSync(`curl -sL -m 60 "${url}" -o "${local}"`);

    // python으로 xlsx 파싱 → JSON (식대류만 필터)
    const py = `
import openpyxl, json, sys
wb = openpyxl.load_workbook('${local}', read_only=True)
ws = wb.active
out = []
for r in ws.iter_rows(min_row=2, values_only=True):
    if not r or len(r) < 11: continue
    member, party, region, date, detail, amount, place, cat = r[2], r[3], r[5], r[6], r[7], r[8], r[9], r[10]
    if not cat or not place: continue
    # 식대 분류만 (맛집)
    if '식대' not in str(cat) and '식사' not in str(cat): continue
    try: amt = int(amount)
    except: continue
    if amt <= 0: continue  # 마이너스(정정)·0 제외
    if '착오' in str(detail) or '반환' in str(detail) or '정정' in str(detail): continue
    d = str(date)[:10] if date else ''
    out.append({'member':str(member),'party':str(party),'region':str(region or ''),'date':d,'detail':str(detail or ''),'amount':amt,'place':str(place),'category':str(cat)})
json.dump(out, open('${local}.json','w'), ensure_ascii=False)
print(len(out))
`;
    const cnt = execSync(`python3 -c "${py.replace(/"/g, '\\"')}"`, { encoding: 'utf-8', maxBuffer: 100 * 1024 * 1024 }).trim();
    const parsed: AssemblyExpense[] = JSON.parse(execSync(`cat "${local}.json"`, { encoding: 'utf-8', maxBuffer: 100 * 1024 * 1024 }));
    all.push(...parsed);
    console.log(`  → 식대 ${cnt}건`);
  }

  writeFileSync(join(dataDir, 'assembly_expenses.json'), JSON.stringify(all, null, 2), 'utf-8');
  console.log(`✅ 국회의원 식대 ${all.length}건 → data/assembly_expenses.json`);
  console.log('   (2024년 기준 · 출처: 오마이뉴스 KA-money, MIT)');
}

main().catch((e) => { console.error('국회 데이터 수집 실패:', e.message); process.exit(1); });
