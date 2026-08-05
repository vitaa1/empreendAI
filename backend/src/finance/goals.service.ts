import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GoalProgressDto, IndicatorsService } from './indicators.service';

export interface GoalDto {
  month: string;
  targetRevenue: number;
}

export type GoalProgressResultDto =
  ({ defined: true } & GoalProgressDto) | { defined: false; month: string };

// Teto da coluna `Goal.targetRevenue`, declarada como Decimal(10, 2). Sem
// checar aqui, um valor acima da faixa só falharia no Prisma — erro de banco
// devolvido como 500, quando é entrada inválida do cliente (400).
export const MAX_TARGET_REVENUE = 99_999_999.99;

// Dono do conceito de Meta. O cálculo de progresso continua no
// IndicatorsService, que é puro — recebe o alvo e não sabe de persistência.
// Este service é quem busca a Meta e delega, para que IndicatorsService não
// ganhe dependência de Goal.
@Injectable()
export class GoalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly indicatorsService: IndicatorsService,
  ) {}

  async set(
    businessId: string,
    month: string,
    targetRevenue: number,
  ): Promise<GoalDto> {
    if (targetRevenue <= 0) {
      throw new BadRequestException('Meta de faturamento deve ser positiva');
    }
    // Validado no Service, e não só no DTO do controller: a tool `definirMeta`
    // chama por aqui sem passar por ele.
    if (targetRevenue > MAX_TARGET_REVENUE) {
      throw new BadRequestException(
        `Meta de faturamento deve ser no máximo ${MAX_TARGET_REVENUE}`,
      );
    }

    // Upsert em vez de ler-e-decidir: a chave composta (businessId, month)
    // resolve criação e atualização numa ida só, sem corrida.
    const goal = await this.prisma.goal.upsert({
      where: { businessId_month: { businessId, month } },
      create: { businessId, month, targetRevenue },
      update: { targetRevenue },
    });

    return { month: goal.month, targetRevenue: Number(goal.targetRevenue) };
  }

  async getProgress(
    businessId: string,
    month: string,
  ): Promise<GoalProgressResultDto> {
    const goal = await this.prisma.goal.findUnique({
      where: { businessId_month: { businessId, month } },
    });

    // Sem Meta definida não se inventa um alvo: quem pergunta recebe a
    // informação de que não há meta, e o agente pergunta em vez de supor.
    if (!goal) {
      return { defined: false, month };
    }

    const progress = await this.indicatorsService.calculateGoalProgress(
      businessId,
      month,
      Number(goal.targetRevenue),
    );

    return { defined: true, ...progress };
  }
}
