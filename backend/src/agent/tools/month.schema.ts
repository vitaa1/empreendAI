import { z } from 'zod';
import { MONTH_PATTERN } from '../../common/month.pattern';

// A regex vem de common/month.pattern.ts, compartilhada com os DTOs REST e o
// SimulationService: a tool e o controller precisam concordar sobre o que é um
// mês válido, senão o agente aceita um mês que a API recusa (ou o contrário).
export const monthSchema = z
  .string()
  .regex(MONTH_PATTERN, 'Mês deve estar no formato YYYY-MM')
  .describe('Mês no formato YYYY-MM');
