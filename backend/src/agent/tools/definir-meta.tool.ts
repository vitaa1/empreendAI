import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { GoalsService, MAX_TARGET_REVENUE } from '../../finance/goals.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';
import { monthSchema } from './month.schema';

const schema = z.object({
  mes: monthSchema,
  // O teto vem do Service (limite da coluna Decimal(10,2)) em vez de repetido
  // aqui: o schema é superfície de prompt, e divergir dele faria o modelo
  // propor uma meta que a gravação recusa.
  metaFaturamento: z
    .number()
    .min(0.01)
    .max(MAX_TARGET_REVENUE)
    .describe('Meta de faturamento do mês, em reais'),
});

export function createDefinirMetaTool(goalsService: GoalsService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        goalsService.set(businessId, input.mes, input.metaFaturamento),
      );
    },
    {
      name: 'definirMeta',
      description:
        'Define (ou substitui) a meta de faturamento de um mês (YYYY-MM). Use quando o usuário disser quanto quer faturar. A meta fica guardada e vale para conversas futuras. Atenção: é meta de faturamento, não de lucro — se o usuário falar em "sobrar" ou "tirar" um valor, confirme o que ele quer dizer antes de gravar.',
      schema,
    },
  );
}
