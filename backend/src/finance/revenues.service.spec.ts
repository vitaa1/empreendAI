import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RevenuesService } from './revenues.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('RevenuesService', () => {
  let service: RevenuesService;
  let prisma: {
    revenue: {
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
      revenue: {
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
        RevenuesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(RevenuesService);
  });

  describe('create', () => {
    it('cria uma receita associada ao business informado', async () => {
      prisma.revenue.create.mockResolvedValue({
        id: 'rev-1',
        businessId: BUSINESS_ID,
        description: 'Consultoria extra',
        amount: new Prisma.Decimal('300'),
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.create(BUSINESS_ID, {
        description: 'Consultoria extra',
        amount: 300,
      });

      expect(result.amount).toBe(300);
      const createArgs = prisma.revenue.create.mock.calls[0][0] as {
        data: { businessId: string };
      };
      expect(createArgs.data.businessId).toBe(BUSINESS_ID);
    });
  });

  describe('findAll', () => {
    it('pagina os resultados', async () => {
      prisma.revenue.findMany.mockResolvedValue([
        {
          id: 'rev-1',
          description: 'Consultoria extra',
          amount: new Prisma.Decimal('300'),
          createdAt: new Date('2026-07-01T00:00:00.000Z'),
        },
      ]);
      prisma.revenue.count.mockResolvedValue(1);

      const result = await service.findAll(BUSINESS_ID, {
        page: 1,
        limit: 20,
      });

      expect(result.total).toBe(1);
      expect(result.items[0].amount).toBe(300);
    });
  });

  describe('findOne', () => {
    it('lança NotFoundException quando a receita não existe ou não é do tenant', async () => {
      prisma.revenue.findFirst.mockResolvedValue(null);

      await expect(service.findOne(BUSINESS_ID, 'rev-x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('retorna a receita convertendo Decimal para number', async () => {
      prisma.revenue.findFirst.mockResolvedValue({
        id: 'rev-1',
        description: 'Consultoria extra',
        amount: new Prisma.Decimal('300'),
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.findOne(BUSINESS_ID, 'rev-1');

      expect(result.amount).toBe(300);
      expect(result.description).toBe('Consultoria extra');
    });
  });

  describe('update', () => {
    it('lança NotFoundException ao atualizar receita de outro tenant', async () => {
      prisma.revenue.findFirst.mockResolvedValue(null);

      await expect(
        service.update(BUSINESS_ID, 'rev-1', { amount: 400 }),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.revenue.update).not.toHaveBeenCalled();
    });

    it('atualiza os campos informados', async () => {
      prisma.revenue.findFirst.mockResolvedValue({ id: 'rev-1' });
      prisma.revenue.update.mockResolvedValue({
        id: 'rev-1',
        description: 'Consultoria extra',
        amount: new Prisma.Decimal('400'),
        createdAt: new Date('2026-07-01T00:00:00.000Z'),
      });

      const result = await service.update(BUSINESS_ID, 'rev-1', {
        amount: 400,
      });

      expect(result.amount).toBe(400);
    });
  });

  describe('remove', () => {
    it('lança NotFoundException ao remover receita de outro tenant', async () => {
      prisma.revenue.findFirst.mockResolvedValue(null);

      await expect(service.remove(BUSINESS_ID, 'rev-1')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.revenue.delete).not.toHaveBeenCalled();
    });

    it('remove a receita quando pertence ao tenant', async () => {
      prisma.revenue.findFirst.mockResolvedValue({ id: 'rev-1' });
      prisma.revenue.delete.mockResolvedValue({ id: 'rev-1' });

      await service.remove(BUSINESS_ID, 'rev-1');

      expect(prisma.revenue.delete).toHaveBeenCalledWith({
        where: { id: 'rev-1' },
      });
    });
  });
});
