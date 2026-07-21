# CLAUDE.md

## Visão Geral do Projeto

**empreendAI** — agente de IA para microempreendedores brasileiros (ambulantes, vendedores autônomos, donos de pequenos negócios).
O usuário interage em linguagem natural; o agente compreende, raciocina e executa tarefas financeiras através de tools.

**Objetivo de portfólio:** demonstrar Engenharia de IA em nível profissional para uma vaga de AI Engineer Júnior.
Toda decisão de arquitetura deve ser explicável em uma entrevista técnica.

Isto **não é** um chatbot. É um Agente de IA que executa ações através de tools.

Documento de arquitetura completo: `docs/ARCHITECTURE.md`.

---

## Filosofia do Projeto

Manter simples, modular e explicável. Este projeto nunca deve virar um ERP.

- Preferir a solução mais simples que ainda siga boas práticas de engenharia
- Evitar abstrações desnecessárias
- Toda funcionalidade deve ser fácil de demonstrar e explicar
- Qualidade próxima de produção, sem over-engineering

---

## Stack

| Camada            | Tecnologia                                            |
| ----------------- | ----------------------------------------------------- |
| Frontend          | Next.js · TypeScript · Tailwind CSS                   |
| Streaming         | Vercel AI SDK (`useChat`)                             |
| Backend           | Node.js · NestJS · TypeScript                         |
| Agente            | LangGraph · LangChain                                 |
| Protocolo de Tool | MCP (servidor Node.js/TypeScript)                     |
| LLM               | Google Gemini (via interface `LLMProvider`)           |
| Banco de Dados    | PostgreSQL + pgvector · Prisma                        |
| Infraestrutura    | Docker · Docker Compose                               |

---

## Arquitetura

```
Next.js (useChat)
    ↓ streaming (SSE)
NestJS (REST API)
    ↓
Agente LangGraph (padrão ReAct — MVP com 2 nós)
    ├── node: agent  → entende intenção, decide a tool, gera resposta
    └── node: tools  → executa a tool escolhida (loop até concluir)
    (Fase 4: router → agentes Financeiro / Comercial / Analista)
    ↓ tools (LangChain) + cliente MCP
Services (regras de negócio) ──┬── Servidor MCP
    ↓                          │      ├── consultar_postgres
Prisma                         │      ├── calculadora_financeira
    ↓                          │      └── consulta_cep / consulta_cnpj
PostgreSQL + pgvector ─────────┘
```

**Regra:** a lógica de negócio vive exclusivamente nos **Services** — nunca em prompts, nunca em nodes do agente. As Tools (LangChain) e as tools do MCP são finas: validam entrada, chamam o Service correspondente e retornam saída estruturada.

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

```
/
├── backend/
│   ├── src/
│   │   ├── auth/          # JWT, guards
│   │   ├── finance/        # receitas, despesas, indicadores
│   │   ├── products/       # produtos, estoque
│   │   ├── customers/      # clientes
│   │   ├── sales/          # vendas
│   │   ├── agent/          # grafo LangGraph, nodes, estado
│   │   │   └── tools/       # tools LangChain (chamam os Services)
│   │   ├── rag/             # ingestão e tool de busca (pgvector)
│   │   └── prompts/         # system_prompt.md, router_prompt.md, etc.
│   ├── prisma/
│   │   └── schema.prisma
│   └── test/
│       └── integration/     # banco de teste dedicado via Docker; uma pasta por módulo (auth/, products/, ...)
│                              # (unitários ficam ao lado do código, *.spec.ts)
├── frontend/
│   └── src/
│       ├── app/              # páginas do Next.js App Router
│       └── components/       # componentes do Chat e das demais páginas
├── mcp-server/
│   └── src/tools/             # tools MCP standalone
├── docker-compose.yml
├── docs/
│   └── ARCHITECTURE.md
├── .env.example
└── CLAUDE.md
```

---

## Antes de Escrever Qualquer Código

1. Explicar a solução e por que foi escolhida
2. Listar os arquivos que serão criados ou modificados
3. Dividir o trabalho em passos pequenos e revisáveis
4. Só então gerar código — nunca centenas de linhas sem planejamento

Isso vale a cada implementação, não só uma vez no início da feature: antes de cada módulo, service, decorator etc., dizer **como** vai ser feito e **por quê** (a decisão de design por trás), mesmo que em poucas frases. Essa explicação inclui o impacto esperado em desempenho (queries N+1, índices necessários, número de idas ao banco, bloqueio do event loop) — não só justificar depois se algo for lento. Quando o desempenho for uma preocupação real, mitigar com boas práticas de arquitetura e system design já no desenho da solução (índices, paginação, transação só quando necessário, evitar query dentro de loop, cache quando fizer sentido) — não como retrabalho depois de identificado um gargalo.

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
git checkout -b feat/nome-da-feature
git checkout -b fix/nome-do-bug
git checkout -b refactor/nome-do-modulo
git checkout -b chore/nome-da-tarefa
```

Commits pequenos, atômicos e no padrão Conventional Commits (prefixo em inglês, descrição em português):

```
feat: implementa tool registrarVenda no agente
fix: corrige valores negativos em calcularIndicadores
```

---

## Testes — TDD

**Red → Green → Refactor.** Escrever o teste antes da implementação.

```bash
cd backend && npm run test        # unitários (Jest)
cd backend && npm run test:e2e    # integração/e2e
```

- **Unitários:** sem banco, sem rede — mockar repositórios/services (`*.spec.ts`, ao lado do código)
- **Integração:** container PostgreSQL real, banco de teste isolado (`test/integration`)

Toda tool (LangChain e MCP) deve ter teste unitário. Todo repositório/service deve ter teste de integração.

---

## Decisões Não Negociáveis

Estas decisões não devem mudar:

- Backend: **NestJS** · TypeScript · Prisma
- Agente: **LangGraph** + **LangChain** · protocolo de tool via **MCP** (servidor Node.js)
- Frontend: **Next.js** · Vercel AI SDK
- Banco de dados: **PostgreSQL + pgvector** · Docker obrigatório
- Código: identificadores (variáveis, funções, tabelas) em **inglês**, por convenção técnica; documentação, comentários, commits e prompts em **português-BR**
- Lógica de negócio: **apenas nos Services** — nunca em prompts, nunca em nodes do agente

---

## Variáveis de Ambiente

```
GEMINI_API_KEY=
DATABASE_URL=postgresql://user:password@db:5432/agentdb
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=agentdb
MCP_SERVER_URL=http://mcp-server:8001
BACKEND_URL=http://localhost:3333
FRONTEND_URL=http://localhost:3000
JWT_SECRET=
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
```

---

## Marcos de Desenvolvimento

Alinhados às fases descritas em `docs/ARCHITECTURE.md`:

**Fase 0** · Fundação — Docker Compose, schema Prisma núcleo, migrations, seed, auth JWT
**Fase 1** · CRUD + Dashboard — services e REST de produtos/clientes/vendas/financeiro
**Fase 2** · Agente MVP — grafo LangGraph, tools sobre os Services, chat com streaming
**Fase 3** · RAG + MCP — pgvector, ingestão, servidor MCP, sugestões proativas
**Fase 4** · Multiagente — router + agentes Financeiro/Comercial/Analista, diferenciais avançados
**Fase 5** · Robustez — testes, observabilidade, rate limit, README profissional
