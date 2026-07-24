import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface IndicatorsDto {
  month: string;
  grossRevenue: number;
  totalExpenses: number;
  profit: number;
  profitMargin: number;
}

export interface GoalProgressDto {
  month: string;
  targetRevenue: number;
  grossRevenue: number;
  progressPercentage: number;
  remainingToTarget: number;
  achieved: boolean;
}

function getMonthRangeUTC(month: string): { start: Date; end: Date } {
  const [year, monthNumber] = month.split('-').map(Number);
  const start = new Date(Date.UTC(year, monthNumber - 1, 1));
  const end = new Date(Date.UTC(year, monthNumber, 1));
  return { start, end };
}

@Injectable()
export class IndicatorsService {
  constructor(private readonly prisma: PrismaService) {}

  async getIndicators(
    businessId: string,
    month: string,
  ): Promise<IndicatorsDto> {
    const { start, end } = getMonthRangeUTC(month);
    const period = { businessId, createdAt: { gte: start, lt: end } };

    const [salesAggregate, revenuesAggregate, expensesAggregate] =
      await Promise.all([
        this.prisma.sale.aggregate({ where: period, _sum: { total: true } }),
        this.prisma.revenue.aggregate({
          where: period,
          _sum: { amount: true },
        }),
        this.prisma.expense.aggregate({
          where: period,
          _sum: { amount: true },
        }),
      ]);

    const salesTotal = Number(salesAggregate._sum.total ?? 0);
    const otherRevenueTotal = Number(revenuesAggregate._sum.amount ?? 0);
    const grossRevenue = salesTotal + otherRevenueTotal;
    const totalExpenses = Number(expensesAggregate._sum.amount ?? 0);
    const profit = grossRevenue - totalExpenses;
    const profitMargin = grossRevenue > 0 ? (profit / grossRevenue) * 100 : 0;

    return { month, grossRevenue, totalExpenses, profit, profitMargin };
  }

  async calculateGoalProgress(
    businessId: string,
    month: string,
    targetRevenue: number,
  ): Promise<GoalProgressDto> {
    if (targetRevenue <= 0) {
      throw new BadRequestException('Meta de faturamento deve ser positiva');
    }

    const { grossRevenue } = await this.getIndicators(businessId, month);

    const progressPercentage = (grossRevenue / targetRevenue) * 100;
    const remainingToTarget = Math.max(targetRevenue - grossRevenue, 0);
    const achieved = grossRevenue >= targetRevenue;

    return {
      month,
      targetRevenue,
      grossRevenue,
      progressPercentage,
      remainingToTarget,
      achieved,
    };
  }
}
