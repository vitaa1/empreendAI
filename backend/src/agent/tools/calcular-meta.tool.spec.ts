import { GoalsService } from '../../finance/goals.service';
import { createCalcularMetaTool } from './calcular-meta.tool';

describe('createCalcularMetaTool', () => {
  const buildGoalsService = () =>
    ({
      getProgress: jest.fn().mockResolvedValue({
        defined: true,
        month: '2026-07',
        targetRevenue: 1000,
        grossRevenue: 600,
        progressPercentage: 60,
        remainingToTarget: 400,
        achieved: false,
      }),
    }) as unknown as GoalsService;

  it('consulta a meta persistida do mês, sem receber o valor da meta como argumento', async () => {
    const goalsService = buildGoalsService();
    const tool = createCalcularMetaTool(goalsService);

    const result = await tool.invoke(
      { mes: '2026-07' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(goalsService.getProgress).toHaveBeenCalledWith('biz-1', '2026-07');
    expect(result).toEqual(
      expect.objectContaining({ progressPercentage: 60, achieved: false }),
    );
  });

  // O ponto da mudança: sem meta definida o agente precisa perguntar, não
  // deduzir um valor do que foi dito antes na conversa.
  it('devolve defined: false quando não há meta definida para o mês', async () => {
    const goalsService = {
      getProgress: jest
        .fn()
        .mockResolvedValue({ defined: false, month: '2026-07' }),
    } as unknown as GoalsService;
    const tool = createCalcularMetaTool(goalsService);

    const result = await tool.invoke(
      { mes: '2026-07' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(result).toEqual(
      expect.objectContaining({ defined: false, month: '2026-07' }),
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const goalsService = buildGoalsService();
    const tool = createCalcularMetaTool(goalsService);

    await expect(tool.invoke({ mes: '2026-07' }, {})).rejects.toThrow(
      'businessId ausente',
    );
    expect(goalsService.getProgress).not.toHaveBeenCalled();
  });

  it('rejeita mês em formato inválido (ex.: invertido ou fora do calendário)', async () => {
    const goalsService = buildGoalsService();
    const tool = createCalcularMetaTool(goalsService);

    await expect(
      tool.invoke(
        { mes: '07-2026' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    await expect(
      tool.invoke(
        { mes: '2026-13' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(goalsService.getProgress).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const goalsService = {
      getProgress: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as GoalsService;
    const tool = createCalcularMetaTool(goalsService);

    await expect(
      tool.invoke(
        { mes: '2026-07' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
