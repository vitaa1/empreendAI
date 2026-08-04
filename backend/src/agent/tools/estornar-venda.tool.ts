import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { MAX_REASON_LENGTH, SalesService } from '../../sales/sales.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  itemVendaId: z
    .string()
    .uuid()
    .describe(
      'Id do item da venda a estornar — o campo `id` de um item devolvido por consultarVendas, não o id da venda',
    ),
  quantidade: z
    .number()
    .int()
    .min(1)
    .describe(
      'Quantas unidades daquele item não deveriam ter sido registradas',
    ),
  motivo: z
    .string()
    .max(MAX_REASON_LENGTH)
    .optional()
    .describe('O que o usuário disse sobre o erro, se ele explicou'),
});

export function createEstornarVendaTool(salesService: SalesService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(async () => {
        await salesService.reverseItem(
          businessId,
          input.itemVendaId,
          input.quantidade,
          input.motivo,
        );
        return {
          estornado: true,
          itemVendaId: input.itemVendaId,
          quantidade: input.quantidade,
        };
      });
    },
    {
      name: 'estornarVenda',
      description:
        'Corrige uma venda que registrou mais do que de fato aconteceu, devolvendo a quantidade ao estoque. Use quando o usuário disser que errou ao registrar ("foram 2, não 3", "registrei duas vezes"). O estorno corrige o mês da venda original, não o mês de hoje. Não serve para devolução de mercadoria — venda que aconteceu e o cliente depois devolveu está fora do escopo; nesse caso, explique que não dá para registrar devolução. Antes de estornar, use consultarVendas para achar o item certo e confirme com o usuário qual venda será corrigida.',
      schema,
    },
  );
}
