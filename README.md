# empreendAI

Agente de IA para microempreendedores brasileiros (ambulantes, vendedores autônomos, donos de pequenos negócios). O usuário conversa em linguagem natural; o agente entende a intenção, escolhe a ferramenta certa e executa tarefas financeiras reais — registrar uma venda, consultar o estoque, calcular indicadores, simular um cenário de preço.

Não é um chatbot. É um agente que age sobre dados reais do negócio, com rastro auditável de cada decisão (qual especialista atendeu, qual tool foi chamada, com quais argumentos).

Projeto de portfólio para uma vaga de AI Engineer Júnior — toda decisão de arquitetura está documentada e pensada para ser explicada numa entrevista técnica. Documento completo: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## O que o agente faz

- **Financeiro**: registra despesas e receitas, calcula faturamento/lucro/margem, acompanha progresso de meta.
- **Comercial**: registra vendas (com baixa de estoque atômica), consulta produtos/clientes, consulta CEP e CNPJ (via um servidor MCP próprio).
- **Análise**: compara períodos, explica variação, simula cenários ("e se eu aumentar o preço em 10%?") — sem persistir nada, sempre declarando a premissa assumida.
- **Conhecimento**: responde dúvidas de MEI/DAS/gestão citando a fonte, via RAG sobre uma base própria (pgvector).
- **Roteamento visível**: cada resposta mostra qual dos quatro especialistas (Financeiro/Comercial/Analista/Geral) atendeu o turno — e por quê.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Frontend | Next.js (App Router) · TypeScript · Tailwind CSS · Vercel AI SDK |
| Backend | NestJS · TypeScript · Prisma |
| Agente | LangGraph (multiagente) · LangChain · Google Gemini |
| Protocolo de tool | MCP (servidor Node.js standalone) |
| Banco | PostgreSQL + pgvector |
| Infra | Docker · Docker Compose (dev e produção) |

Arquitetura completa — modelo de dados, decisões de design, armadilhas encontradas e como foram resolvidas — em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Como rodar

### Desenvolvimento

```bash
cp .env.example .env   # preencher GEMINI_API_KEY, JWT_SECRET, JWT_REFRESH_SECRET, POSTGRES_*
docker compose up -d
```

Sobe os 4 serviços (`db`, `backend`, `mcp-server`, `frontend`) com hot-reload e bind mount — `backend` e `frontend` recompilam ao salvar. Frontend em `http://localhost:3000`, backend em `http://localhost:3333`.

### Produção (local)

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Build multi-stage nas três imagens (sem devDependencies, sem código-fonte na imagem final), Next.js com output `standalone`, migrations aplicadas automaticamente por um serviço one-shot antes do backend subir. Não inclui deploy real na nuvem nem terminação TLS — ver "Limitações e dívidas conhecidas" abaixo.

### Variáveis de ambiente

Ver [`.env.example`](.env.example) — inclui `GEMINI_API_KEY`, secrets de JWT (access e refresh, **precisam ser diferentes um do outro**), credenciais do Postgres e limites de rate limit.

## Testes

```bash
# backend
cd backend && npm run test        # unitários (Jest, sem rede/banco)
cd backend && npm run test:e2e    # integração (Postgres real via Docker)

# frontend
cd frontend && npm run test       # Vitest + Testing Library

# mcp-server
cd mcp-server && npm run test     # Jest
```

Suíte atual: ~347 testes unitários + ~63 e2e no backend, ~75 no frontend. TDD (teste antes da implementação) é a convenção do projeto — ver `CLAUDE.md`.

### Golden set de roteamento

```bash
cd backend && npm run eval:routing
```

Mede a acurácia real do roteamento do agente contra o Gemini (fora do CI — depende de chave real e o resultado flutua entre execuções). Ver acurácia registrada em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Estrutura (workspaces)

```
backend/       NestJS — API REST, grafo do agente, RAG, auth
frontend/      Next.js — chat e login
mcp-server/    Servidor MCP standalone (consulta_cep, consulta_cnpj)
docs/          ARCHITECTURE.md
```

Monorepo com npm workspaces — `npm ci` na raiz instala os três.

## Limitações e dívidas conhecidas

- **Deploy real na nuvem** (ex.: Vercel + Railway/Render) e um `BedrockLlmProvider` alternativo ficam documentados como próximos passos em `docs/ARCHITECTURE.md`, não implementados — a interface `LLMProvider` já é o ponto de extensão para isso.
- **Sessão de refresh token é única por usuário** (sem tabela de múltiplas sessões/dispositivos) — decisão consciente de escopo.
- **`docker-compose.prod.yml` não inclui reverse proxy/TLS** — pressupõe um terminador (nginx, Caddy, ou o próprio provedor de hosting) na frente em um deploy real.
- **Cota gratuita do Gemini** (20 requisições/dia no tier free) limita quantos testes manuais com o modelo real cabem no mesmo dia.

## Licença

Projeto de portfólio, sem licença de uso definida.
