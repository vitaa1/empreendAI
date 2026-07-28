import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { BrasilApiClient } from '../brasil-api.client.js';
import { errorResult, jsonResult } from './tool-result.js';

// Tool fina: a validação de formato e o acesso à rede moram no
// BrasilApiClient — aqui só se traduz cada desfecho pro contrato MCP.
export function registerConsultaCepTool(
  server: McpServer,
  brasilApi: BrasilApiClient,
): void {
  server.registerTool(
    'consulta_cep',
    {
      description:
        'Consulta um CEP brasileiro e retorna o endereço (estado, cidade, bairro, rua). Aceita o CEP com ou sem máscara (ex.: 01310-100).',
      inputSchema: {
        cep: z
          .string()
          .min(1)
          .max(20)
          .describe('CEP a consultar, com ou sem máscara'),
      },
    },
    async ({ cep }) => {
      try {
        const endereco = await brasilApi.lookupCep(cep);
        if (endereco === null) {
          // Inexistência é resposta válida (não isError): o LLM deve dizer
          // "não existe", não tratar como falha e re-tentar.
          return jsonResult({
            encontrado: false,
            motivo: 'CEP não encontrado',
          });
        }
        return jsonResult({ encontrado: true, endereco });
      } catch (error) {
        return errorResult('consulta_cep', error);
      }
    },
  );
}
