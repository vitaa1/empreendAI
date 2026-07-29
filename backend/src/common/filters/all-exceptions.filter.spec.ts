import { ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter } from './all-exceptions.filter';

function buildHost(): {
  host: ArgumentsHost;
  response: { status: jest.Mock; json: jest.Mock };
} {
  const response = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  const request = {
    method: 'GET',
    url: '/api/v1/agent/conversations/abc/messages',
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

describe('AllExceptionsFilter', () => {
  let filter: AllExceptionsFilter;

  beforeEach(() => {
    filter = new AllExceptionsFilter();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // O frontend distingue 401/403/404 do corpo real da exceção (ver
  // frontend/src/lib/history.ts e chat-error.ts) — o filtro não pode alterar
  // status nem corpo de uma HttpException já curada por um Service.
  it('preserva status e corpo de uma HttpException sem alteração', () => {
    const { host, response } = buildHost();
    const exception = new NotFoundException('Conversa não encontrada');

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith(exception.getResponse());
  });

  it('mapeia PrismaClientKnownRequestError P2025 para 404 genérico', () => {
    const { host, response } = buildHost();
    const exception = new Prisma.PrismaClientKnownRequestError(
      'Record to update not found',
      { code: 'P2025', clientVersion: '6.19.3' },
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'Registro não encontrado',
    });
  });

  it('não trata outro código do Prisma como 404 — cai no genérico 500', () => {
    const { host, response } = buildHost();
    const exception = new Prisma.PrismaClientKnownRequestError(
      'unique violation',
      {
        code: 'P2002',
        clientVersion: '6.19.3',
      },
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(500);
  });

  it('genericiza erro desconhecido em 500, sem stack trace no corpo', () => {
    const { host, response } = buildHost();
    const exception = new Error(
      'conexão perdida com o banco às 03:14, stack XYZ',
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Erro interno do servidor',
    });
  });

  it('registra log estruturado do erro desconhecido, com stack só no log', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { host } = buildHost();
    const exception = new Error('falha inesperada');

    filter.catch(exception, host);

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [logLine, stack] = errorSpy.mock.calls[0];
    const parsed = JSON.parse(logLine as string) as Record<string, unknown>;
    expect(parsed.evento).toBe('excecao');
    expect(parsed.status).toBe(500);
    expect(parsed.metodo).toBe('GET');
    expect(parsed.caminho).toBe('/api/v1/agent/conversations/abc/messages');
    expect(parsed.mensagem).toBe('falha inesperada');
    expect(stack).toBe(exception.stack);
  });

  it('não loga uma HttpException esperada como exceção desconhecida', () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const { host } = buildHost();

    filter.catch(new NotFoundException('não existe'), host);

    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('lida com um valor não-Error lançado (throw de string, por exemplo)', () => {
    const { host, response } = buildHost();

    filter.catch('algo lançado sem ser Error', host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith({
      statusCode: 500,
      message: 'Erro interno do servidor',
    });
  });
});
