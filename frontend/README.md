# frontend

Interface (Next.js, App Router) do empreendAI: login e chat com streaming (Vercel AI SDK), consumindo a API do backend diretamente do navegador.

Visão de arquitetura e decisões de design: [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).

## Rodando

```bash
npm run dev     # watch mode, requer o backend rodando (ver ../docker-compose.yml)
npm run build   # build de produção (output standalone)
npm run start   # roda o build
```

`NEXT_PUBLIC_API_URL` (ver [`../.env.example`](../.env.example)) precisa apontar para onde o **navegador** alcança o backend — é inlined no bundle em build time, então mudar depois exige rebuild.

## Testes

```bash
npm run test   # Vitest + Testing Library
```

## Estrutura

```
src/app/           páginas (App Router): /login, /chat
src/components/    ChatConversation, badges de rota/carimbo, sugestões
src/lib/           auth (token + refresh automático), histórico, conversa
```
