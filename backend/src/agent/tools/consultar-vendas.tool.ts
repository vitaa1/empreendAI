import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { SalesService } from '../../sales/sales.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

// z.string().date() (não regex manual) valida calendário de verdade — um
// regex de formato aceitaria "2026-02-30", que o Prisma/Date interpretaria
// silenciosamente como "2026-03-02", deslocando o período sem erro nenhum.
const dateSchema = z.string().date('Data deve estar no formato YYYY-MM-DD');

const schema = z.object({
  de: dateSchema.optional().describe('Data inicial (YYYY-MM-DD)'),
  ate: dateSchema.optional().describe('Data final (YYYY-MM-DD)'),
  clienteId: z
    .string()
    .uuid()
    .optional()
    .describe('Filtra vendas de um cliente específico pelo id'),
  pagina: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'Página de resultados (20 por página) — use para ver mais vendas além das 20 mais recentes',
    ),
});

export function createConsultarVendasTool(salesService: SalesService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        salesService.findAll(businessId, {
          page: input.pagina ?? 1,
          limit: 20,
          from: input.de,
          to: input.ate,
          customerId: input.clienteId,
        }),
      );
    },
    {
      name: 'consultarVendas',
      description:
        'Lista as vendas registradas, com filtros opcionais de período (de/ate, formato YYYY-MM-DD) e cliente. Use para perguntas sobre vendas recentes ou de um cliente específico.',
      schema,
    },
  );
}
