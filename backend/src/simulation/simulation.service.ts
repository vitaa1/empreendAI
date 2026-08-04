import { BadRequestException, Injectable } from '@nestjs/common';
import { IndicatorsService } from '../finance/indicators.service';

// Mesmo regex de month.schema.ts (camada de agente) e de IndicatorsQueryDto
// (camada REST) — o projeto já duplica essa validação por camada em vez de
// compartilhar um util; este Service não tem controller nem DTO, então essa
// é a única fronteira de entrada dele e precisa validar por conta própria.
const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

// Além de -100% (preço ou despesa não pode negativar), o teto de 500%
// existe para recusar um fat-finger antes de ele virar uma projeção
// apresentada como fato — não é limite de negócio, é sanidade de entrada.
// Exportadas para o schema Zod da tool (simular-cenario.tool.ts) reusar em
// vez de duplicar os números — divergir os dois faria a tool aceitar (ou
// rejeitar) uma faixa diferente da que o Service realmente aplica.
export const MIN_CHANGE_PERCENT = -100;
export const MAX_CHANGE_PERCENT = 500;

export interface SimulateScenarioInput {
  month: string;
  priceChangePercent?: number;
  expenseChangePercent?: number;
}

export interface ScenarioFiguresDto {
  grossRevenue: number;
  totalExpenses: number;
  profit: number;
  profitMargin: number;
}

export interface SimulationResultDto {
  month: string;
  baseline: ScenarioFiguresDto;
  projected: ScenarioFiguresDto;
  difference: ScenarioFiguresDto;
  assumption: string;
}

function buildFigures(
  grossRevenue: number,
  totalExpenses: number,
): ScenarioFiguresDto {
  const profit = grossRevenue - totalExpenses;
  const profitMargin = grossRevenue > 0 ? (profit / grossRevenue) * 100 : 0;
  return { grossRevenue, totalExpenses, profit, profitMargin };
}

@Injectable()
export class SimulationService {
  constructor(private readonly indicatorsService: IndicatorsService) {}

  async simulateScenario(
    businessId: string,
    input: SimulateScenarioInput,
  ): Promise<SimulationResultDto> {
    this.validate(input);

    const { salesRevenue, otherRevenue, totalExpenses } =
      await this.indicatorsService.getRevenueBreakdown(businessId, input.month);

    const baseline = buildFigures(salesRevenue + otherRevenue, totalExpenses);

    // Só a receita de venda reage ao preço — "outras receitas" não tem
    // preço próprio para reagir. Volume de vendas é mantido constante: é a
    // premissa que o agente é obrigado a enunciar (analyst.md).
    const projectedSalesRevenue =
      salesRevenue * (1 + (input.priceChangePercent ?? 0) / 100);
    const projectedGrossRevenue = projectedSalesRevenue + otherRevenue;
    const projectedExpenses =
      totalExpenses * (1 + (input.expenseChangePercent ?? 0) / 100);

    const projected = buildFigures(projectedGrossRevenue, projectedExpenses);

    const difference: ScenarioFiguresDto = {
      grossRevenue: projected.grossRevenue - baseline.grossRevenue,
      totalExpenses: projected.totalExpenses - baseline.totalExpenses,
      profit: projected.profit - baseline.profit,
      profitMargin: projected.profitMargin - baseline.profitMargin,
    };

    return {
      month: input.month,
      baseline,
      projected,
      difference,
      // A premissa enuncia as DUAS coisas que a projeção assume. O escopo era
      // o buraco: o reajuste incide sobre toda a receita de venda do mês, e
      // sem dizer isso, "e se eu aumentar o preço do bolo em 10%?" volta como
      // +10% no faturamento inteiro — errado por um fator igual à participação
      // do bolo nas vendas, com aparência de número exato.
      assumption:
        'Projeção assume volume de vendas e outras receitas constantes — não modela como a demanda reagiria à mudança de preço. O reajuste de preço é aplicado a todos os produtos: não é possível simular a mudança de preço de um produto isolado.',
    };
  }

  private validate(input: SimulateScenarioInput): void {
    if (!MONTH_REGEX.test(input.month)) {
      throw new BadRequestException('Mês deve estar no formato YYYY-MM');
    }
    if (
      input.priceChangePercent === undefined &&
      input.expenseChangePercent === undefined
    ) {
      throw new BadRequestException(
        'Informe ao menos uma variação: de preço ou de despesa',
      );
    }
    this.validateRange('priceChangePercent', input.priceChangePercent);
    this.validateRange('expenseChangePercent', input.expenseChangePercent);
  }

  private validateRange(
    field: 'priceChangePercent' | 'expenseChangePercent',
    value: number | undefined,
  ): void {
    if (value === undefined) return;
    if (value < MIN_CHANGE_PERCENT || value > MAX_CHANGE_PERCENT) {
      throw new BadRequestException(
        `${field} deve estar entre ${MIN_CHANGE_PERCENT} e ${MAX_CHANGE_PERCENT}`,
      );
    }
  }
}
