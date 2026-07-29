import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';

// Nunca tratado hoje (todo Service já checa existência antes de update/delete
// — ver ProductsService.assertOwnership e equivalentes), mas é um backstop
// contra corrida entre o check e a escrita, ou um Service futuro que esqueça
// o check. Mesma convenção de nome de constante do P2003 em products.service.ts.
const PRISMA_RECORD_NOT_FOUND = 'P2025';

const GENERIC_ERROR_MESSAGE = 'Erro interno do servidor';
const RECORD_NOT_FOUND_MESSAGE = 'Registro não encontrado';

// Único filtro global do backend. Três caminhos, nesta ordem:
//   1. HttpException — já curada por um Service/Guard (mensagem pt-BR
//      pensada para o usuário) — passa com status e corpo INTACTOS. O
//      frontend distingue 401/403/404 pelo corpo real da resposta
//      (frontend/src/lib/history.ts, chat-error.ts): alterar esse contrato
//      aqui quebraria o reset automático de conversa em silêncio.
//   2. Prisma P2025 — mapeado para 404 genérico, backstop descrito acima.
//   3. Qualquer outra coisa — 500 genérico sem stack no corpo (stack nunca
//      deve vazar pro cliente), com log estruturado no mesmo formato JSON
//      já usado em router.node.ts, para não inventar uma segunda convenção
//      de log neste projeto.
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      response.status(exception.getStatus()).json(exception.getResponse());
      return;
    }

    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === PRISMA_RECORD_NOT_FOUND
    ) {
      response.status(HttpStatus.NOT_FOUND).json({
        statusCode: HttpStatus.NOT_FOUND,
        message: RECORD_NOT_FOUND_MESSAGE,
      });
      return;
    }

    this.logger.error(
      JSON.stringify({
        evento: 'excecao',
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        metodo: request.method,
        caminho: request.url,
        mensagem:
          exception instanceof Error ? exception.message : String(exception),
      }),
      exception instanceof Error ? exception.stack : undefined,
    );

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: GENERIC_ERROR_MESSAGE,
    });
  }
}
