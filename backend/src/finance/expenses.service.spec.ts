import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ExpensesService } from './expenses.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('ExpensesService', () => {
  let service: ExpensesService;
  let prisma: {
    expense: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      expense: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        ExpensesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(ExpensesService);
  });

  describe('create', () => {
    it('cria uma despesa associada ao business informado', async () => {
      prisma.expense.create.mockResolvedValue({
        id: 'exp-1',
        businessId: BUSINESS_ID,
        description: 'Aluguel',
        amount: new Prisma.Decimal('500'),
        category: 'Fixas',
        dueDate: null,
        paid: false,
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.create(BUSINESS_ID, {
        description: 'Aluguel',
        amount: 500,
        category: 'Fixas',
      });

      expect(result.amount).toBe(500);
      expect(result.description).toBe('Aluguel');
      const createArgs = prisma.expense.create.mock.calls[0][0] as {
        data: { businessId: string };
      };
      expect(createArgs.data.businessId).toBe(BUSINESS_ID);
    });

    // Regime de caixa: "gastei" significa que o dinheiro saiu. Quem quer
    // registrar Conta a Pagar informa paid: false explicitamente.
    it('assume que a despesa já foi paga quando paid não é informado', async () => {
      prisma.expense.create.mockResolvedValue({
        id: 'exp-2',
        businessId: BUSINESS_ID,
        description: 'Gás',
        amount: new Prisma.Decimal('120'),
        category: null,
        dueDate: null,
        paid: true,
        createdAt: new Date('2026-08-01T00:00:00.000Z'),
      });

      await service.create(BUSINESS_ID, { description: 'Gás', amount: 120 });

      const createArgs = prisma.expense.create.mock.calls[0][0] as {
        data: { paid: boolean };
      };
      expect(createArgs.data.paid).toBe(true);
    });

    it('respeita paid: false quando informado, para registrar conta a pagar', async () => {
      prisma.expense.create.mockResolvedValue({
        id: 'exp-3',
        businessId: BUSINESS_ID,
        description: 'Farinha a prazo',
        amount: new Prisma.Decimal('200'),
        category: null,
        dueDate: null,
        paid: false,
        createdAt: new Date('2026-08-01T00:00:00.000Z'),
      });

      await service.create(BUSINESS_ID, {
        description: 'Farinha a prazo',
        amount: 200,
        paid: false,
      });

      const createArgs = prisma.expense.create.mock.calls[0][0] as {
        data: { paid: boolean };
      };
      expect(createArgs.data.paid).toBe(false);
    });
  });

  describe('findAll', () => {
    it('pagina e filtra por categoria e situação de pagamento', async () => {
      prisma.expense.findMany.mockResolvedValue([
        {
          id: 'exp-1',
          description: 'Aluguel',
          amount: new Prisma.Decimal('500'),
          category: 'Fixas',
          dueDate: null,
          paid: true,
          createdAt: new Date('2026-07-01T00:00:00.000Z'),
        },
      ]);
      prisma.expense.count.mockResolvedValue(1);

      const result = await service.findAll(BUSINESS_ID, {
        page: 1,
        limit: 20,
        category: 'Fixas',
        paid: true,
      });

      expect(result.total).toBe(1);
      expect(result.items[0].amount).toBe(500);

      const findManyArgs = prisma.expense.findMany.mock.calls[0][0] as {
        where: { businessId: string; category?: string; paid?: boolean };
      };
      expect(findManyArgs.where.businessId).toBe(BUSINESS_ID);
      expect(findManyArgs.where.category).toBe('Fixas');
      expect(findManyArgs.where.paid).toBe(true);
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando a despesa não existe ou não é do tenant', async () => {
      prisma.expense.findFirst.mockResolvedValue(null);

      await expect(service.findOne(BUSINESS_ID, 'exp-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retorna a despesa convertendo Decimal para number', async () => {
      prisma.expense.findFirst.mockResolvedValue({
        id: 'exp-1',
        description: 'Aluguel',
        amount: new Prisma.Decimal('500'),
        category: 'Fixas',
        dueDate: null,
        paid: false,
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.findOne(BUSINESS_ID, 'exp-1');

      expect(result.amount).toBe(500);
      expect(result.description).toBe('Aluguel');
    });
  });

  describe('update', () => {
    it('lança NotFoundException ao atualizar despesa de outro tenant', async () => {
      prisma.expense.findFirst.mockResolvedValue(null);

      await expect(
        service.update(BUSINESS_ID, 'exp-1', { paid: true }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.expense.update).not.toHaveBeenCalled();
    });

    it('atualiza os campos informados', async () => {
      prisma.expense.findFirst.mockResolvedValue({ id: 'exp-1' });
      prisma.expense.update.mockResolvedValue({
        id: 'exp-1',
        description: 'Aluguel',
        amount: new Prisma.Decimal('500'),
        category: 'Fixas',
        dueDate: null,
        paid: true,
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.update(BUSINESS_ID, 'exp-1', {
        paid: true,
      });

      expect(result.paid).toBe(true);
    });
  });

  describe('remove', () => {
    it('lança NotFoundException ao remover despesa de outro tenant', async () => {
      prisma.expense.findFirst.mockResolvedValue(null);

      await expect(service.remove(BUSINESS_ID, 'exp-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.expense.delete).not.toHaveBeenCalled();
    });

    it('remove a despesa quando pertence ao tenant', async () => {
      prisma.expense.findFirst.mockResolvedValue({ id: 'exp-1' });
      prisma.expense.delete.mockResolvedValue({ id: 'exp-1' });

      await service.remove(BUSINESS_ID, 'exp-1');

      expect(prisma.expense.delete).toHaveBeenCalledWith({
        where: { id: 'exp-1' },
      });
    });
  });
});
