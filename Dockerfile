# 세금맛집 MCP 서버 — 카카오 PlayMCP in KC 배포용 (Git 소스 빌드 방식)
# PlayMCP는 원격(remote) MCP 서버(Streamable HTTP)를 등록하는 구조이므로 http 모드로 실행.
#
# ✅ 배포 방식 = "Git 소스 빌드": 카카오 PlayMCP in KC가 이 Dockerfile을 서버(linux/amd64)에서
#    직접 빌드하므로, 내 맥(Apple Silicon)에서 docker build 할 필요 없음. GitHub에 올리기만 하면 됨.
# ✅ 런타임에 API 키 불필요: 지오코딩·위생조회는 빌드 시점에 끝나 data/*.json에 저장됨.
#    → 런타임 env는 MODE=http, PORT뿐. (env 입력란 없어도 무방)
FROM node:22-slim

WORKDIR /app

# 1) 전체 의존성 설치 (빌드에 typescript 필요 — lock 있으면 npm ci로 재현성 보장)
COPY package.json package-lock.json* ./
RUN npm ci || npm install

# 2) 소스 + 데이터 복사 (⚠️ data/ 반드시 포함 — 없으면 더미 3곳만 나옴)
COPY . .

# 3) TypeScript 빌드 후 dev 의존성 제거 (이미지 경량화)
RUN npx tsc && npm prune --omit=dev

# 4) HTTP 모드로 서버 실행
ENV MODE=http
ENV PORT=8080
EXPOSE 8080

# 헬스체크 (선택)
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||8080)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/src/server.js"]
