# backend

API REST (NestJS) do empreendAI: CRUD de produtos/clientes/vendas/financeiro, autenticação com refresh token rotativo, e o agente multiagente (LangGraph + LangChain sobre Google Gemini), com RAG (pgvector) e integração MCP.

Visão de arquitetura, decisões de design e armadilhas encontradas: [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Rodando

```bash
npm run start:dev   # watch mode, requer Postgres (ver ../docker-compose.yml)
npm run build        # build de produção
npm run start:prod   # roda o build
```

Variáveis de ambiente: ver [`../.env.example`](../.env.example). `GEMINI_API_KEY`, `JWT_SECRET` e `JWT_REFRESH_SECRET` (diferentes um do outro) são obrigatórias.

## Testes

```bash
npm run test          # unitários (Jest) — sem rede, sem banco, repositórios/services mockados
npm run test:e2e       # integração — Postgres real via Docker, banco de teste isolado
npm run eval:routing   # acurácia do roteamento contra o Gemini real (fora do CI)
```

## Scripts auxiliares

- `npm run seed` — popula o banco com dados de demonstração.
- `npm run ingest` — reprocessa a base de conhecimento do RAG (`knowledge/*.md` → embeddings no pgvector).
