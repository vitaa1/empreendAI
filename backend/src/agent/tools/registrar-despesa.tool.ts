import { tool, ToolRunnableConfig } from '@langchain/core/tools';
import { z } from 'zod';
import { ExpensesService } from '../../finance/expenses.service';
import { AgentConfigurable, getBusinessId } from '../graph/configurable';
import { runToolSafely } from './tool-error-handler';

const schema = z.object({
  descricao: z.string().min(1).max(255).describe('Descrição da despesa'),
  valor: z.number().min(0).describe('Valor da despesa'),
  categoria: z
    .string()
    .max(255)
    .optional()
    .describe('Categoria da despesa (ex.: Fixas, Fornecedores)'),
  dataVencimento: z
    .string()
    .date()
    .optional()
    .describe('Data de vencimento (YYYY-MM-DD)'),
  pago: z
    .boolean()
    .optional()
    .describe(
      'Se o dinheiro já saiu. Padrão: sim. Informe false apenas quando o usuário disser que ainda vai pagar.',
    ),
});

export function createRegistrarDespesaTool(expensesService: ExpensesService) {
  return tool(
    async (
      input: z.infer<typeof schema>,
      config: ToolRunnableConfig<AgentConfigurable>,
    ) => {
      const businessId = getBusinessId(config);
      return runToolSafely(() =>
        expensesService.create(businessId, {
          description: input.descricao,
          amount: input.valor,
          category: input.categoria,
          dueDate: input.dataVencimento,
          paid: input.pago,
        }),
      );
    },
    {
      name: 'registrarDespesa',
      description:
        'Registra uma despesa do negócio. Use quando o usuário disser que gastou ou pagou algo. Se ele disser que ainda vai pagar (ex.: "comprei a prazo", "vence dia 10"), informe pago=false: nesse caso vira conta a pagar e não entra no lucro do mês, porque o dinheiro ainda não saiu.',
      schema,
    },
  );
}
