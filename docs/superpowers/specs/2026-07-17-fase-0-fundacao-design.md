# Fase 0 — Fundação: Design

> Spec da primeira fase de desenvolvimento do empreendAI, conforme os marcos definidos em `CLAUDE.md` e `docs/ARCHITECTURE.md`.

## 1. Objetivo

Ter um esqueleto que sobe de ponta a ponta: `docker compose up` levanta Postgres + backend + frontend, e um fluxo de login autenticado funciona contra dados reais do banco.

**Critério de pronto:**

```bash
docker compose up -d
cd backend && npx prisma migrate dev && npm run seed
# POST /auth/login com o usuário do seed retorna um accessToken válido
# GET /auth/me com esse token retorna o usuário + negócio autenticado
```

## 2. Fora de escopo (adiado para fases seguintes)

- `mcp-server/` — só é criado na Fase 3, quando houver tools MCP reais.
- Módulos de domínio (`finance/`, `products/`, `customers/`, `sales/`) e seus modelos Prisma (`Product`, `Customer`, `Sale`, `Expense`, `Revenue`) — entram na Fase 1, junto com os endpoints que os consomem. Não criar tabelas sem consumidor.
- `agent/`, `rag/` — Fases 2 e 3.
- Telas reais no frontend (dashboard, chat) — o frontend da Fase 0 é só a casca gerada pelo `create-next-app`, sem UI de produto.
- Husky / hooks de pre-commit — fica para a Fase 5 (Robustez), junto com o resto do endurecimento do projeto.
- CI (GitHub Actions ou similar) — não faz parte desta fase.

## 3. Estrutura de pastas e monorepo

```
empreendai/
├── package.json          # raiz — "workspaces": ["backend", "frontend"]
├── .prettierrc
├── docker-compose.yml
├── backend/               # gerado via `nest new`
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src/
│   │   ├── auth/          # register, login, guard, DTOs
│   │   ├── app.module.ts
│   │   └── main.ts
│   └── test/
│       ├── unit/
│       └── integration/
├── frontend/               # gerado via `create-next-app`
│   └── src/app/
├── docs/
│   ├── ARCHITECTURE.md
│   └── superpowers/
├── .env.example
└── CLAUDE.md
```

Gerenciador de pacotes: **npm** (workspaces nativos, sem Turborepo/Nx/pnpm). Decisão explícita: Bun foi considerado e descartado — risco de atrito com Prisma/NestJS e incompatibilidade com o padrão de testes (`npm run test` / Jest) já travado no `CLAUDE.md`, sem ganho relevante para um monorepo deste tamanho.

## 4. Scaffolding

Gerar o esqueleto com os CLIs oficiais em vez de escrever a configuração à mão:

- `npx @nestjs/cli new backend` (TypeScript, sem Yarn).
- `npx create-next-app@latest frontend` (App Router, TypeScript, Tailwind, sem `src/` fora do padrão que o CLI já sugere).

Depois de gerados, remover os arquivos de exemplo que os CLIs criam (`app.controller.spec.ts` de exemplo do Nest, página inicial de exemplo do Next) e adicionar o `package.json` raiz com `"workspaces": ["backend", "frontend"]`.

## 5. Backend (NestJS) e Auth JWT

Único módulo de domínio nesta fase: `auth/`.

- `POST /auth/register` — recebe `RegisterDto` (`class-validator`), cria `User` (senha com hash bcrypt) + `Business` associado, retorna dados básicos do usuário (sem senha).
- `POST /auth/login` — recebe `LoginDto`, valida credenciais, retorna `{ accessToken, refreshToken }`.
- `JwtAuthGuard` — protege rotas; extrai `userId`/`businessId` do payload do token e injeta em `request.user`.
- `GET /auth/me` — protegido pelo guard; lê `User` + `Business` do Postgres via Prisma e retorna. Este é o "endpoint REST vivo" que prova o caminho completo (HTTP → Guard → Service → Prisma → Postgres → resposta).
- Regras de runtime já definidas no `CLAUDE.md` valem aqui: DTOs validados, nunca expor o model do Prisma diretamente (usar um shape de resposta próprio), filtro de exceção global, sem `console.log` solto.

## 6. Banco de dados (Prisma)

Schema núcleo mínimo — só o que a Fase 0 usa:

```prisma
model User {
  id        String   @id @default(uuid())
  email     String   @unique
  password  String
  name      String
  business  Business?
  createdAt DateTime @default(now())
}

model Business {
  id      String @id @default(uuid())
  name    String
  cnpj    String?
  owner   User   @relation(fields: [ownerId], references: [id])
  ownerId String @unique
}
```

- Uma migration inicial: `npx prisma migrate dev --name init`.
- `prisma/seed.ts`: cria um usuário de demonstração (`demo@empreendai.com` / senha conhecida, hasheada) com um `Business` associado, para permitir testar login imediatamente após subir o ambiente.
- Extensão `pgvector` habilitada na imagem do Postgres desde já (mesmo sem uso ainda), para não precisar trocar de imagem na Fase 3.

## 7. Frontend (Next.js)

Só a casca gerada pelo `create-next-app`, sem telas de produto. Objetivo único desta fase: provar que o container sobe e serve a aplicação. Integração com o backend (login, chat) começa na Fase 1/2.

## 8. Docker Compose

Três serviços na raiz do repo:

| Serviço    | Imagem/Build                          | Notas                                                              |
| ---------- | -------------------------------------- | ------------------------------------------------------------------ |
| `db`       | `pgvector/pgvector:pg16`               | Volume nomeado, variáveis via `.env`                                |
| `backend`  | build de `backend/Dockerfile`          | Bind mount do código + `npm run start:dev` (hot reload); depende de `db` |
| `frontend` | build de `frontend/Dockerfile`         | Bind mount do código + `next dev`                                   |

Bind mount + comando `dev` em vez de rebuild de imagem a cada mudança — dá hot reload real durante o desenvolvimento, mantendo containers reais (mais fiel a produção do que rodar tudo local sem Docker).

## 9. Qualidade de código

- ESLint + Prettier configurados por workspace: backend usa o preset que o `nest new` já traz, frontend usa o do `create-next-app`; um `.prettierrc` na raiz unifica formatação (aspas, ponto e vírgula, etc.) entre os dois.
- Sem Husky/pre-commit nesta fase (adiado para a Fase 5).

## 10. Testes

Seguindo a convenção já definida no `CLAUDE.md` (`*.spec.ts` ao lado do código para unitários, `test/integration` para integração):

- **Unitário:** `AuthService` (register e login), mockando o `PrismaService` — sem banco real.
- **E2E:** fluxo `POST /auth/register` → `POST /auth/login` → `GET /auth/me` com o token retornado, contra um banco de teste real via Docker.

## 11. Ordem de implementação sugerida

1. `package.json` raiz + workspaces + `.gitignore`/`.env.example` já ajustados (feito nesta sessão).
2. Scaffolding do backend (`nest new`) e limpeza dos arquivos de exemplo.
3. Scaffolding do frontend (`create-next-app`) e limpeza dos arquivos de exemplo.
4. `schema.prisma` + migration + seed.
5. Módulo `auth/` (DTOs, service, controller, guard) com testes unitários.
6. `docker-compose.yml` + Dockerfiles de backend/frontend.
7. Teste e2e do fluxo de auth.
8. ESLint + Prettier na raiz.
9. Verificação final: `docker compose up` do zero até o critério de pronto da seção 1.
