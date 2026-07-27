import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BrasilApiClient } from '../brasil-api.client.js';
import { errorResult, jsonResult } from './tool-result.js';

export function registerConsultaCnpjTool(
  server: McpServer,
  brasilApi: BrasilApiClient,
): void {
  server.registerTool(
    'consulta_cnpj',
    {
      description:
        'Consulta um CNPJ na Receita Federal (via BrasilAPI) e retorna razão social, nome fantasia, situação cadastral e atividade principal. Aceita o CNPJ com ou sem máscara (ex.: 19.131.243/0001-97).',
      inputSchema: {
        cnpj: z
          .string()
          .min(1)
          .max(25)
          .describe('CNPJ a consultar, com ou sem máscara'),
      },
    },
    async ({ cnpj }) => {
      try {
        const empresa = await brasilApi.lookupCnpj(cnpj);
        if (empresa === null) {
          return jsonResult({
            encontrado: false,
            motivo: 'CNPJ não encontrado',
          });
        }
        return jsonResult({ encontrado: true, empresa });
      } catch (error) {
        return errorResult('consulta_cnpj', error);
      }
    },
  );
}
