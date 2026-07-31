# Contexto de build na raiz do repo, instalação com o lockfile da raiz —
# mesma razão documentada no backend/Dockerfile.
FROM node:22-alpine AS builder

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
COPY --chown=node:node mcp-server/package.json mcp-server/
RUN npm ci --workspace mcp-server --include-workspace-root

COPY --chown=node:node mcp-server/ mcp-server/

WORKDIR /app/mcp-server
RUN npm run build

# Runtime: só dependências de produção (typescript, jest, eslint etc. são
# devDependency, nenhuma roda em produção) + o já compilado.
FROM node:22-alpine

WORKDIR /app
RUN chown node:node /app
USER node
ENV NODE_ENV=production

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
COPY --chown=node:node mcp-server/package.json mcp-server/
RUN npm ci --omit=dev --workspace mcp-server --include-workspace-root

COPY --from=builder --chown=node:node /app/mcp-server/dist mcp-server/dist

WORKDIR /app/mcp-server
EXPOSE 8001

CMD ["node", "dist/index.js"]
