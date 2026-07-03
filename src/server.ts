// 세금맛집 MCP 서버 — 카카오 AGENTIC PLAYER 10 출품작
// 두 모드 지원:
//   - stdio  (로컬 개발/테스트): npm run dev
//   - http   (PlayMCP 원격 배포): MODE=http npm start  → 카카오 클라우드에 배포
//
// PlayMCP는 원격 MCP 서버(streamableHttp)를 등록하는 구조이므로,
// 실제 공모전 제출 배포는 http 모드로 한다.

import './env.js'; // ⚠️ 최상단 필수 — 다른 모듈이 process.env 읽기 전에 .env 로드
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createServer } from 'node:http';
import { registerTools } from './tools.js';

// 서버 소개(instructions) = "메뉴판" 역할. AI가 이 MCP를 언제·어떻게 쓸지 판단하는 근거.
// 국회의원·킬러기능을 명시해 tool 선택 정확도를 높인다.
const SERVER_INSTRUCTIONS =
  '세금맛집(Segeum-matjip)은 공직자 법인카드(서울 공무원 업무추진비)와 전국 국회의원 정치자금으로 ' +
  '검증된 맛집을 찾아주는 MCP입니다. 블로그·별점 리뷰는 조작되지만 세금 집행 기록은 조작할 수 없다는 것이 핵심입니다. ' +
  '다음을 할 수 있습니다: ①신뢰등급순 맛집 추천(지역·음식·접대/회식) ②왜 믿을 만한지 근거 설명 ' +
  '③1인당 실결제액 추정 ④숨은맛집(공무원은 자주 가나 대중 리뷰는 적은 집) 발굴 ' +
  '⑤"우리 지역 국회의원 맛집" ⑥"여야 공통 맛집"(여당·야당이 모두 간 집) ' +
  '⑦부처별 단골·점심 룰렛·맞히기 퀴즈·지역 TOP5 공유카드. ' +
  '맛집을 찾거나, 접대·회식 장소를 고르거나, 검증된 식당이 궁금할 때 사용하세요.';

function makeServer(): McpServer {
  const server = new McpServer(
    { name: 'segeum-matjip', version: '0.1.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );
  registerTools(server);
  return server;
}

const MODE = process.env.MODE ?? 'stdio';
const PORT = parseInt(process.env.PORT ?? '3000', 10);

async function main() {
  if (MODE === 'http') {
    // ── PlayMCP 배포용: Streamable HTTP (Stateless 권장 — no session) ──
    // ⚠️ PlayMCP 가이드: Stateless MCP 서버 권장. sessionIdGenerator: undefined 로
    //    세션리스 모드 → 매 요청마다 서버·트랜스포트를 새로 만들어 처리 (상태 없음).
    const http = createServer(async (req, res) => {
      // MCP 엔드포인트: /mcp
      if (req.url?.startsWith('/mcp')) {
        try {
          const server = makeServer();
          const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined, // stateless: 세션 생성 안 함
          });
          res.on('close', () => { transport.close(); server.close(); });
          await server.connect(transport);
          await transport.handleRequest(req, res);
        } catch (e) {
          console.error('요청 처리 오류:', e);
          if (!res.headersSent) { res.statusCode = 500; res.end('Internal Error'); }
        }
      } else if (req.url === '/health') {
        res.statusCode = 200; res.end('OK');
      } else {
        res.statusCode = 404; res.end('Not Found');
      }
    });
    http.listen(PORT, () => {
      console.error(`[세금맛집] HTTP MCP 서버 :${PORT}/mcp (PlayMCP 배포용)`);
    });
  } else {
    // ── 로컬 개발용: stdio ──
    const server = makeServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error('[세금맛집] MCP 서버 시작 (stdio)');
  }
}

main().catch((e) => {
  console.error('세금맛집 서버 오류:', e);
  process.exit(1);
});
