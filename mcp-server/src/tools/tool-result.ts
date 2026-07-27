import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

export function jsonResult(payload: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

// isError (não exceção): é como o MCP sinaliza falha recuperável — a
// mensagem volta pro LLM, que pode se corrigir (ex.: CEP mal formatado).
// As mensagens do BrasilApiClient já são amigáveis e sem detalhe de infra.
export function errorResult(error: unknown): CallToolResult {
  const message =
    error instanceof Error ? error.message : 'Erro inesperado na consulta';
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  };
}
