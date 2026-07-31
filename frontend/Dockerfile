# Contexto de build na RAIZ do repo (ver docker-compose.prod.yml e o CI) —
# mesma razão do backend/Dockerfile: npm ci com o lockfile da raiz, e o
# output:'standalone' do Next precisa enxergar os node_modules hoisted
# pelos workspaces (outputFileTracingRoot em next.config.ts aponta pra cá).
#
# node:22-slim (Debian/glibc), não -alpine (musl): o binário nativo do
# Tailwind v4 (@tailwindcss/oxide) tem uma variante por libc, e o npm 10.x
# resolveu a variante glibc (linux-x64-gnu) mesmo rodando dentro do Alpine
# — bug de detecção de libc do npm com optionalDependencies, reproduzido
# de verdade nesta imagem. Trocar de base evita o problema inteiro.
FROM node:22-slim AS builder

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
COPY --chown=node:node mcp-server/package.json mcp-server/
RUN npm ci --workspace frontend --include-workspace-root

COPY --chown=node:node frontend/ frontend/

# NEXT_PUBLIC_* é inlined no bundle do cliente em build time — não dá pra
# trocar depois sem rebuildar a imagem (ver comentário no docker-compose.prod.yml).
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}

WORKDIR /app/frontend
RUN npm run build

# Runtime: só o output standalone (server.js + node_modules mínimos que o
# Next já resolveu) — sem devDependencies, sem o node_modules completo dos
# workspaces. .next/standalone espelha a raiz do monorepo (outputFileTracingRoot),
# por isso os caminhos abaixo têm o prefixo frontend/.
FROM node:22-slim

WORKDIR /app
RUN chown node:node /app
USER node
ENV NODE_ENV=production
ENV PORT=3000
# server.js faz `process.env.HOSTNAME || '0.0.0.0'` — mas o Docker sempre
# injeta HOSTNAME=<id do container> automaticamente em todo container, o
# que nunca deixa cair no default. Sem isto, o server bind só na interface
# de bridge do container (resolvida a partir desse hostname), nunca em
# 127.0.0.1 — funciona por fora via port publishing (NAT), mas quebra
# qualquer healthcheck/chamada feita de DENTRO do próprio container.
ENV HOSTNAME=0.0.0.0

COPY --from=builder --chown=node:node /app/frontend/.next/standalone ./
COPY --from=builder --chown=node:node /app/frontend/.next/static ./frontend/.next/static
COPY --from=builder --chown=node:node /app/frontend/public ./frontend/public

EXPOSE 3000

CMD ["node", "frontend/server.js"]
