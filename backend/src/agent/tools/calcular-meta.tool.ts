import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { GoalsService } from '../../finance/goals.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';
import { monthSchema } from './month.schema';

// A meta não é mais argumento: ela vem do banco. Recebê-la como parâmetro fazia
// o agente preencher o valor a partir do que tinha sido dito antes na conversa
// — estado de negócio guardado pelo LLM, que sumia em conversa nova.
const schema = z.object({
  mes: monthSchema,
});

export function createCalcularMetaTool(goalsService: GoalsService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        goalsService.getProgress(businessId, input.mes),
      );
    },
    {
      name: 'calcularMeta',
      description:
        'Consulta o progresso do faturamento de um mês (YYYY-MM) em relação à meta de faturamento já definida para esse mês. Use quando o usuário perguntar se vai bater a meta ou quanto falta. Se a resposta vier com `defined: false`, não existe meta definida para o mês: pergunte ao usuário qual é e registre com `definirMeta` — nunca suponha um valor.',
      schema,
    },
  );
}
