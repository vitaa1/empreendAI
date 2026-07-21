import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { IndicatorsService } from './indicators.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('IndicatorsService', () => {
  let service: IndicatorsService;
  let prisma: {
    sale: { aggregate: jest.Mock };
    revenue: { aggregate: jest.Mock };
    expense: { aggregate: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      sale: { aggregate: jest.fn() },
      revenue: { aggregate: jest.fn() },
      expense: { aggregate: jest.fn() },
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        IndicatorsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = moduleRef.get(IndicatorsService);
  });

  it('calcula faturamento, despesa, lucro e margem do mês', async () => {
    prisma.sale.aggregate.mockResolvedValue({
      _sum: { total: new Prisma.Decimal('700') },
    });
    prisma.revenue.aggregate.mockResolvedValue({
      _sum: { amount: new Prisma.Decimal('300') },
    });
    prisma.expense.aggregate.mockResolvedValue({
      _sum: { amount: new Prisma.Decimal('400') },
    });

    const result = await service.getIndicators(BUSINESS_ID, '2026-07');

    expect(result).toEqual({
      month: '2026-07',
      grossRevenue: 1000,
      totalExpenses: 400,
      profit: 600,
      profitMargin: 60,
    });
  });

  it('retorna margem 0 quando não há faturamento, evitando NaN', async () => {
    prisma.sale.aggregate.mockResolvedValue({ _sum: { total: null } });
    prisma.revenue.aggregate.mockResolvedValue({ _sum: { amount: null } });
    prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });

    const result = await service.getIndicators(BUSINESS_ID, '2026-07');

    expect(result.grossRevenue).toBe(0);
    expect(result.profitMargin).toBe(0);
  });

  it('filtra o período do mês em UTC, do dia 1 ao início do mês seguinte', async () => {
    prisma.sale.aggregate.mockResolvedValue({ _sum: { total: null } });
    prisma.revenue.aggregate.mockResolvedValue({ _sum: { amount: null } });
    prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });

    await service.getIndicators(BUSINESS_ID, '2026-02');

    const args = prisma.sale.aggregate.mock.calls[0][0] as {
      where: { businessId: string; createdAt: { gte: Date; lt: Date } };
    };
    expect(args.where.businessId).toBe(BUSINESS_ID);
    expect(args.where.createdAt.gte.toISOString()).toBe(
      '2026-02-01T00:00:00.000Z',
    );
    expect(args.where.createdAt.lt.toISOString()).toBe(
      '2026-03-01T00:00:00.000Z',
    );
  });
});
