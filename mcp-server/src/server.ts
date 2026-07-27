import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

// Fábrica (não singleton): o transporte Streamable HTTP cria uma instância
// por sessão, e os testes constroem instâncias descartáveis com transporte
// in-memory. As tools (consulta_cep, consulta_cnpj) são registradas aqui
// nos próximos passos.
export function createServer(): McpServer {
  return new McpServer({
    name: 'empreendai-mcp',
    version: '0.1.0',
  });
}
