import { IsNumber, IsPositive, Max } from 'class-validator';
import { MAX_TARGET_REVENUE } from '../goals.service';

export class SetGoalDto {
  // Positiva por definição: a Meta é sempre de Faturamento (CONTEXT.md), e
  // faturar zero ou menos não é objetivo que se persiga. O teto é o da coluna
  // Decimal(10,2). O GoalsService repete as duas checagens porque o agente o
  // chama pela tool `definirMeta`, sem passar por este DTO.
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  @Max(MAX_TARGET_REVENUE)
  targetRevenue: number;
}
