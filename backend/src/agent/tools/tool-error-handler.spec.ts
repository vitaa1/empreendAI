import { ConflictException, Logger, NotFoundException } from '@nestjs/common';
import { runToolSafely } from './tool-error-handler';

describe('runToolSafely', () => {
  it('retorna o resultado normalmente quando a função não lança', async () => {
    const result = await runToolSafely(async () => 'ok');
    expect(result).toBe('ok');
  });

  it('repassa a mensagem de exceções curadas do Nest (HttpException)', async () => {
    await expect(
      runToolSafely(async () => {
        throw new ConflictException(
          'Estoque insuficiente para o produto "Coxinha"',
        );
      }),
    ).rejects.toThrow('Estoque insuficiente para o produto "Coxinha"');

    await expect(
      runToolSafely(async () => {
        throw new NotFoundException('Cliente não encontrado');
      }),
    ).rejects.toThrow('Cliente não encontrado');
  });

  it('loga o erro real e genericiza qualquer exceção que não seja HttpException', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation();

    const dbError = new Error(
      'Numeric field overflow. A number field with precision 10 was...',
    );

    await expect(
      runToolSafely(async () => {
        throw dbError;
      }),
    ).rejects.toThrow('Não foi possível completar a ação.');
    await expect(
      runToolSafely(async () => {
        throw dbError;
      }),
    ).rejects.not.toThrow('Numeric field overflow');

    expect(loggerErrorSpy).toHaveBeenCalledWith(dbError);
    loggerErrorSpy.mockRestore();
  });
});
