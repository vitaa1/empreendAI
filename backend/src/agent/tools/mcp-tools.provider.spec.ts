import * as http from 'http';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { McpToolsProvider } from './mcp-tools.provider';

// Porta de loopback sem nada ouvindo — conexão recusada na hora.
const DEAD_URL = 'http://127.0.0.1:59987';

function buildProvider(url: string): McpToolsProvider {
  const configService = {
    get: (key: string) => (key === 'MCP_SERVER_URL' ? url : undefined),
  } as unknown as ConfigService;
  return new McpToolsProvider(configService);
}

// Os campos são readonly só em compile-time — os testes encurtam os prazos
// pra não esperar 3s/30s reais.
function shortenTimings(
  provider: McpToolsProvider,
  overrides: { connectTimeoutMs?: number; retryWindowMs?: number },
): void {
  Object.assign(provider, overrides);
}

function spyFetchCatalog(provider: McpToolsProvider): jest.SpyInstance {
  return jest.spyOn(
    provider as unknown as { fetchCatalog: () => Promise<unknown> },
    'fetchCatalog',
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Servidor MCP mínimo de verdade (SDK + node:http, stateless) — o mesmo
// protocolo que o mcp-server real fala, sem depender do workspace vizinho.
// delayMs atrasa cada resposta, pra testes de corrida com o shutdown.
async function startFixtureServer(
  delayMs = 0,
): Promise<{ server: http.Server; url: string }> {
  const { McpServer } = await import('@modelcontextprotocol/sdk/server/mcp.js');
  const { StreamableHTTPServerTransport } =
    await import('@modelcontextprotocol/sdk/server/streamableHttp.js');

  const server = http.createServer((req, res) => {
    void (async () => {
      if (delayMs > 0) {
        await sleep(delayMs);
      }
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
      // .catch obrigatório: os testes fecham o cliente MCP no meio de uma
      // requisição em voo (é o cenário de shutdown que eles exercitam), e
      // isso aborta a conexão. Sem o catch, a leitura do corpo rejeita com
      // ECONNRESET, vira unhandled rejection e o Node 22 derruba o processo
      // inteiro do Jest — a suíte aparece como PASS e logo depois o
      // processo morre. Mesmo motivo do catch em mcp-server/src/http.ts.
    })().catch(() => undefined);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('Porta do fixture indisponível');
  }
  return { server, url: `http://127.0.0.1:${address.port}` };
}

async function closeFixture(server: http.Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('McpToolsProvider', () => {
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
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

  it('degrada para lista vazia quando a conexão excede o timeout', async () => {
    // Servidor que aceita a conexão TCP mas nunca responde — é o ramo do
    // Promise.race que a conexão recusada não exercita.
    const server = http.createServer(() => {
      /* nunca responde */
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    const provider = buildProvider(`http://127.0.0.1:${port}`);
    shortenTimings(provider, { connectTimeoutMs: 200 });

    try {
      await expect(provider.getTools()).resolves.toEqual([]);
      expect(warnSpy.mock.calls[0][0]).toContain('timeout');
    } finally {
      await provider.onModuleDestroy();
      await closeFixture(server);
    }
  });

  it('não tenta reconectar dentro da janela de retry após uma falha', async () => {
    const provider = buildProvider(DEAD_URL);
    const fetchSpy = spyFetchCatalog(provider);

    await provider.getTools();
    await expect(provider.getTools()).resolves.toEqual([]);

    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await provider.onModuleDestroy();
  });

  it('volta a tentar quando a janela de retry expira', async () => {
    const provider = buildProvider(DEAD_URL);
    shortenTimings(provider, { retryWindowMs: 50 });
    const fetchSpy = spyFetchCatalog(provider);

    await provider.getTools();
    await sleep(80);
    await provider.getTools();

    expect(fetchSpy).toHaveBeenCalledTimes(2);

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
    const { server, url } = await startFixtureServer();
    const provider = buildProvider(url);
    const fetchSpy = spyFetchCatalog(provider);

    try {
      const tools = await provider.getTools();
      expect(tools.map((tool) => tool.name)).toEqual(['ferramenta_fixture']);

      const cached = await provider.getTools();
      // Cópia rasa, nunca a mesma referência: o cache é estado singleton
      // compartilhado — uma mutação acidental num consumidor não pode
      // corromper o catálogo de todo mundo.
      expect(cached).not.toBe(tools);
      expect(cached.map((tool) => tool.name)).toEqual(['ferramenta_fixture']);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    } finally {
      await provider.onModuleDestroy();
      await closeFixture(server);
    }
  });

  it('descarta conexão concluída depois do shutdown (sem vazar client)', async () => {
    const { server, url } = await startFixtureServer(150);
    const provider = buildProvider(url);

    try {
      const pending = provider.getTools();
      await sleep(30);
      await provider.onModuleDestroy();

      // A conexão terminou depois do destroy: o resultado tardio é
      // descartado e o client fechado, não adotado como cache.
      await expect(pending).resolves.toEqual([]);
    } finally {
      await closeFixture(server);
    }
  });

  it('genericiza erro de transporte das tools MCP e preserva ToolException curada', async () => {
    const provider = buildProvider(DEAD_URL);
    const sanitize = (
      provider as unknown as {
        sanitizeToolErrors: (
          tool: StructuredToolInterface,
        ) => StructuredToolInterface;
      }
    ).sanitizeToolErrors.bind(provider);

    const transportFailure = {
      name: 'consulta_cep',
      invoke: jest
        .fn()
        .mockRejectedValue(new Error('connect ECONNREFUSED mcp-server:8001')),
    } as unknown as StructuredToolInterface;
    await expect(sanitize(transportFailure).invoke({})).rejects.toThrow(
      'Não foi possível completar a ação.',
    );

    // ToolException carrega o conteúdo curado (isError) vindo do próprio
    // servidor MCP — mensagem amigável por construção, deve passar intacta.
    const curated = new Error('CEP inválido: informe 8 dígitos');
    curated.name = 'ToolException';
    const curatedFailure = {
      name: 'consulta_cep',
      invoke: jest.fn().mockRejectedValue(curated),
    } as unknown as StructuredToolInterface;
    await expect(sanitize(curatedFailure).invoke({})).rejects.toThrow(
      'CEP inválido: informe 8 dígitos',
    );

    await provider.onModuleDestroy();
  });
});
