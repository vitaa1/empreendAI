import { GoalsService } from '../../finance/goals.service';
import { createDefinirMetaTool } from './definir-meta.tool';

describe('createDefinirMetaTool', () => {
  const buildGoalsService = () =>
    ({
      set: jest
        .fn()
        .mockResolvedValue({ month: '2026-08', targetRevenue: 5000 }),
    }) as unknown as GoalsService;

  it('chama o GoalsService com o businessId do config e os dados traduzidos do português', async () => {
    const goalsService = buildGoalsService();
    const tool = createDefinirMetaTool(goalsService);

    const result = await tool.invoke(
      { mes: '2026-08', metaFaturamento: 5000 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(goalsService.set).toHaveBeenCalledWith('biz-1', '2026-08', 5000);
    expect(result).toEqual(
      expect.objectContaining({ month: '2026-08', targetRevenue: 5000 }),
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const goalsService = buildGoalsService();
    const tool = createDefinirMetaTool(goalsService);

    await expect(
      tool.invoke({ mes: '2026-08', metaFaturamento: 5000 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(goalsService.set).not.toHaveBeenCalled();
  });

  it('rejeita mês em formato inválido', async () => {
    const goalsService = buildGoalsService();
    const tool = createDefinirMetaTool(goalsService);

    await expect(
      tool.invoke(
        { mes: '2026-13', metaFaturamento: 5000 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(goalsService.set).not.toHaveBeenCalled();
  });

  it('rejeita meta zero ou negativa', async () => {
    const goalsService = buildGoalsService();
    const tool = createDefinirMetaTool(goalsService);

    await expect(
      tool.invoke(
        { mes: '2026-08', metaFaturamento: 0 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(goalsService.set).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const goalsService = {
      set: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as GoalsService;
    const tool = createDefinirMetaTool(goalsService);

    await expect(
      tool.invoke(
        { mes: '2026-08', metaFaturamento: 5000 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
