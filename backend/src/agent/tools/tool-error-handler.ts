import { HttpException, Logger } from '@nestjs/common';

const logger = new Logger('AgentTools');

export const GENERIC_TOOL_ERROR_MESSAGE = 'Não foi possível completar a ação.';

// O ToolNode do LangGraph converte qualquer exceção lançada por uma tool
// em uma ToolMessage de erro que volta pro histórico da conversa — e o
// modelo pode narrar esse conteúdo de volta ao usuário como texto normal
// (não passa pelo filtro de erro de streaming do agent.service.ts, que só
// cobre falhas catastróficas do stream). Sem essa distinção, um erro
// interno não tratado (ex.: overflow do Prisma) vazaria detalhe cru pro
// usuário. HttpException (NotFoundException, ConflictException, etc.) já
// carrega mensagens curadas pelos Services — seguras para o LLM ver;
// qualquer outra exceção é logada e genericizada.
export async function runToolSafely<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof HttpException) {
      throw error;
    }
    logger.error(error);
    throw new Error(GENERIC_TOOL_ERROR_MESSAGE);
  }
}
