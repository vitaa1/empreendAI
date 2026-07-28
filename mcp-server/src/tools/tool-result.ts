import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { logError } from '../logger.js';

export function jsonResult(payload: unknown): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

// isError (não exceção): é como o MCP sinaliza falha recuperável — a
// mensagem volta pro LLM, que pode se corrigir (ex.: CEP mal formatado).
// As mensagens do BrasilApiClient já são amigáveis e sem detalhe de infra.
// O log aqui é o único rastro server-side da falha: sem ele, uma
// indisponibilidade real da BrasilAPI pareceria só o agente respondendo
// educadamente que não achou — nada em docker logs pra diagnosticar.
export function errorResult(tool: string, error: unknown): CallToolResult {
  const message =
    error instanceof Error ? error.message : 'Erro inesperado na consulta';
  logError('Falha na execução da tool', { tool, erro: message });
  return {
    content: [{ type: 'text', text: message }],
    isError: true,
  };
}
