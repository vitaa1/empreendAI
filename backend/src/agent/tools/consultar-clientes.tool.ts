import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { CustomersService } from '../../customers/customers.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  busca: z.string().optional().describe('Busca por nome do cliente'),
  pagina: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'Página de resultados (20 por página) — use para ver mais clientes além dos 20 primeiros',
    ),
});

export function createConsultarClientesTool(
  customersService: CustomersService,
) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        customersService.findAll(businessId, {
          page: input.pagina ?? 1,
          limit: 20,
          search: input.busca,
        }),
      );
    },
    {
      name: 'consultarClientes',
      description:
        'Lista os clientes cadastrados, com filtro opcional de busca por nome. Use para perguntas sobre clientes ou para encontrar o id de um cliente específico.',
      schema,
    },
  );
}
