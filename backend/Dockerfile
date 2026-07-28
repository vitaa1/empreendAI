FROM node:22-alpine

RUN apk add --no-cache openssl

# O contexto de build é a RAIZ do repo (ver docker-compose.yml e o CI): a
# instalação usa o package-lock.json da raiz via npm ci, reproduzindo a
# mesma resolução de dependências dos testes e do CI. Instalar só com o
# package.json do workspace (padrão anterior) resolvia versões por conta
# própria — foi a causa do @langchain/core duplicado que quebrou o build
# com erro de tipos.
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

EXPOSE 3333

# Para produção: executa o build compilado. Em dev, docker-compose.yml
# sobrepõe com: command: npm run start:dev
CMD ["node", "dist/main"]
