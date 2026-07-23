import { SalesService } from '../../sales/sales.service';
import { createConsultarVendasTool } from './consultar-vendas.tool';

describe('createConsultarVendasTool', () => {
  const buildSalesService = () =>
    ({
      findAll: jest.fn().mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
      }),
    }) as unknown as SalesService;

  it('chama o SalesService com o businessId do config e os filtros de data informados', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    const result = await tool.invoke(
      { de: '2026-07-01', ate: '2026-07-31' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      from: '2026-07-01',
      to: '2026-07-31',
      customerId: undefined,
    });
    expect(result).toEqual(expect.objectContaining({ items: [], total: 0 }));
  });

  it('chama o SalesService sem filtros quando nenhum é informado', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    await tool.invoke({}, { configurable: { businessId: 'biz-1' } });

    expect(salesService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      from: undefined,
      to: undefined,
      customerId: undefined,
    });
  });

  it('filtra por clienteId quando informado', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    await tool.invoke(
      { clienteId: '11111111-1111-4111-8111-111111111111' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      from: undefined,
      to: undefined,
      customerId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('repassa a página informada para o SalesService (paginação real)', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    await tool.invoke({ pagina: 2 }, { configurable: { businessId: 'biz-1' } });

    expect(salesService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 2,
      limit: 20,
      from: undefined,
      to: undefined,
      customerId: undefined,
    });
  });

  it('rejeita data com formato correto mas inexistente no calendário (ex.: 30 de fevereiro)', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    await expect(
      tool.invoke(
        { de: '2026-02-30' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(salesService.findAll).not.toHaveBeenCalled();
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const salesService = buildSalesService();
    const tool = createConsultarVendasTool(salesService);

    await expect(tool.invoke({}, {})).rejects.toThrow('businessId ausente');
    expect(salesService.findAll).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const salesService = {
      findAll: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as SalesService;
    const tool = createConsultarVendasTool(salesService);

    await expect(
      tool.invoke({}, { configurable: { businessId: 'biz-1' } }),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
