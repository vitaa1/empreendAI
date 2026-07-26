import { ProductsService } from '../../products/products.service';
import { createConsultarProdutosTool } from './consultar-produtos.tool';

describe('createConsultarProdutosTool', () => {
  const buildProductsService = () =>
    ({
      findAll: jest.fn().mockResolvedValue({
        items: [],
        total: 0,
        page: 1,
        limit: 20,
      }),
    }) as unknown as ProductsService;

  it('chama o ProductsService com o businessId do config e a busca informada', async () => {
    const productsService = buildProductsService();
    const tool = createConsultarProdutosTool(productsService);

    const result = await tool.invoke(
      { busca: 'coxinha' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(productsService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      search: 'coxinha',
      stockBelow: undefined,
    });
    expect(result).toEqual(expect.objectContaining({ items: [], total: 0 }));
  });

  it('filtra por estoqueAbaixoDe, mapeando para stockBelow no Service', async () => {
    const productsService = buildProductsService();
    const tool = createConsultarProdutosTool(productsService);

    await tool.invoke(
      { estoqueAbaixoDe: 5 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(productsService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 1,
      limit: 20,
      search: undefined,
      stockBelow: 5,
    });
  });

  it('repassa a página informada para o ProductsService (paginação real)', async () => {
    const productsService = buildProductsService();
    const tool = createConsultarProdutosTool(productsService);

    await tool.invoke({ pagina: 2 }, { configurable: { businessId: 'biz-1' } });

    expect(productsService.findAll).toHaveBeenCalledWith('biz-1', {
      page: 2,
      limit: 20,
      search: undefined,
      stockBelow: undefined,
    });
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const productsService = buildProductsService();
    const tool = createConsultarProdutosTool(productsService);

    await expect(tool.invoke({}, {})).rejects.toThrow('businessId ausente');
    expect(productsService.findAll).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const productsService = {
      findAll: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as ProductsService;
    const tool = createConsultarProdutosTool(productsService);

    await expect(
      tool.invoke({}, { configurable: { businessId: 'biz-1' } }),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
