import { CustomersService } from '../../customers/customers.service';
import { createConsultarClientesTool } from './consultar-clientes.tool';

describe('createConsultarClientesTool', () => {
  const buildCustomersService = () =>
    ({
      findAll: jest.fn().mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
      }),
    }) as unknown as CustomersService;

  it('chama o CustomersService com o businessId do config e a busca informada', async () => {
    const customersService = buildCustomersService();
    const tool = createConsultarClientesTool(customersService);

    const result = await tool.invoke(
      { busca: 'maria' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(customersService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      search: 'maria',
    });
    expect(result).toEqual(expect.objectContaining({ items: [], total: 0 }));
  });

  it('chama o CustomersService sem filtro quando nenhuma busca é informada', async () => {
    const customersService = buildCustomersService();
    const tool = createConsultarClientesTool(customersService);

    await tool.invoke({}, { configurable: { businessId: 'biz-1' } });

    expect(customersService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      search: undefined,
    });
  });

  it('repassa a página informada para o CustomersService (paginação real)', async () => {
    const customersService = buildCustomersService();
    const tool = createConsultarClientesTool(customersService);

    await tool.invoke({ pagina: 2 }, { configurable: { businessId: 'biz-1' } });

    expect(customersService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 2,
      limit: 20,
      search: undefined,
    });
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const customersService = buildCustomersService();
    const tool = createConsultarClientesTool(customersService);

    await expect(tool.invoke({}, {})).rejects.toThrow('businessId ausente');
    expect(customersService.findAll).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const customersService = {
      findAll: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as CustomersService;
    const tool = createConsultarClientesTool(customersService);

    await expect(
      tool.invoke({}, { configurable: { businessId: 'biz-1' } }),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
