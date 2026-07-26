import { IndicatorsService } from '../../finance/indicators.service';
import { createCalcularMetaTool } from './calcular-meta.tool';

describe('createCalcularMetaTool', () => {
  const buildIndicatorsService = () =>
    ({
      calculateGoalProgress: jest.fn().mockResolvedValue({
        month: '2026-07',
        targetRevenue: 1000,
        grossRevenue: 600,
        progressPercentage: 60,
        remainingToTarget: 400,
        achieved: false,
      }),
    }) as unknown as IndicatorsService;

  it('chama o IndicatorsService com o businessId do config e os dados traduzidos do português', async () => {
    const indicatorsService = buildIndicatorsService();
    const tool = createCalcularMetaTool(indicatorsService);

    const result = await tool.invoke(
      { mes: '2026-07', metaFaturamento: 1000 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(indicatorsService.calculateGoalProgress).toHaveBeenCalledWith(
      'biz-1',
      '2026-07',
      1000,
    );
    expect(result).toEqual(
      expect.objectContaining({ progressPercentage: 60, achieved: false }),
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const indicatorsService = buildIndicatorsService();
    const tool = createCalcularMetaTool(indicatorsService);

    await expect(
      tool.invoke({ mes: '2026-07', metaFaturamento: 1000 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(indicatorsService.calculateGoalProgress).not.toHaveBeenCalled();
  });

  it('rejeita mês em formato inválido (ex.: invertido ou fora do calendário)', async () => {
    const indicatorsService = buildIndicatorsService();
    const tool = createCalcularMetaTool(indicatorsService);

    await expect(
      tool.invoke(
        { mes: '07-2026', metaFaturamento: 1000 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    await expect(
      tool.invoke(
        { mes: '2026-13', metaFaturamento: 1000 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(indicatorsService.calculateGoalProgress).not.toHaveBeenCalled();
  });

  it('rejeita metaFaturamento zero ou negativa', async () => {
    const indicatorsService = buildIndicatorsService();
    const tool = createCalcularMetaTool(indicatorsService);

    await expect(
      tool.invoke(
        { mes: '2026-07', metaFaturamento: 0 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(indicatorsService.calculateGoalProgress).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const indicatorsService = {
      calculateGoalProgress: jest
        .fn()
        .mockRejectedValue(new Error('conexão perdida')),
    } as unknown as IndicatorsService;
    const tool = createCalcularMetaTool(indicatorsService);

    await expect(
      tool.invoke(
        { mes: '2026-07', metaFaturamento: 1000 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
