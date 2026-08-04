import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { OtherRevenuesService } from '../../finance/other-revenues.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  descricao: z.string().min(1).max(255).describe('Descrição da receita'),
  valor: z.number().min(0).describe('Valor da receita'),
});

export function createRegistrarReceitaTool(
  otherRevenuesService: OtherRevenuesService,
) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        otherRevenuesService.create(businessId, {
          description: input.descricao,
          amount: input.valor,
        }),
      );
    },
    {
      name: 'registrarReceita',
      description:
        'Registra uma receita do negócio que não veio de uma venda de produto (ex.: prestação de serviço, consultoria). Use quando o usuário disser que recebeu ou faturou algo que não foi uma venda.',
      schema,
    },
  );
}
