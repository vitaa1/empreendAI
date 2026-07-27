// Smoke test de interop: prova, já no primeiro commit do workspace, que o
// SDK do MCP (ESM-only) importa e constrói sob ts-jest em modo ESM. Se essa
// combinação for quebrar, quebra aqui — não no commit das tools.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createServer } from './server.js';

describe('createServer', () => {
  it('constrói uma instância de McpServer', () => {
    const server = createServer();
    expect(server).toBeInstanceOf(McpServer);
  });
});
