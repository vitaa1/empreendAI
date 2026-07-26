FROM node:22-alpine

RUN apk add --no-cache openssl

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node package*.json ./
RUN npm install

COPY --chown=node:node . .

RUN npx prisma generate

RUN npm run build

EXPOSE 3333

# Para produção: executa o build compilado. Em dev, docker-compose.yml
# sobrepõe com: command: npm run start:dev
CMD ["node", "dist/main"]
