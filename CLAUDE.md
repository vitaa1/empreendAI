# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Visão Geral do Projeto

**empreendAI** — agente de IA para microempreendedores brasileiros (ambulantes, vendedores autônomos, donos de pequenos negócios).
O usuário interage em linguagem natural; o agente compreende, raciocina e executa tarefas financeiras através de tools.

**Objetivo de portfólio:** demonstrar Engenharia de IA em nível profissional para uma vaga de AI Engineer Júnior.
Toda decisão de arquitetura deve ser explicável em uma entrevista técnica.

Isto **não é** um chatbot. É um Agente de IA que executa ações através de tools.

Documento de arquitetura completo: `docs/ARCHITECTURE.md`.
**Linguagem do domínio: `CONTEXT.md`** — o que cada termo do negócio significa e com que nome aparece no código. Consultar antes de nomear qualquer coisa ou de escrever regra de negócio; decisões de domínio ficam em `docs/adr/`.

---

## Filosofia do Projeto

Manter simples, modular e explicável. Este projeto nunca deve virar um ERP.

- Preferir a solução mais simples que ainda siga boas práticas de engenharia
- Evitar abstrações desnecessárias
- Toda funcionalidade deve ser fácil de demonstrar e explicar
- Qualidade próxima de produção, sem over-engineering

---

## Stack

| Camada            | Tecnologia                                  |
| ----------------- | ------------------------------------------- |
| Frontend          | Next.js · TypeScript · Tailwind · Vercel AI SDK (`useChat`) |
| Backend           | Node.js · NestJS · TypeScript               |
| Agente            | LangGraph · LangChain                       |
| Protocolo de Tool | MCP (servidor Node.js/TypeScript)           |
| LLM               | Google Gemini (via interface `LLMProvider`) |
| Banco de Dados    | PostgreSQL + pgvector · Prisma              |
| Infraestrutura    | Docker · Docker Compose                     |

---

## Arquitetura

```
Next.js (useChat) → SSE → NestJS (/api/v1)
    ↓
Grafo multiagente LangGraph (backend/src/agent/graph/)
    ├── node router → classifica o turno em AgentRoute, grava a rota no estado
    └── aresta condicional por rota:
        ├── FINANCE · SALES · ANALYST → subgrafo ReAct (specialist-graph.factory.ts),
        │     cada um com seu subconjunto de tools e seu prompt em prompts/agents/*.md
        └── GENERAL → nó folha: sem tools, sem loop (general.node.ts)
    ↓ tools (LangChain) + cliente MCP
Services (regras de negócio) ──┬── Servidor MCP (consulta_cep · consulta_cnpj)
    ↓ Prisma                   │
PostgreSQL + pgvector ─────────┘
```

**Regra:** a lógica de negócio vive exclusivamente nos **Services** — nunca em prompts, nunca em nodes do agente. As Tools (LangChain) e as tools do MCP são finas: validam entrada, chamam o Service correspondente e retornam saída estruturada.

Não óbvio pelo código isolado:

- O grafo **não é cacheado entre requisições** de propósito — o prompt embute a data corrente, e cachear congelaria essa data (ver comentário em `multi-agent-graph.factory.ts`).
- O catálogo de tools é montado **uma vez** e particionado por rota (`ToolsProvider.buildByRoute()`).
- A rota vive no estado do grafo porque é ela que a aresta condicional lê; o `AgentService` a captura do stream e o `ConversationsService` a persiste em `Message.route`.
- O chat degrada graciosamente **sem o MCP** (compose usa `service_started`, não `service_healthy`).

---

## Princípios de Engenharia de IA

Responsabilidades do LLM: entender a intenção · selecionar a tool · gerar a resposta.

O LLM **nunca** deve calcular métricas, persistir dados, consultar o banco diretamente ou inventar regras de negócio.
A lógica de negócio pertence exclusivamente aos Services, acionados por Tools/MCP.

## Princípios de Arquitetura e Código

- Clean Architecture · SOLID · Repository Pattern · Injeção de Dependência (nativa do NestJS) · Separation of Concerns
- Evitar God Classes, arquivos gigantes e strings mágicas · preferir Enums a strings soltas
- Funções pequenas, responsabilidades isoladas, composição em vez de herança

---

## Estrutura do Projeto

Monorepo com **npm workspaces** (`backend`, `frontend`, `mcp-server`) — `npm ci` na raiz instala os três.

```
backend/src/
  auth · finance · products · customers · sales · simulation · suggestions   # módulos NestJS
  agent/graph/    # router.node · multi-agent/specialist factories · general.node · graph-tap
  agent/tools/    # tools LangChain (finas) + MCP provider
  agent/llm/      # LLMProvider (interface) + GeminiLlmProvider
  agent/conversations/ · agent/eval/
  rag/            # markdown-splitter · embeddings · busca (pgvector)
  prompts/        # system_prompt.md · router_prompt.md · agents/*.md
backend/scripts/            # ingest.ts · eval-routing.ts · routing-golden-set.ts
backend/test/integration/   # Postgres real, uma pasta por módulo (+ support/)
frontend/src/{app,components}/
mcp-server/src/tools/
```

Unitários ficam ao lado do código (`*.spec.ts`), nunca em `test/`.

---

## Comandos

Node 22+ (`.nvmrc`). Rodar **da raiz** — `-w` seleciona o workspace.

**Dois `.env`, não intercambiáveis:** o `.env` da raiz é lido pelo Docker Compose (`DATABASE_URL` → host `db`, que só existe na rede do Docker); `backend/.env` é lido por quem roda no host (→ `localhost:5432`). Rodar e2e, `prisma`, `seed`, `ingest` ou `eval:routing` exige `cp backend/.env.example backend/.env` **e** o Postgres de pé.

```bash
docker compose up -d --build          # sobe tudo (dev); db-setup é one-shot, "exited (0)" é o esperado
docker compose down -v && docker compose up -d --build   # reset — apaga o volume do Postgres

npm ci                                # instala os três workspaces
npm run test     -w backend           # unitários (Jest)
npm run test:e2e -w backend           # e2e (Postgres real, exige backend/.env)
npm run test     -w frontend          # Vitest — não é Jest
npm run test     -w mcp-server        # Jest em modo ESM

npm run test     -w backend -- router.node.spec.ts   # teste único: tudo após -- vai pro runner
npm run test     -w backend -- -t "nome do caso"
npm run test:e2e -w backend -- test/integration/auth

npm run lint -w backend               # eslint --fix   ·   npm run build -w <workspace>
npx prettier --check "backend/**/*.ts"   # como o CI verifica (não há script na raiz)

npm run seed   -w backend
npm run ingest -w backend             # indexa o RAG (gasta cota de embeddings); sem isso, buscarConhecimento volta vazia
npm run eval:routing -w backend       # golden set — exige GEMINI_API_KEY real, ~4min
```

Nenhum teste precisa de `GEMINI_API_KEY` (usam um `LLMProvider` fake). O CI (`.github/workflows/`) roda build dos três workspaces + imagens Docker, prettier/eslint/**commitlint**, e os testes contra `pgvector/pgvector:pg16` com `prisma migrate status` para pegar drift de schema.

---

## Antes de Escrever Qualquer Código

1. Explicar a solução e por que foi escolhida
2. Listar os arquivos que serão criados ou modificados
3. Dividir o trabalho em passos pequenos e revisáveis
4. Só então gerar código — nunca centenas de linhas sem planejamento

Vale a cada implementação, não só no início da feature: antes de cada módulo, service, decorator etc., dizer **como** e **por quê** (a decisão de design por trás), mesmo que em poucas frases. Isso inclui o impacto esperado em desempenho (N+1, índices, idas ao banco, bloqueio do event loop) — mitigado já no desenho da solução (índices, paginação, transação só quando necessário, evitar query dentro de loop, cache quando fizer sentido), não como retrabalho depois do gargalo aparecer.

---

## Regras de Runtime

**API:** convenções REST · prefixo global `/api/v1` (exceto `/`, usada como health check) · DTOs validados (`class-validator`/Zod) · códigos HTTP corretos · nunca expor os models do Prisma diretamente · respostas de erro padronizadas · validar toda entrada.

**Logs:** apenas logging estruturado — nunca `console.log()` solto em produção. Registrar: execução do agente, tool selecionada, resultado da tool, latência do LLM, erros.

**Erros:** sempre logar exceções · retornar mensagens úteis · esconder stack traces internos do cliente · usar classes de exceção customizadas (filtro de exceção global do NestJS).

**Segurança:** validar toda entrada do usuário (valores, datas, categorias, tipos) · nunca hardcodar segredos · sempre usar variáveis de ambiente · toda query filtrada por `businessId` (isolamento multi-tenant).

**Performance:** async em toda parte relevante · evitar queries desnecessárias ao banco · reutilizar clientes (LLM, Prisma) · nunca bloquear o event loop.

---

## Fluxo de Git

Nunca commitar direto na `main`.

```bash
git checkout -b feat/nome-da-feature     # fix/ · refactor/ · chore/ · docs/
```

Commits pequenos, atômicos e no padrão Conventional Commits (prefixo em inglês, descrição em português) — o `commitlint` valida isso no CI:

```
feat: implementa tool registrarVenda no agente
fix: corrige valores negativos em calcularIndicadores
```

---

## Testes — TDD

**Red → Green → Refactor.** Escrever o teste antes da implementação (comandos acima).

- **Unitários:** sem banco, sem rede — mockar repositórios/services (`*.spec.ts`, ao lado do código)
- **Integração:** PostgreSQL real, banco de teste isolado (`test/integration`)

Toda tool (LangChain e MCP) deve ter teste unitário. Todo repositório/service deve ter teste de integração.

---

## Decisões Não Negociáveis

- Backend: **NestJS** · TypeScript · Prisma
- Agente: **LangGraph** + **LangChain** · protocolo de tool via **MCP** (servidor Node.js)
- Frontend: **Next.js** · Vercel AI SDK
- Banco de dados: **PostgreSQL + pgvector** · Docker obrigatório
- Código: identificadores (variáveis, funções, tabelas) em **inglês**; documentação, comentários, commits e prompts em **português-BR**. A **tool é a costura** entre os dois: seu nome, sua description e os campos do seu schema são superfície de prompt — o LLM os lê para decidir o que chamar — e portanto vão em **português** (`registrarVenda`, `formaPagamento`). Ela traduz para inglês ao chamar o Service, que nunca vê a língua do usuário. Ver `CONTEXT.md` para o par de cada termo.
- Lógica de negócio: **apenas nos Services** — nunca em prompts, nunca em nodes do agente

---

## Variáveis de Ambiente

Lista completa e comentada em `.env.example` (Docker) e `backend/.env.example` (host) — não duplicar aqui. O que não é óbvio:

- `JWT_SECRET` e `JWT_REFRESH_SECRET` precisam ser **diferentes** — o backend se recusa a subir se forem iguais
- `GEMINI_MODEL` (chat) é distinto de `GEMINI_EMBEDDING_MODEL` (RAG)
- `NEXT_PUBLIC_API_URL` é inlined em build time pelo Next.js
- `HOST_UID`/`HOST_GID` evitam arquivos com dono `root` nos bind mounts (não `UID`, que é readonly no bash)

---

## Marcos de Desenvolvimento

Fases 0–5 (fundação → CRUD → agente MVP → RAG+MCP → multiagente → robustez) **todas entregues**; detalhe em `docs/ARCHITECTURE.md` §14. Conferir o código antes de "implementar" algo dessas fases — provavelmente já existe.
