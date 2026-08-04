import { OtherRevenuesService } from '../../finance/other-revenues.service';
import { createRegistrarReceitaTool } from './registrar-receita.tool';

describe('createRegistrarReceitaTool', () => {
  const buildOtherRevenuesService = () =>
    ({
      create: jest.fn().mockResolvedValue({
        id: 'rev-1',
        description: 'Consultoria extra',
        amount: 300,
        createdAt: new Date('2026-07-23T00:00:00Z'),
      }),
    }) as unknown as OtherRevenuesService;

  it('chama o OtherRevenuesService com o businessId do config e os dados traduzidos do português', async () => {
    const otherRevenuesService = buildOtherRevenuesService();
    const tool = createRegistrarReceitaTool(otherRevenuesService);

    const result = await tool.invoke(
      { descricao: 'Consultoria extra', valor: 300 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(otherRevenuesService.create).toHaveBeenCalledWith('biz-1', {
      description: 'Consultoria extra',
      amount: 300,
    });
    expect(result).toEqual(
      expect.objectContaining({ id: 'rev-1', amount: 300 }),
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const otherRevenuesService = buildOtherRevenuesService();
    const tool = createRegistrarReceitaTool(otherRevenuesService);

    await expect(
      tool.invoke({ descricao: 'Consultoria extra', valor: 300 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(otherRevenuesService.create).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const otherRevenuesService = {
      create: jest.fn().mockRejectedValue(new Error('Numeric field overflow')),
    } as unknown as OtherRevenuesService;
    const tool = createRegistrarReceitaTool(otherRevenuesService);

    await expect(
      tool.invoke(
        { descricao: 'Consultoria extra', valor: 300 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
