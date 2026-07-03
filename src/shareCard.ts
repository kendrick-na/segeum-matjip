// 지역 TOP 공유카드 — 본선 투표 바이럴 엔진.
// "○○구 세금맛집 TOP5" 를 정적 SVG/PNG 카드로 생성.
// ⚠️ 카카오톡 공유 imageUrl은 반드시 정적 이미지여야 함 (동적 OG는 카카오 스크랩 실패 = 놀맵 5001 교훈).
// → 지역별로 미리 생성해 정적 파일로 저장하는 방식.

import type { Restaurant } from './types.js';
import type { AssemblyRestaurant } from '../scripts/build_assembly_db.js';

const W = 800, H = 1000; // 카톡 공유 카드 비율

const GRADE_COLOR: Record<string, string> = {
  S: '#C9A227', A: '#E07A3E', B: '#4A7C59', C: '#888',
};

/** 지역 TOP N 세금맛집 공유카드 SVG 생성 */
export function buildShareCardSVG(region: string, top: Restaurant[]): string {
  const rows = top.slice(0, 5).map((r, i) => {
    const y = 320 + i * 120;
    const color = GRADE_COLOR[r.trustGrade] ?? '#888';
    const cat = r.category ? ` · ${r.category}` : '';
    return `
      <g transform="translate(60, ${y})">
        <text x="0" y="0" font-size="40" font-weight="800" fill="#1a1a1a">${i + 1}</text>
        <text x="60" y="0" font-size="34" font-weight="700" fill="#1a1a1a">${esc(r.name)}${esc(cat)}</text>
        <rect x="60" y="18" rx="6" width="88" height="34" fill="${color}"/>
        <text x="104" y="42" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${r.trustGrade}등급</text>
        <text x="164" y="42" font-size="24" fill="#555">${new Set(r.departments).size}개 기관 ${r.visitCount}회 방문</text>
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FDF6EC"/>
        <stop offset="1" stop-color="#F5EBDD"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <rect x="0" y="0" width="${W}" height="8" fill="#C9302C"/>
    <text x="60" y="120" font-size="30" fill="#C9302C" font-weight="700">🏛️ 세금맛집</text>
    <text x="60" y="200" font-size="56" font-weight="900" fill="#1a1a1a">${esc(region)}</text>
    <text x="60" y="250" font-size="34" font-weight="700" fill="#444">공무원이 검증한 맛집 TOP 5</text>
    <text x="60" y="290" font-size="22" fill="#888">별점은 살 수 있어도, 세금 기록은 못 삽니다</text>
    ${rows}
    <text x="60" y="920" font-size="22" fill="#888">업무추진비 + 위생점검 교차 검증 · 리뷰 조작 불가</text>
    <rect x="60" y="945" rx="10" width="680" height="44" fill="#FEE500"/>
    <text x="400" y="974" font-size="24" fill="#3C1E1E" font-weight="800" text-anchor="middle">🗳️ 카카오톡 카카오툴즈에서 '세금맛집'에 투표! (~9/28)</text>
  </svg>`;
}

/** 여야공통 국회의원 맛집 공유카드 — 전국 바이럴 킬러.
 *  여당·야당 의원이 모두 간 집 = 정치성향 무관 검증. 정치 화제성을 신뢰로 승화. */
export function buildBipartisanCardSVG(top: AssemblyRestaurant[]): string {
  const rows = top.slice(0, 5).map((r, i) => {
    const y = 340 + i * 116;
    const cat = r.category ? ` · ${r.category}` : '';
    const parties = r.parties.slice(0, 2).join('·');
    return `
      <g transform="translate(60, ${y})">
        <text x="0" y="0" font-size="40" font-weight="800" fill="#1a1a1a">${i + 1}</text>
        <text x="60" y="0" font-size="34" font-weight="700" fill="#1a1a1a">${esc(r.name)}${esc(cat)}</text>
        <rect x="60" y="18" rx="6" width="130" height="34" fill="#5B3E96"/>
        <text x="125" y="42" font-size="20" font-weight="700" fill="#fff" text-anchor="middle">여야 공통</text>
        <text x="206" y="42" font-size="24" fill="#555">의원 ${r.memberCount}명 · ${r.visitCount}회 방문</text>
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>
      <linearGradient id="bg2" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#F3EEF9"/>
        <stop offset="1" stop-color="#EAE2F5"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg2)"/>
    <rect x="0" y="0" width="${W}" height="8" fill="#5B3E96"/>
    <text x="60" y="120" font-size="30" fill="#5B3E96" font-weight="700">🏛️ 세금맛집 · 국회의원 특별관</text>
    <text x="60" y="200" font-size="52" font-weight="900" fill="#1a1a1a">여야 공통 맛집</text>
    <text x="60" y="260" font-size="32" font-weight="700" fill="#444">여당·야당 의원이 모두 간 집 TOP 5</text>
    <text x="60" y="304" font-size="22" fill="#888">정치 성향은 갈려도, 맛에는 여야가 없다</text>
    ${rows}
    <text x="60" y="920" font-size="22" fill="#888">전국 국회의원 정치자금 식대 교차 검증 · 조작 불가</text>
    <rect x="60" y="945" rx="10" width="680" height="44" fill="#FEE500"/>
    <text x="400" y="974" font-size="24" fill="#3C1E1E" font-weight="800" text-anchor="middle">🗳️ 카카오톡 카카오툴즈에서 '세금맛집'에 투표! (~9/28)</text>
  </svg>`;
}

function esc(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' }[c]!));
}
