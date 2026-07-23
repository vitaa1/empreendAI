import { ExpensesService } from '../../finance/expenses.service';
import { createRegistrarDespesaTool } from './registrar-despesa.tool';

describe('createRegistrarDespesaTool', () => {
  const buildExpensesService = () =>
    ({
      create: jest.fn().mockResolvedValue({
        id: 'exp-1',
        description: 'Aluguel',
        amount: 500,
        category: 'Fixas',
        dueDate: null,
        paid: false,
        createdAt: new Date('2026-07-23T00:00:00Z'),
      }),
    }) as unknown as ExpensesService;

  it('chama o ExpensesService com o businessId do config e os dados traduzidos do português', async () => {
    const expensesService = buildExpensesService();
    const tool = createRegistrarDespesaTool(expensesService);

    const result = await tool.invoke(
      { descricao: 'Aluguel', valor: 500, categoria: 'Fixas' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(expensesService.create).toHaveBeenCalledWith('biz-1', {
      description: 'Aluguel',
      amount: 500,
      category: 'Fixas',
      dueDate: undefined,
      paid: undefined,
    });
    expect(result).toEqual(
      expect.objectContaining({ id: 'exp-1', amount: 500 }),
    );
  });

  it('chama o ExpensesService só com os campos obrigatórios quando os opcionais não são informados', async () => {
    const expensesService = buildExpensesService();
    const tool = createRegistrarDespesaTool(expensesService);

    await tool.invoke(
      { descricao: 'Compra de embalagens', valor: 30 },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(expensesService.create).toHaveBeenCalledWith('biz-1', {
      description: 'Compra de embalagens',
      amount: 30,
      category: undefined,
      dueDate: undefined,
      paid: undefined,
    });
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const expensesService = buildExpensesService();
    const tool = createRegistrarDespesaTool(expensesService);

    await expect(
      tool.invoke({ descricao: 'Aluguel', valor: 500 }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(expensesService.create).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const expensesService = {
      create: jest.fn().mockRejectedValue(new Error('Numeric field overflow')),
    } as unknown as ExpensesService;
    const tool = createRegistrarDespesaTool(expensesService);

    await expect(
      tool.invoke(
        { descricao: 'Aluguel', valor: 500 },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
