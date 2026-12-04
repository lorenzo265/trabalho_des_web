# syntax=docker/dockerfile:1
# EduMind: API + front (build do Vite servido pela própria API) numa imagem só. O LEX é lido por HTTP:
# NÃO há Chromium aqui. Dados em /data: monte um volume ali (o docker-compose.yml já monta; no Railway, crie o volume no painel).

# --- dependências de produção (compila better-sqlite3 se não houver binário pronto) ---
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/scraper/package.json apps/scraper/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --omit=dev

# --- build do front (precisa das devDependencies) ---
FROM node:22-bookworm-slim AS web
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/scraper/package.json apps/scraper/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN npm ci --ignore-scripts
COPY packages packages
# O código do favorito "EduMind ← LEX" é empacotado no build do front a partir do leitor do LEX do scraper.
COPY apps/scraper/src apps/scraper/src
COPY apps/web apps/web
RUN npm run build

# --- imagem final ---
# Sem navegador, o portal de demonstração (SCRAPER_SOURCE=mock) não funciona aqui: a imagem já vem apontada para o LEX.
# Sem LEX_SESSION_KEY a API não sobe e o log diz o que falta (melhor que falhar só na hora de sincronizar).
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PATH=/data/edumind.db \
    WEB_DIST=/app/apps/web/dist \
    TRUST_PROXY=true \
    COOKIE_SECURE=true \
    SCRAPER_SOURCE=portal \
    PORTAL_URL=https://lex.lasalle.edu.br
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY package.json tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
COPY apps/scraper apps/scraper
COPY --from=web /app/apps/web/dist apps/web/dist
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--import", "tsx", "apps/api/src/server.ts"]
