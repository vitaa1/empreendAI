import * as http from 'http';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { McpToolsProvider } from './mcp-tools.provider';

// Porta de loopback sem nada ouvindo — conexão recusada na hora.
const DEAD_URL = 'http://127.0.0.1:59987';
const FIXTURE_PORT = 18761;

function buildProvider(url: string): McpToolsProvider {
  const configService = {
    get: (key: string) => (key === 'MCP_SERVER_URL' ? url : undefined),
  } as unknown as ConfigService;
  return new McpToolsProvider(configService);
}

function spyFetchCatalog(provider: McpToolsProvider): jest.SpyInstance {
  return jest.spyOn(
    provider as unknown as { fetchCatalog: () => Promise<unknown> },
    'fetchCatalog',
  );
}

// Servidor MCP mínimo de verdade (SDK + node:http, stateless) — o mesmo
// protocolo que o mcp-server real fala, sem depender do workspace vizinho.
async function startFixtureServer(): Promise<http.Server> {
  const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
  const { StreamableHTTPServerTransport } =
    await import('@modelcontextprotocol/sdk/server/streamableHttp.js');

  const server = http.createServer((req, res) => {
    void (async () => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(chunk as Buffer);
      }
      const rawBody = Buffer.concat(chunks).toString();
      const body: unknown = rawBody ? JSON.parse(rawBody) : undefined;

      const mcpServer = new McpServer({ name: 'fixture', version: '0.0.0' });
      mcpServer.registerTool(
        'ferramenta_fixture',
        { description: 'tool de teste', inputSchema: {} },
        () => ({ content: [{ type: 'text' as const, text: '{}' }] }),
      );
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, body);
    })();
  });

  await new Promise<void>((resolve) => {
    server.listen(FIXTURE_PORT, '127.0.0.1', resolve);
  });
  return server;
}

describe('McpToolsProvider', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('degrada para lista vazia (com warn) quando o servidor MCP está fora do ar', async () => {
    const provider = buildProvider(DEAD_URL);

    await expect(provider.getTools()).resolves.toEqual([]);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    await provider.onModuleDestroy();
  });

  it('não tenta reconectar dentro da janela de retry após uma falha', async () => {
    const provider = buildProvider(DEAD_URL);
    const fetchSpy = spyFetchCatalog(provider);

    await provider.getTools();
    await expect(provider.getTools()).resolves.toEqual([]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await provider.onModuleDestroy();
  });

  it('deduplica chamadas concorrentes numa única conexão (promessa em voo)', async () => {
    const provider = buildProvider(DEAD_URL);
    const fetchSpy = spyFetchCatalog(provider);

    await Promise.all([provider.getTools(), provider.getTools()]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await provider.onModuleDestroy();
  });

  it('onModuleInit é fire-and-forget: retorna síncrono mesmo com servidor fora', () => {
    const provider = buildProvider(DEAD_URL);

    // void, não Promise — app.init() aguarda onModuleInit assíncronos, e é
    // exatamente isso que não pode acontecer aqui.
    expect(provider.onModuleInit()).toBeUndefined();
  });

  it('carrega o catálogo do servidor real e reusa o cache na segunda chamada', async () => {
    const fixture = await startFixtureServer();
    const provider = buildProvider(`http://127.0.0.1:${FIXTURE_PORT}`);
    const fetchSpy = spyFetchCatalog(provider);

    try {
      const tools = await provider.getTools();
      expect(tools.map((tool) => tool.name)).toEqual(['ferramenta_fixture']);

      const cached = await provider.getTools();
      expect(cached).toBe(tools);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      await provider.onModuleDestroy();
      await new Promise<void>((resolve, reject) => {
        fixture.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
