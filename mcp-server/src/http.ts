import express from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { logError } from './logger.js';
import { createServer } from './server.js';

// Hosts que o servidor aceita no header Host (proteção de DNS rebinding do
// SDK): loopback para dev/curl e "mcp-server" para o backend dentro da rede
// do docker compose. Injetável porque os testes sobem em porta de teste.
const DEFAULT_ALLOWED_HOSTS = [
  '127.0.0.1:8001',
  'localhost:8001',
  'mcp-server:8001',
];

export interface HttpOptions {
  allowedHosts?: string[];
}

export function createApp(options: HttpOptions = {}): express.Express {
  const allowedHosts = options.allowedHosts ?? DEFAULT_ALLOWED_HOSTS;
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  // Modo stateless: um par servidor+transporte por request, descartado no
  // fim da resposta. Sem bookkeeping de sessão — o único cliente é o
  // backend, e construir o McpServer é barato (sem I/O). enableJsonResponse
  // troca SSE por JSON simples: curl-ável, e o cliente do SDK aceita ambos.
  app.post('/mcp', (req, res) => {
    void (async () => {
      const server = createServer();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
        enableDnsRebindingProtection: true,
        allowedHosts,
      });
      res.on('close', () => {
        // .catch obrigatório: uma rejeição aqui (cenário provável quando o
        // cliente desconecta no meio do request) viraria unhandled rejection
        // e derrubaria o processo inteiro.
        transport.close().catch(() => undefined);
        server.close().catch(() => undefined);
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    })().catch((error: unknown) => {
      logError('Erro no handler /mcp', {
        erro: error instanceof Error ? error.message : String(error),
      });
      if (!res.headersSent) {
        res.status(500).json({ error: 'Erro interno do servidor MCP' });
      }
    });
  });

  // Stateless: não há stream servidor→cliente (GET) nem sessão pra encerrar
  // (DELETE).
  app.all('/mcp', (_req, res) => {
    res.status(405).json({ error: 'Método não suportado' });
  });

  return app;
}
