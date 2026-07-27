import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BrasilApiClient } from './brasil-api.client.js';
import { registerConsultaCepTool } from './tools/consulta-cep.tool.js';
import { registerConsultaCnpjTool } from './tools/consulta-cnpj.tool.js';

// Fábrica (não singleton): o transporte Streamable HTTP cria uma instância
// por sessão, e os testes constroem instâncias descartáveis com transporte
// in-memory. O BrasilApiClient é injetável pra os testes exercitarem o
// protocolo MCP inteiro sem tocar a rede.
export function createServer(
  brasilApi: BrasilApiClient = new BrasilApiClient(),
): McpServer {
  const server = new McpServer({
    name: 'empreendai-mcp',
    version: '0.1.0',
  });

  registerConsultaCepTool(server, brasilApi);
  registerConsultaCnpjTool(server, brasilApi);

  return server;
}
