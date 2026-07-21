# Fase 0 — Fundação: Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ter um esqueleto que sobe de ponta a ponta — `docker compose up` levanta Postgres + backend (NestJS) + frontend (Next.js), com um fluxo de auth JWT (register/login/me) funcionando contra dados reais do banco via Prisma.

**Architecture:** Monorepo com npm workspaces (`backend/`, `frontend/`). Backend gerado via Nest CLI, único módulo de domínio é `auth/`, que fala com o Postgres através de um `PrismaService` global. Frontend gerado via `create-next-app`, sem telas de produto ainda. Docker Compose com 3 serviços (`db`, `backend`, `frontend`), bind mounts para hot reload em dev.

**Tech Stack:** NestJS, TypeScript, Prisma + PostgreSQL (`pgvector/pgvector:pg16`), `@nestjs/jwt` + `@nestjs/passport` + `passport-jwt`, `bcryptjs`, `class-validator`, Next.js (App Router), npm workspaces, Docker Compose, Jest + Supertest.

## Global Constraints

- Node.js >= 20; **npm** apenas (sem Bun/Yarn/pnpm — decidido no design, ver spec seção 3).
- Identificadores (variáveis, funções, arquivos) em inglês; comentários, mensagens de erro e commits em português-BR (CLAUDE.md).
- Testes: unitários `*.spec.ts` ao lado do código (Jest, sem banco); integração/e2e em `backend/test/integration/*.e2e-spec.ts` contra Postgres real via Docker (CLAUDE.md).
- Nunca expor os models do Prisma diretamente nas respostas HTTP — sempre um shape próprio (CLAUDE.md).
- Toda query de domínio filtrada por isolamento multi-tenant — não se aplica ainda nesta fase (só existe `auth/`), mas o padrão (`businessId` no payload do JWT) já é preparado para a Fase 1.
- Fora de escopo desta fase (ver spec seção 2): `mcp-server/`, módulos `finance/products/customers/sales`, `agent/`, `rag/`, telas reais de frontend, Husky, CI.

---

## Estrutura de arquivos (visão geral)

```
empreendai/
├── package.json                      # workspaces: ["backend", "frontend"]
├── .prettierrc
├── .env.example                       # já existe
├── .env                                # gitignored, criado localmente
├── docker-compose.yml
├── backend/
│   ├── .env                            # gitignored
│   ├── package.json
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── prisma/
│   │   │   ├── prisma.module.ts
│   │   │   └── prisma.service.ts
│   │   └── auth/
│   │       ├── auth.module.ts
│   │       ├── auth.controller.ts
│   │       ├── auth.service.ts
│   │       ├── auth.service.spec.ts
│   │       ├── dto/
│   │       │   ├── register.dto.ts
│   │       │   └── login.dto.ts
│   │       ├── guards/
│   │       │   └── jwt-auth.guard.ts
│   │       └── strategies/
│   │           └── jwt.strategy.ts
│   ├── test/
│   │   └── integration/
│   │       └── auth.e2e-spec.ts
│   └── Dockerfile
└── frontend/
    ├── package.json
    ├── src/app/page.tsx
    └── Dockerfile
```

---

### Task 1: Scaffold do backend (NestJS)

**Files:**
- Create: `backend/` (via Nest CLI — gera `package.json`, `src/main.ts`, `src/app.module.ts`, `src/app.controller.ts`, `src/app.service.ts`, `test/app.e2e-spec.ts`, `test/jest-e2e.json`, `tsconfig.json`, `.eslintrc`/`eslint.config.mjs`)
- Modify: `backend/src/main.ts` (ajustar porta para 3333)
- Delete: `backend/src/app.controller.spec.ts` (spec de exemplo do CLI, sem valor)

**Interfaces:**
- Produces: um app NestJS que sobe em `http://localhost:3333` com `npm run start:dev` dentro de `backend/`.

- [ ] **Step 1: Gerar o projeto com o Nest CLI**

Run (a partir da raiz do repo):
```bash
npx @nestjs/cli new backend --package-manager npm --skip-git
```
Expected: pasta `backend/` criada com `package.json`, `src/`, `test/`, `node_modules/` instalado sem erros.

- [ ] **Step 2: Remover o spec de exemplo**

```bash
rm backend/src/app.controller.spec.ts
```

- [ ] **Step 3: Ajustar a porta em `backend/src/main.ts`**

Conteúdo completo do arquivo:
```typescript
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3333);
}
bootstrap();
```

- [ ] **Step 4: Verificar que o app sobe**

Run:
```bash
cd backend && npm run start:dev
```
Expected (nos logs): `Nest application successfully started` e `LOG [NestApplication] Nest application successfully started`. Em outro terminal, `curl http://localhost:3333` deve responder `Hello World!` (rota padrão do `AppController`). Depois, encerrar o processo (`Ctrl+C`).

- [ ] **Step 5: Commit**

```bash
cd /home/vita1/empreendAI
git add backend
git commit -m "chore: scaffold do backend com Nest CLI"
```

---

### Task 2: Scaffold do frontend (Next.js)

**Files:**
- Create: `frontend/` (via `create-next-app` — gera `package.json`, `src/app/`, `tsconfig.json`, `tailwind.config.ts`, `eslint.config.mjs`)
- Modify: `frontend/src/app/page.tsx` (substituir o template de marketing padrão por uma página mínima)

**Interfaces:**
- Produces: um app Next.js que sobe em `http://localhost:3000` com `npm run dev` dentro de `frontend/`.

- [ ] **Step 1: Gerar o projeto com create-next-app**

Run (a partir da raiz do repo):
```bash
npx create-next-app@latest frontend --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --skip-git
```
Expected: pasta `frontend/` criada, `npm install` concluído sem erros.

- [ ] **Step 2: Substituir a página inicial pelo template mínimo**

Conteúdo completo de `frontend/src/app/page.tsx`:
```tsx
export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center">
      <p className="text-lg text-neutral-500">empreendAI — em construção</p>
    </main>
  );
}
```

- [ ] **Step 3: Verificar que o app sobe**

Run:
```bash
cd frontend && npm run dev
```
Expected: log `Ready in <tempo>` e `http://localhost:3000` respondendo com a página "empreendAI — em construção" (verificar com `curl -s http://localhost:3000 | grep "em construção"`). Depois, encerrar o processo (`Ctrl+C`).

- [ ] **Step 4: Commit**

```bash
cd /home/vita1/empreendAI
git add frontend
git commit -m "chore: scaffold do frontend com create-next-app"
```

---

### Task 3: Workspace raiz, Prettier e Postgres via Docker Compose

**Files:**
- Create: `package.json` (raiz)
- Create: `.prettierrc`
- Create: `docker-compose.yml` (só o serviço `db` por enquanto — `backend`/`frontend` entram na Task 9)
- Modify: `.env.example` (adicionar `POSTGRES_USER`/`POSTGRES_PASSWORD`/`POSTGRES_DB` — já existem; conferir que batem com o compose)

**Interfaces:**
- Produces: `docker compose up -d db` sobe um Postgres com pgvector acessível em `localhost:5432`, usado pelas Tasks 4, 6 e 8 para rodar migrations/testes localmente antes do backend também estar dockerizado.

- [ ] **Step 1: Criar `package.json` raiz com workspaces**

```json
{
  "name": "empreendai",
  "private": true,
  "workspaces": [
    "backend",
    "frontend"
  ]
}
```

- [ ] **Step 2: Instalar Prettier na raiz e criar `.prettierrc`**

Run:
```bash
npm install -D prettier
```

Conteúdo de `.prettierrc`:
```json
{
  "singleQuote": true,
  "semi": true,
  "trailingComma": "all",
  "printWidth": 100
}
```

- [ ] **Step 3: Criar `docker-compose.yml` com o serviço `db`**

```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    ports:
      - '5432:5432'
    volumes:
      - db-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U ${POSTGRES_USER}']
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  db-data:
```

- [ ] **Step 4: Criar o `.env` local (gitignored) a partir do exemplo**

Run:
```bash
cp .env.example .env
```

Editar `.env` e preencher (valores de desenvolvimento local, não usados em produção):
```
OPENAI_API_KEY=
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/agentdb
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_DB=agentdb
MCP_SERVER_URL=http://mcp-server:8001
BACKEND_URL=http://localhost:3333
FRONTEND_URL=http://localhost:3000
JWT_SECRET=dev-secret-troque-em-producao
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

- [ ] **Step 5: Subir o Postgres e verificar saúde**

Run:
```bash
docker compose up -d db
docker compose ps
```
Expected: serviço `db` com status `running (healthy)` (pode levar alguns segundos — repita `docker compose ps` até `healthy` aparecer).

- [ ] **Step 6: Commit**

```bash
git add package.json .prettierrc docker-compose.yml
git commit -m "chore: adiciona workspaces npm, Prettier e serviço Postgres do Docker Compose"
```

---

### Task 4: Prisma — schema, PrismaService, ConfigModule e migration inicial

**Files:**
- Create: `backend/.env` (gitignored)
- Create: `backend/prisma/schema.prisma`
- Create: `backend/src/prisma/prisma.service.ts`
- Create: `backend/src/prisma/prisma.module.ts`
- Modify: `backend/src/main.ts` (adicionar `import 'dotenv/config';` como primeira linha)
- Modify: `backend/src/app.module.ts` (importar `ConfigModule.forRoot` e `PrismaModule`)

**Interfaces:**
- Consumes: nenhuma (primeira peça de infraestrutura de dados).
- Produces: `PrismaService` (injetável, exportado por `PrismaModule`, que é `@Global()`) — Tasks 5, 6, 7 e 8 injetam `PrismaService` diretamente sem precisar importar `PrismaModule` de novo. Modelos disponíveis: `User { id, email, password, name, business?, createdAt }`, `Business { id, name, cnpj?, owner, ownerId }`.

- [ ] **Step 1: Instalar dependências**

Run:
```bash
cd backend
npm install @prisma/client @nestjs/config dotenv
npm install -D prisma
```

- [ ] **Step 2: Criar `backend/.env`**

```
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/agentdb
JWT_SECRET=dev-secret-troque-em-producao
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
PORT=3333
```

> Nota: aqui o host é `localhost` (não `db`) porque este `.env` é lido pela Prisma CLI e pelo `npm run start:dev` rodando direto no host, fora do container — o Postgres do Docker Compose expõe a porta 5432 para `localhost`. Dentro do container `backend` (Task 9), o `DATABASE_URL` é outro, apontando para o hostname `db` da rede do Compose.

- [ ] **Step 3: Escrever `backend/prisma/schema.prisma`**

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model User {
  id        String    @id @default(uuid())
  email     String    @unique
  password  String
  name      String
  business  Business?
  createdAt DateTime  @default(now())
}

model Business {
  id      String @id @default(uuid())
  name    String
  cnpj    String?
  owner   User   @relation(fields: [ownerId], references: [id])
  ownerId String @unique
}
```

- [ ] **Step 4: Gerar a migration inicial**

Run (dentro de `backend/`, com o Postgres da Task 3 já rodando):
```bash
npx prisma migrate dev --name init
```
Expected: saída `Your database is now in sync with your schema` e uma pasta nova em `backend/prisma/migrations/<timestamp>_init/migration.sql`.

- [ ] **Step 5: Habilitar a extensão pgvector na migration**

Editar o arquivo gerado `backend/prisma/migrations/<timestamp>_init/migration.sql` e adicionar como primeira linha:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

Reaplicar a migration para garantir que a extensão foi criada:
```bash
npx prisma migrate reset --force
```
Expected: saída `The seed command has been executed` ou aviso de que não há seed ainda (sem erro fatal) — a extensão `vector` deve existir no banco. Verificar com:
```bash
docker compose exec db psql -U postgres -d agentdb -c "\dx"
```
Expected: `vector` aparece na lista de extensões instaladas.

- [ ] **Step 6: Criar `PrismaService`**

`backend/src/prisma/prisma.service.ts`:
```typescript
import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
```

`backend/src/prisma/prisma.module.ts`:
```typescript
import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

- [ ] **Step 7: Carregar variáveis de ambiente antes de qualquer import de módulo**

Conteúdo completo de `backend/src/main.ts`:
```typescript
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  await app.listen(process.env.PORT ?? 3333);
}
bootstrap();
```

> Nota: `import 'dotenv/config'` precisa ser a **primeira** linha do arquivo. Os `imports` de módulos (incluindo `AppModule` → `AuthModule`, adicionado na Task 6) são resolvidos antes do corpo de `main.ts` rodar, então qualquer módulo que leia `process.env` no momento da decoração (ex.: `JwtModule.register(...)`) só vê as variáveis corretas se o `.env` já tiver sido carregado por este import, antes de tudo o mais.

- [ ] **Step 8: Registrar `ConfigModule` e `PrismaModule` no `AppModule`**

Conteúdo completo de `backend/src/app.module.ts`:
```typescript
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

- [ ] **Step 9: Verificar que o app ainda sobe**

Run:
```bash
npm run start:dev
```
Expected: `Nest application successfully started`, sem erros de conexão com o Prisma. Encerrar com `Ctrl+C`.

- [ ] **Step 10: Commit**

```bash
cd /home/vita1/empreendAI
git add backend/prisma backend/src/prisma backend/src/main.ts backend/src/app.module.ts backend/package.json backend/package-lock.json
git commit -m "feat: adiciona schema Prisma núcleo, PrismaService e migration inicial"
```

---

### Task 5: DTOs de Auth e `AuthService` (TDD)

**Files:**
- Create: `backend/src/auth/dto/register.dto.ts`
- Create: `backend/src/auth/dto/login.dto.ts`
- Create: `backend/src/auth/auth.service.ts`
- Create: `backend/src/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (Task 4) — modelos `User`/`Business`.
- Produces: `AuthService` com os métodos `register(dto: RegisterDto): Promise<SafeUser>`, `login(dto: LoginDto): Promise<AuthTokens>`, `getSafeUserById(userId: string): Promise<SafeUser>`. Tipos `SafeUser { id, email, name, business: { id, name } }` e `AuthTokens { accessToken, refreshToken }` são usados pela Task 6 (`AuthController`).

- [ ] **Step 1: Instalar dependências**

Run (dentro de `backend/`):
```bash
npm install class-validator class-transformer bcryptjs @nestjs/jwt
npm install -D @types/bcryptjs
```

- [ ] **Step 2: Escrever o teste falho de `AuthService`**

`backend/src/auth/auth.service.spec.ts`:
```typescript
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';

describe('AuthService', () => {
  let authService: AuthService;
  let prisma: { user: { findUnique: jest.Mock; create: jest.Mock } };
  let jwtService: JwtService;

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: new JwtService({ secret: 'test-secret' }) },
      ],
    }).compile();

    authService = moduleRef.get(AuthService);
    jwtService = moduleRef.get(JwtService);
  });

  describe('register', () => {
    it('cria um usuário com senha hasheada quando o e-mail não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });

      const result = await authService.register({
        email: 'demo@empreendai.com',
        password: 'senha12345',
        name: 'Demo',
        businessName: 'Loja da Demo',
      });

      expect(result).toEqual({
        id: 'user-1',
        email: 'demo@empreendai.com',
        name: 'Demo',
        business: { id: 'biz-1', name: 'Loja da Demo' },
      });
      const createArgs = prisma.user.create.mock.calls[0][0];
      expect(createArgs.data.password).not.toBe('senha12345');
    });

    it('lança ConflictException quando o e-mail já existe', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });

      await expect(
        authService.register({
          email: 'demo@empreendai.com',
          password: 'senha12345',
          name: 'Demo',
          businessName: 'Loja da Demo',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('retorna tokens quando as credenciais são válidas', async () => {
      const hashedPassword = await bcrypt.hash('senha12345', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        password: hashedPassword,
      });

      const tokens = await authService.login({
        email: 'demo@empreendai.com',
        password: 'senha12345',
      });

      expect(tokens.accessToken).toEqual(expect.any(String));
      expect(tokens.refreshToken).toEqual(expect.any(String));
      const decoded = jwtService.decode(tokens.accessToken) as { sub: string; email: string };
      expect(decoded.sub).toBe('user-1');
    });

    it('lança UnauthorizedException quando o usuário não existe', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'ninguem@empreendai.com', password: 'x' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('lança UnauthorizedException quando a senha está errada', async () => {
      const hashedPassword = await bcrypt.hash('senha-correta', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'demo@empreendai.com',
        password: hashedPassword,
      });

      await expect(
        authService.login({ email: 'demo@empreendai.com', password: 'senha-errada' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
```

- [ ] **Step 3: Rodar o teste e confirmar que falha**

Run:
```bash
npm run test -- auth.service.spec.ts
```
Expected: FAIL — `Cannot find module './auth.service'` (o arquivo ainda não existe).

- [ ] **Step 4: Criar os DTOs**

`backend/src/auth/dto/register.dto.ts`:
```typescript
import { IsEmail, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  @MinLength(1)
  name: string;

  @IsString()
  @MinLength(1)
  businessName: string;
}
```

`backend/src/auth/dto/login.dto.ts`:
```typescript
import { IsEmail, IsString } from 'class-validator';

export class LoginDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
```

- [ ] **Step 5: Implementar `AuthService`**

`backend/src/auth/auth.service.ts`:
```typescript
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const SALT_ROUNDS = 10;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface SafeUser {
  id: string;
  email: string;
  name: string;
  business: {
    id: string;
    name: string;
  };
}

interface UserWithBusiness {
  id: string;
  email: string;
  name: string;
  business: { id: string; name: string } | null;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<SafeUser> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException('E-mail já cadastrado');
    }

    const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        password: hashedPassword,
        name: dto.name,
        business: {
          create: { name: dto.businessName },
        },
      },
      include: { business: true },
    });

    return this.toSafeUser(user);
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.password);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    return this.buildTokens(user.id, user.email);
  }

  async getSafeUserById(userId: string): Promise<SafeUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { business: true },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }
    return this.toSafeUser(user);
  }

  private buildTokens(userId: string, email: string): AuthTokens {
    const payload = { sub: userId, email };
    return {
      accessToken: this.jwtService.sign(payload, {
        expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
      }),
      refreshToken: this.jwtService.sign(payload, {
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
      }),
    };
  }

  private toSafeUser(user: UserWithBusiness): SafeUser {
    if (!user.business) {
      throw new UnauthorizedException('Usuário sem negócio associado');
    }
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      business: { id: user.business.id, name: user.business.name },
    };
  }
}
```

- [ ] **Step 6: Rodar o teste e confirmar que passa**

Run:
```bash
npm run test -- auth.service.spec.ts
```
Expected: PASS — 5 testes (`register` × 2, `login` × 3).

- [ ] **Step 7: Commit**

```bash
cd /home/vita1/empreendAI
git add backend/src/auth backend/package.json backend/package-lock.json
git commit -m "feat: adiciona AuthService (register/login) com testes unitários"
```

---

### Task 6: JWT strategy, guard, controller e módulo de Auth

**Files:**
- Create: `backend/src/auth/strategies/jwt.strategy.ts`
- Create: `backend/src/auth/guards/jwt-auth.guard.ts`
- Create: `backend/src/auth/auth.controller.ts`
- Create: `backend/src/auth/auth.module.ts`
- Modify: `backend/src/app.module.ts` (importar `AuthModule`)
- Modify: `backend/src/main.ts` (adicionar `ValidationPipe` global)

**Interfaces:**
- Consumes: `AuthService`, `SafeUser`, `AuthTokens` (Task 5).
- Produces: rotas HTTP `POST /auth/register`, `POST /auth/login`, `GET /auth/me` (protegida por `JwtAuthGuard`) — usadas pelo teste e2e da Task 8 e pela verificação final da Task 9.

- [ ] **Step 1: Instalar dependências**

Run (dentro de `backend/`):
```bash
npm install @nestjs/passport passport passport-jwt
npm install -D @types/passport-jwt
```

- [ ] **Step 2: Criar a estratégia JWT**

`backend/src/auth/strategies/jwt.strategy.ts`:
```typescript
import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

export interface JwtPayload {
  sub: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor() {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? 'dev-secret',
    });
  }

  validate(payload: JwtPayload): JwtPayload {
    return payload;
  }
}
```

- [ ] **Step 3: Criar o guard**

`backend/src/auth/guards/jwt-auth.guard.ts`:
```typescript
import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
```

- [ ] **Step 4: Criar o controller**

`backend/src/auth/auth.controller.ts`:
```typescript
import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { JwtPayload } from './strategies/jwt.strategy';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@Req() req: Request) {
    const payload = req.user as JwtPayload;
    return this.authService.getSafeUserById(payload.sub);
  }
}
```

- [ ] **Step 5: Criar o módulo de Auth**

`backend/src/auth/auth.module.ts`:
```typescript
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    PassportModule,
    JwtModule.register({
      secret: process.env.JWT_SECRET ?? 'dev-secret',
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? '15m' },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy],
})
export class AuthModule {}
```

- [ ] **Step 6: Registrar `AuthModule` no `AppModule`**

Conteúdo completo de `backend/src/app.module.ts`:
```typescript
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true }), PrismaModule, AuthModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
```

- [ ] **Step 7: Adicionar `ValidationPipe` global**

Conteúdo completo de `backend/src/main.ts`:
```typescript
import 'dotenv/config';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3333);
}
bootstrap();
```

- [ ] **Step 8: Smoke test manual do fluxo completo**

Run (dentro de `backend/`, com o Postgres da Task 3 rodando):
```bash
npm run start:dev &
sleep 5

curl -s -X POST http://localhost:3333/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"smoke@empreendai.com","password":"senha12345","name":"Smoke Test","businessName":"Negócio Smoke"}'

TOKEN=$(curl -s -X POST http://localhost:3333/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"smoke@empreendai.com","password":"senha12345"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).accessToken' 2>/dev/null || true)

curl -s http://localhost:3333/auth/me -H "Authorization: Bearer $TOKEN"

kill %1
```
Expected: o `register` retorna um JSON com `email: "smoke@empreendai.com"` e `business.name: "Negócio Smoke"` (sem campo `password`); o `me` final retorna o mesmo shape usando o token do login.

- [ ] **Step 9: Commit**

```bash
cd /home/vita1/empreendAI
git add backend/src/auth backend/src/app.module.ts backend/src/main.ts backend/package.json backend/package-lock.json
git commit -m "feat: adiciona rotas de auth (register/login/me) com guard JWT"
```

---

### Task 7: Seed do banco

**Files:**
- Create: `backend/prisma/seed.ts`
- Modify: `backend/package.json` (adicionar bloco `"prisma": { "seed": ... }` e script `"seed"`)

**Interfaces:**
- Consumes: `PrismaClient` (gerado pelo schema da Task 4).
- Produces: usuário demo (`demo@empreendai.com` / `demo123456`) no banco, usado na verificação final da Task 9.

- [ ] **Step 1: Instalar `ts-node`**

Run (dentro de `backend/`):
```bash
npm install -D ts-node
```

- [ ] **Step 2: Escrever o script de seed**

`backend/prisma/seed.ts`:
```typescript
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const email = 'demo@empreendai.com';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log('Usuário demo já existe, pulando seed.');
    return;
  }

  const hashedPassword = await bcrypt.hash('demo123456', 10);

  await prisma.user.create({
    data: {
      email,
      password: hashedPassword,
      name: 'Usuário Demo',
      business: {
        create: { name: 'Loja da Demo' },
      },
    },
  });

  console.log(`Usuário demo criado: ${email} / demo123456`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
```

- [ ] **Step 3: Registrar o comando de seed no `backend/package.json`**

Adicionar (mesclando com o conteúdo já existente do arquivo gerado na Task 1):
```json
{
  "scripts": {
    "seed": "prisma db seed"
  },
  "prisma": {
    "seed": "ts-node prisma/seed.ts"
  }
}
```

- [ ] **Step 4: Rodar o seed e verificar**

Run:
```bash
npm run seed
```
Expected: `Usuário demo criado: demo@empreendai.com / demo123456`. Rodar de novo:
```bash
npm run seed
```
Expected (idempotência): `Usuário demo já existe, pulando seed.`

- [ ] **Step 5: Commit**

```bash
cd /home/vita1/empreendAI
git add backend/prisma/seed.ts backend/package.json backend/package-lock.json
git commit -m "feat: adiciona seed do usuário demo"
```

---

### Task 8: Teste e2e do fluxo de Auth

**Files:**
- Create: `backend/test/integration/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: `AppModule` (Task 6), `PrismaService` (Task 4).
- Produces: nenhuma (teste terminal desta funcionalidade).

- [ ] **Step 1: Escrever o teste e2e**

`backend/test/integration/auth.e2e-spec.ts`:
```typescript
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.business.deleteMany({ where: { name: 'Negócio E2E' } });
    await prisma.user.deleteMany({ where: { email: 'e2e@empreendai.com' } });
    await app.close();
  });

  it('registra, faz login e consulta /auth/me com o token', async () => {
    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: 'e2e@empreendai.com',
        password: 'senha12345',
        name: 'Usuário E2E',
        businessName: 'Negócio E2E',
      })
      .expect(201);

    expect(registerResponse.body.email).toBe('e2e@empreendai.com');
    expect(registerResponse.body.password).toBeUndefined();

    const loginResponse = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'e2e@empreendai.com', password: 'senha12345' })
      .expect(201);

    expect(loginResponse.body.accessToken).toEqual(expect.any(String));

    const meResponse = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${loginResponse.body.accessToken}`)
      .expect(200);

    expect(meResponse.body.email).toBe('e2e@empreendai.com');
    expect(meResponse.body.business.name).toBe('Negócio E2E');
  });

  it('rejeita /auth/me sem token', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });
});
```

- [ ] **Step 2: Rodar o teste e2e**

Run (dentro de `backend/`, com o Postgres da Task 3 rodando):
```bash
npm run test:e2e
```
Expected: PASS — 2 testes (`registra, faz login e consulta /auth/me com o token`, `rejeita /auth/me sem token`).

- [ ] **Step 3: Commit**

```bash
cd /home/vita1/empreendAI
git add backend/test/integration
git commit -m "test: adiciona e2e do fluxo completo de auth"
```

---

### Task 9: Docker Compose completo (backend + frontend) e verificação final

**Files:**
- Create: `backend/Dockerfile`
- Create: `frontend/Dockerfile`
- Modify: `docker-compose.yml` (adicionar serviços `backend` e `frontend`)

**Interfaces:**
- Consumes: tudo das Tasks 1–8.
- Produces: ambiente completo via `docker compose up`, satisfazendo o critério de pronto da spec (seção 1).

- [ ] **Step 1: Criar `backend/Dockerfile`**

```dockerfile
FROM node:20-alpine

RUN apk add --no-cache openssl

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

RUN npx prisma generate

EXPOSE 3333

CMD ["npm", "run", "start:dev"]
```

> Nota: `openssl` é necessário porque os engines binários do Prisma dependem de `libssl` — sem isso, o Prisma Client falha silenciosamente ao conectar dentro de imagens Alpine.

- [ ] **Step 2: Criar `frontend/Dockerfile`**

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 3000

CMD ["npm", "run", "dev"]
```

- [ ] **Step 3: Completar o `docker-compose.yml`**

Conteúdo completo do arquivo (substituindo o da Task 3):
```yaml
services:
  db:
    image: pgvector/pgvector:pg16
    restart: unless-stopped
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    ports:
      - '5432:5432'
    volumes:
      - db-data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U ${POSTGRES_USER}']
      interval: 5s
      timeout: 5s
      retries: 5

  backend:
    build:
      context: ./backend
    restart: unless-stopped
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB}
      JWT_SECRET: ${JWT_SECRET}
      JWT_EXPIRES_IN: ${JWT_EXPIRES_IN}
      JWT_REFRESH_EXPIRES_IN: ${JWT_REFRESH_EXPIRES_IN}
      PORT: 3333
    ports:
      - '3333:3333'
    volumes:
      - ./backend:/app
      - /app/node_modules
    depends_on:
      db:
        condition: service_healthy
    command: npm run start:dev

  frontend:
    build:
      context: ./frontend
    restart: unless-stopped
    environment:
      NEXT_PUBLIC_BACKEND_URL: http://localhost:3333
    ports:
      - '3000:3000'
    volumes:
      - ./frontend:/app
      - /app/node_modules
    depends_on:
      - backend
    command: npm run dev

volumes:
  db-data:
```

- [ ] **Step 4: Subir tudo do zero e migrar**

Run (a partir da raiz do repo):
```bash
docker compose down -v
docker compose up -d --build
docker compose ps
```
Expected: os 3 serviços (`db`, `backend`, `frontend`) com status `running` (`db` também `healthy`).

Run:
```bash
docker compose exec backend npx prisma migrate deploy
docker compose exec backend npm run seed
```
Expected: migrations aplicadas sem erro; `Usuário demo criado: demo@empreendai.com / demo123456`.

- [ ] **Step 5: Verificar o critério de pronto**

Run:
```bash
curl -s -X POST http://localhost:3333/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@empreendai.com","password":"demo123456"}'
```
Expected: JSON com `accessToken` e `refreshToken`.

```bash
curl -s http://localhost:3000 | grep "em construção"
```
Expected: encontra a string (frontend servindo).

- [ ] **Step 6: Verificar lint dos dois workspaces**

Run (a partir da raiz do repo):
```bash
npm run lint --workspace backend
npm run lint --workspace frontend
```
Expected: ambos terminam sem erros (os presets padrão do `nest new` e do `create-next-app --eslint` já vêm configurados).

- [ ] **Step 7: Commit**

```bash
git add backend/Dockerfile frontend/Dockerfile docker-compose.yml
git commit -m "feat: completa Docker Compose com backend e frontend, fecha critério de pronto da Fase 0"
```
