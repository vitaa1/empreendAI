# empreendAI — Arquitetura & Plano

> Agente de Gestão Inteligente para Microempreendedores
> Documento de arquitetura e plano de implementação (MVP-first)

---

## 0. Filosofia: comece simples

O escopo original é enorme (3 LLMs, ChromaDB + pgvector, 4 agentes, MCP com 8 ferramentas, testes de tudo). Tentar construir tudo de uma vez é o caminho mais rápido para nunca terminar.

Este documento propõe um **MVP funcional de ponta a ponta primeiro**, e depois camadas de sofisticação. A regra em cada decisão foi: _qual a opção que entrega o mesmo valor com menos peças móveis?_

**Simplificações-chave adotadas:**

| Escopo original          | Decisão MVP                                                 | Por quê                                                                                             |
| ------------------------ | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| OpenAI + Claude + Gemini | **1 provedor** (OpenAI ou Claude), atrás de uma interface   | 3 provedores = 3x config, 3x bugs, 0 valor extra no MVP. A abstração deixa trocar depois.           |
| ChromaDB **ou** pgvector | **pgvector**                                                | Já temos Postgres. Um banco a menos para subir, versionar e conteinerizar.                          |
| 4 agentes desde o dia 1  | **1 agente com tools** → evoluir para router + agentes      | Um agente + bom tool-calling já responde 90% das perguntas. Multiagente vem quando fizer diferença. |
| MCP com 8 ferramentas    | **MCP com 2–3** (Postgres read-only, calculadora, CEP/CNPJ) | Prova o conceito de MCP sem virar um segundo backend.                                               |
| Testar tudo              | **Testar as tools e o fluxo do agente**                     | É onde bugs quebram respostas. UI e CRUD são testados por último.                                   |

Nada disso descarta o escopo grande — só define a **ordem**. As seções abaixo já deixam os pontos de extensão marcados como `[Fase N]`.

---

## 1. Visão geral

empreendAI é um assistente que o microempreendedor conversa em linguagem natural para **gerir o negócio**: registrar vendas e despesas, consultar caixa, ver indicadores, receber alertas. O diferencial não é o chat — é que **o agente consulta dados reais antes de responder** e **executa ações** (registrar venda, cadastrar produto) via ferramentas.

Regra de ouro do produto: **nunca inventar números.** Se o dado não veio de uma tool/consulta, o agente diz que não sabe.

---

## 2. Arquitetura em camadas

```
┌─────────────────────────────────────────────┐
│  FRONTEND (Next.js + Vercel AI SDK)          │
│  Dashboard · CRUDs · Chat (streaming)        │
└───────────────┬─────────────────────────────┘
                │ HTTP / SSE
┌───────────────▼─────────────────────────────┐
│  BACKEND (NestJS)                            │
│  ┌─────────────┐   ┌──────────────────────┐  │
│  │ REST API    │   │ Camada de Agente     │  │
│  │ (CRUD,      │   │ (LangGraph)          │  │
│  │  auth, etc) │   │  router → agente     │  │
│  └──────┬──────┘   └─────────┬────────────┘  │
│         │                    │               │
│         │             ┌──────▼──────┐        │
│         │             │  TOOLS      │        │
│         │             │  (LangChain)│        │
│         │             └──┬───────┬──┘        │
│         │                │       │           │
│  ┌──────▼────────────────▼───┐   │           │
│  │  SERVICES (regras de       │   │ MCP       │
│  │  negócio, Prisma)          │   │ client    │
│  └──────┬─────────────────────┘   │           │
└─────────┼──────────────┬──────────┼───────────┘
          │              │          │
   ┌──────▼──────┐  ┌────▼────┐  ┌──▼──────────┐
   │ PostgreSQL  │  │  LLM    │  │ MCP Server  │
   │ + pgvector  │  │ (1 API) │  │ (Postgres,  │
   │ (dados+RAG) │  └─────────┘  │ CEP, calc)  │
   └─────────────┘               └──────┬──────┘
                                        │
                                 ┌──────▼──────┐
                                 │ APIs ext.   │
                                 │ (BrasilAPI) │
                                 └─────────────┘
```

**Princípio de desacoplamento:** as _Tools_ nunca acessam o Prisma direto — elas chamam os _Services_. Assim a mesma regra de negócio serve o REST e o agente, sem duplicação. O agente é "só mais um cliente" da camada de serviço.

---

## 3. Stack

**Frontend:** Next.js (App Router) · React · TypeScript · TailwindCSS · Vercel AI SDK (`useChat` + streaming).

**Backend:** Node.js · NestJS (módulos: `auth`, `finance`, `products`, `customers`, `sales`, `agent`, `rag`).

**Banco:** PostgreSQL 16 + extensão **pgvector**. ORM **Prisma**.

**IA:** **1 provedor no MVP** (recomendo Claude ou GPT-4.1), atrás de uma interface `LLMProvider`. Orquestração com **LangGraph** + **LangChain** (tools).

**MCP:** servidor Node standalone falando o protocolo MCP.

**Auth:** JWT (access + refresh).

**Infra:** Docker + Docker Compose (postgres, backend, frontend, mcp-server).

**Storage de arquivos:** `[Fase 3]` LocalStack (S3) para upload de NF/extratos. No MVP, disco local.

---

## 4. Modelo de dados (Prisma — simplificado)

Núcleo mínimo para o MVP. Modelos marcados `[Fase N]` entram depois.

```prisma
model User {
  id         String   @id @default(uuid())
  email      String   @unique
  password   String                 // hash bcrypt
  name       String
  business   Business?
  createdAt  DateTime @default(now())
}

model Business {
  id         String   @id @default(uuid())
  name       String
  cnpj       String?
  owner      User     @relation(fields: [ownerId], references: [id])
  ownerId    String   @unique
  products   Product[]
  customers  Customer[]
  sales      Sale[]
  expenses   Expense[]
  revenues   Revenue[]
}

model Product {
  id          String   @id @default(uuid())
  businessId  String
  business    Business @relation(fields: [businessId], references: [id])
  name        String
  category    String?
  price       Decimal
  stock       Int      @default(0)
  supplier    String?
  code        String?
  saleItems   SaleItem[]
}

model Customer {
  id          String   @id @default(uuid())
  businessId  String
  business    Business @relation(fields: [businessId], references: [id])
  name        String
  contact     String?
  notes       String?
  sales       Sale[]
}

model Sale {
  id          String   @id @default(uuid())
  businessId  String
  business    Business @relation(fields: [businessId], references: [id])
  customerId  String?
  customer    Customer? @relation(fields: [customerId], references: [id])
  items       SaleItem[]
  total       Decimal
  paymentType String
  createdAt   DateTime @default(now())
}

model SaleItem {
  id          String   @id @default(uuid())
  saleId      String
  sale        Sale     @relation(fields: [saleId], references: [id])
  productId   String
  product     Product  @relation(fields: [productId], references: [id])
  quantity    Int
  unitPrice   Decimal
}

model Expense {
  id          String   @id @default(uuid())
  businessId  String
  business    Business @relation(fields: [businessId], references: [id])
  description String
  amount      Decimal
  category    String?
  dueDate     DateTime?
  paid        Boolean  @default(false)
  createdAt   DateTime @default(now())
}

model Revenue {
  id          String   @id @default(uuid())
  businessId  String
  business    Business @relation(fields: [businessId], references: [id])
  description String
  amount      Decimal
  createdAt   DateTime @default(now())
}

// ---- IA ----
model Conversation {
  id         String    @id @default(uuid())
  userId     String
  title      String?
  messages   Message[]
  createdAt  DateTime  @default(now())
}

model Message {
  id             String   @id @default(uuid())
  conversationId String
  conversation   Conversation @relation(fields: [conversationId], references: [id])
  role           String   // user | assistant | tool
  content        String
  toolCalls      Json?    // rastro do tool-calling (observabilidade)
  createdAt      DateTime @default(now())
}

// ---- RAG (pgvector) ----
model Document {
  id         String   @id @default(uuid())
  title      String
  source     String   // "guia-mei", "impostos", ...
  chunk      String
  embedding  Unsupported("vector(1536)")   // pgvector
  createdAt  DateTime @default(now())
}
```

`[Fase 2]` `Supplier`, `CashFlow` (pode ser uma _view_/consulta derivada de Revenue+Expense em vez de tabela), `Report`.
Fluxo de caixa e "contas a pagar/receber" **não precisam de tabelas novas** no MVP — derivam de `Revenue`, `Expense` e `Sale`.

---

## 5. O Agente (LangGraph)

### 5.1 MVP: um grafo, um agente, muitas tools

```
Usuário ──► [node: agent] ──► precisa de tool? ──sim──► [node: tools] ──┐
                  ▲                                                     │
                  └─────────────────────────────────────────────────────┘
                          não
                           │
                           ▼
                        Resposta (stream)
```

É o padrão _ReAct_: o LLM decide chamar tools em loop até ter o que precisa, depois responde. LangGraph modela isso como um grafo de 2 nós (`agent` ↔ `tools`) com aresta condicional. O estado carrega `messages`, `businessId` (do JWT) e o rastro de tool-calls.

### 5.2 `[Fase 4]` Multiagente

Quando o prompt de um único agente ficar grande demais, quebrar em:

```
Usuário ──► [router] ──┬──► [agente Financeiro]  (caixa, despesas, receitas, indicadores)
                       ├──► [agente Comercial]   (vendas, clientes, estoque)
                       └──► [agente Analista]    (relatórios, insights)
                                   │
                              cada um com seu subconjunto de tools
                                   ▼
                                Resposta
```

O `router` é um nó que classifica a intenção (LLM barato ou heurística) e direciona. Cada agente é um subgrafo ReAct com só as tools do seu domínio — prompts menores, respostas melhores.

---

## 6. Tools (LangChain)

Contrato de cada tool: **nome · descrição (o LLM lê isto) · schema de parâmetros (Zod) · retorno tipado**. Toda tool delega para um Service — nunca toca o Prisma direto.

Conjunto MVP:

| Tool                   | Parâmetros                     | Retorno                             |
| ---------------------- | ------------------------------ | ----------------------------------- |
| `consultarVendas`      | período, filtros               | lista + total                       |
| `consultarProdutos`    | filtro, estoqueMínimo?         | produtos                            |
| `consultarClientes`    | filtro                         | clientes                            |
| `consultarIndicadores` | mês                            | faturamento, despesa, lucro, margem |
| `registrarVenda`       | itens[], clienteId?, pagamento | venda criada (baixa estoque)        |
| `registrarDespesa`     | descrição, valor, categoria    | despesa                             |
| `registrarReceita`     | descrição, valor               | receita                             |
| `calcularMeta`         | metaFaturamento                | quanto falta / projeção             |

`[Fase 2+]` `cadastrarProduto`, `gerarRelatorio`, `calcularMargem` (pode ser derivado de `consultarIndicadores`).

Exemplo de assinatura (TypeScript / LangChain):

```ts
tool(async ({ mes }, config) => financeService.indicadores(config.businessId, mes), {
  name: 'consultarIndicadores',
  description:
    'Retorna faturamento, despesas, lucro e margem de um mês. Use quando o usuário perguntar sobre desempenho, lucro ou metas.',
  schema: z.object({ mes: z.string().describe('YYYY-MM') }),
});
```

---

## 7. MCP (Model Context Protocol)

Um **servidor MCP separado** expõe ferramentas "de infraestrutura" que fazem sentido serem reutilizáveis fora do app. Implementado na Fase 3 com 2:

- `consulta_cep` / `consulta_cnpj` — via BrasilAPI.

Cortes decididos na Fase 3: `query_postgres` foi **rejeitada** (SQL gerado por LLM fura o isolamento multi-tenant, e allowlist de tabela não impede ler linha de outro negócio) e `calculadora_financeira` foi **cortada** (`calcularMeta` já cobre localmente).

O agente decide chamar tools MCP como qualquer outra tool. A diferença é arquitetural: MCP roda como processo/serviço próprio e é plugável em outros clientes (ex.: Claude Desktop). Isso demonstra o conceito sem inflar o backend.

**Fronteira de confiança (decisão consciente da Fase 3):** o mcp-server **não tem autenticação** — as mitigações são a porta publicada só em loopback no host, a proteção de DNS rebinding com allowlist de hosts e o fato de o servidor só expor consultas públicas (CEP/CNPJ), sem dado de negócio. `MCP_SERVER_URL` é tratada como **confiável por construção** (aponta só para o mcp-server first-party do próprio compose): o catálogo remoto — nomes e descrições de tools — entra no contexto do LLM, então apontar essa env para um servidor de terceiros seria vetor de tool poisoning. O guard de colisão no `ToolsProvider` garante que uma tool remota nunca sombreia uma tool local. **Se a Fase 4 adicionar tools MCP que leem/escrevem dados de negócio, autenticação (shared secret) passa a ser obrigatória antes.**

`[Fase 4+]` cotação (AwesomeAPI), clima, feriados (BrasilAPI), IBGE.

---

## 8. RAG

Base de conhecimento para dúvidas de gestão (não sobre os dados do negócio): Guia do MEI, impostos, fluxo de caixa, marketing, empreendedorismo.

**Pipeline (offline, um script):** carregar docs → chunk (~500 tokens, overlap) → embeddings (mesma API do LLM) → salvar em `Document.embedding` (pgvector).

**Em runtime:** vira uma **tool** `buscarConhecimento(pergunta)` → embedding da pergunta → `ORDER BY embedding <-> $1 LIMIT k` → devolve trechos. O agente responde **só com o conteúdo recuperado** e cita a fonte. Se nada relevante voltar, diz que não encontrou.

Manter RAG como tool (e não como etapa fixa) deixa o agente decidir _quando_ é pergunta de conhecimento vs. pergunta de dados — mais simples e mais inteligente.

---

## 9. APIs externas

Via **BrasilAPI** (agrega várias em uma, sem chave): CEP, CNPJ, feriados, bancos. **AwesomeAPI** para cotação. **IBGE** para localidades. Todas expostas ao agente por tools (diretas ou via MCP). Sempre com timeout + fallback ("não consegui consultar agora").

---

## 10. Segurança

JWT (access curto + refresh). Guard do NestJS injeta `businessId` no contexto — **toda query filtra por `businessId`** (isolamento multi-tenant; o agente nunca vê dados de outro negócio). Validação de input com `class-validator`/Zod. Rate limit (`@nestjs/throttler`) no chat. Sanitização e tratamento de erro centralizado. As tools de escrita (`registrarVenda`) validam permissão antes de executar.

---

## 11. Observabilidade

Cada turno do agente registra: modelo, tokens (in/out), custo estimado, tools chamadas + args, latência, erro. Guardar no `Message.toolCalls` (Json) e/ou em log estruturado. Isso alimenta o diferencial de **"explicação das decisões"** (mostrar na UI qual tool foi usada e por quê).

---

## 12. Estrutura de pastas

```
empreendai/
├── docker-compose.yml
├── README.md
├── backend/                 # NestJS
│   ├── prisma/schema.prisma
│   └── src/
│       ├── auth/
│       ├── finance/  products/  customers/  sales/   # REST + services
│       ├── agent/            # LangGraph, grafo, estado
│       │   ├── graph.ts
│       │   └── tools/        # tools LangChain (chamam os services)
│       ├── rag/              # ingestão + tool de busca
│       └── prompts/          # .md versionados
│           ├── system_prompt.md
│           ├── router_prompt.md
│           ├── financial_agent.md
│           ├── sales_agent.md
│           └── analyst_agent.md
├── frontend/                 # Next.js
│   └── app/(dashboard, produtos, clientes, financeiro, chat, config)
└── mcp-server/               # servidor MCP standalone
    └── src/tools/
```

Prompts em arquivos `.md` versionados (não hard-coded) — cada um documentado com propósito, variáveis e exemplos.

---

## 13. Diferenciais (ordem de valor)

1. **Explicação de decisões** — mostrar tools usadas. _Quase grátis_ (já logamos). Alto impacto de portfólio.
2. **Sugestões proativas** — alerta de estoque baixo / caixa negativo. Uma query + um card. `[Fase 3]`
3. **Memória de conversas** — entregue na Fase 3: a conversa (texto **e** carimbos das tools) sobrevive ao recarregamento da página. **Limitação conhecida:** o frontend guarda um único `conversationId` no `localStorage` e o logout o apaga — necessário para que outro usuário no mesmo navegador não herde a conversa e receba 403 em toda mensagem. Consequência: ao relogar, mesmo o próprio dono começa uma conversa nova, e as anteriores (que continuam no banco, íntegras) ficam inacessíveis pela interface. Duas saídas, nesta ordem de custo: guardar o id **por usuário** (`conversationId:<userId>`, resolve o relogin sem abrir vazamento) ou uma **lista de conversas** na lateral + endpoint de listagem, que torna o problema irrelevante. `[Fase 4/5]`
4. **Upload de NF/extrato (PDF/Excel)** — extração via LLM. Bom, mas pesado. `[Fase 4]`
5. **Modo simulação** — "e se eu aumentar preços 10%?". Roda cálculo sem persistir. `[Fase 4]`
6. **Tarefas agendadas** — relatório diário/semanal. `[Fase 4]`

---

## 14. Plano de implementação (faseado)

**Fase 0 — Fundação (esqueleto que sobe)**
Docker Compose (postgres+pgvector, backend, frontend). Prisma schema núcleo + migration + seed com dados fictícios. Auth JWT. Um endpoint REST vivo. → _Critério: `docker compose up` e login funcionam._

**Fase 1 — CRUD + Dashboard**
Services e REST de products/customers/sales/finance. Dashboard lendo indicadores reais. → _Critério: dá pra operar o negócio pela UI, sem IA._

**Fase 2 — Agente MVP (o coração)**
Grafo LangGraph de 1 agente + 6–8 tools sobre os services. Chat com streaming (Vercel AI SDK). Persistência em Conversation/Message. → _Critério: "quanto vendi esse mês?" responde com número real do banco._

**Fase 3 — RAG + MCP + proativo**
pgvector + ingestão + tool de conhecimento. MCP server com 2–3 tools. Sugestões proativas e memória. → _Critério: responde dúvida de MEI citando fonte e consulta CEP/CNPJ via MCP._

**Fase 4 — Multiagente + diferenciais**
Router + agentes Financeiro/Comercial/Analista. Upload de documentos, simulação, agendamento. → _Critério: roteamento visível + 1–2 diferenciais avançados._

**Fase 5 — Robustez**
Testes (tools e fluxo do agente primeiro), rate limit, observabilidade completa, README profissional, deploy. Itens nomeados (dívidas registradas nas fases anteriores):

- **Observabilidade do agente** — ~~gravar `Message.toolCalls`~~ (feito na Fase 3: nome, argumentos, resultado e latência de cada tool são persistidos e alimentam os carimbos após recarregar a página). Falta ainda **logar a latência do LLM** e os tokens de entrada/saída (`usage_metadata`, que o `AIMessage` do LangChain já expõe).
- **Filtro de exceção global + exceções customizadas** — hoje só o caminho do stream do agente loga erros; exceções inesperadas viram 500 sem log estruturado.
- **Endurecer autenticação no frontend** — JWT em `localStorage` foi decisão consciente da Fase 2 (simplicidade); avaliar cookie httpOnly + refresh token.
- **Rate limiting** (`@nestjs/throttler`) — prioridade em `/agent/chat` (custo de LLM por requisição) e `/agent/conversations/:id/messages`: este último responde 403 para conversa de outro negócio e 404 para inexistente, e hoje a única barreira contra sondagem é a entropia do UUID v4. Vale junto reavaliar se o par 403/404 deve virar 404 em ambos os casos — o frontend usa a distinção para trocar de conversa antes de falhar, então a mudança tem custo de UX.

Cada fase entrega algo demonstrável. Se o tempo acabar na Fase 2, já existe um projeto de portfólio honesto e funcional.

---

## 15. Como rodar (alvo)

```bash
git clone ... && cd empreendai
cp .env.example .env          # LLM_API_KEY, DATABASE_URL, JWT_SECRET
docker compose up -d          # postgres, backend, frontend, mcp-server
cd backend && npx prisma migrate dev && npm run seed
# frontend em http://localhost:3000  ·  API em http://localhost:3333/api/v1
```

---

_Próximo passo sugerido: gerar os arquivos da **Fase 0** (docker-compose, schema.prisma, seed, auth) prontos para você colar no WSL._
