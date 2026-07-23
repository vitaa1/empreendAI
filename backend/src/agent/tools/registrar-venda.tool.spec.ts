import { ConflictException } from '@nestjs/common';
import { PaymentType } from '../../sales/enums/payment-type.enum';
import { SalesService } from '../../sales/sales.service';
import { createRegistrarVendaTool } from './registrar-venda.tool';

const PRODUCT_ID = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_ID = '11111111-1111-4111-8111-111111111111';

describe('createRegistrarVendaTool', () => {
  const buildSalesService = () =>
    ({
      create: jest.fn().mockResolvedValue({
        id: 'sale-1',
        customerId: null,
        total: 65,
        paymentType: PaymentType.PIX,
        createdAt: new Date('2026-07-23T00:00:00Z'),
        items: [
          {
            id: 'item-1',
            productId: PRODUCT_ID,
            productName: 'Coxinha',
            quantity: 10,
            unitPrice: 6.5,
          },
        ],
      }),
    }) as unknown as SalesService;

  it('chama o SalesService com o businessId do config e os dados traduzidos do português', async () => {
    const salesService = buildSalesService();
    const tool = createRegistrarVendaTool(salesService);

    const result = await tool.invoke(
      {
        formaPagamento: PaymentType.PIX,
        itens: [{ produtoId: PRODUCT_ID, quantidade: 10 }],
      },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.create).toHaveBeenCalledWith('biz-1', {
      customerId: undefined,
      paymentType: 'PIX',
      items: [{ productId: PRODUCT_ID, quantity: 10 }],
    });
    expect(result).toEqual(
      expect.objectContaining({ id: 'sale-1', total: 65 }),
    );
  });

  it('repassa o clienteId quando informado', async () => {
    const salesService = buildSalesService();
    const tool = createRegistrarVendaTool(salesService);

    await tool.invoke(
      {
        clienteId: CUSTOMER_ID,
        formaPagamento: PaymentType.CASH,
        itens: [{ produtoId: PRODUCT_ID, quantidade: 1 }],
      },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(salesService.create).toHaveBeenCalledWith('biz-1', {
      customerId: CUSTOMER_ID,
      paymentType: 'CASH',
      items: [{ productId: PRODUCT_ID, quantity: 1 }],
    });
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const salesService = buildSalesService();
    const tool = createRegistrarVendaTool(salesService);

    await expect(
      tool.invoke(
        {
          formaPagamento: PaymentType.PIX,
          itens: [{ produtoId: PRODUCT_ID, quantidade: 1 }],
        },
        {},
      ),
    ).rejects.toThrow('businessId ausente');
    expect(salesService.create).not.toHaveBeenCalled();
  });

  it('propaga o erro do Service (ex.: estoque insuficiente) para o chamador', async () => {
    const salesService = {
      create: jest
        .fn()
        .mockRejectedValue(
          new ConflictException(
            'Estoque insuficiente para o produto "Coxinha"',
          ),
        ),
    } as unknown as SalesService;
    const tool = createRegistrarVendaTool(salesService);

    await expect(
      tool.invoke(
        {
          formaPagamento: PaymentType.PIX,
          itens: [{ produtoId: PRODUCT_ID, quantidade: 999 }],
        },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Estoque insuficiente');
  });

  it('genericiza erro que não seja uma HttpException curada (ex.: erro cru do Prisma)', async () => {
    const salesService = {
      create: jest.fn().mockRejectedValue(new Error('Numeric field overflow')),
    } as unknown as SalesService;
    const tool = createRegistrarVendaTool(salesService);

    await expect(
      tool.invoke(
        {
          formaPagamento: PaymentType.PIX,
          itens: [{ produtoId: PRODUCT_ID, quantidade: 1 }],
        },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
