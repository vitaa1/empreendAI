import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { ProductsService } from '../../products/products.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  busca: z.string().optional().describe('Busca por nome do produto'),
  estoqueAbaixoDe: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Retorna só produtos com estoque abaixo deste valor — útil para alertas de reposição',
    ),
  pagina: z
    .number()
    .int()
    .min(1)
    .optional()
    .describe(
      'Página de resultados (20 por página) — use para ver mais produtos além dos 20 primeiros',
    ),
});

export function createConsultarProdutosTool(productsService: ProductsService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        productsService.findAll(businessId, {
          page: input.pagina ?? 1,
          limit: 20,
          search: input.busca,
          stockBelow: input.estoqueAbaixoDe,
        }),
      );
    },
    {
      name: 'consultarProdutos',
      description:
        'Lista os produtos cadastrados, com filtros opcionais de busca por nome e estoque abaixo de um valor. Use para perguntas sobre estoque, produtos disponíveis ou alertas de reposição.',
      schema,
    },
  );
}
