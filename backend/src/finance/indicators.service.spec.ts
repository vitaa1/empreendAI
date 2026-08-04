import { Test } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { IndicatorsService } from './indicators.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('IndicatorsService', () => {
  let service: IndicatorsService;
  let prisma: {
    sale: { aggregate: jest.Mock };
    otherRevenue: { aggregate: jest.Mock };
    expense: { aggregate: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      sale: { aggregate: jest.fn() },
      otherRevenue: { aggregate: jest.fn() },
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
    prisma.otherRevenue.aggregate.mockResolvedValue({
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
    prisma.otherRevenue.aggregate.mockResolvedValue({ _sum: { amount: null } });
    prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });

    const result = await service.getIndicators(BUSINESS_ID, '2026-07');

    expect(result.grossRevenue).toBe(0);
    expect(result.profitMargin).toBe(0);
  });

  it('filtra o período do mês em UTC, do dia 1 ao início do mês seguinte', async () => {
    prisma.sale.aggregate.mockResolvedValue({ _sum: { total: null } });
    prisma.otherRevenue.aggregate.mockResolvedValue({ _sum: { amount: null } });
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

  describe('getRevenueBreakdown', () => {
    it('separa receita de venda de outras receitas, e despesa do período', async () => {
      prisma.sale.aggregate.mockResolvedValue({
        _sum: { total: new Prisma.Decimal('700') },
      });
      prisma.otherRevenue.aggregate.mockResolvedValue({
        _sum: { amount: new Prisma.Decimal('300') },
      });
      prisma.expense.aggregate.mockResolvedValue({
        _sum: { amount: new Prisma.Decimal('400') },
      });

      const result = await service.getRevenueBreakdown(BUSINESS_ID, '2026-07');

      expect(result).toEqual({
        salesRevenue: 700,
        otherRevenue: 300,
        totalExpenses: 400,
      });
    });

    // Regime de caixa (docs/adr/0001): Conta a Pagar não é Despesa e não pode
    // entrar no Lucro. A soma de vendas e outras receitas não filtra por
    // pagamento — só a de despesa.
    it('soma apenas despesas pagas, deixando conta a pagar de fora', async () => {
      prisma.sale.aggregate.mockResolvedValue({ _sum: { total: null } });
      prisma.otherRevenue.aggregate.mockResolvedValue({
        _sum: { amount: null },
      });
      prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });

      await service.getRevenueBreakdown(BUSINESS_ID, '2026-08');

      const expenseArgs = prisma.expense.aggregate.mock.calls[0][0] as {
        where: { paid?: boolean };
      };
      expect(expenseArgs.where.paid).toBe(true);

      const saleArgs = prisma.sale.aggregate.mock.calls[0][0] as {
        where: { paid?: boolean };
      };
      expect(saleArgs.where.paid).toBeUndefined();
    });

    it('devolve zero em cada parcela quando não há lançamento no mês, evitando NaN', async () => {
      prisma.sale.aggregate.mockResolvedValue({ _sum: { total: null } });
      prisma.otherRevenue.aggregate.mockResolvedValue({
        _sum: { amount: null },
      });
      prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });

      const result = await service.getRevenueBreakdown(BUSINESS_ID, '2026-07');

      expect(result).toEqual({
        salesRevenue: 0,
        otherRevenue: 0,
        totalExpenses: 0,
      });
    });
  });

  describe('calculateGoalProgress', () => {
    const mockGrossRevenue = (total: string, otherRevenue: string) => {
      prisma.sale.aggregate.mockResolvedValue({
        _sum: { total: new Prisma.Decimal(total) },
      });
      prisma.otherRevenue.aggregate.mockResolvedValue({
        _sum: { amount: new Prisma.Decimal(otherRevenue) },
      });
      prisma.expense.aggregate.mockResolvedValue({ _sum: { amount: null } });
    };

    it('calcula o progresso parcial em relação à meta, reaproveitando getIndicators', async () => {
      mockGrossRevenue('600', '0');

      const result = await service.calculateGoalProgress(
        BUSINESS_ID,
        '2026-07',
        1000,
      );

      expect(result).toEqual({
        month: '2026-07',
        targetRevenue: 1000,
        grossRevenue: 600,
        progressPercentage: 60,
        remainingToTarget: 400,
        achieved: false,
      });
    });

    it('marca a meta como atingida quando o faturamento é igual ao alvo', async () => {
      mockGrossRevenue('1000', '0');

      const result = await service.calculateGoalProgress(
        BUSINESS_ID,
        '2026-07',
        1000,
      );

      expect(result.achieved).toBe(true);
      expect(result.progressPercentage).toBe(100);
      expect(result.remainingToTarget).toBe(0);
    });

    it('limita remainingToTarget a 0 quando a meta é ultrapassada, mas mostra o percentual real', async () => {
      mockGrossRevenue('1200', '0');

      const result = await service.calculateGoalProgress(
        BUSINESS_ID,
        '2026-07',
        1000,
      );

      expect(result.achieved).toBe(true);
      expect(result.progressPercentage).toBe(120);
      expect(result.remainingToTarget).toBe(0);
    });

    it('lança erro quando a meta informada é negativa', async () => {
      await expect(
        service.calculateGoalProgress(BUSINESS_ID, '2026-07', -100),
      ).rejects.toThrow('Meta de faturamento deve ser positiva');
    });

    it('lança erro quando a meta informada é 0', async () => {
      await expect(
        service.calculateGoalProgress(BUSINESS_ID, '2026-07', 0),
      ).rejects.toThrow('Meta de faturamento deve ser positiva');
    });
  });
});
