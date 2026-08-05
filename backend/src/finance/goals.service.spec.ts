import { Test } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { GoalsService, MAX_TARGET_REVENUE } from './goals.service';
import { IndicatorsService } from './indicators.service';
import { PrismaService } from '../prisma/prisma.service';

const BUSINESS_ID = 'biz-1';

describe('GoalsService', () => {
  let service: GoalsService;
  let prisma: { goal: { upsert: jest.Mock; findUnique: jest.Mock } };
  let indicators: { calculateGoalProgress: jest.Mock };

  beforeEach(async () => {
    prisma = { goal: { upsert: jest.fn(), findUnique: jest.fn() } };
    indicators = { calculateGoalProgress: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      providers: [
        GoalsService,
        { provide: PrismaService, useValue: prisma },
        { provide: IndicatorsService, useValue: indicators },
      ],
    }).compile();

    service = moduleRef.get(GoalsService);
  });

  describe('set', () => {
    it('grava a meta do mês com upsert, sem ler antes', async () => {
      prisma.goal.upsert.mockResolvedValue({
        id: 'goal-1',
        businessId: BUSINESS_ID,
        month: '2026-08',
        targetRevenue: new Prisma.Decimal('5000'),
      });

      const result = await service.set(BUSINESS_ID, '2026-08', 5000);

      expect(result).toEqual({ month: '2026-08', targetRevenue: 5000 });

      const args = prisma.goal.upsert.mock.calls[0][0] as {
        where: { businessId_month: { businessId: string; month: string } };
        create: { businessId: string; month: string; targetRevenue: number };
        update: { targetRevenue: number };
      };
      // A chave composta é o que torna o upsert atômico — sem ela seria
      // SELECT + INSERT/UPDATE, com corrida entre os dois.
      expect(args.where.businessId_month).toEqual({
        businessId: BUSINESS_ID,
        month: '2026-08',
      });
      expect(args.create.targetRevenue).toBe(5000);
      expect(args.update.targetRevenue).toBe(5000);
    });

    it('recusa meta zero ou negativa', async () => {
      await expect(service.set(BUSINESS_ID, '2026-08', 0)).rejects.toThrow(
        BadRequestException,
      );
      await expect(service.set(BUSINESS_ID, '2026-08', -10)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.goal.upsert).not.toHaveBeenCalled();
    });

    // A coluna é Decimal(10,2): sem teto aqui, um valor acima da faixa chega
    // ao Prisma e estoura como erro de banco — 500 para o que é, na verdade,
    // entrada inválida. O limite mora no Service porque a tool `definirMeta`
    // também chama por aqui, sem passar pelo DTO do controller.
    it('recusa meta acima do que a coluna comporta', async () => {
      await expect(
        service.set(BUSINESS_ID, '2026-08', MAX_TARGET_REVENUE + 0.01),
      ).rejects.toThrow(BadRequestException);
      await expect(service.set(BUSINESS_ID, '2026-08', 1e20)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.goal.upsert).not.toHaveBeenCalled();
    });

    it('aceita a meta exatamente no teto', async () => {
      prisma.goal.upsert.mockResolvedValue({
        id: 'goal-1',
        businessId: BUSINESS_ID,
        month: '2026-08',
        targetRevenue: new Prisma.Decimal(MAX_TARGET_REVENUE),
      });

      await expect(
        service.set(BUSINESS_ID, '2026-08', MAX_TARGET_REVENUE),
      ).resolves.toEqual({
        month: '2026-08',
        targetRevenue: MAX_TARGET_REVENUE,
      });
    });
  });

  describe('getProgress', () => {
    it('devolve defined: false quando não há meta do mês, em vez de supor um valor', async () => {
      prisma.goal.findUnique.mockResolvedValue(null);

      const result = await service.getProgress(BUSINESS_ID, '2026-08');

      expect(result).toEqual({ defined: false, month: '2026-08' });
      expect(indicators.calculateGoalProgress).not.toHaveBeenCalled();
    });

    it('delega o cálculo ao IndicatorsService usando a meta persistida', async () => {
      prisma.goal.findUnique.mockResolvedValue({
        id: 'goal-1',
        businessId: BUSINESS_ID,
        month: '2026-08',
        targetRevenue: new Prisma.Decimal('5000'),
      });
      indicators.calculateGoalProgress.mockResolvedValue({
        month: '2026-08',
        targetRevenue: 5000,
        grossRevenue: 2000,
        progressPercentage: 40,
        remainingToTarget: 3000,
        achieved: false,
      });

      const result = await service.getProgress(BUSINESS_ID, '2026-08');

      expect(indicators.calculateGoalProgress).toHaveBeenCalledWith(
        BUSINESS_ID,
        '2026-08',
        5000,
      );
      expect(result).toEqual({
        defined: true,
        month: '2026-08',
        targetRevenue: 5000,
        grossRevenue: 2000,
        progressPercentage: 40,
        remainingToTarget: 3000,
        achieved: false,
      });
    });

    it('isola a busca por businessId e mês', async () => {
      prisma.goal.findUnique.mockResolvedValue(null);

      await service.getProgress(BUSINESS_ID, '2026-08');

      const args = prisma.goal.findUnique.mock.calls[0][0] as {
        where: { businessId_month: { businessId: string; month: string } };
      };
      expect(args.where.businessId_month).toEqual({
        businessId: BUSINESS_ID,
        month: '2026-08',
      });
    });
  });
});
