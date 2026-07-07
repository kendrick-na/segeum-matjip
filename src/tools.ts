// MCP tool 등록 — stdio/http 트랜스포트가 공유.
// tool 4종: find_tax_restaurant / why_trusted / nearby_tax_restaurant / region_top_card

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadRestaurants } from './store.js';
import { computeTrust } from './trustScore.js';
import { normalizeName } from './normalize.js';
import { buildShareCardSVG } from './shareCard.js';
import { perPersonLabel, estimateAmount, isHiddenGem, hiddenGemReason, purposeSummary } from './killer.js';
import { loadAssembly, assemblyTrust } from './assemblyStore.js';
import type { Restaurant } from './types.js';

const TODAY = new Date().toISOString().slice(0, 10);

// PlayMCP 가이드 필수: 모든 tool은 annotations의 5개 힌트를 전부 지정해야 함.
// 세금맛집 tool은 전부 읽기 전용(데이터 조회·추천) → readOnly=true, destructive=false.
// openWorld=true (외부 공공데이터·카카오맵 조회). idempotent만 tool별로 다름
// (룰렛·퀴즈는 랜덤성 있어 false, 나머지 조회는 같은 입력→같은 출력이라 true).
function anno(title: string, idempotent = true) {
  return {
    title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: idempotent,
    openWorldHint: true,
  };
}

function gradeBadge(g: Restaurant['trustGrade']): string {
  return { S: '🏆 S등급', A: '⭐ A등급', B: '✅ B등급', C: '· C등급' }[g];
}

/** 카카오맵 장소검색 링크 — 이름+지역으로 검색해 지도·길찾기·상세로 연결.
 *  주소가 있으면 "동네+이름"으로 정확도↑, 없으면 이름만. */
export function kakaoMapLink(name: string, address?: string): string {
  // 주소에서 시·구·동 키워드만 뽑아 이름과 결합 (동명 식당 구분)
  const area = address?.match(/([가-힣]+구|[가-힣]+시|[가-힣]+동)/)?.[1] ?? '';
  const q = encodeURIComponent(`${name} ${area}`.trim());
  return `https://map.kakao.com/?q=${q}`;
}

/** 위생 3진 표시: 무처분 확인 / 처분 이력 / 미확인(정직) */
function hygieneLabel(r: Restaurant): string {
  if (r.hygieneStatus === 'violation') return ' · ⚠️위생처분이력';
  if (r.hygieneStatus === 'clean') return ' · 위생✓';
  return ''; // unknown이면 아무 표기 안 함 (거짓 안심 방지)
}

/** 식당 1곳 카드 — 순번 매겨 불렛·섹션으로. rank 주면 "1. " 붙임. */
function summarize(r: Restaurant, rank?: number): string {
  const cat = r.category ? ` · ${r.category}` : '';
  const cert = [r.isModelRestaurant && '모범음식점', r.isCenturyStore && '백년가게'].filter(Boolean).join('·');
  const est = estimateAmount(r);
  const num = rank ? `${rank}. ` : '';
  const lines: string[] = [];
  lines.push(`• ${new Set(r.departments).size}개 기관이 ${r.visitCount}회 방문`
    + (cert ? ` · ${cert}` : '') + hygieneLabel(r).replace(' · ', ' · '));
  if (est) lines.push(`• 💰 ${perPersonLabel(r)}`);
  if (isHiddenGem(r)) lines.push('• 💎 숨은맛집 (홍보 없이 공무원이 반복 방문)');
  if (r.address) lines.push(`• 📍 ${r.address}`);
  lines.push(`• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})`);
  return `${num}${gradeBadge(r.trustGrade)} ${r.name}${cat}\n` + lines.join('\n');
}

/** 세금맛집 tool 4종을 서버에 등록 */
export function registerTools(server: McpServer): void {
  // Tool 1: 검색·추천
  server.registerTool('find_tax_restaurant', {
    annotations: anno('세금맛집 찾기'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 공직자 업무추진비로 검증된 맛집을 신뢰등급 순으로 추천합니다. 지역(내 주변 동네 포함)·음식종류·상황(접대/회식/일반)으로 필터링. 리뷰가 아니라 공무원 재방문 + 위생점검 데이터로 검증한 결과입니다. 현재 서울 데이터 기준. ★서식: 응답의 순번·불렛(•)·섹션 구조와 "💡 이어서 해보세요" 제안을 그대로 살려 보기 좋게 전하세요. 특히 마지막 "이어서 해보세요" 항목은 사용자가 다음 행동(검증근거·예산견적·공유카드)으로 이어가도록 반드시 함께 보여주세요. 줄글로 뭉뚱그리지 마세요.',
    inputSchema: {
      region: z.string().optional().describe('지역 (예: 중구, 강남구, 종로)'),
      category: z.string().optional().describe('음식 종류 (예: 한식, 중식, 일식)'),
      situation: z.enum(['접대', '회식', '일반']).optional().describe('상황'),
      limit: z.number().optional().default(5).describe('결과 개수'),
    },
  }, async ({ region, category, situation, limit }) => {
    let list = loadRestaurants(TODAY);
    if (region) list = list.filter((r) => (r.address ?? '').includes(region));
    if (category) list = list.filter((r) => (r.category ?? '').includes(category));
    if (situation === '접대' || situation === '회식') {
      list = list.filter((r) => r.purposes.some((p) => /접대|만찬|오찬|회식|간담/.test(p)));
    }
    list = list.sort((a, b) => b.trustScore - a.trustScore).slice(0, limit ?? 5);
    if (list.length === 0) return { content: [{ type: 'text', text: '조건에 맞는 세금맛집을 찾지 못했어요. 지역·음식종류를 바꿔보세요.\n\n💡 다른 동네로 찾아볼까요? "강남구 세금맛집", "종로 한식"처럼 물어보세요.' }] };
    const where = region ? `${region} ` : '';
    const header = `🏛️ ${where}세금맛집 ${list.length}곳 — 공직자가 검증 (리뷰 조작 불가)\n`
      + `업무추진비 실결제 + 위생점검 교차검증. 리뷰가 아니라 "몇 개 기관이 몇 번 갔나"로 뽑았어요.\n`;
    const top = list[0];
    const cta = `\n\n💡 이어서 해보세요\n`
      + `• "${top.name} 왜 믿을 만해?" — 검증 근거 자세히\n`
      + `• "${top.name} 4명 가면 예산 얼마?" — 접대·회식 견적\n`
      + (region ? `• "${region} TOP5 카드 만들어줘" — 카톡 자랑 카드` : `• "우리 동네 숨은맛집" — 홍보 안 하는 진짜 단골집`);
    const body = list.map((r, i) => summarize(r, i + 1)).join('\n\n');
    return { content: [{ type: 'text', text: header + '\n' + body + cta }] };
  });

  // Tool 2: 신뢰 근거 설명
  server.registerTool('why_trusted', {
    annotations: anno('이 집이 왜 믿을 만한가'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 특정 식당이 왜 세금맛집으로 검증됐는지 근거를 설명합니다. 몇 개 기관이 몇 번 방문했는지, 위생·인증 이력까지.',
    inputSchema: { name: z.string().describe('식당 이름') },
  }, async ({ name }) => {
    const list = loadRestaurants(TODAY);
    const norm = normalizeName(name);
    const r = list.find((x) => normalizeName(x.name) === norm || x.rawNames.some((rn) => normalizeName(rn) === norm));
    if (!r) return { content: [{ type: 'text', text: `'${name}'은(는) 아직 공직 방문 기록이 없어요. 세금맛집 검증 대상이 아닙니다.` }] };
    const t = computeTrust(r, TODAY);
    const depts = [...new Set(r.departments)];
    // 기관은 전부 나열하면 화면 폭발 → 대표 5곳 + "외 N곳"
    const deptPreview = depts.slice(0, 5).join(', ')
      + (depts.length > 5 ? ` 외 ${depts.length - 5}곳` : '');
    const text = `🏛️ ${r.name} — ${gradeBadge(r.trustGrade)}\n${t.explanation}\n`
      + `\n📊 신뢰 점수 상세\n`
      + `• 재방문 (${r.visitCount}회): ${t.visitScore}/40\n`
      + `• 기관 다양성 (${depts.length}곳): ${t.diversityScore}/25\n`
      + `• 위생 무처분: ${t.hygieneScore}/20\n`
      + `• 인증(백년가게·모범음식점): ${t.certScore}/10\n`
      + `• 최근성: ${t.recencyScore}/5\n`
      + `\n🏢 방문 기관 (${depts.length}곳)\n${deptPreview}\n`
      + `\n💡 이어서 해보세요\n`
      + `• "${r.name} 예산 얼마?" — 실결제 기반 1인 견적\n`
      + `• "${r.name} 지도" — 위치·길찾기\n`
      + `• "우리 동네 세금맛집" — 검증된 다른 곳`;
    return { content: [{ type: 'text', text }] };
  });

  // (구 nearby_tax_restaurant는 find_tax_restaurant의 region 검색으로 통합됨 — PlayMCP 권장 10개 준수)

  // Tool 3: 지역 TOP 공유카드 (본선 투표 바이럴)
  server.registerTool('region_top_card', {
    annotations: anno('우리 동네 세금맛집 TOP5 카드'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 특정 지역의 세금맛집 TOP5를 카카오톡에 자랑할 수 있는 공유 카드(이미지)로 만듭니다. "○○구 공무원이 검증한 맛집" 카드.',
    inputSchema: { region: z.string().describe('지역 (예: 중구, 강남구)') },
  }, async ({ region }) => {
    const top = loadRestaurants(TODAY)
      .filter((r) => (r.address ?? '').includes(region))
      .sort((a, b) => b.trustScore - a.trustScore).slice(0, 5);
    if (top.length === 0) return { content: [{ type: 'text', text: `${region}엔 아직 공직 방문 기록이 있는 세금맛집이 없어 카드를 만들 수 없어요.` }] };
    const svg = buildShareCardSVG(region, top);
    const listText = top.map((r, i) => `${i + 1}. ${gradeBadge(r.trustGrade)} ${r.name} (${r.visitCount}회)`).join('\n');
    return {
      content: [
        { type: 'text', text: `🎴 ${region} 세금맛집 TOP5 카드 생성됨!\n\n${listText}\n\n카카오톡으로 공유해서 우리 동네 검증 맛집을 자랑하세요.` },
        // SVG를 리소스로도 반환 (배포 시 정적 이미지 URL로 전환)
      ],
      _meta: { shareCardSVG: svg },
    };
  });

  // ★킬러 Tool 5: 숨은맛집 발굴 — 공무원 재방문↑ × 대중 리뷰↓
  server.registerTool('find_hidden_gems', {
    annotations: anno('숨은맛집 발굴'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 숨은맛집 발굴. 마케팅 안 하는 진짜 실력파를 찾습니다. 공무원은 반복해서 가는데 네이버·카카오 리뷰는 적은 집 = 조작 리뷰에 안 묻힌 숨은 맛집. 리뷰만 보면 절대 못 찾는 곳.',
    inputSchema: {
      region: z.string().optional().describe('지역 (예: 종로, 강남구)'),
      limit: z.number().optional().default(5),
    },
  }, async ({ region, limit }) => {
    let list = loadRestaurants(TODAY).filter((r) => isHiddenGem(r));
    if (region) list = list.filter((r) => (r.address ?? '').includes(region));
    // 단골 강도(1기관당 반복 방문수) 높은 순 — 소수 기관이 많이 갈수록 "숨은 단골"
    const loyalty = (r: typeof list[number]) => r.visitCount / Math.max(1, new Set(r.departments).size);
    list = list.sort((a, b) => loyalty(b) - loyalty(a)).slice(0, limit ?? 5);
    if (list.length === 0) return { content: [{ type: 'text', text: '조건에 맞는 숨은맛집이 없어요. 지역을 넓혀보세요.\n\n💡 "종로 숨은맛집", "강남구 숨은맛집"처럼 동네를 바꿔보세요.' }] };
    const header = `💎 숨은맛집 ${list.length}곳 — 홍보 없이 공무원이 조용히 반복해서 가는 진짜 단골집\n`
      + `리뷰는 적은데 공무원은 계속 가는 집. 조작 리뷰에 안 묻힌 곳이에요.\n`;
    const body = list.map((r, i) => {
      const lines = [`• ${hiddenGemReason(r)}`, `• ${purposeSummary(r) || '검증됨'}`];
      if (r.address) lines.push(`• 📍 ${r.address}`);
      lines.push(`• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})`);
      return `${i + 1}. ${gradeBadge(r.trustGrade)} ${r.name}${r.category ? ` · ${r.category}` : ''}\n` + lines.join('\n');
    }).join('\n\n');
    const cta = `\n\n💡 이어서 해보세요\n`
      + `• "${list[0].name} 왜 믿을 만해?" — 검증 근거\n`
      + `• "${list[0].name} 예산 얼마?" — 실결제 견적`;
    return { content: [{ type: 'text', text: header + '\n' + body + cta }] };
  });

  // ★킬러 Tool 6: 예산 견적 — "이 집 N명 가면 1인 얼마?"
  server.registerTool('estimate_budget', {
    annotations: anno('접대·회식 예산 견적'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 예산 견적. 공무원이 실제로 결제한 금액 기반으로 "이 집 몇 명 가면 1인당 얼마 나오는지" 알려줍니다. 네이버 메뉴판 정가가 아니라 실제 결제액 기준. 예약 전 진짜 예산 확인용.',
    inputSchema: {
      name: z.string().describe('식당 이름'),
      headcount: z.number().optional().describe('예상 인원'),
    },
  }, async ({ name, headcount }) => {
    const list = loadRestaurants(TODAY);
    const norm = normalizeName(name);
    const r = list.find((x) => normalizeName(x.name) === norm || x.rawNames.some((rn) => normalizeName(rn) === norm));
    if (!r) return { content: [{ type: 'text', text: `'${name}' 공직 방문 기록이 없어 예산을 추정할 수 없어요.` }] };
    const est = estimateAmount(r);
    if (!est) return { content: [{ type: 'text', text: `'${r.name}'은 결제 데이터가 없어 예산을 추정할 수 없어요.` }] };
    let text = `💰 ${r.name} — 예산 견적\n`
      + `\n• 1인 예상: ${perPersonLabel(r).replace(/^1인 약 /, '')}\n`
      + `• 근거: 공무원 ${r.visitCount}회 방문`
      + (r.totalHeadcount > 0 ? ` · 누적 ${r.totalHeadcount}명` : '')
      + ` · 총 결제 ${(r.totalAmount / 10000).toFixed(0)}만원`;
    // 인원 기반일 때만 N명 예상 총액 제공 (건당 폴백에선 부정확하니 생략)
    if (est.mode === 'per_person' && headcount && headcount > 0) {
      text += `\n\n👉 ${headcount}명이 가면 예상 총액 약 ${((est.amount * headcount) / 10000).toFixed(0)}만원`;
    }
    text += `\n\n⚠️ 네이버 메뉴판 정가가 아니라, 공무원 실제 결제액 기반 추정치예요.`;
    text += `\n\n💡 이어서 해보세요\n`
      + `• "${r.name} 왜 믿을 만해?" — 검증 근거\n`
      + `• "${r.name} 지도" — 위치·길찾기`;
    return { content: [{ type: 'text', text }] };
  });

  // ★재미 Tool 7: 부처별 최애 맛집 — "국세청은 어디서 먹나" 호기심 폭탄 (바이럴)
  server.registerTool('department_favorites', {
    annotations: anno('부처·기관별 최애 맛집'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 기관별 단골 맛집. 특정 기관/부서(예: 서울시청, 강남구청)가 업무추진비로 가장 많이 간 단골 맛집을 알려줍니다. "우리 세금 쓰는 사람들은 어디서 먹지?" 호기심 해결. 업무추진비만의 독점 콘텐츠.',
    inputSchema: { department: z.string().describe('기관/부서명 (예: 서울시청, 서울시, 행정국)') },
  }, async ({ department }) => {
    // 통칭 대응: "서울시청/서울시/시청" = 서울시 전체 부서. 데이터는 "행정국 총무과" 식 실무부서명.
    const q = department.replace(/\s/g, '');
    const isSeoulWide = /^(서울시청|서울시|서울특별시|시청)$/.test(q);
    const matchDept = (d: string) => {
      const dd = d.replace(/\s/g, '');
      if (isSeoulWide) return true;            // 서울시 통칭 → 모든 서울시 부서 집계
      return dd.includes(q) || q.includes(dd); // 양방향 부분일치 (구청·부서명 유연)
    };
    const list = loadRestaurants(TODAY)
      .filter((r) => r.departments.some(matchDept))
      .map((r) => ({ r, cnt: r.departments.filter(matchDept).length }))
      .sort((a, b) => b.cnt - a.cnt)
      .slice(0, 5);
    if (list.length === 0) return { content: [{ type: 'text', text: `'${department}'의 업무추진비 방문 기록을 찾지 못했어요. (예: 서울시청, 행정국, 대변인)` }] };
    const header = `🏛️ ${department} 공무원 최애 맛집 TOP${list.length}\n세금으로 검증한 그들의 단골집이에요.\n`;
    const body = list.map(({ r, cnt }, i) => {
      const lines = [`• ${cnt}회 방문`];
      if (r.address) lines.push(`• 📍 ${r.address}`);
      lines.push(`• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})`);
      return `${i + 1}. ${gradeBadge(r.trustGrade)} ${r.name}${r.category ? ` · ${r.category}` : ''}\n` + lines.join('\n');
    }).join('\n\n');
    const cta = `\n\n💡 이어서 해보세요\n`
      + `• "${list[0].r.name} 왜 믿을 만해?" — 검증 근거\n`
      + `• "${department} TOP5 카드 만들어줘" — "우리 구청은 여기 단골이래" 카톡 자랑`;
    return { content: [{ type: 'text', text: header + '\n' + body + cta }] };
  });

  // ★재미 Tool 8: 점심 룰렛 — 검증된 후보만 돌리는 결정장애 해결 (데일리 습관)
  server.registerTool('lunch_roulette', {
    annotations: anno('점심 룰렛', false),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 점심 룰렛. "오늘 점심 뭐 먹지" 결정장애 해결. 공무원이 검증한 맛집(위생처분 이력 제외) 중에서 랜덤으로 1곳 추천. 지역·기분으로 좁힐 수 있음.',
    inputSchema: {
      region: z.string().optional().describe('지역'),
      mood: z.enum(['든든하게', '가볍게', '국물', '혼밥']).optional().describe('기분'),
      seed: z.number().optional().describe('랜덤 시드 (다시 돌리기용)'),
    },
  }, async ({ region, mood, seed }) => {
    let list = loadRestaurants(TODAY).filter((r) => !r.hasHygieneViolation);
    if (region) list = list.filter((r) => (r.address ?? '').includes(region));
    // mood 실제 반영 (카테고리·금액대 기준)
    if (mood === '혼밥') list = list.filter((r) => (r.category ?? '').match(/한식|분식|일식|중식/));
    else if (mood === '국물') list = list.filter((r) => (r.category ?? '').match(/한식|중식|일식/) || /국|탕|찌개|면/.test(r.name));
    else if (mood === '가볍게') list = list.filter((r) => (r.category ?? '').match(/분식|카페|일식/) || estimateAmount(r) === null || (estimateAmount(r)?.amount ?? 0) < 200000);
    else if (mood === '든든하게') list = list.filter((r) => (r.category ?? '').match(/한식|중식|양식/));
    // 필터 결과 없으면 mood 무시하고 전체에서 (사용자 속이지 않게 안내)
    const moodFallback = list.length === 0;
    if (moodFallback) list = loadRestaurants(TODAY).filter((r) => r.hygieneStatus !== 'violation');
    if (list.length === 0) return { content: [{ type: 'text', text: '조건에 맞는 검증 맛집이 없어요. 조건을 넓혀보세요.' }] };
    // 결정적 랜덤 (seed 기반, Math.random 미사용)
    const idx = Math.abs((seed ?? list.length) * 2654435761) % list.length;
    const r = list[idx];
    const hyg = r.hygieneStatus === 'clean' ? '위생✓' : r.hygieneStatus === 'violation' ? '⚠️위생처분이력' : '위생 미확인';
    const moodNote = moodFallback && mood ? `\n('${mood}' 조건에 맞는 검증 맛집이 없어 전체에서 골랐어요)` : '';
    return { content: [{ type: 'text', text:
      `🎰 오늘 점심은...\n\n${gradeBadge(r.trustGrade)} ${r.name}${r.category ? ` · ${r.category}` : ''}\n`
      + `• ${new Set(r.departments).size}개 기관 ${r.visitCount}회 검증 · ${hyg}`
      + (r.address ? `\n• 📍 ${r.address}` : '')
      + `\n• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})${moodNote}\n\n`
      + `🔄 마음에 안 들면 "다시 돌려줘" · 정하면 "여기 왜 믿을 만해?"로 검증 근거도 볼 수 있어요.` }] };
  });

  // ★재미 Tool 9: 맞히기 퀴즈 — "이 집 공무원이 몇 번 갔게?" (본선 투표 바이럴 최강)
  server.registerTool('guess_quiz', {
    annotations: anno('세금맛집 퀴즈', false),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 맞히기 퀴즈. "이 맛집에 공무원이 몇 번 갔을까?" 문제를 먼저 내고, 사용자가 답을 고르면 reveal로 정답 공개. 단서(기관·가격대)로 추리 가능. 친구에게 공유하기 좋은 퀴즈.',
    inputSchema: {
      region: z.string().optional().describe('지역'),
      seed: z.number().optional().describe('문제 시드 (같은 시드=같은 문제)'),
      reveal: z.boolean().optional().describe('true면 정답 공개, 없으면 문제만'),
    },
  }, async ({ region, seed, reveal }) => {
    let list = loadRestaurants(TODAY).filter((r) => r.visitCount >= 3);
    if (region) list = list.filter((r) => (r.address ?? '').includes(region));
    if (list.length === 0) return { content: [{ type: 'text', text: '퀴즈 낼 맛집이 없어요. 지역을 넓혀보세요.' }] };
    const s = seed ?? (list.length * 7 + 3);
    const idx = Math.abs(s * 2654435761) % list.length;
    const r = list[idx];
    const answer = r.visitCount;
    const opts = [answer, Math.max(1, answer - 3 - (idx % 3)), answer + 2 + (idx % 4)].sort((a, b) => a - b);
    const deptTop = [...new Set(r.departments)][0] ?? '여러 기관';
    const est = estimateAmount(r);
    const priceHint = est ? `1인 약 ${(est.amount / 10000).toFixed(0)}만원대` : '가격대 미상';

    if (!reveal) {
      // 1턴: 문제 + 단서만 (정답 숨김 → 진짜 퀴즈)
      const text =
        `❓ 세금맛집 퀴즈 (문제 #${s})\n\n`
        + `"${r.name}${r.category ? ` (${r.category})` : ''}"\n`
        + `이 집에 공무원이 몇 번 갔을까요? 🤔\n\n`
        + opts.map((o, i) => `${['①', '②', '③'][i]} ${o}회`).join('   ')
        + `\n\n🔍 단서: ${deptTop} 근처 · ${priceHint}\n`
        + `\n답을 고르셨나요? "정답 보여줘"라고 하면 공개할게요! (문제 #${s})`;
      return { content: [{ type: 'text', text }] };
    }
    // 2턴: 정답 공개
    const text =
      `✅ 정답 공개 (문제 #${s})\n\n`
      + `"${r.name}" → 정답은 ${answer}회!\n`
      + `${deptTop} 등 ${new Set(r.departments).size}개 기관이 세금으로 검증한 단골집\n`
      + `${isHiddenGem(r) ? '💎 리뷰는 적은데 공무원은 계속 가는 숨은맛집!\n' : ''}`
      + `\n친구에게 이 문제 내보세요! "세금맛집 퀴즈 문제 #${s}" 🔄`;
    return { content: [{ type: 'text', text }] };
  });

  // ★★킬러 Tool 10: 우리 지역 국회의원 맛집 (전국 바이럴 킬러)
  server.registerTool('assembly_restaurants', {
    annotations: anno('국회의원 맛집'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 국회의원이 정치자금으로 반복해서 간 맛집을 알려줍니다. 지역(지역구)이나 의원 이름으로 검색. "우리 지역 국회의원은 어디서 먹나" 호기심 해결. 전국 지역구 커버. (2024년 기준·출처: 오마이뉴스)',
    inputSchema: {
      region: z.string().optional().describe('지역/지역구 (예: 부산, 대구, 마포)'),
      member: z.string().optional().describe('의원 이름'),
      limit: z.number().optional().default(5),
    },
  }, async ({ region, member, limit }) => {
    let list = loadAssembly();
    if (region) list = list.filter((r) => r.regions.some((g) => g.includes(region)) || (r.address ?? '').includes(region));
    if (member) list = list.filter((r) => r.members.some((m) => m.includes(member)));
    // 지역 검색 시: 해당 지역에 실제 위치한 집(주소 일치)을 우선 노출, 그다음 방문 의원 수 순.
    list = list.sort((a, b) => {
      if (region) {
        const aHere = (a.address ?? '').includes(region) ? 1 : 0;
        const bHere = (b.address ?? '').includes(region) ? 1 : 0;
        if (aHere !== bHere) return bHere - aHere;
      }
      return b.memberCount - a.memberCount;
    }).slice(0, limit ?? 5);
    if (list.length === 0) return { content: [{ type: 'text', text: '조건에 맞는 국회의원 맛집을 찾지 못했어요. 지역·의원명을 바꿔보세요.' }] };
    const header = `🏛️ 국회의원 맛집${region ? ` — ${region}` : ''}\n국회의원이 정치자금으로 검증한 집이에요. (2024년 기준)\n`;
    const body = list.map((r, i) => {
      const bipartisan = r.parties.length >= 2 ? ' 🤝여야공통' : '';
      const lines = [
        `• ${assemblyTrust(r)}`,
        `• 의원: ${r.members.slice(0, 3).join(', ')}${r.members.length > 3 ? ' 외' : ''}`,
      ];
      if (r.address) lines.push(`• 📍 ${r.address}`);
      lines.push(`• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})`);
      return `${i + 1}. ${r.name}${r.category ? ` · ${r.category}` : ''}${bipartisan}\n` + lines.join('\n');
    }).join('\n\n');
    const cta = `\n\n💡 이어서 해보세요\n`
      + `• "여야 공통 맛집" — 정치성향 무관 다 인정한 진짜 맛집\n`
      + `• "우리 지역 국회의원 단골집이래" 카톡 공유하기`;
    return { content: [{ type: 'text', text: header + '\n' + body + cta }] };
  });

  // ★재미 Tool 11: 국회의원 최애 맛집 랭킹 (여야 공통 = 진짜 맛집)
  server.registerTool('bipartisan_favorites', {
    annotations: anno('여야 공통 맛집 TOP'),
    description: '세금맛집 - 공무원·국회의원이 검증한 맛집: 여당·야당 국회의원이 모두 자주 가는 맛집. 정치 성향 무관하게 검증된 = 진짜 맛있는 집. 가장 많은 의원이 재방문한 순으로.',
    inputSchema: { limit: z.number().optional().default(10) },
  }, async ({ limit }) => {
    const list = loadAssembly()
      .filter((r) => r.parties.length >= 2 && r.memberCount >= 5) // 여야 공통 + 5명+
      .sort((a, b) => b.memberCount - a.memberCount)
      .slice(0, limit ?? 10);
    if (list.length === 0) return { content: [{ type: 'text', text: '데이터가 부족해요.' }] };
    const header = `🤝 여야 공통 맛집 TOP${list.length}\n정치 성향 무관, 여야가 다 인정한 진짜 맛집이에요. (2024)\n`;
    const body = list.map((r, i) => {
      const lines = [`• ${r.memberCount}명 의원(여야 모두) ${r.visitCount}회 방문`];
      if (r.address) lines.push(`• 📍 ${r.address}`);
      lines.push(`• 🗺️ [지도·길찾기](${kakaoMapLink(r.name, r.address)})`);
      return `${i + 1}. ${r.name}${r.category ? ` · ${r.category}` : ''}\n` + lines.join('\n');
    }).join('\n\n');
    const cta = `\n\n💡 이어서 해보세요\n`
      + `• "우리 지역 국회의원 맛집" — 내 지역구 의원 단골집\n`
      + `• "${list[0].name} 지도" — 위치·길찾기`;
    return { content: [{ type: 'text', text: header + '\n' + body + cta }] };
  });
}
