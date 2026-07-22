import { Test } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SalesService } from './sales.service';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentType } from './enums/payment-type.enum';

const BUSINESS_ID = 'biz-1';

describe('SalesService', () => {
  let service: SalesService;
  let tx: {
    customer: { findFirst: jest.Mock };
    product: { findMany: jest.Mock; updateMany: jest.Mock };
    sale: { create: jest.Mock };
  };
  let prisma: {
    $transaction: jest.Mock;
    sale: { findMany: jest.Mock; count: jest.Mock; findFirst: jest.Mock };
  };

  beforeEach(async () => {
    tx = {
      customer: { findFirst: jest.fn() },
      product: { findMany: jest.fn(), updateMany: jest.fn() },
      sale: { create: jest.fn() },
    };

    prisma = {
      $transaction: jest.fn((callback: (tx: unknown) => unknown) =>
        callback(tx),
      ),
      sale: { findMany: jest.fn(), count: jest.fn(), findFirst: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [SalesService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = moduleRef.get(SalesService);
  });

  describe('create', () => {
    it('calcula o total a partir dos itens e decrementa o estoque de cada produto', async () => {
      tx.product.findMany.mockResolvedValue([
        {
          id: 'prod-1',
          businessId: BUSINESS_ID,
          name: 'Produto A',
          price: new Prisma.Decimal('10'),
        },
        {
          id: 'prod-2',
          businessId: BUSINESS_ID,
          name: 'Produto B',
          price: new Prisma.Decimal('5'),
        },
      ]);
      tx.product.updateMany.mockResolvedValue({ count: 1 });
      tx.sale.create.mockResolvedValue({
        id: 'sale-1',
        customerId: null,
        total: new Prisma.Decimal('25'),
        paymentType: PaymentType.CASH,
        createdAt: new Date('2026-07-21T00:00:00.000Z'),
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            quantity: 2,
            unitPrice: new Prisma.Decimal('10'),
            product: { name: 'Produto A' },
          },
          {
            id: 'item-2',
            productId: 'prod-2',
            quantity: 1,
            unitPrice: new Prisma.Decimal('5'),
            product: { name: 'Produto B' },
          },
        ],
      });

      const result = await service.create(BUSINESS_ID, {
        paymentType: PaymentType.CASH,
        items: [
          { productId: 'prod-1', quantity: 2 },
          { productId: 'prod-2', quantity: 1 },
        ],
      });

      expect(result.total).toBe(25);
      expect(result.items).toEqual([
        {
          id: 'item-1',
          productId: 'prod-1',
          productName: 'Produto A',
          quantity: 2,
          unitPrice: 10,
        },
        {
          id: 'item-2',
          productId: 'prod-2',
          productName: 'Produto B',
          quantity: 1,
          unitPrice: 5,
        },
      ]);

      expect(tx.product.updateMany).toHaveBeenCalledWith({
        where: { id: 'prod-1', businessId: BUSINESS_ID, stock: { gte: 2 } },
        data: { stock: { decrement: 2 } },
      });

      const createArgs = tx.sale.create.mock.calls[0][0] as {
        data: { total: Prisma.Decimal };
      };
      expect(Number(createArgs.data.total)).toBe(25);
    });

    it('lança NotFoundException quando um produto não existe ou não é do tenant', async () => {
      tx.product.findMany.mockResolvedValue([]);

      await expect(
        service.create(BUSINESS_ID, {
          paymentType: PaymentType.CASH,
          items: [{ productId: 'prod-x', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(tx.sale.create).not.toHaveBeenCalled();
    });

    it('lança ConflictException quando o estoque é insuficiente', async () => {
      tx.product.findMany.mockResolvedValue([
        {
          id: 'prod-1',
          businessId: BUSINESS_ID,
          name: 'Produto A',
          price: new Prisma.Decimal('10'),
        },
      ]);
      tx.product.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.create(BUSINESS_ID, {
          paymentType: PaymentType.CASH,
          items: [{ productId: 'prod-1', quantity: 100 }],
        }),
      ).rejects.toThrow(ConflictException);
      expect(tx.sale.create).not.toHaveBeenCalled();
    });

    it('lança NotFoundException quando o cliente informado não é do tenant', async () => {
      tx.customer.findFirst.mockResolvedValue(null);

      await expect(
        service.create(BUSINESS_ID, {
          customerId: 'cust-x',
          paymentType: PaymentType.CASH,
          items: [{ productId: 'prod-1', quantity: 1 }],
        }),
      ).rejects.toThrow(NotFoundException);
      expect(tx.product.findMany).not.toHaveBeenCalled();
      expect(tx.sale.create).not.toHaveBeenCalled();
    });

    it('associa a venda ao cliente quando o customerId informado é do tenant', async () => {
      tx.customer.findFirst.mockResolvedValue({
        id: 'cust-1',
        businessId: BUSINESS_ID,
      });
      tx.product.findMany.mockResolvedValue([
        {
          id: 'prod-1',
          businessId: BUSINESS_ID,
          name: 'Produto A',
          price: new Prisma.Decimal('10'),
        },
      ]);
      tx.product.updateMany.mockResolvedValue({ count: 1 });
      tx.sale.create.mockResolvedValue({
        id: 'sale-1',
        customerId: 'cust-1',
        total: new Prisma.Decimal('10'),
        paymentType: PaymentType.CASH,
        createdAt: new Date('2026-07-21T00:00:00.000Z'),
        items: [
          {
            id: 'item-1',
            productId: 'prod-1',
            quantity: 1,
            unitPrice: new Prisma.Decimal('10'),
            product: { name: 'Produto A' },
          },
        ],
      });

      const result = await service.create(BUSINESS_ID, {
        customerId: 'cust-1',
        paymentType: PaymentType.CASH,
        items: [{ productId: 'prod-1', quantity: 1 }],
      });

      expect(tx.customer.findFirst).toHaveBeenCalledWith({
        where: { id: 'cust-1', businessId: BUSINESS_ID },
      });
      expect(result.customerId).toBe('cust-1');
    });
  });

  describe('findAll', () => {
    it('pagina e filtra por período e cliente', async () => {
      prisma.sale.findMany.mockResolvedValue([
        {
          id: 'sale-1',
          customerId: 'cust-1',
          total: new Prisma.Decimal('25'),
          paymentType: PaymentType.CASH,
          createdAt: new Date('2026-07-21T00:00:00.000Z'),
          items: [],
        },
      ]);
      prisma.sale.count.mockResolvedValue(1);

      const result = await service.findAll(BUSINESS_ID, {
        page: 1,
        limit: 20,
        from: '2026-07-01',
        to: '2026-07-31',
        customerId: 'cust-1',
      });

      expect(result.total).toBe(1);
      expect(result.items[0].total).toBe(25);

      const findManyArgs = prisma.sale.findMany.mock.calls[0][0] as {
        where: { businessId: string; customerId?: string };
      };
      expect(findManyArgs.where.businessId).toBe(BUSINESS_ID);
      expect(findManyArgs.where.customerId).toBe('cust-1');
    });

    it('lista sem aplicar filtros de período ou cliente quando nenhum é informado', async () => {
      prisma.sale.findMany.mockResolvedValue([]);
      prisma.sale.count.mockResolvedValue(0);

      await service.findAll(BUSINESS_ID, { page: 1, limit: 20 });

      const findManyArgs = prisma.sale.findMany.mock.calls[0][0] as {
        where: { businessId: string; customerId?: string; createdAt?: unknown };
      };
      expect(findManyArgs.where).toEqual({ businessId: BUSINESS_ID });
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando a venda não existe ou não é do tenant', async () => {
      prisma.sale.findFirst.mockResolvedValue(null);

      await expect(service.findOne(BUSINESS_ID, 'sale-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retorna a venda encontrada', async () => {
      prisma.sale.findFirst.mockResolvedValue({
        id: 'sale-1',
        customerId: null,
        total: new Prisma.Decimal('25'),
        paymentType: PaymentType.CASH,
        createdAt: new Date('2026-07-21T00:00:00.000Z'),
        items: [],
      });

      const result = await service.findOne(BUSINESS_ID, 'sale-1');

      expect(result.id).toBe('sale-1');
      expect(result.total).toBe(25);
    });
  });
});
