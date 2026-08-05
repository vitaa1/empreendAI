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

O princípio só se sustenta enquanto **os dois clientes existem de fato**. A Meta e o Estorno nasceram com tool e sem controller, e por um tempo o agente foi o único caminho até eles — o que não se percebe lendo um módulo por vez, só comparando a lista de controllers com a de services. Ambos ganharam superfície REST (`PUT /finance/goals/:month`, `GET /finance/goals/:month/progress`, `POST /sales/items/:saleItemId/reversals`), e hoje nenhuma regra de negócio depende do agente para ser alcançada.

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
  cnpj          String?
  owner         User     @relation(fields: [ownerId], references: [id])
  ownerId       String   @unique
  products      Product[]
  customers     Customer[]
  sales         Sale[]
  expenses      Expense[]
  otherRevenues OtherRevenue[]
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

model OtherRevenue {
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
  route          AgentRoute? // [Fase 4] qual especialista atendeu; nulo em USER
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

`[Fase 2]` `Supplier`, `CashFlow` (pode ser uma _view_/consulta derivada de OtherRevenue+Expense em vez de tabela), `Report`.
Fluxo de caixa e "contas a pagar/receber" **não precisam de tabelas novas** no MVP — derivam de `OtherRevenue`, `Expense` e `Sale`.

---

## 5. O Agente (LangGraph)

### 5.1 O especialista: um loop ReAct (era o agente único até a Fase 3)

```
Usuário ──► [node: agent] ──► precisa de tool? ──sim──► [node: tools] ──┐
                  ▲                                                     │
                  └─────────────────────────────────────────────────────┘
                          não
                           │
                           ▼
                        Resposta (stream)
```

É o padrão _ReAct_: o LLM decide chamar tools em loop até ter o que precisa, depois responde. LangGraph modela isso como um grafo de 2 nós (`agent` ↔ `tools`) com aresta condicional. O estado carrega `messages`; o `businessId` viaja por `config.configurable` (nunca em `messages`, onde o LLM o veria) e o rastro de tool-calls é acumulado fora do grafo, no `AgentService`.

A partir da Fase 4 este grafo é a **fábrica de especialista** (`SpecialistGraphFactory`): recebe um subconjunto de tools e um prompt e devolve um subgrafo compilado. O que muda por rota é só o que entra nela.

### 5.2 Multiagente — entregue na Fase 4

```
Usuário ──► [router] ──┬──► [Financeiro] subgrafo ReAct ──┐
                       ├──► [Comercial]  subgrafo ReAct ──┤
                       ├──► [Analista]   subgrafo ReAct ──┼──► Resposta (stream)
                       └──► [Geral]      nó folha ────────┘
                                   │
                       cada um com seu subconjunto de tools
                            e o seu próprio prompt
```

**Por que quebrar — e o que não é verdade.** O gatilho previsto aqui era "quando o prompt de um único agente ficar grande demais". **Não foi o que aconteceu:** o prompt tinha 19 linhas e o agente vinha acertando a tool. Não há neste repositório nenhum eval, benchmark ou log de erro de seleção que mostre o agente único degradando — então qualquer afirmação do tipo "com N tools a precisão cai" seria invenção, e não vai aparecer aqui.

As razões honestas são duas, e uma delas é de portfólio:

1. **Demonstrar orquestração multiagente** — é um objetivo declarado do projeto (`CLAUDE.md`: "demonstrar Engenharia de IA em nível profissional"), e router + especialistas é o padrão que se espera ver. Motivo legítimo, desde que dito como é: a arquitetura veio antes da necessidade medida.
2. **Separação real de responsabilidades** — cada especialista carrega só as tools e as instruções do seu domínio (ex.: a regra de resolver nome→id antes de registrar venda só interessa ao Comercial), e **roteamento visível** é um entregável de explicabilidade, um nível acima dos carimbos de tool.

**Entregue na Fase 5:** um golden set de perguntas com a rota esperada (`backend/scripts/routing-golden-set.ts`, incluindo os casos-armadilha do próprio `router_prompt.md` — MEI/DAS em `FINANCE`, simulação em `ANALYST`), medido contra o Gemini real via `npm run eval:routing` (fora do CI, o resultado flutua entre execuções). Cresceu para **17 casos** quando `definirMeta` e `estornarVenda` entraram: sem cobrir as intenções novas, o golden set mediria uma superfície que o agente já não tem. **Acurácia registrada (05/08/2026, `gemini-3.6-flash`): 17/17 (100%)** — `FINANCE` 5/5, `SALES` 5/5, `ANALYST` 4/4, `GENERAL` 3/3, **zero fallbacks**. É a primeira rodada em que os 17 casos foram medidos de verdade: a de 04/08 fechou 15/15 porque 2 casos `GENERAL` caíram em fallback com a cota diária esgotada, e casos de fallback são excluídos da conta em vez de contados como decisão do modelo. Os dois casos novos — definir meta (`FINANCE`) e corrigir venda registrada errada (`SALES`) — acertaram nas duas rodadas. Latência do router entre 1,5s e 5,2s.

**Achado durante a primeira execução (30/07/2026):** a cota diária do Gemini estourou no meio do golden set, e a partir da 5ª pergunta toda chamada caiu num fallback silencioso — `createRouterNode` (o nó usado pelo grafo real) absorve **qualquer** erro da chamada ao LLM e devolve `ANALYST` sem distinguir isso no valor de retorno, só num log. O script de avaliação original não tinha como perceber a diferença entre "o modelo escolheu ANALYST" e "a chamada falhou e caiu em ANALYST", e teria misturado os dois na métrica de acurácia sem nenhum aviso. Corrigido extraindo o núcleo da decisão para `createRouteDecider` (expõe `route` **e** `fallback`; `createRouterNode` vira um wrapper fino que descarta `fallback` antes de devolver ao grafo, mantendo seu contrato exato) — `eval-routing.ts` agora exclui casos de fallback da acurácia e lista quantos ocorreram, em vez de contá-los como decisão real do modelo.

**Segunda tentativa (31/07/2026):** o limite realmente violado na primeira execução não era diário — o erro trazia `GenerateRequestsPerMinutePerProjectPerModel-FreeTier` (5 requisições/minuto por modelo), e o script original só espaçava as chamadas em 1s. Corrigido aumentando `DELAY_BETWEEN_CALLS_MS` para 15s em `eval-routing.ts`. A re-execução não bateu mais no limite por minuto, mas esgotou o limite diário de verdade (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`, 20/dia), já consumido por testes manuais feitos no mesmo dia — daí os 5 casos sem medição. Os dois limites (5/min e 20/dia) coexistem no tier gratuito; o de 20/dia é o gargalo prático para rodar o golden set completo.

**Router** (`agent/graph/router.node.ts`): uma chamada de LLM com `withStructuredOutput` sobre um enum Zod — não heurística de palavra-chave, que quebraria em follow-up como "e o mês passado?". Lê as **últimas 4 mensagens** (≈2 turnos) justamente para o follow-up herdar o assunto. Custo: **+1 chamada de LLM por turno**, sem streaming e com prompt curto; zero query nova ao banco. A latência não foi medida — o `router.node.ts` loga `latenciaMs` por decisão em log estruturado, então dá para medir em qualquer execução real em vez de estimar aqui.

**Fallback:** qualquer falha de roteamento (exceção ou payload fora do enum) cai em `ANALYST` com warn, porque `ANALYST` é o único especialista **sem tool de escrita** — uma rota errada pode dar uma resposta ruim, nunca gravar dado errado no negócio do usuário.

**Rota `GENERAL`,** fora do desenho original: com só três rotas, "qual a capital da Mongólia?" seria empurrada à força para um agente com tools de escrita. É um **nó folha sem tools** (não um subgrafo com lista vazia, que carregaria um nó `tools` inalcançável e faria o grafo sugerir que o Geral chama tools).

**Roteamento visível:** a rota escolhida é persistida em `Message.route` (coluna tipada, não dentro do Json de `toolCalls` — assim também é consultável por SQL para responder "com que frequência cada agente é escolhido?") e chega ao cliente como data part `data-route` do protocolo do Vercel AI SDK. Aparece durante a resposta e sobrevive ao F5.

**Limitação conhecida — salto único.** O router decide uma vez e sai de cena; não há handoff de volta. Uma pergunta que cruza dois domínios é atendida só pelo dominante.

O caso concreto que aparece numa demo: _"registra essa venda de R$ 50 e me diz se ainda dá pra bater a meta do mês"_ — registrar é `SALES`, a meta é `calcularMeta`, que só existe em `FINANCE` e `ANALYST`. O Comercial vai registrar a venda e, corretamente pelo prompt, dizer que a segunda parte pode ser pedida na sequência. É resposta parcial a uma pergunta natural.

(Note que _"quanto vendi e quanto gastei esse mês?"_ **não** é um caso desses: `consultarIndicadores` devolve faturamento, despesa, lucro e margem de uma vez, então a pergunta cai inteira no Financeiro.)

A alternativa — supervisor com handoff — custaria 2–4 chamadas de LLM extras por turno, exigiria limite de saltos contra loop e deixaria o grafo bem mais difícil de explicar. Trade-off aceito conscientemente. `[Fase 5+]` se virar problema real.

**Armadilha resolvida (vale a menção em entrevista):** a decisão de rota também é uma chamada de LLM, e o `streamEvents` a reportava com os mesmos eventos `on_chat_model_stream` do especialista. O adapter do Vercel AI SDK converte todos em texto, então **a resposta chegava duplicada ao usuário**. A chamada do router leva uma tag própria, passada em `excludeTags` no `streamEvents`, o que filtra no tracer. A tag fica só na chamada do modelo, não no nó: o `on_chain_end` do `router` precisa continuar visível, é dele que a rota é lida.

---

## 6. Tools (LangChain)

Contrato de cada tool: **nome · descrição (o LLM lê isto) · schema de parâmetros (Zod) · retorno tipado**. Toda tool delega para um Service — nunca toca o Prisma direto.

Conjunto MVP:

| Tool                   | Parâmetros                                 | Retorno                                                       |
| ---------------------- | ------------------------------------------ | ------------------------------------------------------------- |
| `consultarVendas`      | período, filtros                           | lista + total                                                 |
| `consultarProdutos`    | filtro, estoqueMínimo?                     | produtos                                                      |
| `consultarClientes`    | filtro                                     | clientes                                                      |
| `consultarIndicadores` | mês                                        | faturamento, despesa, lucro, margem                           |
| `registrarVenda`       | itens[], clienteId?, pagamento             | venda criada (baixa estoque)                                  |
| `estornarVenda`        | itemVendaId, quantidade, motivo?           | estorno (devolve estoque, retroage ao mês da venda)           |
| `registrarDespesa`     | descrição, valor, categoria                | despesa                                                       |
| `registrarReceita`     | descrição, valor                           | outra receita (não-venda)                                     |
| `definirMeta`          | mês, metaFaturamento                       | meta gravada para o mês                                       |
| `calcularMeta`         | mês                                        | quanto falta, ou `defined: false` se não há meta              |
| `simularCenario`       | mês, variação de preço e/ou de despesa (%) | faturamento/despesa/lucro/margem base vs. projetado, premissa |

`[Fase 2+]` `cadastrarProduto`, `gerarRelatorio`, `calcularMargem` (pode ser derivado de `consultarIndicadores`).

**Alocação por especialista** (`[Fase 4]`, em `agent/tools/tools.provider.ts`):

| Rota      | Tools                                                                                                                  |
| --------- | ---------------------------------------------------------------------------------------------------------------------- |
| `FINANCE` | `consultarIndicadores`, `registrarDespesa`, `registrarReceita`, `calcularMeta`, `definirMeta`, `buscarConhecimento`    |
| `SALES`   | `consultarVendas`, `consultarProdutos`, `consultarClientes`, `registrarVenda`, `estornarVenda`, `consulta_cep`, `consulta_cnpj` |
| `ANALYST` | `consultarIndicadores`, `consultarVendas`, `consultarProdutos`, `calcularMeta`, `buscarConhecimento`, `simularCenario` |
| `GENERAL` | —                                                                                                                      |

Nomes repetidos entre rotas são intencionais onde o domínio se sobrepõe: exclusividade artificial deixaria o Analista sem como analisar. `buscarConhecimento` fica no Financeiro porque o corpus é todo de gestão financeira (MEI, DAS, limites, fluxo de caixa, precificação) — e o prompt do router manda esse tipo de pergunta para lá, senão o critério de aceite da Fase 3 regrediria para `GENERAL`.

O caso limítrofe é **precificação**: "por quanto devo vender minha coxinha?" soa comercial para o usuário, mas o conteúdo está no corpus financeiro. Mantido em `FINANCE` (um único dono da tool de conhecimento) e resolvido com exemplo explícito no `router_prompt.md`, em vez de duplicar `buscarConhecimento` em `SALES`.

A alocação é um mapa de **nomes**, e as tools MCP são declaradas à parte. É o que permite distinguir os dois motivos de uma tool faltar no catálogo: mcp-server fora do ar é estado esperado e segue em silêncio (a degradação graciosa da Fase 3 continua valendo), qualquer outro nome ausente é erro de digitação no mapa e vira warn. Um teste cobre o caminho inverso — nenhuma tool local pode ficar órfã de rota, senão ela sumiria do agente sem nenhum sinal.

**Modo simulação** (`[Fase 4]`, `simulation/simulation.service.ts` + tool `simularCenario`, exclusiva do `ANALYST`): projeta faturamento, despesa, lucro e margem de um mês sob uma variação percentual de preço e/ou de despesa, sem persistir nada. Só a receita de venda reage ao preço (`IndicatorsService.getRevenueBreakdown` separa isso de "outras receitas", que não tem preço para reagir) — **volume de vendas é mantido constante**, o que é falso na vida real (preço maior tende a reduzir demanda). Modelar elasticidade seria precisão fabricada; em vez disso, a resposta carrega essa premissa explícita (`assumption`) e o prompt do Analista (`analyst.md`) obriga o agente a enunciá-la, nunca apresentando a projeção como fato. A tool não viola a invariante "ANALYST é somente leitura" que sustenta o fallback do router — coberto por teste de integração que confirma zero escrita no banco.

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

**Armadilha permanente do Prisma com o índice HNSW.** O índice `KnowledgeChunk_embedding_hnsw_idx` é criado por SQL manual, porque o Prisma não tem sintaxe para declarar HNSW no `schema.prisma`. Consequência: ele nunca aparece no schema, o Prisma o enxerga como índice "sobrando" no banco e propõe um `DROP INDEX` dele em **toda migration gerada daqui pra frente** — não é acidente pontual. Isso já aconteceu de verdade na Fase 4 e o `migrate dev` chegou a apagar o índice do banco de desenvolvimento.

Duas defesas, porque a primeira sozinha não basta:

1. **Processo:** toda migration gerada precisa ser lida antes de ser aplicada, com a linha de `DROP INDEX` removida à mão.
2. **Rede de segurança:** um teste no e2e de RAG verifica que o índice existe. Sem ele, uma migration futura com o `DROP` esquecido dentro entraria na `main` sem nada ficar vermelho — a busca continuaria **correta** (só que em seq scan) e a perda de desempenho só apareceria com o corpus grande, longe do commit que a causou.

---

## 9. APIs externas

Via **BrasilAPI** (agrega várias em uma, sem chave): CEP, CNPJ, feriados, bancos. **AwesomeAPI** para cotação. **IBGE** para localidades. Todas expostas ao agente por tools (diretas ou via MCP). Sempre com timeout + fallback ("não consegui consultar agora").

---

## 10. Segurança

JWT (access curto + refresh). Guard do NestJS injeta `businessId` no contexto — **toda query filtra por `businessId`** (isolamento multi-tenant; o agente nunca vê dados de outro negócio). Validação de input com `class-validator`/Zod. Rate limit (`@nestjs/throttler`) no chat. Sanitização e tratamento de erro centralizado. As tools de escrita (`registrarVenda`) validam permissão antes de executar.

---

## 11. Observabilidade

**Entregue na Fase 5** (`agent/graph/graph-tap.ts` + `agent.service.ts`): cada chamada de LLM do especialista/geral gera um log estruturado `{evento:'llm_call', no, rota, conversationId, modelo, latenciaMs, tokensEntrada, tokensSaida}` — pareado por `run_id` a partir de `on_chat_model_start`/`on_chat_model_end` do `streamEvents`. Tools (nome, args, resultado, latência) continuam persistidas em `Message.toolCalls` (Fase 3) e alimentam os carimbos da UI — o diferencial de "explicação das decisões" já estava coberto antes desta fase.

**Limitações conhecidas, documentadas na revisão da Fase 5:**

- `no` vem de `metadata.langgraph_node`, que o LangGraph reseta a cada nível de subgrafo — para os especialistas de domínio (finance/sales/analyst) isso é **sempre** `"agent"` (o nó interno do loop ReAct), nunca o nome da rota. É por isso que o log também carrega `rota`, cruzada da mesma variável que o carimbo de rota usa — o router sempre decide antes de qualquer chamada de especialista, então ela nunca é nula nesse ponto.
- A chamada de LLM do **router** nunca aparece como `llm_call`: ela é excluída do `streamEvents` via `excludeTags` (necessário para não duplicar a resposta do especialista no chat — ver §5.2), e essa exclusão filtra também `on_chat_model_start/end`, não só os chunks de streaming. `router.node.ts` loga sua própria latência, mas não tokens. Consequência: o consumo total de tokens de um turno é subestimado em exatamente essa chamada. Capturar isso exigiria ler o `AIMessage` bruto por trás do `withStructuredOutput` (hoje só o objeto já parseado é usado) — avaliado e adiado por custar uma mudança maior de tipo em `router.node.ts` para um ganho ainda não priorizado.
- Custo estimado em R$/USD não é calculado — só tokens brutos. Calcular custo exigiria uma tabela de preço por modelo, hoje fora de escopo.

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

**Armadilha do npm workspaces com o hoisting do NestJS.** `@nestjs/core` carrega o adapter HTTP com um `require('@nestjs/platform-express')` cru, resolvido a partir da própria localização do arquivo do `@nestjs/core` — não do cwd do processo. Isso é inofensivo enquanto `core` e `platform-express` ficam no mesmo `node_modules` (hoisted juntos ou aninhados juntos em `backend/node_modules`). Adicionar `@nestjs/throttler` na Fase 5 (que tem `@nestjs/core` como peerDependency) fez o npm hoistear `@nestjs/core` para a raiz do monorepo, mas `@nestjs/platform-express` — usado só pelo backend — continuou aninhado em `backend/node_modules`: o `require` interno do core parou de achá-lo, e a aplicação morria ao subir com `No driver (HTTP) has been selected`.

**Por que isso não aparece nos testes:** Jest tem resolução de módulo própria (mais tolerante a hoisting inconsistente) e passa por cima do bug — só `node dist/main.js` puro (exatamente como o Dockerfile roda em produção) expõe o problema. Verificado batendo de frente: os 325 unitários e 56 e2e continuavam verdes com o container quebrado.

**Correção:** `@nestjs/platform-express` fixado também no `package.json` da raiz (mesma versão do `backend/package.json`), forçando o npm a hoisteá-lo para o mesmo nível de `@nestjs/core`. Isso não é elegante — é um contorno de uma particularidade de resolução do Node em monorepos — mas é o mínimo necessário sem reescrever a estratégia de workspaces do projeto. Qualquer novo pacote de infraestrutura do NestJS com peerDependency em `@nestjs/core` (ex.: `@nestjs/schedule`, `@nestjs/bull`) pode reabrir o mesmo problema; o sintoma é sempre "funciona no `npm test`, quebra no container".

**Armadilha do `deleteOutDir` com o cache incremental do TypeScript.** `nest-cli.json` tem `deleteOutDir: true`, que apaga `backend/dist/` toda vez que `nest start --watch` inicia. Isso por si só é inofensivo — o problema é que a limpeza **não inclui** `tsconfig.build.tsbuildinfo`, o cache de build incremental do `tsc` (`incremental: true` no `tsconfig.json`). Na sequência, o compilador em modo watch lê esse cache, constata que nenhum arquivo-fonte mudou desde o último build registrado nele, e **não reemite nada** — mesmo com `dist/` recém-esvaziado por baixo. O sintoma é sempre o mesmo: o terminal mostra `Found 0 errors`, e logo depois `node` falha com `Cannot find module '.../dist/main'`. Diagnosticado batendo de frente em 30/07/2026: rodar `tsc -p tsconfig.build.json` manualmente com o `.tsbuildinfo` presente e `dist/` vazio reproduzia o bug de forma 100% determinística (zero arquivos emitidos, exit code 0); apagando `.tsbuildinfo` antes, o mesmo comando emitia os 286 arquivos esperados.

**Correção:** `incremental: false` em `backend/tsconfig.build.json`. O ganho de velocidade do incremental não compensa correr esse risco toda vez que o watcher reinicia — o projeto é pequeno o bastante para que um build completo a cada início seja imperceptível.

**Sessão com refresh token rotativo (Fase 5).** Access token (15min) e refresh token (7d) são assinados com **secrets distintos** (`JWT_SECRET`/`JWT_REFRESH_SECRET`) e carregam um claim `type` (`'access'`/`'refresh'`) que o `JwtStrategy` e o `AuthService` verificam explicitamente — um token de um tipo nunca é aceito como o outro, nem mesmo se os dois secrets algum dia coincidissem por erro de configuração (`main.ts` falha o boot nesse caso). O refresh token só é aceito uma vez: `User.refreshTokenHash` guarda o hash do último emitido (sessão única, sem tabela de múltiplas sessões — dívida documentada, não lacuna esquecida), e cada `/auth/refresh` bem-sucedido o rotaciona. Hash não bater é tratado como **reuso** (token roubado ou já superado): invalida a sessão inteira e loga o evento — tanto o atacante quanto o dono legítimo caem pro login. A escrita da rotação é um `updateMany` condicionado ao hash lido (não um `update` incondicional), fechando a corrida entre duas requisições concorrentes com o mesmo token: a perdedora falha sem derrubar a sessão da vencedora.

**Achado durante a implementação:** o hash do refresh foi inicialmente gerado com `bcrypt`, que **trunca a entrada em 72 bytes** — como `sub`/`email`/`businessId` (idênticos entre tokens do mesmo usuário) ficam todos dentro desse limite, `bcrypt.compare` aceitava qualquer refresh token do mesmo usuário como válido contra o hash de qualquer outro, anulando rotação e detecção de reuso por completo. Corrigido com **SHA-256** (comparado em tempo constante via `crypto.timingSafeEqual`): bcrypt existe para desacelerar força bruta em segredos de _baixa_ entropia (senhas); um refresh token já é um segredo de _alta_ entropia (assinado por HMAC), então um hash rápido que processa a string inteira é a ferramenta certa.

O refresh token nunca trafega no corpo das respostas — só num cookie `httpOnly`, `sameSite:'lax'`, `path:'/api/v1/auth'`. Isso restringe a superfície de CSRF a `/auth/refresh` (o único endpoint que autentica só pelo cookie; `/auth/logout` exige Bearer via `JwtAuthGuard`), e só é seguro **porque a rota é POST**: `sameSite:'lax'` não acompanha requisições cross-site de método não-seguro, só navegação de topo (GET) — virar GET reabriria a necessidade de um CSRF token dedicado, hoje ausente por essa garantia.

**Docker de produção (Fase 5).** Os três Dockerfiles viraram multi-stage: um estágio `builder` compila com todas as dependências (inclusive as de build — TypeScript, `@nestjs/cli`, a CLI do `prisma`), e um estágio final de runtime instala só dependências de produção (`npm ci --omit=dev`) e copia apenas o já compilado (`dist/`, ou `.next/standalone` no frontend) — nada de código-fonte nem devDependencies na imagem que roda de verdade. `docker-compose.prod.yml` (separado do `docker-compose.yml` de dev, que continua com bind mount e hot-reload) não tem override de comando nem bind mount, e inclui um serviço one-shot `migrate` (`target: builder`, já que a CLI do prisma não existe no runtime) que roda `prisma migrate deploy` e precisa terminar com sucesso antes do backend subir (`depends_on` + `service_completed_successfully`).

**Duas armadilhas reais encontradas e corrigidas:**

- O frontend usa Tailwind v4, cujo binário nativo (`@tailwindcss/oxide`) tem uma variante por libc — o npm resolveu a variante glibc mesmo rodando dentro de uma imagem Alpine (musl), quebrando o build. Corrigido trocando a base do frontend de `node:22-alpine` para `node:22-slim` (Debian/glibc); backend e mcp-server continuam em Alpine, sem esse problema.
- O `server.js` gerado pelo Next standalone faz `process.env.HOSTNAME || '0.0.0.0'`, mas o Docker injeta `HOSTNAME=<id do container>` automaticamente em **todo** container — o fallback nunca era alcançado, e o servidor bindava só na interface de bridge do container (resolvida a partir desse hostname), nunca em `127.0.0.1`. Funcionava por fora via port publishing (por isso passou despercebido em testes de fora do container), mas quebrava qualquer chamada feita de dentro do próprio container — como um healthcheck. Corrigido fixando `ENV HOSTNAME=0.0.0.0` na imagem.

**`NODE_ENV=production` já vem fixado nas três imagens de runtime** — fecha, de fato, o gap do parágrafo anterior: o cookie do refresh token só é `Secure` (HTTPS-only) quando essa variável está setada, e antes do Docker de produção ela nunca era definida em lugar nenhum.

---

## 13. Diferenciais (ordem de valor)

1. **Explicação de decisões** — mostrar tools usadas. _Quase grátis_ (já logamos). Alto impacto de portfólio.
2. **Sugestões proativas** — alerta de estoque baixo / caixa negativo. Uma query + um card. `[Fase 3]`
3. **Memória de conversas** — entregue na Fase 3: a conversa (texto **e** carimbos das tools) sobrevive ao recarregamento da página. **Limitação resolvida na Fase 5:** a chave do `localStorage` virou `conversationId:<userId>` (em vez de uma chave fixa) — dois usuários no mesmo navegador nunca mais compartilham conversa, e nem logout nem sessão expirada precisam mais limpar o id: o mesmo usuário relogando sempre retoma de onde parou. Uma **lista de conversas** na lateral (múltiplas conversas por usuário, não só a última) continua fora de escopo.
4. **Upload de NF/extrato (PDF/Excel)** — extração via LLM. Bom, mas pesado. Cogitado para a Fase 4 e deixado de fora por decisão consciente (só um diferencial foi escolhido: modo simulação). `[Fase 5]`
5. **Modo simulação** — entregue na Fase 4: "e se eu aumentar preços 10%?" projeta faturamento/despesa/lucro/margem sem persistir (tool `simularCenario`, exclusiva do `ANALYST`, detalhada em §6). **Limitação assumida:** volume de vendas constante — a projeção não modela elasticidade de demanda, e o agente é instruído a declarar essa premissa em toda resposta.
6. **Tarefas agendadas** — relatório diário/semanal. Cogitado para a Fase 4 e deixado de fora pelo mesmo motivo do item acima. `[Fase 5]`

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
Router + agentes Financeiro/Comercial/Analista (+ rota `GENERAL`), com a rota visível na UI e persistida. Diferencial escolhido: **modo simulação**. Upload de documentos e agendamento ficaram fora do escopo. → _Critério: roteamento visível + 1–2 diferenciais avançados._

**Fase 5 — Robustez ✅ CONCLUÍDA**
Testes, rate limit, observabilidade, auth endurecida, Docker de produção, golden set, README profissional. Itens entregues (dívidas registradas nas fases anteriores, todas fechadas):

- ~~**Observabilidade do agente**~~ — entregue: `graph-tap.ts` loga nó, rota, `conversationId`, modelo, latência e tokens (`usage_metadata`) de cada chamada de LLM. Detalhe em §11.
- ~~**Filtro de exceção global + exceções customizadas**~~ — entregue: filtro `@Catch()` único (`AllExceptionsFilter`) via `APP_FILTER`, `HttpException` passa intacta, `PrismaClientKnownRequestError` (P2025) vira 404, qualquer erro desconhecido vira 500 genérico + log estruturado.
- ~~**Endurecer autenticação no frontend**~~ — entregue: refresh token rotativo, secret dedicado, cookie `httpOnly`, sessão única com detecção de reuso. Detalhe em §12.
- ~~**Rate limiting**~~ (`@nestjs/throttler`) — entregue: limite geral (env-configurável) + limites apertados em `/auth/*` (5/min), `/agent/chat` (10/min) e `/agent/conversations/:id/messages` (30/min). O par 403/404 do endpoint de mensagens foi mantido como estava (decisão consciente — o frontend usa a distinção para trocar de conversa antes de falhar); o rate limit é a mitigação escolhida contra sondagem de UUID, não a troca do código de status.
- **Docker de produção** — três Dockerfiles multi-stage (sem devDependencies nem código-fonte na imagem final), Next.js com `output:'standalone'`, `docker-compose.prod.yml` com migration automática antes do backend subir. Detalhe em §12.
- **Golden set de roteamento** — script de avaliação manual contra o Gemini real. Detalhe em §5.2.
- **README profissional** — raiz reescrita + README próprio por workspace (`mcp-server` ganhou o primeiro).

Cada fase entrega algo demonstrável. Se o tempo acabar na Fase 2, já existe um projeto de portfólio honesto e funcional.

**Dívidas novas, deixadas conscientemente fora do escopo desta fase** (não implementadas, só documentadas — são o "próximo passo" honesto do projeto):

- **Deploy real na nuvem** (ex.: Vercel para o frontend + Railway/Render para backend+db) — inclui lidar com cookie cross-domain (`sameSite:'none'` + `secure`, diferente do `sameSite:'lax'` que basta hoje porque frontend e backend são same-site em `localhost`).
- **`BedrockLlmProvider`** (ou outro provedor além do Gemini) — a interface `LLMProvider` já é o ponto de extensão pensado para isso desde a Fase 2.
- **Múltiplas sessões de refresh token** (tabela `RefreshToken` em vez de um hash único em `User`) — permitiria login simultâneo em vários dispositivos sem derrubar a sessão anterior.
- **Throttler distribuído** — o `@nestjs/throttler` atual guarda contadores em memória do próprio processo; com múltiplas réplicas do backend atrás de um load balancer, precisaria de um storage compartilhado (Redis).
- **IP real do cliente atrás de proxy** — o rate limiting por IP confia em `req.ip` direto; atrás de um reverse proxy/load balancer real, precisaria respeitar `X-Forwarded-For` com uma lista de proxies confiáveis.
- **Reverse proxy/TLS no `docker-compose.prod.yml`** — hoje backend e frontend publicam porta direto no host; um deploy real precisa de um terminador TLS (nginx/Caddy/o próprio provedor) na frente.

---

## 15. Como rodar

**Desenvolvimento** (hot-reload, bind mount):

```bash
git clone ... && cd empreendai
cp .env.example .env          # GEMINI_API_KEY, JWT_SECRET, JWT_REFRESH_SECRET (diferentes!), POSTGRES_*
docker compose up -d          # db → db-setup (migrations + seed) → backend, mcp-server, frontend
# frontend em http://localhost:3000  ·  API em http://localhost:3333/api/v1
# login do seed: demo@empreendai.com / demo123456
```

O serviço one-shot `db-setup` aplica as migrations e roda o seed antes de o backend subir (`service_completed_successfully`) — sem ele, um clone novo subia com o banco vazio e toda request que tocasse o banco quebrava. Tem nome distinto do `migrate` de produção de propósito: produção só aplica migration, nunca popula o banco com dado fictício.

Rodar comandos do backend **no host** (testes e2e, `prisma`, `seed`, `ingest`, `eval:routing`) exige `cp backend/.env.example backend/.env`: o `.env` da raiz é lido pelo Compose e aponta o banco para o host `db`, que só resolve dentro da rede do Docker; o do backend aponta para `localhost:5432`.

**Produção (local)** — três imagens multi-stage, sem devDependencies nem código-fonte na imagem final, migration automática:

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Não inclui deploy real na nuvem nem terminação TLS — ver "Dívidas novas" ao fim da Fase 5, acima.

Detalhes de teste (unitário, e2e, golden set) no [`README.md`](../README.md) da raiz.
