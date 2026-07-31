# mcp-server

Servidor MCP (Model Context Protocol) standalone do empreendAI — prova o protocolo com um servidor plugável em outros clientes MCP, não só no agente deste projeto.

## Tools

- `consulta_cep` — busca endereço por CEP (BrasilAPI).
- `consulta_cnpj` — busca dados de empresa por CNPJ (BrasilAPI).

Ambas validam a entrada por regex antes de interpolar na URL (proteção contra SSRF), usam timeout de rede e degradam com uma mensagem amigável em caso de falha.

## Rodando

```bash
npm run build && npm start   # produção
npm run test                 # unitários, via transporte in-memory do SDK — zero rede real
```

Transporte HTTP (Streamable HTTP) na porta `8001`. O backend do empreendAI se conecta a ele via `MCP_SERVER_URL`, com cache de catálogo e degradação graciosa: se este serviço cair, o agente continua respondendo só com as tools locais.

Detalhes de protocolo e decisões de design em [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md).
