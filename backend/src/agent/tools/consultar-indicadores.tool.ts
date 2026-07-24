import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { IndicatorsService } from '../../finance/indicators.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';
import { monthSchema } from './month.schema';

const schema = z.object({
  mes: monthSchema,
});

export function createConsultarIndicadoresTool(
  indicatorsService: IndicatorsService,
) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        indicatorsService.getIndicators(businessId, input.mes),
      );
    },
    {
      name: 'consultarIndicadores',
      description:
        'Retorna faturamento, despesas, lucro e margem de um mês (YYYY-MM). Use para perguntas sobre desempenho, vendas do mês, lucro ou metas.',
      schema,
    },
  );
}
