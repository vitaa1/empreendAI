import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { IndicatorsService } from '../../finance/indicators.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';
import { monthSchema } from './month.schema';

const schema = z.object({
  mes: monthSchema,
  metaFaturamento: z
    .number()
    .min(0.01)
    .describe('Meta de faturamento do mês, em reais'),
});

export function createCalcularMetaTool(indicatorsService: IndicatorsService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        indicatorsService.calculateGoalProgress(
          businessId,
          input.mes,
          input.metaFaturamento,
        ),
      );
    },
    {
      name: 'calcularMeta',
      description:
        'Calcula o progresso do faturamento de um mês (YYYY-MM) em relação a uma meta de faturamento informada. Use quando o usuário perguntar se vai bater a meta, quanto falta para atingi-la ou pedir para acompanhar uma meta.',
      schema,
    },
  );
}
