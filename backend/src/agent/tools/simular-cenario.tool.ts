import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import {
  MAX_CHANGE_PERCENT,
  MIN_CHANGE_PERCENT,
  SimulationService,
} from '../../simulation/simulation.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';
import { monthSchema } from './month.schema';

// Faixa importada do Service, não duplicada aqui: divergir os dois faria a
// tool aceitar (ou rejeitar) uma variação diferente da que o Service aplica.
const percentSchema = z
  .number()
  .min(MIN_CHANGE_PERCENT)
  .max(MAX_CHANGE_PERCENT)
  .describe('Variação percentual, positiva ou negativa');

const schema = z.object({
  mes: monthSchema,
  variacaoPrecoPercentual: percentSchema
    .optional()
    .describe('Variação percentual de preço a simular, ex.: 10 para +10%'),
  variacaoDespesaPercentual: percentSchema
    .optional()
    .describe('Variação percentual de despesa a simular, ex.: -5 para -5%'),
});

export function createSimularCenarioTool(simulationService: SimulationService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        simulationService.simulateScenario(businessId, {
          month: input.mes,
          priceChangePercent: input.variacaoPrecoPercentual,
          expenseChangePercent: input.variacaoDespesaPercentual,
        }),
      );
    },
    {
      name: 'simularCenario',
      description:
        'Projeta faturamento, despesa, lucro e margem de um mês (YYYY-MM) sob uma variação de preço e/ou de despesa, sem gravar nada. Use para perguntas hipotéticas como "e se eu aumentar os preços em 10%?" ou "e se minhas despesas caírem 5%?". Exige ao menos uma das duas variações. A projeção é sempre do negócio inteiro: o reajuste de preço vale para todos os produtos, e não há como simular a mudança de preço de um produto isolado.',
      schema,
    },
  );
}
