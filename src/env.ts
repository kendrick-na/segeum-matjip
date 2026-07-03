// .env 로더 — 다른 어떤 모듈보다 먼저 import 되어야 함 (side-effect only).
// ⚠️ 이게 없으면 .env 파일이 있어도 process.env에 안 실려 KAKAO 키 등이 undefined가 된다
//    (dotenv 미설치·--env-file 플래그 없음이었던 버그. 지오코딩 전멸의 원인).
// Node 20.6+ 네이티브 process.loadEnvFile 사용 (의존성 0).

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// src/ 실행(tsx)이든 dist/src/ 실행(빌드)이든 프로젝트 루트의 .env를 찾는다.
const candidates = [
  join(__dirname, '..', '.env'),        // tsx: src/ → 루트
  join(__dirname, '..', '..', '.env'),  // 빌드: dist/src/ → 루트
];

const envPath = candidates.find((p) => existsSync(p));
if (envPath && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envPath);
  } catch (e) {
    console.error('[env] .env 로드 실패:', (e as Error).message);
  }
}
