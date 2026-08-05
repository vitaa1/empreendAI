import { IsNumber, IsPositive } from 'class-validator';

export class SetGoalDto {
  // Positiva por definição: a Meta é sempre de Faturamento (CONTEXT.md), e
  // faturar zero ou menos não é objetivo que se persiga. O GoalsService repete
  // a checagem porque o agente o chama pela tool `definirMeta`, sem passar
  // por este DTO.
  @IsNumber({ maxDecimalPlaces: 2 })
  @IsPositive()
  targetRevenue: number;
}
