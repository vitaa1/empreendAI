# O contexto de build é a RAIZ do repo (ver docker-compose.yml e o CI): a
# instalação usa o package-lock.json da raiz via npm ci, reproduzindo a
# mesma resolução de dependências dos testes e do CI. Instalar só com o
# package.json do workspace (padrão anterior) resolvia versões por conta
# própria — foi a causa do @langchain/core duplicado que quebrou o build
# com erro de tipos.
FROM node:22-alpine AS builder

RUN apk add --no-cache openssl

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
COPY --chown=node:node mcp-server/package.json mcp-server/
RUN npm ci --workspace backend --include-workspace-root

COPY --chown=node:node backend/ backend/

WORKDIR /app/backend
RUN npx prisma generate
RUN npm run build

# Runtime: só dependências de produção (a CLI do prisma é devDependency,
# junto com @nestjs/cli, ts-node etc. — nenhuma delas roda em produção) +
# o já compilado. O client Prisma GERADO (node_modules/.prisma/client, com
# o engine nativo já resolvido pro alpine) só existe depois do `prisma
# generate` no builder — @prisma/client sozinho é só um shim que reexporta
# de lá (`require('.prisma/client/default')`), então instalá-lo de novo
# aqui não recria o gerado: precisa vir do builder INTEIRO. Cópia parcial
# (ex.: só @prisma/client, sem .prisma) derruba o app em runtime com erro
# de engine ausente, sem nenhum aviso em build time.
FROM node:22-alpine

RUN apk add --no-cache openssl

WORKDIR /app
RUN chown node:node /app
USER node
ENV NODE_ENV=production

COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node backend/package.json backend/
COPY --chown=node:node frontend/package.json frontend/
COPY --chown=node:node mcp-server/package.json mcp-server/
RUN npm ci --omit=dev --workspace backend --include-workspace-root

COPY --from=builder --chown=node:node /app/backend/node_modules/.prisma backend/node_modules/.prisma
COPY --from=builder --chown=node:node /app/backend/dist backend/dist

WORKDIR /app/backend
EXPOSE 3333

CMD ["node", "dist/main"]
