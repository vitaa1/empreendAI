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

export interface RevenueBreakdownDto {
  salesRevenue: number;
  otherRevenue: number;
  totalExpenses: number;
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

  // Separado de getIndicators porque a simulação de cenário (Fase 4) precisa
  // reagir só à receita de venda quando o preço muda — "outras receitas" não
  // tem preço, então somá-las de saída (como getIndicators faz) esconderia
  // a única parcela que a simulação pode legitimamente projetar.
  async getRevenueBreakdown(
    businessId: string,
    month: string,
  ): Promise<RevenueBreakdownDto> {
    const { start, end } = getMonthRangeUTC(month);
    const period = { businessId, createdAt: { gte: start, lt: end } };

    const [
      salesAggregate,
      otherRevenuesAggregate,
      expensesAggregate,
      reversalsAggregate,
    ] = await Promise.all([
        this.prisma.sale.aggregate({ where: period, _sum: { total: true } }),
        this.prisma.otherRevenue.aggregate({
          where: period,
          _sum: { amount: true },
        }),
        // Regime de caixa: só despesa paga entra no Lucro. Uma Conta a Pagar
        // (paid: false) é obrigação assumida cujo dinheiro não saiu — contá-la
        // devolveria ao usuário um "quanto sobrou" que não corresponde a
        // dinheiro nenhum que ele possa contar. Ver docs/adr/0001.
        // O filtro pega carona no índice (businessId, createdAt) já existente:
        // é um predicado a mais no mesmo aggregate, não uma query nova.
        this.prisma.expense.aggregate({
          where: { ...period, paid: true },
          _sum: { amount: true },
        }),
        // Estorno é retroativo: reduz o faturamento do mês da venda original.
        // Por isso o filtro é `attributedAt`, não `createdAt` — usar a data em
        // que o erro foi percebido jogaria a correção no mês errado.
        // `businessId` e `amount` são denormalizados no Reversal justamente
        // para esta agregação sair sem JOIN até Sale. Ver docs/adr/0002.
        this.prisma.reversal.aggregate({
          where: {
            businessId,
            attributedAt: { gte: start, lt: end },
          },
          _sum: { amount: true },
        }),
      ]);

    // Piso em zero é defensivo e, pelo invariante, inalcançável: todo estorno
    // é limitado pela quantidade do item que vendeu, e herda a data da própria
    // venda — então a soma de estornos de um mês nunca passa a de vendas dele.
    const salesRevenue = Math.max(
      Number(salesAggregate._sum.total ?? 0) -
        Number(reversalsAggregate._sum.amount ?? 0),
      0,
    );

    return {
      salesRevenue,
      otherRevenue: Number(otherRevenuesAggregate._sum.amount ?? 0),
      totalExpenses: Number(expensesAggregate._sum.amount ?? 0),
    };
  }

  async getIndicators(
    businessId: string,
    month: string,
  ): Promise<IndicatorsDto> {
    const { salesRevenue, otherRevenue, totalExpenses } =
      await this.getRevenueBreakdown(businessId, month);

    const grossRevenue = salesRevenue + otherRevenue;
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
