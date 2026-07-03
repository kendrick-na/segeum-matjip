// 지역별 공유카드 프리렌더 — 정적 파일 생성.
// ⚠️ 카카오톡 공유 imageUrl은 동적 OG면 스크랩 실패(놀맵 5001 교훈).
//   → 지역별 카드를 미리 정적 파일(data/cards/{지역}.svg[.png])로 생성해 호스팅.
//
// PNG 변환: sharp가 설치돼 있으면 PNG로, 없으면 SVG로 저장(대부분 플랫폼 OG는 SVG도 인식).
//   프로덕션에서는 `npm i sharp` 후 PNG 권장(카카오 호환성 최상).

import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadRestaurants } from '../src/store.js';
import { loadAssembly } from '../src/assemblyStore.js';
import { buildShareCardSVG, buildBipartisanCardSVG } from '../src/shareCard.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = join(__dirname, '..', 'data', 'cards');
const TODAY = new Date().toISOString().slice(0, 10);

// 서울 25개 구 (실데이터 빌드 후 실제 있는 구만 생성됨)
const SEOUL_GU = ['중구', '종로구', '강남구', '서초구', '송파구', '마포구', '용산구', '영등포구', '성동구', '광진구'];

async function svgToPng(svg: string): Promise<Buffer | null> {
  try {
    // sharp 있으면 PNG 변환 (선택적 의존성)
    const sharp = (await import('sharp' as any)).default;
    return await sharp(Buffer.from(svg)).png().toBuffer();
  } catch {
    return null; // sharp 없음 → SVG로 폴백
  }
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const all = loadRestaurants(TODAY);
  let count = 0;

  for (const gu of SEOUL_GU) {
    const top = all.filter((r) => (r.address ?? '').includes(gu))
      .sort((a, b) => b.trustScore - a.trustScore).slice(0, 5);
    if (top.length === 0) continue; // 데이터 없는 구는 카드 안 만듦 (정직)

    const svg = buildShareCardSVG(gu, top);
    const png = await svgToPng(svg);
    if (png) {
      writeFileSync(join(outDir, `${gu}.png`), png);
    } else {
      writeFileSync(join(outDir, `${gu}.svg`), svg, 'utf-8');
    }
    count++;
  }
  // 🗳️ 국회의원 여야공통 카드 (전국 바이럴 킬러) — 양당 이상 방문 + 다수 의원 순
  const assembly = loadAssembly();
  const bipartisan = assembly
    .filter((r) => r.parties.length >= 2 && r.memberCount >= 5)
    .sort((a, b) => b.memberCount - a.memberCount || b.visitCount - a.visitCount)
    .slice(0, 5);
  if (bipartisan.length > 0) {
    const svg = buildBipartisanCardSVG(bipartisan);
    const png = await svgToPng(svg);
    if (png) writeFileSync(join(outDir, `여야공통.png`), png);
    else writeFileSync(join(outDir, `여야공통.svg`), svg, 'utf-8');
    count++;
    console.log(`   🗳️ 여야공통 카드: ${bipartisan.map((r) => r.name).join(', ')}`);
  }

  console.log(`✅ ${count}개 카드 생성 → data/cards/`);
  console.log('   호스팅 후 카카오톡 공유 imageUrl로 사용 (정적 파일이라 스크랩 안전)');
}

main().catch((e) => { console.error('카드 생성 실패:', e.message); process.exit(1); });
