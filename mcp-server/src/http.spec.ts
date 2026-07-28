// Sobe o app HTTP de verdade numa porta de teste e fala MCP por cima:
// primeiro com fetch cru (handshake initialize), depois com o cliente
// oficial do SDK (initialize → tools/list), que é exatamente o fluxo que o
// backend fará. Sem rede externa — tudo em 127.0.0.1.
import http, { type Server } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from './http.js';

const TEST_PORT = 18431;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

describe('transporte Streamable HTTP', () => {
  let httpServer: Server;

  beforeAll(async () => {
    const app = createApp({ allowedHosts: [`127.0.0.1:${TEST_PORT}`] });
    await new Promise<void>((resolve) => {
      httpServer = app.listen(TEST_PORT, '127.0.0.1', resolve);
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('responde ao handshake initialize com os dados do servidor', async () => {
    const response = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'curl-test', version: '0.0.0' },
        },
      }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { serverInfo: { name: string } };
    };
    expect(body.result.serverInfo.name).toBe('empreendai-mcp');
  });

  it('atende o cliente oficial do SDK (initialize → tools/list)', async () => {
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    const transport = new StreamableHTTPClientTransport(
      new URL(`${BASE_URL}/mcp`),
    );

    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        'consulta_cep',
        'consulta_cnpj',
      ]);
    } finally {
      await client.close();
    }
  });

  it('rejeita requisição com Host desconhecido (proteção de DNS rebinding)', async () => {
    // fetch/undici ignora um header Host manual (header proibido pela spec)
    // — pra forjar o Host de um ataque de DNS rebinding é preciso node:http.
    const status = await new Promise<number>((resolve, reject) => {
      const request = http.request(
        {
          host: '127.0.0.1',
          port: TEST_PORT,
          path: '/mcp',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
            Host: 'evil.example.com',
          },
        },
        (response) => {
          response.resume();
          resolve(response.statusCode ?? 0);
        },
      );
      request.on('error', reject);
      request.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }));
    });

    expect(status).toBeGreaterThanOrEqual(400);
    expect(status).toBeLessThan(500);
  });

  it('responde 405 para GET /mcp (modo stateless, sem stream servidor→cliente)', async () => {
    const response = await fetch(`${BASE_URL}/mcp`);
    expect(response.status).toBe(405);
  });

  it('expõe /health para healthcheck de infra', async () => {
    const response = await fetch(`${BASE_URL}/health`);
    expect(response.status).toBe(200);
  });
});
