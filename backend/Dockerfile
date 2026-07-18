FROM node:20-alpine

RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

RUN npx prisma generate

RUN npm run build

EXPOSE 3333

# Para produção: executa o build compilado. Em dev, docker-compose.yml
# sobrepõe com: command: npm run start:dev
CMD ["node", "dist/main"]
