import { SalesService } from '../../sales/sales.service';
import { createEstornarVendaTool } from './estornar-venda.tool';

const ITEM_ID = '3f1a7c4e-1c2b-4f5a-9d6e-8b7c0a1d2e3f';

describe('createEstornarVendaTool', () => {
  const buildSalesService = () =>
    ({
      reverseItem: jest.fn().mockResolvedValue(undefined),
    }) as unknown as SalesService;

  it('chama o SalesService com o businessId do config e os dados traduzidos do português', async () => {
    const salesService = buildSalesService();
    const tool = createEstornarVendaTool(salesService);

    await tool.invoke(
      { itemVendaId: ITEM_ID, quantidade: 2, motivo: 'registrei errado' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.reverseItem).toHaveBeenCalledWith(
      'biz-1',
      ITEM_ID,
      2,
      'registrei errado',
    );
  });

  it('aceita estorno sem motivo', async () => {
    const salesService = buildSalesService();
    const tool = createEstornarVendaTool(salesService);

    await tool.invoke(
      { itemVendaId: ITEM_ID, quantidade: 1 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.reverseItem).toHaveBeenCalledWith(
      'biz-1',
      ITEM_ID,
      1,
      undefined,
    );
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const salesService = buildSalesService();
    const tool = createEstornarVendaTool(salesService);

    await expect(
      tool.invoke({ itemVendaId: ITEM_ID, quantidade: 1 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(salesService.reverseItem).not.toHaveBeenCalled();
  });

  it('rejeita quantidade zero, negativa ou fracionada', async () => {
    const salesService = buildSalesService();
    const tool = createEstornarVendaTool(salesService);
    const config = { configurable: { businessId: 'biz-1' } };

    await expect(
      tool.invoke({ itemVendaId: ITEM_ID, quantidade: 0 }, config),
    ).rejects.toThrow();
    await expect(
      tool.invoke({ itemVendaId: ITEM_ID, quantidade: -1 }, config),
    ).rejects.toThrow();
    await expect(
      tool.invoke({ itemVendaId: ITEM_ID, quantidade: 1.5 }, config),
    ).rejects.toThrow();
    expect(salesService.reverseItem).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const salesService = {
      reverseItem: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as SalesService;
    const tool = createEstornarVendaTool(salesService);

    await expect(
      tool.invoke(
        { itemVendaId: ITEM_ID, quantidade: 1 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
